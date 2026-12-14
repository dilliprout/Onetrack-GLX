// Validation and preview helpers for optional Stage 4 custom pricing documents.

export const ACCEPTED_PRICING_DOCS = '.pdf,.xlsx,.xls,.csv,.docx,.txt,.png,.jpg,.jpeg,.webp'
export const MAX_PRICING_DOC_BYTES = 25 * 1024 * 1024

const PRICING_DOC_EXT_RE = /\.(pdf|xlsx|xls|csv|docx|txt|png|jpg|jpeg|webp)$/i

export function checkPricingDoc(file) {
  if (!file) return 'Choose a file to upload'
  if (!PRICING_DOC_EXT_RE.test(file.name || '')) {
    return 'Unsupported file format — allowed: PDF, XLSX, XLS, CSV, DOCX, PNG, JPG, WEBP or TXT'
  }
  if (file.size === 0) return 'The selected file is empty'
  if (file.size > MAX_PRICING_DOC_BYTES) return 'The file exceeds the 25 MB limit'
  return ''
}

export function pricingDocKind(docOrName) {
  const name = typeof docOrName === 'string'
    ? docOrName
    : (docOrName?.originalName || docOrName?.original_name || docOrName?.filename || '')
  const m = PRICING_DOC_EXT_RE.exec(name)
  if (!m) return 'other'
  const ext = m[1].toLowerCase()
  if (['png', 'jpg', 'jpeg', 'webp'].includes(ext)) return 'image'
  return ext
}

// Parses CSV text cleanly, respecting quoted fields and escaped quotes ("").
export function parseCsvRows(text) {
  const rows = []
  let row = []
  let cell = ''
  let inQuotes = false
  const s = String(text ?? '').replace(/^\uFEFF/, '')

  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i]
    if (inQuotes) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"'
        i += 1
      } else if (ch === '"') {
        inQuotes = false
      } else {
        cell += ch
      }
      continue
    }
    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\r') {
      if (s[i + 1] === '\n') i += 1
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (ch === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}
