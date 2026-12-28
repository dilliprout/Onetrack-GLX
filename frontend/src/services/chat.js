import { apiFetch } from './auth.js'

/**
 * Fetch chat messages for a specific tender from the backend PostgreSQL database.
 */
export async function getTenderChatMessages(bidId, { limit = 100, offset = 0, markRead = false } = {}) {
  try {
    const params = new URLSearchParams({
      limit: String(limit),
      offset: String(offset),
    })
    if (markRead) {
      params.set('mark_read', '1')
    }
    const res = await apiFetch(`/api/v1/bids/${bidId}/chat?${params.toString()}`)
    const json = await res.json().catch(() => ({}))
    return {
      ok: res.ok,
      status: res.status,
      data: Array.isArray(json.data) ? json.data : [],
      message: json.message || json.error?.message,
    }
  } catch (err) {
    console.error('Failed to fetch tender chat messages:', err)
    return { ok: false, data: [], error: err.message }
  }
}

/**
 * Mark chat messages in a tender as read by the current authenticated user.
 * Passing an empty/omitted messageIds array marks all eligible messages from other senders.
 */
export async function markTenderChatRead(bidId, messageIds = []) {
  try {
    const body = Array.isArray(messageIds) && messageIds.length > 0
      ? JSON.stringify({ message_ids: messageIds })
      : undefined
    const res = await apiFetch(`/api/v1/bids/${bidId}/chat/read`, {
      method: 'POST',
      ...(body ? { body } : {}),
    })
    const json = await res.json().catch(() => ({}))
    return {
      ok: res.ok,
      status: res.status,
      data: json.data || { marked_count: 0 },
      message: json.message || json.error?.message,
    }
  } catch (err) {
    console.error('Failed to mark tender chat messages as read:', err)
    return { ok: false, data: { marked_count: 0 }, error: err.message }
  }
}

/**
 * Send a new chat message for a tender to the backend.
 * @param {string} bidId
 * @param {Object} payload { content, message_type: 'CHAT'|'QUESTION'|'ANNOUNCEMENT', mentions: string[], attachments: [] }
 */
export async function sendTenderChatMessage(bidId, payload) {
  try {
    const res = await apiFetch(`/api/v1/bids/${bidId}/chat`, {
      method: 'POST',
      body: JSON.stringify(payload),
    })
    const json = await res.json().catch(() => ({}))
    return {
      ok: res.ok,
      status: res.status,
      data: json.data || null,
      message: json.message || json.error?.message,
    }
  } catch (err) {
    console.error('Failed to send tender chat message:', err)
    return { ok: false, error: err.message }
  }
}

/**
 * Fetch eligible team members and workspace owners that can be @mentioned for this tender.
 */
export async function getTenderChatMembers(bidId) {
  try {
    const res = await apiFetch(`/api/v1/bids/${bidId}/chat/members`)
    const json = await res.json().catch(() => ({}))
    return {
      ok: res.ok,
      status: res.status,
      data: Array.isArray(json.data) ? json.data : [],
      message: json.message || json.error?.message,
    }
  } catch (err) {
    console.error('Failed to fetch mentionable members:', err)
    return { ok: false, data: [], error: err.message }
  }
}
