// Shared helpers for normalizing, formatting, and serializing multiple
// supporting partner / bidder organizations on a tender.

export function cleanSupportPartners(list) {
  if (!Array.isArray(list)) return []
  const out = []
  const seen = new Set()
  for (const item of list) {
    const trimmed = String(item ?? '').trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(trimmed)
  }
  return out
}

export function getSupportPartners(bidOrForm) {
  if (!bidOrForm || typeof bidOrForm !== 'object') return []
  if (Array.isArray(bidOrForm.support_partner_names)) {
    const cleaned = cleanSupportPartners(bidOrForm.support_partner_names)
    if (cleaned.length > 0) return cleaned
  }
  if (typeof bidOrForm.support_partner_name === 'string') {
    const trimmed = bidOrForm.support_partner_name.trim()
    if (trimmed) return [trimmed]
  }
  return []
}

export function formatSupportPartners(bid, fallback = '') {
  const list = getSupportPartners(bid)
  return list.length > 0 ? list.join(', ') : fallback
}

// Builds canonical create/update payload fields for support_type,
// support_partner_names, and support_partner_name.
export function buildSupportPayload(supportType, partnersList) {
  const type = supportType || 'GLOBX'
  if (type !== 'IN_SUPPORT' && type !== 'OUT_SUPPORT') {
    return {
      support_type: 'GLOBX',
      support_partner_names: [],
      support_partner_name: '',
    }
  }
  const cleaned = cleanSupportPartners(partnersList)
  return {
    support_type: type,
    support_partner_names: cleaned,
    support_partner_name: cleaned.join(', '),
  }
}
