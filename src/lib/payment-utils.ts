import type {
  AllocationMethod,
  Member,
  Membership,
  MembershipPaymentStatus,
  Payment,
  PaymentMethod,
  PermissionAction,
  RoleSlug,
} from '@/types/database'

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export function formatCurrency(value: number): string {
  const rounded = roundCurrency(value)
  return `₹${rounded.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`
}

/**
 * Masks Aadhaar number for UI display (e.g., XXXX-XXXX-1234).
 * Never returns the full Aadhaar digits.
 */
export function maskAadhaar(aadhaar?: string | null): string {
  if (!aadhaar) return 'Not provided'
  const digits = aadhaar.replace(/\D/g, '')
  if (digits.length < 4) return 'Not provided'
  return `XXXX-XXXX-${digits.slice(-4)}`
}

/**
 * Removes sensitive PII fields such as Aadhaar before writing audit logs or diagnostics.
 */
export function sanitizeAuditPayload<T extends Record<string, any>>(payload: T): Record<string, any> {
  const sanitized: Record<string, any> = {}
  for (const [key, val] of Object.entries(payload)) {
    if (key.toLowerCase().includes('aadhaar')) continue
    sanitized[key] = val
  }
  return sanitized
}

export function normalizeSearchDigits(value: string): string {
  return value.replace(/[\s-]/g, '')
}

/**
 * Searches members by Name, Member ID (code), Mobile number, DOB, or Aadhaar number.
 * Aadhaar matching is performed in-memory without exposing raw Aadhaar in UI or URLs.
 */
export function searchMembers(members: Member[], rawQuery: string): Member[] {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return []
  const qDigits = normalizeSearchDigits(rawQuery.trim())

  return members.filter((m) => {
    const matchName = m.full_name.toLowerCase().includes(q)
    const matchCode = m.member_code.toLowerCase().includes(q)
    const matchMobile = normalizeSearchDigits(m.mobile || '').includes(qDigits || q)
    const matchDob = (m.dob || '').toLowerCase().includes(q)
    const matchAadhaar =
      Boolean(qDigits) &&
      qDigits.length >= 4 &&
      normalizeSearchDigits(m.aadhaar_number || '').includes(qDigits)

    return matchName || matchCode || matchMobile || matchDob || matchAadhaar
  })
}

export function getSuccessfulPaymentsTotal(payments: Payment[], membershipId: string): number {
  return roundCurrency(
    payments
      .filter((p) => p.membership_id === membershipId && (p.status || 'completed') === 'completed')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0)
  )
}

export function deriveMembershipPaymentStatus(
  finalPrice: number,
  paidAmount: number
): MembershipPaymentStatus {
  const final = roundCurrency(finalPrice)
  const paid = roundCurrency(paidAmount)
  if (final === 0 && paid === 0) return 'paid'
  if (paid >= final) return 'paid'
  if (paid > 0) return 'partially_paid'
  return 'pending'
}

export function calculateMembershipBalances(
  membership: Pick<Membership, 'final_price' | 'paid_amount'>,
  successfulPaymentsTotal?: number
) {
  const finalPrice = roundCurrency(Number((membership as any).final_amount ?? membership.final_price ?? 0))
  const paidAmount = roundCurrency(
    successfulPaymentsTotal !== undefined ? successfulPaymentsTotal : Number(membership.paid_amount || 0)
  )
  const outstandingBalance = Math.max(0, roundCurrency(finalPrice - paidAmount))
  const paymentStatus = deriveMembershipPaymentStatus(finalPrice, paidAmount)

  return {
    finalPrice,
    paidAmount,
    outstandingBalance,
    paymentStatus,
  }
}

export function calculateRemainingBalanceAfterPayment(
  finalPrice: number,
  previousSuccessfulPaid: number,
  newPaymentAmount: number
) {
  const final = roundCurrency(finalPrice)
  const prev = roundCurrency(previousSuccessfulPaid)
  const current = roundCurrency(Math.max(0, newPaymentAmount))
  const totalPaidAfter = roundCurrency(prev + current)
  const remainingBalance = Math.max(0, roundCurrency(final - totalPaidAfter))
  const overpaymentAmount = Math.max(0, roundCurrency(totalPaidAfter - final))
  const resultingPaymentStatus = deriveMembershipPaymentStatus(final, totalPaidAfter)

  return {
    finalPrice: final,
    previousPaid: prev,
    currentPayment: current,
    totalPaidAfter,
    remainingBalance,
    overpaymentAmount,
    isOverpayment: totalPaidAfter > final + 0.001,
    resultingPaymentStatus,
  }
}

export interface MixedAllocationDraft {
  id: string
  method: AllocationMethod
  amount: number
  reference_id?: string
  cash_received?: number
}

export function validateMixedAllocations(
  allocations: Array<{ method: AllocationMethod; amount: number; reference_id?: string | null }>,
  expectedTotal: number
): { valid: boolean; total: number; error?: string } {
  if (!allocations.length) {
    return { valid: false, total: 0, error: 'Add at least one payment method row for mixed payment.' }
  }

  let sum = 0
  for (let i = 0; i < allocations.length; i++) {
    const row = allocations[i]
    const amt = roundCurrency(Number(row.amount || 0))
    if (amt <= 0) {
      return { valid: false, total: roundCurrency(sum), error: `Row ${i + 1}: Amount must be greater than ₹0.` }
    }
    if (row.method === 'upi' && !row.reference_id?.trim()) {
      return {
        valid: false,
        total: roundCurrency(sum),
        error: `Row ${i + 1}: Transaction/Reference ID is required for UPI.`,
      }
    }
    sum += amt
  }

  const roundedSum = roundCurrency(sum)
  const roundedExpected = roundCurrency(expectedTotal)
  if (Math.abs(roundedSum - roundedExpected) > 0.01) {
    return {
      valid: false,
      total: roundedSum,
      error: `Split total (${formatCurrency(roundedSum)}) must equal payment amount (${formatCurrency(roundedExpected)}).`,
    }
  }

  return { valid: true, total: roundedSum }
}

export function canAuthorizePaymentOverrides(
  hasPermission: (module: string, action?: PermissionAction) => boolean,
  hasRole: (roles: RoleSlug | RoleSlug[]) => boolean
): boolean {
  return (
    hasRole([
      'platform_super_admin',
      'super_admin',
      'organization_owner',
      'organization_admin',
      'admin',
      'accountant',
    ]) || hasPermission('payments', 'approve')
  )
}

export function isMembershipEligibleWithoutOverride(membership: Pick<Membership, 'status'>): boolean {
  return membership.status === 'active' || membership.status === 'upcoming' || membership.status === 'expiring_soon'
}

export function formatPaymentMethodLabel(method: PaymentMethod | AllocationMethod): string {
  switch (method) {
    case 'upi':
      return 'UPI'
    case 'cash':
      return 'Cash'
    case 'card':
      return 'Card'
    case 'mixed':
      return 'Mixed'
    case 'bank_transfer':
      return 'Bank Transfer'
    default:
      return 'Other'
  }
}

export function generateReceiptNumber(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const suffix =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()
      : Math.random().toString(36).slice(2, 8).toUpperCase()
  return `RCP-${y}${m}${d}-${suffix}`
}

export function getTodayLocalDate(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}
