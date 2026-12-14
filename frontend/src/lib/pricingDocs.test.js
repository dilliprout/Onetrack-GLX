// Run: node --test frontend/src/lib/pricingDocs.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_PRICING_DOC_BYTES, checkPricingDoc, pricingDocKind, parseCsvRows } from './pricingDocs.js'

test('checkPricingDoc accepts supported commercial formats and rejects empty/oversize/unknown', () => {
  assert.equal(checkPricingDoc({ name: 'boq.xlsx', size: 1024 }), '')
  assert.equal(checkPricingDoc({ name: 'quote.PDF', size: 2048 }), '')
  assert.equal(checkPricingDoc({ name: 'sheet.csv', size: 512 }), '')
  assert.equal(checkPricingDoc({ name: 'scan.png', size: 5000 }), '')
  assert.equal(checkPricingDoc({ name: 'empty.pdf', size: 0 }), 'The selected file is empty')
  assert.equal(checkPricingDoc({ name: 'big.xlsx', size: MAX_PRICING_DOC_BYTES + 1 }), 'The file exceeds the 25 MB limit')
  assert.match(checkPricingDoc({ name: 'script.exe', size: 100 }), /Unsupported file format/)
})

test('pricingDocKind classifies preview kinds accurately', () => {
  assert.equal(pricingDocKind({ originalName: 'Offer.pdf' }), 'pdf')
  assert.equal(pricingDocKind({ originalName: 'BOQ.xlsx' }), 'xlsx')
  assert.equal(pricingDocKind({ originalName: 'Legacy.xls' }), 'xls')
  assert.equal(pricingDocKind({ originalName: 'Matrix.csv' }), 'csv')
  assert.equal(pricingDocKind({ originalName: 'Terms.docx' }), 'docx')
  assert.equal(pricingDocKind({ originalName: 'Snapshot.jpeg' }), 'image')
  assert.equal(pricingDocKind({ originalName: 'Notes.txt' }), 'txt')
})

test('parseCsvRows parses quoted commas and CRLF rows', () => {
  const rows = parseCsvRows('\uFEFFItem,Qty,Unit Price\r\n"License, 1Yr",11,"21,000.00"\r\nAdobe,11,12000\n')
  assert.deepEqual(rows, [
    ['Item', 'Qty', 'Unit Price'],
    ['License, 1Yr', '11', '21,000.00'],
    ['Adobe', '11', '12000'],
  ])
})
