package service

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	alertDomain "github.com/onetrack/backend/internal/alert/domain"
	"github.com/onetrack/backend/internal/bid/domain"
)

type spyBGAlerts struct {
	alerts []*alertDomain.Alert
}

func (s *spyBGAlerts) CreateAlert(ctx context.Context, a *alertDomain.Alert) error {
	s.alerts = append(s.alerts, a)
	return nil
}
func (s *spyBGAlerts) SendNotificationEmail(ctx context.Context, a *alertDomain.Alert) error {
	return nil
}
func (s *spyBGAlerts) GetUserAlerts(ctx context.Context, userID string, userRoles []string) ([]alertDomain.Alert, error) {
	return nil, nil
}
func (s *spyBGAlerts) MarkAsRead(ctx context.Context, alertID, userID string) error { return nil }
func (s *spyBGAlerts) MarkAllAsRead(ctx context.Context, userID string, userRoles []string) error {
	return nil
}
func (s *spyBGAlerts) DeleteAlert(ctx context.Context, alertID, userID string, userRoles []string) error {
	return nil
}

func newBGTestSetup(awarded bool) (*fakeBidRepo, *spyBGAlerts, domain.BidService) {
	start := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	end := time.Date(2026, 6, 1, 0, 0, 0, 0, time.UTC)
	dur := 6
	rm := "rm-user-1"
	stage := domain.StageAwardHandover
	status := domain.BidStatusWon
	if !awarded {
		stage = domain.StageDiscovered
		status = domain.BidStatusActive
	}
	repo := &fakeBidRepo{
		bid: &domain.BidWorkspace{
			ID:                 "bid-bg-1",
			Title:              "Core Switch Tender",
			WorkflowStage:      stage,
			BidStatus:          status,
			StartDate:          &start,
			EndDate:            &end,
			DurationMonths:     &dur,
			ReportingManagerID: &rm,
		},
		userSummaries: map[string]*domain.UserSummary{
			"fm-1": {ID: "fm-1", FullName: "Finance Mgr"},
		},
	}
	alerts := &spyBGAlerts{}
	svc := NewBidService(repo, alerts, nil)
	return repo, alerts, svc
}

func TestBGLifecycle_OnePerTender_Extend_Release_Encash(t *testing.T) {
	ctx := context.Background()
	repo, alerts, svc := newBGTestSetup(true)
	fmRoles := []string{"FINANCE_MANAGER"}
	claimDays := 60

	created, err := svc.CreateBG(ctx, "bid-bg-1", &domain.CreateBGRequest{
		BGNumber:         "BG/2026/001",
		IssuingBank:      "HDFC Bank",
		BGAmount:         500000,
		IssueDate:        "2026-06-10",
		BGDurationMonths: 12,
		ClaimPeriodDays:  &claimDays,
	}, "fm-1", fmRoles)
	if err != nil {
		t.Fatalf("CreateBG failed: %v", err)
	}
	if created.Status != domain.BGStatusIssued {
		t.Fatalf("status = %s, want Issued", created.Status)
	}
	// Expiry: 2027-06-10, Claim end: 2027-08-09
	if got := created.ExpiryDate.Format("2006-01-02"); got != "2027-06-10" {
		t.Fatalf("expiry = %s, want 2027-06-10", got)
	}
	if got := created.ClaimEndDate.Format("2006-01-02"); got != "2027-08-09" {
		t.Fatalf("claim end = %s, want 2027-08-09", got)
	}
	// Expected recovery = MAX(2027-08-09, end_date 2026-06-01 + 12mo + 60d = 2027-07-31) = 2027-08-09
	if got := created.ExpectedRecoveryDate.Format("2006-01-02"); got != "2027-08-09" {
		t.Fatalf("expected recovery = %s, want 2027-08-09", got)
	}
	// Must send alerts to FM, MD, and RM
	if len(alerts.alerts) != 3 {
		t.Fatalf("expected 3 alerts (FM, MD, RM), got %d", len(alerts.alerts))
	}

	// Second BG for same tender must be rejected with ErrConflict
	_, err = svc.CreateBG(ctx, "bid-bg-1", &domain.CreateBGRequest{
		BGNumber:         "BG/2026/002",
		IssuingBank:      "SBI",
		BGAmount:         100000,
		IssueDate:        "2026-07-01",
		BGDurationMonths: 6,
	}, "fm-1", fmRoles)
	if !errors.Is(err, domain.ErrConflict) {
		t.Fatalf("expected ErrConflict for duplicate BG on tender, got %v", err)
	}

	// Extend BG validity
	ext, err := svc.ExtendBG(ctx, "bid-bg-1", &domain.ExtendBGRequest{
		NewExpiryDate: "2027-12-10",
		Remarks:       "Contract extended by 6 months",
	}, "fm-1", fmRoles)
	if err != nil {
		t.Fatalf("ExtendBG failed: %v", err)
	}
	if ext.Status != domain.BGStatusExtended {
		t.Fatalf("status = %s, want Extended", ext.Status)
	}
	if got := ext.ClaimEndDate.Format("2006-01-02"); got != "2028-02-08" {
		t.Fatalf("extended claim end = %s, want 2028-02-08", got)
	}

	// Verify previous/new values recorded on event
	events, err := svc.GetBGEvents(ctx, "bid-bg-1", fmRoles)
	if err != nil || len(events) != 2 {
		t.Fatalf("expected 2 events, got %d (err=%v)", len(events), err)
	}
	var prevMap, newMap map[string]any
	_ = json.Unmarshal(events[0].PreviousValues, &prevMap)
	_ = json.Unmarshal(events[0].NewValues, &newMap)
	if prevMap["status"] != "Issued" || newMap["status"] != "Extended" {
		t.Fatalf("event diff mismatch: prev=%v new=%v", prevMap["status"], newMap["status"])
	}

	// Release locks further modifications
	rel, err := svc.ReleaseBG(ctx, "bid-bg-1", &domain.ReleaseBGRequest{
		ReleasedDate: "2028-02-10",
	}, "fm-1", fmRoles)
	if err != nil {
		t.Fatalf("ReleaseBG failed: %v", err)
	}
	if rel.Status != domain.BGStatusReleased {
		t.Fatalf("status = %s, want Released", rel.Status)
	}
	_, err = svc.EncashBG(ctx, "bid-bg-1", &domain.EncashBGRequest{
		EncashedDate:   "2028-02-12",
		EncashedAmount: 100000,
		Remarks:        "Should fail",
	}, "fm-1", fmRoles)
	if !errors.Is(err, domain.ErrValidation) {
		t.Fatalf("expected ErrValidation modifying released BG, got %v", err)
	}

	_ = repo
}

