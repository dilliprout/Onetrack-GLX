package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/onetrack/backend/internal/bid/domain"
)

const bgSelect = `
	SELECT id, bid_id, bg_number, issuing_bank, account_number, po_number, bg_amount, issue_date,
	       bg_duration_months, expiry_date, claim_period_days, claim_end_date,
	       expected_recovery_date, status, released_date, encashed_date,
	       encashed_amount, remarks, created_by, updated_by, created_at, updated_at
	FROM bid.tender_bg_details
	WHERE bid_id = $1`

func scanBG(row pgx.Row) (*domain.TenderBGDetails, error) {
	bg := &domain.TenderBGDetails{}
	err := row.Scan(
		&bg.ID, &bg.BidID, &bg.BGNumber, &bg.IssuingBank, &bg.AccountNumber, &bg.PONumber, &bg.BGAmount, &bg.IssueDate,
		&bg.BGDurationMonths, &bg.ExpiryDate, &bg.ClaimPeriodDays, &bg.ClaimEndDate,
		&bg.ExpectedRecoveryDate, &bg.Status, &bg.ReleasedDate, &bg.EncashedDate,
		&bg.EncashedAmount, &bg.Remarks, &bg.CreatedBy, &bg.UpdatedBy, &bg.CreatedAt, &bg.UpdatedAt,
	)
	return bg, err
}

func mapBGPgErr(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		if pgErr.ConstraintName == "uq_tender_bg_details_bid" {
			return fmt.Errorf("%w: a Bank Guarantee already exists for this tender; use Extend to update validity", domain.ErrConflict)
		}
		if pgErr.ConstraintName == "uq_tender_bg_number" {
			return fmt.Errorf("%w: this BG number is already recorded against another tender", domain.ErrValidation)
		}
		return fmt.Errorf("%w: duplicate Bank Guarantee record", domain.ErrConflict)
	}
	return err
}

