package service

import (
	"context"
	"errors"
	"strconv"
	"testing"

	alertDomain "github.com/onetrack/backend/internal/alert/domain"
	"github.com/onetrack/backend/internal/feedback/domain"
)

// fakeTicketRepo implements domain.TicketRepository entirely in memory —
// enough behavior for the service tests below, nothing more.
type fakeTicketRepo struct {
	tickets           map[string]*domain.TicketResponse
	imagePaths        map[string]*string
	subtasks          map[string][]domain.TicketSubtask
	subtaskImagePaths map[string]*string
	nextID            int
	nextSubID         int

	lastCreated      *domain.Ticket
	lastHistory      []*domain.TicketStatusHistoryInsert
	lastUpdateStatus string
}

func newFakeTicketRepo() *fakeTicketRepo {
	return &fakeTicketRepo{
		tickets:           map[string]*domain.TicketResponse{},
		imagePaths:        map[string]*string{},
		subtasks:          map[string][]domain.TicketSubtask{},
		subtaskImagePaths: map[string]*string{},
	}
}

func (f *fakeTicketRepo) Create(ctx context.Context, t *domain.Ticket) error {
	f.nextID++
	t.ID = "ticket-" + strconv.Itoa(f.nextID)
	f.lastCreated = t
	f.tickets[t.ID] = &domain.TicketResponse{
		ID: t.ID, Category: t.Category, CustomCategory: t.CustomCategory,
		Description: t.Description, Status: t.Status,
		Reporter: domain.UserSummary{ID: t.UserID, FullName: "Test User", Username: "testuser"},
	}
	f.imagePaths[t.ID] = t.ImagePath
	return nil
}

func (f *fakeTicketRepo) GetImagePath(ctx context.Context, id string) (*string, error) {
	return f.imagePaths[id], nil
}

func (f *fakeTicketRepo) GetByID(ctx context.Context, id string) (*domain.TicketResponse, error) {
	t, ok := f.tickets[id]
	if !ok {
		return nil, errors.New("not found")
	}
	cp := *t
	linked, _ := f.ListLinked(ctx, id)
	cp.LinkedCount = len(linked)
	cp.LinkedReports = linked
	subs, _ := f.ListSubtasks(ctx, id)
	cp.Subtasks = subs
	cp.SubtaskCount = len(subs)
	return &cp, nil
}

func (f *fakeTicketRepo) List(ctx context.Context, params domain.ListTicketsParams) ([]domain.TicketResponse, string, bool, error) {
	var out []domain.TicketResponse
	for _, t := range f.tickets {
		if params.UserID != "" && t.Reporter.ID != params.UserID {
			continue
		}
		if params.UserID == "" && t.ParentTicketID != nil {
			continue
		}
		cp := *t
		linked, _ := f.ListLinked(ctx, t.ID)
		cp.LinkedCount = len(linked)
		out = append(out, cp)
	}
	return out, "", false, nil
}

func (f *fakeTicketRepo) CountOpen(ctx context.Context) (int, error) {
	n := 0
	for _, t := range f.tickets {
		if t.Status != domain.StatusResolved && t.ParentTicketID == nil {
			n++
		}
	}
	return n, nil
}

func (f *fakeTicketRepo) UpdateStatus(ctx context.Context, id string, status string, resolvedBy *string) error {
	f.lastUpdateStatus = status
	t, ok := f.tickets[id]
	if !ok {
		return errors.New("not found")
	}
	t.Status = status
	if status == domain.StatusResolved && resolvedBy != nil {
		t.ResolvedBy = &domain.UserSummary{ID: *resolvedBy}
	} else {
		t.ResolvedBy = nil
	}
	return nil
}

func (f *fakeTicketRepo) AddStatusHistory(ctx context.Context, event *domain.TicketStatusHistoryInsert) error {
	f.lastHistory = append(f.lastHistory, event)
	return nil
}

func (f *fakeTicketRepo) GetStatusHistory(ctx context.Context, ticketID string) ([]domain.TicketStatusEvent, error) {
	var out []domain.TicketStatusEvent
	for _, h := range f.lastHistory {
		if h.TicketID != ticketID {
			continue
		}
		out = append(out, domain.TicketStatusEvent{FromStatus: h.FromStatus, ToStatus: h.ToStatus})
	}
	return out, nil
}

