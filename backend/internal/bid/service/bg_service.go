package service

import (
	"context"
	"encoding/json"
	"fmt"
	"html"
	"math"
	"strings"
	"time"

	alertDomain "github.com/onetrack/backend/internal/alert/domain"
	"github.com/onetrack/backend/internal/bid/domain"
)

func bgInvalid(format string, a ...any) error {
	return fmt.Errorf("%w: %s", domain.ErrValidation, fmt.Sprintf(format, a...))
}

func bgForbidden(format string, a ...any) error {
	return fmt.Errorf("%w: %s", domain.ErrForbidden, fmt.Sprintf(format, a...))
}

// isBGAuthorized allows FM, MD, RM, Admin, and Super Admin (including Software Developer).
// Delivery Manager / Bid Manager / Presales Manager inherit legacy MANAGER via role expansion,
// so legacy MANAGER is accepted only when not derived solely from those non-RM org roles.
func isBGAuthorized(roles []string) bool {
	if hasAnyRole(roles, "FINANCE", "FINANCE_MANAGER", "ADMIN", "MANAGING_DIRECTOR", "REPORTING_MANAGER", "SUPER_ADMIN", "SOFTWARE_DEVELOPER") {
		return true
	}
	if hasAnyRole(roles, "MANAGER") && !hasAnyRole(roles, "DELIVERY_MANAGER", "BID_MANAGER", "PRESALES_MANAGER") {
		return true
	}
	return false
}

func isBGActive(status string) bool {
	return status == domain.BGStatusIssued || status == domain.BGStatusExtended
}

func isTenderAwardedForBG(bid *domain.BidWorkspace) bool {
	if bid == nil {
		return false
	}
	if bid.BidStatus == domain.BidStatusLost || bid.BidStatus == domain.BidStatusCancelled {
		return false
	}
	if bid.BidOutcome != nil && (*bid.BidOutcome == domain.OutcomeLost || *bid.BidOutcome == domain.OutcomeCancelled) {
		return false
	}
	if bid.BidStatus == domain.BidStatusWon || bid.WorkflowStage == domain.StageWon {
		return true
	}
	if bid.BidOutcome != nil && *bid.BidOutcome == domain.OutcomeWon {
		return true
	}
	return false
}

func startOfDayUTC(t time.Time) time.Time {
	u := t.UTC()
	return time.Date(u.Year(), u.Month(), u.Day(), 0, 0, 0, 0, time.UTC)
}

func daysBetweenUTC(from, to time.Time) int {
	d := startOfDayUTC(to).Sub(startOfDayUTC(from)).Hours() / 24
	return int(math.Round(d))
}

// addMonthsClamped adds calendar months without overflowing the end of short months
// (e.g. Jan 31 + 1 month => Feb 28 / 29).
func addMonthsClamped(base time.Time, months int) time.Time {
	u := base.UTC()
	y, m, d := u.Date()
	totalMonths := int(m) - 1 + months
	targetYear := y + totalMonths/12
	targetMonth := totalMonths%12 + 1
	if targetMonth <= 0 {
		targetMonth += 12
		targetYear--
	}
	// Last day of targetMonth
	lastDay := time.Date(targetYear, time.Month(targetMonth)+1, 0, 0, 0, 0, 0, time.UTC).Day()
	if d > lastDay {
		d = lastDay
	}
	return time.Date(targetYear, time.Month(targetMonth), d, u.Hour(), u.Minute(), u.Second(), 0, time.UTC)
}

// CalculateExpectedBGRecoveryDate derives the expected BG recovery date using the
// tender's bid start/end dates and the BG duration + claim period:
//   - reference = bid.EndDate if set, else bid.StartDate + bid.DurationMonths if set, else issueDate
//   - bidRecovery = reference + bgDurationMonths + claimPeriodDays
//   - expectedRecovery = MAX(claimEndDate, bidRecovery)
func CalculateExpectedBGRecoveryDate(
	issueDate time.Time,
	bgDurationMonths int,
	claimPeriodDays int,
	claimEndDate time.Time,
	bidStartDate *time.Time,
	bidEndDate *time.Time,
	bidDurationMonths *int,
) time.Time {
	ref := startOfDayUTC(issueDate)
	if bidEndDate != nil {
		ref = startOfDayUTC(*bidEndDate)
	} else if bidStartDate != nil && bidDurationMonths != nil && *bidDurationMonths > 0 {
		ref = addMonthsClamped(startOfDayUTC(*bidStartDate), *bidDurationMonths)
	}
	bidRecovery := addMonthsClamped(ref, bgDurationMonths).AddDate(0, 0, claimPeriodDays)
	claimDay := startOfDayUTC(claimEndDate)
	if bidRecovery.After(claimDay) {
		return bidRecovery
	}
	return claimDay
}

func computeBGDates(
	issueDate time.Time,
	bgDurationMonths int,
	explicitExpiry *time.Time,
	claimPeriodDays *int,
	explicitClaimEnd *time.Time,
	bid *domain.BidWorkspace,
) (expiryDate time.Time, finalClaimDays int, claimEndDate time.Time, recoveryDate time.Time, err error) {
	if bgDurationMonths <= 0 {
		return time.Time{}, 0, time.Time{}, time.Time{}, bgInvalid("BG duration (months) must be greater than zero")
	}
	issueDay := startOfDayUTC(issueDate)
	expiryDate = addMonthsClamped(issueDay, bgDurationMonths)
	if explicitExpiry != nil {
		expiryDate = startOfDayUTC(*explicitExpiry)
	}
	if expiryDate.Before(issueDay) {
		return time.Time{}, 0, time.Time{}, time.Time{}, bgInvalid("BG expiry date cannot be before issue date")
	}

	if explicitClaimEnd != nil {
		claimEndDate = startOfDayUTC(*explicitClaimEnd)
		if claimEndDate.Before(expiryDate) {
			return time.Time{}, 0, time.Time{}, time.Time{}, bgInvalid("claim end date cannot be before expiry date")
		}
		finalClaimDays = daysBetweenUTC(expiryDate, claimEndDate)
	} else {
		if claimPeriodDays != nil {
			if *claimPeriodDays < 0 {
				return time.Time{}, 0, time.Time{}, time.Time{}, bgInvalid("claim period days cannot be negative")
			}
			finalClaimDays = *claimPeriodDays
		}
		claimEndDate = expiryDate.AddDate(0, 0, finalClaimDays)
	}

	recoveryDate = CalculateExpectedBGRecoveryDate(
		issueDay, bgDurationMonths, finalClaimDays, claimEndDate,
		bid.StartDate, bid.EndDate, bid.DurationMonths,
	)
	return expiryDate, finalClaimDays, claimEndDate, recoveryDate, nil
}

