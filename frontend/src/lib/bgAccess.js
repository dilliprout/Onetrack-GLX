// Who may access BG Analytics (view, lifecycle actions, and notification config).
// Mirrors backend isBGAuthorized in backend/internal/bid/service/bg_service.go:
// FM, MD, RM, Admin, and Super Admin (excluding Delivery/Bid/Presales Managers
// whose role expansion carries legacy MANAGER).
export const BG_EXACT_ROLES = [
  'FINANCE',
  'FINANCE_MANAGER',
  'MANAGING_DIRECTOR',
  'ADMIN',
  'REPORTING_MANAGER',
  'SUPER_ADMIN',
  'SOFTWARE_DEVELOPER',
]

/** roles is usePermissions().user?.roles or array of held role names; hasRole checks expanded roles. */
export function canAccessBg(hasRole) {
  if (BG_EXACT_ROLES.some((r) => hasRole(r))) return true
  if (
    hasRole('MANAGER') &&
    !hasRole('DELIVERY_MANAGER') &&
    !hasRole('BID_MANAGER') &&
    !hasRole('PRESALES_MANAGER')
  ) {
    return true
  }
  return false
}
