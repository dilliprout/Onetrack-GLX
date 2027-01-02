import { apiFetch } from './auth'

const BASE = '/api/v1'

export const BG_STATUS_CONFIG = {
  Issued: {
    label: 'Issued',
    color: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/30 dark:text-blue-400 dark:border-blue-800',
    dot: 'bg-blue-500',
  },
  Extended: {
    label: 'Extended',
    color: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800',
    dot: 'bg-amber-500',
  },
  Released: {
    label: 'Released',
    color: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800',
    dot: 'bg-emerald-500',
  },
  Encashed: {
    label: 'Encashed',
    color: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/30 dark:text-rose-400 dark:border-rose-800',
    dot: 'bg-rose-500',
  },
}

export const BG_EVENT_LABELS = {
  ISSUED: 'Issued',
  UPDATED: 'Updated',
  EXTENDED: 'Extended',
  RELEASED: 'Released',
  ENCASHED: 'Encashed',
  FD_UPDATED: 'FD Updated',
  FD_REMOVED: 'FD Removed',
}

export const FD_STATUS_OPTIONS = [
  'Active / Lien Marked',
  'Extended',
  'Matured',
  'Closed / Released',
  'Liquidated',
]

export function fmtMoney(v) {
  if (v === null || v === undefined || v === '') return '—'
  const num = Number(v)
  if (Number.isNaN(num)) return '—'
  const hasDecimals = Math.round(num * 100) % 100 !== 0
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`
}

async function call(path, init) {
  const res = await apiFetch(`${BASE}${path}`, init)
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, ...data, message: data.error?.message || data.message }
}

const send = (path, method, body) =>
  call(path, { method, body: JSON.stringify(body) })

export const listBgs = () => call('/bgs')
export const getBgNotificationConfig = () => call('/bgs/notification-config')
export const updateBgNotificationConfig = (payload) =>
  send('/bgs/notification-config', 'PUT', payload)

export const getBgDetails = (bidId) => call(`/bids/${bidId}/bg`)
export const createBg = (bidId, payload) => send(`/bids/${bidId}/bg`, 'POST', payload)
export const updateBg = (bidId, payload) => send(`/bids/${bidId}/bg`, 'PUT', payload)
export const extendBg = (bidId, payload) => send(`/bids/${bidId}/bg/extend`, 'POST', payload)
export const releaseBg = (bidId, payload) => send(`/bids/${bidId}/bg/release`, 'POST', payload)
export const encashBg = (bidId, payload) => send(`/bids/${bidId}/bg/encash`, 'POST', payload)
export const getBgEvents = (bidId) => call(`/bids/${bidId}/bg/events`)
export const getBgFixedDeposit = (bidId) => call(`/bids/${bidId}/bg/fd`)
export const saveBgFixedDeposit = (bidId, payload) => send(`/bids/${bidId}/bg/fd`, 'PUT', payload)
export const deleteBgFixedDeposit = (bidId) => call(`/bids/${bidId}/bg/fd`, { method: 'DELETE' })