func bgSnapshot(bg *domain.TenderBGDetails) json.RawMessage {
	m := map[string]any{
		"bg_number":              bg.BGNumber,
		"issuing_bank":           bg.IssuingBank,
		"bg_amount":              bg.BGAmount,
		"issue_date":             bg.IssueDate.UTC().Format("2006-01-02"),
		"bg_duration_months":     bg.BGDurationMonths,
		"expiry_date":            bg.ExpiryDate.UTC().Format("2006-01-02"),
		"claim_period_days":      bg.ClaimPeriodDays,
		"claim_end_date":         bg.ClaimEndDate.UTC().Format("2006-01-02"),
		"expected_recovery_date": bg.ExpectedRecoveryDate.UTC().Format("2006-01-02"),
		"status":                 bg.Status,
	}
	if bg.AccountNumber != nil && strings.TrimSpace(*bg.AccountNumber) != "" {
		m["account_number"] = strings.TrimSpace(*bg.AccountNumber)
	}
	if bg.PONumber != nil && strings.TrimSpace(*bg.PONumber) != "" {
		m["po_number"] = strings.TrimSpace(*bg.PONumber)
	}
	if bg.ReleasedDate != nil {
		m["released_date"] = bg.ReleasedDate.UTC().Format("2006-01-02")
	}
	if bg.EncashedDate != nil {
		m["encashed_date"] = bg.EncashedDate.UTC().Format("2006-01-02")
	}
	if bg.EncashedAmount != nil {
		m["encashed_amount"] = *bg.EncashedAmount
	}
	if bg.Remarks != nil && strings.TrimSpace(*bg.Remarks) != "" {
		m["remarks"] = *bg.Remarks
	}
	b, _ := json.Marshal(m)
	return b
}

func enrichBGResponse(item *domain.TenderBGResponse, reminderDays int, now time.Time) {
	item.DaysUntilClaimEnd = daysBetweenUTC(now, item.ClaimEndDate)
	if isBGActive(item.Status) {
		item.IsOverdue = item.DaysUntilClaimEnd < 0
		item.IsUpcoming = item.DaysUntilClaimEnd >= 0 && item.DaysUntilClaimEnd <= reminderDays
	}
	if item.DeliveryCompleteDate != nil {
		extra := daysBetweenUTC(*item.DeliveryCompleteDate, item.ClaimEndDate)
		if extra > 0 {
			item.ExtendsBeyondDelivery = true
			item.ExtraDaysBeyondDelivery = extra
		}
	}
}

func (s *bidService) resolveBGActor(ctx context.Context, actorID string, actorRoles []string) (name, role string) {
	name = "System"
	if actorID != "" {
		if u, err := s.repo.GetUserSummary(ctx, actorID); err == nil && u != nil {
			if u.FullName != "" {
				name = u.FullName
			} else if u.Username != "" {
				name = u.Username
			}
		}
	}
	if len(actorRoles) > 0 {
		role = actorRoles[0]
	}
	return name, role
}

func (s *bidService) bgStageEvent(ctx context.Context, bidID, bidTitle, actorID, eventType, reason string) {
	if actorID == "" {
		return
	}
	_ = s.repo.AddStageHistory(ctx, &domain.BidStageHistory{
		BidID:            bidID,
		BidTitle:         bidTitle,
		FromStage:        strPtr(domain.StageAwardHandover),
		ToStage:          domain.StageAwardHandover,
		TransitionedBy:   actorID,
		TransitionReason: &reason,
		EventType:        &eventType,
	})
}

func (s *bidService) notifyBGStakeholders(ctx context.Context, bid *domain.BidWorkspace, actorID, alertType, title, htmlBody string) {
	if s.alertSvc == nil || bid == nil {
		return
	}
	cfg, err := s.repo.GetBGNotificationConfig(ctx)
	if err != nil || cfg == nil {
		cfg = &domain.BGNotificationConfig{ReminderDays: 30, NotifyFM: true, NotifyMD: true, NotifyRM: true}
	}
	link := "/dashboard/analytics/bg-analytics"
	bidIDCopy := bid.ID
	var createdBy *string
	if actorID != "" {
		createdBy = &actorID
	}

	if cfg.NotifyFM {
		_ = s.alertSvc.CreateAlert(ctx, &alertDomain.Alert{
			TargetRole: "FINANCE",
			BidID:      &bidIDCopy,
			CreatedBy:  createdBy,
			Type:       alertType,
			Title:      title,
			Message:    htmlBody,
			Link:       link,
		})
	}
	if cfg.NotifyMD {
		_ = s.alertSvc.CreateAlert(ctx, &alertDomain.Alert{
			TargetRole: "ADMIN",
			BidID:      &bidIDCopy,
			CreatedBy:  createdBy,
			Type:       alertType,
			Title:      title,
			Message:    htmlBody,
			Link:       link,
		})
	}
	if cfg.NotifyRM {
		if bid.ReportingManagerID != nil && *bid.ReportingManagerID != "" {
			_ = s.alertSvc.CreateAlert(ctx, &alertDomain.Alert{
				UserID:    bid.ReportingManagerID,
				BidID:     &bidIDCopy,
				CreatedBy: createdBy,
				Type:      alertType,
				Title:     title,
				Message:   htmlBody,
				Link:      link,
			})
		} else {
			_ = s.alertSvc.CreateAlert(ctx, &alertDomain.Alert{
				TargetRole: "REPORTING_MANAGER",
				BidID:      &bidIDCopy,
				CreatedBy:  createdBy,
				Type:       alertType,
				Title:      title,
				Message:    htmlBody,
				Link:       link,
			})
		}
	}
}

func (s *bidService) buildBGResponse(bid *domain.BidWorkspace, bg *domain.TenderBGDetails, reminderDays int) *domain.TenderBGResponse {
	resp := &domain.TenderBGResponse{
		TenderBGDetails:      *bg,
		BidNo:                bid.BidNo,
		GemBidNo:             bid.GemBidNo,
		BidTitle:             bid.Title,
		OrganizationName:     bid.OrganizationName,
		WorkflowStage:        bid.WorkflowStage,
		BidStatus:            bid.BidStatus,
		BidOutcome:           bid.BidOutcome,
		BidStartDate:         bid.StartDate,
		BidEndDate:           bid.EndDate,
		BidDurationMonths:    bid.DurationMonths,
		DeliveryCompleteDate: bid.DeliveryCompleteDate,
		EMDAccountNumber:     bid.EMDAccountNumber,
		POReceivedStatus:     bid.POReceivedStatus,
		POReceivedDate:       bid.POReceivedDate,
	}
	enrichBGResponse(resp, reminderDays, time.Now().UTC())
	return resp
}

