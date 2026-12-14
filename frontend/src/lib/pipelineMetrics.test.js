// Run: node --test frontend/src/lib/pipelineMetrics.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { isSubmitted, isActiveStage, computePipelineSummary } from './pipelineMetrics.js'
import { getDerivedBidStatusAndOutcome, getSubmissionStatusVal } from './tenderFormat.js'

test('Stage 8 (GEM_SUBMISSION) not yet submitted stays ACTIVE / In Progress', () => {
  const stage8Unsubmitted = {
    id: 'b-1',
    workflow_stage: 'GEM_SUBMISSION',
    bid_status: 'ACTIVE',
    submission_done: false,
    submission_status: null,
    estimated_value: 500000,
  }
  assert.equal(isSubmitted(stage8Unsubmitted), false)
  assert.equal(isActiveStage(stage8Unsubmitted), true)
  assert.deepEqual(getDerivedBidStatusAndOutcome(stage8Unsubmitted), { status: 'ACTIVE', outcome: null })
  assert.equal(getSubmissionStatusVal(stage8Unsubmitted), 'Ready')

  const summary = computePipelineSummary([stage8Unsubmitted], Date.now())
  assert.equal(summary.activeBids.length, 1)
  assert.equal(summary.submittedBidsList.length, 0)
})

test('Cleared Stage 8 (TECHNICAL_EVALUATION) or flagged submission_done is Submitted', () => {
  const stage9 = {
    id: 'b-2',
    workflow_stage: 'TECHNICAL_EVALUATION',
    bid_status: 'ACTIVE',
    submission_done: false,
    quoted_price: 250000,
  }
  assert.equal(isSubmitted(stage9), true)
  assert.deepEqual(getDerivedBidStatusAndOutcome(stage9), { status: 'TECHNICAL_EVALUATION', outcome: null })
  assert.equal(getSubmissionStatusVal(stage9), 'Submitted')

  const flagged = {
    id: 'b-3',
    workflow_stage: 'GEM_SUBMISSION',
    bid_status: 'ACTIVE',
    submission_done: true,
    submission_status: 'Submitted',
    quoted_price: 100000,
  }
  assert.equal(isSubmitted(flagged), true)
  assert.deepEqual(getDerivedBidStatusAndOutcome(flagged), { status: 'TECHNICAL_EVALUATION', outcome: null })
  assert.equal(getSubmissionStatusVal(flagged), 'Submitted')
})