func (f *fakeTicketRepo) ListLinked(ctx context.Context, parentID string) ([]domain.LinkedTicketSummary, error) {
	var out []domain.LinkedTicketSummary
	for _, t := range f.tickets {
		if t.ParentTicketID != nil && *t.ParentTicketID == parentID {
			out = append(out, domain.LinkedTicketSummary{
				ID: t.ID, Description: t.Description, Status: t.Status, Reporter: t.Reporter, CreatedAt: t.CreatedAt,
			})
		}
	}
	return out, nil
}

func (f *fakeTicketRepo) Merge(ctx context.Context, sourceID, targetID string) ([]string, error) {
	target, ok := f.tickets[targetID]
	if !ok {
		return nil, errors.New("target not found")
	}
	if target.ParentTicketID != nil {
		return nil, domain.ErrValidation
	}
	var merged []string
	for _, t := range f.tickets {
		if t.ID == sourceID || (t.ParentTicketID != nil && *t.ParentTicketID == sourceID) {
			pid := targetID
			t.ParentTicketID = &pid
			t.Status = target.Status
			t.ResolvedBy = target.ResolvedBy
			merged = append(merged, t.ID)
		}
	}
	if len(merged) == 0 {
		return nil, errors.New("source not found")
	}
	return merged, nil
}

func (f *fakeTicketRepo) Unlink(ctx context.Context, id string) error {
	t, ok := f.tickets[id]
	if !ok {
		return errors.New("not found")
	}
	t.ParentTicketID = nil
	return nil
}

func (f *fakeTicketRepo) ListSubtasks(ctx context.Context, ticketID string) ([]domain.TicketSubtask, error) {
	subs := f.subtasks[ticketID]
	out := make([]domain.TicketSubtask, len(subs))
	copy(out, subs)
	return out, nil
}

func (f *fakeTicketRepo) GetSubtask(ctx context.Context, ticketID, subtaskID string) (*domain.TicketSubtask, error) {
	for _, s := range f.subtasks[ticketID] {
		if s.ID == subtaskID {
			cp := s
			return &cp, nil
		}
	}
	return nil, errors.New("subtask not found")
}

func (f *fakeTicketRepo) GetSubtaskImagePath(ctx context.Context, ticketID, subtaskID string) (*string, error) {
	return f.subtaskImagePaths[ticketID+":"+subtaskID], nil
}

func (f *fakeTicketRepo) CreateSubtask(ctx context.Context, ticketID, category string, customCategory *string, description string, imagePath *string, createdBy string) (*domain.TicketSubtask, error) {
	f.nextSubID++
	id := "sub-" + strconv.Itoa(f.nextSubID)
	var imageURL *string
	if imagePath != nil {
		u := "/api/v1/tickets/" + ticketID + "/subtasks/" + id + "/image"
		imageURL = &u
		f.subtaskImagePaths[ticketID+":"+id] = imagePath
	}
	s := domain.TicketSubtask{
		ID:             id,
		TicketID:       ticketID,
		Category:       category,
		CustomCategory: customCategory,
		Description:    description,
		ImageURL:       imageURL,
		CreatedBy:      domain.UserSummary{ID: createdBy, FullName: createdBy},
	}
	f.subtasks[ticketID] = append(f.subtasks[ticketID], s)
	return &s, nil
}

func (f *fakeTicketRepo) DeleteSubtask(ctx context.Context, ticketID, subtaskID string) error {
	list := f.subtasks[ticketID]
	for i := range list {
		if list[i].ID == subtaskID {
			f.subtasks[ticketID] = append(list[:i], list[i+1:]...)
			return nil
		}
	}
	return errors.New("subtask not found")
}

// fakeAlertSvc records every alert CreateAlert/SendNotificationEmail was
// called with, in separate lists.
type fakeAlertSvc struct {
	created []*alertDomain.Alert
	emailed []*alertDomain.Alert
}