func (s *bidService) ListBGs(ctx context.Context, actorRoles []string) (*domain.BGListResponse, error) {
	if !isBGAuthorized(actorRoles) {
		return nil, bgForbidden("only FM, MD, RM, and Super Admin can access BG Analytics")
	}
	cfg, err := s.repo.GetBGNotificationConfig(ctx)
	if err != nil {
		return nil, err
	}
	items, err := s.repo.ListBGs(ctx)
	if err != nil {
		return nil, err
	}
	eligible, err := s.repo.ListBGEligibleTenders(ctx)
	if err != nil {
		return nil, err
	}

	now := time.Now().UTC()
	summary := domain.BGDashboardSummary{ReminderDays: cfg.ReminderDays}
	for _, t := range eligible {
		if t.BGRequired {
			summary.PendingIssueCount++
		}
	}
	for i := range items {
		enrichBGResponse(&items[i], cfg.ReminderDays, now)
		switch items[i].Status {
		case domain.BGStatusIssued, domain.BGStatusExtended:
			summary.TotalActiveCount++
			summary.TotalActiveAmount = round2(summary.TotalActiveAmount + items[i].BGAmount)
			if items[i].IsUpcoming {
				summary.UpcomingCount++
			}
			if items[i].IsOverdue {
				summary.OverdueCount++
			}
			if items[i].ExtendsBeyondDelivery {
				summary.BeyondDelivery++
			}
		case domain.BGStatusReleased:
			summary.ReleasedCount++
			summary.ReleasedAmount = round2(summary.ReleasedAmount + items[i].BGAmount)
		case domain.BGStatusEncashed:
			summary.EncashedCount++
			amt := items[i].BGAmount
			if items[i].EncashedAmount != nil {
				amt = *items[i].EncashedAmount
			}
			summary.EncashedAmount = round2(summary.EncashedAmount + amt)
		}
	}
	return &domain.BGListResponse{
		Summary:         summary,
		Items:           items,
		EligibleTenders: eligible,
	}, nil
}

func (s *bidService) GetBGDetails(ctx context.Context, bidID string, actorRoles []string) (*domain.TenderBGResponse, error) {
	if !isBGAuthorized(actorRoles) {
		return nil, bgForbidden("only FM, MD, RM, and Super Admin can view BG details")
	}
	bid, err := s.repo.GetByID(ctx, bidID)
	if err != nil {
		return nil, err
	}
	bg, err := s.repo.GetBGDetails(ctx, bidID)
	if err != nil {
		return nil, err
	}
	if bg == nil {
		return nil, nil
	}
	cfg, err := s.repo.GetBGNotificationConfig(ctx)
	if err != nil {
		return nil, err
	}
	resp := s.buildBGResponse(bid, bg, cfg.ReminderDays)
	if fd, fdErr := s.repo.GetBGFixedDeposit(ctx, bidID); fdErr == nil {
		resp.FixedDeposit = fd
	}
	return resp, nil
}

