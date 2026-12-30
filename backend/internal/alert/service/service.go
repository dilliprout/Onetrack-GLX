package service

import (
	"context"
	"fmt"
	"html"
	"log"
	"strings"

	"github.com/onetrack/backend/internal/alert/domain"
	emailService "github.com/onetrack/backend/internal/platform/email"
	"github.com/onetrack/backend/internal/platform/roles"
	userDomain "github.com/onetrack/backend/internal/user/domain"
)

type alertService struct {
	repo     domain.AlertRepository
	userRepo userDomain.UserRepository
	emailSvc *emailService.EmailService
	// appBaseURL (APP_BASE_URL) prefixes an alert's Link for the email's
	// "Open in OneTrack" button; empty = no button, since a relative href
	// is useless in a mail client.
	appBaseURL string
	disabled   bool
}

func NewAlertService(repo domain.AlertRepository, userRepo userDomain.UserRepository, emailSvc *emailService.EmailService, appBaseURL string) domain.AlertService {
	return &alertService{
		repo:       repo,
		userRepo:   userRepo,
		emailSvc:   emailSvc,
		appBaseURL: strings.TrimRight(appBaseURL, "/"),
	}
}

// NewAlertServiceWithNotificationsDisabled also blocks in-app alerts when disabled.
func NewAlertServiceWithNotificationsDisabled(repo domain.AlertRepository, userRepo userDomain.UserRepository, emailSvc *emailService.EmailService, appBaseURL string, disabled bool) domain.AlertService {
	s := NewAlertService(repo, userRepo, emailSvc, appBaseURL).(*alertService)
	s.disabled = disabled
	return s
}

func (s *alertService) CreateAlert(ctx context.Context, alert *domain.Alert) error {
	if s.disabled {
		return fmt.Errorf("notifications are disabled")
	}
	alert.Link = domain.SafeLink(alert.Link, alert.BidID)
	err := s.repo.CreateAlert(ctx, alert)
	if err != nil {
		return err
	}

	// Trigger email dispatch if EmailService is present
	if s.emailSvc != nil {
		go s.dispatchAlertEmails(context.Background(), alert)
	}

	return nil
}

// SendNotificationEmail reuses the exact recipient-resolution and HTML
// template dispatchAlertEmails already has, without writing an in-app row —
// see the interface doc comment for when to reach for this instead of
// CreateAlert.
func (s *alertService) SendNotificationEmail(ctx context.Context, alert *domain.Alert) error {
	if s.disabled {
		return fmt.Errorf("notifications are disabled")
	}
	alert.Link = domain.SafeLink(alert.Link, alert.BidID)
	if s.emailSvc != nil {
		go s.dispatchAlertEmails(context.Background(), alert)
	}
	return nil
}

func (s *alertService) dispatchAlertEmails(ctx context.Context, alert *domain.Alert) {
	recipients := []string{}
	// Set only for a direct-to-user alert, so the footer can name the actual
	// recipient instead of falling back to "All Department Personnel" — that
	// fallback is for role-broadcast alerts, not ones aimed at one person.
	recipientName := ""

	if s.userRepo != nil {
		if alert.UserID != nil && *alert.UserID != "" {
			u, err := s.userRepo.GetByID(ctx, *alert.UserID)
			if err == nil && u != nil {
				if u.Email != nil && *u.Email != "" {
					recipients = append(recipients, *u.Email)
				}
				recipientName = u.FullName
				if recipientName == "" {
					recipientName = u.Username
				}
			}
		} else if alert.TargetRole != "" {
			// A target role reaches everyone holding it directly or through an
			// organisation role that acts as it (e.g. FINANCE -> Finance
			// Manager/Executive); "ALL" is the one unfiltered query.
			targets := []string{""}
			if alert.TargetRole != "ALL" {
				targets = roles.Holders(alert.TargetRole)
			}
			seen := map[string]bool{}
			for _, role := range targets {
				users, _, err := s.userRepo.List(ctx, userDomain.ListUsersParams{
					Role:  role,
					Limit: 100,
				})
				if err != nil {
					continue
				}
				for _, u := range users {
					if u.Email != nil && *u.Email != "" && !seen[*u.Email] {
						seen[*u.Email] = true
						recipients = append(recipients, *u.Email)
					}
				}
			}
			// If specific role returned no email addresses, query all active users
			if len(recipients) == 0 {
				allUsers, _, err := s.userRepo.List(ctx, userDomain.ListUsersParams{Limit: 100})
				if err == nil {
					for _, u := range allUsers {
						if u.Email != nil && *u.Email != "" {
							recipients = append(recipients, *u.Email)
						}
					}
				}
			}
		}
	}

	// Log attempt
	log.Printf("[AlertService] Dispatching alert '%s' to %d recipients (Role: %s)", alert.Title, len(recipients), alert.TargetRole)

	if len(recipients) > 0 {
		roleDisplay := recipientName
		if roleDisplay == "" {
			roleDisplay = alert.TargetRole
			if roleDisplay == "" || roleDisplay == "ALL" {
				roleDisplay = "All Department Personnel"
			}
		}

		subject, htmlBody := s.buildAlertEmail(ctx, alert, roleDisplay)
		attachments := append([]*domain.Attachment{}, alert.Attachments...)
		if alert.Attachment != nil {
			attachments = append(attachments, alert.Attachment)
		}
		_ = s.emailSvc.SendEmailWithAttachments(recipients, subject, htmlBody, attachments)
	}
}