func (f *fakeAlertSvc) CreateAlert(ctx context.Context, alert *alertDomain.Alert) error {
	f.created = append(f.created, alert)
	return nil
}

// SendNotificationEmail is what Feedback Loop actually calls (email-only,
// no in-app alert row — see the interface doc comment on why) — tracked
// separately from CreateAlert so a test can assert the in-app inbox was
// never touched.
func (f *fakeAlertSvc) SendNotificationEmail(ctx context.Context, alert *alertDomain.Alert) error {
	f.emailed = append(f.emailed, alert)
	return nil
}
func (f *fakeAlertSvc) GetUserAlerts(ctx context.Context, userID string, userRoles []string) ([]alertDomain.Alert, error) {
	return nil, nil
}
func (f *fakeAlertSvc) MarkAsRead(ctx context.Context, alertID, userID string) error { return nil }
func (f *fakeAlertSvc) MarkAllAsRead(ctx context.Context, userID string, userRoles []string) error {
	return nil
}
func (f *fakeAlertSvc) DeleteAlert(ctx context.Context, alertID, userID string, userRoles []string) error {
	return nil
}

// fakeFieldMemory records every RecordFieldSuggestions call.
type fakeFieldMemory struct {
	lastEntries map[string][]string
}

func (f *fakeFieldMemory) RecordFieldSuggestions(ctx context.Context, entries map[string][]string) error {
	f.lastEntries = entries
	return nil
}

func TestCreateTicket_Validation(t *testing.T) {
	t.Run("category is required", func(t *testing.T) {
		svc := NewTicketService(newFakeTicketRepo(), &fakeAlertSvc{}, &fakeFieldMemory{})
		_, err := svc.CreateTicket(context.Background(), &domain.CreateTicketRequest{Description: "x"}, "user-1")
		if !errors.Is(err, domain.ErrValidation) {
			t.Fatalf("expected ErrValidation, got %v", err)
		}
	})

	t.Run("description is required", func(t *testing.T) {
		svc := NewTicketService(newFakeTicketRepo(), &fakeAlertSvc{}, &fakeFieldMemory{})
		_, err := svc.CreateTicket(context.Background(), &domain.CreateTicketRequest{Category: "Bug Report"}, "user-1")
		if !errors.Is(err, domain.ErrValidation) {
			t.Fatalf("expected ErrValidation, got %v", err)
		}
	})

	t.Run("Other category requires custom_category", func(t *testing.T) {
		svc := NewTicketService(newFakeTicketRepo(), &fakeAlertSvc{}, &fakeFieldMemory{})
		_, err := svc.CreateTicket(context.Background(), &domain.CreateTicketRequest{Category: "Other", Description: "x"}, "user-1")
		if !errors.Is(err, domain.ErrValidation) {
			t.Fatalf("expected ErrValidation, got %v", err)
		}
	})
}

// TestCreateTicket_NotifiesAndRemembers covers the two integration points:
// the Super Admin broadcast alert (in-app + email in one call) and Field
// Memory recording a custom "Other" category for future suggestion.
func TestCreateTicket_NotifiesAndRemembers(t *testing.T) {
	repo := newFakeTicketRepo()
	alerts := &fakeAlertSvc{}
	fields := &fakeFieldMemory{}
	svc := NewTicketService(repo, alerts, fields)

	custom := "Notification Preferences"
	ticket, err := svc.CreateTicket(context.Background(), &domain.CreateTicketRequest{
		Category:       "Other",
		CustomCategory: &custom,
		Description:    "Would like a digest email instead of one per alert",
	}, "user-1")
	if err != nil {
		t.Fatalf("CreateTicket: %v", err)
	}
	if ticket.Status != domain.StatusOpen {
		t.Fatalf("expected new ticket to be OPEN, got %s", ticket.Status)
	}

	// Email-only: the Tickets badge is the in-app signal, so this must never
	// write a row into the general Alerts inbox (CreateAlert untouched).
	if len(alerts.created) != 0 {
		t.Fatalf("expected no in-app alert row, got %d", len(alerts.created))
	}
	if len(alerts.emailed) != 1 {
		t.Fatalf("expected exactly one notification email, got %d", len(alerts.emailed))
	}
	if alerts.emailed[0].TargetRole != "SUPER_ADMIN" {
		t.Fatalf("expected email broadcast to SUPER_ADMIN, got target_role=%q", alerts.emailed[0].TargetRole)
	}
	if alerts.emailed[0].Type != "FEEDBACK_SUBMITTED" {
		t.Fatalf("expected FEEDBACK_SUBMITTED email type, got %q", alerts.emailed[0].Type)
	}

	got := fields.lastEntries["ticket_category_other"]
	if len(got) != 1 || got[0] != custom {
		t.Fatalf("expected custom category %q remembered via Field Memory, got %v", custom, got)
	}
}

