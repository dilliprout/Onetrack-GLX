import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  Loader2, Clock, User, CheckCircle2, PlayCircle, RotateCcw, X,
  GitMerge, Users, Unlink, Image as ImageIcon, Search, CornerDownRight,
  Plus, Trash2, ChevronDown, ImagePlus,
} from 'lucide-react'

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { FieldMemoryInput } from '@/components/ui/field-memory-input'
import {
  getTicket, getTicketHistory, listAllTickets, mergeTicket, unlinkTicket, updateTicketStatus,
  addTicketSubtask, deleteTicketSubtask,
} from '../../services/tickets'
import { apiFetch, tokenStorage } from '../../services/auth'
import { TICKET_CATEGORIES, categoryColor, TICKET_STATUS_LABELS, TICKET_STATUS_CLASSES } from '../../lib/ticketCategories'

const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

function formatWhen(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  return `${d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} · ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}`
}

// Fetches an authenticated ticket image URL as an object URL so lightbox &
// thumbnail previews work cleanly inside the detail modal.
function useTicketImageBlob(imageUrl) {
  const [objectUrl, setObjectUrl] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
    if (!imageUrl) { setObjectUrl(null); return undefined }
    let createdUrl = null
    let cancelled = false
    apiFetch(imageUrl).then(async (res) => {
      if (cancelled) return
      if (!res.ok) { setFailed(true); return }
      const blob = await res.blob()
      createdUrl = URL.createObjectURL(blob)
      setObjectUrl(createdUrl)
    }).catch(() => { if (!cancelled) setFailed(true) })
    return () => {
      cancelled = true
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [imageUrl])

  return { objectUrl, failed }
}

function LinkedImageButton({ imageUrl, onPreview }) {
  const { objectUrl, failed } = useTicketImageBlob(imageUrl)
  if (!imageUrl) return null
  return (
    <button
      type="button"
      disabled={!objectUrl}
      onClick={() => objectUrl && onPreview(objectUrl)}
      className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline disabled:opacity-50"
      title={failed ? 'Image missing on server' : 'View screenshot'}
    >
      <ImageIcon className="size-3" /> {failed ? 'Missing' : 'Screenshot'}
    </button>
  )
}

function SubticketThumbnail({ imageUrl, onPreview }) {
  const { objectUrl, failed } = useTicketImageBlob(imageUrl)
  if (!imageUrl) return null
  return (
    <button
      type="button"
      disabled={!objectUrl}
      onClick={() => objectUrl && onPreview(objectUrl)}
      className="block rounded-lg border border-border overflow-hidden hover:opacity-90 transition-opacity disabled:opacity-50"
    >
      {objectUrl ? (
        <img src={objectUrl} alt="Sub-ticket screenshot" className="max-h-36 w-auto" />
      ) : failed ? (
        <div className="h-16 w-32 flex items-center justify-center bg-muted/40 px-2 text-center text-[11px] text-muted-foreground">
          Image missing
        </div>
      ) : (
        <div className="h-16 w-32 flex items-center justify-center bg-muted/40">
          <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
        </div>
      )}
    </button>
  )
}

/**
 * TicketDetailDialog — shared by Feedback ("My Tickets", read-only) and
 * Tickets (Super Admin triage with Merge/Unlink & One-Click Resolve Sync).
 */
