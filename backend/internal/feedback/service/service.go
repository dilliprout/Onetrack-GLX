package service

import (
	"context"
	"fmt"
	"strings"

	alertDomain "github.com/onetrack/backend/internal/alert/domain"
	"github.com/onetrack/backend/internal/feedback/domain"
)

type ticketService struct {
	repo     domain.TicketRepository
	alertSvc alertDomain.AlertService
	fields   domain.FieldMemory
}

func NewTicketService(repo domain.TicketRepository, alertSvc alertDomain.AlertService, fields domain.FieldMemory) domain.TicketService {
	return &ticketService{repo: repo, alertSvc: alertSvc, fields: fields}
}

func (s *ticketService) CreateTicket(ctx context.Context, req *domain.CreateTicketRequest, userID string) (*domain.TicketResponse, error) {
	category := strings.TrimSpace(req.Category)
	description := strings.TrimSpace(req.Description)
	if category == "" {
		return nil, fmt.Errorf("%w: category is required", domain.ErrValidation)
	}
	if description == "" {
		return nil, fmt.Errorf("%w: description is required", domain.ErrValidation)
	}

	var customCategory *string
	if category == "Other" {
		custom := ""
		if req.CustomCategory != nil {
			custom = strings.TrimSpace(*req.CustomCategory)
		}
		if custom == "" {
			return nil, fmt.Errorf("%w: describe the category when choosing Other", domain.ErrValidation)
		}
		customCategory = &custom
	}

	t := &domain.Ticket{
		UserID:         userID,
		Category:       category,
		CustomCategory: customCategory,
		Description:    description,
		Status:         domain.StatusOpen,
		ImagePath:      req.ImagePath,
	}
	if err := s.repo.Create(ctx, t); err != nil {
		return nil, fmt.Errorf("create ticket: %w", err)
	}

	// Field Memory: a custom "Other" category gets remembered and suggested
	// next time, the same way any other free-text field does. Best-effort —
	// never blocks ticket creation.
	if customCategory != nil && s.fields != nil {
		_ = s.fields.RecordFieldSuggestions(ctx, map[string][]string{"ticket_category_other": {*customCategory}})
	}

	// Email every Super Admin — the Tickets tab's own badge is the in-app
	// signal, so this only sends the email side (SendNotificationEmail),
	// not a duplicate row in the general Alerts inbox.
	if s.alertSvc != nil {
		displayCategory := category
		if customCategory != nil {
			displayCategory = *customCategory
		}
		_ = s.alertSvc.SendNotificationEmail(ctx, &alertDomain.Alert{
			TargetRole: "SUPER_ADMIN",
			CreatedBy:  &userID,
			Type:       "FEEDBACK_SUBMITTED",
			Title:      fmt.Sprintf("New feedback: %s", displayCategory),
			Message:    description,
		})
	}

	return s.repo.GetByID(ctx, t.ID)
}

func hasTicketRole(roles []string, target string) bool {
	for _, r := range roles {
		if strings.EqualFold(strings.TrimSpace(r), target) {
			return true
		}
	}
	return false
}

func hasTicketAccess(t *domain.TicketResponse, requesterID string, requesterRoles []string) bool {
	if hasTicketRole(requesterRoles, "SUPER_ADMIN") || t.Reporter.ID == requesterID {
		return true
	}
	for _, rep := range t.LinkedReports {
		if rep.Reporter.ID == requesterID {
			return true
		}
	}
	for _, st := range t.Subtasks {
		if st.CreatedBy.ID == requesterID {
			return true
		}
	}
	return false
}

func (s *ticketService) GetTicket(ctx context.Context, id string, requesterID string, isSuperAdmin bool) (*domain.TicketResponse, error) {
	roles := []string{}
	if isSuperAdmin {
		roles = []string{"SUPER_ADMIN"}
	}
	return s.GetTicketForRoles(ctx, id, requesterID, roles)
}