// TestCreateTicket_StandardCategoryDoesNotTouchFieldMemory covers the
// opposite path: choosing a fixed category (not Other) must never write to
// Field Memory — there's no custom text to remember.
func TestCreateTicket_StandardCategoryDoesNotTouchFieldMemory(t *testing.T) {
	repo := newFakeTicketRepo()
	fields := &fakeFieldMemory{}
	svc := NewTicketService(repo, &fakeAlertSvc{}, fields)

	_, err := svc.CreateTicket(context.Background(), &domain.CreateTicketRequest{
		Category:    "Bug Report",
		Description: "Save button does nothing on the Pricing tab",
	}, "user-1")
	if err != nil {
		t.Fatalf("CreateTicket: %v", err)
	}
	if fields.lastEntries != nil {
		t.Fatalf("expected Field Memory untouched for a standard category, got %v", fields.lastEntries)
	}
}

func TestGetTicket_OwnershipEnforced(t *testing.T) {
	repo := newFakeTicketRepo()
	svc := NewTicketService(repo, &fakeAlertSvc{}, &fakeFieldMemory{})

	ticket, err := svc.CreateTicket(context.Background(), &domain.CreateTicketRequest{
		Category: "Bug Report", Description: "x",
	}, "owner-1")
	if err != nil {
		t.Fatalf("CreateTicket: %v", err)
	}

	t.Run("owner can view their own ticket", func(t *testing.T) {
		if _, err := svc.GetTicket(context.Background(), ticket.ID, "owner-1", false); err != nil {
			t.Fatalf("expected owner to view their ticket, got: %v", err)
		}
	})
	t.Run("Super Admin can view any ticket", func(t *testing.T) {
		if _, err := svc.GetTicket(context.Background(), ticket.ID, "someone-else", true); err != nil {
			t.Fatalf("expected Super Admin to view any ticket, got: %v", err)
		}
	})
	t.Run("a different non-admin user is forbidden", func(t *testing.T) {
		_, err := svc.GetTicket(context.Background(), ticket.ID, "someone-else", false)
		if !errors.Is(err, domain.ErrForbidden) {
			t.Fatalf("expected ErrForbidden, got: %v", err)
		}
	})
}

// TestGetTicketImagePath_OwnershipEnforced mirrors GetTicket's rule exactly
// — same three cases — since the handler's attachment route relies on this
// method for its entire authorization check.
func TestGetTicketImagePath_OwnershipEnforced(t *testing.T) {
	repo := newFakeTicketRepo()
	svc := NewTicketService(repo, &fakeAlertSvc{}, &fakeFieldMemory{})

	path := "abc123.jpg"
	ticket, err := svc.CreateTicket(context.Background(), &domain.CreateTicketRequest{
		Category: "Bug Report", Description: "x", ImagePath: &path,
	}, "owner-1")
	if err != nil {
		t.Fatalf("CreateTicket: %v", err)
	}

	t.Run("owner can fetch their own attachment path", func(t *testing.T) {
		got, err := svc.GetTicketImagePath(context.Background(), ticket.ID, "owner-1", false)
		if err != nil {
			t.Fatalf("expected owner to fetch the path, got: %v", err)
		}
		if got == nil || *got != path {
			t.Fatalf("expected %q, got: %v", path, got)
		}
	})
	t.Run("Super Admin can fetch any attachment path", func(t *testing.T) {
		if _, err := svc.GetTicketImagePath(context.Background(), ticket.ID, "someone-else", true); err != nil {
			t.Fatalf("expected Super Admin to fetch it, got: %v", err)
		}
	})
	t.Run("a different non-admin user is forbidden", func(t *testing.T) {
		_, err := svc.GetTicketImagePath(context.Background(), ticket.ID, "someone-else", false)
		if !errors.Is(err, domain.ErrForbidden) {
			t.Fatalf("expected ErrForbidden, got: %v", err)
		}
	})
}

