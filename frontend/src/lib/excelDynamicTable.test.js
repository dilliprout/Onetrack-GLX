import test from 'node:test'
import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import {
  parseExcelWorkbookToDynamicModel,
  recalculateSheetFormulas,
  formatDynamicCellValue,
  evaluateExcelFormula,
} from './excelDynamicTable.js'

async function buildOcacServerAmcWorkbookBuffer() {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Sheet1')

  ws.mergeCells('B1:I1')
  ws.getCell('B1').value = 'Price Bid Format - OCAC-NEGP-INFRA-0010-2024-26071'
  ws.getCell('B1').font = { bold: true, size: 16 }
  ws.getCell('B1').alignment = { horizontal: 'center', vertical: 'middle' }

  ws.mergeCells('B2:C2')
  ws.getCell('B2').value = 'Name of the Bidder'
  ws.getCell('B2').font = { bold: true, size: 16 }

  ws.mergeCells('D2:I2')
  ws.getCell('D2').value = 'GL TECH SOLUTIONS PRIVATE. LIMITED.'
  ws.getCell('D2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } }

  const headers1 = [
    'Sl.No.',
    'Item',
    'Serial No',
    'Bill of Quantity [A]',
    'Unit Price (INR) [B]',
    'GST Rate [C]',
    'Total Unit Cost\n [D = B+(Bx(C/100))]',
    'TOTAL COST [A x D]\n{ First Year Cost}',
  ]
  headers1.forEach((h, idx) => {
    const cell = ws.getRow(3).getCell(idx + 2)
    cell.value = h
    cell.font = { bold: true, size: 12 }
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
  })

  for (let i = 0; i < 12; i += 1) {
    const r = 4 + i
    ws.getCell(`B${r}`).value = i + 1
    ws.getCell(`C${r}`).value = 'SERVER'
    ws.getCell(`D${r}`).value = `SER-${i + 1}`
    ws.getCell(`E${r}`).value = 1
    ws.getCell(`E${r}`).numFmt = '0'
    ws.getCell(`F${r}`).value = 369000
    ws.getCell(`F${r}`).numFmt = '0.00'
    ws.getCell(`F${r}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } }
    ws.getCell(`G${r}`).value = 18
    ws.getCell(`G${r}`).numFmt = '0.00'
    ws.getCell(`G${r}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } }
    ws.getCell(`H${r}`).value = { formula: `F${r}+(F${r}*(G${r}/100))`, result: 435420 }
    ws.getCell(`H${r}`).numFmt = '0.00'
    ws.getCell(`I${r}`).value = { formula: `E${r}*H${r}`, result: 435420 }
    ws.getCell(`I${r}`).numFmt = '0.00'
  }

  ws.mergeCells('B16:H16')
  ws.getCell('B16').value = 'TOTAL AMOUNT (WITH GST) {First Year}'
  ws.getCell('B16').font = { bold: true, size: 14 }
  ws.getCell('I16').value = { formula: 'SUM(I4:I15)', result: 5225040 }
  ws.getCell('I16').numFmt = '0.00'

  // Row 17 intentionally empty divider row
  headers1.forEach((h, idx) => {
    const label = idx === 7 ? 'TOTAL COST [A x D]\n{Second Year Cost}' : h
    const cell = ws.getRow(18).getCell(idx + 2)
    cell.value = label
    cell.font = { bold: true, size: 12 }
  })

  for (let i = 0; i < 12; i += 1) {
    const r = 19 + i
    ws.getCell(`B${r}`).value = i + 1
    ws.getCell(`C${r}`).value = 'SERVER'
    ws.getCell(`D${r}`).value = `SER-${i + 1}`
    ws.getCell(`E${r}`).value = 1
    ws.getCell(`E${r}`).numFmt = '0'
    ws.getCell(`F${r}`).value = 369000
    ws.getCell(`F${r}`).numFmt = '0.00'
    ws.getCell(`F${r}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } }
    ws.getCell(`G${r}`).value = 18
    ws.getCell(`G${r}`).numFmt = '0.00'
    ws.getCell(`G${r}`).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } }
    ws.getCell(`H${r}`).value = { formula: `F${r}+(F${r}*(G${r}/100))`, result: 435420 }
    ws.getCell(`H${r}`).numFmt = '0.00'
    ws.getCell(`I${r}`).value = { formula: `E${r}*H${r}`, result: 435420 }
    ws.getCell(`I${r}`).numFmt = '0.00'
  }

  ws.mergeCells('B31:H31')
  ws.getCell('B31').value = 'TOTAL AMOUNT (WITH GST) {Second Year}'
  ws.getCell('I31').value = { formula: 'SUM(I19:I30)', result: 5225040 }
  ws.getCell('I31').numFmt = '0.00'

  // Row 32 intentionally empty
  ws.mergeCells('B33:H33')
  ws.getCell('B33').value = 'GRAND TOTAL (WITH GST)'
  ws.getCell('I33').value = { formula: 'I16+I31', result: 10450080 }
  ws.getCell('I33').numFmt = '0.00'

  ws.mergeCells('B34:C34')
  ws.getCell('B34').value = 'IN WORDS'
  ws.mergeCells('D34:I34')
  ws.getCell('D34').value = 'One Crore Four Lakhs Fifty Thousand Eighty Only'
  ws.getCell('D34').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } }

  return wb.xlsx.writeBuffer()
}

function findCell(sheet, address) {
  for (const row of sheet.rows) {
    for (const cell of row.cells) {
      if (cell.address === address) return cell
    }
  }
  return null
}

test('parseExcelWorkbookToDynamicModel preserves exact OCAC layout, merges, highlights, and formulas', async () => {
  const buffer = await buildOcacServerAmcWorkbookBuffer()
  const model = await parseExcelWorkbookToDynamicModel(buffer, 'xlsx', 'PriceBidFormatServersAMC.xlsx')

  assert.equal(model.sheets.length, 1)
  const sheet = model.sheets[0]

  // Empty column A is trimmed so grid starts cleanly at Column B .. I
  assert.deepEqual(sheet.colHeaders, ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'])
  assert.equal(sheet.rows.length, 34)
  assert.equal(sheet.rows[16].isEmpty, true) // Row 17 divider
  assert.equal(sheet.rows[31].isEmpty, true) // Row 32 divider

  // Verify merges
  assert.equal(findCell(sheet, 'B1').colSpan, 8)
  assert.equal(findCell(sheet, 'B2').colSpan, 2)
  assert.equal(findCell(sheet, 'D2').colSpan, 6)
  assert.equal(findCell(sheet, 'B16').colSpan, 7)
  assert.equal(findCell(sheet, 'B33').colSpan, 7)
  assert.equal(findCell(sheet, 'D34').colSpan, 6)
  assert.equal(findCell(sheet, 'C1'), null) // Slave cells omitted from HTML render

  // Yellow highlights preserved
  assert.equal(findCell(sheet, 'D2').style.bgColor, '#FFFF00')
  assert.equal(findCell(sheet, 'F4').style.bgColor, '#FFFF00')
  assert.equal(findCell(sheet, 'G4').style.bgColor, '#FFFF00')
  assert.equal(findCell(sheet, 'D34').style.bgColor, '#FFFF00')

  // Exact formula evaluation and .00 decimal formatting
  assert.equal(formatDynamicCellValue(findCell(sheet, 'H4').value, findCell(sheet, 'H4').numFmt), '435420.00')
  assert.equal(formatDynamicCellValue(findCell(sheet, 'I16').value, findCell(sheet, 'I16').numFmt), '5225040.00')
  assert.equal(formatDynamicCellValue(findCell(sheet, 'I31').value, findCell(sheet, 'I31').numFmt), '5225040.00')
  assert.equal(formatDynamicCellValue(findCell(sheet, 'I33').value, findCell(sheet, 'I33').numFmt), '10450080.00')

  // Live edit recalculation: change F4 from 369000 -> 400000 (+31000 * 1.18 = +36580)
  const mutated = {
    ...sheet,
    rows: sheet.rows.map((r) => ({
      ...r,
      cells: r.cells.map((c) => (c.address === 'F4' ? { ...c, value: 400000 } : c)),
    })),
  }
  const recalculated = recalculateSheetFormulas(mutated)
  assert.equal(findCell(recalculated, 'H4').value, 472000)
  assert.equal(findCell(recalculated, 'I4').value, 472000)
  assert.equal(findCell(recalculated, 'I16').value, 5261620)
  assert.equal(findCell(recalculated, 'I33').value, 10486660)
})

test('evaluateExcelFormula handles arithmetic, ROUND, AVERAGE, MIN, MAX, and COUNT safely', () => {
  const vars = { A1: 100, A2: 200, A3: 300, B1: 18 }
  const lookup = (addr) => vars[addr] ?? 0
  assert.equal(evaluateExcelFormula('SUM(A1:A3)', lookup), 600)
  assert.equal(evaluateExcelFormula('AVERAGE(A1:A3)', lookup), 200)
  assert.equal(evaluateExcelFormula('MIN(A1:A3)', lookup), 100)
  assert.equal(evaluateExcelFormula('MAX(A1:A3)', lookup), 300)
  assert.equal(evaluateExcelFormula('COUNT(A1:A3)', lookup), 3)
  assert.equal(evaluateExcelFormula('ROUND(A1*(1+B1/100), 2)', lookup), 118)
})

test('parseExcelWorkbookToDynamicModel converts CSV into single dynamic sheet', async () => {
  const csv = 'Item,Qty,Unit Price\nServer AMC,2,5000\nFirewall,1,12000\n'
  const model = await parseExcelWorkbookToDynamicModel(csv, 'csv', 'custom-boq.csv')
  assert.equal(model.sheets.length, 1)
  assert.equal(model.sheets[0].rows.length, 3)
  assert.equal(model.sheets[0].rows[0].cells[0].value, 'Item')
  assert.equal(model.sheets[0].rows[1].cells[2].value, 5000)
})