func (s *bidService) CreateBG(ctx context.Context, bidID string, req *domain.CreateBGRequest, actorID string, actorRoles []string) (*domain.TenderBGResponse, error) {
	if !isBGAuthorized(actorRoles) {
		return nil, bgForbidden("only FM, MD, RM, and Super Admin can create a BG")
	}
	bid, err := s.repo.GetByID(ctx, bidID)
	if err != nil {
		return nil, err
	}
	if !isTenderAwardedForBG(bid) {
		return nil, bgInvalid("BG can only be created after a tender is awarded (Award & Handover / Won)")
	}
	bgNumber := strings.TrimSpace(req.BGNumber)
	bank := strings.TrimSpace(req.IssuingBank)
	if bgNumber == "" || bank == "" {
		return nil, bgInvalid("BG number and issuing bank are required")
	}
	if paise(req.BGAmount) <= 0 {
		return nil, bgInvalid("BG amount must be greater than zero")
	}
	issueDate, err := parseDateFlexible(req.IssueDate)
	if err != nil || issueDate == nil {
		return nil, bgInvalid("valid issue date is required")
	}
	var explicitExpiry, explicitClaimEnd *time.Time
	if req.ExpiryDate != nil && strings.TrimSpace(*req.ExpiryDate) != "" {
		if explicitExpiry, err = parseDateFlexible(*req.ExpiryDate); err != nil {
			return nil, bgInvalid("invalid expiry date: %v", err)
		}
	}
	if req.ClaimEndDate != nil && strings.TrimSpace(*req.ClaimEndDate) != "" {
		if explicitClaimEnd, err = parseDateFlexible(*req.ClaimEndDate); err != nil {
			return nil, bgInvalid("invalid claim end date: %v", err)
		}
	}

	expiry, claimDays, claimEnd, recovery, err := computeBGDates(*issueDate, req.BGDurationMonths, explicitExpiry, req.ClaimPeriodDays, explicitClaimEnd, bid)
	if err != nil {
		return nil, err
	}

	actorName, actorRole := s.resolveBGActor(ctx, actorID, actorRoles)
	var actorPtr *string
	if actorID != "" {
		actorPtr = &actorID
	}
	bgStatus := domain.BGStatusIssued
	var releasedDate *time.Time
	eventType := domain.BGEventIssued
	if req.Status != nil && strings.EqualFold(strings.TrimSpace(*req.Status), domain.BGStatusReleased) {
		bgStatus = domain.BGStatusReleased
		eventType = domain.BGEventReleased
		if req.ReleasedDate != nil && strings.TrimSpace(*req.ReleasedDate) != "" {
			rd, err := parseDateFlexible(*req.ReleasedDate)
			if err != nil || rd == nil {
				return nil, bgInvalid("invalid release date")
			}
			d := startOfDayUTC(*rd)
			releasedDate = &d
		} else {
			d := startOfDayUTC(time.Now().UTC())
			releasedDate = &d
		}
	}
	var acctPtr, poPtr *string
	if req.AccountNumber != nil && strings.TrimSpace(*req.AccountNumber) != "" {
		v := strings.TrimSpace(*req.AccountNumber)
		acctPtr = &v
	}
	if req.PONumber != nil && strings.TrimSpace(*req.PONumber) != "" {
		v := strings.TrimSpace(*req.PONumber)
		poPtr = &v
	}
	bg := &domain.TenderBGDetails{
		BidID:                bidID,
		BGNumber:             bgNumber,
		IssuingBank:          bank,
		AccountNumber:        acctPtr,
		PONumber:             poPtr,
		BGAmount:             round2(req.BGAmount),
		IssueDate:            startOfDayUTC(*issueDate),
		BGDurationMonths:     req.BGDurationMonths,
		ExpiryDate:           expiry,
		ClaimPeriodDays:      claimDays,
		ClaimEndDate:         claimEnd,
		ExpectedRecoveryDate: recovery,
		Status:               bgStatus,
		ReleasedDate:         releasedDate,
		Remarks:              req.Remarks,
		CreatedBy:            actorPtr,
		UpdatedBy:            actorPtr,
	}

	if err := s.repo.WithBGTx(ctx, bidID, func(tx domain.BGTx) error {
		existing, err := tx.Lock(ctx)
		if err != nil {
			return err
		}
		if existing != nil {
			return fmt.Errorf("%w: a Bank Guarantee already exists for this tender; use Extend to update validity", domain.ErrConflict)
		}
		if err := tx.Insert(ctx, bg); err != nil {
			return err
		}
		return tx.LogEvent(ctx, &domain.TenderBGEvent{
			BidID:          bidID,
			BGID:           bg.ID,
			EventType:      eventType,
			EventDate:      bg.IssueDate,
			ActorID:        actorPtr,
			ActorName:      strPtr(actorName),
			ActorRole:      strPtr(actorRole),
			Remarks:        req.Remarks,
			PreviousValues: json.RawMessage("{}"),
			NewValues:      bgSnapshot(bg),
		})
	}); err != nil {
		return nil, err
	}

	if bgStatus == domain.BGStatusReleased {
		s.bgStageEvent(ctx, bidID, bid.Title, actorID, "BG_RELEASED", fmt.Sprintf("BG %s marked Released/Closed (₹%.2f) by %s", bg.BGNumber, bg.BGAmount, actorName))
		s.notifyBGStakeholders(ctx, bid, actorID, "BG_RELEASED",
			fmt.Sprintf("BG Closed/Released: %s — %s", bg.BGNumber, bid.Title),
			fmt.Sprintf("<p>Bank Guarantee (<strong>%s</strong>) of <strong>₹%.2f</strong> for tender <strong>%s</strong> has been recorded as <strong>Released/Closed</strong>.</p><p>Release Date: <strong>%s</strong></p>",
				html.EscapeString(bg.BGNumber), bg.BGAmount, html.EscapeString(bid.Title),
				releasedDate.Format("02 Jan 2006")))
	} else {
		s.bgStageEvent(ctx, bidID, bid.Title, actorID, "BG_ISSUED", fmt.Sprintf("BG %s issued (₹%.2f) by %s", bg.BGNumber, bg.BGAmount, actorName))
		s.notifyBGStakeholders(ctx, bid, actorID, "BG_ISSUED",
			fmt.Sprintf("BG Issued: %s — %s", bg.BGNumber, bid.Title),
			fmt.Sprintf("<p>A Bank Guarantee (<strong>%s</strong>) of <strong>₹%.2f</strong> issued by <strong>%s</strong> has been recorded for tender <strong>%s</strong>.</p><p>Expiry: <strong>%s</strong> | Claim End: <strong>%s</strong> | Expected Recovery: <strong>%s</strong></p>",
				html.EscapeString(bg.BGNumber), bg.BGAmount, html.EscapeString(bg.IssuingBank), html.EscapeString(bid.Title),
				bg.ExpiryDate.Format("02 Jan 2006"), bg.ClaimEndDate.Format("02 Jan 2006"), bg.ExpectedRecoveryDate.Format("02 Jan 2006")))
	}

	cfg, _ := s.repo.GetBGNotificationConfig(ctx)
	remDays := 30
	if cfg != nil {
		remDays = cfg.ReminderDays
	}
	return s.buildBGResponse(bid, bg, remDays), nil
}

func (s *bidService) UpdateBG(ctx context.Context, bidID string, req *domain.UpdateBGRequest, actorID string, actorRoles []string) (*domain.TenderBGResponse, error) {
	if !isBGAuthorized(actorRoles) {
		return nil, bgForbidden("only FM, MD, RM, and Super Admin can update a BG")
	}
	bid, err := s.repo.GetByID(ctx, bidID)
	if err != nil {
		return nil, err
	}
	actorName, actorRole := s.resolveBGActor(ctx, actorID, actorRoles)
	var actorPtr *string
	if actorID != "" {
		actorPtr = &actorID
	}

	var updated *domain.TenderBGDetails
	if err := s.repo.WithBGTx(ctx, bidID, func(tx domain.BGTx) error {
		bg, err := tx.Lock(ctx)
		if err != nil {
			return err
		}
		if bg == nil {
			return bgInvalid("no Bank Guarantee exists for this tender")
		}
		if !isBGActive(bg.Status) {
			return bgInvalid("BG in status %s is closed and cannot be modified", bg.Status)
		}
		prev := bgSnapshot(bg)

		if req.BGNumber != nil {
			v := strings.TrimSpace(*req.BGNumber)
			if v == "" {
				return bgInvalid("BG number cannot be empty")
			}
			bg.BGNumber = v
		}
		if req.IssuingBank != nil {
			v := strings.TrimSpace(*req.IssuingBank)
			if v == "" {
				return bgInvalid("issuing bank cannot be empty")
			}
			bg.IssuingBank = v
		}
		if req.AccountNumber != nil {
			v := strings.TrimSpace(*req.AccountNumber)
			if v == "" {
				bg.AccountNumber = nil
			} else {
				bg.AccountNumber = &v
			}
		}
		if req.PONumber != nil {
			v := strings.TrimSpace(*req.PONumber)
			if v == "" {
				bg.PONumber = nil
			} else {
				bg.PONumber = &v
			}
		}
		if req.BGAmount != nil {
			if paise(*req.BGAmount) <= 0 {
				return bgInvalid("BG amount must be greater than zero")
			}
			bg.BGAmount = round2(*req.BGAmount)
		}
		if req.IssueDate != nil && strings.TrimSpace(*req.IssueDate) != "" {
			d, err := parseDateFlexible(*req.IssueDate)
			if err != nil || d == nil {
				return bgInvalid("invalid issue date")
			}
			bg.IssueDate = startOfDayUTC(*d)
		}
		if req.BGDurationMonths != nil {
			if *req.BGDurationMonths <= 0 {
				return bgInvalid("BG duration (months) must be greater than zero")
			}
			bg.BGDurationMonths = *req.BGDurationMonths
		}
		var explicitExpiry, explicitClaimEnd *time.Time
		if req.ExpiryDate != nil && strings.TrimSpace(*req.ExpiryDate) != "" {
			if explicitExpiry, err = parseDateFlexible(*req.ExpiryDate); err != nil {
				return bgInvalid("invalid expiry date: %v", err)
			}
		} else {
			e := bg.ExpiryDate
			explicitExpiry = &e
		}
		claimDays := &bg.ClaimPeriodDays
		if req.ClaimPeriodDays != nil {
			claimDays = req.ClaimPeriodDays
		}
		if req.ClaimEndDate != nil && strings.TrimSpace(*req.ClaimEndDate) != "" {
			if explicitClaimEnd, err = parseDateFlexible(*req.ClaimEndDate); err != nil {
				return bgInvalid("invalid claim end date: %v", err)
			}
		}
		if req.Remarks != nil {
			bg.Remarks = req.Remarks
		}

		expiry, finalClaimDays, claimEnd, recovery, err := computeBGDates(bg.IssueDate, bg.BGDurationMonths, explicitExpiry, claimDays, explicitClaimEnd, bid)
		if err != nil {
			return err
		}
		bg.ExpiryDate = expiry
		bg.ClaimPeriodDays = finalClaimDays
		bg.ClaimEndDate = claimEnd
		bg.ExpectedRecoveryDate = recovery
		bg.UpdatedBy = actorPtr

		if err := tx.Save(ctx, bg); err != nil {
			return err
		}
		if err := tx.SyncFDBGNumber(ctx, bg.BGNumber); err != nil {
			return err
		}
		if err := tx.LogEvent(ctx, &domain.TenderBGEvent{
			BidID:          bidID,
			BGID:           bg.ID,
			EventType:      domain.BGEventUpdated,
			EventDate:      time.Now().UTC(),
			ActorID:        actorPtr,
			ActorName:      strPtr(actorName),
			ActorRole:      strPtr(actorRole),
			Remarks:        req.Remarks,
			PreviousValues: prev,
			NewValues:      bgSnapshot(bg),
		}); err != nil {
			return err
		}
		updated = bg
		return nil
	}); err != nil {
		return nil, err
	}

	s.bgStageEvent(ctx, bidID, bid.Title, actorID, "BG_UPDATED", fmt.Sprintf("BG %s details updated by %s", updated.BGNumber, actorName))
	cfg, _ := s.repo.GetBGNotificationConfig(ctx)
	remDays := 30
	if cfg != nil {
		remDays = cfg.ReminderDays
	}
	return s.buildBGResponse(bid, updated, remDays), nil
}