export function TicketDetailDialog({ open, onOpenChange, ticketId, canManage = false, onChanged }) {
  const [activeTicketId, setActiveTicketId] = useState(ticketId)
  const [ticket, setTicket] = useState(null)
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [note, setNote] = useState('')
  const [changingTo, setChangingTo] = useState(null)
  const [lightboxUrl, setLightboxUrl] = useState(null)

  const [showMergePicker, setShowMergePicker] = useState(false)
  const [mergeCandidates, setMergeCandidates] = useState([])
  const [loadingCandidates, setLoadingCandidates] = useState(false)
  const [mergeSearch, setMergeSearch] = useState('')
  const [selectedTargetId, setSelectedTargetId] = useState('')
  const [merging, setMerging] = useState(false)
  const [unlinkingId, setUnlinkingId] = useState('')

  const [showSubticketForm, setShowSubticketForm] = useState(false)
  const [subCategory, setSubCategory] = useState('')
  const [subCustomCategory, setSubCustomCategory] = useState('')
  const [subDescription, setSubDescription] = useState('')
  const [subImageFile, setSubImageFile] = useState(null)
  const [subImagePreviewUrl, setSubImagePreviewUrl] = useState(null)
  const [subErrors, setSubErrors] = useState({})
  const [addingSubtask, setAddingSubtask] = useState(false)
  const [busySubtaskId, setBusySubtaskId] = useState('')
  const subFileInputRef = useRef(null)
  const currentUser = tokenStorage.getUser()

  const clearSubImage = useCallback(() => {
    setSubImageFile(null)
    setSubImagePreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })
    setSubErrors((e) => ({ ...e, image: undefined }))
    if (subFileInputRef.current) subFileInputRef.current.value = ''
  }, [])

  const resetSubticketForm = useCallback(() => {
    setShowSubticketForm(false)
    setSubCategory('')
    setSubCustomCategory('')
    setSubDescription('')
    setSubErrors({})
    clearSubImage()
  }, [clearSubImage])

  function validateAndSetSubImage(file) {
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setSubErrors((e) => ({ ...e, image: 'Only JPEG, PNG, or WebP images are allowed' }))
      return
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setSubErrors((e) => ({ ...e, image: 'Image must be under 5 MB' }))
      return
    }
    setSubErrors((e) => ({ ...e, image: undefined }))
    setSubImageFile(file)
    setSubImagePreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return URL.createObjectURL(file)
    })
  }

  useEffect(() => {
    setActiveTicketId(ticketId)
  }, [ticketId, open])

  const load = useCallback(() => {
    if (!open || !activeTicketId) return
    setLoading(true)
    Promise.all([getTicket(activeTicketId), getTicketHistory(activeTicketId)]).then(([t, h]) => {
      if (t.ok) setTicket(t.data)
      if (h.ok) setHistory(h.data || [])
      setLoading(false)
    })
  }, [open, activeTicketId])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!open) {
      setNote('')
      setShowMergePicker(false)
      setMergeSearch('')
      setSelectedTargetId('')
      setLightboxUrl(null)
      resetSubticketForm()
    }
  }, [open, resetSubticketForm])

  const { objectUrl: primaryImageUrl, failed: primaryImageFailed } = useTicketImageBlob(ticket?.image_url)

  const openMergePicker = async () => {
    setShowMergePicker(true)
    setSelectedTargetId('')
    setMergeSearch('')
    setLoadingCandidates(true)
    try {
      const res = await listAllTickets({ limit: 100 })
      if (res.ok) {
        const currentCat = ticket?.category
        const candidates = (res.data || [])
          .filter((t) => t.id !== ticket?.id)
          .sort((a, b) => {
            const aMatch = a.category === currentCat ? 0 : 1
            const bMatch = b.category === currentCat ? 0 : 1
            if (aMatch !== bMatch) return aMatch - bMatch
            const aOpen = a.status !== 'RESOLVED' ? 0 : 1
            const bOpen = b.status !== 'RESOLVED' ? 0 : 1
            return aOpen - bOpen
          })
        setMergeCandidates(candidates)
      }
    } finally {
      setLoadingCandidates(false)
    }
  }

  const filteredCandidates = useMemo(() => {
    const q = mergeSearch.trim().toLowerCase()
    if (!q) return mergeCandidates
    return mergeCandidates.filter((c) => {
      const cat = c.category === 'Other' ? (c.custom_category || 'Other') : c.category
      const reporter = c.reporter?.full_name || c.reporter?.username || ''
      return (
        c.description.toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q) ||
        reporter.toLowerCase().includes(q)
      )
    })
  }, [mergeCandidates, mergeSearch])

  async function handleConfirmMerge() {
    if (!selectedTargetId || !ticket) return
    setMerging(true)
    try {
      const res = await mergeTicket(ticket.id, selectedTargetId)
      if (res.ok) {
        toast.success('Merged into primary complaint')
        setShowMergePicker(false)
        setActiveTicketId(selectedTargetId)
        onChanged?.()
      } else {
        toast.error(res.error?.message || res.message || 'Could not merge ticket')
      }
    } catch {
      toast.error('Network error while merging')
    } finally {
      setMerging(false)
    }
  }

  async function handleUnlink(childId) {
    setUnlinkingId(childId)
    try {
      const res = await unlinkTicket(childId)
      if (res.ok) {
        toast.success('Report unlinked into its own ticket')
        load()
        onChanged?.()
      } else {
        toast.error(res.error?.message || res.message || 'Could not unlink report')
      }
    } catch {
      toast.error('Network error while unlinking')
    } finally {
      setUnlinkingId('')
    }
  }

  async function handleStatusChange(status) {
    if (!activeTicketId) return
    setChangingTo(status)
    try {
      const res = await updateTicketStatus(activeTicketId, status, note.trim() || undefined)
      if (res.ok) {
        const count = 1 + (ticket?.linked_count || 0)
        toast.success(
          status === 'RESOLVED' && count > 1
            ? `Marked Resolved — synced & notified all ${count} affected users`
            : `Marked ${TICKET_STATUS_LABELS[status]}`
        )
        setNote('')
        load()
        onChanged?.()
      } else {
        toast.error(res.error?.message || res.message || 'Failed to update ticket')
      }
    } catch {
      toast.error('Network error')
    } finally {
      setChangingTo(null)
    }
  }

  const openSubticketForm = () => {
    setSubCategory(ticket?.category || '')
    setSubCustomCategory(ticket?.category === 'Other' ? (ticket?.custom_category || '') : '')
    setSubDescription('')
    setSubErrors({})
    clearSubImage()
    setShowSubticketForm(true)
  }

  const handleAddSubtask = async (e) => {
    e.preventDefault()
    if (!ticket) return
    const nextErrors = {}
    if (!subCategory) nextErrors.category = 'Choose a category'
    if (subCategory === 'Other' && !subCustomCategory.trim()) nextErrors.customCategory = 'Describe the category'
    if (!subDescription.trim()) nextErrors.description = 'Tell us what happened'
    if (Object.keys(nextErrors).length > 0) {
      setSubErrors(nextErrors)
      return
    }
    setAddingSubtask(true)
    try {
      const res = await addTicketSubtask(ticket.id, {
        category: subCategory,
        custom_category: subCategory === 'Other' ? subCustomCategory.trim() : undefined,
        description: subDescription.trim(),
        image: subImageFile,
      })
      if (res.ok && res.data) {
        setTicket((prev) => {
          if (!prev) return prev
          const nextSubs = [...(prev.subtasks || []), res.data]
          return { ...prev, subtasks: nextSubs, subtask_count: nextSubs.length }
        })
        resetSubticketForm()
        toast.success('Sub-ticket added')
        onChanged?.()
      } else {
        toast.error(res.error?.message || res.message || 'Could not add sub-ticket')
      }
    } catch {
      toast.error('Network error while adding sub-ticket')
    } finally {
      setAddingSubtask(false)
    }
  }

  const handleDeleteSubtask = async (stId) => {
    if (!ticket) return
    setBusySubtaskId(stId)
    try {
      const res = await deleteTicketSubtask(ticket.id, stId)
      if (res.ok) {
        setTicket((prev) => {
          if (!prev) return prev
          const nextSubs = (prev.subtasks || []).filter((item) => item.id !== stId)
          return { ...prev, subtasks: nextSubs, subtask_count: nextSubs.length }
        })
        toast.success('Sub-ticket removed')
        onChanged?.()
      } else {
        toast.error(res.error?.message || res.message || 'Could not delete sub-ticket')
      }
    } catch {
      toast.error('Network error while deleting sub-ticket')
    } finally {
      setBusySubtaskId('')
    }
  }

  const chip = ticket ? categoryColor(ticket.category === 'Other' ? (ticket.custom_category || 'Other') : ticket.category) : null
  const displayCategory = ticket ? (ticket.category === 'Other' ? (ticket.custom_category || 'Other') : ticket.category) : ''
  const totalReports = ticket ? 1 + (ticket.linked_count || 0) : 1
  const linkedReports = Array.isArray(ticket?.linked_reports) ? ticket.linked_reports : []
  const subtasks = Array.isArray(ticket?.subtasks) ? ticket.subtasks : []

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-5 pt-5 pb-4 border-b border-border">
          <div className="flex items-start justify-between gap-3 pr-6 flex-wrap">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <DialogTitle>{totalReports > 1 ? 'Primary Complaint' : 'Feedback Ticket'}</DialogTitle>
                {totalReports > 1 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 text-blue-800 border border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-900 px-2.5 py-0.5 text-[11px] font-bold">
                    <Users className="size-3" /> {totalReports} Linked Reports
                  </span>
                )}
              </div>
              <DialogDescription className="mt-0.5">
                {totalReports > 1
                  ? 'All linked reporters stay synced on one resolution workflow.'
                  : 'What was reported, and what\'s happened since.'}
              </DialogDescription>
            </div>
            {canManage && ticket && !ticket.parent_ticket_id && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => (showMergePicker ? setShowMergePicker(false) : openMergePicker())}
                className="h-8 text-xs gap-1.5 shrink-0"
              >
                <GitMerge className="size-3.5" />
                {showMergePicker ? 'Cancel Merge' : 'Merge into Another Ticket'}
              </Button>
            )}
          </div>
        </DialogHeader>

        {loading || !ticket ? (
          <div className="p-10 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
            <Loader2 className="size-5 animate-spin text-primary" />
            Loading…
          </div>
        ) : (
          <div className="max-h-[75vh] overflow-y-auto">
            {showMergePicker && canManage && (
              <div className="px-5 py-4 border-b border-border bg-violet-50/60 dark:bg-violet-950/20 space-y-3" data-testid="ticket-merge-picker">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-violet-900 dark:text-violet-300">
                    Select the Primary Complaint to merge this report into
                  </span>
                  <span className="text-[11px] text-muted-foreground">Same-category tickets shown first</span>
                </div>
                <div className="relative">
                  <Search className="size-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={mergeSearch}
                    onChange={(e) => setMergeSearch(e.target.value)}
                    placeholder="Search complaints by description, reporter, or category…"
                    className="pl-8 h-8 text-xs bg-background"
                  />
                </div>
                <div className="max-h-48 overflow-y-auto rounded-lg border border-border bg-background divide-y divide-border">
                  {loadingCandidates ? (
                    <div className="p-4 text-center text-xs text-muted-foreground flex items-center justify-center gap-1.5">
                      <Loader2 className="size-3.5 animate-spin" /> Loading tickets…
                    </div>
                  ) : filteredCandidates.length === 0 ? (
                    <p className="p-4 text-center text-xs text-muted-foreground">No matching primary tickets found.</p>
                  ) : (
                    filteredCandidates.map((c) => {
                      const cat = c.category === 'Other' ? (c.custom_category || 'Other') : c.category
                      const chosen = selectedTargetId === c.id
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedTargetId(c.id)}
                          className={`w-full text-left px-3 py-2 text-xs transition-colors flex items-start justify-between gap-2 ${
                            chosen ? 'bg-violet-100/80 dark:bg-violet-950/60' : 'hover:bg-muted/40'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-semibold text-foreground">{c.reporter?.full_name || c.reporter?.username}</span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground">{cat}</span>
                              {c.linked_count > 0 && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-semibold">
                                  {1 + c.linked_count} reports
                                </span>
                              )}
                            </div>
                            <p className="text-muted-foreground truncate mt-0.5">{c.description}</p>
                          </div>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${TICKET_STATUS_CLASSES[c.status]}`}>
                            {TICKET_STATUS_LABELS[c.status] || c.status}
                          </span>
                        </button>
                      )
                    })
                  )}
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => setShowMergePicker(false)} className="h-7 text-xs">
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!selectedTargetId || merging}
                    onClick={handleConfirmMerge}
                    className="h-7 text-xs gap-1"
                  >
                    {merging ? <Loader2 className="size-3 animate-spin" /> : <GitMerge className="size-3" />}
                    Confirm Merge
                  </Button>
                </div>
              </div>
            )}

            {ticket.parent_ticket_id && (
              <div className="px-5 py-2.5 bg-blue-50/70 dark:bg-blue-950/30 border-b border-blue-200 dark:border-blue-900 flex items-center justify-between gap-2 text-xs text-blue-900 dark:text-blue-200">
                <span>This report is grouped into a primary complaint and stays synced with it.</span>
                {canManage && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setActiveTicketId(ticket.parent_ticket_id)}
                    className="h-6 text-[11px]"
                  >
                    Open Primary Complaint
                  </Button>
                )}
              </div>
            )}

            <div className="px-5 py-4 space-y-3 border-b border-border">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${chip.bg} ${chip.text} ${chip.border}`}>
                  {displayCategory}
                </span>
                <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${TICKET_STATUS_CLASSES[ticket.status]}`}>
                  {TICKET_STATUS_LABELS[ticket.status] || ticket.status}
                </span>
              </div>
              <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{ticket.description}</p>
              {ticket.image_url && (
                <button
                  type="button"
                  onClick={() => primaryImageUrl && setLightboxUrl(primaryImageUrl)}
                  className="block rounded-lg border border-border overflow-hidden hover:opacity-90 transition-opacity"
                >
                  {primaryImageUrl ? (
                    <img src={primaryImageUrl} alt="Attached screenshot" className="max-h-48 w-auto" />
                  ) : primaryImageFailed ? (
                    <div className="h-24 w-40 flex items-center justify-center bg-muted/40 px-2 text-center text-[11px] text-muted-foreground">
                      Image file is missing on the server
                    </div>
                  ) : (
                    <div className="h-24 w-40 flex items-center justify-center bg-muted/40">
                      <Loader2 className="size-4 animate-spin text-muted-foreground" />
                    </div>
                  )}
                </button>
              )}
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <User className="size-3.5" />
                <span className="font-medium text-foreground">{ticket.reporter?.full_name || ticket.reporter?.username || 'Unknown'}</span>
                <span>· {formatWhen(ticket.created_at)}</span>
              </div>
            </div>

            {linkedReports.length > 0 && (
              <div className="px-5 py-4 space-y-2.5 border-b border-border bg-muted/10" data-testid="linked-reports-section">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">
                  Affected Users &amp; Linked Reports ({totalReports})
                </span>
                <div className="border border-border rounded-lg divide-y divide-border bg-background overflow-hidden text-xs">
                  <div className="px-3 py-2.5 flex items-start justify-between gap-2 bg-violet-50/40 dark:bg-violet-950/20">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-bold text-foreground">#1 {ticket.reporter?.full_name || ticket.reporter?.username}</span>
                        <span className="text-[10px] font-bold text-violet-700 dark:text-violet-300">(Original)</span>
                        <span className="text-[10px] text-muted-foreground">{formatWhen(ticket.created_at)}</span>
                      </div>
                      <p className="text-muted-foreground mt-0.5 whitespace-pre-wrap">{ticket.description}</p>
                    </div>
                    {primaryImageUrl && (
                      <button type="button" onClick={() => setLightboxUrl(primaryImageUrl)} className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline shrink-0">
                        <ImageIcon className="size-3" /> Screenshot
                      </button>
                    )}
                  </div>
                  {linkedReports.map((rep, idx) => (
                    <div key={rep.id} className="px-3 py-2.5 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-semibold text-foreground">#{idx + 2} {rep.reporter?.full_name || rep.reporter?.username}</span>
                          <span className="text-[10px] text-muted-foreground">(Merged) · {formatWhen(rep.created_at)}</span>
                        </div>
                        <p className="text-muted-foreground mt-0.5 whitespace-pre-wrap">{rep.description}</p>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        <LinkedImageButton imageUrl={rep.image_url} onPreview={setLightboxUrl} />
                        {canManage && (
                          <button
                            type="button"
                            disabled={unlinkingId === rep.id}
                            onClick={() => handleUnlink(rep.id)}
                            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-destructive"
                            title="Separate back into its own ticket"
                          >
                            {unlinkingId === rep.id ? <Loader2 className="size-3 animate-spin" /> : <Unlink className="size-3" />}
                            Unlink
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Sub-tickets inside a ticket — same form as writing a ticket */}
            <div className="px-5 py-4 space-y-3 border-b border-border bg-muted/10" data-testid="ticket-subtasks-section">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  <CornerDownRight className="size-3.5 text-primary" />
                  <span className="text-[10px] font-semibold text-foreground uppercase tracking-wider">
                    Sub-tickets ({subtasks.length})
                  </span>
                </div>
                {!showSubticketForm && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={openSubticketForm}
                    data-testid="open-subticket-form-btn"
                    className="h-7 text-xs gap-1"
                  >
                    <Plus className="size-3.5" />
                    Add Sub-ticket
                  </Button>
                )}
              </div>

              {showSubticketForm && (
                <form onSubmit={handleAddSubtask} className="border border-border rounded-xl bg-card p-4 space-y-3.5" data-testid="subticket-form">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Category</Label>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="outline"
                          className={`w-full sm:w-64 h-8 text-xs font-normal justify-between bg-background ${subErrors.category ? 'border-destructive' : ''}`}
                        >
                          <span className={subCategory ? '' : 'text-muted-foreground'}>{subCategory || 'Select a category...'}</span>
                          <ChevronDown className="size-3.5 text-muted-foreground ml-auto" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent className="w-[240px] max-h-[280px] overflow-y-auto">
                        {TICKET_CATEGORIES.map((c) => (
                          <DropdownMenuItem
                            key={c}
                            onSelect={() => {
                              setSubCategory(c)
                              setSubErrors((e) => ({ ...e, category: undefined }))
                            }}
                          >
                            {c}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                    {subErrors.category && <p className="text-xs text-destructive">{subErrors.category}</p>}

                    {subCategory === 'Other' && (
                      <div className="pt-1">
                        <FieldMemoryInput
                          fieldKey="ticket_category_other"
                          value={subCustomCategory}
                          onChange={(v) => {
                            setSubCustomCategory(v)
                            setSubErrors((e) => ({ ...e, customCategory: undefined }))
                          }}
                          placeholder="e.g. Notification preferences"
                          className={`h-8 text-xs w-full sm:w-64 bg-background ${subErrors.customCategory ? 'border-destructive' : ''}`}
                        />
                        {subErrors.customCategory && <p className="text-xs text-destructive mt-1">{subErrors.customCategory}</p>}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">What happened?</Label>
                    <Textarea
                      value={subDescription}
                      onChange={(e) => {
                        setSubDescription(e.target.value)
                        setSubErrors((er) => ({ ...er, description: undefined }))
                      }}
                      placeholder="Describe the issue, question, or idea — the more specific, the faster it gets triaged."
                      className={`text-sm min-h-[90px] bg-background ${subErrors.description ? 'border-destructive' : ''}`}
                      data-testid="subticket-description-input"
                    />
                    {subErrors.description && <p className="text-xs text-destructive">{subErrors.description}</p>}
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs">Screenshot (optional)</Label>
                    <input
                      ref={subFileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        if (file) validateAndSetSubImage(file)
                      }}
                    />
                    {subImagePreviewUrl ? (
                      <div className="relative inline-block">
                        <img
                          src={subImagePreviewUrl}
                          alt="Attached screenshot preview"
                          className="max-h-32 rounded-lg border border-border object-cover"
                        />
                        <button
                          type="button"
                          onClick={clearSubImage}
                          aria-label="Remove image"
                          className="absolute -top-2 -right-2 size-6 rounded-full bg-foreground text-background flex items-center justify-center shadow-sm hover:bg-foreground/90 transition-colors"
                        >
                          <X className="size-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => subFileInputRef.current?.click()}
                        className="flex items-center gap-2 h-8 px-3 rounded-lg border border-dashed border-border text-xs text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors bg-background"
                      >
                        <ImagePlus className="size-3.5" />
                        Attach a screenshot
                      </button>
                    )}
                    {subErrors.image && <p className="text-xs text-destructive">{subErrors.image}</p>}
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <Button type="button" size="sm" variant="outline" onClick={resetSubticketForm} disabled={addingSubtask} className="h-8 text-xs">
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" disabled={addingSubtask} data-testid="add-subticket-btn" className="h-8 text-xs gap-1">
                      {addingSubtask && <Loader2 className="size-3.5 animate-spin" />}
                      Submit Sub-ticket
                    </Button>
                  </div>
                </form>
              )}

              {subtasks.length === 0 && !showSubticketForm ? (
                <p className="text-xs text-muted-foreground">No sub-tickets yet.</p>
              ) : subtasks.length > 0 ? (
                <div className="space-y-2.5">
                  {subtasks.map((st) => {
                    const isBusy = busySubtaskId === st.id
                    const canDelete = canManage || (currentUser?.id && st.created_by?.id === currentUser.id)
                    const stLabel = st.category === 'Other' ? (st.custom_category || 'Other') : (st.category || displayCategory)
                    const stChip = categoryColor(stLabel)
                    return (
                      <div key={st.id} className="border border-border rounded-lg bg-background p-3.5 space-y-2.5" data-testid={`subtask-row-${st.id}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${stChip.bg} ${stChip.text} ${stChip.border}`}>
                            {stLabel}
                          </span>
                          {canDelete && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeleteSubtask(st.id)}
                              title="Delete sub-ticket"
                              className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-rose-50 dark:hover:bg-rose-950/30 shrink-0"
                            >
                              {isBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                            </button>
                          )}
                        </div>
                        <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">{st.description}</p>
                        {st.image_url && (
                          <SubticketThumbnail imageUrl={st.image_url} onPreview={setLightboxUrl} />
                        )}
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <User className="size-3" />
                          <span className="font-medium text-foreground">{st.created_by?.full_name || st.created_by?.username || 'Unknown'}</span>
                          <span>· {formatWhen(st.created_at)}</span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : null}
            </div>

            <div className="px-5 py-4 space-y-3">
              <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">History</span>
              {history.length === 0 ? (
                <p className="text-xs text-muted-foreground">No status changes yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {history.map((h) => (
                    <div key={h.id} className="flex items-start gap-2 text-xs">
                      <Clock className="size-3.5 text-muted-foreground mt-0.5 shrink-0" />
                      <div>
                        <p className="text-foreground">
                          {h.from_status ? `${TICKET_STATUS_LABELS[h.from_status] || h.from_status} → ` : ''}
                          <span className="font-semibold">{TICKET_STATUS_LABELS[h.to_status] || h.to_status}</span>
                          {h.changed_by && <span className="text-muted-foreground"> by {h.changed_by.full_name || h.changed_by.username}</span>}
                        </p>
                        {h.note && <p className="text-muted-foreground italic mt-0.5">"{h.note}"</p>}
                        <p className="text-muted-foreground/70 font-mono text-[10px] mt-0.5">{formatWhen(h.created_at)}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {canManage && !ticket.parent_ticket_id && ticket.status !== 'RESOLVED' && (
              <div className="px-5 py-4 border-t border-border bg-muted/20 space-y-3">
                <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider block">
                  {totalReports > 1
                    ? `Update status (applies to all ${totalReports} linked reports & emails all affected users)`
                    : 'Update status'}
                </span>
                <Textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional note (e.g. what fixed it)"
                  className="text-sm min-h-[60px]"
                />
                <div className="flex gap-2 flex-wrap">
                  {ticket.status === 'OPEN' && (
                    <Button size="sm" variant="outline" disabled={!!changingTo} onClick={() => handleStatusChange('IN_PROGRESS')}>
                      {changingTo === 'IN_PROGRESS' ? <Loader2 className="size-3.5 animate-spin" /> : <PlayCircle className="size-3.5" />}
                      Mark In Progress
                    </Button>
                  )}
                  <Button size="sm" disabled={!!changingTo} onClick={() => handleStatusChange('RESOLVED')}>
                    {changingTo === 'RESOLVED' ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />}
                    {totalReports > 1 ? `Mark Resolved (Notify All ${totalReports} Users)` : 'Mark Resolved'}
                  </Button>
                </div>
              </div>
            )}

            {canManage && !ticket.parent_ticket_id && ticket.status === 'RESOLVED' && (
              <div className="px-5 py-4 border-t border-border bg-muted/20">
                <Button size="sm" variant="outline" disabled={!!changingTo} onClick={() => handleStatusChange('IN_PROGRESS')}>
                  {changingTo === 'IN_PROGRESS' ? <Loader2 className="size-3.5 animate-spin" /> : <RotateCcw className="size-3.5" />}
                  {totalReports > 1 ? `Reopen All (${totalReports})` : 'Reopen'}
                </Button>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>

    {lightboxUrl && (
      <Dialog open={!!lightboxUrl} onOpenChange={(v) => !v && setLightboxUrl(null)}>
        <DialogContent className="max-w-3xl p-2 bg-transparent border-none shadow-none [&>button]:hidden">
          <DialogTitle className="sr-only">Attached screenshot</DialogTitle>
          <DialogDescription className="sr-only">Full-size view of the attached screenshot</DialogDescription>
          <div className="relative">
            <img src={lightboxUrl} alt="Attached screenshot, full size" className="w-full h-auto rounded-lg" />
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              aria-label="Close"
              className="absolute -top-3 -right-3 size-8 rounded-full bg-foreground text-background flex items-center justify-center shadow-md hover:bg-foreground/90 transition-colors"
            >
              <X className="size-4" />
            </button>
          </div>
        </DialogContent>
      </Dialog>
    )}
    </>
  )
}