func TestBG_UnawardedRejected_AndPermissions(t *testing.T) {
	ctx := context.Background()
	_, _, svc := newBGTestSetup(false)

	_, err := svc.CreateBG(ctx, "bid-bg-1", &domain.CreateBGRequest{
		BGNumber: "BG/1", IssuingBank: "ICICI", BGAmount: 50000, IssueDate: "2026-06-01", BGDurationMonths: 12,
	}, "fm-1", []string{"FINANCE_MANAGER"})
	if !errors.Is(err, domain.ErrValidation) {
		t.Fatalf("expected ErrValidation for non-awarded tender, got %v", err)
	}

	// LOST tender sitting in AWARD_HANDOVER must also be rejected
	lostOutcome := domain.OutcomeLost
	lostRepo := &fakeBidRepo{
		bid: &domain.BidWorkspace{
			ID:            "bid-bg-lost",
			Title:         "Lost Tender in Award Stage",
			WorkflowStage: domain.StageAwardHandover,
			BidStatus:     domain.BidStatusLost,
			BidOutcome:    &lostOutcome,
		},
	}
	lostSvc := NewBidService(lostRepo, &spyBGAlerts{}, nil)
	_, err = lostSvc.CreateBG(ctx, "bid-bg-lost", &domain.CreateBGRequest{
		BGNumber: "BG/LOST", IssuingBank: "ICICI", BGAmount: 50000, IssueDate: "2026-06-01", BGDurationMonths: 12,
	}, "fm-1", []string{"FINANCE_MANAGER"})
	if !errors.Is(err, domain.ErrValidation) {
		t.Fatalf("expected ErrValidation for LOST tender in AWARD_HANDOVER, got %v", err)
	}

	// Delivery Manager (inherits MANAGER) must be denied
	_, err = svc.ListBGs(ctx, []string{"DELIVERY_MANAGER", "MANAGER"})
	if !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("expected ErrForbidden for DELIVERY_MANAGER, got %v", err)
	}

	// Bid Executive must be denied
	_, err = svc.UpdateBGNotificationConfig(ctx, &domain.UpdateBGNotificationConfigRequest{ReminderDays: 15}, "be-1", []string{"BID_EXECUTIVE"})
	if !errors.Is(err, domain.ErrForbidden) {
		t.Fatalf("expected ErrForbidden for BID_EXECUTIVE, got %v", err)
	}
}