func (s *bidService) ExtendBG(ctx context.Context, bidID string, req *domain.ExtendBGRequest, actorID string, actorRoles []string) (*domain.TenderBGResponse, error) {
	if !isBGAuthorized(actorRoles) {
		return nil, bgForbidden("only FM, MD, RM, and Super Admin can extend a BG")
	}
	if strings.TrimSpace(req.Remarks) == "" {
		return nil, bgInvalid("remarks are required for a BG extension")
	}
	newExpiry, err := parseDateFlexible(req.NewExpiryDate)
	if err != nil || newExpiry == nil {
		return nil, bgInvalid("valid new expiry date is required")
	}
	var explicitClaimEnd *time.Time
	if req.NewClaimEndDate != nil && strings.TrimSpace(*req.NewClaimEndDate) != "" {
		if explicitClaimEnd, err = parseDateFlexible(*req.NewClaimEndDate); err != nil {
			return nil, bgInvalid("invalid new claim end date: %v", err)
		}
	}
	bid, err := s.repo.GetByID(ctx, bidID)
	if err != nil {
		return nil, err
	}
	actorName, actorRole := s.resolveBGActor(ctx, actorID, actorRoles)
	var actorPtr *string
	if actorID != "" {
		actorPtr = &actorID
	}

	var updated *domain.TenderBGDetails
	if err := s.repo.WithBGTx(ctx, bidID, func(tx domain.BGTx) error {
		bg, err := tx.Lock(ctx)
		if err != nil {
			return err
		}
		if bg == nil {
			return bgInvalid("no Bank Guarantee exists for this tender")
		}
		if !isBGActive(bg.Status) {
			return bgInvalid("BG in status %s cannot be extended", bg.Status)
		}
		newExpDay := startOfDayUTC(*newExpiry)
		if !newExpDay.After(startOfDayUTC(bg.ExpiryDate)) {
			return bgInvalid("new expiry date must be after the current expiry date (%s)", bg.ExpiryDate.Format("2006-01-02"))
		}

		prev := bgSnapshot(bg)
		duration := bg.BGDurationMonths
		if req.BGDurationMonths != nil && *req.BGDurationMonths > 0 {
			duration = *req.BGDurationMonths
		}
		claimDays := &bg.ClaimPeriodDays
		if req.ClaimPeriodDays != nil {
			claimDays = req.ClaimPeriodDays
		}

		expiry, finalClaimDays, claimEnd, recovery, err := computeBGDates(bg.IssueDate, duration, &newExpDay, claimDays, explicitClaimEnd, bid)
		if err != nil {
			return err
		}
		remarks := strings.TrimSpace(req.Remarks)
		bg.BGDurationMonths = duration
		bg.ExpiryDate = expiry
		bg.ClaimPeriodDays = finalClaimDays
		bg.ClaimEndDate = claimEnd
		bg.ExpectedRecoveryDate = recovery
		bg.Status = domain.BGStatusExtended
		bg.Remarks = &remarks
		bg.UpdatedBy = actorPtr

		if err := tx.Save(ctx, bg); err != nil {
			return err
		}
		if err := tx.LogEvent(ctx, &domain.TenderBGEvent{
			BidID:          bidID,
			BGID:           bg.ID,
			EventType:      domain.BGEventExtended,
			EventDate:      time.Now().UTC(),
			ActorID:        actorPtr,
			ActorName:      strPtr(actorName),
			ActorRole:      strPtr(actorRole),
			Remarks:        &remarks,
			PreviousValues: prev,
			NewValues:      bgSnapshot(bg),
		}); err != nil {
			return err
		}
		updated = bg
		return nil
	}); err != nil {
		return nil, err
	}

	s.bgStageEvent(ctx, bidID, bid.Title, actorID, "BG_EXTENDED",
		fmt.Sprintf("BG %s extended to %s (claim end %s) by %s", updated.BGNumber, updated.ExpiryDate.Format("02 Jan 2006"), updated.ClaimEndDate.Format("02 Jan 2006"), actorName))
	s.notifyBGStakeholders(ctx, bid, actorID, "BG_EXTENDED",
		fmt.Sprintf("BG Extended: %s — %s", updated.BGNumber, bid.Title),
		fmt.Sprintf("<p>Bank Guarantee <strong>%s</strong> for tender <strong>%s</strong> has been extended by <strong>%s</strong>.</p><p>New Expiry: <strong>%s</strong> | New Claim End: <strong>%s</strong> | Expected Recovery: <strong>%s</strong></p><p>Remarks: %s</p>",
			html.EscapeString(updated.BGNumber), html.EscapeString(bid.Title), html.EscapeString(actorName),
			updated.ExpiryDate.Format("02 Jan 2006"), updated.ClaimEndDate.Format("02 Jan 2006"), updated.ExpectedRecoveryDate.Format("02 Jan 2006"),
			html.EscapeString(strings.TrimSpace(req.Remarks))))

	cfg, _ := s.repo.GetBGNotificationConfig(ctx)
	remDays := 30
	if cfg != nil {
		remDays = cfg.ReminderDays
	}
	return s.buildBGResponse(bid, updated, remDays), nil
}