// TestUpdateStatus_LogsAndNotifiesOnResolve covers the status lifecycle:
// a real transition writes history and, only on RESOLVED, notifies the
// reporter back.
func TestUpdateStatus_LogsAndNotifiesOnResolve(t *testing.T) {
	repo := newFakeTicketRepo()
	alerts := &fakeAlertSvc{}
	svc := NewTicketService(repo, alerts, &fakeFieldMemory{})

	ticket, _ := svc.CreateTicket(context.Background(), &domain.CreateTicketRequest{
		Category: "Bug Report", Description: "x",
	}, "reporter-1")
	// CreateTicket itself already fired the SUPER_ADMIN submission email —
	// that's the baseline every assertion below counts from.
	afterCreateEmailCount := len(alerts.emailed)

	if err := svc.UpdateStatus(context.Background(), ticket.ID, &domain.UpdateTicketStatusRequest{Status: domain.StatusInProgress}, "admin-1"); err != nil {
		t.Fatalf("UpdateStatus: %v", err)
	}
	if len(repo.lastHistory) != 1 || repo.lastHistory[0].ToStatus != domain.StatusInProgress {
		t.Fatalf("expected one history entry to IN_PROGRESS, got %+v", repo.lastHistory)
	}
	if len(alerts.emailed) != afterCreateEmailCount {
		t.Fatalf("expected no new notification on IN_PROGRESS, got %d new", len(alerts.emailed)-afterCreateEmailCount)
	}

	if err := svc.UpdateStatus(context.Background(), ticket.ID, &domain.UpdateTicketStatusRequest{Status: domain.StatusResolved}, "admin-1"); err != nil {
		t.Fatalf("UpdateStatus: %v", err)
	}
	if len(repo.lastHistory) != 2 || repo.lastHistory[1].ToStatus != domain.StatusResolved {
		t.Fatalf("expected a second history entry to RESOLVED, got %+v", repo.lastHistory)
	}
	// Never touches the in-app Alerts inbox — email only, both times.
	if len(alerts.created) != 0 {
		t.Fatalf("expected no in-app alert rows at all, got %d", len(alerts.created))
	}
	resolveEmail := alerts.emailed[len(alerts.emailed)-1]
	if len(alerts.emailed) != afterCreateEmailCount+1 || resolveEmail.Type != "FEEDBACK_RESOLVED" {
		t.Fatalf("expected exactly one new FEEDBACK_RESOLVED email to the reporter, got %+v", alerts.emailed)
	}
	if resolveEmail.UserID == nil || *resolveEmail.UserID != "reporter-1" {
		t.Fatalf("expected the resolve email addressed to the reporter, got %+v", resolveEmail.UserID)
	}
}

func TestUpdateStatus_RejectsUnknownStatus(t *testing.T) {
	repo := newFakeTicketRepo()
	svc := NewTicketService(repo, &fakeAlertSvc{}, &fakeFieldMemory{})
	ticket, _ := svc.CreateTicket(context.Background(), &domain.CreateTicketRequest{Category: "Bug Report", Description: "x"}, "user-1")

	err := svc.UpdateStatus(context.Background(), ticket.ID, &domain.UpdateTicketStatusRequest{Status: "CLOSED_FOREVER"}, "admin-1")
	if !errors.Is(err, domain.ErrValidation) {
		t.Fatalf("expected ErrValidation for an unknown status, got %v", err)
	}
}