func TestBG_RecoveryDateUsesBidDates(t *testing.T) {
	issue := time.Date(2026, 2, 1, 0, 0, 0, 0, time.UTC)
	bidEnd := time.Date(2026, 6, 1, 0, 0, 0, 0, time.UTC)
	claimEnd := time.Date(2027, 3, 1, 0, 0, 0, 0, time.UTC)
	// bidRecovery = 2026-06-01 + 12mo + 30d = 2027-07-01 (> claimEnd 2027-03-01)
	got := CalculateExpectedBGRecoveryDate(issue, 12, 30, claimEnd, nil, &bidEnd, nil)
	if got.Format("2006-01-02") != "2027-07-01" {
		t.Fatalf("recovery = %s, want 2027-07-01", got.Format("2006-01-02"))
	}
}

func TestBG_FixedDepositLifecycle(t *testing.T) {
	ctx := context.Background()
	_, _, svc := newBGTestSetup(true)
	fmRoles := []string{"FINANCE_MANAGER"}

	// Cannot add FD before BG exists / is active
	acct := "FD-998877"
	_, err := svc.UpsertBGFixedDeposit(ctx, "bid-bg-1", &domain.UpsertBGFixedDepositRequest{
		FDAccountNumber: &acct,
	}, "fm-1", fmRoles)
	if !errors.Is(err, domain.ErrValidation) {
		t.Fatalf("expected ErrValidation adding FD without active BG, got %v", err)
	}

	// Issue BG
	_, err = svc.CreateBG(ctx, "bid-bg-1", &domain.CreateBGRequest{
		BGNumber: "BG/2026/FD1", IssuingBank: "SBI", BGAmount: 500000, IssueDate: "2026-06-10", BGDurationMonths: 12,
	}, "fm-1", fmRoles)
	if err != nil {
		t.Fatalf("CreateBG failed: %v", err)
	}

	// Save FD with only account number (all fields optional)
	fd, err := svc.UpsertBGFixedDeposit(ctx, "bid-bg-1", &domain.UpsertBGFixedDepositRequest{
		FDAccountNumber: &acct,
	}, "fm-1", fmRoles)
	if err != nil {
		t.Fatalf("UpsertBGFixedDeposit failed: %v", err)
	}
	if fd.BGNumber != "BG/2026/FD1" {
		t.Fatalf("expected FD linked to BG/2026/FD1, got %s", fd.BGNumber)
	}

	// Update FD with amount & dates (upsert keeps 1 FD per BG)
	amt := 250000.0
	rate := 6.75
	start := "2026-06-10"
	mat := "2027-06-10"
	status := domain.FDStatusActive
	fd2, err := svc.UpsertBGFixedDeposit(ctx, "bid-bg-1", &domain.UpsertBGFixedDepositRequest{
		FDAccountNumber: &acct,
		FDAmount:        &amt,
		FDInterestRate:  &rate,
		FDStartDate:     &start,
		FDMaturityDate:  &mat,
		FDStatus:        &status,
	}, "fm-1", fmRoles)
	if err != nil {
		t.Fatalf("second UpsertBGFixedDeposit failed: %v", err)
	}
	if fd2.FDAmount == nil || *fd2.FDAmount != 250000 {
		t.Fatalf("expected updated FD amount 250000, got %v", fd2.FDAmount)
	}

	// Delete FD succeeds while BG is active
	if err := svc.DeleteBGFixedDeposit(ctx, "bid-bg-1", "fm-1", fmRoles); err != nil {
		t.Fatalf("DeleteBGFixedDeposit failed: %v", err)
	}

	// Close BG -> FD cannot be added anymore
	_, err = svc.ReleaseBG(ctx, "bid-bg-1", &domain.ReleaseBGRequest{ReleasedDate: "2027-06-12"}, "fm-1", fmRoles)
	if err != nil {
		t.Fatalf("ReleaseBG failed: %v", err)
	}
	_, err = svc.UpsertBGFixedDeposit(ctx, "bid-bg-1", &domain.UpsertBGFixedDepositRequest{FDAccountNumber: &acct}, "fm-1", fmRoles)
	if !errors.Is(err, domain.ErrValidation) {
		t.Fatalf("expected ErrValidation adding FD on closed BG, got %v", err)
	}
}
