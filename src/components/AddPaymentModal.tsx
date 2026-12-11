import { useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import { paymentService } from '@/services/paymentService'
import {
  calculateMembershipBalances,
  calculateRemainingBalanceAfterPayment,
  canAuthorizePaymentOverrides,
  formatCurrency,
  getSuccessfulPaymentsTotal,
  getTodayLocalDate,
  isMembershipEligibleWithoutOverride,
  maskAadhaar,
  roundCurrency,
  searchMembers,
  validateMixedAllocations,
  type MixedAllocationDraft,
} from '@/lib/payment-utils'
import type {
  AllocationMethod,
  Member,
  Membership,
  Payment,
  PaymentMethod,
} from '@/types/database'
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  CreditCard,
  Layers,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react'

interface AddPaymentModalProps {
  members: Member[]
  allMemberships: Membership[]
  existingPayments: Payment[]
  initialMember?: Member
  initialMembershipId?: string
  onClose: () => void
  onPaymentSaved: (payment: Payment) => void
}

const PAYMENT_METHOD_OPTIONS: Array<{
  value: 'upi' | 'cash' | 'card' | 'mixed'
  label: string
  subtitle: string
  icon: typeof Smartphone
}> = [
  { value: 'upi', label: 'UPI', subtitle: 'GPay / PhonePe / UTR', icon: Smartphone },
  { value: 'cash', label: 'Cash', subtitle: 'Counter cash', icon: Banknote },
  { value: 'card', label: 'Card', subtitle: 'POS / Credit / Debit', icon: CreditCard },
  { value: 'mixed', label: 'Mixed', subtitle: 'Split methods', icon: Layers },
]

function createDraftRow(method: AllocationMethod = 'upi', amount = 0): MixedAllocationDraft {
  return {
    id:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`,
    method,
    amount,
    reference_id: '',
  }
}

export function AddPaymentModal({
  members,
  allMemberships,
  existingPayments,
  initialMember,
  initialMembershipId,
  onClose,
  onPaymentSaved,
}: AddPaymentModalProps) {
  const { profile, activeBranchFilterIds, hasPermission, hasRole, isDemoMode } = useAuth()
  const canAuthorizeOverride = canAuthorizePaymentOverrides(hasPermission, hasRole)

  const [memberQuery, setMemberQuery] = useState('')
  const [selectedMember, setSelectedMember] = useState<Member | null>(initialMember || null)
  const [memberMemberships, setMemberMemberships] = useState<Membership[]>([])
  const [loadingMemberships, setLoadingMemberships] = useState(false)
  const [selectedMembershipId, setSelectedMembershipId] = useState<string>(initialMembershipId || '')

  const [paymentAmount, setPaymentAmount] = useState<string>('')
  const [paymentDate, setPaymentDate] = useState<string>(getTodayLocalDate)
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'cash' | 'card' | 'mixed'>('upi')
  const [referenceId, setReferenceId] = useState('')
  const [cashReceived, setCashReceived] = useState<string>('')
  const [notes, setNotes] = useState('')

  const [mixedRows, setMixedRows] = useState<MixedAllocationDraft[]>(() => [
    createDraftRow('upi', 0),
    createDraftRow('cash', 0),
  ])

  const [allowExpiredOverride, setAllowExpiredOverride] = useState(false)
  const [allowOverpayment, setAllowOverpayment] = useState(false)
  const [overrideReason, setOverrideReason] = useState('')

  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const submittingRef = useRef(false)
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `pay-${Date.now()}-${Math.random()}`
  )

  const matchingMembers = useMemo(
    () => searchMembers(members, memberQuery),
    [members, memberQuery]
  )

  const getMemberSummaryStatus = (member: Member) => {
    const msList = allMemberships.filter((ms) => ms.member_id === member.id)
    if (msList.length === 0) return member.status
    const hasActive = msList.some((ms) => isMembershipEligibleWithoutOverride(ms))
    if (hasActive) return 'active'
    return msList[0].status
  }

  // Load memberships when a member is selected
  useEffect(() => {
    if (!selectedMember) return

    let cancelled = false
    const load = async () => {
      setLoadingMemberships(true)
      setError(null)
      try {
        const list = isDemoMode
          ? demoStore
              .getMemberships(selectedMember.organization_id, activeBranchFilterIds)
              .filter((ms) => ms.member_id === selectedMember.id)
          : await paymentService.listMembershipsByMember(selectedMember.id)

        if (cancelled) return
        setMemberMemberships(list)

        // Auto-select first eligible membership with outstanding balance, else first eligible
        const withOutstanding = list.find(
          (ms) =>
            isMembershipEligibleWithoutOverride(ms) &&
            calculateMembershipBalances(
              ms,
              existingPayments.some((p) => p.membership_id === ms.id)
                ? getSuccessfulPaymentsTotal(existingPayments, ms.id)
                : undefined
            ).outstandingBalance > 0
        )
        const firstEligible = list.find((ms) => isMembershipEligibleWithoutOverride(ms))
        const defaultSelected = withOutstanding || firstEligible || null

        if (defaultSelected) {
          setSelectedMembershipId(defaultSelected.id)
          const bal = calculateMembershipBalances(defaultSelected).outstandingBalance
          setPaymentAmount(bal > 0 ? String(bal) : '')
          setCashReceived(bal > 0 ? String(bal) : '')
        } else {
          setSelectedMembershipId('')
          setPaymentAmount('')
          setCashReceived('')
        }
        setAllowExpiredOverride(false)
        setAllowOverpayment(false)
        setOverrideReason('')
      } catch (err: any) {
        if (!cancelled) setError(err.message || 'Failed to load member memberships')
      } finally {
        if (!cancelled) setLoadingMemberships(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [selectedMember, isDemoMode, existingPayments, activeBranchFilterIds])

  const selectedMembership = useMemo(
    () => memberMemberships.find((ms) => ms.id === selectedMembershipId) || null,
    [memberMemberships, selectedMembershipId]
  )

  const selectedBalances = useMemo(() => {
    if (!selectedMembership) return null
    const recordedSum = existingPayments
      .filter(
        (p) =>
          p.membership_id === selectedMembership.id &&
          (p.status || 'completed') === 'completed'
      )
      .reduce((sum, p) => sum + Number(p.amount || 0), 0)

    const effectivePaid = Math.max(
      roundCurrency(recordedSum),
      roundCurrency(Number(selectedMembership.paid_amount || 0))
    )
    return calculateMembershipBalances(selectedMembership, effectivePaid)
  }, [selectedMembership, existingPayments])

  const numericAmount = roundCurrency(Number(paymentAmount || 0))

  const liveCalculation = useMemo(() => {
    if (!selectedBalances) return null
    return calculateRemainingBalanceAfterPayment(
      selectedBalances.finalPrice,
      selectedBalances.paidAmount,
      numericAmount
    )
  }, [selectedBalances, numericAmount])

  const mixedValidation = useMemo(() => {
    if (paymentMethod !== 'mixed') return null
    return validateMixedAllocations(mixedRows, numericAmount)
  }, [paymentMethod, mixedRows, numericAmount])

  const mixedTotal = useMemo(
    () => roundCurrency(mixedRows.reduce((s, r) => s + Number(r.amount || 0), 0)),
    [mixedRows]
  )

  const numericCashReceived = roundCurrency(Number(cashReceived || 0))
  const cashChange =
    paymentMethod === 'cash' && numericCashReceived > numericAmount
      ? roundCurrency(numericCashReceived - numericAmount)
      : 0

  const handleSelectMembership = (ms: Membership) => {
    const eligible = isMembershipEligibleWithoutOverride(ms)
    if (!eligible && !canAuthorizeOverride) {
      setError(
        `Cannot select ${ms.status} membership. Only authorized roles can override expired/inactive memberships.`
      )
      return
    }
    setError(null)
    setSelectedMembershipId(ms.id)
    if (!eligible) {
      setAllowExpiredOverride(true)
    } else {
      setAllowExpiredOverride(false)
    }
    const bal = calculateMembershipBalances(ms).outstandingBalance
    setPaymentAmount(bal > 0 ? String(bal) : '')
    setCashReceived(bal > 0 ? String(bal) : '')
  }

  const handlePaymentMethodChange = (nextMethod: 'upi' | 'cash' | 'card' | 'mixed') => {
    setPaymentMethod(nextMethod)
    setError(null)
    if (nextMethod === 'cash' && !cashReceived && numericAmount > 0) {
      setCashReceived(String(numericAmount))
    }
    if (nextMethod === 'mixed' && numericAmount > 0) {
      const currentSum = roundCurrency(mixedRows.reduce((s, r) => s + Number(r.amount || 0), 0))
      if (currentSum === 0 && mixedRows.length >= 2) {
        const half = roundCurrency(numericAmount / 2)
        const remainder = roundCurrency(numericAmount - half)
        setMixedRows((prev) =>
          prev.map((row, idx) =>
            idx === 0 ? { ...row, amount: half } : idx === 1 ? { ...row, amount: remainder } : row
          )
        )
      }
    }
  }

  const updateMixedRow = (id: string, patch: Partial<MixedAllocationDraft>) => {
    setMixedRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
  }

  const addMixedRow = () => {
    const remaining = Math.max(0, roundCurrency(numericAmount - mixedTotal))
    setMixedRows((prev) => [...prev, createDraftRow('card', remaining)])
  }

  const removeMixedRow = (id: string) => {
    if (mixedRows.length <= 1) return
    setMixedRows((prev) => prev.filter((r) => r.id !== id))
  }

  const syncAmountToMixedTotal = () => {
    if (mixedTotal > 0) {
      setPaymentAmount(String(mixedTotal))
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submittingRef.current || submitting) return

    setError(null)

    if (!selectedMember) {
      setError('Please search and select a member.')
      return
    }
    if (!selectedMembership || !selectedBalances) {
      setError('Please select a valid membership for this member.')
      return
    }
    if (selectedMembership.member_id !== selectedMember.id) {
      setError('Selected membership does not belong to the chosen member.')
      return
    }

    const eligible = isMembershipEligibleWithoutOverride(selectedMembership)
    if (!eligible) {
      if (!canAuthorizeOverride || !allowExpiredOverride) {
        setError(
          `Payments cannot be recorded against ${selectedMembership.status} memberships without authorization.`
        )
        return
      }
      if (!overrideReason.trim()) {
        setError('Please enter an authorization reason for paying an expired/inactive membership.')
        return
      }
    }

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Enter a valid payment amount greater than ₹0.')
      return
    }

    if (!paymentDate) {
      setError('Please select a payment date.')
      return
    }

    if (liveCalculation?.isOverpayment) {
      if (!canAuthorizeOverride || !allowOverpayment) {
        setError(
          `Overpayment is not allowed. Outstanding balance is ${formatCurrency(
            selectedBalances.outstandingBalance
          )}.`
        )
        return
      }
      if (!overrideReason.trim()) {
        setError('Please enter an authorization reason to permit overpayment.')
        return
      }
    }

    if (paymentMethod === 'upi' && !referenceId.trim()) {
      setError('Transaction / Reference ID is required for UPI payments.')
      return
    }

    if (paymentMethod === 'cash') {
      const cashVal = cashReceived.trim() === '' ? numericAmount : numericCashReceived
      if (cashVal < numericAmount) {
        setError('Cash received cannot be less than the payment amount.')
        return
      }
    }

    if (paymentMethod === 'mixed') {
      const check = validateMixedAllocations(mixedRows, numericAmount)
      if (!check.valid) {
        setError(check.error || 'Please fix the mixed payment breakdown.')
        return
      }
    }

    submittingRef.current = true
    setSubmitting(true)

    try {
      const methodAllocations =
        paymentMethod === 'mixed'
          ? mixedRows.map((row) => ({
              method: row.method,
              amount: roundCurrency(Number(row.amount)),
              reference_id: row.reference_id?.trim() || undefined,
              cash_received: row.method === 'cash' ? roundCurrency(Number(row.amount)) : undefined,
            }))
          : undefined

      const cashVal =
        paymentMethod === 'cash'
          ? cashReceived.trim() === ''
            ? numericAmount
            : numericCashReceived
          : undefined

      let savedPayment: Payment
      if (isDemoMode) {
        const res = demoStore.recordPayment({
          memberId: selectedMember.id,
          membershipId: selectedMembership.id,
          amount: numericAmount,
          paymentMethod: paymentMethod as PaymentMethod,
          paymentDate,
          referenceId:
            paymentMethod === 'upi' || paymentMethod === 'card'
              ? referenceId.trim() || undefined
              : undefined,
          cashReceived: cashVal,
          notes: notes.trim() || undefined,
          allocations: methodAllocations,
          idempotencyKey,
          collectedBy: profile?.id || 'demo-user-id',
          collectedByName: profile?.full_name || 'Demo Staff',
          canCreatePayment: hasPermission('payments', 'create'),
          canAuthorizeOverride,
          allowExpiredOverride,
          allowOverpayment,
          overrideReason: overrideReason.trim() || undefined,
        })
        savedPayment = res.payment
      } else {
        savedPayment = await paymentService.recordPayment({
          memberId: selectedMember.id,
          membershipId: selectedMembership.id,
          amount: numericAmount,
          paymentMethod: paymentMethod as PaymentMethod,
          paymentDate,
          referenceId:
            paymentMethod === 'upi' || paymentMethod === 'card'
              ? referenceId.trim() || undefined
              : undefined,
          cashReceived: cashVal,
          notes: notes.trim() || undefined,
          allocations: methodAllocations,
          idempotencyKey,
          allowExpiredOverride,
          allowOverpayment,
          overrideReason: overrideReason.trim() || undefined,
        })
      }

      // Generate a fresh key only after completion
      setIdempotencyKey(
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `pay-${Date.now()}-${Math.random()}`
      )
      onPaymentSaved(savedPayment)
    } catch (err: any) {
      setError(err.message || 'Failed to save payment. Please try again.')
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 sm:p-4">
      <div className="h-full w-full sm:h-auto sm:max-h-[92vh] sm:max-w-4xl sm:rounded-xl border border-border bg-card shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold">Add Payment</h2>
            <p className="text-xs text-muted-foreground">
              Search an existing member, choose their membership, and record a payment transaction
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Add Payment modal"
            className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Step 1: Member Search */}
          <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <UserCheck className="h-4 w-4 text-primary" />
                1. Search & Select Member
              </h3>
              {selectedMember && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedMember(null)
                    setMemberMemberships([])
                    setSelectedMembershipId('')
                    setMemberQuery('')
                    setError(null)
                  }}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Change Member
                </button>
              )}
            </div>

            {!selectedMember ? (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <input
                    type="text"
                    value={memberQuery}
                    onChange={(e) => setMemberQuery(e.target.value)}
                    placeholder="Search by Name, Member ID (GYM-...), Mobile, DOB (YYYY-MM-DD), or Aadhaar..."
                    className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary"
                    autoFocus
                  />
                </div>

                {memberQuery.trim().length > 0 && (
                  <div className="max-h-56 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-card">
                    {matchingMembers.length === 0 ? (
                      <div className="p-4 text-center text-xs text-muted-foreground">
                        No matching members found.
                      </div>
                    ) : (
                      matchingMembers.slice(0, 8).map((m) => {
                        const mshipStatus = getMemberSummaryStatus(m)
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setSelectedMember(m)
                              setMemberQuery('')
                            }}
                            className="flex w-full items-center justify-between gap-3 p-3 text-left text-sm transition-colors hover:bg-accent"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-xs font-semibold text-primary">
                                  {m.member_code}
                                </span>
                                <span className="font-medium truncate">{m.full_name}</span>
                              </div>
                              <p className="mt-0.5 text-xs text-muted-foreground">
                                Mobile: {m.mobile} • DOB: {m.dob || '—'}
                                {m.aadhaar_number ? ` • Aadhaar: ${maskAadhaar(m.aadhaar_number)}` : ''}
                              </p>
                            </div>
                            <span
                              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize ${
                                mshipStatus === 'active' || mshipStatus === 'expiring_soon'
                                  ? 'bg-emerald-500/10 text-emerald-600'
                                  : mshipStatus === 'expired' || mshipStatus === 'cancelled'
                                  ? 'bg-rose-500/10 text-rose-600'
                                  : 'bg-amber-500/10 text-amber-600'
                              }`}
                            >
                              {mshipStatus.replace('_', ' ')}
                            </span>
                          </button>
                        )
                      })
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-primary">
                      {selectedMember.member_code}
                    </span>
                    <span className="font-semibold">{selectedMember.full_name}</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] capitalize">
                      {selectedMember.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Mobile: {selectedMember.mobile} • DOB: {selectedMember.dob || '—'}
                    {selectedMember.aadhaar_number
                      ? ` • Aadhaar: ${maskAadhaar(selectedMember.aadhaar_number)}`
                      : ''}
                  </p>
                </div>
                <CheckCircle2 className="h-5 w-5 text-primary" />
              </div>
            )}
          </div>

          {/* Step 2: Membership Selection */}
          {selectedMember && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold">2. Select Membership</h3>

              {loadingMemberships ? (
                <div className="rounded-lg border border-border p-4 text-center text-xs text-muted-foreground">
                  Loading member memberships...
                </div>
              ) : memberMemberships.length === 0 ? (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-700 dark:text-amber-400">
                  This member has no existing memberships. Please activate a membership package in the Memberships module before recording a payment.
                </div>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {memberMemberships.map((ms) => {
                    const bal = calculateMembershipBalances(ms)
                    const eligible = isMembershipEligibleWithoutOverride(ms)
                    const isSelected = selectedMembershipId === ms.id
                    const locked = !eligible && !canAuthorizeOverride

                    return (
                      <button
                        key={ms.id}
                        type="button"
                        disabled={locked}
                        onClick={() => handleSelectMembership(ms)}
                        className={`rounded-xl border p-4 text-left transition-all ${
                          isSelected
                            ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                            : locked
                            ? 'border-border bg-muted/40 opacity-65 cursor-not-allowed'
                            : 'border-border bg-card hover:border-primary/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-sm">
                              {ms.plan?.name || 'Membership Plan'}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {ms.start_date} to {ms.expiry_date}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                                eligible
                                  ? 'bg-emerald-500/10 text-emerald-600'
                                  : 'bg-rose-500/10 text-rose-600'
                              }`}
                            >
                              {ms.status.replace('_', ' ')}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                bal.paymentStatus === 'paid'
                                  ? 'bg-emerald-500/10 text-emerald-600'
                                  : bal.paymentStatus === 'partially_paid'
                                  ? 'bg-amber-500/10 text-amber-600'
                                  : 'bg-muted text-muted-foreground'
                              }`}
                            >
                              {bal.paymentStatus === 'paid'
                                ? 'Paid'
                                : bal.paymentStatus === 'partially_paid'
                                ? 'Partially Paid'
                                : 'Pending'}
                            </span>
                          </div>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 border-t border-border pt-2.5 text-xs">
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Original:</span>
                            <span>{formatCurrency((ms as any).original_amount ?? ms.original_price ?? 0)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Discount:</span>
                            <span className="text-emerald-600">
                              -{formatCurrency(ms.discount_amount)}
                            </span>
                          </div>
                          <div className="flex justify-between font-medium">
                            <span className="text-muted-foreground">Final Payable:</span>
                            <span>{formatCurrency(bal.finalPrice)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Already Paid:</span>
                            <span>{formatCurrency(bal.paidAmount)}</span>
                          </div>
                          <div className="col-span-2 mt-1 flex justify-between border-t border-dashed border-border pt-1.5 font-semibold">
                            <span>Outstanding Balance:</span>
                            <span
                              className={
                                bal.outstandingBalance > 0 ? 'text-amber-600' : 'text-emerald-600'
                              }
                            >
                              {formatCurrency(bal.outstandingBalance)}
                            </span>
                          </div>
                        </div>

                        {!eligible && (
                          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-rose-600">
                            <Lock className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              {canAuthorizeOverride
                                ? 'Expired/inactive — authorized override required'
                                : 'Expired/inactive — requires Admin/Accountant authorization'}
                            </span>
                          </div>
                        )}
                      </button>
                    )
                  })}
                </div>
              )}

              {/* Expired/Inactive Override Control for Authorized Roles */}
              {selectedMembership && !isMembershipEligibleWithoutOverride(selectedMembership) && (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2 text-xs">
                  <label className="flex items-center gap-2 font-medium text-amber-800 dark:text-amber-300">
                    <input
                      type="checkbox"
                      checked={allowExpiredOverride}
                      onChange={(e) => setAllowExpiredOverride(e.target.checked)}
                    />
                    <ShieldCheck className="h-4 w-4" />
                    Authorize payment against {selectedMembership.status} membership
                  </label>
                </div>
              )}
            </div>
          )}

          {/* Step 3 & 4: Payment Details, Methods & Live Balance Calculation */}
          {selectedMembership && selectedBalances && (
            <div className="grid gap-6 lg:grid-cols-5">
              <div className="space-y-4 lg:col-span-3">
                <h3 className="text-sm font-semibold">3. Payment Details & Method</h3>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="text-xs font-medium">Payment Amount (₹) *</label>
                      {selectedBalances.outstandingBalance > 0 && (
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const full = String(selectedBalances.outstandingBalance)
                              setPaymentAmount(full)
                              if (paymentMethod === 'cash') setCashReceived(full)
                            }}
                            className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary hover:bg-primary/20"
                          >
                            Full ({formatCurrency(selectedBalances.outstandingBalance)})
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const half = String(
                                roundCurrency(selectedBalances.outstandingBalance / 2)
                              )
                              setPaymentAmount(half)
                              if (paymentMethod === 'cash') setCashReceived(half)
                            }}
                            className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium hover:bg-accent"
                          >
                            50%
                          </button>
                        </div>
                      )}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={paymentAmount}
                      onChange={(e) => setPaymentAmount(e.target.value)}
                      placeholder="0.00"
                      required
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm font-semibold outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium">Payment Date *</label>
                    <input
                      type="date"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      required
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                </div>

                {/* Payment Method Selector */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium">Payment Method *</label>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {PAYMENT_METHOD_OPTIONS.map((opt) => {
                      const Icon = opt.icon
                      const active = paymentMethod === opt.value
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => handlePaymentMethodChange(opt.value)}
                          className={`flex flex-col items-start rounded-lg border p-2.5 text-left transition-all ${
                            active
                              ? 'border-primary bg-primary/10 text-primary ring-1 ring-primary'
                              : 'border-border bg-background hover:bg-accent'
                          }`}
                        >
                          <Icon className="mb-1 h-4 w-4" />
                          <span className="text-xs font-semibold">{opt.label}</span>
                          <span className="text-[10px] text-muted-foreground">{opt.subtitle}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Method-Specific Fields */}
                {paymentMethod === 'upi' && (
                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      UPI Transaction / Reference ID *
                    </label>
                    <input
                      type="text"
                      value={referenceId}
                      onChange={(e) => setReferenceId(e.target.value)}
                      placeholder="e.g., UTR432198765432"
                      required
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm font-mono outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                )}

                {paymentMethod === 'cash' && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium">Cash Received (₹) *</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={cashReceived}
                        onChange={(e) => setCashReceived(e.target.value)}
                        placeholder={paymentAmount || '0.00'}
                        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>
                    <div className="flex flex-col justify-end pb-1 text-xs">
                      <span className="text-muted-foreground">Change to Return</span>
                      <span className="text-base font-bold text-foreground">
                        {formatCurrency(cashChange)}
                      </span>
                    </div>
                  </div>
                )}

                {paymentMethod === 'card' && (
                  <div>
                    <label className="mb-1 block text-xs font-medium">
                      Card Transaction / Reference Details (Optional)
                    </label>
                    <input
                      type="text"
                      value={referenceId}
                      onChange={(e) => setReferenceId(e.target.value)}
                      placeholder="e.g., Auth Code / Last 4 digits / POS RRN"
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm font-mono outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                )}

                {paymentMethod === 'mixed' && (
                  <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold">Mixed Payment Breakdown</p>
                        <p className="text-[11px] text-muted-foreground">
                          Combined row amounts must match the total payment amount
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={addMixedRow}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium hover:bg-accent"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Row
                      </button>
                    </div>

                    <div className="space-y-2">
                      {mixedRows.map((row, idx) => (
                        <div
                          key={row.id}
                          className="grid grid-cols-12 items-center gap-2 rounded-lg border border-border bg-card p-2"
                        >
                          <div className="col-span-4 sm:col-span-3">
                            <select
                              aria-label={`Split row ${idx + 1} method`}
                              value={row.method}
                              onChange={(e) =>
                                updateMixedRow(row.id, {
                                  method: e.target.value as AllocationMethod,
                                })
                              }
                              className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-xs"
                            >
                              <option value="upi">UPI</option>
                              <option value="cash">Cash</option>
                              <option value="card">Card</option>
                            </select>
                          </div>
                          <div className="col-span-4 sm:col-span-3">
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              aria-label={`Split row ${idx + 1} amount`}
                              value={row.amount || ''}
                              onChange={(e) =>
                                updateMixedRow(row.id, { amount: Number(e.target.value) })
                              }
                              placeholder="Amount"
                              className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-xs font-semibold"
                            />
                          </div>
                          <div className="col-span-3 sm:col-span-5">
                            <input
                              type="text"
                              aria-label={`Split row ${idx + 1} reference`}
                              value={row.reference_id || ''}
                              onChange={(e) =>
                                updateMixedRow(row.id, { reference_id: e.target.value })
                              }
                              placeholder={
                                row.method === 'upi'
                                  ? 'UPI Ref ID *'
                                  : row.method === 'card'
                                  ? 'Card Ref (opt)'
                                  : 'Cash note (opt)'
                              }
                              className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-xs"
                            />
                          </div>
                          <div className="col-span-1 flex justify-end">
                            <button
                              type="button"
                              disabled={mixedRows.length <= 1}
                              onClick={() => removeMixedRow(row.id)}
                              aria-label={`Remove split row ${idx + 1}`}
                              className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-30"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">Split Total:</span>
                        <span className="font-bold">{formatCurrency(mixedTotal)}</span>
                        <span
                          className={
                            mixedValidation?.valid
                              ? 'text-emerald-600 font-medium'
                              : 'text-amber-600 font-medium'
                          }
                        >
                          {mixedValidation?.valid
                            ? '✓ Matches payment amount'
                            : `(Target: ${formatCurrency(numericAmount)})`}
                        </span>
                      </div>
                      {!mixedValidation?.valid && mixedTotal > 0 && (
                        <button
                          type="button"
                          onClick={syncAmountToMixedTotal}
                          className="text-xs font-medium text-primary hover:underline"
                        >
                          Set payment amount to {formatCurrency(mixedTotal)}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Notes (Optional)</label>
                    <input
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Installment note, remarks..."
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Received By</label>
                    <input
                      type="text"
                      readOnly
                      value={`${profile?.full_name || 'Logged-in Staff'}${
                        profile?.role?.name ? ` (${profile.role.name})` : ''
                      }`}
                      className="w-full rounded-lg border border-input bg-muted/50 px-3 py-2 text-sm text-muted-foreground outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Live Calculation Summary Column */}
              <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4 lg:col-span-2 h-fit">
                <h3 className="text-sm font-semibold">4. Balance Calculation</h3>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Package</span>
                    <span className="font-medium text-right">{selectedMembership.plan?.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Original Amount</span>
                    <span>{formatCurrency((selectedMembership as any).original_amount ?? selectedMembership.original_price ?? 0)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Discount</span>
                    <span className="text-emerald-600">
                      -{formatCurrency(selectedMembership.discount_amount)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-border pt-2 font-semibold">
                    <span>Final Membership Price</span>
                    <span>{formatCurrency(selectedBalances.finalPrice)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Total Successful Paid</span>
                    <span>{formatCurrency(selectedBalances.paidAmount)}</span>
                  </div>
                  <div className="flex justify-between font-medium text-primary">
                    <span>Current Payment</span>
                    <span>+{formatCurrency(numericAmount)}</span>
                  </div>
                  <div className="flex justify-between border-t border-border pt-2 text-sm font-bold">
                    <span>Remaining Balance</span>
                    <span
                      className={
                        (liveCalculation?.remainingBalance ?? 0) > 0
                          ? 'text-amber-600'
                          : 'text-emerald-600'
                      }
                    >
                      {formatCurrency(liveCalculation?.remainingBalance ?? 0)}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1">
                    <span className="text-muted-foreground">Resulting Status</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        liveCalculation?.resultingPaymentStatus === 'paid'
                          ? 'bg-emerald-500/10 text-emerald-600'
                          : liveCalculation?.resultingPaymentStatus === 'partially_paid'
                          ? 'bg-amber-500/10 text-amber-600'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {liveCalculation?.resultingPaymentStatus === 'paid'
                        ? 'Paid'
                        : liveCalculation?.resultingPaymentStatus === 'partially_paid'
                        ? 'Partially Paid'
                        : 'Pending'}
                    </span>
                  </div>
                </div>

                {/* Overpayment Guard */}
                {liveCalculation?.isOverpayment && (
                  <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300 space-y-2">
                    <p className="font-semibold">
                      Overpayment by {formatCurrency(liveCalculation.overpaymentAmount)}
                    </p>
                    {canAuthorizeOverride ? (
                      <label className="flex items-center gap-2 font-medium">
                        <input
                          type="checkbox"
                          checked={allowOverpayment}
                          onChange={(e) => setAllowOverpayment(e.target.checked)}
                        />
                        Allow Overpayment (Authorized)
                      </label>
                    ) : (
                      <p>Only Admin / Accountant / Super Admin can authorize overpayment.</p>
                    )}
                  </div>
                )}

                {/* Override Reason when any override is active */}
                {canAuthorizeOverride && (allowExpiredOverride || allowOverpayment) && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-amber-700 dark:text-amber-300">
                      Authorization Reason *
                    </label>
                    <input
                      type="text"
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder="Reason for audit log..."
                      required
                      className="w-full rounded-lg border border-amber-500/50 bg-background px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                submitting ||
                !selectedMember ||
                !selectedMembership ||
                numericAmount <= 0 ||
                (paymentMethod === 'mixed' && !mixedValidation?.valid) ||
                (Boolean(liveCalculation?.isOverpayment) && (!canAuthorizeOverride || !allowOverpayment))
              }
              className="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {submitting ? 'Saving Payment...' : 'Save Payment & View Receipt'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