func (r *postgresBidRepo) GetBGDetails(ctx context.Context, bidID string) (*domain.TenderBGDetails, error) {
	bg, err := scanBG(r.pool.QueryRow(ctx, bgSelect, bidID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("query tender bg details: %w", err)
	}
	return bg, nil
}

func (r *postgresBidRepo) ListBGs(ctx context.Context) ([]domain.TenderBGResponse, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT bg.id, bg.bid_id, bg.bg_number, bg.issuing_bank, bg.account_number, bg.po_number, bg.bg_amount, bg.issue_date,
		       bg.bg_duration_months, bg.expiry_date, bg.claim_period_days, bg.claim_end_date,
		       bg.expected_recovery_date, bg.status, bg.released_date, bg.encashed_date,
		       bg.encashed_amount, bg.remarks, bg.created_by, bg.updated_by, bg.created_at, bg.updated_at,
		       b.bid_no, b.gem_bid_no, b.title, b.organization_name, b.workflow_stage,
		       b.bid_status, b.bid_outcome, b.start_date, b.end_date, b.duration_months,
		       b.delivery_complete_date, b.emd_account_number, b.po_received_status, b.po_received_date,
		       fd.id, fd.fd_account_number, fd.fd_bank_name, fd.fd_amount, fd.fd_start_date,
		       fd.fd_maturity_date, fd.fd_interest_rate, fd.fd_maturity_amount, fd.fd_auto_renew,
		       fd.fd_status, fd.fd_closed_date, fd.fd_remarks, fd.created_by, fd.updated_by, fd.created_at, fd.updated_at
		FROM bid.tender_bg_details bg
		JOIN bid.bid_workspaces b ON b.id = bg.bid_id
		LEFT JOIN bid.tender_bg_fixed_deposits fd ON fd.bg_id = bg.id
		WHERE b.archived_at IS NULL
		ORDER BY
			CASE WHEN bg.status IN ('Issued', 'Extended') THEN 0 ELSE 1 END,
			bg.claim_end_date ASC,
			bg.created_at DESC`)
	if err != nil {
		return nil, fmt.Errorf("list bgs: %w", err)
	}
	defer rows.Close()

	items := []domain.TenderBGResponse{}
	for rows.Next() {
		var item domain.TenderBGResponse
		var fdID, fdAcct, fdBank, fdStatus, fdRemarks, fdCreatedBy, fdUpdatedBy *string
		var fdAmount, fdRate, fdMatAmt *float64
		var fdStart, fdMat, fdClosed, fdCreatedAt, fdUpdatedAt *time.Time
		var fdAutoRenew *bool
		if err := rows.Scan(
			&item.ID, &item.BidID, &item.BGNumber, &item.IssuingBank, &item.AccountNumber, &item.PONumber, &item.BGAmount, &item.IssueDate,
			&item.BGDurationMonths, &item.ExpiryDate, &item.ClaimPeriodDays, &item.ClaimEndDate,
			&item.ExpectedRecoveryDate, &item.Status, &item.ReleasedDate, &item.EncashedDate,
			&item.EncashedAmount, &item.Remarks, &item.CreatedBy, &item.UpdatedBy, &item.CreatedAt, &item.UpdatedAt,
			&item.BidNo, &item.GemBidNo, &item.BidTitle, &item.OrganizationName, &item.WorkflowStage,
			&item.BidStatus, &item.BidOutcome, &item.BidStartDate, &item.BidEndDate, &item.BidDurationMonths,
			&item.DeliveryCompleteDate, &item.EMDAccountNumber, &item.POReceivedStatus, &item.POReceivedDate,
			&fdID, &fdAcct, &fdBank, &fdAmount, &fdStart,
			&fdMat, &fdRate, &fdMatAmt, &fdAutoRenew,
			&fdStatus, &fdClosed, &fdRemarks, &fdCreatedBy, &fdUpdatedBy, &fdCreatedAt, &fdUpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan bg row: %w", err)
		}
		if fdID != nil && *fdID != "" {
			fd := &domain.TenderBGFixedDeposit{
				ID:               *fdID,
				BGID:             item.ID,
				BidID:            item.BidID,
				BGNumber:         item.BGNumber,
				FDAccountNumber:  fdAcct,
				FDBankName:       fdBank,
				FDAmount:         fdAmount,
				FDStartDate:      fdStart,
				FDMaturityDate:   fdMat,
				FDInterestRate:   fdRate,
				FDMaturityAmount: fdMatAmt,
				FDStatus:         fdStatus,
				FDClosedDate:     fdClosed,
				FDRemarks:        fdRemarks,
				CreatedBy:        fdCreatedBy,
				UpdatedBy:        fdUpdatedBy,
			}
			if fdAutoRenew != nil {
				fd.FDAutoRenew = *fdAutoRenew
			}
			if fdCreatedAt != nil {
				fd.CreatedAt = *fdCreatedAt
			}
			if fdUpdatedAt != nil {
				fd.UpdatedAt = *fdUpdatedAt
			}
			item.FixedDeposit = fd
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (r *postgresBidRepo) ListBGEligibleTenders(ctx context.Context) ([]domain.BGEligibleTender, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT b.id, b.bid_no, b.gem_bid_no, b.title, b.organization_name,
		       b.workflow_stage, b.bid_status, b.bg_required, b.bg_rate, b.bg_duration_months,
		       b.estimated_value, b.final_bid_value, b.quoted_price,
		       b.start_date, b.end_date, b.duration_months,
		       b.po_received_status, b.po_received_date, b.emd_account_number, b.remarks
		FROM bid.bid_workspaces b
		LEFT JOIN bid.tender_bg_details bg ON bg.bid_id = b.id
		WHERE b.archived_at IS NULL
		  AND bg.id IS NULL
		  AND (
		      b.bid_status = 'WON'
		      OR b.bid_outcome = 'WON'
		      OR b.workflow_stage = 'WON'
		  )
		  AND b.bid_status NOT IN ('LOST', 'CANCELLED')
		  AND COALESCE(b.bid_outcome, '') NOT IN ('LOST', 'CANCELLED')
		ORDER BY b.bg_required DESC, b.end_date DESC NULLS LAST, b.updated_at DESC`)
	if err != nil {
		return nil, fmt.Errorf("list bg eligible tenders: %w", err)
	}
	defer rows.Close()

	list := []domain.BGEligibleTender{}
	for rows.Next() {
		var t domain.BGEligibleTender
		if err := rows.Scan(
			&t.ID, &t.BidNo, &t.GemBidNo, &t.Title, &t.OrganizationName,
			&t.WorkflowStage, &t.BidStatus, &t.BGRequired, &t.BGRate, &t.BGDurationMonths,
			&t.EstimatedValue, &t.FinalBidValue, &t.QuotedPrice,
			&t.StartDate, &t.EndDate, &t.DurationMonths,
			&t.POReceivedStatus, &t.POReceivedDate, &t.EMDAccountNumber, &t.Remarks,
		); err != nil {
			return nil, fmt.Errorf("scan bg eligible tender: %w", err)
		}
		list = append(list, t)
	}
	return list, rows.Err()
}

