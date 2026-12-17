import ExcelJS from 'exceljs'
import { parseCsvRows } from './pricingDocs.js'

/** Convert a 1-based Excel column index (1 -> A, 2 -> B, 27 -> AA) to letters. */
export function colIndexToLetter(col) {
  let n = Number(col)
  let s = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    s = String.fromCharCode(65 + rem) + s
    n = Math.floor((n - 1) / 26)
  }
  return s || 'A'
}

/** Convert Excel column letters (A -> 1, B -> 2, AA -> 27) to a 1-based index. */
export function colLetterToIndex(letters) {
  let n = 0
  const upper = String(letters || '').toUpperCase()
  for (let i = 0; i < upper.length; i += 1) {
    n = n * 26 + (upper.charCodeAt(i) - 64)
  }
  return n
}

/** Parse a cell coordinate like "$F$4" or "H16" into { col, row, address }. */
export function parseCellRef(ref) {
  const m = /^\$?([A-Z]{1,3})\$?(\d+)$/i.exec(String(ref || '').trim())
  if (!m) return null
  const colLetter = m[1].toUpperCase()
  const row = Number(m[2])
  return {
    col: colLetterToIndex(colLetter),
    row,
    address: `${colLetter}${row}`,
  }
}

/** Parse a range string like "B16:H16" or single ref "B16". */
export function parseRangeRef(rangeStr) {
  const parts = String(rangeStr || '').split(':')
  const start = parseCellRef(parts[0])
  if (!start) return null
  const end = parts[1] ? parseCellRef(parts[1]) : start
  if (!end) return null
  return {
    startRow: Math.min(start.row, end.row),
    endRow: Math.max(start.row, end.row),
    startCol: Math.min(start.col, end.col),
    endCol: Math.max(start.col, end.col),
  }
}

function normalizeFillColor(fill) {
  if (!fill || fill.type === 'none') return null
  const fg = fill.fgColor
  if (!fg || !fg.argb) return null
  const hex = String(fg.argb).toUpperCase()
  const rgb = hex.length === 8 ? hex.slice(2) : hex.length === 6 ? hex : null
  if (!rgb || rgb === 'FFFFFF' || rgb === '000000') return null
  return `#${rgb}`
}

function extractPrimitiveCellValue(raw) {
  if (raw === null || raw === undefined) return ''
  if (raw instanceof Date) return raw.toISOString().slice(0, 10)
  if (typeof raw !== 'object') return raw
  if ('result' in raw) {
    const res = raw.result
    if (res && typeof res === 'object' && 'error' in res) return res.error || ''
    return res ?? ''
  }
  if (Array.isArray(raw.richText)) {
    return raw.richText.map((part) => part.text || '').join('')
  }
  if ('text' in raw) return raw.text || ''
  if ('error' in raw) return raw.error || ''
  return String(raw)
}

function toNumeric(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0
  if (typeof val === 'boolean') return val ? 1 : 0
  const s = String(val ?? '').trim().replace(/,/g, '')
  if (!s) return 0
  const n = Number(s)
  return Number.isFinite(n) ? n : 0
}

/**
 * Format a converted spreadsheet cell value using its Excel numFmt string
 * (preserving explicit `.00` decimal patterns such as `435420.00`).
 */
export function formatDynamicCellValue(value, numFmt) {
  if (value === null || value === undefined || value === '') return ''
  if (typeof value === 'string' && value.startsWith('#')) return value

  const fmt = String(numFmt || '').trim()
  const num = typeof value === 'number'
    ? value
    : (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value.trim()) : null)

  if (num === null || !Number.isFinite(num)) return String(value)

  // Preserve exact `.00` Excel format strings (e.g. `0.00`, `#,##0.00`).
  const decimalMatch = /\.([0#]+)/.exec(fmt)
  if (decimalMatch) {
    const decimals = Math.min(decimalMatch[1].length, 6)
    const rounded = Number(num.toFixed(decimals))
    if (fmt.includes(',')) {
      return rounded.toLocaleString('en-US', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })
    }
    return rounded.toFixed(decimals)
  }

  if (fmt === '0' || fmt === '#,##0') {
    const rounded = Math.round(num)
    return fmt.includes(',') ? rounded.toLocaleString('en-US') : String(rounded)
  }

  return String(num)
}

// ── Safe Recursive-Descent Excel Formula Evaluator (No eval / Function) ─────

