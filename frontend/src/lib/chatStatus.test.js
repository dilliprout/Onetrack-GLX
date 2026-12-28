import test from 'node:test'
import assert from 'node:assert/strict'
import {
  getChatMessageReadMeta,
  formatReadBySummary,
  getUnreadRecipients,
  computeReceiptPopoverPosition,
} from './chatStatus.js'

test('defaults a newly posted message with no receipts to SENT (single tick)', () => {
  const meta = getChatMessageReadMeta({
    id: 'msg-1',
    sender_id: 'u-alice',
    content: 'Uploaded pricing sheet',
    read_by: [],
    read_count: 0,
  })
  assert.equal(meta.status, 'SENT')
  assert.equal(meta.label, 'Sent')
  assert.equal(meta.isRead, false)
  assert.equal(meta.readCount, 0)
  assert.equal(formatReadBySummary(meta.readBy, meta.readCount), 'Sent · Not viewed by recipients yet')
})

test('ignores accidental self-receipts from sender and stays SENT', () => {
  const meta = getChatMessageReadMeta({
    id: 'msg-2',
    sender_id: 'u-alice',
    read_by: [{ user_id: 'u-alice', full_name: 'Alice', role: 'BID_EXECUTIVE' }],
  })
  assert.equal(meta.status, 'SENT')
  assert.equal(meta.isRead, false)
  assert.equal(meta.readCount, 0)
  assert.equal(meta.readBy.length, 0)
})

test('flips to READ (double tick) when at least one recipient views message and deduplicates readers', () => {
  const meta = getChatMessageReadMeta({
    id: 'msg-3',
    sender_id: 'u-alice',
    delivery_status: 'READ',
    read_count: 2,
    read_by: [
      { user_id: 'u-bob', full_name: 'Bob Manager', role: 'REPORTING_MANAGER', read_at: '2026-12-28T07:10:00Z' },
      { user_id: 'u-bob', full_name: 'Bob Manager', role: 'REPORTING_MANAGER', read_at: '2026-12-28T07:10:00Z' },
      { user_id: 'u-carol', full_name: 'Carol Lead', role: 'PRESALES_MANAGER', read_at: '2026-12-28T07:12:00Z' },
    ],
  })
  assert.equal(meta.status, 'READ')
  assert.equal(meta.label, 'Read')
  assert.equal(meta.isRead, true)
  assert.equal(meta.readCount, 2)
  assert.equal(meta.readBy.length, 2)
  assert.equal(
    formatReadBySummary(meta.readBy, meta.readCount),
    'Read by Bob Manager, Carol Lead',
  )
})

test('computes pending unread recipients excluding sender and already-read members', () => {
  const pending = getUnreadRecipients(
    {
      sender_id: 'u-alice',
      read_by: [{ user_id: 'u-bob', full_name: 'Bob Manager' }],
    },
    [
      { id: 'u-alice', full_name: 'Alice Sender' },
      { id: 'u-bob', full_name: 'Bob Manager' },
      { id: 'u-dave', full_name: 'Dave Executive' },
    ],
  )
  assert.equal(pending.length, 1)
  assert.equal(pending[0].id, 'u-dave')
})

test('positions receipt popover above anchor when sufficient space exists and clamps right edge', () => {
  const pos = computeReceiptPopoverPosition(
    { top: 450, bottom: 472, left: 1180, right: 1250 },
    { width: 272, height: 220 },
    { width: 1280, height: 800 },
    'left',
  )
  assert.equal(pos.placement, 'top')
  assert.equal(pos.top, 450 - 6 - 220)
  assert.equal(pos.left, 1280 - 272 - 8)
})

test('flips receipt popover below anchor when message is near top edge of viewport', () => {
  const pos = computeReceiptPopoverPosition(
    { top: 40, bottom: 62, left: 300, right: 360 },
    { width: 272, height: 220 },
    { width: 1280, height: 800 },
    'left',
  )
  assert.equal(pos.placement, 'bottom')
  assert.equal(pos.top, 62 + 6)
  assert.equal(pos.left, 300)
})
