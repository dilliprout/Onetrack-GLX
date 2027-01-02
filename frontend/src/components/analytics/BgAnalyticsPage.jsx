import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Landmark, RefreshCw, Search, Bell, AlertTriangle, Clock,
  CheckCircle2, Ban, ExternalLink, Save, ChevronLeft, ChevronRight, X, Download, Plus
} from 'lucide-react'
import { toast } from 'sonner'

import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'

import { formatDate } from '../../lib/tenderFormat'
import { downloadExcel } from '../../lib/excelExport'
import { ExportSuccessDialog } from '../tenders/ExportSuccessDialog'
import {
  listBgs, getBgNotificationConfig, updateBgNotificationConfig,
  BG_STATUS_CONFIG, fmtMoney
} from '../../services/bg'
import {
  BgDetailsDialog,
  addMonthsIso,
  extractBgDurationFromRemarks,
  normalizeBgRatePct,
  suggestBgAmount,
} from './BgDetailsDialog'

const FILTER_PILLS = [
  { id: 'all', label: 'All' },
  { id: 'pending_issue', label: 'Pending Issue' },
  { id: 'active', label: 'Active' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'beyond_delivery', label: 'Beyond Delivery' },
  { id: 'released', label: 'Released' },
  { id: 'encashed', label: 'Encashed' },
]

