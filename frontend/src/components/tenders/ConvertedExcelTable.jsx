import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Check, Download, RefreshCw, Save, Table2, X } from 'lucide-react'
import { formatDynamicCellValue, recalculateSheetFormulas } from '@/lib/excelDynamicTable'

function getCellBackgroundClass(bgColor, isBannerOrTotal) {
  if (bgColor) {
    const upper = bgColor.toUpperCase()
    if (upper === '#FFFF00' || upper === '#FEF08A' || upper === '#FEF9C3') {
      return 'bg-yellow-200/85 dark:bg-yellow-900/45 text-slate-900 dark:text-yellow-100'
    }
  }
  if (isBannerOrTotal) {
    return 'bg-violet-50/70 dark:bg-violet-950/30 text-foreground'
  }
  return 'bg-background text-foreground'
}

function getAlignmentClass(align, isNumericValue) {
  if (align === 'center') return 'text-center'
  if (align === 'right') return 'text-right'
  if (align === 'left') return 'text-left'
  return isNumericValue ? 'text-right' : 'text-left'
}

export function ConvertedExcelTable({
  doc,
  model,
  isReadOnly = false,
  reconverting = false,
  onSaveModel,
  onReconvert,
  onClose,
}) {
  const [draftModel, setDraftModel] = useState(model)
  const [activeSheetIdx, setActiveSheetIdx] = useState(model?.activeSheetIndex || 0)
  const [editingAddress, setEditingAddress] = useState(null)
  const [editingText, setEditingText] = useState('')
  const [hasUnsaved, setHasUnsaved] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setDraftModel(model)
    setActiveSheetIdx(model?.activeSheetIndex || 0)
    setEditingAddress(null)
    setHasUnsaved(false)
  }, [model])

  const sheets = draftModel?.sheets || []
  const activeSheet = sheets[activeSheetIdx] || sheets[0]

  if (!draftModel || !activeSheet) {
    return null
  }

  const commitCellEdit = (address, rawInput) => {
    const trimmed = String(rawInput ?? '')
    const parsedNum =
      trimmed.trim() !== '' && /^-?\d+(?:\.\d+)?$/.test(trimmed.trim())
        ? Number(trimmed.trim())
        : trimmed

    const nextSheets = sheets.map((sheet, idx) => {
      if (idx !== activeSheetIdx) return sheet
      const updated = {
        ...sheet,
        rows: sheet.rows.map((row) => ({
          ...row,
          cells: row.cells.map((cell) =>
            cell.address === address && !cell.formula ? { ...cell, value: parsedNum } : cell
          ),
        })),
      }
      return recalculateSheetFormulas(updated)
    })

    setDraftModel((prev) => ({ ...prev, sheets: nextSheets }))
    setHasUnsaved(true)
    setEditingAddress(null)
  }

  const startCellEdit = (cell) => {
    if (isReadOnly || cell.formula) return
    setEditingAddress(cell.address)
    setEditingText(cell.value === null || cell.value === undefined ? '' : String(cell.value))
  }

  const handleSave = async () => {
    if (!onSaveModel) return
    setSaving(true)
    try {
      await onSaveModel({ ...draftModel, activeSheetIndex: activeSheetIdx })
      setHasUnsaved(false)
    } finally {
      setSaving(false)
    }
  }

  const handleExportCsv = () => {
    const csvLines = activeSheet.rows
      .filter((r) => !r.isEmpty)
      .map((r) => {
        const vals = []
        r.cells.forEach((cell) => {
          const text = formatDynamicCellValue(cell.value, cell.numFmt).replace(/\r?\n/g, ' ')
          const escaped = /[",]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
          vals.push(escaped)
          for (let k = 1; k < (cell.colSpan || 1); k += 1) vals.push('')
        })
        return vals.join(',')
      })
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const objUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = objUrl
    a.download = `${(doc?.originalName || doc?.label || 'converted-table').replace(/\.[^.]+$/, '')}-${activeSheet.name}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(objUrl)
  }

  return (
    <div
      className="rounded-xl border border-violet-300 dark:border-violet-800 bg-card shadow-sm overflow-hidden transition-all"
      data-testid="converted-excel-table-panel"
    >
      {/* Dynamic Table Header Bar */}
      <div className="px-3.5 py-2.5 bg-violet-50/80 dark:bg-violet-950/30 border-b border-violet-200 dark:border-violet-800/80 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <div className="h-7 w-7 rounded-md bg-violet-600 text-white flex items-center justify-center shrink-0">
            <Table2 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-foreground truncate">
                {doc?.label || doc?.originalName || draftModel.filename}
              </span>
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                Dynamic Table Active
              </span>
              {hasUnsaved && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300">
                  Unsaved Edits
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Exact sheet structure, merged cells &amp; live formula calculation ({!isReadOnly ? 'click highlighted/data cells to edit values' : 'read-only view'})
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
          {!isReadOnly && hasUnsaved && (
            <Button
              type="button"
              size="sm"
              className="h-7 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
              disabled={saving}
              onClick={handleSave}
              data-testid="save-dynamic-excel-table-btn"
            >
              {saving ? <RefreshCw className="h-3 w-3 mr-1 animate-spin" /> : <Save className="h-3 w-3 mr-1" />}
              Save Table Changes
            </Button>
          )}
          {!isReadOnly && !hasUnsaved && (
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-300 px-1.5">
              <Check className="h-3 w-3" /> Synced
            </span>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-[11px]"
            onClick={handleExportCsv}
          >
            <Download className="h-3 w-3 mr-1" /> CSV
          </Button>
          {!isReadOnly && onReconvert && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 text-[11px]"
              disabled={reconverting}
              onClick={onReconvert}
              title="Re-parse original Excel file (discards manual table edits)"
            >
              <RefreshCw className={`h-3 w-3 mr-1 ${reconverting ? 'animate-spin' : ''}`} />
              Re-convert
            </Button>
          )}
          {onClose && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-[11px] text-muted-foreground hover:text-foreground"
              onClick={onClose}
              data-testid="close-dynamic-excel-table-btn"
            >
              <X className="h-3.5 w-3.5 mr-1" /> Close Table
            </Button>
          )}
        </div>
      </div>

      {/* Multi-sheet tabs when workbook has >1 worksheet */}
      {sheets.length > 1 && (
        <div className="px-3.5 py-1.5 border-b border-border bg-muted/30 flex items-center gap-1.5 overflow-x-auto">
          {sheets.map((s, idx) => (
            <button
              key={s.name + idx}
              type="button"
              onClick={() => setActiveSheetIdx(idx)}
              className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                idx === activeSheetIdx
                  ? 'bg-violet-600 text-white'
                  : 'bg-background text-muted-foreground hover:text-foreground border border-border'
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}

      {/* Converted Excel Table preserving exact merges, section splits, highlights, and .00 decimals */}
      <div className="overflow-x-auto p-3 bg-muted/10">
        <table className="w-full border-collapse text-xs bg-background shadow-xs">
          <tbody>
            {activeSheet.rows.map((row) => {
              if (row.isEmpty) {
                return (
                  <tr key={row.rowNumber} aria-hidden="true">
                    <td
                      colSpan={activeSheet.colHeaders.length}
                      className="h-3 bg-muted/25 border-x border-border/60"
                    />
                  </tr>
                )
              }

              const isSummaryOrBannerRow = row.cells.some(
                (c) => (c.colSpan || 1) >= 5 && (c.style?.bold || (c.style?.size || 0) >= 14)
              )

              return (
                <tr key={row.rowNumber} className="hover:bg-muted/15 transition-colors">
                  {row.cells.map((cell) => {
                    const isEditing = editingAddress === cell.address
                    const isEditable = !isReadOnly && !cell.formula
                    const formatted = formatDynamicCellValue(cell.value, cell.numFmt)
                    const isNumeric = typeof cell.value === 'number' || Boolean(cell.formula)
                    const hasCustomBg = Boolean(cell.style?.bgColor)
                    const customInlineBg =
                      hasCustomBg &&
                      cell.style.bgColor.toUpperCase() !== '#FFFF00' &&
                      cell.style.bgColor.toUpperCase() !== '#FEF08A'
                        ? { backgroundColor: cell.style.bgColor }
                        : undefined

                    const bgClass = getCellBackgroundClass(cell.style?.bgColor, isSummaryOrBannerRow && !cell.style?.bgColor)
                    const alignClass = getAlignmentClass(cell.style?.align, isNumeric)
                    const fontSizeClass =
                      (cell.style?.size || 0) >= 15
                        ? 'text-sm md:text-[15px]'
                        : (cell.style?.size || 0) >= 13
                          ? 'text-[13px]'
                          : 'text-[11px]'

                    return (
                      <td
                        key={cell.address}
                        colSpan={cell.colSpan || 1}
                        rowSpan={cell.rowSpan || 1}
                        style={customInlineBg}
                        data-cell-address={cell.address}
                        title={
                          cell.formula
                            ? `${cell.address}: =${cell.formula}`
                            : isEditable
                              ? `${cell.address}: Click to edit`
                              : cell.address
                        }
                        onClick={() => {
                          if (!isEditing && isEditable) startCellEdit(cell)
                        }}
                        className={`border border-border/80 px-2.5 py-1.5 whitespace-pre-line align-middle ${bgClass} ${alignClass} ${fontSizeClass} ${
                          cell.style?.bold ? 'font-bold' : 'font-normal'
                        } ${isNumeric ? 'tabular-nums' : ''} ${
                          isEditable ? 'cursor-pointer hover:ring-1 hover:ring-inset hover:ring-violet-500/70' : ''
                        }`}
                      >
                        {isEditing ? (
                          <input
                            type="text"
                            autoFocus
                            value={editingText}
                            data-testid={`excel-cell-input-${cell.address}`}
                            onChange={(e) => setEditingText(e.target.value)}
                            onBlur={() => commitCellEdit(cell.address, editingText)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                commitCellEdit(cell.address, editingText)
                              } else if (e.key === 'Escape') {
                                e.preventDefault()
                                setEditingAddress(null)
                              }
                            }}
                            className={`w-full min-w-[70px] px-1.5 py-0.5 rounded bg-background text-foreground border border-violet-500 outline-none text-xs ${alignClass}`}
                          />
                        ) : (
                          <span>{formatted}</span>
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
