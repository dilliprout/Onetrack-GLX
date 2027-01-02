package service

import (
	"context"
	"testing"
	"time"

	"github.com/onetrack/backend/internal/calendar/domain"
	"github.com/stretchr/testify/require"
)

func TestRemindBGDeadlines_UsesConfiguredDaysAndDedupes(t *testing.T) {
	repo := newMockCalendarRepo()
	alerts := &mockAlertSvc{}
	svc := NewWorkingCalendarService(repo, alerts, nil).(*workingCalendarService)

	now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	repo.bgConfig = &domain.BGNotificationSettings{ReminderDays: 15, NotifyFM: true, NotifyMD: true, NotifyRM: true}
	repo.bgRecipients = []domain.TenderStakeholder{
		{UserID: "u-fm", FullName: "FM", Email: "fm@example.com", Roles: "Finance Manager"},
		{UserID: "u-md", FullName: "MD", Email: "md@example.com", Roles: "Managing Director"},
		{UserID: "u-rm", FullName: "RM", Email: "rm@example.com", Roles: "Reporting Manager"},
	}
	repo.bgCandidates = []domain.BGReminderCandidate{
		{
			TenderID:             "t-upcoming",
			Title:                "Upcoming Tender",
			BGNumber:             "BG-101",
			IssuingBank:          "HDFC",
			BGAmount:             250000,
			Status:               "Issued",
			ExpiryDate:           now.AddDate(0, 0, 5),
			ClaimEndDate:         now.AddDate(0, 0, 10), // inside 15-day window
			ExpectedRecoveryDate: now.AddDate(0, 0, 10),
		},
		{
			TenderID:             "t-far",
			Title:                "Far Tender",
			BGNumber:             "BG-102",
			IssuingBank:          "SBI",
			BGAmount:             100000,
			Status:               "Issued",
			ExpiryDate:           now.AddDate(0, 0, 20),
			ClaimEndDate:         now.AddDate(0, 0, 25), // outside 15-day window (even though inside default 30)
			ExpectedRecoveryDate: now.AddDate(0, 0, 25),
		},
		{
			TenderID:             "t-overdue",
			Title:                "Overdue Tender",
			BGNumber:             "BG-103",
			IssuingBank:          "ICICI",
			BGAmount:             300000,
			Status:               "Extended",
			ExpiryDate:           now.AddDate(0, 0, -10),
			ClaimEndDate:         now.AddDate(0, 0, -3),
			ExpectedRecoveryDate: now.AddDate(0, 0, -3),
		},
	}

	sent1 := svc.remindBGDeadlines(context.Background(), now, 50)
	require.Equal(t, 6, sent1) // 3 recipients × (t-upcoming + t-overdue); t-far skipped because config is 15d

	// Second tick must send zero duplicates
	sent2 := svc.remindBGDeadlines(context.Background(), now, 50)
	require.Equal(t, 0, sent2)

	// Extending t-upcoming changes claim_end_date, so a fresh reminder fires
	repo.bgCandidates[0].ClaimEndDate = now.AddDate(0, 0, 12)
	sent3 := svc.remindBGDeadlines(context.Background(), now, 50)
	require.Equal(t, 3, sent3)
}