export function BgAnalyticsPage() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [summary, setSummary] = useState({
    total_active_count: 0,
    total_active_amount: 0,
    pending_issue_count: 0,
    upcoming_count: 0,
    overdue_count: 0,
    released_count: 0,
    released_amount: 0,
    encashed_count: 0,
    encashed_amount: 0,
    beyond_delivery_count: 0,
    reminder_days: 30,
  })
  const [items, setItems] = useState([])
  const [eligibleTenders, setEligibleTenders] = useState([])

  // Filters & Pagination
  const [pill, setPill] = useState('all')
  const [search, setSearch] = useState('')
  const [pageSize, setPageSize] = useState(10)
  const [currentPage, setCurrentPage] = useState(1)

  // Export
  const [exportResult, setExportResult] = useState(null)
  const [exporting, setExporting] = useState(false)

  // Row action / status dialog
  const [dialogOpen, setDialogOpen] = useState(false)
  const [selectedBg, setSelectedBg] = useState(null)
  const [initialBidId, setInitialBidId] = useState('')
  const [initialTab, setInitialTab] = useState('details')
  const [initialStatus, setInitialStatus] = useState('Issued')

  // Notification config
  const [showConfig, setShowConfig] = useState(false)
  const [config, setConfig] = useState({ reminder_days: 30, notify_fm: true, notify_md: true, notify_rm: true })
  const [savingConfig, setSavingConfig] = useState(false)

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true)
    else setLoading(true)
    try {
      const [listRes, cfgRes] = await Promise.all([listBgs(), getBgNotificationConfig()])
      if (listRes.ok && listRes.data) {
        setSummary(listRes.data.summary || {})
        setItems(Array.isArray(listRes.data.items) ? listRes.data.items : [])
        setEligibleTenders(Array.isArray(listRes.data.eligible_tenders) ? listRes.data.eligible_tenders : [])
      } else {
        toast.error(listRes.message || 'Failed to load BG Analytics')
      }
      if (cfgRes.ok && cfgRes.data) {
        setConfig({
          reminder_days: cfgRes.data.reminder_days ?? 30,
          notify_fm: Boolean(cfgRes.data.notify_fm),
          notify_md: Boolean(cfgRes.data.notify_md),
          notify_rm: Boolean(cfgRes.data.notify_rm),
        })
      }
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  // Combine recorded BG rows with WON + bg_required tenders that have not been issued yet
  // so existing database tenders appear immediately without manual re-entry.
  // Also defensively exclude LOST/CANCELLED rows in case an older backend build serves them.
  const combinedRows = useMemo(() => {
    const recorded = items.map((item) => ({ ...item, _pending: false }))
    const pending = eligibleTenders
      .filter((t) => {
        if (!t.bg_required) return false
        const status = String(t.bid_status || '').toUpperCase()
        const outcome = String(t.bid_outcome || '').toUpperCase()
        return status !== 'LOST' && status !== 'CANCELLED' && outcome !== 'LOST' && outcome !== 'CANCELLED'
      })
      .map((t) => {
        const durationMonths = t.bg_duration_months || extractBgDurationFromRemarks(t.remarks) || null
        const refStartIso = (t.po_received_date || t.start_date || '').slice(0, 10)
        const estExpiry = refStartIso && durationMonths ? addMonthsIso(refStartIso, durationMonths) : null
        return {
          id: `pending-${t.id}`,
          bid_id: t.id,
          bid_no: t.bid_no,
          gem_bid_no: t.gem_bid_no,
          bid_title: t.title,
          organization_name: t.organization_name,
          account_number: t.emd_account_number || '',
          po_number: '',
          bg_rate: t.bg_rate,
          bg_duration_months: durationMonths,
          po_received_status: t.po_received_status,
          po_received_date: t.po_received_date,
          start_date: t.start_date,
          bg_amount: suggestBgAmount(t) ? Number(suggestBgAmount(t)) : null,
          end_date: t.end_date,
          est_expiry_date: estExpiry,
          status: 'Pending Issue',
          _pending: true,
        }
      })
    return [...recorded, ...pending]
  }, [items, eligibleTenders])

  const counts = useMemo(() => {
    const pendingCount = combinedRows.filter((r) => r._pending).length
    const activeRows = combinedRows.filter((r) => !r._pending && (r.status === 'Issued' || r.status === 'Extended'))
    const activeAmount = activeRows.reduce((s, r) => s + (Number(r.bg_amount) || 0), 0)
    const upcomingCount = activeRows.filter((r) => r.is_upcoming).length
    const overdueCount = activeRows.filter((r) => r.is_overdue).length
    const beyondDeliveryCount = activeRows.filter((r) => r.extends_beyond_delivery).length
    const releasedRows = combinedRows.filter((r) => !r._pending && r.status === 'Released')
    const releasedAmount = releasedRows.reduce((s, r) => s + (Number(r.bg_amount) || 0), 0)
    const encashedRows = combinedRows.filter((r) => !r._pending && r.status === 'Encashed')
    const encashedAmount = encashedRows.reduce((s, r) => s + (Number(r.encashed_amount ?? r.bg_amount) || 0), 0)
    return {
      all: combinedRows.length,
      pending_issue: pendingCount,
      active: activeRows.length,
      activeAmount,
      upcoming: upcomingCount,
      overdue: overdueCount,
      beyond_delivery: beyondDeliveryCount,
      released: releasedRows.length,
      releasedAmount,
      encashed: encashedRows.length,
      encashedAmount,
    }
  }, [combinedRows])

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return combinedRows.filter((item) => {
      if (pill === 'pending_issue' && !item._pending) return false
      if (pill === 'active' && (item._pending || (item.status !== 'Issued' && item.status !== 'Extended'))) return false
      if (pill === 'upcoming' && (item._pending || !item.is_upcoming)) return false
      if (pill === 'overdue' && (item._pending || !item.is_overdue)) return false
      if (pill === 'beyond_delivery' && (item._pending || !item.extends_beyond_delivery)) return false
      if (pill === 'released' && (item._pending || item.status !== 'Released')) return false
      if (pill === 'encashed' && (item._pending || item.status !== 'Encashed')) return false

      if (!q) return true
      return [
        item.bg_number,
        item.issuing_bank,
        item.account_number,
        item.emd_account_number,
        item.fixed_deposit?.fd_account_number,
        item.fixed_deposit?.fd_bank_name,
        item.po_number,
        item.bid_title,
        item.bid_no,
        item.gem_bid_no,
        item.organization_name,
      ].some((v) => String(v || '').toLowerCase().includes(q))
    })
  }, [combinedRows, pill, search])

  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1)
  }, [pill, search, pageSize])

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize))
  const safePage = Math.min(currentPage, totalPages)
  const startIdx = (safePage - 1) * pageSize
  const pagedItems = useMemo(
    () => filteredItems.slice(startIdx, startIdx + pageSize),
    [filteredItems, startIdx, pageSize]
  )

  const openCreateDialog = (bidId, statusChoice = 'Issued') => {
    setSelectedBg(null)
    setInitialBidId(bidId)
    setInitialTab('details')
    setInitialStatus(statusChoice)
    setDialogOpen(true)
  }

  const openManageDialog = (item, tabChoice = 'details') => {
    setSelectedBg(item)
    setInitialBidId('')
    setInitialTab(tabChoice)
    setInitialStatus('Issued')
    setDialogOpen(true)
  }

  const handleStatusChange = (item, nextStatus) => {
    if (item._pending) {
      if (nextStatus === 'pending') return
      if (nextStatus === 'active') {
        openCreateDialog(item.bid_id, 'Issued')
        return
      }
      if (nextStatus === 'close') {
        openCreateDialog(item.bid_id, 'Released')
      }
      return
    }
    if (nextStatus === 'pending') {
      toast.info('An already issued BG cannot be reverted to Pending. Use Manage to extend, release, or encash it.')
      return
    }
    if (nextStatus === 'close') {
      openManageDialog(item, 'release')
    }
  }

  const handleExportExcel = async () => {
    if (filteredItems.length === 0) {
      toast.info('No BG records to export for this filter')
      return
    }
    setExporting(true)
    const toastId = toast.loading('Generating Excel sheet with BG Analytics data…')
    try {
      const headers = [
        'Account No.',
        'Organization / Title',
        'PO Number',
        'PO Status',
        'BID No.',
        'BG Number',
        'Issuing Bank',
        'BG Rate (%)',
        'Duration (Months)',
        'BG Amount (INR)',
        'BG Issue Date',
        'Expiry Date',
        'Claim End Date',
        'Expected Recovery Date',
        'BG Status',
        'FD Account No.',
        'FD Bank',
        'FD Amount (INR)',
        'FD Interest Rate (%)',
        'FD Start Date',
        'FD Maturity Date',
        'FD Maturity Amount (INR)',
        'FD Auto-Renew',
        'FD Status',
        'FD Closed Date',
        'FD Remarks',
      ]
      const rows = filteredItems.map((item) => {
        const ratePct = normalizeBgRatePct(item.bg_rate)
        const acctNo = item.account_number || item.emd_account_number || ''
        const fd = item.fixed_deposit
        return [
          acctNo,
          item.organization_name || item.bid_title || '',
          item.po_number || '',
          item.po_received_status || '',
          item.gem_bid_no || item.bid_no || 'Tender',
          item._pending ? 'Not issued yet' : (item.bg_number || ''),
          item._pending ? '' : (item.issuing_bank || ''),
          item._pending && ratePct > 0 ? ratePct : '',
          item.bg_duration_months ?? '',
          item.bg_amount != null ? Number(item.bg_amount) : '',
          item._pending ? '' : (item.issue_date ? formatDate(item.issue_date) : ''),
          item._pending ? (item.est_expiry_date ? formatDate(item.est_expiry_date) : '') : (item.expiry_date ? formatDate(item.expiry_date) : ''),
          item._pending ? '' : (item.claim_end_date ? formatDate(item.claim_end_date) : ''),
          item._pending ? '' : (item.expected_recovery_date ? formatDate(item.expected_recovery_date) : ''),
          item._pending ? 'Pending' : (item.status === 'Issued' || item.status === 'Extended' ? 'Active' : item.status),
          fd?.fd_account_number || '',
          fd?.fd_bank_name || '',
          fd?.fd_amount != null ? Number(fd.fd_amount) : '',
          fd?.fd_interest_rate != null ? Number(fd.fd_interest_rate) : '',
          fd?.fd_start_date ? formatDate(fd.fd_start_date) : '',
          fd?.fd_maturity_date ? formatDate(fd.fd_maturity_date) : '',
          fd?.fd_maturity_amount != null ? Number(fd.fd_maturity_amount) : '',
          fd ? (fd.fd_auto_renew ? 'Yes' : 'No') : '',
          fd?.fd_status || '',
          fd?.fd_closed_date ? formatDate(fd.fd_closed_date) : '',
          fd?.fd_remarks || '',
        ]
      })
      const stamp = new Date().toISOString().slice(0, 10)
      const filename = `BG_Analytics_${pill}_${stamp}.xlsx`
      await downloadExcel({
        sheetName: 'BG Analytics',
        headers,
        rows,
        filename,
      })
      toast.dismiss(toastId)
      setExportResult({ count: rows.length, filename })
    } catch {
      toast.error('Failed to export BG Analytics Excel sheet', { id: toastId })
    } finally {
      setExporting(false)
    }
  }

  const handleSaveConfig = async (e) => {
    e.preventDefault()
    const days = Number(config.reminder_days)
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      toast.error('Reminder days must be a whole number between 1 and 365')
      return
    }
    setSavingConfig(true)
    try {
      const res = await updateBgNotificationConfig({
        reminder_days: days,
        notify_fm: config.notify_fm,
        notify_md: config.notify_md,
        notify_rm: config.notify_rm,
      })
      if (!res.ok) {
        toast.error(res.message || 'Failed to update notification settings')
        return
      }
      toast.success(`BG reminder window saved (${days} days)`)
      await loadData(true)
    } finally {
      setSavingConfig(false)
    }
  }

  return (
    <div className="space-y-6 p-4 md:p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <Landmark className="size-5 text-primary" />
            BG Analytics
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Track post-award Bank Guarantees, claim periods, recovery dates, extensions, releases, and encashments (one BG per tender).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowConfig((v) => !v)} className="gap-1.5 text-xs">
            <Bell className="size-3.5" />
            Alerts ({summary.reminder_days ?? 30}d)
          </Button>
          <Button variant="outline" size="sm" onClick={() => loadData(true)} disabled={refreshing} className="gap-1.5 text-xs">
            <RefreshCw className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button
            size="sm"
            onClick={handleExportExcel}
            disabled={exporting || filteredItems.length === 0}
            className="gap-1.5 text-xs"
          >
            <Download className="size-3.5" />
            {exporting ? 'Exporting…' : 'Export Excel'}
          </Button>
        </div>
      </div>

      {/* Notification Configuration Panel */}
      {showConfig && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm flex items-center gap-2">
              <Bell className="size-4 text-primary" />
              BG Notification Configuration
            </CardTitle>
            <CardDescription className="text-xs">
              Used by the scheduled alert job to warn FM, MD, and RM before a BG claim deadline expires (30 days).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveConfig} className="flex flex-col md:flex-row md:items-end gap-4">
              <div className="space-y-1.5 w-full md:w-48">
                <Label className="text-xs">Reminder Window (days)</Label>
                <Input
                  type="number"
                  min="1"
                  max="365"
                  value={config.reminder_days}
                  onChange={(e) => setConfig((p) => ({ ...p, reminder_days: e.target.value }))}
                  required
                />
              </div>
              <div className="flex flex-wrap items-center gap-5 pb-1.5">
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <Switch
                    checked={config.notify_fm}
                    onCheckedChange={(v) => setConfig((p) => ({ ...p, notify_fm: v }))}
                  />
                  Notify FM
                </label>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <Switch
                    checked={config.notify_md}
                    onCheckedChange={(v) => setConfig((p) => ({ ...p, notify_md: v }))}
                  />
                  Notify MD
                </label>
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <Switch
                    checked={config.notify_rm}
                    onCheckedChange={(v) => setConfig((p) => ({ ...p, notify_rm: v }))}
                  />
                  Notify RM
                </label>
              </div>
              <Button type="submit" size="sm" disabled={savingConfig} className="gap-1.5 text-xs md:ml-auto">
                <Save className="size-3.5" />
                Save Config
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <Card
          className={`cursor-pointer transition-all hover:border-indigo-400/60 ${pill === 'pending_issue' ? 'border-indigo-500/60 ring-2 ring-indigo-500/20' : ''}`}
          onClick={() => setPill('pending_issue')}
        >
          <CardContent className="p-4">
            <div className="text-[11px] font-medium text-muted-foreground flex items-center justify-between">
              Pending Issue <Clock className="size-3.5 text-indigo-500" />
            </div>
            <div className="text-lg font-bold mt-1 text-indigo-600 dark:text-indigo-400">{counts.pending_issue}</div>
            <div className="text-[11px] text-muted-foreground">WON &amp; BG required</div>
          </CardContent>
        </Card>
        <Card
          className={`cursor-pointer transition-all hover:border-primary/40 ${pill === 'active' ? 'border-primary/60 ring-2 ring-primary/20' : ''}`}
          onClick={() => setPill('active')}
        >
          <CardContent className="p-4">
            <div className="text-[11px] font-medium text-muted-foreground flex items-center justify-between">
              Active BG Amount <Landmark className="size-3.5 text-primary" />
            </div>
            <div className="text-lg font-bold mt-1">{fmtMoney(counts.activeAmount)}</div>
            <div className="text-[11px] text-muted-foreground">{counts.active} active record(s)</div>
          </CardContent>
        </Card>
        <Card
          className={`cursor-pointer transition-all hover:border-amber-400/60 ${pill === 'upcoming' ? 'border-amber-500/60 ring-2 ring-amber-500/20' : ''}`}
          onClick={() => setPill('upcoming')}
        >
          <CardContent className="p-4">
            <div className="text-[11px] font-medium text-muted-foreground flex items-center justify-between">
              Upcoming Deadlines <Clock className="size-3.5 text-amber-500" />
            </div>
            <div className="text-lg font-bold mt-1 text-amber-600 dark:text-amber-400">{counts.upcoming}</div>
            <div className="text-[11px] text-muted-foreground">Within {summary.reminder_days ?? config.reminder_days ?? 30} days</div>
          </CardContent>
        </Card>
        <Card
          className={`cursor-pointer transition-all hover:border-rose-400/60 ${pill === 'overdue' ? 'border-rose-500/60 ring-2 ring-rose-500/20' : ''}`}
          onClick={() => setPill('overdue')}
        >
          <CardContent className="p-4">
            <div className="text-[11px] font-medium text-muted-foreground flex items-center justify-between">
              Overdue BGs <AlertTriangle className="size-3.5 text-rose-500" />
            </div>
            <div className="text-lg font-bold mt-1 text-rose-600 dark:text-rose-400">{counts.overdue}</div>
            <div className="text-[11px] text-muted-foreground">Claim date passed</div>
          </CardContent>
        </Card>
        <Card
          className={`cursor-pointer transition-all hover:border-emerald-400/60 ${pill === 'released' ? 'border-emerald-500/60 ring-2 ring-emerald-500/20' : ''}`}
          onClick={() => setPill('released')}
        >
          <CardContent className="p-4">
            <div className="text-[11px] font-medium text-muted-foreground flex items-center justify-between">
              Released <CheckCircle2 className="size-3.5 text-emerald-500" />
            </div>
            <div className="text-lg font-bold mt-1 text-emerald-600 dark:text-emerald-400">{counts.released}</div>
            <div className="text-[11px] text-muted-foreground">{fmtMoney(counts.releasedAmount)}</div>
          </CardContent>
        </Card>
        <Card
          className={`cursor-pointer transition-all hover:border-rose-400/60 ${pill === 'encashed' ? 'border-rose-500/60 ring-2 ring-rose-500/20' : ''}`}
          onClick={() => setPill('encashed')}
        >
          <CardContent className="p-4">
            <div className="text-[11px] font-medium text-muted-foreground flex items-center justify-between">
              Encashed <Ban className="size-3.5 text-rose-500" />
            </div>
            <div className="text-lg font-bold mt-1 text-rose-600 dark:text-rose-400">{counts.encashed}</div>
            <div className="text-[11px] text-muted-foreground">{fmtMoney(counts.encashedAmount)}</div>
          </CardContent>
        </Card>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {FILTER_PILLS.map((p) => {
            const count = counts[p.id] ?? 0
            return (
              <Button
                key={p.id}
                type="button"
                size="sm"
                variant={pill === p.id ? 'default' : 'outline'}
                className="h-7 text-xs"
                onClick={() => setPill(p.id)}
              >
                {p.label}
                <span className={`ml-1 ${pill === p.id ? 'opacity-85' : 'text-muted-foreground'}`}>
                  ({count})
                </span>
              </Button>
            )
          })}
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="size-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search BG, bank, tender..."
            className="h-8 pl-8 pr-7 text-xs"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Records Table */}
      <Card>
        <CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs whitespace-nowrap">Account No.</TableHead>
                <TableHead className="text-xs whitespace-nowrap">PO Number</TableHead>
                <TableHead className="text-xs whitespace-nowrap">BID No.</TableHead>
                <TableHead className="text-xs text-right whitespace-nowrap">BG Amount</TableHead>
                <TableHead className="text-xs whitespace-nowrap">BG Issue Date</TableHead>
                <TableHead className="text-xs whitespace-nowrap">Expiry Date</TableHead>
                <TableHead className="text-xs whitespace-nowrap">FD Account</TableHead>
                <TableHead className="text-xs whitespace-nowrap">BG Status</TableHead>
                <TableHead className="text-xs text-right whitespace-nowrap">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center text-xs text-muted-foreground py-10">
                    Loading BG records...
                  </TableCell>
                </TableRow>
              ) : pagedItems.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center text-xs text-muted-foreground py-10 space-y-2">
                    <div>No BG records match the current filter.</div>
                    {(pill !== 'all' || search) && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => { setPill('all'); setSearch('') }}
                      >
                        Clear filters
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                pagedItems.map((item) => {
                  const poReceived = item.po_received_status === 'PO Received'
                  const acctNo = item.account_number || item.emd_account_number || ''
                  if (item._pending) {
                    const ratePct = normalizeBgRatePct(item.bg_rate)
                    return (
                      <TableRow key={item.id} className="hover:bg-muted/30">
                        <TableCell className="text-xs max-w-[200px]">
                          <div className="font-medium truncate">{acctNo || '—'}</div>
                          <div className="text-[11px] text-muted-foreground truncate">{item.organization_name || item.bid_title}</div>
                        </TableCell>
                        <TableCell className="text-xs whitespace-nowrap">
                          {item.po_number ? (
                            <div className="font-medium">{item.po_number}</div>
                          ) : poReceived ? (
                            <span className="inline-block text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800 rounded px-1.5 py-0.5">
                              PO Received
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                          {poReceived && item.po_received_date && (
                            <div className="text-[10px] text-muted-foreground mt-0.5">{formatDate(item.po_received_date)}</div>
                          )}
                        </TableCell>
                        <TableCell className="text-xs whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => navigate(`/dashboard/tenders/${item.bid_id}`)}
                            className="font-medium text-left hover:text-primary inline-flex items-center gap-1 cursor-pointer"
                          >
                            {item.gem_bid_no || item.bid_no || 'Tender'}
                            <ExternalLink className="size-3 shrink-0 opacity-60" />
                          </button>
                          <div className="text-[11px] text-muted-foreground">
                            {ratePct > 0 ? `Rate: ${ratePct}%` : '—'}
                            {item.bg_duration_months ? ` • ${item.bg_duration_months} mo` : ''}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-right font-medium whitespace-nowrap text-muted-foreground">
                          {item.bg_amount ? `~${fmtMoney(item.bg_amount)}` : '—'}
                        </TableCell>
                        <TableCell className="text-xs whitespace-nowrap text-muted-foreground">—</TableCell>
                        <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                          {item.est_expiry_date ? (
                            <div>
                              <div>Est: {formatDate(item.est_expiry_date)}</div>
                              <div className="text-[10px]">
                                from {item.po_received_date ? 'PO date' : 'start'} + {item.bg_duration_months}m
                              </div>
                            </div>
                          ) : (
                            <span>—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-xs whitespace-nowrap text-muted-foreground">—</TableCell>
                        <TableCell className="text-xs whitespace-nowrap">
                          <select
                            aria-label={`BG status for ${item.gem_bid_no || item.bid_no || 'tender'}`}
                            value="pending"
                            onChange={(e) => handleStatusChange(item, e.target.value)}
                            className="h-7 rounded-md border border-indigo-300 bg-indigo-50 px-2 text-[11px] font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/30 dark:text-indigo-400 cursor-pointer"
                          >
                            <option value="pending">Pending</option>
                            <option value="active">Active</option>
                            <option value="close">Close</option>
                          </select>
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button
                            size="sm"
                            className="h-7 text-xs gap-1"
                            onClick={() => openCreateDialog(item.bid_id, 'Issued')}
                          >
                            <Plus className="size-3" />
                            Issue BG
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  }

                  const cfg = BG_STATUS_CONFIG[item.status] || BG_STATUS_CONFIG.Issued
                  const isRecordActive = item.status === 'Issued' || item.status === 'Extended'
                  return (
                    <TableRow key={item.id} className="hover:bg-muted/30">
                      <TableCell className="text-xs max-w-[200px]">
                        <div className="font-medium truncate">{acctNo || '—'}</div>
                        <div className="text-[11px] text-muted-foreground truncate">{item.organization_name || item.bid_title}</div>
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {item.po_number ? (
                          <div className="font-medium">{item.po_number}</div>
                        ) : poReceived ? (
                          <span className="inline-block text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800 rounded px-1.5 py-0.5">
                            PO Received
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                        {poReceived && item.po_received_date && (
                          <div className="text-[10px] text-muted-foreground mt-0.5">{formatDate(item.po_received_date)}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => navigate(`/dashboard/tenders/${item.bid_id}`)}
                          className="font-medium text-left hover:text-primary inline-flex items-center gap-1 cursor-pointer"
                        >
                          {item.gem_bid_no || item.bid_no || 'Tender'}
                          <ExternalLink className="size-3 shrink-0 opacity-60" />
                        </button>
                        <div className="text-[11px] text-muted-foreground">{item.bg_number} • {item.issuing_bank}</div>
                      </TableCell>
                      <TableCell className="text-xs text-right font-semibold whitespace-nowrap">
                        {fmtMoney(item.bg_amount)}
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">{formatDate(item.issue_date)}</TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        <div>{formatDate(item.expiry_date)}</div>
                        <div className="flex flex-wrap gap-1 mt-0.5">
                          <span className="text-[10px] text-muted-foreground">
                            Claim: {formatDate(item.claim_end_date)}
                          </span>
                          {item.is_overdue && (
                            <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                              Overdue ({Math.abs(item.days_until_claim_end)}d)
                            </span>
                          )}
                          {item.is_upcoming && !item.is_overdue && (
                            <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                              {item.days_until_claim_end}d left
                            </span>
                          )}
                          {item.extends_beyond_delivery && (
                            <span className="text-[10px] text-indigo-600 dark:text-indigo-400">
                              +{item.extra_days_beyond_delivery}d post-delivery
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {item.fixed_deposit ? (
                          <div>
                            <div className="font-medium">{item.fixed_deposit.fd_account_number || 'FD Linked'}</div>
                            <div className="text-[10px] text-muted-foreground">
                              {item.fixed_deposit.fd_amount != null ? fmtMoney(item.fixed_deposit.fd_amount) : ''}
                              {item.fixed_deposit.fd_amount != null && item.fixed_deposit.fd_maturity_date ? ' • ' : ''}
                              {item.fixed_deposit.fd_maturity_date ? `Mat: ${formatDate(item.fixed_deposit.fd_maturity_date)}` : ''}
                            </div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {isRecordActive ? (
                          <select
                            aria-label={`BG status for ${item.bg_number}`}
                            value="active"
                            onChange={(e) => handleStatusChange(item, e.target.value)}
                            className="h-7 rounded-md border border-blue-300 bg-blue-50 px-2 text-[11px] font-semibold text-blue-700 dark:border-blue-800 dark:bg-blue-950/30 dark:text-blue-400 cursor-pointer"
                          >
                            <option value="active">Active ({item.status})</option>
                            <option value="pending">Pending</option>
                            <option value="close">Close</option>
                          </select>
                        ) : (
                          <Badge variant="outline" className={`text-[10px] font-semibold ${cfg.color}`}>
                            <span className={`size-1.5 rounded-full mr-1.5 ${cfg.dot}`} />
                            {item.status === 'Released' ? 'Closed (Released)' : cfg.label}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() => openManageDialog(item, 'fd')}
                          >
                            {item.fixed_deposit ? 'FD' : '+ FD'}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() => openManageDialog(item, 'details')}
                          >
                            Manage
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>

          {/* Pagination Bar */}
          {!loading && filteredItems.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-border px-4 py-3 text-xs">
              <div className="flex items-center gap-3 text-muted-foreground">
                <span>
                  Showing <strong className="text-foreground">{startIdx + 1}</strong>–<strong className="text-foreground">{Math.min(startIdx + pageSize, filteredItems.length)}</strong> of <strong className="text-foreground">{filteredItems.length}</strong>
                </span>
                <div className="flex items-center gap-1.5">
                  <label htmlFor="bg-page-size" className="text-[11px]">Rows:</label>
                  <select
                    id="bg-page-size"
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    className="h-7 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                  >
                    {[10, 25, 50].map((size) => (
                      <option key={size} value={size}>{size}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs gap-1"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="size-3.5" />
                  Prev
                </Button>
                <span className="text-[11px] text-muted-foreground px-1">
                  Page <strong className="text-foreground">{safePage}</strong> of <strong className="text-foreground">{totalPages}</strong>
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs gap-1"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                >
                  Next
                  <ChevronRight className="size-3.5" />
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <BgDetailsDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        bg={selectedBg}
        eligibleTenders={eligibleTenders}
        initialBidId={initialBidId}
        initialTab={initialTab}
        initialStatus={initialStatus}
        onSaved={() => loadData(true)}
      />

      {exportResult && (
        <ExportSuccessDialog
          result={exportResult}
          onClose={() => setExportResult(null)}
        />
      )}
    </div>
  )
}