func (s *alertService) resolveAlertBidContext(ctx context.Context, alert *domain.Alert) (string, string) {
	if alert == nil {
		return "", ""
	}
	bidNumber := strings.TrimSpace(alert.BidNumber)
	accountName := strings.TrimSpace(alert.AccountName)
	if (bidNumber == "" || accountName == "") && alert.BidID != nil && strings.TrimSpace(*alert.BidID) != "" {
		if provider, ok := s.repo.(domain.BidContextProvider); ok {
			if bNo, acct, err := provider.GetBidContext(ctx, strings.TrimSpace(*alert.BidID)); err == nil {
				if bidNumber == "" {
					bidNumber = strings.TrimSpace(bNo)
				}
				if accountName == "" {
					accountName = strings.TrimSpace(acct)
				}
			}
		}
	}
	return bidNumber, accountName
}

func formatAlertEmailSubject(alertTitle, bidNumber, accountName string) string {
	lowerTitle := strings.ToLower(alertTitle)
	var tags []string
	if bidNumber != "" && !strings.Contains(lowerTitle, strings.ToLower(bidNumber)) {
		tags = append(tags, bidNumber)
	}
	if accountName != "" && !strings.Contains(lowerTitle, strings.ToLower(accountName)) {
		tags = append(tags, accountName)
	}
	if len(tags) == 0 {
		return fmt.Sprintf("[OneTrack Alert] %s", alertTitle)
	}
	return fmt.Sprintf("[OneTrack Alert] [%s] %s", strings.Join(tags, " | "), alertTitle)
}

func renderBidContextBanner(hasBidID bool, bidNumber, accountName string) string {
	if !hasBidID && bidNumber == "" && accountName == "" {
		return ""
	}
	bidNoDisplay := bidNumber
	if bidNoDisplay == "" {
		bidNoDisplay = "N/A"
	}
	accountDisplay := accountName
	if accountDisplay == "" {
		accountDisplay = "N/A"
	}
	return fmt.Sprintf(`
		<div style="margin: 0 0 16px 0; padding: 10px 14px; border-radius: 8px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #4f46e5; font-size: 13px; color: #334155;">
			<span style="display: inline-block; margin-right: 18px;"><span style="color: #64748b;">Bid Number:</span> <strong style="color: #0f172a;">%s</strong></span>
			<span style="display: inline-block;"><span style="color: #64748b;">Account Name:</span> <strong style="color: #0f172a;">%s</strong></span>
		</div>`, html.EscapeString(bidNoDisplay), html.EscapeString(accountDisplay))
}

func (s *alertService) buildAlertEmail(ctx context.Context, alert *domain.Alert, roleDisplay string) (string, string) {
	bidNumber, accountName := s.resolveAlertBidContext(ctx, alert)
	hasBidID := alert.BidID != nil && strings.TrimSpace(*alert.BidID) != ""
	bidBanner := renderBidContextBanner(hasBidID, bidNumber, accountName)

	formattedMessage := alert.Message
	if !strings.Contains(formattedMessage, "<table") && !strings.Contains(formattedMessage, "<div") && !strings.Contains(formattedMessage, "<p") {
		formattedMessage = strings.ReplaceAll(formattedMessage, "\n", "<br/>")
	}

	openButton := ""
	if s.appBaseURL != "" && alert.Link != "" {
		openButton = fmt.Sprintf(`<div style="margin: 20px 0 4px 0;"><a href="%s" style="display: inline-block; background-color: #4f46e5; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 600; padding: 10px 18px; border-radius: 8px;">Open in OneTrack &rarr;</a></div>`, html.EscapeString(s.appBaseURL+alert.Link))
	}

	htmlBody := fmt.Sprintf(`
		<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; padding: 24px; color: #1e293b; max-width: 740px; margin: auto; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
			<div style="background: linear-gradient(135deg, #4f46e5 0%%, #6366f1 100%%); padding: 16px 24px; border-radius: 8px; color: #ffffff;">
				<h2 style="margin: 0; font-size: 18px; font-weight: 600; letter-spacing: -0.02em;">OneTrack Alert: %s</h2>
			</div>
			<div style="padding: 20px 4px 16px 4px;">
				%s
				<div style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0 0 16px 0;">%s</div>
				%s
				<div style="display: inline-block; background-color: #f1f5f9; border-radius: 6px; padding: 6px 12px; margin-top: 12px;">
					<span style="font-size: 12px; color: #64748b; font-weight: 500;">Target Role / Recipient: <strong style="color: #0f172a;">%s</strong></span>
				</div>
			</div>
			<div style="border-top: 1px solid #e2e8f0; padding-top: 16px; margin-top: 16px; font-size: 12px; color: #94a3b8; text-align: center;">
				This is an automated system notification from OneTrack Enterprise Tender Management System.
			</div>
		</div>
	`, html.EscapeString(alert.Title), bidBanner, formattedMessage, openButton, html.EscapeString(roleDisplay))

	return formatAlertEmailSubject(alert.Title, bidNumber, accountName), htmlBody
}

func (s *alertService) GetUserAlerts(ctx context.Context, userID string, userRoles []string) ([]domain.Alert, error) {
	return s.repo.GetUserAlerts(ctx, userID, userRoles)
}

func (s *alertService) MarkAsRead(ctx context.Context, alertID string, userID string) error {
	return s.repo.MarkAsRead(ctx, alertID, userID)
}

func (s *alertService) MarkAllAsRead(ctx context.Context, userID string, userRoles []string) error {
	return s.repo.MarkAllAsRead(ctx, userID, userRoles)
}

func (s *alertService) DeleteAlert(ctx context.Context, alertID string, userID string, userRoles []string) error {
	return s.repo.DeleteAlert(ctx, alertID, userID, userRoles)
}