// TestUpdateStatus_SameStatusIsANoOp covers resubmitting the same status —
// must not write a spurious history entry.
func TestUpdateStatus_SameStatusIsANoOp(t *testing.T) {
	repo := newFakeTicketRepo()
	svc := NewTicketService(repo, &fakeAlertSvc{}, &fakeFieldMemory{})
	ticket, _ := svc.CreateTicket(context.Background(), &domain.CreateTicketRequest{Category: "Bug Report", Description: "x"}, "user-1")

	if err := svc.UpdateStatus(context.Background(), ticket.ID, &domain.UpdateTicketStatusRequest{Status: domain.StatusOpen}, "admin-1"); err != nil {
		t.Fatalf("UpdateStatus: %v", err)
	}
	if len(repo.lastHistory) != 0 {
		t.Fatalf("expected no history entry for a same-status resubmission, got %+v", repo.lastHistory)
	}
}

func TestMergeAndResolveSync(t *testing.T) {
	repo := newFakeTicketRepo()
	alerts := &fakeAlertSvc{}
	svc := NewTicketService(repo, alerts, &fakeFieldMemory{})

	t1, _ := svc.CreateTicket(context.Background(), &domain.CreateTicketRequest{Category: "Bug Report", Description: "Stage 2 crash"}, "user-1")
	t2, _ := svc.CreateTicket(context.Background(), &domain.CreateTicketRequest{Category: "Bug Report", Description: "Stage 3 crash"}, "user-2")
	t3, _ := svc.CreateTicket(context.Background(), &domain.CreateTicketRequest{Category: "Bug Report", Description: "Duplicate by user-1"}, "user-1")

	if err := svc.MergeTicket(context.Background(), t1.ID, t1.ID, "admin-1"); !errors.Is(err, domain.ErrValidation) {
		t.Fatalf("self merge should fail validation, got %v", err)
	}
	if err := svc.MergeTicket(context.Background(), t2.ID, t1.ID, "admin-1"); err != nil {
		t.Fatalf("merge t2 into t1: %v", err)
	}
	if err := svc.MergeTicket(context.Background(), t3.ID, t1.ID, "admin-1"); err != nil {
		t.Fatalf("merge t3 into t1: %v", err)
	}

	// Open count & AllTickets list must count only the 1 primary complaint.
	openCnt, _ := svc.CountOpen(context.Background())
	if openCnt != 1 {
		t.Fatalf("expected 1 unique open complaint, got %d", openCnt)
	}
	page, _ := svc.ListAllTickets(context.Background(), domain.ListTicketsParams{})
	if len(page.Items) != 1 || page.Items[0].LinkedCount != 2 {
		t.Fatalf("expected 1 grouped row with LinkedCount=2, got %+v", page.Items)
	}

	// Updating a merged child directly is blocked to keep status in sync.
	if err := svc.UpdateStatus(context.Background(), t2.ID, &domain.UpdateTicketStatusRequest{Status: domain.StatusResolved}, "admin-1"); !errors.Is(err, domain.ErrValidation) {
		t.Fatalf("direct status change on child should return ErrValidation, got %v", err)
	}

	beforeResolveEmails := len(alerts.emailed)
	note := "Fixed duplicate dialogs"
	if err := svc.UpdateStatus(context.Background(), t1.ID, &domain.UpdateTicketStatusRequest{Status: domain.StatusResolved, Note: &note}, "admin-1"); err != nil {
		t.Fatalf("resolve primary: %v", err)
	}

	// Child tickets must now be RESOLVED, and unique reporters (user-1, user-2) emailed once each.
	if repo.tickets[t2.ID].Status != domain.StatusResolved || repo.tickets[t3.ID].Status != domain.StatusResolved {
		t.Fatalf("expected linked tickets resolved, got t2=%s t3=%s", repo.tickets[t2.ID].Status, repo.tickets[t3.ID].Status)
	}
	sentEmails := alerts.emailed[beforeResolveEmails:]
	if len(sentEmails) != 2 {
		t.Fatalf("expected 2 deduplicated resolution emails (user-1 & user-2), got %d", len(sentEmails))
	}

	// Unlink t2 back to standalone.
	if err := svc.UnlinkTicket(context.Background(), t2.ID, "admin-1"); err != nil {
		t.Fatalf("unlink t2: %v", err)
	}
	if repo.tickets[t2.ID].ParentTicketID != nil {
		t.Fatalf("expected t2 parent cleared")
	}
}