func (r *postgresBidRepo) GetBGEvents(ctx context.Context, bidID string) ([]domain.TenderBGEvent, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT id, bid_id, bg_id, event_type, event_date, actor_id, actor_name, actor_role,
		       remarks, COALESCE(previous_values, '{}'::jsonb), COALESCE(new_values, '{}'::jsonb), created_at
		FROM bid.tender_bg_events
		WHERE bid_id = $1
		ORDER BY created_at DESC`, bidID)
	if err != nil {
		return nil, fmt.Errorf("query bg events: %w", err)
	}
	defer rows.Close()

	events := []domain.TenderBGEvent{}
	for rows.Next() {
		var ev domain.TenderBGEvent
		if err := rows.Scan(
			&ev.ID, &ev.BidID, &ev.BGID, &ev.EventType, &ev.EventDate,
			&ev.ActorID, &ev.ActorName, &ev.ActorRole,
			&ev.Remarks, &ev.PreviousValues, &ev.NewValues, &ev.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan bg event: %w", err)
		}
		events = append(events, ev)
	}
	return events, rows.Err()
}

func (r *postgresBidRepo) GetBGNotificationConfig(ctx context.Context) (*domain.BGNotificationConfig, error) {
	cfg := &domain.BGNotificationConfig{}
	err := r.pool.QueryRow(ctx, `
		SELECT reminder_days, notify_fm, notify_md, notify_rm, updated_by, updated_at
		FROM bid.bg_notification_config
		WHERE id = 1`).Scan(
		&cfg.ReminderDays, &cfg.NotifyFM, &cfg.NotifyMD, &cfg.NotifyRM, &cfg.UpdatedBy, &cfg.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return &domain.BGNotificationConfig{
			ReminderDays: 30,
			NotifyFM:     true,
			NotifyMD:     true,
			NotifyRM:     true,
			UpdatedAt:    time.Now(),
		}, nil
	}
	if err != nil {
		return nil, fmt.Errorf("query bg notification config: %w", err)
	}
	return cfg, nil
}

func (r *postgresBidRepo) UpdateBGNotificationConfig(ctx context.Context, cfg *domain.BGNotificationConfig) (*domain.BGNotificationConfig, error) {
	err := r.pool.QueryRow(ctx, `
		INSERT INTO bid.bg_notification_config (id, reminder_days, notify_fm, notify_md, notify_rm, updated_by, updated_at)
		VALUES (1, $1, $2, $3, $4, $5, NOW())
		ON CONFLICT (id) DO UPDATE SET
			reminder_days = EXCLUDED.reminder_days,
			notify_fm     = EXCLUDED.notify_fm,
			notify_md     = EXCLUDED.notify_md,
			notify_rm     = EXCLUDED.notify_rm,
			updated_by    = EXCLUDED.updated_by,
			updated_at    = NOW()
		RETURNING reminder_days, notify_fm, notify_md, notify_rm, updated_by, updated_at`,
		cfg.ReminderDays, cfg.NotifyFM, cfg.NotifyMD, cfg.NotifyRM, cfg.UpdatedBy,
	).Scan(&cfg.ReminderDays, &cfg.NotifyFM, &cfg.NotifyMD, &cfg.NotifyRM, &cfg.UpdatedBy, &cfg.UpdatedAt)
	if err != nil {
		return nil, fmt.Errorf("update bg notification config: %w", err)
	}
	return cfg, nil
}

func (r *postgresBidRepo) WithBGTx(ctx context.Context, bidID string, fn func(tx domain.BGTx) error) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin bg tx: %w", err)
	}
	defer tx.Rollback(ctx)
	if err := fn(&pgBGTx{tx: tx, bidID: bidID}); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

type pgBGTx struct {
	tx    pgx.Tx
	bidID string
}

func (t *pgBGTx) Insert(ctx context.Context, bg *domain.TenderBGDetails) error {
	err := t.tx.QueryRow(ctx, `
		INSERT INTO bid.tender_bg_details (
			bid_id, bg_number, issuing_bank, account_number, po_number, bg_amount, issue_date,
			bg_duration_months, expiry_date, claim_period_days, claim_end_date,
			expected_recovery_date, status, released_date, remarks, created_by, updated_by
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $16)
		RETURNING id, created_at, updated_at`,
		bg.BidID, bg.BGNumber, bg.IssuingBank, bg.AccountNumber, bg.PONumber, bg.BGAmount, bg.IssueDate,
		bg.BGDurationMonths, bg.ExpiryDate, bg.ClaimPeriodDays, bg.ClaimEndDate,
		bg.ExpectedRecoveryDate, bg.Status, bg.ReleasedDate, bg.Remarks, bg.CreatedBy,
	).Scan(&bg.ID, &bg.CreatedAt, &bg.UpdatedAt)
	if err != nil {
		return mapBGPgErr(err)
	}
	return nil
}

func (t *pgBGTx) Lock(ctx context.Context) (*domain.TenderBGDetails, error) {
	bg, err := scanBG(t.tx.QueryRow(ctx, bgSelect+" FOR UPDATE", t.bidID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("lock bg row: %w", err)
	}
	return bg, nil
}

func (t *pgBGTx) Save(ctx context.Context, bg *domain.TenderBGDetails) error {
	err := t.tx.QueryRow(ctx, `
		UPDATE bid.tender_bg_details SET
			bg_number = $2,
			issuing_bank = $3,
			account_number = $4,
			po_number = $5,
			bg_amount = $6,
			issue_date = $7,
			bg_duration_months = $8,
			expiry_date = $9,
			claim_period_days = $10,
			claim_end_date = $11,
			expected_recovery_date = $12,
			status = $13,
			released_date = $14,
			encashed_date = $15,
			encashed_amount = $16,
			remarks = $17,
			updated_by = $18,
			updated_at = NOW()
		WHERE id = $1
		RETURNING updated_at`,
		bg.ID, bg.BGNumber, bg.IssuingBank, bg.AccountNumber, bg.PONumber, bg.BGAmount, bg.IssueDate,
		bg.BGDurationMonths, bg.ExpiryDate, bg.ClaimPeriodDays, bg.ClaimEndDate,
		bg.ExpectedRecoveryDate, bg.Status, bg.ReleasedDate, bg.EncashedDate,
		bg.EncashedAmount, bg.Remarks, bg.UpdatedBy,
	).Scan(&bg.UpdatedAt)
	if err != nil {
		return mapBGPgErr(err)
	}
	return nil
}

const bgFDSelect = `
	SELECT fd.id, fd.bg_id, fd.bid_id, bg.bg_number,
	       fd.fd_account_number, fd.fd_bank_name, fd.fd_amount, fd.fd_start_date,
	       fd.fd_maturity_date, fd.fd_interest_rate, fd.fd_maturity_amount, fd.fd_auto_renew,
	       fd.fd_status, fd.fd_closed_date, fd.fd_remarks,
	       fd.created_by, fd.updated_by, fd.created_at, fd.updated_at
	FROM bid.tender_bg_fixed_deposits fd
	JOIN bid.tender_bg_details bg ON bg.id = fd.bg_id
	WHERE fd.bid_id = $1`

func scanBGFD(row pgx.Row) (*domain.TenderBGFixedDeposit, error) {
	fd := &domain.TenderBGFixedDeposit{}
	err := row.Scan(
		&fd.ID, &fd.BGID, &fd.BidID, &fd.BGNumber,
		&fd.FDAccountNumber, &fd.FDBankName, &fd.FDAmount, &fd.FDStartDate,
		&fd.FDMaturityDate, &fd.FDInterestRate, &fd.FDMaturityAmount, &fd.FDAutoRenew,
		&fd.FDStatus, &fd.FDClosedDate, &fd.FDRemarks,
		&fd.CreatedBy, &fd.UpdatedBy, &fd.CreatedAt, &fd.UpdatedAt,
	)
	return fd, err
}

func (r *postgresBidRepo) GetBGFixedDeposit(ctx context.Context, bidID string) (*domain.TenderBGFixedDeposit, error) {
	fd, err := scanBGFD(r.pool.QueryRow(ctx, bgFDSelect, bidID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("query bg fixed deposit: %w", err)
	}
	return fd, nil
}

func (t *pgBGTx) GetFD(ctx context.Context) (*domain.TenderBGFixedDeposit, error) {
	fd, err := scanBGFD(t.tx.QueryRow(ctx, bgFDSelect, t.bidID))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("query tx bg fixed deposit: %w", err)
	}
	return fd, nil
}

func (t *pgBGTx) UpsertFD(ctx context.Context, fd *domain.TenderBGFixedDeposit) error {
	return t.tx.QueryRow(ctx, `
		INSERT INTO bid.tender_bg_fixed_deposits (
			bg_id, bid_id, bg_number,
			fd_account_number, fd_bank_name, fd_amount, fd_start_date,
			fd_maturity_date, fd_interest_rate, fd_maturity_amount, fd_auto_renew,
			fd_status, fd_closed_date, fd_remarks, created_by, updated_by, updated_at
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $15, NOW())
		ON CONFLICT (bg_id) DO UPDATE SET
			bg_number          = EXCLUDED.bg_number,
			fd_account_number  = EXCLUDED.fd_account_number,
			fd_bank_name       = EXCLUDED.fd_bank_name,
			fd_amount          = EXCLUDED.fd_amount,
			fd_start_date      = EXCLUDED.fd_start_date,
			fd_maturity_date   = EXCLUDED.fd_maturity_date,
			fd_interest_rate   = EXCLUDED.fd_interest_rate,
			fd_maturity_amount = EXCLUDED.fd_maturity_amount,
			fd_auto_renew      = EXCLUDED.fd_auto_renew,
			fd_status          = EXCLUDED.fd_status,
			fd_closed_date     = EXCLUDED.fd_closed_date,
			fd_remarks         = EXCLUDED.fd_remarks,
			updated_by         = EXCLUDED.updated_by,
			updated_at         = NOW()
		RETURNING id, created_at, updated_at`,
		fd.BGID, fd.BidID, fd.BGNumber,
		fd.FDAccountNumber, fd.FDBankName, fd.FDAmount, fd.FDStartDate,
		fd.FDMaturityDate, fd.FDInterestRate, fd.FDMaturityAmount, fd.FDAutoRenew,
		fd.FDStatus, fd.FDClosedDate, fd.FDRemarks, fd.UpdatedBy,
	).Scan(&fd.ID, &fd.CreatedAt, &fd.UpdatedAt)
}

func (t *pgBGTx) DeleteFD(ctx context.Context) error {
	_, err := t.tx.Exec(ctx, `DELETE FROM bid.tender_bg_fixed_deposits WHERE bid_id = $1`, t.bidID)
	return err
}

func (t *pgBGTx) SyncFDBGNumber(ctx context.Context, bgNumber string) error {
	_, err := t.tx.Exec(ctx, `UPDATE bid.tender_bg_fixed_deposits SET bg_number = $2, updated_at = NOW() WHERE bid_id = $1`, t.bidID, bgNumber)
	return err
}

func (t *pgBGTx) LogEvent(ctx context.Context, entry *domain.TenderBGEvent) error {
	prev := entry.PreviousValues
	if len(prev) == 0 {
		prev = json.RawMessage("{}")
	}
	next := entry.NewValues
	if len(next) == 0 {
		next = json.RawMessage("{}")
	}
	return t.tx.QueryRow(ctx, `
		INSERT INTO bid.tender_bg_events (
			bid_id, bg_id, event_type, event_date, actor_id, actor_name,
			actor_role, remarks, previous_values, new_values
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
		RETURNING id, created_at`,
		entry.BidID, entry.BGID, entry.EventType, entry.EventDate,
		entry.ActorID, entry.ActorName, entry.ActorRole, entry.Remarks,
		prev, next,
	).Scan(&entry.ID, &entry.CreatedAt)
}