function tokenizeFormula(expr) {
  const tokens = []
  let i = 0
  const src = String(expr || '').trim().replace(/^=/, '')
  while (i < src.length) {
    const ch = src[i]
    if (/\s/.test(ch)) {
      i += 1
      continue
    }
    if ('+-*/(),:'.includes(ch)) {
      tokens.push({ type: 'op', value: ch })
      i += 1
      continue
    }
    if (ch === '"') {
      let j = i + 1
      let str = ''
      while (j < src.length && src[j] !== '"') {
        str += src[j]
        j += 1
      }
      tokens.push({ type: 'string', value: str })
      i = j + 1
      continue
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(src[i + 1] || ''))) {
      let j = i
      while (j < src.length && /[\d.]/.test(src[j])) j += 1
      tokens.push({ type: 'number', value: Number(src.slice(i, j)) })
      i = j
      continue
    }
    // Single-quoted sheet prefix like 'Sheet 1'!A1
    if (ch === "'") {
      let j = i + 1
      while (j < src.length && src[j] !== "'") j += 1
      if (src[j + 1] === '!') {
        i = j + 2
        continue
      }
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i
      while (j < src.length && /[A-Za-z0-9_$]/.test(src[j])) j += 1
      const word = src.slice(i, j)
      if (src[j] === '!') {
        // Unquoted sheet prefix Sheet1!A1 -> ignore sheet prefix for local sheet
        i = j + 1
        continue
      }
      tokens.push({ type: 'ident', value: word })
      i = j
      continue
    }
    throw new Error(`Unsupported token in formula: ${ch}`)
  }
  return tokens
}

function collectRangeNumericValues(rangeStart, rangeEnd, getCellValue) {
  const a = parseCellRef(rangeStart)
  const b = parseCellRef(rangeEnd)
  if (!a || !b) return []
  const values = []
  const r1 = Math.min(a.row, b.row)
  const r2 = Math.max(a.row, b.row)
  const c1 = Math.min(a.col, b.col)
  const c2 = Math.max(a.col, b.col)
  for (let r = r1; r <= r2; r += 1) {
    for (let c = c1; c <= c2; c += 1) {
      const addr = `${colIndexToLetter(c)}${r}`
      const raw = getCellValue(addr)
      if (raw !== '' && raw !== null && raw !== undefined) {
        const n = typeof raw === 'number' ? raw : Number(String(raw).replace(/,/g, '').trim())
        if (Number.isFinite(n)) values.push(n)
      }
    }
  }
  return values
}

/**
 * Safely evaluate an Excel formula string against a `getCellValue(address)` callback.
 * Supports `+`, `-`, `*`, `/`, parentheses, cell refs (`$F$4`), and `SUM/AVERAGE/MIN/MAX/COUNT/ROUND`.
 */
export function evaluateExcelFormula(formula, getCellValue) {
  const tokens = tokenizeFormula(formula)
  let pos = 0

  const peek = () => tokens[pos]
  const consume = () => tokens[pos++]

  function parseExpression() {
    let left = parseTerm()
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value
      const right = parseTerm()
      left = op === '+' ? toNumeric(left) + toNumeric(right) : toNumeric(left) - toNumeric(right)
    }
    return left
  }

  function parseTerm() {
    let left = parseFactor()
    while (peek()?.type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value
      const right = parseFactor()
      if (op === '*') {
        left = toNumeric(left) * toNumeric(right)
      } else {
        const denom = toNumeric(right)
        if (denom === 0) throw new Error('#DIV/0!')
        left = toNumeric(left) / denom
      }
    }
    return left
  }

  function parseFunctionArgs() {
    const args = []
    if (peek()?.type === 'op' && peek().value === ')') {
      consume()
      return args
    }
    while (pos < tokens.length) {
      // Handle A1:B5 range arguments directly
      if (
        tokens[pos]?.type === 'ident' &&
        tokens[pos + 1]?.type === 'op' &&
        tokens[pos + 1].value === ':' &&
        tokens[pos + 2]?.type === 'ident'
      ) {
        const startRef = consume().value
        consume() // ':'
        const endRef = consume().value
        args.push({ isRange: true, values: collectRangeNumericValues(startRef, endRef, getCellValue) })
      } else {
        args.push({ isRange: false, value: parseExpression() })
      }
      if (peek()?.type === 'op' && peek().value === ',') {
        consume()
      } else {
        break
      }
    }
    if (peek()?.type === 'op' && peek().value === ')') consume()
    return args
  }

  function flattenNumericArgs(args) {
    const nums = []
    for (const arg of args) {
      if (arg.isRange) {
        nums.push(...arg.values)
      } else {
        nums.push(toNumeric(arg.value))
      }
    }
    return nums
  }

  function parseFactor() {
    const tok = peek()
    if (!tok) return 0
    if (tok.type === 'op' && tok.value === '+') {
      consume()
      return toNumeric(parseFactor())
    }
    if (tok.type === 'op' && tok.value === '-') {
      consume()
      return -toNumeric(parseFactor())
    }
    if (tok.type === 'op' && tok.value === '(') {
      consume()
      const val = parseExpression()
      if (peek()?.type === 'op' && peek().value === ')') consume()
      return val
    }
    if (tok.type === 'number' || tok.type === 'string') {
      consume()
      return tok.value
    }
    if (tok.type === 'ident') {
      const name = consume().value
      if (peek()?.type === 'op' && peek().value === '(') {
        consume()
        const args = parseFunctionArgs()
        const fn = name.toUpperCase()
        const nums = flattenNumericArgs(args)
        if (fn === 'SUM') return nums.reduce((s, n) => s + n, 0)
        if (fn === 'AVERAGE' || fn === 'AVG') return nums.length ? nums.reduce((s, n) => s + n, 0) / nums.length : 0
        if (fn === 'MIN') return nums.length ? Math.min(...nums) : 0
        if (fn === 'MAX') return nums.length ? Math.max(...nums) : 0
        if (fn === 'COUNT') return nums.length
        if (fn === 'ROUND') {
          const val = nums[0] ?? 0
          const digits = nums[1] ?? 0
          const factor = 10 ** digits
          return Math.round(val * factor) / factor
        }
        throw new Error(`#NAME? (${fn})`)
      }
      const ref = parseCellRef(name)
      if (ref) return getCellValue(ref.address)
    }
    throw new Error('#VALUE!')
  }

  const out = parseExpression()
  return typeof out === 'number' ? Number(out.toFixed(6)) : out
}