func TestTicketSubtickets(t *testing.T) {
	repo := newFakeTicketRepo()
	alerts := &fakeAlertSvc{}
	fields := &fakeFieldMemory{}
	svc := NewTicketService(repo, alerts, fields)

	t1, err := svc.CreateTicket(context.Background(), &domain.CreateTicketRequest{
		Category:    "Pricing & OEM Workspace",
		Description: "Stage 4 GST total mismatch",
	}, "bid-exec-1")
	if err != nil {
		t.Fatalf("CreateTicket: %v", err)
	}

	// Owner creates a sub-ticket with description + screenshot (category inherits from parent if omitted).
	img := "shot-1.png"
	s1, err := svc.AddSubtask(context.Background(), t1.ID, &domain.CreateSubtaskRequest{
		Description: "Another row shows wrong GST after refresh",
		ImagePath:   &img,
	}, "bid-exec-1", []string{"BID_EXECUTIVE"})
	if err != nil {
		t.Fatalf("AddSubtask by owner: %v", err)
	}
	if s1.Category != "Pricing & OEM Workspace" {
		t.Fatalf("expected inherited category, got %q", s1.Category)
	}
	if s1.ImageURL == nil {
		t.Fatalf("expected image_url on sub-ticket")
	}

	// Owner and Super Admin can fetch sub-ticket screenshot; unrelated user is forbidden.
	gotPath, err := svc.GetSubtaskImagePathForRoles(context.Background(), t1.ID, s1.ID, "bid-exec-1", []string{"BID_EXECUTIVE"})
	if err != nil || gotPath == nil || *gotPath != img {
		t.Fatalf("expected owner to fetch sub-ticket image, got path=%v err=%v", gotPath, err)
	}
	if _, err := svc.GetSubtaskImagePathForRoles(context.Background(), t1.ID, s1.ID, "other-user", []string{"FINANCE"}); !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("expected unrelated user to be forbidden from viewing ticket image, got %v", err)
	}
	if _, err := svc.GetTicketForRoles(context.Background(), t1.ID, "other-user", []string{"FINANCE"}); !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("expected unrelated user to be forbidden from viewing ticket, got %v", err)
	}

	// Custom "Other" category validates custom_category and records it to Field Memory.
	if _, err := svc.AddSubtask(context.Background(), t1.ID, &domain.CreateSubtaskRequest{
		Category:    "Other",
		Description: "Missing export button",
	}, "bid-exec-1", []string{"BID_EXECUTIVE"}); !errors.Is(err, domain.ErrValidation) {
		t.Fatalf("expected ErrValidation when Other lacks custom_category, got %v", err)
	}
	custom := "PDF Export"
	if _, err := svc.AddSubtask(context.Background(), t1.ID, &domain.CreateSubtaskRequest{
		Category:       "Other",
		CustomCategory: &custom,
		Description:    "Missing export button",
	}, "bid-exec-1", []string{"BID_EXECUTIVE"}); err != nil {
		t.Fatalf("expected valid Other sub-ticket, got %v", err)
	}
	if got := fields.lastEntries["ticket_category_other"]; len(got) != 1 || got[0] != custom {
		t.Fatalf("expected custom category remembered in Field Memory, got %v", got)
	}

	// Super Admin can add a sub-ticket; unrelated user cannot delete owner's sub-ticket.
	if _, err := svc.AddSubtask(context.Background(), t1.ID, &domain.CreateSubtaskRequest{
		Category:    "Bug Report",
		Description: "Reproduced on staging too",
	}, "sadmin-1", []string{"SUPER_ADMIN"}); err != nil {
		t.Fatalf("SUPER_ADMIN should be able to add sub-ticket: %v", err)
	}
	if err := svc.DeleteSubtask(context.Background(), t1.ID, s1.ID, "other-user", []string{"FINANCE"}); !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("expected ErrForbidden deleting another user's sub-ticket, got %v", err)
	}
	if err := svc.DeleteSubtask(context.Background(), t1.ID, s1.ID, "bid-exec-1", []string{"BID_EXECUTIVE"}); err != nil {
		t.Fatalf("creator should delete own sub-ticket: %v", err)
	}
}