func (s *ticketService) GetTicketForRoles(ctx context.Context, id string, requesterID string, requesterRoles []string) (*domain.TicketResponse, error) {
	t, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if !hasTicketAccess(t, requesterID, requesterRoles) {
		return nil, domain.ErrForbidden
	}
	return t, nil
}

func (s *ticketService) GetTicketImagePath(ctx context.Context, id string, requesterID string, isSuperAdmin bool) (*string, error) {
	roles := []string{}
	if isSuperAdmin {
		roles = []string{"SUPER_ADMIN"}
	}
	return s.GetTicketImagePathForRoles(ctx, id, requesterID, roles)
}

func (s *ticketService) GetTicketImagePathForRoles(ctx context.Context, id string, requesterID string, requesterRoles []string) (*string, error) {
	t, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if !hasTicketAccess(t, requesterID, requesterRoles) {
		return nil, domain.ErrForbidden
	}
	return s.repo.GetImagePath(ctx, id)
}

func (s *ticketService) ListMyTickets(ctx context.Context, userID string, params domain.ListTicketsParams) (*domain.TicketListPage, error) {
	params.UserID = userID
	return s.listPage(ctx, params)
}

func (s *ticketService) ListAllTickets(ctx context.Context, params domain.ListTicketsParams) (*domain.TicketListPage, error) {
	params.UserID = ""
	return s.listPage(ctx, params)
}

func (s *ticketService) listPage(ctx context.Context, params domain.ListTicketsParams) (*domain.TicketListPage, error) {
	items, nextCursor, hasMore, err := s.repo.List(ctx, params)
	if err != nil {
		return nil, err
	}
	return &domain.TicketListPage{Items: items, NextCursor: nextCursor, HasMore: hasMore}, nil
}

func (s *ticketService) UpdateStatus(ctx context.Context, id string, req *domain.UpdateTicketStatusRequest, actorID string) error {
	status := strings.TrimSpace(req.Status)
	if !domain.ValidStatuses[status] {
		return fmt.Errorf("%w: unknown status %q", domain.ErrValidation, status)
	}

	ticket, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return err
	}
	if ticket.ParentTicketID != nil {
		return fmt.Errorf("%w: this report is linked to a primary complaint; update the primary complaint instead or unlink it first", domain.ErrValidation)
	}
	linked, err := s.repo.ListLinked(ctx, id)
	if err != nil {
		return fmt.Errorf("list linked reports: %w", err)
	}

	var resolvedBy *string
	if status == domain.StatusResolved {
		resolvedBy = &actorID
	}

	primaryChanged := ticket.Status != status
	if primaryChanged {
		fromStatus := ticket.Status
		if err := s.repo.UpdateStatus(ctx, id, status, resolvedBy); err != nil {
			return fmt.Errorf("update ticket status: %w", err)
		}
		_ = s.repo.AddStatusHistory(ctx, &domain.TicketStatusHistoryInsert{
			TicketID:   id,
			FromStatus: &fromStatus,
			ToStatus:   status,
			ChangedBy:  actorID,
			Note:       req.Note,
		})
	}

	anyChildChanged := false
	for _, child := range linked {
		if child.Status == status {
			continue
		}
		anyChildChanged = true
		from := child.Status
		if err := s.repo.UpdateStatus(ctx, child.ID, status, resolvedBy); err != nil {
			return fmt.Errorf("sync linked report status: %w", err)
		}
		_ = s.repo.AddStatusHistory(ctx, &domain.TicketStatusHistoryInsert{
			TicketID:   child.ID,
			FromStatus: &from,
			ToStatus:   status,
			ChangedBy:  actorID,
			Note:       req.Note,
		})
	}

	if !primaryChanged && !anyChildChanged {
		return nil
	}

	// Email every unique affected reporter when the primary complaint is resolved.
	if status == domain.StatusResolved && primaryChanged && s.alertSvc != nil {
		emailedUsers := map[string]bool{}
		notifyUser := func(uid, msg string) {
			if uid == "" || emailedUsers[uid] {
				return
			}
			emailedUsers[uid] = true
			_ = s.alertSvc.SendNotificationEmail(ctx, &alertDomain.Alert{
				UserID:    &uid,
				CreatedBy: &actorID,
				Type:      "FEEDBACK_RESOLVED",
				Title:     "Your feedback was resolved",
				Message:   msg,
			})
		}
		notifyUser(ticket.Reporter.ID, ticket.Description)
		for _, child := range linked {
			notifyUser(child.Reporter.ID, child.Description)
		}
	}

	return nil
}

