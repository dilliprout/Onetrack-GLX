import React, { useState, useEffect, useMemo } from 'react'
import {
  Landmark, CalendarClock, History, CheckCircle2, AlertTriangle,
  ArrowRight, RefreshCw, Ban, Edit2, Plus, PiggyBank, Trash2
} from 'lucide-react'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { toast } from 'sonner'
import { formatDate } from '../../lib/tenderFormat'
import {
  createBg, updateBg, extendBg, releaseBg, encashBg, getBgEvents,
  saveBgFixedDeposit, deleteBgFixedDeposit, FD_STATUS_OPTIONS,
  BG_STATUS_CONFIG, BG_EVENT_LABELS, fmtMoney
} from '../../services/bg'

function toDateInput(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toISOString().slice(0, 10)
}

export function addMonthsIso(dateStr, months) {
  if (!dateStr || !months || Number(months) <= 0) return ''
  const [y, m, d] = dateStr.split('-').map(Number)
  if (!y || !m || !d) return ''
  const total = m - 1 + Number(months)
  const ny = y + Math.floor(total / 12)
  const nm = (total % 12) + 1
  const lastDay = new Date(Date.UTC(ny, nm, 0)).getUTCDate()
  const nd = Math.min(d, lastDay)
  return `${ny}-${String(nm).padStart(2, '0')}-${String(nd).padStart(2, '0')}`
}

export function extractBgDurationFromRemarks(remarks) {
  if (!remarks) return null
  const m = String(remarks).match(/BG\s*Duration\s*:\s*(\d+)\s*month/i)
  return m ? Number(m[1]) : null
}

