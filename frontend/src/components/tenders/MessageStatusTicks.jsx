import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, CheckCheck, Clock, Eye, X } from 'lucide-react'
import {
  computeReceiptPopoverPosition,
  formatReadBySummary,
  getChatMessageReadMeta,
  getUnreadRecipients,
} from '@/lib/chatStatus'

function formatReceiptTime(ts) {
  if (!ts) return ''
  try {
    const d = new Date(ts)
    if (Number.isNaN(d.getTime())) return ''
    return d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
  } catch {
    return ''
  }
}

function formatRoleLabel(role) {
  if (!role) return ''
  return String(role)
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

/**
 * Reusable delivery & read status indicator for tender chat messages.
 * Single tick = Sent (persisted in DB, awaiting recipient view).
 * Double tick = Read (viewed by at least one recipient other than sender).
 * Popover renders in a fixed-position portal so scrollable chat/history frames never clip it.
 */
export default function MessageStatusTicks({
  message,
  members = [],
  compact = false,
  showSummary = false,
  align = 'left',
}) {
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState(null)
  const buttonRef = useRef(null)
  const popoverRef = useRef(null)

  const meta = getChatMessageReadMeta(message)
  const pendingMembers = getUnreadRecipients(message, members)
  const summaryText = formatReadBySummary(meta.readBy, meta.readCount)

  const updatePosition = useCallback(() => {
    if (!buttonRef.current || typeof window === 'undefined') return
    const rect = buttonRef.current.getBoundingClientRect()
    const popRect = popoverRef.current?.getBoundingClientRect()
    const popSize = {
      width: popRect?.width || 272,
      height: popRect?.height || 240,
    }
    const next = computeReceiptPopoverPosition(
      rect,
      popSize,
      { width: window.innerWidth, height: window.innerHeight },
      align,
    )
    setCoords(next)
  }, [align])

  useLayoutEffect(() => {
    if (!open) return
    updatePosition()
    const rafId = requestAnimationFrame(updatePosition)
    return () => cancelAnimationFrame(rafId)
  }, [open, updatePosition, meta.readBy.length, pendingMembers.length])

  useEffect(() => {
    if (!open) return undefined
    function handleOutside(e) {
      const target = e.target
      if (buttonRef.current?.contains(target)) return
      if (popoverRef.current?.contains(target)) return
      setOpen(false)
    }
    function handleEscape(e) {
      if (e.key === 'Escape') setOpen(false)
    }
    function handleReposition() {
      updatePosition()
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEscape)
    window.addEventListener('scroll', handleReposition, true)
    window.addEventListener('resize', handleReposition)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEscape)
      window.removeEventListener('scroll', handleReposition, true)
      window.removeEventListener('resize', handleReposition)
    }
  }, [open, updatePosition])

  const popoverNode =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Message read receipts"
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            style={
              coords
                ? {
                    position: 'fixed',
                    top: `${coords.top}px`,
                    left: `${coords.left}px`,
                    width: `${coords.width}px`,
                    maxHeight: `${coords.maxHeight}px`,
                    zIndex: 10000,
                  }
                : {
                    position: 'fixed',
                    top: '-9999px',
                    left: '-9999px',
                    width: '272px',
                    zIndex: 10000,
                  }
            }
            className="rounded-xl border border-border bg-popover text-popover-foreground shadow-2xl p-3 space-y-2.5 text-left overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2 border-b border-border pb-1.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold">
                {meta.isRead ? (
                  <>
                    <CheckCheck className="size-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                    <span className="text-sky-700 dark:text-sky-300">Read by Recipients</span>
                  </>
                ) : (
                  <>
                    <Check className="size-3.5 text-muted-foreground shrink-0" />
                    <span>Sent · Awaiting Read</span>
                  </>
                )}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] font-semibold text-muted-foreground">
                  {meta.readCount} {meta.readCount === 1 ? 'view' : 'views'}
                </span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close read receipts"
                  className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                >
                  <X className="size-3" />
                </button>
              </div>
            </div>

            {meta.readBy.length > 0 ? (
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <Eye className="size-3 text-sky-600 dark:text-sky-400" />
                  <span>Viewed By ({meta.readBy.length})</span>
                </div>
                {meta.readBy.map((rec) => (
                  <div
                    key={rec.user_id}
                    className="flex items-start justify-between gap-2 text-[11px] rounded-md bg-sky-50/70 dark:bg-sky-950/30 px-2 py-1"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground truncate">{rec.full_name}</p>
                      {rec.role && (
                        <p className="text-[9px] text-muted-foreground truncate">
                          {formatRoleLabel(rec.role)}
                        </p>
                      )}
                    </div>
                    {rec.read_at && (
                      <span className="text-[9px] text-muted-foreground whitespace-nowrap shrink-0 mt-0.5">
                        {formatReceiptTime(rec.read_at)}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground py-1">
                <Clock className="size-3.5 shrink-0" />
                <span>Delivered to tender chat. No recipient has opened it yet.</span>
              </div>
            )}

            {pendingMembers.length > 0 && (
              <div className="border-t border-border pt-2 space-y-1 max-h-28 overflow-y-auto">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Not Yet Viewed ({pendingMembers.length})
                </p>
                <div className="flex flex-wrap gap-1">
                  {pendingMembers.slice(0, 10).map((m) => (
                    <span
                      key={m.id}
                      className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border/60 truncate max-w-[120px]"
                      title={m.full_name || m.username}
                    >
                      {m.full_name || m.username}
                    </span>
                  ))}
                  {pendingMembers.length > 10 && (
                    <span className="text-[10px] text-muted-foreground">
                      +{pendingMembers.length - 10} more
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>,
          document.body,
        )
      : null

  return (
    <span className="relative inline-flex items-center">
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          if (!open && buttonRef.current && typeof window !== 'undefined') {
            setCoords(
              computeReceiptPopoverPosition(
                buttonRef.current.getBoundingClientRect(),
                { width: 272, height: 240 },
                { width: window.innerWidth, height: window.innerHeight },
                align,
              ),
            )
          }
          setOpen((prev) => !prev)
        }}
        title={summaryText}
        aria-label={`Message status: ${summaryText}`}
        aria-expanded={open}
        data-delivery-status={meta.status}
        data-read-count={meta.readCount}
        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors border ${
          meta.isRead
            ? 'text-sky-700 bg-sky-50/80 border-sky-200/80 hover:bg-sky-100/80 dark:text-sky-300 dark:bg-sky-950/40 dark:border-sky-800/70'
            : 'text-muted-foreground bg-muted/60 border-border/70 hover:bg-muted'
        }`}
      >
        {meta.isRead ? (
          <CheckCheck className="size-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
        ) : (
          <Check className="size-3.5 text-muted-foreground shrink-0" />
        )}

        {!compact && (
          <span className="leading-none">
            {meta.isRead
              ? showSummary
                ? formatReadBySummary(meta.readBy, meta.readCount)
                : meta.readCount > 1
                  ? `Read (${meta.readCount})`
                  : 'Read'
              : 'Sent'}
          </span>
        )}
      </button>

      {popoverNode}
    </span>
  )
}
