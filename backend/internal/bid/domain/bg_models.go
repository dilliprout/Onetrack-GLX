package domain

import (
	"encoding/json"
	"time"
)

// BG Lifecycle Statuses
const (
	BGStatusIssued   = "Issued"
	BGStatusExtended = "Extended"
	BGStatusReleased = "Released"
	BGStatusEncashed = "Encashed"
)

// BG Event Types
const (
	BGEventIssued    = "ISSUED"
	BGEventUpdated   = "UPDATED"
	BGEventExtended  = "EXTENDED"
	BGEventReleased  = "RELEASED"
	BGEventEncashed  = "ENCASHED"
	BGEventFDUpdated = "FD_UPDATED"
	BGEventFDRemoved = "FD_REMOVED"
)

// FD Statuses (optional, used only when a BG has an FD linked)
const (
	FDStatusActive     = "Active / Lien Marked"
	FDStatusExtended   = "Extended"
	FDStatusMatured    = "Matured"
	FDStatusClosed     = "Closed / Released"
	FDStatusLiquidated = "Liquidated"
)

// ────────────────────────────────────────
// Domain Entities
// ────────────────────────────────────────

type TenderBGDetails struct {
	ID                   string     `json:"id"`
	BidID                string     `json:"bid_id"`
	BGNumber             string     `json:"bg_number"`
	IssuingBank          string     `json:"issuing_bank"`
	AccountNumber        *string    `json:"account_number,omitempty"`
	PONumber             *string    `json:"po_number,omitempty"`
	BGAmount             float64    `json:"bg_amount"`
	IssueDate            time.Time  `json:"issue_date"`
	BGDurationMonths     int        `json:"bg_duration_months"`
	ExpiryDate           time.Time  `json:"expiry_date"`
	ClaimPeriodDays      int        `json:"claim_period_days"`
	ClaimEndDate         time.Time  `json:"claim_end_date"`
	ExpectedRecoveryDate time.Time  `json:"expected_recovery_date"`
	Status               string     `json:"status"`
	ReleasedDate         *time.Time `json:"released_date,omitempty"`
	EncashedDate         *time.Time `json:"encashed_date,omitempty"`
	EncashedAmount       *float64   `json:"encashed_amount,omitempty"`
	Remarks              *string    `json:"remarks,omitempty"`
	CreatedBy            *string    `json:"created_by,omitempty"`
	UpdatedBy            *string    `json:"updated_by,omitempty"`
	CreatedAt            time.Time  `json:"created_at"`
	UpdatedAt            time.Time  `json:"updated_at"`
}

type TenderBGEvent struct {
	ID             string          `json:"id"`
	BidID          string          `json:"bid_id"`
	BGID           string          `json:"bg_id"`
	EventType      string          `json:"event_type"`
	EventDate      time.Time       `json:"event_date"`
	ActorID        *string         `json:"actor_id,omitempty"`
	ActorName      *string         `json:"actor_name,omitempty"`
	ActorRole      *string         `json:"actor_role,omitempty"`
	Remarks        *string         `json:"remarks,omitempty"`
	PreviousValues json.RawMessage `json:"previous_values"`
	NewValues      json.RawMessage `json:"new_values"`
	CreatedAt      time.Time       `json:"created_at"`
}

type BGNotificationConfig struct {
	ReminderDays int       `json:"reminder_days"`
	NotifyFM     bool      `json:"notify_fm"`
	NotifyMD     bool      `json:"notify_md"`
	NotifyRM     bool      `json:"notify_rm"`
	UpdatedBy    *string   `json:"updated_by,omitempty"`
	UpdatedAt    time.Time `json:"updated_at"`
}

// ────────────────────────────────────────
// Request DTOs
// ────────────────────────────────────────

type CreateBGRequest struct {
	BGNumber         string  `json:"bg_number" binding:"required"`
	IssuingBank      string  `json:"issuing_bank" binding:"required"`
	AccountNumber    *string `json:"account_number,omitempty"`
	PONumber         *string `json:"po_number,omitempty"`
	BGAmount         float64 `json:"bg_amount" binding:"required"`
	IssueDate        string  `json:"issue_date" binding:"required"`
	BGDurationMonths int     `json:"bg_duration_months" binding:"required"`
	ExpiryDate       *string `json:"expiry_date,omitempty"`
	ClaimPeriodDays  *int    `json:"claim_period_days,omitempty"`
	ClaimEndDate     *string `json:"claim_end_date,omitempty"`
	Status           *string `json:"status,omitempty"`
	ReleasedDate     *string `json:"released_date,omitempty"`
	Remarks          *string `json:"remarks,omitempty"`
}