function addDaysIso(dateStr, days) {
  if (!dateStr) return ''
  const d = new Date(`${dateStr}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return ''
  d.setUTCDate(d.getUTCDate() + (Number(days) || 0))
  return d.toISOString().slice(0, 10)
}

function computePreview(form, tender) {
  const expiry = form.expiry_date || addMonthsIso(form.issue_date, form.bg_duration_months)
  const claimEnd = expiry ? addDaysIso(expiry, form.claim_period_days) : ''
  let ref = form.issue_date
  const bidEnd = toDateInput(tender?.end_date || tender?.bid_end_date)
  const bidStart = toDateInput(tender?.start_date || tender?.bid_start_date)
  const bidDur = Number(tender?.duration_months || tender?.bid_duration_months || 0)
  if (bidEnd) ref = bidEnd
  else if (bidStart && bidDur > 0) ref = addMonthsIso(bidStart, bidDur)
  const bidRecovery = ref && form.bg_duration_months
    ? addDaysIso(addMonthsIso(ref, form.bg_duration_months), form.claim_period_days)
    : ''
  const recovery = bidRecovery && claimEnd
    ? (bidRecovery > claimEnd ? bidRecovery : claimEnd)
    : (claimEnd || bidRecovery)
  return { expiry, claimEnd, recovery }
}

// Normalize mixed bg_rate formats: imported rows store fractions (0.05 = 5%),
// while manual rows store percentages (5 = 5%).
export function normalizeBgRatePct(rate) {
  const n = Number(rate)
  if (!n || Number.isNaN(n) || n <= 0) return 0
  return n < 1 ? Math.round(n * 10000) / 100 : n
}

export function suggestBgAmount(tender) {
  if (!tender) return ''
  const base = Number(tender.final_bid_value || tender.quoted_price || tender.estimated_value || 0)
  const ratePct = normalizeBgRatePct(tender.bg_rate)
  if (base > 0 && ratePct > 0) {
    return String(Math.round(base * ratePct) / 100)
  }
  return ''
}

const DIFF_FIELDS = [
  ['bg_number', 'BG Number'],
  ['issuing_bank', 'Issuing Bank'],
  ['account_number', 'Account Number'],
  ['po_number', 'PO Number'],
  ['bg_amount', 'BG Amount'],
  ['issue_date', 'Issue Date'],
  ['bg_duration_months', 'Duration (mo)'],
  ['expiry_date', 'Expiry Date'],
  ['claim_period_days', 'Claim Period (days)'],
  ['claim_end_date', 'Claim End Date'],
  ['expected_recovery_date', 'Expected Recovery'],
  ['status', 'Status'],
  ['released_date', 'Released Date'],
  ['encashed_date', 'Encashed Date'],
  ['encashed_amount', 'Encashed Amount'],
  ['fd_account_number', 'FD Account No.'],
  ['fd_bank_name', 'FD Bank'],
  ['fd_amount', 'FD Amount'],
  ['fd_start_date', 'FD Start Date'],
  ['fd_maturity_date', 'FD Maturity Date'],
  ['fd_interest_rate', 'FD Interest Rate (%)'],
  ['fd_maturity_amount', 'FD Maturity Amount'],
  ['fd_auto_renew', 'FD Auto-Renew'],
  ['fd_status', 'FD Status'],
  ['fd_closed_date', 'FD Closed Date'],
  ['fd_remarks', 'FD Remarks'],
]

export function BgDetailsDialog({ open, onOpenChange, bg, eligibleTenders = [], initialBidId = '', initialTab = 'details', initialStatus = 'Issued', onSaved }) {
  const isCreate = !bg
  const isCloseOnCreate = isCreate && initialStatus === 'Released'
  const isActive = bg ? (bg.status === 'Issued' || bg.status === 'Extended') : true
  const [tab, setTab] = useState('details')
  const [saving, setSaving] = useState(false)
  const [events, setEvents] = useState([])
  const [loadingEvents, setLoadingEvents] = useState(false)

  // Create / edit form
  const [selectedBidId, setSelectedBidId] = useState('')
  const [form, setForm] = useState({
    bg_number: '',
    issuing_bank: '',
    account_number: '',
    po_number: '',
    bg_amount: '',
    issue_date: new Date().toISOString().slice(0, 10),
    bg_duration_months: '12',
    expiry_date: '',
    claim_period_days: '0',
    released_date: new Date().toISOString().slice(0, 10),
    remarks: '',
  })

  // Extend / Release / Encash forms
  const [extForm, setExtForm] = useState({ new_expiry_date: '', claim_period_days: '', remarks: '' })
  const [relForm, setRelForm] = useState({ released_date: new Date().toISOString().slice(0, 10), remarks: '' })
  const [encForm, setEncForm] = useState({ encashed_date: new Date().toISOString().slice(0, 10), encashed_amount: '', remarks: '' })
  const [fdForm, setFdForm] = useState({
    fd_account_number: '',
    fd_bank_name: '',
    fd_amount: '',
    fd_start_date: '',
    fd_maturity_date: '',
    fd_interest_rate: '',
    fd_maturity_amount: '',
    fd_auto_renew: false,
    fd_status: '',
    fd_closed_date: '',
    fd_remarks: '',
  })

  useEffect(() => {
    if (!open) return
    setTab(bg ? initialTab : 'details')
    if (bg) {
      setSelectedBidId(bg.bid_id)
      setForm({
        bg_number: bg.bg_number || '',
        issuing_bank: bg.issuing_bank || '',
        account_number: bg.account_number || bg.emd_account_number || '',
        po_number: bg.po_number || '',
        bg_amount: bg.bg_amount != null ? String(bg.bg_amount) : '',
        issue_date: toDateInput(bg.issue_date),
        bg_duration_months: String(bg.bg_duration_months || 12),
        expiry_date: toDateInput(bg.expiry_date),
        claim_period_days: String(bg.claim_period_days ?? 0),
        released_date: toDateInput(bg.released_date) || new Date().toISOString().slice(0, 10),
        remarks: bg.remarks || '',
      })
      setExtForm({
        new_expiry_date: addMonthsIso(toDateInput(bg.expiry_date), 6),
        claim_period_days: String(bg.claim_period_days ?? 0),
        remarks: '',
      })
      setRelForm({
        released_date: new Date().toISOString().slice(0, 10),
        remarks: '',
      })
      setEncForm({
        encashed_date: new Date().toISOString().slice(0, 10),
        encashed_amount: bg.bg_amount != null ? String(bg.bg_amount) : '',
        remarks: '',
      })
      const fd = bg.fixed_deposit
      setFdForm({
        fd_account_number: fd?.fd_account_number || '',
        fd_bank_name: fd?.fd_bank_name || bg.issuing_bank || '',
        fd_amount: fd?.fd_amount != null ? String(fd.fd_amount) : '',
        fd_start_date: toDateInput(fd?.fd_start_date),
        fd_maturity_date: toDateInput(fd?.fd_maturity_date),
        fd_interest_rate: fd?.fd_interest_rate != null ? String(fd.fd_interest_rate) : '',
        fd_maturity_amount: fd?.fd_maturity_amount != null ? String(fd.fd_maturity_amount) : '',
        fd_auto_renew: Boolean(fd?.fd_auto_renew),
        fd_status: fd?.fd_status || '',
        fd_closed_date: toDateInput(fd?.fd_closed_date),
        fd_remarks: fd?.fd_remarks || '',
      })
    } else {
      const first = (initialBidId && eligibleTenders.find((t) => t.id === initialBidId)) || eligibleTenders[0]
      const parsedDur = first?.bg_duration_months || extractBgDurationFromRemarks(first?.remarks) || 12
      const startIso = toDateInput(first?.po_received_date) || toDateInput(first?.start_date) || new Date().toISOString().slice(0, 10)
      setSelectedBidId(first?.id || '')
      setForm({
        bg_number: '',
        issuing_bank: '',
        account_number: first?.emd_account_number || '',
        po_number: '',
        bg_amount: suggestBgAmount(first),
        issue_date: startIso,
        bg_duration_months: String(parsedDur),
        expiry_date: addMonthsIso(startIso, parsedDur),
        claim_period_days: '0',
        released_date: new Date().toISOString().slice(0, 10),
        remarks: '',
      })
    }
  }, [open, bg, eligibleTenders, initialBidId, initialTab, initialStatus])

  useEffect(() => {
    if (!open || !bg || tab !== 'history') return
    let active = true
    setLoadingEvents(true)
    getBgEvents(bg.bid_id)
      .then((res) => {
        if (active && res.ok) setEvents(Array.isArray(res.data) ? res.data : [])
      })
      .finally(() => { if (active) setLoadingEvents(false) })
    return () => { active = false }
  }, [open, bg, tab])

  const selectedTender = useMemo(
    () => (isCreate ? eligibleTenders.find((t) => t.id === selectedBidId) : bg),
    [isCreate, eligibleTenders, selectedBidId, bg]
  )

  const preview = useMemo(() => computePreview(form, selectedTender), [form, selectedTender])

  const handleSelectTender = (bidId) => {
    setSelectedBidId(bidId)
    const t = eligibleTenders.find((x) => x.id === bidId)
    const dur = t?.bg_duration_months || extractBgDurationFromRemarks(t?.remarks) || 12
    const startIso = toDateInput(t?.po_received_date) || toDateInput(t?.start_date) || new Date().toISOString().slice(0, 10)
    setForm((prev) => ({
      ...prev,
      account_number: t?.emd_account_number || prev.account_number,
      bg_amount: suggestBgAmount(t) || prev.bg_amount,
      issue_date: startIso,
      bg_duration_months: String(dur),
      expiry_date: addMonthsIso(startIso, dur),
    }))
  }

  const handleSave = async (e) => {
    e.preventDefault()
    const targetBidId = isCreate ? selectedBidId : bg.bid_id
    if (!targetBidId) {
      toast.error('Please select an awarded tender')
      return
    }
    if (!form.bg_number.trim() || !form.issuing_bank.trim()) {
      toast.error('BG Number and Issuing Bank are required')
      return
    }
    const amt = Number(form.bg_amount)
    if (!amt || amt <= 0) {
      toast.error('Enter a valid BG amount greater than zero')
      return
    }
    setSaving(true)
    try {
      const payload = {
        bg_number: form.bg_number.trim(),
        issuing_bank: form.issuing_bank.trim(),
        account_number: form.account_number.trim() || undefined,
        po_number: form.po_number.trim() || undefined,
        bg_amount: amt,
        issue_date: form.issue_date,
        bg_duration_months: Number(form.bg_duration_months),
        expiry_date: form.expiry_date || undefined,
        claim_period_days: Number(form.claim_period_days) || 0,
        status: isCloseOnCreate ? 'Released' : undefined,
        released_date: isCloseOnCreate ? form.released_date : undefined,
        remarks: form.remarks.trim() || undefined,
      }
      const res = isCreate ? await createBg(targetBidId, payload) : await updateBg(targetBidId, payload)
      if (!res.ok) {
        toast.error(res.message || 'Failed to save BG')
        return
      }
      toast.success(isCloseOnCreate ? 'Bank Guarantee recorded as Closed' : isCreate ? 'Bank Guarantee issued (Active)' : 'Bank Guarantee updated')
      onSaved?.()
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  const handleExtend = async (e) => {
    e.preventDefault()
    if (!extForm.new_expiry_date || !extForm.remarks.trim()) {
      toast.error('New expiry date and remarks are required')
      return
    }
    setSaving(true)
    try {
      const res = await extendBg(bg.bid_id, {
        new_expiry_date: extForm.new_expiry_date,
        claim_period_days: extForm.claim_period_days === '' ? undefined : Number(extForm.claim_period_days),
        remarks: extForm.remarks.trim(),
      })
      if (!res.ok) {
        toast.error(res.message || 'Failed to extend BG')
        return
      }
      toast.success('Bank Guarantee extended')
      onSaved?.()
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  const handleRelease = async (e) => {
    e.preventDefault()
    if (!relForm.released_date) {
      toast.error('Release date is required')
      return
    }
    setSaving(true)
    try {
      const res = await releaseBg(bg.bid_id, {
        released_date: relForm.released_date,
        remarks: relForm.remarks.trim() || undefined,
      })
      if (!res.ok) {
        toast.error(res.message || 'Failed to release BG')
        return
      }
      toast.success('Bank Guarantee marked Released')
      onSaved?.()
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  const handleSaveFd = async (e) => {
    e.preventDefault()
    if (!bg) return
    setSaving(true)
    try {
      const payload = {
        fd_account_number: fdForm.fd_account_number.trim() || undefined,
        fd_bank_name: fdForm.fd_bank_name.trim() || undefined,
        fd_amount: fdForm.fd_amount === '' ? undefined : Number(fdForm.fd_amount),
        fd_start_date: fdForm.fd_start_date || undefined,
        fd_maturity_date: fdForm.fd_maturity_date || undefined,
        fd_interest_rate: fdForm.fd_interest_rate === '' ? undefined : Number(fdForm.fd_interest_rate),
        fd_maturity_amount: fdForm.fd_maturity_amount === '' ? undefined : Number(fdForm.fd_maturity_amount),
        fd_auto_renew: Boolean(fdForm.fd_auto_renew),
        fd_status: fdForm.fd_status || undefined,
        fd_closed_date: fdForm.fd_closed_date || undefined,
        fd_remarks: fdForm.fd_remarks.trim() || undefined,
      }
      const res = await saveBgFixedDeposit(bg.bid_id, payload)
      if (!res.ok) {
        toast.error(res.message || 'Failed to save Fixed Deposit details')
        return
      }
      toast.success('Fixed Deposit details saved')
      onSaved?.()
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteFd = async () => {
    if (!bg?.fixed_deposit) return
    setSaving(true)
    try {
      const res = await deleteBgFixedDeposit(bg.bid_id)
      if (!res.ok) {
        toast.error(res.message || 'Failed to remove Fixed Deposit')
        return
      }
      toast.success('Fixed Deposit removed from BG')
      onSaved?.()
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  const handleEncash = async (e) => {
    e.preventDefault()
    const amt = Number(encForm.encashed_amount)
    if (!encForm.encashed_date || !amt || amt <= 0 || !encForm.remarks.trim()) {
      toast.error('Date, amount, and remarks are required for encashment')
      return
    }
    setSaving(true)
    try {
      const res = await encashBg(bg.bid_id, {
        encashed_date: encForm.encashed_date,
        encashed_amount: amt,
        remarks: encForm.remarks.trim(),
      })
      if (!res.ok) {
        toast.error(res.message || 'Failed to encash BG')
        return
      }
      toast.success('Bank Guarantee marked Encashed')
      onSaved?.()
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  const statusCfg = bg ? (BG_STATUS_CONFIG[bg.status] || BG_STATUS_CONFIG.Issued) : null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2 pr-6">
            <DialogTitle className="flex items-center gap-2 text-base">
              <Landmark className="size-4 text-primary" />
              {isCloseOnCreate ? 'Close Bank Guarantee (BG)' : isCreate ? 'Issue Bank Guarantee (BG)' : `${bg.bg_number} — ${bg.bid_title}`}
            </DialogTitle>
            {statusCfg && (
              <Badge variant="outline" className={`text-[11px] font-semibold ${statusCfg.color}`}>
                <span className={`size-1.5 rounded-full mr-1.5 ${statusCfg.dot}`} />
                {statusCfg.label}
              </Badge>
            )}
          </div>
          <DialogDescription className="text-xs">
            {isCreate
              ? 'One BG record is allowed per awarded tender. Validity extensions are logged on the existing record.'
              : `${bg.issuing_bank} • ${fmtMoney(bg.bg_amount)} • Tender: ${bg.gem_bid_no || bg.bid_no || bg.bid_id.slice(0, 8)}`}
          </DialogDescription>
        </DialogHeader>

        {/* Action tabs for existing BG */}
        {!isCreate && (
          <div className="flex flex-wrap gap-1.5 border-b border-border pb-2.5">
            {[
              { id: 'details', label: 'Details', icon: Edit2 },
              { id: 'fd', label: 'Fixed Deposit (FD)', icon: PiggyBank },
              ...(isActive
                ? [
                    { id: 'extend', label: 'Extend', icon: CalendarClock },
                    { id: 'release', label: 'Release', icon: CheckCircle2 },
                    { id: 'encash', label: 'Encash', icon: AlertTriangle },
                  ]
                : []),
              { id: 'history', label: 'Event History', icon: History },
            ].map((t) => {
              const Icon = t.icon
              return (
                <Button
                  key={t.id}
                  type="button"
                  size="sm"
                  variant={tab === t.id ? 'default' : 'outline'}
                  className="h-7 text-xs gap-1.5"
                  onClick={() => setTab(t.id)}
                >
                  <Icon className="size-3.5" />
                  {t.label}
                </Button>
              )
            })}
          </div>
        )}

        {/* Details / Create Form */}
        {tab === 'details' && (
          <form onSubmit={handleSave} className="space-y-4">
            {isCreate && (
              <div className="space-y-1.5">
                <Label className="text-xs">Awarded Tender *</Label>
                {eligibleTenders.length === 0 ? (
                  <p className="text-xs text-muted-foreground rounded-md border border-dashed border-border p-3">
                    No eligible awarded tenders without a BG right now.
                  </p>
                ) : (
                  <select
                    value={selectedBidId}
                    onChange={(e) => handleSelectTender(e.target.value)}
                    className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
                    required
                  >
                    {eligibleTenders.map((t) => (
                      <option key={t.id} value={t.id}>
                        {(t.gem_bid_no || t.bid_no || 'Tender')} — {t.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">BG Number *</Label>
                <Input
                  value={form.bg_number}
                  onChange={(e) => setForm((p) => ({ ...p, bg_number: e.target.value }))}
                  placeholder="e.g. BG/2026/001"
                  disabled={!isActive}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Issuing Bank *</Label>
                <Input
                  value={form.issuing_bank}
                  onChange={(e) => setForm((p) => ({ ...p, issuing_bank: e.target.value }))}
                  placeholder="e.g. HDFC Bank"
                  disabled={!isActive}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Account Number</Label>
                <Input
                  value={form.account_number}
                  onChange={(e) => setForm((p) => ({ ...p, account_number: e.target.value }))}
                  placeholder="e.g. 50100760328341"
                  disabled={!isActive}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">PO Number</Label>
                <Input
                  value={form.po_number}
                  onChange={(e) => setForm((p) => ({ ...p, po_number: e.target.value }))}
                  placeholder="e.g. PO/2026/001"
                  disabled={!isActive}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">BG Amount (₹) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="1"
                  value={form.bg_amount}
                  onChange={(e) => setForm((p) => ({ ...p, bg_amount: e.target.value }))}
                  disabled={!isActive}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">BG Issue Date *</Label>
                <Input
                  type="date"
                  value={form.issue_date}
                  onChange={(e) => {
                    const nextIssue = e.target.value
                    setForm((p) => ({ ...p, issue_date: nextIssue, expiry_date: addMonthsIso(nextIssue, p.bg_duration_months) }))
                  }}
                  disabled={!isActive}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">BG Duration (months) *</Label>
                <Input
                  type="number"
                  min="1"
                  value={form.bg_duration_months}
                  onChange={(e) => {
                    const nextDur = e.target.value
                    setForm((p) => ({ ...p, bg_duration_months: nextDur, expiry_date: addMonthsIso(p.issue_date, nextDur) }))
                  }}
                  disabled={!isActive}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Expiry Date (auto from issue + duration)</Label>
                <Input
                  type="date"
                  value={form.expiry_date}
                  onChange={(e) => setForm((p) => ({ ...p, expiry_date: e.target.value }))}
                  disabled={!isActive}
                />
              </div>
              {isCloseOnCreate && (
                <div className="space-y-1.5">
                  <Label className="text-xs">Close / Release Date *</Label>
                  <Input
                    type="date"
                    value={form.released_date}
                    onChange={(e) => setForm((p) => ({ ...p, released_date: e.target.value }))}
                    required
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label className="text-xs">Claim Period (days after expiry)</Label>
                <Input
                  type="number"
                  min="0"
                  value={form.claim_period_days}
                  onChange={(e) => setForm((p) => ({ ...p, claim_period_days: e.target.value }))}
                  disabled={!isActive}
                />
              </div>
            </div>

            {/* Key calculated dates summary */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Expiry Date</div>
                <div className="font-semibold mt-0.5">{preview.expiry ? formatDate(preview.expiry) : '—'}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Claim End Date</div>
                <div className="font-semibold mt-0.5">{preview.claimEnd ? formatDate(preview.claimEnd) : '—'}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Expected Recovery</div>
                <div className="font-semibold mt-0.5 text-primary">{preview.recovery ? formatDate(preview.recovery) : '—'}</div>
              </div>
              {bg?.extends_beyond_delivery && (
                <div className="sm:col-span-3 pt-1 border-t border-border/60 text-[11px] text-amber-600 dark:text-amber-400">
                  Claim period extends <strong>{bg.extra_days_beyond_delivery} day(s)</strong> beyond delivery completion ({formatDate(bg.delivery_complete_date)}).
                </div>
              )}
              {bg?.status === 'Released' && bg.released_date && (
                <div className="sm:col-span-3 pt-1 border-t border-border/60 text-[11px] text-emerald-600 dark:text-emerald-400">
                  Released on <strong>{formatDate(bg.released_date)}</strong> (record is locked).
                </div>
              )}
              {bg?.status === 'Encashed' && bg.encashed_date && (
                <div className="sm:col-span-3 pt-1 border-t border-border/60 text-[11px] text-rose-600 dark:text-rose-400">
                  Encashed <strong>{fmtMoney(bg.encashed_amount)}</strong> on <strong>{formatDate(bg.encashed_date)}</strong> (record is locked).
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Remarks</Label>
              <Textarea
                rows={2}
                value={form.remarks}
                onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
                placeholder="Optional notes"
                disabled={!isActive}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              {isActive && (
                <Button type="submit" size="sm" disabled={saving || (isCreate && eligibleTenders.length === 0)} className="gap-1.5">
                  {saving ? <RefreshCw className="size-3.5 animate-spin" /> : (isCreate ? <Plus className="size-3.5" /> : <Edit2 className="size-3.5" />)}
                  {isCloseOnCreate ? 'Save as Closed' : isCreate ? 'Issue BG' : 'Save Changes'}
                </Button>
              )}
            </div>
          </form>
        )}

        {/* Fixed Deposit (FD) Form — separate from BG, optional, 1 FD per BG */}
        {tab === 'fd' && bg && (
          <form onSubmit={handleSaveFd} className="space-y-4">
            <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs flex flex-wrap items-center justify-between gap-2">
              <div>
                Linked BG Number: <strong className="text-foreground">{bg.bg_number}</strong>
                <span className="text-muted-foreground"> • {bg.issuing_bank} • {fmtMoney(bg.bg_amount)}</span>
              </div>
              <span className="text-[11px] text-muted-foreground">
                {bg.fixed_deposit ? '1 FD linked' : 'No FD linked (optional)'}
              </span>
            </div>

            {!isActive && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/40 dark:bg-amber-950/20 dark:border-amber-900 p-2.5 text-xs text-amber-800 dark:text-amber-300">
                This BG is closed ({bg.status}). Fixed Deposit details are read-only.
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">FD Account Number</Label>
                <Input
                  value={fdForm.fd_account_number}
                  onChange={(e) => setFdForm((p) => ({ ...p, fd_account_number: e.target.value }))}
                  placeholder="e.g. FD1234567890"
                  disabled={!isActive}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">FD Bank / Branch</Label>
                <Input
                  value={fdForm.fd_bank_name}
                  onChange={(e) => setFdForm((p) => ({ ...p, fd_bank_name: e.target.value }))}
                  placeholder="e.g. HDFC Bank - Bhubaneswar"
                  disabled={!isActive}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">FD Principal Amount (₹)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={fdForm.fd_amount}
                  onChange={(e) => setFdForm((p) => ({ ...p, fd_amount: e.target.value }))}
                  disabled={!isActive}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">FD Interest Rate (%)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={fdForm.fd_interest_rate}
                  onChange={(e) => setFdForm((p) => ({ ...p, fd_interest_rate: e.target.value }))}
                  placeholder="e.g. 6.75"
                  disabled={!isActive}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">FD Start / Deposit Date</Label>
                <Input
                  type="date"
                  value={fdForm.fd_start_date}
                  onChange={(e) => setFdForm((p) => ({ ...p, fd_start_date: e.target.value }))}
                  disabled={!isActive}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">FD Maturity Date</Label>
                <Input
                  type="date"
                  value={fdForm.fd_maturity_date}
                  onChange={(e) => setFdForm((p) => ({ ...p, fd_maturity_date: e.target.value }))}
                  disabled={!isActive}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Expected Maturity Value (₹)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={fdForm.fd_maturity_amount}
                  onChange={(e) => setFdForm((p) => ({ ...p, fd_maturity_amount: e.target.value }))}
                  disabled={!isActive}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">FD Status</Label>
                <select
                  value={fdForm.fd_status}
                  onChange={(e) => setFdForm((p) => ({ ...p, fd_status: e.target.value }))}
                  disabled={!isActive}
                  className="w-full h-9 rounded-md border border-input bg-background px-3 text-xs"
                >
                  <option value="">Select status (optional)</option>
                  {FD_STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Lien Release / Closure Date</Label>
                <Input
                  type="date"
                  value={fdForm.fd_closed_date}
                  onChange={(e) => setFdForm((p) => ({ ...p, fd_closed_date: e.target.value }))}
                  disabled={!isActive}
                />
              </div>
              <div className="flex items-center gap-2 pt-6">
                <input
                  id="fd-auto-renew"
                  type="checkbox"
                  checked={fdForm.fd_auto_renew}
                  onChange={(e) => setFdForm((p) => ({ ...p, fd_auto_renew: e.target.checked }))}
                  disabled={!isActive}
                  className="rounded"
                />
                <Label htmlFor="fd-auto-renew" className="text-xs cursor-pointer">Auto-Renewal Enabled</Label>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">FD Remarks / Advice Ref.</Label>
              <Textarea
                rows={2}
                value={fdForm.fd_remarks}
                onChange={(e) => setFdForm((p) => ({ ...p, fd_remarks: e.target.value }))}
                placeholder="Optional FD advice reference or notes"
                disabled={!isActive}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div>
                {isActive && bg.fixed_deposit && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={saving}
                    onClick={handleDeleteFd}
                    className="gap-1.5 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="size-3.5" />
                    Remove FD
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
                  Close
                </Button>
                {isActive && (
                  <Button type="submit" size="sm" disabled={saving} className="gap-1.5">
                    {saving ? <RefreshCw className="size-3.5 animate-spin" /> : <PiggyBank className="size-3.5" />}
                    Save FD Details
                  </Button>
                )}
              </div>
            </div>
          </form>
        )}

        {/* Extend Form */}
        {tab === 'extend' && bg && (
          <form onSubmit={handleExtend} className="space-y-4">
            <div className="rounded-lg border border-amber-200 bg-amber-50/40 dark:bg-amber-950/20 dark:border-amber-900 p-3 text-xs">
              Current expiry: <strong>{formatDate(bg.expiry_date)}</strong> • Current claim end: <strong>{formatDate(bg.claim_end_date)}</strong>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">New Expiry Date *</Label>
                <Input
                  type="date"
                  value={extForm.new_expiry_date}
                  onChange={(e) => setExtForm((p) => ({ ...p, new_expiry_date: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Claim Period (days after expiry)</Label>
                <Input
                  type="number"
                  min="0"
                  value={extForm.claim_period_days}
                  onChange={(e) => setExtForm((p) => ({ ...p, claim_period_days: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Extension Remarks *</Label>
              <Textarea
                rows={3}
                value={extForm.remarks}
                onChange={(e) => setExtForm((p) => ({ ...p, remarks: e.target.value }))}
                placeholder="Reason for extending the BG validity"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={saving} className="gap-1.5">
                <CalendarClock className="size-3.5" />
                Extend BG
              </Button>
            </div>
          </form>
        )}

        {/* Release Form */}
        {tab === 'release' && bg && (
          <form onSubmit={handleRelease} className="space-y-4">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 dark:bg-emerald-950/20 dark:border-emerald-900 p-3 text-xs">
              Marking this BG as <strong>Released</strong> closes and locks the record, and notifies FM, MD, and RM.
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Release Date *</Label>
              <Input
                type="date"
                value={relForm.released_date}
                onChange={(e) => setRelForm((p) => ({ ...p, released_date: e.target.value }))}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Remarks</Label>
              <Textarea
                rows={2}
                value={relForm.remarks}
                onChange={(e) => setRelForm((p) => ({ ...p, remarks: e.target.value }))}
                placeholder="Bank confirmation / discharge reference"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={saving} className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white">
                <CheckCircle2 className="size-3.5" />
                Mark Released
              </Button>
            </div>
          </form>
        )}

        {/* Encash Form */}
        {tab === 'encash' && bg && (
          <form onSubmit={handleEncash} className="space-y-4">
            <div className="rounded-lg border border-rose-200 bg-rose-50/40 dark:bg-rose-950/20 dark:border-rose-900 p-3 text-xs">
              Recording encashment closes and locks this BG (max {fmtMoney(bg.bg_amount)}) and alerts FM, MD, and RM.
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Encashment Date *</Label>
                <Input
                  type="date"
                  value={encForm.encashed_date}
                  onChange={(e) => setEncForm((p) => ({ ...p, encashed_date: e.target.value }))}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Encashed Amount (₹) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="1"
                  max={bg.bg_amount}
                  value={encForm.encashed_amount}
                  onChange={(e) => setEncForm((p) => ({ ...p, encashed_amount: e.target.value }))}
                  required
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Reason / Remarks *</Label>
              <Textarea
                rows={3}
                value={encForm.remarks}
                onChange={(e) => setEncForm((p) => ({ ...p, remarks: e.target.value }))}
                placeholder="Reason for encashment"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" size="sm" variant="destructive" disabled={saving} className="gap-1.5">
                <Ban className="size-3.5" />
                Record Encashment
              </Button>
            </div>
          </form>
        )}

        {/* Event History Tab */}
        {tab === 'history' && bg && (
          <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
            {loadingEvents ? (
              <div className="text-xs text-muted-foreground py-8 text-center">Loading event history...</div>
            ) : events.length === 0 ? (
              <div className="text-xs text-muted-foreground py-8 text-center">No events logged yet.</div>
            ) : (
              events.map((ev) => {
                const prev = ev.previous_values || {}
                const next = ev.new_values || {}
                const changes = DIFF_FIELDS.filter(([k]) => String(prev[k] ?? '') !== String(next[k] ?? '') && (prev[k] !== undefined || next[k] !== undefined))
                return (
                  <div key={ev.id} className="rounded-lg border border-border p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="text-[10px] font-semibold">
                        {BG_EVENT_LABELS[ev.event_type] || ev.event_type}
                      </Badge>
                      <span className="text-[11px] text-muted-foreground">
                        {ev.actor_name || 'System'}{ev.actor_role ? ` (${ev.actor_role})` : ''} • {formatDate(ev.created_at)}
                      </span>
                    </div>
                    {ev.remarks && (
                      <p className="text-muted-foreground">{ev.remarks}</p>
                    )}
                    {changes.length > 0 && (
                      <div className="space-y-1 pt-1 border-t border-border/60">
                        {changes.map(([key, label]) => (
                          <div key={key} className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="font-medium text-foreground min-w-[120px]">{label}:</span>
                            <span className="text-muted-foreground line-through">
                              {prev[key] !== undefined ? String(prev[key]) : '—'}
                            </span>
                            <ArrowRight className="size-3 text-muted-foreground" />
                            <span className="font-medium text-primary">
                              {next[key] !== undefined ? String(next[key]) : '—'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
