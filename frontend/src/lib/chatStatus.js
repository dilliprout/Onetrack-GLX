/**
 * Normalize delivery and read-receipt state for a persisted tender chat message.
 * Keeps single-tick (SENT) vs double-tick (READ) rendering consistent across
 * live chat, chat history concepts, and the stage-history tree view.
 */

export function normalizeReadReceipts(message) {
  if (!message || typeof message !== 'object') return []
  const rawList = Array.isArray(message.read_by)
    ? message.read_by
    : Array.isArray(message.readBy)
      ? message.readBy
      : []

  const senderId = message.sender_id || message.senderId || ''
  const seenUserIds = new Set()
  const cleaned = []

  for (const rec of rawList) {
    if (!rec || typeof rec !== 'object') continue
    const userId = String(rec.user_id || rec.userId || '').trim()
    if (!userId || (senderId && userId === String(senderId))) continue
    if (seenUserIds.has(userId)) continue
    seenUserIds.add(userId)

    cleaned.push({
      user_id: userId,
      full_name: String(rec.full_name || rec.fullName || rec.username || 'Team Member').trim(),
      username: String(rec.username || '').trim(),
      role: String(rec.role || '').trim(),
      read_at: rec.read_at || rec.readAt || null,
    })
  }

  return cleaned
}

export function getChatMessageReadMeta(message) {
  const readBy = normalizeReadReceipts(message)
  const rawCount = Number(message?.read_count ?? message?.readCount ?? 0)
  const readCount = Math.max(readBy.length, Number.isFinite(rawCount) ? rawCount : 0)
  const explicitStatus = String(message?.delivery_status || message?.deliveryStatus || '').toUpperCase()
  const isRead = readCount > 0 || explicitStatus === 'READ'

  return {
    status: isRead ? 'READ' : 'SENT',
    label: isRead ? 'Read' : 'Sent',
    isRead,
    readCount,
    readBy,
  }
}

export function formatReadBySummary(readBy, readCount = 0) {
  const list = Array.isArray(readBy) ? readBy : []
  const count = Math.max(list.length, Number(readCount) || 0)
  if (count === 0) return 'Sent · Not viewed by recipients yet'
  if (list.length === 0) return `Read by ${count} recipient${count === 1 ? '' : 's'}`
  if (list.length === 1) return `Read by ${list[0].full_name}`
  if (list.length === 2) return `Read by ${list[0].full_name}, ${list[1].full_name}`
  return `Read by ${list[0].full_name}, ${list[1].full_name} +${list.length - 2}`
}

export function getUnreadRecipients(message, eligibleMembers = []) {
  if (!Array.isArray(eligibleMembers) || eligibleMembers.length === 0) return []
  const senderId = String(message?.sender_id || message?.senderId || '')
  const readIds = new Set(normalizeReadReceipts(message).map((r) => r.user_id))
  return eligibleMembers.filter((m) => {
    const id = String(m?.id || '')
    return id && id !== senderId && !readIds.has(id)
  })
}

/**
 * Compute viewport-clamped `position: fixed` coordinates for the read-receipt
 * popover so it renders cleanly above every overflow/scroll frame via Portal.
 */
export function computeReceiptPopoverPosition(
  anchorRect,
  popoverSize = { width: 272, height: 240 },
  viewport = { width: 1280, height: 800 },
  align = 'left',
) {
  const margin = 8
  const gap = 6
  const vw = Math.max(240, Number(viewport?.width) || 1280)
  const vh = Math.max(200, Number(viewport?.height) || 800)
  const width = Math.min(Number(popoverSize?.width) || 272, vw - margin * 2)
  const height = Math.min(Number(popoverSize?.height) || 240, vh - margin * 2)

  const anchorLeft = Number(anchorRect?.left) || 0
  const anchorRight = Number(anchorRect?.right) || anchorLeft
  const anchorTop = Number(anchorRect?.top) || 0
  const anchorBottom = Number(anchorRect?.bottom) || anchorTop

  const rawLeft = align === 'right' ? anchorRight - width : anchorLeft
  const left = Math.max(margin, Math.min(rawLeft, vw - width - margin))

  const spaceAbove = anchorTop - margin - gap
  const spaceBelow = vh - anchorBottom - margin - gap

  const placeAbove = spaceAbove >= height || spaceAbove >= spaceBelow
  const rawTop = placeAbove ? anchorTop - gap - height : anchorBottom + gap
  const top = Math.max(margin, Math.min(rawTop, vh - height - margin))

  return {
    top: Math.round(top),
    left: Math.round(left),
    width: Math.round(width),
    placement: placeAbove ? 'top' : 'bottom',
    maxHeight: Math.max(140, Math.round(vh - margin * 2)),
  }
}