type UpdateBGRequest struct {
	BGNumber         *string  `json:"bg_number,omitempty"`
	IssuingBank      *string  `json:"issuing_bank,omitempty"`
	AccountNumber    *string  `json:"account_number,omitempty"`
	PONumber         *string  `json:"po_number,omitempty"`
	BGAmount         *float64 `json:"bg_amount,omitempty"`
	IssueDate        *string  `json:"issue_date,omitempty"`
	BGDurationMonths *int     `json:"bg_duration_months,omitempty"`
	ExpiryDate       *string  `json:"expiry_date,omitempty"`
	ClaimPeriodDays  *int     `json:"claim_period_days,omitempty"`
	ClaimEndDate     *string  `json:"claim_end_date,omitempty"`
	Remarks          *string  `json:"remarks,omitempty"`
}

type ExtendBGRequest struct {
	NewExpiryDate    string  `json:"new_expiry_date" binding:"required"`
	ClaimPeriodDays  *int    `json:"claim_period_days,omitempty"`
	NewClaimEndDate  *string `json:"new_claim_end_date,omitempty"`
	BGDurationMonths *int    `json:"bg_duration_months,omitempty"`
	Remarks          string  `json:"remarks" binding:"required"`
}

type ReleaseBGRequest struct {
	ReleasedDate string  `json:"released_date" binding:"required"`
	Remarks      *string `json:"remarks,omitempty"`
}

type EncashBGRequest struct {
	EncashedDate   string  `json:"encashed_date" binding:"required"`
	EncashedAmount float64 `json:"encashed_amount" binding:"required"`
	Remarks        string  `json:"remarks" binding:"required"`
}

type UpdateBGNotificationConfigRequest struct {
	ReminderDays int   `json:"reminder_days" binding:"required"`
	NotifyFM     *bool `json:"notify_fm,omitempty"`
	NotifyMD     *bool `json:"notify_md,omitempty"`
	NotifyRM     *bool `json:"notify_rm,omitempty"`
}

// ────────────────────────────────────────
// Response DTOs
// ────────────────────────────────────────

type TenderBGFixedDeposit struct {
	ID               string     `json:"id"`
	BGID             string     `json:"bg_id"`
	BidID            string     `json:"bid_id"`
	BGNumber         string     `json:"bg_number"`
	FDAccountNumber  *string    `json:"fd_account_number,omitempty"`
	FDBankName       *string    `json:"fd_bank_name,omitempty"`
	FDAmount         *float64   `json:"fd_amount,omitempty"`
	FDStartDate      *time.Time `json:"fd_start_date,omitempty"`
	FDMaturityDate   *time.Time `json:"fd_maturity_date,omitempty"`
	FDInterestRate   *float64   `json:"fd_interest_rate,omitempty"`
	FDMaturityAmount *float64   `json:"fd_maturity_amount,omitempty"`
	FDAutoRenew      bool       `json:"fd_auto_renew"`
	FDStatus         *string    `json:"fd_status,omitempty"`
	FDClosedDate     *time.Time `json:"fd_closed_date,omitempty"`
	FDRemarks        *string    `json:"fd_remarks,omitempty"`
	CreatedBy        *string    `json:"created_by,omitempty"`
	UpdatedBy        *string    `json:"updated_by,omitempty"`
	CreatedAt        time.Time  `json:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at"`
}

type UpsertBGFixedDepositRequest struct {
	FDAccountNumber  *string  `json:"fd_account_number,omitempty"`
	FDBankName       *string  `json:"fd_bank_name,omitempty"`
	FDAmount         *float64 `json:"fd_amount,omitempty"`
	FDStartDate      *string  `json:"fd_start_date,omitempty"`
	FDMaturityDate   *string  `json:"fd_maturity_date,omitempty"`
	FDInterestRate   *float64 `json:"fd_interest_rate,omitempty"`
	FDMaturityAmount *float64 `json:"fd_maturity_amount,omitempty"`
	FDAutoRenew      *bool    `json:"fd_auto_renew,omitempty"`
	FDStatus         *string  `json:"fd_status,omitempty"`
	FDClosedDate     *string  `json:"fd_closed_date,omitempty"`
	FDRemarks        *string  `json:"fd_remarks,omitempty"`
}

