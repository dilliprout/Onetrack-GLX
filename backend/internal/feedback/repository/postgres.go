package repository

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/onetrack/backend/internal/feedback/domain"
	"github.com/onetrack/backend/internal/platform/pagination"
)

type postgresTicketRepo struct {
	pool *pgxpool.Pool
}

func NewPostgresTicketRepository(pool *pgxpool.Pool) domain.TicketRepository {
	return &postgresTicketRepo{pool: pool}
}

func (r *postgresTicketRepo) Create(ctx context.Context, t *domain.Ticket) error {
	return r.pool.QueryRow(ctx, `
		INSERT INTO feedback.tickets (user_id, category, custom_category, description, status, image_path)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id, created_at, updated_at
	`, t.UserID, t.Category, t.CustomCategory, t.Description, t.Status, t.ImagePath).
		Scan(&t.ID, &t.CreatedAt, &t.UpdatedAt)
}

const ticketSelectColumns = `
	t.id, t.parent_ticket_id, t.category, t.custom_category, t.description, t.status, t.image_path,
	t.created_at, t.updated_at, t.resolved_at,
	t.user_id, COALESCE(reporter.full_name, reporter.username, 'Deleted user'), COALESCE(reporter.username, ''),
	t.resolved_by, COALESCE(resolver.full_name, resolver.username, ''), COALESCE(resolver.username, ''),
	COALESCE(agg.cnt, 0), COALESCE(agg.names, ARRAY[]::TEXT[]),
	COALESCE(sub_agg.cnt, 0)
`

const ticketFromClause = `
	FROM feedback.tickets t
	LEFT JOIN auth.users reporter ON reporter.id = t.user_id
	LEFT JOIN auth.users resolver ON resolver.id = t.resolved_by
	LEFT JOIN LATERAL (
		SELECT
			COUNT(*)::int AS cnt,
			ARRAY_AGG(COALESCE(NULLIF(cu.full_name, ''), cu.username, 'Unknown') ORDER BY ct.created_at ASC) AS names
		FROM feedback.tickets ct
		LEFT JOIN auth.users cu ON cu.id = ct.user_id
		WHERE ct.parent_ticket_id = t.id
	) agg ON true
	LEFT JOIN LATERAL (
		SELECT COUNT(*)::int AS cnt
		FROM feedback.ticket_subtasks st
		WHERE st.ticket_id = t.id
	) sub_agg ON true
`

func scanTicket(row interface {
	Scan(dest ...interface{}) error
}) (*domain.TicketResponse, error) {
	var it domain.TicketResponse
	var imagePath *string
	var reporterID string
	var resolvedByID *string
	var resolverFullName, resolverUsername string
	if err := row.Scan(
		&it.ID, &it.ParentTicketID, &it.Category, &it.CustomCategory, &it.Description, &it.Status, &imagePath,
		&it.CreatedAt, &it.UpdatedAt, &it.ResolvedAt,
		&reporterID, &it.Reporter.FullName, &it.Reporter.Username,
		&resolvedByID, &resolverFullName, &resolverUsername,
		&it.LinkedCount, &it.AffectedNames,
		&it.SubtaskCount,
	); err != nil {
		return nil, err
	}
	it.Reporter.ID = reporterID
	if resolvedByID != nil {
		it.ResolvedBy = &domain.UserSummary{ID: *resolvedByID, FullName: resolverFullName, Username: resolverUsername}
	}
	// The public URL is derived from the id, not the stored path — the
	// serving route looks up whatever file is actually on disk for this
	// ticket, so the client never sees (or needs) the real filename.
	if imagePath != nil {
		url := "/api/v1/tickets/" + it.ID + "/image"
		it.ImageURL = &url
	}
	return &it, nil
}

func (r *postgresTicketRepo) GetByID(ctx context.Context, id string) (*domain.TicketResponse, error) {
	row := r.pool.QueryRow(ctx, fmt.Sprintf(`SELECT %s %s WHERE t.id = $1`, ticketSelectColumns, ticketFromClause), id)
	it, err := scanTicket(row)
	if err != nil {
		return nil, err
	}
	if it.ParentTicketID == nil && it.LinkedCount > 0 {
		linked, err := r.ListLinked(ctx, it.ID)
		if err != nil {
			return nil, err
		}
		it.LinkedReports = linked
	}
	subtasks, err := r.ListSubtasks(ctx, it.ID)
	if err != nil {
		return nil, err
	}
	it.Subtasks = subtasks
	return it, nil
}

