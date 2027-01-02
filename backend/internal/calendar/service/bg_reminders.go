package service

import (
	"context"
	"fmt"
	"html"
	"log"
	"math"
	"time"

	alertDomain "github.com/onetrack/backend/internal/alert/domain"
	"github.com/onetrack/backend/internal/calendar/domain"
)

// remindBGDeadlines runs inside the existing WorkingCalendar scheduler pass.
// It reads the database-configured reminder window (default 30 days) — never
// hardcoded — and notifies FM, MD, and RM once per recipient per claim deadline
// threshold using calendar.task_notifications for deduplication.
func (s *workingCalendarService) remindBGDeadlines(ctx context.Context, now time.Time, budget int) int {
	if budget <= 0 {
		return 0
	}
	cfg, err := s.repo.GetBGNotificationConfig(ctx)
	if err != nil {
		log.Printf("[WorkingCalendar] BG notification config lookup failed: %v", err)
		return 0
	}
	if !cfg.NotifyFM && !cfg.NotifyMD && !cfg.NotifyRM {
		return 0
	}
	bgs, err := s.repo.ListActiveBGsForReminder(ctx)
	if err != nil {
		log.Printf("[WorkingCalendar] BG reminder lookup failed: %v", err)
		return 0
	}

	today := time.Date(now.UTC().Year(), now.UTC().Month(), now.UTC().Day(), 0, 0, 0, 0, time.UTC)
	sent := 0
	for _, bg := range bgs {
		if sent >= budget || ctx.Err() != nil {
			break
		}
		claimDay := time.Date(bg.ClaimEndDate.UTC().Year(), bg.ClaimEndDate.UTC().Month(), bg.ClaimEndDate.UTC().Day(), 0, 0, 0, 0, time.UTC)
		daysLeft := int(math.Round(claimDay.Sub(today).Hours() / 24))

		var ntype, alertType, title, message string
		dateTag := claimDay.Format("20060102")
		switch {
		case daysLeft < 0:
			ntype = fmt.Sprintf("BG_OVERDUE_%s", dateTag)
			alertType = "BG_OVERDUE"
			title = fmt.Sprintf("OVERDUE BG Claim Deadline: %s — %s", bg.BGNumber, bg.Title)
			message = buildBGAlertHTML(bg, daysLeft, cfg.ReminderDays, true)
		case daysLeft <= cfg.ReminderDays:
			ntype = fmt.Sprintf("BG_UPCOMING_%dD_%s", cfg.ReminderDays, dateTag)
			alertType = "BG_UPCOMING"
			title = fmt.Sprintf("Upcoming BG Claim Deadline (%d days left): %s — %s", daysLeft, bg.BGNumber, bg.Title)
			message = buildBGAlertHTML(bg, daysLeft, cfg.ReminderDays, false)
		default:
			continue
		}

		recipients, err := s.repo.ListBGRecipients(ctx, bg.TenderID, cfg.NotifyFM, cfg.NotifyMD, cfg.NotifyRM)
		if err != nil {
			log.Printf("[WorkingCalendar] BG recipients lookup failed for tender %s: %v", bg.TenderID, err)
			continue
		}
		for _, rec := range recipients {
			if sent >= budget || ctx.Err() != nil {
				break
			}
			role := rec.Roles
			claimID, err := s.repo.ClaimNotification(ctx, &domain.TaskNotification{
				TenderID:         bg.TenderID,
				RecipientUserID:  rec.UserID,
				RecipientRole:    &role,
				NotificationType: ntype,
				ScheduledAt:      bg.ClaimEndDate,
				Subject:          title,
				Message:          message,
			}, false)
			if err != nil {
				log.Printf("[WorkingCalendar] BG claim notification failed for tender %s user %s: %v", bg.TenderID, rec.UserID, err)
				continue
			}
			if claimID == "" {
				continue // already sent for this recipient + deadline + threshold
			}

			uid := rec.UserID
			tid := bg.TenderID
			if err := s.alertSvc.CreateAlert(ctx, &alertDomain.Alert{
				UserID:  &uid,
				BidID:   &tid,
				Type:    alertType,
				Title:   title,
				Message: message,
				Link:    "/dashboard/analytics/bg-analytics",
			}); err != nil {
				_ = s.repo.ReleaseNotification(ctx, claimID)
				log.Printf("[WorkingCalendar] BG alert dispatch failed for tender %s user %s: %v", bg.TenderID, rec.UserID, err)
				continue
			}
			sent++
		}
	}
	return sent
}

func buildBGAlertHTML(bg domain.BGReminderCandidate, daysLeft, reminderDays int, overdue bool) string {
	e := html.EscapeString
	statusLine := fmt.Sprintf("<strong>%d day(s)</strong> remain (within the configured %d-day reminder window).", daysLeft, reminderDays)
	if overdue {
		statusLine = fmt.Sprintf("The claim deadline passed <strong>%d day(s) ago</strong>.", -daysLeft)
	}
	deliveryNote := ""
	if bg.DeliveryCompleteDate != nil && bg.ClaimEndDate.After(*bg.DeliveryCompleteDate) {
		deliveryNote = fmt.Sprintf("<br/>Note: Claim period extends beyond delivery completion (%s).", bg.DeliveryCompleteDate.Format("02 Jan 2006"))
	}
	return fmt.Sprintf(
		`<p>Bank Guarantee <strong>%s</strong> (%s, <strong>₹%.2f</strong>) for tender <strong>%s</strong> requires attention.</p>`+
			`<p>%s</p>`+
			`<p>Expiry Date: <strong>%s</strong><br/>Claim End Date: <strong>%s</strong><br/>Expected Recovery: <strong>%s</strong>%s</p>`+
			`<p>Open <strong>Analytics → BG Analytics</strong> to extend, release, or record encashment.</p>`,
		e(bg.BGNumber), e(bg.IssuingBank), bg.BGAmount, e(bg.Title),
		statusLine,
		bg.ExpiryDate.Format("02 Jan 2006"),
		bg.ClaimEndDate.Format("02 Jan 2006"),
		bg.ExpectedRecoveryDate.Format("02 Jan 2006"),
		deliveryNote,
	)
}