func (s *bidService) ReleaseBG(ctx context.Context, bidID string, req *domain.ReleaseBGRequest, actorID string, actorRoles []string) (*domain.TenderBGResponse, error) {
	if !isBGAuthorized(actorRoles) {
		return nil, bgForbidden("only FM, MD, RM, and Super Admin can release a BG")
	}
	releasedDate, err := parseDateFlexible(req.ReleasedDate)
	if err != nil || releasedDate == nil {
		return nil, bgInvalid("valid release date is required")
	}
	bid, err := s.repo.GetByID(ctx, bidID)
	if err != nil {
		return nil, err
	}
	actorName, actorRole := s.resolveBGActor(ctx, actorID, actorRoles)
	var actorPtr *string
	if actorID != "" {
		actorPtr = &actorID
	}

	var updated *domain.TenderBGDetails
	if err := s.repo.WithBGTx(ctx, bidID, func(tx domain.BGTx) error {
		bg, err := tx.Lock(ctx)
		if err != nil {
			return err
		}
		if bg == nil {
			return bgInvalid("no Bank Guarantee exists for this tender")
		}
		if !isBGActive(bg.Status) {
			return bgInvalid("BG in status %s is already closed", bg.Status)
		}
		prev := bgSnapshot(bg)
		rd := startOfDayUTC(*releasedDate)
		bg.Status = domain.BGStatusReleased
		bg.ReleasedDate = &rd
		if req.Remarks != nil {
			bg.Remarks = req.Remarks
		}
		bg.UpdatedBy = actorPtr

		if err := tx.Save(ctx, bg); err != nil {
			return err
		}
		if err := tx.LogEvent(ctx, &domain.TenderBGEvent{
			BidID:          bidID,
			BGID:           bg.ID,
			EventType:      domain.BGEventReleased,
			EventDate:      rd,
			ActorID:        actorPtr,
			ActorName:      strPtr(actorName),
			ActorRole:      strPtr(actorRole),
			Remarks:        req.Remarks,
			PreviousValues: prev,
			NewValues:      bgSnapshot(bg),
		}); err != nil {
			return err
		}
		updated = bg
		return nil
	}); err != nil {
		return nil, err
	}

	s.bgStageEvent(ctx, bidID, bid.Title, actorID, "BG_RELEASED",
		fmt.Sprintf("BG %s marked Released on %s by %s", updated.BGNumber, updated.ReleasedDate.Format("02 Jan 2006"), actorName))
	s.notifyBGStakeholders(ctx, bid, actorID, "BG_RELEASED",
		fmt.Sprintf("BG Released: %s — %s", updated.BGNumber, bid.Title),
		fmt.Sprintf("<p>Bank Guarantee <strong>%s</strong> (<strong>₹%.2f</strong>) for tender <strong>%s</strong> was marked <strong>Released</strong> on <strong>%s</strong> by <strong>%s</strong>.</p>",
			html.EscapeString(updated.BGNumber), updated.BGAmount, html.EscapeString(bid.Title),
			updated.ReleasedDate.Format("02 Jan 2006"), html.EscapeString(actorName)))

	cfg, _ := s.repo.GetBGNotificationConfig(ctx)
	remDays := 30
	if cfg != nil {
		remDays = cfg.ReminderDays
	}
	return s.buildBGResponse(bid, updated, remDays), nil
}

func (s *bidService) EncashBG(ctx context.Context, bidID string, req *domain.EncashBGRequest, actorID string, actorRoles []string) (*domain.TenderBGResponse, error) {
	if !isBGAuthorized(actorRoles) {
		return nil, bgForbidden("only FM, MD, RM, and Super Admin can record BG encashment")
	}
	if strings.TrimSpace(req.Remarks) == "" {
		return nil, bgInvalid("remarks are required for BG encashment")
	}
	if paise(req.EncashedAmount) <= 0 {
		return nil, bgInvalid("encashed amount must be greater than zero")
	}
	encashedDate, err := parseDateFlexible(req.EncashedDate)
	if err != nil || encashedDate == nil {
		return nil, bgInvalid("valid encashment date is required")
	}
	bid, err := s.repo.GetByID(ctx, bidID)
	if err != nil {
		return nil, err
	}
	actorName, actorRole := s.resolveBGActor(ctx, actorID, actorRoles)
	var actorPtr *string
	if actorID != "" {
		actorPtr = &actorID
	}

	var updated *domain.TenderBGDetails
	if err := s.repo.WithBGTx(ctx, bidID, func(tx domain.BGTx) error {
		bg, err := tx.Lock(ctx)
		if err != nil {
			return err
		}
		if bg == nil {
			return bgInvalid("no Bank Guarantee exists for this tender")
		}
		if !isBGActive(bg.Status) {
			return bgInvalid("BG in status %s is already closed", bg.Status)
		}
		if paise(req.EncashedAmount) > paise(bg.BGAmount) {
			return bgInvalid("encashed amount (₹%.2f) cannot exceed BG amount (₹%.2f)", req.EncashedAmount, bg.BGAmount)
		}
		prev := bgSnapshot(bg)
		ed := startOfDayUTC(*encashedDate)
		amt := round2(req.EncashedAmount)
		remarks := strings.TrimSpace(req.Remarks)
		bg.Status = domain.BGStatusEncashed
		bg.EncashedDate = &ed
		bg.EncashedAmount = &amt
		bg.Remarks = &remarks
		bg.UpdatedBy = actorPtr

		if err := tx.Save(ctx, bg); err != nil {
			return err
		}
		if err := tx.LogEvent(ctx, &domain.TenderBGEvent{
			BidID:          bidID,
			BGID:           bg.ID,
			EventType:      domain.BGEventEncashed,
			EventDate:      ed,
			ActorID:        actorPtr,
			ActorName:      strPtr(actorName),
			ActorRole:      strPtr(actorRole),
			Remarks:        &remarks,
			PreviousValues: prev,
			NewValues:      bgSnapshot(bg),
		}); err != nil {
			return err
		}
		updated = bg
		return nil
	}); err != nil {
		return nil, err
	}

	s.bgStageEvent(ctx, bidID, bid.Title, actorID, "BG_ENCASHED",
		fmt.Sprintf("BG %s encashed (₹%.2f) on %s by %s", updated.BGNumber, *updated.EncashedAmount, updated.EncashedDate.Format("02 Jan 2006"), actorName))
	s.notifyBGStakeholders(ctx, bid, actorID, "BG_ENCASHED",
		fmt.Sprintf("BG Encashed: %s — %s", updated.BGNumber, bid.Title),
		fmt.Sprintf("<p>Bank Guarantee <strong>%s</strong> for tender <strong>%s</strong> was <strong>Encashed</strong> for <strong>₹%.2f</strong> on <strong>%s</strong> by <strong>%s</strong>.</p><p>Remarks: %s</p>",
			html.EscapeString(updated.BGNumber), html.EscapeString(bid.Title), *updated.EncashedAmount,
			updated.EncashedDate.Format("02 Jan 2006"), html.EscapeString(actorName), html.EscapeString(strings.TrimSpace(req.Remarks))))

	cfg, _ := s.repo.GetBGNotificationConfig(ctx)
	remDays := 30
	if cfg != nil {
		remDays = cfg.ReminderDays
	}
	return s.buildBGResponse(bid, updated, remDays), nil
}

