package repository

import (
	"strings"
	"testing"
)

// A tender sitting in Stage 8 (GEM_SUBMISSION) has completed Internal Approval
// and is awaiting Bid Submission — it must remain ACTIVE ("In Progress") until
// it clears Stage 8 or is explicitly flagged submitted.
func TestDerivedStatusExprKeepsUnsubmittedStage8Active(t *testing.T) {
	if strings.Contains(derivedStatusExpr, "'GEM_SUBMISSION'") {
		t.Fatalf("derivedStatusExpr must not treat workflow_stage GEM_SUBMISSION as submitted: %s", derivedStatusExpr)
	}
	for _, want := range []string{
		"'TECHNICAL_EVALUATION'",
		"'FINANCIAL_EVALUATION'",
		"'AWARD_HANDOVER'",
		"UPPER(COALESCE(b.submission_status, '')) = 'SUBMITTED'",
		"b.submission_done = true",
	} {
		if !strings.Contains(derivedStatusExpr, want) {
			t.Errorf("derivedStatusExpr missing %q in %s", want, derivedStatusExpr)
		}
	}
}
