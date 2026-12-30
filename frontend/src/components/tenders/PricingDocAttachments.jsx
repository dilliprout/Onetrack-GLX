import { useEffect, useRef, useState } from 'react'
import { ChevronUp, Download, ExternalLink, Eye, FileSpreadsheet, FileText, FileUp, Image as ImageIcon, Loader2, Paperclip, Table2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { fetchPricingDocBlob, uploadPricingDoc } from '../../services/bids'
import { ACCEPTED_PRICING_DOCS, checkPricingDoc, parseCsvRows, pricingDocKind } from '../../lib/pricingDocs'
import { parseExcelWorkbookToDynamicModel } from '../../lib/excelDynamicTable'
import { ConvertedExcelTable } from './ConvertedExcelTable'
import { formatBytes } from '../../lib/tenderDocs'

const fmtDocDate = (v) => (v ? new Date(v).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')

function docTypeIcon(doc) {
  const kind = pricingDocKind(doc)
  if (kind === 'xlsx' || kind === 'xls' || kind === 'csv') return FileSpreadsheet
  if (kind === 'image') return ImageIcon
  return FileText
}

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name || 'pricing-document'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function formatExcelCell(cell) {
  if (!cell) return ''
  const v = cell.value
  if (v == null) return ''
  if (typeof v === 'object') {
    if (v instanceof Date) return v.toLocaleDateString('en-IN')
    if ('result' in v && v.result != null) return String(v.result)
    if (Array.isArray(v.richText)) return v.richText.map((r) => r.text || '').join('')
    if ('text' in v && v.text != null) return String(v.text)
  }
  return cell.text || String(v)
}

// Optional upload dialog for bids whose pricing/BOQ format doesn't fit distributor columns.
export function PricingDocUploadDialog({ bidId, currentUser, onUploaded, onClose }) {
  const [file, setFile] = useState(null)
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const handleUpload = async () => {
    const fileErr = checkPricingDoc(file)
    if (fileErr) {
      setError(fileErr)
      return
    }
    setBusy(true)
    setError('')
    try {
      const res = await uploadPricingDoc(bidId, file)
      if (!res.ok || !res.data?.url) {
        setError(res.message || 'Upload failed')
        return
      }
      const docRecord = {
        id: res.data.filename,
        filename: res.data.filename,
        originalName: res.data.original_name || file.name,
        label: label.trim(),
        url: res.data.url,
        contentType: res.data.content_type || file.type || '',
        sizeBytes: res.data.size_bytes ?? file.size,
        uploadedAt: new Date().toISOString(),
        uploadedBy: currentUser?.full_name || currentUser?.username || 'User',
        uploadedById: currentUser?.id || '',
      }
      const result = await onUploaded(docRecord)
      toast.success(result?.pending ? 'Pricing document submitted for approval. It will appear after approval.' : 'Pricing document uploaded')
      onClose()
    } catch (err) {
      setError(err.message || 'Network error while uploading')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-sm font-bold">Upload Custom Pricing File (Optional)</DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Use this when a tender or vendor quote uses a custom format that does not fit the distributor pricing table. Uploaded files stay visible directly inside Stage 4.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="pricing-doc-label" className="text-xs font-medium">Document title / note (optional)</Label>
            <Input
              id="pricing-doc-label"
              value={label}
              onChange={(e) => setLabel(e.target.value.slice(0, 80))}
              placeholder="e.g. Custom BOQ Matrix / Distributor Commercial Sheet"
              className="h-9 text-xs"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Pricing file *</Label>
            <label className="relative flex h-10 cursor-pointer items-center gap-2 rounded-md border border-dashed border-input bg-background px-3 text-xs hover:border-violet-400 focus-within:ring-2 focus-within:ring-ring">
              <FileUp className="size-4 shrink-0 text-violet-600" aria-hidden />
              <span className="truncate" title={file?.name}>
                {file ? `${file.name} (${formatBytes(file.size)})` : 'Choose PDF, Excel (.xlsx/.xls/.csv), DOCX, Image or TXT'}
              </span>
              <input
                type="file"
                accept={ACCEPTED_PRICING_DOCS}
                aria-label="Custom pricing file"
                className="sr-only"
                onChange={(e) => {
                  const chosen = e.target.files?.[0]
                  e.target.value = ''
                  if (!chosen) return
                  const bad = checkPricingDoc(chosen)
                  if (bad) {
                    setError(bad)
                    toast.error(bad)
                  } else {
                    setFile(chosen)
                    setError('')
                  }
                }}
              />
            </label>
            <p className="text-[10px] text-muted-foreground">Accepted: PDF, XLSX, XLS, CSV, DOCX, PNG, JPG, WEBP, TXT (max 25 MB).</p>
          </div>
          {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
        </div>
        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClose} className="text-xs">Cancel</Button>
          <Button type="button" size="sm" disabled={busy || !file} onClick={handleUpload} className="gap-1.5 text-xs bg-violet-600 hover:bg-violet-700 text-white">
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <FileUp className="size-3.5" />} Upload File
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// In-app direct viewer for uploaded Stage 4 pricing files (PDF, Excel/CSV tables, Word, images, TXT).
export function PricingDocPreviewDialog({ bidId, doc, onClose, onDownload }) {
  const [view, setView] = useState({ status: 'loading' })
  const [activeSheetIdx, setActiveSheetIdx] = useState(0)
  const [rawBlob, setRawBlob] = useState(null)
  const docxHost = useRef(null)

  useEffect(() => {
    let cancelled = false
    let objectUrl = ''
    setActiveSheetIdx(0)
    ;(async () => {
      try {
        const blob = await fetchPricingDocBlob(bidId, doc.url)
        if (cancelled) return
        setRawBlob(blob)
        const kind = pricingDocKind(doc)

        if (kind === 'pdf') {
          objectUrl = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
          setView({ status: 'pdf', url: objectUrl })
        } else if (kind === 'image') {
          objectUrl = URL.createObjectURL(blob)
          setView({ status: 'image', url: objectUrl })
        } else if (kind === 'txt') {
          setView({ status: 'txt', text: await blob.text() })
        } else if (kind === 'csv') {
          const rows = parseCsvRows(await blob.text())
          setView({ status: 'sheets', sheets: [{ name: doc.originalName || 'CSV', rows }] })
        } else if (kind === 'xlsx') {
          const ExcelJS = (await import('exceljs')).default
          const wb = new ExcelJS.Workbook()
          await wb.xlsx.load(await blob.arrayBuffer())
          if (cancelled) return
          const sheets = wb.worksheets.map((ws) => {
            const rows = []
            ws.eachRow({ includeEmpty: false }, (row) => {
              const vals = []
              for (let c = 1; c <= row.cellCount; c += 1) {
                vals.push(formatExcelCell(row.getCell(c)))
              }
              rows.push(vals)
            })
            return { name: ws.name, rows }
          })
          setView({ status: 'sheets', sheets })
        } else if (kind === 'docx') {
          setView({ status: 'docx', blob })
        } else {
          setView({ status: 'unsupported', message: 'In-browser preview is not available for this legacy format. Use Download below to open it.' })
        }
      } catch (err) {
        if (!cancelled) setView({ status: 'error', message: err.message || 'Could not load pricing file' })
      }
    })()
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [bidId, doc])

  useEffect(() => {
    if (view.status !== 'docx') return undefined
    let cancelled = false
    ;(async () => {
      try {
        const { renderAsync } = await import('docx-preview')
        if (cancelled || !docxHost.current) return
        docxHost.current.innerHTML = ''
        await renderAsync(view.blob, docxHost.current, undefined, { inWrapper: true, ignoreWidth: false, breakPages: true })
      } catch {
        if (!cancelled) setView({ status: 'error', message: 'This Word file could not be rendered inline. Click Download instead.' })
      }
    })()
    return () => { cancelled = true }
  }, [view])

  const currentSheet = view.status === 'sheets' ? (view.sheets[activeSheetIdx] || view.sheets[0]) : null

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-5xl w-[95vw] h-[88vh] flex flex-col gap-3">
        <DialogHeader className="shrink-0">
          <DialogTitle className="text-sm font-bold truncate pr-8">
            {doc.label || doc.originalName}{' '}
            {doc.label && <span className="font-normal text-muted-foreground">· {doc.originalName}</span>}
          </DialogTitle>
          <DialogDescription className="text-[11px] text-muted-foreground">
            {formatBytes(doc.sizeBytes || 0)}
            {doc.uploadedBy ? ` · Uploaded by ${doc.uploadedBy}` : ''}
            {doc.uploadedAt ? ` · ${fmtDocDate(doc.uploadedAt)}` : ''}
          </DialogDescription>
        </DialogHeader>

        {view.status === 'sheets' && view.sheets.length > 1 && (
          <div className="flex gap-1.5 flex-wrap shrink-0">
            {view.sheets.map((s, idx) => (
              <Button
                key={s.name + idx}
                type="button"
                size="sm"
                variant={idx === activeSheetIdx ? 'default' : 'outline'}
                onClick={() => setActiveSheetIdx(idx)}
                className="h-7 text-xs"
              >
                {s.name}
              </Button>
            ))}
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-auto rounded-md border border-border bg-muted/20">
          {view.status === 'loading' && (
            <div className="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading pricing document…
            </div>
          )}
          {view.status === 'pdf' && <iframe title={doc.originalName} src={view.url} className="h-full w-full border-0 bg-white" />}
          {view.status === 'image' && (
            <div className="flex h-full items-center justify-center p-4">
              <img src={view.url} alt={doc.originalName} className="max-h-full max-w-full object-contain rounded shadow-sm" />
            </div>
          )}
          {view.status === 'txt' && <pre className="whitespace-pre-wrap break-words p-4 text-xs leading-relaxed font-mono">{view.text}</pre>}
          {view.status === 'docx' && <div ref={docxHost} className="docx-host p-2" />}
          {view.status === 'sheets' && currentSheet && (
            currentSheet.rows.length === 0 ? (
              <p className="p-6 text-center text-xs text-muted-foreground">This sheet has no non-empty rows.</p>
            ) : (
              <table className="w-full text-xs border-collapse bg-card">
                <tbody>
                  {currentSheet.rows.map((row, ri) => (
                    <tr key={ri} className={ri === 0 ? 'bg-muted/60 font-semibold sticky top-0' : 'hover:bg-muted/30'}>
                      <td className="border border-border px-2 py-1.5 text-center text-[10px] text-muted-foreground font-mono w-10 select-none bg-muted/30">
                        {ri + 1}
                      </td>
                      {row.map((val, ci) => (
                        <td key={ci} className="border border-border px-2.5 py-1.5 whitespace-pre-wrap break-words max-w-[320px]">
                          {val}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          )}
          {(view.status === 'error' || view.status === 'unsupported') && (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
              <p role="alert" className="text-xs text-muted-foreground">{view.message}</p>
              <Button type="button" size="sm" variant="outline" className="text-xs gap-1.5" onClick={() => onDownload(doc)}>
                <Download className="size-3.5" /> Download {doc.originalName}
              </Button>
            </div>
          )}
        </div>

        <DialogFooter className="shrink-0 gap-2 sm:gap-0">
          {rawBlob && ['pdf', 'image', 'txt'].includes(view.status) && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-xs gap-1.5"
              onClick={() => window.open(view.url || URL.createObjectURL(rawBlob), '_blank', 'noopener')}
            >
              <ExternalLink className="size-3.5" /> Open in New Tab
            </Button>
          )}
          <Button type="button" variant="outline" size="sm" className="text-xs gap-1.5" onClick={() => onDownload(doc)}>
            <Download className="size-3.5" /> Download
          </Button>
          <Button type="button" size="sm" className="text-xs" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// Inline attachment strip shown directly inside Stage 4 so all reviewers & users can view uploaded sheets
// and dynamically convert Excel/CSV files into an interactive, format-preserving editable table.
export function PricingDocAttachmentsList({
  bidId,
  docs = [],
  convertedTables = {},
  isReadOnly = false,
  onSaveConvertedTable,
  onRemove,
}) {
  const [previewDoc, setPreviewDoc] = useState(null)
  const [openDocId, setOpenDocId] = useState(null)
  const [convertingId, setConvertingId] = useState(null)
  const [localFallbackTables, setLocalFallbackTables] = useState({})

  const resolveConvertedModel = (docKey) => convertedTables?.[docKey] || localFallbackTables[docKey] || null

  const handleDownload = async (doc) => {
    try {
      const blob = await fetchPricingDocBlob(bidId, doc.url)
      saveBlob(blob, doc.originalName)
    } catch (err) {
      toast.error(err.message || 'Could not download pricing file')
    }
  }

  const handleConvertToTable = async (doc, forceReconvert = false) => {
    const docKey = doc.id || doc.filename
    const kind = pricingDocKind(doc)
    if (kind === 'xls') {
      toast.error('Legacy binary .xls files cannot be parsed directly in the browser. Please re-save as .xlsx or .csv and upload again.')
      return
    }
    if (kind !== 'xlsx' && kind !== 'csv') {
      toast.error('Only Excel (.xlsx) or CSV (.csv) pricing sheets can be converted to an interactive table.')
      return
    }

    if (!forceReconvert && resolveConvertedModel(docKey)) {
      setOpenDocId((prev) => (prev === docKey ? null : docKey))
      return
    }

    setConvertingId(docKey)
    try {
      const blob = await fetchPricingDocBlob(bidId, doc.url)
      const parsedModel =
        kind === 'csv'
          ? await parseExcelWorkbookToDynamicModel(await blob.text(), 'csv', doc.originalName)
          : await parseExcelWorkbookToDynamicModel(await blob.arrayBuffer(), 'xlsx', doc.originalName)

      if (!parsedModel.sheets?.length || parsedModel.sheets.every((s) => s.rows.length === 0)) {
        toast.error('No table rows found in this spreadsheet.')
        return
      }

      if (!isReadOnly && onSaveConvertedTable) {
        await onSaveConvertedTable(docKey, parsedModel, doc)
      } else {
        setLocalFallbackTables((prev) => ({ ...prev, [docKey]: parsedModel }))
      }
      setOpenDocId(docKey)
      toast.success(forceReconvert ? 'Dynamic table refreshed from uploaded Excel.' : 'Excel converted to dynamic table!')
    } catch (err) {
      console.error('Excel dynamic conversion failed:', err)
      toast.error(err?.message || 'Could not convert Excel sheet to dynamic table')
    } finally {
      setConvertingId(null)
    }
  }

  if (!Array.isArray(docs) || docs.length === 0) return null

  const openDoc = openDocId ? docs.find((d) => (d.id || d.filename) === openDocId) : null
  const openModel = openDocId ? resolveConvertedModel(openDocId) : null

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-violet-200/80 dark:border-violet-900/60 bg-card p-3.5 space-y-2.5" data-testid="pricing-custom-docs-section">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <Paperclip className="size-3.5 text-violet-600 dark:text-violet-400" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
              Uploaded Pricing Files ({docs.length})
            </h4>
            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-muted text-muted-foreground">Optional</span>
          </div>
          <span className="text-[11px] text-muted-foreground">Custom bid / distributor formats attached for direct viewing &amp; dynamic table conversion</span>
        </div>

        <ul className="divide-y divide-border rounded-lg border border-border bg-background/60">
          {docs.map((doc) => {
            const Icon = docTypeIcon(doc)
            const docKey = doc.id || doc.filename
            const kind = pricingDocKind(doc)
            const isSpreadsheet = kind === 'xlsx' || kind === 'csv' || kind === 'xls'
            const hasConverted = Boolean(resolveConvertedModel(docKey))
            const isOpen = openDocId === docKey
            const isConverting = convertingId === docKey
            return (
              <li key={docKey} className="flex flex-wrap items-center justify-between gap-2.5 p-2.5 text-xs">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="p-1.5 rounded-md bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 shrink-0">
                    <Icon className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground truncate">{doc.label || doc.originalName}</p>
                    <p className="text-[11px] text-muted-foreground truncate" title={doc.originalName}>
                      {doc.label ? `${doc.originalName} · ` : ''}{formatBytes(doc.sizeBytes || 0)}
                      {doc.uploadedBy ? ` · ${doc.uploadedBy}` : ''}
                      {doc.uploadedAt ? ` · ${fmtDocDate(doc.uploadedAt)}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                  {isSpreadsheet && (
                    <Button
                      type="button"
                      size="sm"
                      variant={hasConverted ? (isOpen ? 'secondary' : 'default') : 'default'}
                      disabled={isConverting}
                      onClick={() => handleConvertToTable(doc)}
                      data-testid={hasConverted ? 'toggle-excel-table-btn' : 'convert-excel-table-btn'}
                      className={`h-7 px-2.5 gap-1 text-xs ${
                        !hasConverted || !isOpen
                          ? 'bg-violet-600 hover:bg-violet-700 text-white'
                          : 'border border-violet-300 bg-violet-100 text-violet-900 hover:bg-violet-200 dark:bg-violet-950 dark:text-violet-200 dark:border-violet-700'
                      }`}
                    >
                      {isConverting ? (
                        <><Loader2 className="size-3.5 animate-spin" /> Converting…</>
                      ) : hasConverted ? (
                        isOpen ? (
                          <><ChevronUp className="size-3.5" /> Hide Table</>
                        ) : (
                          <><Table2 className="size-3.5" /> Open Table</>
                        )
                      ) : (
                        <><Table2 className="size-3.5" /> Convert to Table</>
                      )}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setPreviewDoc(doc)}
                    className="h-7 px-2.5 gap-1 text-xs border-violet-200 text-violet-700 hover:bg-violet-50 dark:border-violet-800 dark:text-violet-300"
                  >
                    <Eye className="size-3.5" /> View
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => handleDownload(doc)}
                    className="h-7 px-2 gap-1 text-xs"
                    title="Download file"
                  >
                    <Download className="size-3.5" />
                  </Button>
                  {!isReadOnly && onRemove && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        if (openDocId === docKey) setOpenDocId(null)
                        onRemove(doc)
                      }}
                      className="h-7 px-2 text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      title="Remove attachment"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>

        {previewDoc && (
          <PricingDocPreviewDialog
            bidId={bidId}
            doc={previewDoc}
            onClose={() => setPreviewDoc(null)}
            onDownload={handleDownload}
          />
        )}
      </div>

      {openDoc && openModel && (
        <ConvertedExcelTable
          doc={openDoc}
          model={openModel}
          isReadOnly={isReadOnly}
          reconverting={convertingId === openDocId}
          onSaveModel={async (nextModel) => {
            if (!isReadOnly && onSaveConvertedTable) {
              await onSaveConvertedTable(openDocId, nextModel, openDoc)
              toast.success('Dynamic pricing table changes saved!')
            } else {
              setLocalFallbackTables((prev) => ({ ...prev, [openDocId]: nextModel }))
            }
          }}
          onReconvert={() => handleConvertToTable(openDoc, true)}
          onClose={() => setOpenDocId(null)}
        />
      )}
    </div>
  )
}