func (s *bidService) GetBGEvents(ctx context.Context, bidID string, actorRoles []string) ([]domain.TenderBGEvent, error) {
	if !isBGAuthorized(actorRoles) {
		return nil, bgForbidden("only FM, MD, RM, and Super Admin can view BG event history")
	}
	return s.repo.GetBGEvents(ctx, bidID)
}

func fdSnapshot(fd *domain.TenderBGFixedDeposit) json.RawMessage {
	if fd == nil {
		return json.RawMessage("{}")
	}
	m := map[string]any{
		"bg_number":     fd.BGNumber,
		"fd_auto_renew": fd.FDAutoRenew,
	}
	if fd.FDAccountNumber != nil && *fd.FDAccountNumber != "" {
		m["fd_account_number"] = *fd.FDAccountNumber
	}
	if fd.FDBankName != nil && *fd.FDBankName != "" {
		m["fd_bank_name"] = *fd.FDBankName
	}
	if fd.FDAmount != nil {
		m["fd_amount"] = *fd.FDAmount
	}
	if fd.FDStartDate != nil {
		m["fd_start_date"] = fd.FDStartDate.UTC().Format("2006-01-02")
	}
	if fd.FDMaturityDate != nil {
		m["fd_maturity_date"] = fd.FDMaturityDate.UTC().Format("2006-01-02")
	}
	if fd.FDInterestRate != nil {
		m["fd_interest_rate"] = *fd.FDInterestRate
	}
	if fd.FDMaturityAmount != nil {
		m["fd_maturity_amount"] = *fd.FDMaturityAmount
	}
	if fd.FDStatus != nil && *fd.FDStatus != "" {
		m["fd_status"] = *fd.FDStatus
	}
	if fd.FDClosedDate != nil {
		m["fd_closed_date"] = fd.FDClosedDate.UTC().Format("2006-01-02")
	}
	if fd.FDRemarks != nil && *fd.FDRemarks != "" {
		m["fd_remarks"] = *fd.FDRemarks
	}
	b, _ := json.Marshal(m)
	return b
}

func trimOptPtr(p *string) *string {
	if p == nil {
		return nil
	}
	v := strings.TrimSpace(*p)
	if v == "" {
		return nil
	}
	return &v
}

func (s *bidService) GetBGFixedDeposit(ctx context.Context, bidID string, actorRoles []string) (*domain.TenderBGFixedDeposit, error) {
	if !isBGAuthorized(actorRoles) {
		return nil, bgForbidden("only FM, MD, RM, and Super Admin can view BG Fixed Deposit details")
	}
	return s.repo.GetBGFixedDeposit(ctx, bidID)
}

