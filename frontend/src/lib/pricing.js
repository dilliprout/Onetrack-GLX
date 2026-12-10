import { buybackLines, buybackTotal, buybackSummary } from './buyback.js'

// Exact 10-column pricing table specification for Stage 4 (Pricing Request)
// and its approval/reminder email HTML, matching the requested layout:
// S.No. | Description | Qty | Purchase Price Basic | Margin % |
// Globx Unit Price Excl GST | GLOBX Total Price | GST on Globx Unit Price |
// GLOBX Unit Price with GST | GLOBX Total Price with GST
export const PRICING_TABLE_COLUMNS = [
  { key: 'sNo', label: 'S.No.', align: 'center', tone: 'neutral' },
  { key: 'desc', label: 'Description', align: 'left', tone: 'neutral' },
  { key: 'qty', label: 'Qty', align: 'center', tone: 'neutral' },
  { key: 'basicPrice', label: 'Purchase Price Basic', align: 'right', tone: 'neutral' },
  { key: 'itemMargin', label: 'Margin %', align: 'center', tone: 'neutral' },
  { key: 'unitPriceExclGst', label: 'Globx Unit Price Excl GST', align: 'right', tone: 'blue' },
  { key: 'totalSellingExclGst', label: 'GLOBX Total Price', align: 'right', tone: 'blue' },
  { key: 'unitGst', label: 'GST on Globx Unit Price', align: 'right', tone: 'neutral' },
  { key: 'globxUnit', label: 'GLOBX Unit Price with GST', align: 'right', tone: 'peach', bold: true },
  { key: 'globxTotal', label: 'GLOBX Total Price with GST', align: 'right', tone: 'peach', bold: true },
]

// Consistent 2-decimal currency formatting (with leading minus sign on losses)
// so pricing table columns and summary cards always display `.00` decimals.
export function fmtPricingMoney(v) {
  if (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) return '—'
  const num = Number(v)
  const sign = num < 0 ? '-' : ''
  return `${sign}₹${Math.abs(num).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

// Shared L1-quote-plus-GST calculation, used by Stage 4 (Pricing Request),
// Stage 8 (Bid Submission fallback), and TenderPrintSheet.
// Sequence: Purchase Price Basic -> Margin % (applied to Basic) ->
// Globx Unit Price Excl GST -> GLOBX Total Price -> GST on Globx Unit Price ->
// GLOBX Unit Price with GST -> GLOBX Total Price with GST.
export function computeL1PricingSummary(pricingData, fallbackMarginPct = 2.45) {
  const marginPct = pricingData?.marginPct ?? fallbackMarginPct
  const allQuotes = pricingData?.quotes || []
  const l1Quote = allQuotes.length > 0 ? allQuotes.reduce((best, q) => {
    const qItems = Array.isArray(q?.items) ? q.items : []
    const bestItems = Array.isArray(best?.items) ? best.items : []
    const tot = qItems.reduce((s, i) => s + (Number(i?.basicPrice) || 0) * (Number(i?.qty) || 1), 0)
    const bTot = bestItems.reduce((s, i) => s + (Number(i?.basicPrice) || 0) * (Number(i?.qty) || 1), 0)
    return tot < bTot ? q : best
  }, allQuotes[0]) : null

  if (!l1Quote || !Array.isArray(l1Quote.items) || l1Quote.items.length === 0) {
    return { l1Quote, l1Calculations: null }
  }

  let grandBaseCost = 0
  let grandSellingExclGst = 0
  let grandGstAmount = 0
  let grandGlobxTotal = 0
  let grandTotalProfit = 0

  const items = l1Quote.items.map((it, idx) => {
    const qty = Number(it.qty) || 1
    const basicPrice = Number(it.basicPrice) || 0
    const itemMargin = it.marginPct != null && it.marginPct !== '' ? Number(it.marginPct) : marginPct
    const itemGstRate = it.gstPct != null && it.gstPct !== '' ? Number(it.gstPct) : 18

    const profitPerUnit = basicPrice * (itemMargin / 100)
    const unitPriceExclGst = basicPrice + profitPerUnit
    const unitGst = unitPriceExclGst * (itemGstRate / 100)
    const globxUnit = unitPriceExclGst + unitGst

    const totalBase = basicPrice * qty
    const totalSellingExclGst = unitPriceExclGst * qty
    const totalGst = unitGst * qty
    const globxTotal = globxUnit * qty
    const profitTotal = profitPerUnit * qty

    grandBaseCost += totalBase
    grandSellingExclGst += totalSellingExclGst
    grandGstAmount += totalGst
    grandGlobxTotal += globxTotal
    grandTotalProfit += profitTotal

    return {
      sNo: idx + 1, desc: it.desc, oem: it.oem || '', qty, basicPrice, itemMargin,
      profitPerUnit, unitPriceExclGst, itemGstRate, unitGst, globxUnit,
      totalBase, totalSellingExclGst, totalGst, globxTotal, profitTotal,
    }
  })

  const effectiveMarginPct = grandBaseCost > 0 ? (grandTotalProfit / grandBaseCost) * 100 : marginPct

  const bbLines = buybackLines(pricingData?.buyback)
  const buybackValue = buybackTotal(bbLines)

  return {
    l1Quote,
    l1Calculations: {
      items, grandBaseCost, grandSellingExclGst, grandGstAmount,
      grandTotalBeforeBuyback: grandGlobxTotal,
      buybackValue,
      buybackLines: bbLines,
      buybackItem: buybackSummary(bbLines),
      grandGlobxTotal: grandGlobxTotal - buybackValue,
      grandTotalProfit, effectiveMarginPct,
    },
  }
}

/**
 * Derive the 5 Stage 4 W/O GST summary card metrics from computed L1 pricing:
 * - Unit Purchase Price (W/O GST) = sum of Purchase Price Basic across items
 * - Total Purchase Price (W/O GST) = sum of (Purchase Price Basic * Qty)
 * - GLOBX Unit Price (W/O GST) = sum of Globx Unit Price Excl GST across items
 * - GLOBX Total Price (W/O GST) = GLOBX Total Price (excl. GST)
 * - Net Profit/Loss = grandTotalProfit (GLOBX Total Price - Total Purchase Price)
 */
export function getCommercialSummaryMetrics(l1Calculations) {
  if (!l1Calculations || !Array.isArray(l1Calculations.items)) {
    return {
      unitPurchasePriceExclGst: 0,
      totalPurchasePriceExclGst: 0,
      globxUnitPriceExclGst: 0,
      globxTotalPriceExclGst: 0,
      netProfitLoss: 0,
      effectiveMarginPct: 0,
    }
  }
  const unitPurchasePriceExclGst = l1Calculations.items.reduce(
    (sum, it) => sum + (Number(it.basicPrice) || 0),
    0,
  )
  const globxUnitPriceExclGst = l1Calculations.items.reduce(
    (sum, it) => sum + (Number(it.unitPriceExclGst) || 0),
    0,
  )
  return {
    unitPurchasePriceExclGst,
    totalPurchasePriceExclGst: Number(l1Calculations.grandBaseCost) || 0,
    globxUnitPriceExclGst,
    globxTotalPriceExclGst: Number(l1Calculations.grandSellingExclGst) || 0,
    netProfitLoss: Number(l1Calculations.grandTotalProfit) || 0,
    effectiveMarginPct: Number(l1Calculations.effectiveMarginPct) || 0,
  }
}
