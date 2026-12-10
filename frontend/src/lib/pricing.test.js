// Run: node --test frontend/src/lib/pricing.test.js
import test from 'node:test'
import assert from 'node:assert/strict'
import { PRICING_TABLE_COLUMNS, fmtPricingMoney, computeL1PricingSummary, getCommercialSummaryMetrics } from './pricing.js'

test('pricing table columns match the requested 10-column order and headers', () => {
  assert.deepEqual(
    PRICING_TABLE_COLUMNS.map((c) => c.label),
    [
      'S.No.',
      'Description',
      'Qty',
      'Purchase Price Basic',
      'Margin %',
      'Globx Unit Price Excl GST',
      'GLOBX Total Price',
      'GST on Globx Unit Price',
      'GLOBX Unit Price with GST',
      'GLOBX Total Price with GST',
    ],
  )
})

test('computeL1PricingSummary picks L1 quote and computes unit/total excl & incl GST accurately', () => {
  const pricingData = {
    marginPct: 5,
    quotes: [
      {
        id: 1,
        distName: 'Expensive Dist',
        items: [{ desc: 'Firewall', qty: 10, basicPrice: 2000 }],
      },
      {
        id: 2,
        distName: 'L1 Dist',
        items: [
          { desc: 'Firewall', qty: 10, basicPrice: 1000, marginPct: 10 },
          { desc: 'Switch', qty: 2, basicPrice: 500 }, // uses fallback 5%
        ],
      },
    ],
    buyback: { enabled: false, items: [] },
  }

  const { l1Quote, l1Calculations } = computeL1PricingSummary(pricingData)
  assert.equal(l1Quote.distName, 'L1 Dist')
  assert.equal(l1Calculations.items.length, 2)

  const fw = l1Calculations.items[0]
  assert.equal(fw.sNo, 1)
  assert.equal(fw.qty, 10)
  assert.equal(fw.basicPrice, 1000)
  assert.equal(fw.itemMargin, 10)
  assert.equal(fw.unitPriceExclGst, 1100)
  assert.equal(fw.totalSellingExclGst, 11000)
  assert.equal(fw.unitGst, 198)
  assert.equal(fw.globxUnit, 1298)
  assert.equal(fw.globxTotal, 12980)

  const sw = l1Calculations.items[1]
  assert.equal(sw.itemMargin, 5)
  assert.equal(sw.unitPriceExclGst, 525)
  assert.equal(sw.totalSellingExclGst, 1050)
  assert.equal(sw.unitGst, 94.5)
  assert.equal(sw.globxUnit, 619.5)
  assert.equal(sw.globxTotal, 1239)

  assert.equal(l1Calculations.grandBaseCost, 11000)
  assert.equal(l1Calculations.grandSellingExclGst, 12050)
  assert.equal(l1Calculations.grandGlobxTotal, 14219)
})

test('computeL1PricingSummary applies 0% margin cleanly and deducts buyback from final total', () => {
  const { l1Calculations } = computeL1PricingSummary({
    marginPct: 2.45,
    quotes: [
      {
        id: 1,
        distName: 'L1 Dist',
        items: [{ desc: 'Item A', qty: 2, basicPrice: 1000, marginPct: 0 }],
      },
    ],
    buyback: { enabled: true, items: [{ id: 'b1', product: 'Old PC', qty: 1, unitPrice: 360 }] },
  })
  const row = l1Calculations.items[0]
  assert.equal(row.itemMargin, 0)
  assert.equal(row.unitPriceExclGst, 1000)
  assert.equal(row.totalSellingExclGst, 2000)
  assert.equal(row.unitGst, 180)
  assert.equal(row.globxUnit, 1180)
  assert.equal(row.globxTotal, 2360)
  assert.equal(l1Calculations.grandTotalBeforeBuyback, 2360)
  assert.equal(l1Calculations.buybackValue, 360)
  assert.equal(l1Calculations.grandGlobxTotal, 2000)
})

test('fmtPricingMoney formats with 2 decimals, Indian grouping, and leading minus sign', () => {
  assert.equal(fmtPricingMoney(0), '₹0.00')
  assert.equal(fmtPricingMoney(40000), '₹40,000.00')
  assert.equal(fmtPricingMoney(123456.5), '₹1,23,456.50')
  assert.equal(fmtPricingMoney(-1250), '-₹1,250.00')
  assert.equal(fmtPricingMoney(-8893.5), '-₹8,893.50')
  assert.equal(fmtPricingMoney(null), '—')
})

test('getCommercialSummaryMetrics computes exact W/O GST cards for 1-item and multi-item L1 quotes', () => {
  // Single-item check
  const single = computeL1PricingSummary({
    marginPct: 8,
    quotes: [{ id: 1, distName: 'TDM', items: [{ desc: 'Laptop', qty: 12, basicPrice: 40000 }] }],
    buyback: { enabled: false, items: [] },
  })
  const m1 = getCommercialSummaryMetrics(single.l1Calculations)
  assert.equal(m1.unitPurchasePriceExclGst, 40000)
  assert.equal(m1.totalPurchasePriceExclGst, 480000)
  assert.equal(m1.globxUnitPriceExclGst, 43200)
  assert.equal(m1.globxTotalPriceExclGst, 518400)
  assert.equal(m1.netProfitLoss, 38400)

  // Multi-item check matching 2-row tender (ms 365 + adobe firefly @ 2.45%)
  const multi = computeL1PricingSummary({
    marginPct: 2.45,
    quotes: [
      {
        id: 2,
        distName: 'redton',
        items: [
          { desc: 'ms 365', qty: 11, basicPrice: 21000 },
          { desc: 'adobe firefly', qty: 11, basicPrice: 12000 },
        ],
      },
    ],
    buyback: { enabled: false, items: [] },
  })
  const m2 = getCommercialSummaryMetrics(multi.l1Calculations)
  assert.equal(m2.unitPurchasePriceExclGst, 33000)
  assert.equal(m2.totalPurchasePriceExclGst, 363000)
  assert.equal(m2.globxUnitPriceExclGst, 33808.5)
  assert.equal(m2.globxTotalPriceExclGst, 371893.5)
  assert.equal(m2.netProfitLoss, 8893.5)
  assert.equal(fmtPricingMoney(m2.unitPurchasePriceExclGst), '₹33,000.00')
  assert.equal(fmtPricingMoney(m2.totalPurchasePriceExclGst), '₹3,63,000.00')
  assert.equal(fmtPricingMoney(m2.globxUnitPriceExclGst), '₹33,808.50')
  assert.equal(fmtPricingMoney(m2.globxTotalPriceExclGst), '₹3,71,893.50')
  assert.equal(fmtPricingMoney(m2.netProfitLoss), '₹8,893.50')
})