func (s *ticketService) MergeTicket(ctx context.Context, sourceID, targetID, actorID string) error {
	sourceID = strings.TrimSpace(sourceID)
	targetID = strings.TrimSpace(targetID)
	if sourceID == "" || targetID == "" {
		return fmt.Errorf("%w: target ticket is required", domain.ErrValidation)
	}
	if sourceID == targetID {
		return fmt.Errorf("%w: cannot merge a ticket into itself", domain.ErrValidation)
	}
	source, err := s.repo.GetByID(ctx, sourceID)
	if err != nil {
		return err
	}
	target, err := s.repo.GetByID(ctx, targetID)
	if err != nil {
		return err
	}
	if target.ParentTicketID != nil {
		return fmt.Errorf("%w: choose the primary complaint instead of an already-merged report", domain.ErrValidation)
	}
	if _, err := s.repo.Merge(ctx, sourceID, targetID); err != nil {
		return err
	}

	reporterName := source.Reporter.FullName
	if reporterName == "" {
		reporterName = source.Reporter.Username
	}
	mergeTargetNote := fmt.Sprintf("Merged duplicate report from %s", reporterName)
	_ = s.repo.AddStatusHistory(ctx, &domain.TicketStatusHistoryInsert{
		TicketID:   targetID,
		FromStatus: &target.Status,
		ToStatus:   target.Status,
		ChangedBy:  actorID,
		Note:       &mergeTargetNote,
	})
	mergeSourceNote := fmt.Sprintf("Grouped into primary complaint (%s)", target.Category)
	_ = s.repo.AddStatusHistory(ctx, &domain.TicketStatusHistoryInsert{
		TicketID:   sourceID,
		FromStatus: &source.Status,
		ToStatus:   target.Status,
		ChangedBy:  actorID,
		Note:       &mergeSourceNote,
	})
	return nil
}

func (s *ticketService) UnlinkTicket(ctx context.Context, id, actorID string) error {
	ticket, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return err
	}
	if ticket.ParentTicketID == nil {
		return fmt.Errorf("%w: ticket is not linked to a primary complaint", domain.ErrValidation)
	}
	parentID := *ticket.ParentTicketID
	if err := s.repo.Unlink(ctx, id); err != nil {
		return fmt.Errorf("unlink ticket: %w", err)
	}
	unlinkNote := "Unlinked from primary complaint"
	_ = s.repo.AddStatusHistory(ctx, &domain.TicketStatusHistoryInsert{
		TicketID:   id,
		FromStatus: &ticket.Status,
		ToStatus:   ticket.Status,
		ChangedBy:  actorID,
		Note:       &unlinkNote,
	})
	parent, pErr := s.repo.GetByID(ctx, parentID)
	if pErr == nil {
		name := ticket.Reporter.FullName
		if name == "" {
			name = ticket.Reporter.Username
		}
		note := fmt.Sprintf("Unlinked report from %s", name)
		_ = s.repo.AddStatusHistory(ctx, &domain.TicketStatusHistoryInsert{
			TicketID:   parentID,
			FromStatus: &parent.Status,
			ToStatus:   parent.Status,
			ChangedBy:  actorID,
			Note:       &note,
		})
	}
	return nil
}