func (s *bidService) UpsertBGFixedDeposit(ctx context.Context, bidID string, req *domain.UpsertBGFixedDepositRequest, actorID string, actorRoles []string) (*domain.TenderBGFixedDeposit, error) {
	if !isBGAuthorized(actorRoles) {
		return nil, bgForbidden("only FM, MD, RM, and Super Admin can update BG Fixed Deposit details")
	}
	if req.FDAmount != nil && paise(*req.FDAmount) < 0 {
		return nil, bgInvalid("FD amount cannot be negative")
	}
	if req.FDInterestRate != nil && *req.FDInterestRate < 0 {
		return nil, bgInvalid("FD interest rate cannot be negative")
	}
	if req.FDMaturityAmount != nil && paise(*req.FDMaturityAmount) < 0 {
		return nil, bgInvalid("FD maturity amount cannot be negative")
	}

	var startDate, maturityDate, closedDate *time.Time
	var err error
	if req.FDStartDate != nil && strings.TrimSpace(*req.FDStartDate) != "" {
		if startDate, err = parseDateFlexible(*req.FDStartDate); err != nil {
			return nil, bgInvalid("invalid FD start date: %v", err)
		}
		if startDate != nil {
			d := startOfDayUTC(*startDate)
			startDate = &d
		}
	}
	if req.FDMaturityDate != nil && strings.TrimSpace(*req.FDMaturityDate) != "" {
		if maturityDate, err = parseDateFlexible(*req.FDMaturityDate); err != nil {
			return nil, bgInvalid("invalid FD maturity date: %v", err)
		}
		if maturityDate != nil {
			d := startOfDayUTC(*maturityDate)
			maturityDate = &d
		}
	}
	if req.FDClosedDate != nil && strings.TrimSpace(*req.FDClosedDate) != "" {
		if closedDate, err = parseDateFlexible(*req.FDClosedDate); err != nil {
			return nil, bgInvalid("invalid FD closed date: %v", err)
		}
		if closedDate != nil {
			d := startOfDayUTC(*closedDate)
			closedDate = &d
		}
	}
	if startDate != nil && maturityDate != nil && maturityDate.Before(*startDate) {
		return nil, bgInvalid("FD maturity date cannot be before FD start date")
	}

	bid, err := s.repo.GetByID(ctx, bidID)
	if err != nil {
		return nil, err
	}
	actorName, actorRole := s.resolveBGActor(ctx, actorID, actorRoles)
	var actorPtr *string
	if actorID != "" {
		actorPtr = &actorID
	}

	var saved *domain.TenderBGFixedDeposit
	if err := s.repo.WithBGTx(ctx, bidID, func(tx domain.BGTx) error {
		bg, err := tx.Lock(ctx)
		if err != nil {
			return err
		}
		if bg == nil {
			return bgInvalid("BG must be issued and active before adding Fixed Deposit details")
		}
		if !isBGActive(bg.Status) {
			return bgInvalid("Fixed Deposit details can only be added or updated while the BG is active")
		}
		prevFD, err := tx.GetFD(ctx)
		if err != nil {
			return err
		}
		prevSnap := fdSnapshot(prevFD)

		var fdAmt, fdRate, fdMatAmt *float64
		if req.FDAmount != nil {
			v := round2(*req.FDAmount)
			fdAmt = &v
		}
		if req.FDInterestRate != nil {
			v := math.Round(*req.FDInterestRate*1000) / 1000
			fdRate = &v
		}
		if req.FDMaturityAmount != nil {
			v := round2(*req.FDMaturityAmount)
			fdMatAmt = &v
		}
		autoRenew := false
		if req.FDAutoRenew != nil {
			autoRenew = *req.FDAutoRenew
		}
		remarks := trimOptPtr(req.FDRemarks)

		fd := &domain.TenderBGFixedDeposit{
			BGID:             bg.ID,
			BidID:            bidID,
			BGNumber:         bg.BGNumber,
			FDAccountNumber:  trimOptPtr(req.FDAccountNumber),
			FDBankName:       trimOptPtr(req.FDBankName),
			FDAmount:         fdAmt,
			FDStartDate:      startDate,
			FDMaturityDate:   maturityDate,
			FDInterestRate:   fdRate,
			FDMaturityAmount: fdMatAmt,
			FDAutoRenew:      autoRenew,
			FDStatus:         trimOptPtr(req.FDStatus),
			FDClosedDate:     closedDate,
			FDRemarks:        remarks,
			CreatedBy:        actorPtr,
			UpdatedBy:        actorPtr,
		}
		if err := tx.UpsertFD(ctx, fd); err != nil {
			return err
		}
		if err := tx.LogEvent(ctx, &domain.TenderBGEvent{
			BidID:          bidID,
			BGID:           bg.ID,
			EventType:      domain.BGEventFDUpdated,
			EventDate:      time.Now().UTC(),
			ActorID:        actorPtr,
			ActorName:      strPtr(actorName),
			ActorRole:      strPtr(actorRole),
			Remarks:        remarks,
			PreviousValues: prevSnap,
			NewValues:      fdSnapshot(fd),
		}); err != nil {
			return err
		}
		saved = fd
		return nil
	}); err != nil {
		return nil, err
	}

	s.bgStageEvent(ctx, bidID, bid.Title, actorID, "BG_FD_UPDATED",
		fmt.Sprintf("Fixed Deposit details updated for BG %s by %s", saved.BGNumber, actorName))
	return saved, nil
}

func (s *bidService) DeleteBGFixedDeposit(ctx context.Context, bidID string, actorID string, actorRoles []string) error {
	if !isBGAuthorized(actorRoles) {
		return bgForbidden("only FM, MD, RM, and Super Admin can remove BG Fixed Deposit details")
	}
	bid, err := s.repo.GetByID(ctx, bidID)
	if err != nil {
		return err
	}
	actorName, actorRole := s.resolveBGActor(ctx, actorID, actorRoles)
	var actorPtr *string
	if actorID != "" {
		actorPtr = &actorID
	}
	var bgNum string
	if err := s.repo.WithBGTx(ctx, bidID, func(tx domain.BGTx) error {
		bg, err := tx.Lock(ctx)
		if err != nil {
			return err
		}
		if bg == nil {
			return bgInvalid("no Bank Guarantee exists for this tender")
		}
		if !isBGActive(bg.Status) {
			return bgInvalid("Fixed Deposit details cannot be removed on a closed BG")
		}
		prevFD, err := tx.GetFD(ctx)
		if err != nil {
			return err
		}
		if prevFD == nil {
			return nil
		}
		bgNum = bg.BGNumber
		if err := tx.DeleteFD(ctx); err != nil {
			return err
		}
		return tx.LogEvent(ctx, &domain.TenderBGEvent{
			BidID:          bidID,
			BGID:           bg.ID,
			EventType:      domain.BGEventFDRemoved,
			EventDate:      time.Now().UTC(),
			ActorID:        actorPtr,
			ActorName:      strPtr(actorName),
			ActorRole:      strPtr(actorRole),
			PreviousValues: fdSnapshot(prevFD),
			NewValues:      json.RawMessage("{}"),
		})
	}); err != nil {
		return err
	}
	if bgNum != "" {
		s.bgStageEvent(ctx, bidID, bid.Title, actorID, "BG_FD_REMOVED",
			fmt.Sprintf("Fixed Deposit removed from BG %s by %s", bgNum, actorName))
	}
	return nil
}

func (s *bidService) GetBGNotificationConfig(ctx context.Context, actorRoles []string) (*domain.BGNotificationConfig, error) {
	if !isBGAuthorized(actorRoles) {
		return nil, bgForbidden("only FM, MD, RM, and Super Admin can view BG notification config")
	}
	return s.repo.GetBGNotificationConfig(ctx)
}

func (s *bidService) UpdateBGNotificationConfig(ctx context.Context, req *domain.UpdateBGNotificationConfigRequest, actorID string, actorRoles []string) (*domain.BGNotificationConfig, error) {
	if !isBGAuthorized(actorRoles) {
		return nil, bgForbidden("only FM, MD, RM, and Super Admin can update BG notification config")
	}
	if req.ReminderDays < 1 || req.ReminderDays > 365 {
		return nil, bgInvalid("reminder days must be between 1 and 365")
	}
	current, err := s.repo.GetBGNotificationConfig(ctx)
	if err != nil {
		return nil, err
	}
	cfg := &domain.BGNotificationConfig{
		ReminderDays: req.ReminderDays,
		NotifyFM:     current.NotifyFM,
		NotifyMD:     current.NotifyMD,
		NotifyRM:     current.NotifyRM,
	}
	if req.NotifyFM != nil {
		cfg.NotifyFM = *req.NotifyFM
	}
	if req.NotifyMD != nil {
		cfg.NotifyMD = *req.NotifyMD
	}
	if req.NotifyRM != nil {
		cfg.NotifyRM = *req.NotifyRM
	}
	if actorID != "" {
		cfg.UpdatedBy = &actorID
	}
	return s.repo.UpdateBGNotificationConfig(ctx, cfg)
}
