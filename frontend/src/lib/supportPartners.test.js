// Run: node --test frontend/src/lib/supportPartners.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  cleanSupportPartners,
  getSupportPartners,
  formatSupportPartners,
  buildSupportPayload,
} from './supportPartners.js'

test('cleanSupportPartners trims, drops blanks, and deduplicates case-insensitively', () => {
  assert.deepEqual(
    cleanSupportPartners(['  Acme Corp ', '', 'acme corp', 'Beta Systems, Pvt. Ltd.', '   ']),
    ['Acme Corp', 'Beta Systems, Pvt. Ltd.'],
  )
  assert.deepEqual(cleanSupportPartners(null), [])
})

test('getSupportPartners reads support_partner_names first and falls back to support_partner_name', () => {
  assert.deepEqual(
    getSupportPartners({ support_partner_names: ['Org A', 'Org B'], support_partner_name: 'Legacy' }),
    ['Org A', 'Org B'],
  )
  assert.deepEqual(
    getSupportPartners({ support_partner_names: [], support_partner_name: 'Legacy Org' }),
    ['Legacy Org'],
  )
  assert.deepEqual(getSupportPartners({}), [])
})

test('formatSupportPartners joins multiple organizations cleanly', () => {
  assert.equal(
    formatSupportPartners({ support_partner_names: ['Org A', 'Org B'] }),
    'Org A, Org B',
  )
  assert.equal(formatSupportPartners({}, 'Partner'), 'Partner')
})

test('buildSupportPayload clears partners for GLOBX and normalizes for IN_SUPPORT / OUT_SUPPORT', () => {
  assert.deepEqual(buildSupportPayload('GLOBX', ['Org A', 'Org B']), {
    support_type: 'GLOBX',
    support_partner_names: [],
    support_partner_name: '',
  })
  assert.deepEqual(buildSupportPayload('IN_SUPPORT', [' Org A ', 'org a', 'Org B']), {
    support_type: 'IN_SUPPORT',
    support_partner_names: ['Org A', 'Org B'],
    support_partner_name: 'Org A, Org B',
  })
})