/**
 * Recompute all formula cells in a converted sheet model in dependency order.
 * Returns a fresh sheet object with updated cell values.
 */
export function recalculateSheetFormulas(sheet) {
  if (!sheet || !Array.isArray(sheet.rows)) return sheet

  const cellValueMap = new Map()
  for (const row of sheet.rows) {
    for (const cell of row.cells) {
      cellValueMap.set(cell.address, cell.value)
    }
  }

  // Topological convergence passes (handles multi-level summaries like H4 -> I4 -> I16 -> I33)
  const MAX_PASSES = 10
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    let changed = false
    for (const row of sheet.rows) {
      for (const cell of row.cells) {
        if (!cell.formula) continue
        let nextVal
        try {
          nextVal = evaluateExcelFormula(cell.formula, (addr) => cellValueMap.get(addr) ?? 0)
        } catch (err) {
          nextVal = err.message.startsWith('#') ? err.message : '#ERR!'
        }
        if (cellValueMap.get(cell.address) !== nextVal) {
          cellValueMap.set(cell.address, nextVal)
          changed = true
        }
      }
    }
    if (!changed) break
  }

  return {
    ...sheet,
    rows: sheet.rows.map((row) => ({
      ...row,
      cells: row.cells.map((cell) =>
        cell.formula ? { ...cell, value: cellValueMap.get(cell.address) } : cell
      ),
    })),
  }
}

/**
 * Parse a single ExcelJS worksheet into a structured grid retaining merges,
 * empty separator rows, formulas, fills, alignments, bold weights, and number formats.
 */