func (s *ticketService) GetStatusHistory(ctx context.Context, id string, requesterID string, isSuperAdmin bool) ([]domain.TicketStatusEvent, error) {
	roles := []string{}
	if isSuperAdmin {
		roles = []string{"SUPER_ADMIN"}
	}
	return s.GetStatusHistoryForRoles(ctx, id, requesterID, roles)
}

func (s *ticketService) GetStatusHistoryForRoles(ctx context.Context, id string, requesterID string, requesterRoles []string) ([]domain.TicketStatusEvent, error) {
	ticket, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if !hasTicketAccess(ticket, requesterID, requesterRoles) {
		return nil, domain.ErrForbidden
	}
	return s.repo.GetStatusHistory(ctx, id)
}

func (s *ticketService) CountOpen(ctx context.Context) (int, error) {
	return s.repo.CountOpen(ctx)
}

func (s *ticketService) AddSubtask(ctx context.Context, ticketID string, req *domain.CreateSubtaskRequest, actorID string, actorRoles []string) (*domain.TicketSubtask, error) {
	description := strings.TrimSpace(req.Description)
	if description == "" {
		return nil, fmt.Errorf("%w: description is required", domain.ErrValidation)
	}
	ticket, err := s.repo.GetByID(ctx, ticketID)
	if err != nil {
		return nil, err
	}
	if !hasTicketAccess(ticket, actorID, actorRoles) {
		return nil, domain.ErrForbidden
	}

	category := strings.TrimSpace(req.Category)
	var customCategory *string
	if category == "" {
		category = ticket.Category
		customCategory = ticket.CustomCategory
	} else if category == "Other" {
		custom := ""
		if req.CustomCategory != nil {
			custom = strings.TrimSpace(*req.CustomCategory)
		}
		if custom == "" {
			return nil, fmt.Errorf("%w: describe the category when choosing Other", domain.ErrValidation)
		}
		customCategory = &custom
	}

	subtask, err := s.repo.CreateSubtask(ctx, ticketID, category, customCategory, description, req.ImagePath, actorID)
	if err != nil {
		return nil, err
	}

	if customCategory != nil && s.fields != nil && req.Category == "Other" {
		_ = s.fields.RecordFieldSuggestions(ctx, map[string][]string{"ticket_category_other": {*customCategory}})
	}

	if s.alertSvc != nil && !hasTicketRole(actorRoles, "SUPER_ADMIN") {
		displayCategory := category
		if customCategory != nil {
			displayCategory = *customCategory
		}
		_ = s.alertSvc.SendNotificationEmail(ctx, &alertDomain.Alert{
			TargetRole: "SUPER_ADMIN",
			CreatedBy:  &actorID,
			Type:       "FEEDBACK_SUBMITTED",
			Title:      fmt.Sprintf("New sub-ticket: %s", displayCategory),
			Message:    description,
		})
	}
	return subtask, nil
}

func (s *ticketService) GetSubtaskImagePathForRoles(ctx context.Context, ticketID, subtaskID, requesterID string, requesterRoles []string) (*string, error) {
	ticket, err := s.repo.GetByID(ctx, ticketID)
	if err != nil {
		return nil, err
	}
	if !hasTicketAccess(ticket, requesterID, requesterRoles) {
		return nil, domain.ErrForbidden
	}
	return s.repo.GetSubtaskImagePath(ctx, ticketID, subtaskID)
}

func (s *ticketService) DeleteSubtask(ctx context.Context, ticketID, subtaskID string, actorID string, actorRoles []string) error {
	ticket, err := s.repo.GetByID(ctx, ticketID)
	if err != nil {
		return err
	}
	if !hasTicketAccess(ticket, actorID, actorRoles) {
		return domain.ErrForbidden
	}
	existing, err := s.repo.GetSubtask(ctx, ticketID, subtaskID)
	if err != nil {
		return err
	}
	if !hasTicketRole(actorRoles, "SUPER_ADMIN") && existing.CreatedBy.ID != actorID {
		return domain.ErrForbidden
	}
	return s.repo.DeleteSubtask(ctx, ticketID, subtaskID)
}