func (r *postgresTicketRepo) GetImagePath(ctx context.Context, id string) (*string, error) {
	var path *string
	err := r.pool.QueryRow(ctx, `SELECT image_path FROM feedback.tickets WHERE id = $1`, id).Scan(&path)
	return path, err
}

// List pages tickets newest-first. UserID scopes to one reporter ("my
// tickets"); Status/Category additionally filter the Super Admin view.
func (r *postgresTicketRepo) List(ctx context.Context, params domain.ListTicketsParams) ([]domain.TicketResponse, string, bool, error) {
	limit := pagination.PageSize(params.Limit, 30, 200)

	query := fmt.Sprintf(`SELECT %s %s WHERE 1=1`, ticketSelectColumns, ticketFromClause)
	args := []interface{}{}

	if params.UserID != "" {
		args = append(args, params.UserID)
		query += fmt.Sprintf(" AND t.user_id = $%d", len(args))
	} else {
		// Super Admin queue shows one row per unique complaint (merged child reports stay nested inside their primary).
		query += " AND t.parent_ticket_id IS NULL"
	}
	if params.Status != "" {
		args = append(args, params.Status)
		query += fmt.Sprintf(" AND t.status = $%d", len(args))
	}
	if params.Category != "" {
		args = append(args, params.Category)
		query += fmt.Sprintf(" AND t.category = $%d", len(args))
	}
	if params.Cursor != "" {
		cursorTime, cursorID, err := pagination.Decode(params.Cursor)
		if err != nil {
			return nil, "", false, err
		}
		args = append(args, cursorTime, cursorID)
		query += fmt.Sprintf(" AND (t.created_at, t.id) < ($%d, $%d)", len(args)-1, len(args))
	}
	args = append(args, limit+1)
	query += fmt.Sprintf(" ORDER BY t.created_at DESC, t.id DESC LIMIT $%d", len(args))

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, "", false, err
	}
	defer rows.Close()

	var items []domain.TicketResponse
	for rows.Next() {
		it, err := scanTicket(rows)
		if err != nil {
			return nil, "", false, err
		}
		items = append(items, *it)
	}
	if err := rows.Err(); err != nil {
		return nil, "", false, err
	}

	hasMore := len(items) > limit
	if hasMore {
		items = items[:limit]
	}
	nextCursor := ""
	if hasMore {
		last := items[len(items)-1]
		nextCursor = pagination.Encode(last.CreatedAt, last.ID)
	}
	if items == nil {
		items = []domain.TicketResponse{}
	}
	return items, nextCursor, hasMore, nil
}

func (r *postgresTicketRepo) CountOpen(ctx context.Context) (int, error) {
	var count int
	err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM feedback.tickets WHERE status != $1 AND parent_ticket_id IS NULL`, domain.StatusResolved).Scan(&count)
	return count, err
}

func (r *postgresTicketRepo) UpdateStatus(ctx context.Context, id string, status string, resolvedBy *string) error {
	if status == domain.StatusResolved {
		_, err := r.pool.Exec(ctx, `
			UPDATE feedback.tickets
			SET status = $1, resolved_by = $2, resolved_at = NOW(), updated_at = NOW()
			WHERE id = $3
		`, status, resolvedBy, id)
		return err
	}
	// Moving off RESOLVED (e.g. reopened to IN_PROGRESS) clears the resolution
	// stamp — it's no longer true that this ticket was resolved by anyone.
	_, err := r.pool.Exec(ctx, `
		UPDATE feedback.tickets
		SET status = $1, resolved_by = NULL, resolved_at = NULL, updated_at = NOW()
		WHERE id = $2
	`, status, id)
	return err
}

func (r *postgresTicketRepo) AddStatusHistory(ctx context.Context, event *domain.TicketStatusHistoryInsert) error {
	_, err := r.pool.Exec(ctx, `
		INSERT INTO feedback.ticket_status_history (ticket_id, from_status, to_status, changed_by, note)
		VALUES ($1, $2, $3, $4, $5)
	`, event.TicketID, event.FromStatus, event.ToStatus, event.ChangedBy, event.Note)
	return err
}

func (r *postgresTicketRepo) GetStatusHistory(ctx context.Context, ticketID string) ([]domain.TicketStatusEvent, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT h.id, h.from_status, h.to_status, h.note, h.created_at,
		       h.changed_by, COALESCE(u.full_name, u.username, 'System'), COALESCE(u.username, '')
		FROM feedback.ticket_status_history h
		LEFT JOIN auth.users u ON u.id = h.changed_by
		WHERE h.ticket_id = $1
		ORDER BY h.created_at ASC
	`, ticketID)
	if err != nil {
		return nil, fmt.Errorf("list ticket status history: %w", err)
	}
	defer rows.Close()

	events := []domain.TicketStatusEvent{}
	for rows.Next() {
		var e domain.TicketStatusEvent
		var changedByID *string
		var fullName, username string
		if err := rows.Scan(&e.ID, &e.FromStatus, &e.ToStatus, &e.Note, &e.CreatedAt, &changedByID, &fullName, &username); err != nil {
			return nil, fmt.Errorf("scan ticket status event: %w", err)
		}
		if changedByID != nil {
			e.ChangedBy = &domain.UserSummary{ID: *changedByID, FullName: fullName, Username: username}
		}
		events = append(events, e)
	}
	return events, rows.Err()
}