function parseWorksheetToSheetModel(ws) {
  const mergeList = Array.isArray(ws.model?.merges) ? ws.model.merges : []
  const masterMerges = new Map() // "r,c" -> { colSpan, rowSpan }
  const coveredCells = new Set() // "r,c" for covered slave cells

  let minCol = Infinity
  let maxCol = 0
  let maxRow = ws.rowCount || 0

  for (const rangeStr of mergeList) {
    const bounds = parseRangeRef(rangeStr)
    if (!bounds) continue
    minCol = Math.min(minCol, bounds.startCol)
    maxCol = Math.max(maxCol, bounds.endCol)
    maxRow = Math.max(maxRow, bounds.endRow)
    masterMerges.set(`${bounds.startRow},${bounds.startCol}`, {
      colSpan: bounds.endCol - bounds.startCol + 1,
      rowSpan: bounds.endRow - bounds.startRow + 1,
    })
    for (let r = bounds.startRow; r <= bounds.endRow; r += 1) {
      for (let c = bounds.startCol; c <= bounds.endCol; c += 1) {
        if (r !== bounds.startRow || c !== bounds.startCol) {
          coveredCells.add(`${r},${c}`)
        }
      }
    }
  }

  // Find actual used column/row bounds (so empty leading column A in templates isn't rendered as noise)
  for (let r = 1; r <= maxRow; r += 1) {
    const row = ws.getRow(r)
    const rowColCount = Math.max(row.cellCount || 0, ws.columnCount || 0)
    for (let c = 1; c <= rowColCount; c += 1) {
      const cell = row.getCell(c)
      const val = extractPrimitiveCellValue(cell.value)
      const hasFormula = Boolean(cell.formula)
      if (val !== '' || hasFormula) {
        minCol = Math.min(minCol, c)
        maxCol = Math.max(maxCol, c)
      }
    }
  }

  if (!Number.isFinite(minCol) || maxCol < minCol || maxRow === 0) {
    return {
      name: ws.name || 'Sheet1',
      minCol: 1,
      maxCol: 1,
      colHeaders: ['A'],
      colWidths: [14],
      rows: [],
    }
  }

  const colHeaders = []
  const colWidths = []
  for (let c = minCol; c <= maxCol; c += 1) {
    colHeaders.push(colIndexToLetter(c))
    const colObj = ws.getColumn(c)
    colWidths.push(colObj?.width ? Math.round(colObj.width) : null)
  }

  const rows = []
  for (let r = 1; r <= maxRow; r += 1) {
    const row = ws.getRow(r)
    const cells = []
    let hasContent = false

    for (let c = minCol; c <= maxCol; c += 1) {
      const key = `${r},${c}`
      if (coveredCells.has(key)) continue

      const cell = row.getCell(c)
      const span = masterMerges.get(key) || { colSpan: 1, rowSpan: 1 }
      const rawVal = extractPrimitiveCellValue(cell.value)
      const formula = cell.formula ? String(cell.formula).trim() : null
      const bgColor = normalizeFillColor(cell.fill)
      if (rawVal !== '' || formula || bgColor || span.colSpan > 1 || span.rowSpan > 1) {
        hasContent = true
      }

      cells.push({
        address: `${colIndexToLetter(c)}${r}`,
        row: r,
        col: c,
        value: rawVal,
        formula,
        numFmt: cell.numFmt ? String(cell.numFmt) : null,
        colSpan: span.colSpan,
        rowSpan: span.rowSpan,
        style: {
          bold: Boolean(cell.font?.bold),
          size: cell.font?.size || null,
          align: cell.alignment?.horizontal || null,
          bgColor,
        },
      })
    }

    rows.push({
      rowNumber: r,
      isEmpty: !hasContent,
      cells,
    })
  }

  // Trim trailing completely empty rows if any exist
  while (rows.length > 0 && rows[rows.length - 1].isEmpty) {
    rows.pop()
  }

  return recalculateSheetFormulas({
    name: ws.name || 'Sheet1',
    minCol,
    maxCol,
    colHeaders,
    colWidths,
    rows,
  })
}

function parseCsvTextToSheetModel(csvText, filename) {
  const parsed = parseCsvRows(csvText, 1000)
  const maxCol = parsed.reduce((m, row) => Math.max(m, row.length), 0) || 1
  const colHeaders = Array.from({ length: maxCol }, (_, i) => colIndexToLetter(i + 1))

  const rows = parsed.map((line, rIdx) => {
    const r = rIdx + 1
    let hasContent = false
    const cells = colHeaders.map((_, cIdx) => {
      const c = cIdx + 1
      const raw = line[cIdx] ?? ''
      if (raw !== '') hasContent = true
      const numeric = /^-?\d+(?:\.\d+)?$/.test(String(raw).trim()) ? Number(raw) : raw
      return {
        address: `${colIndexToLetter(c)}${r}`,
        row: r,
        col: c,
        value: numeric,
        formula: null,
        numFmt: null,
        colSpan: 1,
        rowSpan: 1,
        style: {
          bold: r === 1,
          size: null,
          align: typeof numeric === 'number' ? 'right' : null,
          bgColor: null,
        },
      }
    })
    return { rowNumber: r, isEmpty: !hasContent, cells }
  })

  return {
    name: filename ? filename.replace(/\.csv$/i, '') : 'CSV Sheet',
    minCol: 1,
    maxCol,
    colHeaders,
    colWidths: colHeaders.map(() => null),
    rows,
  }
}

/**
 * Convert an uploaded Excel (`.xlsx`) ArrayBuffer or `.csv` string into our
 * persisted dynamic table model (retaining exact layout, merges, highlights, and formulas).
 */
export async function parseExcelWorkbookToDynamicModel(input, kind = 'xlsx', filename = 'Sheet.xlsx') {
  let sheets = []
  if (kind === 'csv') {
    const text = typeof input === 'string' ? input : new TextDecoder('utf-8').decode(input)
    sheets = [parseCsvTextToSheetModel(text, filename)]
  } else {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(input)
    sheets = (wb.worksheets || []).map((ws) => parseWorksheetToSheetModel(ws))
  }

  return {
    version: 1,
    filename,
    kind,
    convertedAt: new Date().toISOString(),
    activeSheetIndex: 0,
    sheets,
  }
}