type TenderBGResponse struct {
	TenderBGDetails
	BidNo                   *string               `json:"bid_no,omitempty"`
	GemBidNo                *string               `json:"gem_bid_no,omitempty"`
	BidTitle                string                `json:"bid_title"`
	OrganizationName        *string               `json:"organization_name,omitempty"`
	WorkflowStage           string                `json:"workflow_stage"`
	BidStatus               string                `json:"bid_status"`
	BidOutcome              *string               `json:"bid_outcome,omitempty"`
	BidStartDate            *time.Time            `json:"bid_start_date,omitempty"`
	BidEndDate              *time.Time            `json:"bid_end_date,omitempty"`
	BidDurationMonths       *int                  `json:"bid_duration_months,omitempty"`
	DeliveryCompleteDate    *time.Time            `json:"delivery_complete_date,omitempty"`
	EMDAccountNumber        *string               `json:"emd_account_number,omitempty"`
	POReceivedStatus        *string               `json:"po_received_status,omitempty"`
	POReceivedDate          *time.Time            `json:"po_received_date,omitempty"`
	ExtendsBeyondDelivery   bool                  `json:"extends_beyond_delivery"`
	ExtraDaysBeyondDelivery int                   `json:"extra_days_beyond_delivery"`
	DaysUntilClaimEnd       int                   `json:"days_until_claim_end"`
	IsUpcoming              bool                  `json:"is_upcoming"`
	IsOverdue               bool                  `json:"is_overdue"`
	FixedDeposit            *TenderBGFixedDeposit `json:"fixed_deposit,omitempty"`
}

type BGEligibleTender struct {
	ID                string     `json:"id"`
	BidNo             *string    `json:"bid_no,omitempty"`
	GemBidNo          *string    `json:"gem_bid_no,omitempty"`
	Title             string     `json:"title"`
	OrganizationName  *string    `json:"organization_name,omitempty"`
	WorkflowStage     string     `json:"workflow_stage"`
	BidStatus         string     `json:"bid_status"`
	BGRequired        bool       `json:"bg_required"`
	BGRate            *float64   `json:"bg_rate,omitempty"`
	BGDurationMonths  *int       `json:"bg_duration_months,omitempty"`
	EstimatedValue    *float64   `json:"estimated_value,omitempty"`
	FinalBidValue     *float64   `json:"final_bid_value,omitempty"`
	QuotedPrice       *float64   `json:"quoted_price,omitempty"`
	StartDate         *time.Time `json:"start_date,omitempty"`
	EndDate           *time.Time `json:"end_date,omitempty"`
	DurationMonths    *int       `json:"duration_months,omitempty"`
	POReceivedStatus  *string    `json:"po_received_status,omitempty"`
	POReceivedDate    *time.Time `json:"po_received_date,omitempty"`
	EMDAccountNumber  *string    `json:"emd_account_number,omitempty"`
	Remarks           *string    `json:"remarks,omitempty"`
}

type BGDashboardSummary struct {
	TotalActiveCount  int     `json:"total_active_count"`
	TotalActiveAmount float64 `json:"total_active_amount"`
	PendingIssueCount int     `json:"pending_issue_count"`
	UpcomingCount     int     `json:"upcoming_count"`
	OverdueCount      int     `json:"overdue_count"`
	ReleasedCount     int     `json:"released_count"`
	ReleasedAmount    float64 `json:"released_amount"`
	EncashedCount     int     `json:"encashed_count"`
	EncashedAmount    float64 `json:"encashed_amount"`
	BeyondDelivery    int     `json:"beyond_delivery_count"`
	ReminderDays      int     `json:"reminder_days"`
}

type BGListResponse struct {
	Summary         BGDashboardSummary `json:"summary"`
	Items           []TenderBGResponse `json:"items"`
	EligibleTenders []BGEligibleTender `json:"eligible_tenders"`
}