func (r *postgresTicketRepo) ListLinked(ctx context.Context, parentID string) ([]domain.LinkedTicketSummary, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT t.id, t.description, t.status, t.image_path, t.created_at,
		       t.user_id, COALESCE(NULLIF(u.full_name, ''), u.username, 'Deleted user'), COALESCE(u.username, '')
		FROM feedback.tickets t
		LEFT JOIN auth.users u ON u.id = t.user_id
		WHERE t.parent_ticket_id = $1
		ORDER BY t.created_at ASC, t.id ASC
	`, parentID)
	if err != nil {
		return nil, fmt.Errorf("list linked tickets: %w", err)
	}
	defer rows.Close()

	out := []domain.LinkedTicketSummary{}
	for rows.Next() {
		var s domain.LinkedTicketSummary
		var imagePath *string
		if err := rows.Scan(&s.ID, &s.Description, &s.Status, &imagePath, &s.CreatedAt, &s.Reporter.ID, &s.Reporter.FullName, &s.Reporter.Username); err != nil {
			return nil, fmt.Errorf("scan linked ticket: %w", err)
		}
		if imagePath != nil {
			url := "/api/v1/tickets/" + s.ID + "/image"
			s.ImageURL = &url
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

func (r *postgresTicketRepo) Merge(ctx context.Context, sourceID, targetID string) ([]string, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var targetParent *string
	var targetStatus string
	var targetResolvedBy *string
	var targetResolvedAt interface{}
	if err := tx.QueryRow(ctx, `
		SELECT parent_ticket_id, status, resolved_by, resolved_at
		FROM feedback.tickets
		WHERE id = $1
		FOR UPDATE
	`, targetID).Scan(&targetParent, &targetStatus, &targetResolvedBy, &targetResolvedAt); err != nil {
		return nil, fmt.Errorf("load target ticket: %w", err)
	}
	if targetParent != nil {
		return nil, fmt.Errorf("%w: target ticket is already merged into another complaint", domain.ErrValidation)
	}

	rows, err := tx.Query(ctx, `
		UPDATE feedback.tickets
		SET parent_ticket_id = $1,
		    status = $2,
		    resolved_by = $3,
		    resolved_at = $4,
		    updated_at = NOW()
		WHERE id = $5 OR parent_ticket_id = $5
		RETURNING id
	`, targetID, targetStatus, targetResolvedBy, targetResolvedAt, sourceID)
	if err != nil {
		return nil, fmt.Errorf("merge tickets: %w", err)
	}
	defer rows.Close()

	var mergedIDs []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		mergedIDs = append(mergedIDs, id)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(mergedIDs) == 0 {
		return nil, fmt.Errorf("source ticket not found")
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return mergedIDs, nil
}

func (r *postgresTicketRepo) Unlink(ctx context.Context, id string) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE feedback.tickets
		SET parent_ticket_id = NULL, updated_at = NOW()
		WHERE id = $1
	`, id)
	return err
}

const subtaskSelectCols = `
	st.id, st.ticket_id, COALESCE(NULLIF(st.category, ''), t_parent.category, ''), st.custom_category,
	st.title, st.image_path, st.created_at, st.updated_at,
	st.created_by, COALESCE(NULLIF(cu.full_name, ''), cu.username, 'Unknown'), COALESCE(cu.username, '')
`

func scanSubtask(row interface{ Scan(...interface{}) error }) (*domain.TicketSubtask, error) {
	var s domain.TicketSubtask
	var imagePath *string
	var createdByID string
	if err := row.Scan(
		&s.ID, &s.TicketID, &s.Category, &s.CustomCategory,
		&s.Description, &imagePath, &s.CreatedAt, &s.UpdatedAt,
		&createdByID, &s.CreatedBy.FullName, &s.CreatedBy.Username,
	); err != nil {
		return nil, err
	}
	s.CreatedBy.ID = createdByID
	if imagePath != nil {
		url := "/api/v1/tickets/" + s.TicketID + "/subtasks/" + s.ID + "/image"
		s.ImageURL = &url
	}
	return &s, nil
}

func (r *postgresTicketRepo) ListSubtasks(ctx context.Context, ticketID string) ([]domain.TicketSubtask, error) {
	rows, err := r.pool.Query(ctx, fmt.Sprintf(`
		SELECT %s
		FROM feedback.ticket_subtasks st
		LEFT JOIN feedback.tickets t_parent ON t_parent.id = st.ticket_id
		LEFT JOIN auth.users cu ON cu.id = st.created_by
		WHERE st.ticket_id = $1
		ORDER BY st.created_at ASC, st.id ASC
	`, subtaskSelectCols), ticketID)
	if err != nil {
		return nil, fmt.Errorf("list ticket subtasks: %w", err)
	}
	defer rows.Close()

	out := []domain.TicketSubtask{}
	for rows.Next() {
		s, err := scanSubtask(rows)
		if err != nil {
			return nil, fmt.Errorf("scan ticket subtask: %w", err)
		}
		out = append(out, *s)
	}
	return out, rows.Err()
}

func (r *postgresTicketRepo) GetSubtask(ctx context.Context, ticketID, subtaskID string) (*domain.TicketSubtask, error) {
	row := r.pool.QueryRow(ctx, fmt.Sprintf(`
		SELECT %s
		FROM feedback.ticket_subtasks st
		LEFT JOIN feedback.tickets t_parent ON t_parent.id = st.ticket_id
		LEFT JOIN auth.users cu ON cu.id = st.created_by
		WHERE st.ticket_id = $1 AND st.id = $2
	`, subtaskSelectCols), ticketID, subtaskID)
	return scanSubtask(row)
}

func (r *postgresTicketRepo) GetSubtaskImagePath(ctx context.Context, ticketID, subtaskID string) (*string, error) {
	var path *string
	err := r.pool.QueryRow(ctx, `SELECT image_path FROM feedback.ticket_subtasks WHERE ticket_id = $1 AND id = $2`, ticketID, subtaskID).Scan(&path)
	return path, err
}

func (r *postgresTicketRepo) CreateSubtask(ctx context.Context, ticketID, category string, customCategory *string, description string, imagePath *string, createdBy string) (*domain.TicketSubtask, error) {
	var id string
	if err := r.pool.QueryRow(ctx, `
		INSERT INTO feedback.ticket_subtasks (ticket_id, category, custom_category, title, image_path, created_by)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id
	`, ticketID, category, customCategory, description, imagePath, createdBy).Scan(&id); err != nil {
		return nil, fmt.Errorf("create sub-ticket: %w", err)
	}
	return r.GetSubtask(ctx, ticketID, id)
}

func (r *postgresTicketRepo) DeleteSubtask(ctx context.Context, ticketID, subtaskID string) error {
	ct, err := r.pool.Exec(ctx, `DELETE FROM feedback.ticket_subtasks WHERE ticket_id = $1 AND id = $2`, ticketID, subtaskID)
	if err != nil {
		return fmt.Errorf("delete sub-ticket: %w", err)
	}
	if ct.RowsAffected() == 0 {
		return fmt.Errorf("sub-ticket not found")
	}
	return nil
}
