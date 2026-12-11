import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { addDays, format, parseISO } from 'date-fns'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import { supabase } from '@/lib/supabase'
import { calculateMembershipDetails } from '@/lib/membership-utils'
import {
  calculateMembershipBalances,
  formatCurrency,
  generateReceiptNumber,
  getTodayLocalDate,
  roundCurrency,
  searchMembers,
  validateMixedAllocations,
  type MixedAllocationDraft,
} from '@/lib/payment-utils'
import { memberService } from '@/services/memberService'
import { packageService } from '@/services/packageService'
import { offerService } from '@/services/offerService'
import { PrintablePaymentReceipt } from '@/components/PrintablePaymentReceipt'
import type {
  AllocationMethod,
  Member,
  Membership,
  MembershipPlan,
  Offer,
  Payment,
  PaymentAllocation,
} from '@/types/database'
import {
  CheckCircle2,
  CreditCard,
  Plus,
  RotateCw,
  Search,
  Trash2,
  UserCheck,
} from 'lucide-react'

function createSplitRow(method: AllocationMethod = 'upi', amount = 0): MixedAllocationDraft {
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

export function MembershipsPage() {
  const {
    profile,
    organization,
    organizationSettings,
    activeBranchFilterIds,
    isDemoMode,
  } = useAuth()
  const orgId = organization?.id || profile?.organization_id || (isDemoMode ? 'demo-org-id' : '')
  const [searchParams] = useSearchParams()
  const preselectedMemberId = searchParams.get('memberId')
  const isRenewalMode = searchParams.get('mode') === 'renew'
  const previousMembershipId = searchParams.get('previousMembershipId')

  const [members, setMembers] = useState<Member[]>([])
  const [plans, setPlans] = useState<MembershipPlan[]>([])
  const [offers, setOffers] = useState<Offer[]>([])
  const [memberships, setMemberships] = useState<Membership[]>([])

  const [memberSearch, setMemberSearch] = useState('')
  const [selectedMember, setSelectedMember] = useState<Member | null>(null)
  const [selectedPlanId, setSelectedPlanId] = useState('')
  const [selectedOfferId, setSelectedOfferId] = useState('')
  const [startDate, setStartDate] = useState(getTodayLocalDate)
  const [amountPaid, setAmountPaid] = useState<number>(0)
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'card' | 'mixed'>('cash')
  const [referenceId, setReferenceId] = useState('')
  const [cashReceived, setCashReceived] = useState<string>('')
  const [mixedRows, setMixedRows] = useState<MixedAllocationDraft[]>(() => [
    createSplitRow('upi', 0),
    createSplitRow('cash', 0),
  ])

  const [listSearch, setListSearch] = useState('')
  const [listStatus, setListStatus] = useState('all')
  const [page, setPage] = useState(1)
  const pageSize = 10

  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [activatedMessage, setActivatedMessage] = useState<string | null>(null)
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null)

  useEffect(() => {
    const load = async () => {
      if (isDemoMode) {
        const mems = demoStore.getMembers(orgId, activeBranchFilterIds)
        const plns = demoStore.getPlans(orgId, activeBranchFilterIds)
        const mships = demoStore.getMemberships(orgId, activeBranchFilterIds)
        setMembers(mems)
        setPlans(plns)
        setOffers(demoStore.getOffers(orgId, activeBranchFilterIds))
        setMemberships(mships)
        if (plns.length > 0) setSelectedPlanId(plns[1]?.id || plns[0].id)
        if (preselectedMemberId) {
          const found = mems.find((m) => m.id === preselectedMemberId)
          if (found) setSelectedMember(found)
        }
        return
      }
      let mshipQuery = supabase
        .from('gym_memberships')
        .select('*, member:gym_members(member_code, full_name, mobile), plan:gym_packages(name)')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
      if (activeBranchFilterIds && activeBranchFilterIds.length > 0) {
        mshipQuery =
          activeBranchFilterIds.length === 1
            ? mshipQuery.eq('branch_id', activeBranchFilterIds[0])
            : mshipQuery.in('branch_id', activeBranchFilterIds)
      }
      const [mems, plns, offs, mships] = await Promise.all([
        memberService.list(orgId, activeBranchFilterIds),
        packageService.list(orgId),
        offerService.list(orgId),
        mshipQuery,
      ])
      setMembers(mems)
      setPlans(plns.filter((p) => p.status === 'active'))
      setOffers(offs.filter((o) => o.status === 'active' && o.is_approved))
      setMemberships((mships.data || []) as Membership[])
      if (plns.length > 0) setSelectedPlanId(plns[0].id)
      if (preselectedMemberId) {
        const found = mems.find((m) => m.id === preselectedMemberId)
        if (found) setSelectedMember(found)
      }
    }
    load()
    if (!isDemoMode) return
    return demoStore.subscribe(() => {
      setMembers(demoStore.getMembers(orgId, activeBranchFilterIds))
      setMemberships(demoStore.getMemberships(orgId, activeBranchFilterIds))
    })
  }, [activeBranchFilterIds, isDemoMode, orgId, preselectedMemberId])

  const previousMembership = useMemo(
    () =>
      previousMembershipId
        ? memberships.find((ms) => ms.id === previousMembershipId) || null
        : null,
    [memberships, previousMembershipId]
  )

  // When renewing an upcoming membership that hasn't expired yet, default start date to day after expiry
  useEffect(() => {
    if (!isRenewalMode || !previousMembership) return
    try {
      const today = getTodayLocalDate()
      if (previousMembership.expiry_date >= today) {
        setStartDate(format(addDays(parseISO(previousMembership.expiry_date), 1), 'yyyy-MM-dd'))
      } else {
        setStartDate(today)
      }
    } catch {
      // Keep default today
    }
  }, [isRenewalMode, previousMembership])

  const plan = plans.find((p) => p.id === selectedPlanId) || plans[0]
  const offer = offers.find((o) => o.id === selectedOfferId) || null

  const calculation = useMemo(() => {
    if (!plan) return null
    return calculateMembershipDetails(startDate, plan, offer)
  }, [startDate, plan, offer])

  useEffect(() => {
    if (calculation) {
      setAmountPaid(calculation.finalPrice)
      setCashReceived(String(calculation.finalPrice))
    }
  }, [calculation?.finalPrice])

  const paymentStatus = !calculation
    ? 'Pending'
    : amountPaid >= calculation.finalPrice
    ? 'Paid'
    : amountPaid > 0
    ? 'Partially Paid'
    : 'Pending'

  const matchingMembers = memberSearch.trim() ? searchMembers(members, memberSearch) : []

  const mixedValidation = useMemo(() => {
    if (paymentMethod !== 'mixed') return null
    return validateMixedAllocations(mixedRows, amountPaid)
  }, [paymentMethod, mixedRows, amountPaid])

  const handleMethodChange = (nextMethod: 'cash' | 'upi' | 'card' | 'mixed') => {
    setPaymentMethod(nextMethod)
    setError(null)
    if (nextMethod === 'cash' && !cashReceived && amountPaid > 0) {
      setCashReceived(String(amountPaid))
    }
    if (nextMethod === 'mixed' && amountPaid > 0) {
      const currentSum = roundCurrency(mixedRows.reduce((s, r) => s + Number(r.amount || 0), 0))
      if (currentSum === 0 && mixedRows.length >= 2) {
        const half = roundCurrency(amountPaid / 2)
        const rem = roundCurrency(amountPaid - half)
        setMixedRows((prev) =>
          prev.map((r, i) => (i === 0 ? { ...r, amount: half } : i === 1 ? { ...r, amount: rem } : r))
        )
      }
    }
  }

  const handleActivate = async () => {
    if (submitting) return
    setError(null)
    setActivatedMessage(null)

    if (!selectedMember) {
      setError('Please search and select a member before activating a membership.')
      return
    }
    if (!plan || !calculation) {
      setError('Please select a membership package.')
      return
    }

    const paid = roundCurrency(Number(amountPaid || 0))
    if (isRenewalMode && calculation.finalPrice > 0 && paid <= 0) {
      setError('Payment confirmation is required to complete membership renewal.')
      return
    }
    if (paid > 0) {
      if (paymentMethod === 'upi' && !referenceId.trim()) {
        setError('Transaction / Reference ID is required for UPI payments.')
        return
      }
      if (paymentMethod === 'cash') {
        const cashVal = cashReceived.trim() === '' ? paid : roundCurrency(Number(cashReceived))
        if (cashVal < paid) {
          setError('Cash received cannot be less than the amount paid.')
          return
        }
      }
      if (paymentMethod === 'mixed') {
        const check = validateMixedAllocations(mixedRows, paid)
        if (!check.valid) {
          setError(check.error || 'Please fix the mixed payment breakdown.')
          return
        }
      }
    }

    setSubmitting(true)
    try {
      if (isDemoMode) {
        const mshipId = crypto.randomUUID()
        const bal = calculateMembershipBalances({
          final_price: calculation.finalPrice,
          paid_amount: paid,
        })
        const newMembership: Membership = {
          id: mshipId,
          organization_id: selectedMember.organization_id || orgId,
          branch_id: selectedMember.branch_id,
          member_id: selectedMember.id,
          plan_id: plan.id,
          offer_id: offer?.id || null,
          start_date: calculation.startDate,
          expiry_date: calculation.expiryDate,
          original_price: calculation.originalPrice,
          discount_amount: calculation.discountAmount,
          final_price: calculation.finalPrice,
          paid_amount: paid,
          outstanding_balance: bal.outstandingBalance,
          payment_status: bal.paymentStatus,
          status: 'active',
          member: { ...selectedMember, status: 'active' },
          plan,
          branch: demoStore.getBranches(orgId).find((b) => b.id === selectedMember.branch_id),
        }

        let initialPayment: Payment | undefined
        if (paid > 0) {
          const paymentId = crypto.randomUUID()
          const txCode = generateReceiptNumber()
          const allocations: PaymentAllocation[] =
            paymentMethod === 'mixed'
              ? mixedRows.map((row) => ({
                  id: crypto.randomUUID(),
                  organization_id: orgId,
                  payment_id: paymentId,
                  method: row.method,
                  amount: roundCurrency(row.amount),
                  reference_id: row.reference_id?.trim() || null,
                  cash_received: row.method === 'cash' ? roundCurrency(row.amount) : null,
                }))
              : []

          initialPayment = {
            id: paymentId,
            organization_id: selectedMember.organization_id || orgId,
            branch_id: selectedMember.branch_id,
            member_id: selectedMember.id,
            membership_id: mshipId,
            transaction_code: txCode,
            amount: paid,
            payment_method: paymentMethod,
            payment_type: paid >= calculation.finalPrice ? 'full' : 'partial',
            payment_date: new Date().toISOString(),
            reference_id:
              paymentMethod === 'upi' || paymentMethod === 'card'
                ? referenceId.trim() || null
                : null,
            cash_received:
              paymentMethod === 'cash'
                ? cashReceived.trim() === ''
                  ? paid
                  : roundCurrency(Number(cashReceived))
                : null,
            previous_paid_amount: 0,
            remaining_balance: bal.outstandingBalance,
            collected_by: profile?.id || 'demo-user-id',
            collected_by_name: profile?.full_name || 'Demo Staff',
            status: 'completed',
            member: { ...selectedMember, status: 'active' },
            membership: newMembership,
            branch: newMembership.branch,
            allocations,
          }
          setReceiptPayment(initialPayment)
        }

        demoStore.addMembership(newMembership, initialPayment, {
          isRenewal: isRenewalMode,
          previousMembershipId: previousMembershipId || undefined,
          actorId: profile?.id,
        })
        setMemberships(demoStore.getMemberships(orgId, activeBranchFilterIds))
        setActivatedMessage(
          `${isRenewalMode ? 'Membership renewed' : 'Membership activated'} for ${
            selectedMember.full_name
          } until ${calculation.expiryDate}.`
        )
        return
      }

      // Supabase mode: insert new membership (never overwriting previous history)
      const { data: mship, error: mErr } = await supabase
        .from('gym_memberships')
        .insert({
          organization_id: orgId,
          branch_id: selectedMember.branch_id,
          member_id: selectedMember.id,
          plan_id: plan.id,
          offer_id: offer?.id || null,
          start_date: calculation.startDate,
          expiry_date: calculation.expiryDate,
          original_price: calculation.originalPrice,
          discount_amount: calculation.discountAmount,
          final_price: calculation.finalPrice,
          paid_amount: paid,
          status: 'active',
          created_by: profile?.id,
        })
        .select('*, member:gym_members(member_code, full_name, mobile), plan:gym_packages(name)')
        .single()

      if (mErr) throw mErr

      // Record membership transaction snapshot
      await supabase.from('membership_transactions').insert({
        organization_id: orgId,
        branch_id: selectedMember.branch_id,
        membership_id: mship.id,
        member_id: selectedMember.id,
        plan_name: plan.name,
        duration_value: plan.duration_value,
        duration_unit: plan.duration_unit,
        bonus_days: calculation.bonusDays,
        bonus_months: calculation.bonusMonths,
        offer_name: offer?.name || null,
        original_price: calculation.originalPrice,
        discount_amount: calculation.discountAmount,
        final_price: calculation.finalPrice,
        transaction_type: isRenewalMode ? 'renewal' : 'new',
        created_by: profile?.id,
      })

      // Update member status to active
      await supabase
        .from('gym_members')
        .update({ status: 'active', updated_at: new Date().toISOString() })
        .eq('id', selectedMember.id)

      if (paid > 0) {
        const txCode = generateReceiptNumber()
        const { data: payRow, error: pErr } = await supabase
          .from('gym_payments')
          .insert({
            organization_id: orgId,
            branch_id: selectedMember.branch_id,
            member_id: selectedMember.id,
            membership_id: mship.id,
            transaction_code: txCode,
            amount: paid,
            payment_method: paymentMethod,
            payment_type: paid >= calculation.finalPrice ? 'full' : 'partial',
            reference_id:
              paymentMethod === 'upi' || paymentMethod === 'card'
                ? referenceId.trim() || null
                : null,
            cash_received:
              paymentMethod === 'cash'
                ? cashReceived.trim() === ''
                  ? paid
                  : roundCurrency(Number(cashReceived))
                : null,
            previous_paid_amount: 0,
            remaining_balance: Math.max(0, calculation.finalPrice - paid),
            collected_by: profile?.id,
            collected_by_name: profile?.full_name,
            status: 'completed',
          })
          .select()
          .single()
        if (pErr) throw pErr

        if (paymentMethod === 'mixed' && payRow) {
          await supabase.from('payment_allocations').insert(
            mixedRows.map((row) => ({
              organization_id: orgId,
              payment_id: payRow.id,
              method: row.method,
              amount: roundCurrency(row.amount),
              reference_id: row.reference_id?.trim() || null,
              cash_received: row.method === 'cash' ? roundCurrency(row.amount) : null,
            }))
          )
        }

        if (payRow) {
          setReceiptPayment({
            ...(payRow as Payment),
            member: selectedMember,
            membership: mship as Membership,
          })
        }
      }

      // Audit log for renewal/activation
      await supabase.from('audit_logs').insert({
        organization_id: orgId,
        branch_id: selectedMember.branch_id,
        user_id: profile?.id,
        action: isRenewalMode ? 'MEMBERSHIP_RENEW' : 'MEMBERSHIP_ACTIVATE',
        module: 'memberships',
        record_id: mship.id,
        old_values: previousMembershipId ? { previous_membership_id: previousMembershipId } : null,
        new_values: {
          member_id: selectedMember.id,
          plan_id: plan.id,
          expiry_date: calculation.expiryDate,
          final_price: calculation.finalPrice,
          paid_amount: paid,
        },
      })

      setMemberships((prev) => [mship as Membership, ...prev])
      setActivatedMessage(
        `${isRenewalMode ? 'Membership renewed' : 'Membership activated'} for ${
          selectedMember.full_name
        } until ${calculation.expiryDate}.`
      )
    } catch (err: any) {
      setError(err.message || 'Failed to activate membership')
    } finally {
      setSubmitting(false)
    }
  }

  const filteredList = memberships.filter((ms) => {
    const matchSearch =
      (ms.member?.full_name || '').toLowerCase().includes(listSearch.toLowerCase()) ||
      (ms.member?.member_code || '').toLowerCase().includes(listSearch.toLowerCase()) ||
      (ms.member?.mobile || '').includes(listSearch)
    const matchStatus = listStatus === 'all' || ms.status === listStatus
    return matchSearch && matchStatus
  })

  const paginatedList = filteredList.slice((page - 1) * pageSize, page * pageSize)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {isRenewalMode ? 'Renew Membership' : 'Memberships & Activation'}
        </h1>
        <p className="text-sm text-muted-foreground">
          Select a member, apply package & offer, record payment, and track membership history
        </p>
      </div>

      {isRenewalMode && previousMembership && (
        <div className="flex items-start gap-3 rounded-xl border border-primary/30 bg-primary/5 p-4 text-sm">
          <RotateCw className="mt-0.5 h-5 w-5 text-primary shrink-0" />
          <div>
            <p className="font-semibold text-primary">
              Renewing Membership — Previous record will be preserved
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Previous Plan: <strong>{previousMembership.plan?.name || 'Plan'}</strong> • Expired:{' '}
              <strong>{previousMembership.expiry_date}</strong>
            </p>
          </div>
        </div>
      )}

      {error && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
      {activatedMessage && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-600">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{activatedMessage}</span>
        </div>
      )}

      {/* Step 1: Mandatory Member Selection */}
      <div className="rounded-xl border border-border bg-card p-6 space-y-4">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <UserCheck className="h-5 w-5 text-primary" />
          1. Select Member (Required)
        </h2>
        <div className="relative max-w-lg">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search by Name, Mobile, Member ID, DOB, or Aadhaar..."
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
            className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        {matchingMembers.length > 0 && (
          <div className="divide-y divide-border rounded-lg border border-border max-w-lg">
            {matchingMembers.slice(0, 5).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setSelectedMember(m)
                  setMemberSearch('')
                }}
                className="flex w-full items-center justify-between p-3 text-left text-sm hover:bg-accent"
              >
                <div>
                  <span className="font-mono font-medium mr-2">{m.member_code}</span>
                  <span className="font-medium">{m.full_name}</span>
                  <p className="text-xs text-muted-foreground">
                    {m.mobile} {m.dob ? `• DOB: ${m.dob}` : ''}
                  </p>
                </div>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs capitalize">{m.status}</span>
              </button>
            ))}
          </div>
        )}
        {selectedMember && (
          <div className="flex items-center justify-between rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm">
            <div>
              <p className="font-semibold">
                {selectedMember.full_name} ({selectedMember.member_code})
              </p>
              <p className="text-xs text-muted-foreground">
                Mobile: {selectedMember.mobile} • Status: {selectedMember.status}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedMember(null)}
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Change
            </button>
          </div>
        )}
      </div>

      {/* Step 2 & 3: Package, Offer, Dates & Payment */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-xl border border-border bg-card p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <CreditCard className="h-5 w-5 text-primary" />
            2. Package, Offer & Payment
          </h2>
          <div>
            <label className="mb-1 block text-xs font-medium">Membership Package *</label>
            <select
              value={selectedPlanId}
              onChange={(e) => setSelectedPlanId(e.target.value)}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
            >
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — ₹{p.selling_price} ({p.duration_value} {p.duration_unit})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Apply Approved Offer</label>
            <select
              value={selectedOfferId}
              onChange={(e) => setSelectedOfferId(e.target.value)}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="">No Offer</option>
              {offers.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Membership Start Date *</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Amount Paid (₹)</label>
              <input
                type="number"
                min={0}
                value={amountPaid}
                onChange={(e) => setAmountPaid(Number(e.target.value))}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => handleMethodChange(e.target.value as any)}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="mixed">Mixed</option>
              </select>
            </div>
          </div>

          {paymentMethod === 'upi' && (
            <div>
              <label className="mb-1 block text-xs font-medium">UPI Transaction / Reference ID *</label>
              <input
                type="text"
                value={referenceId}
                onChange={(e) => setReferenceId(e.target.value)}
                placeholder="e.g., UTR4321987654"
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm font-mono"
              />
            </div>
          )}

          {paymentMethod === 'cash' && (
            <div>
              <label className="mb-1 block text-xs font-medium">Cash Received (₹)</label>
              <input
                type="number"
                min={0}
                value={cashReceived}
                onChange={(e) => setCashReceived(e.target.value)}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
              />
            </div>
          )}

          {paymentMethod === 'card' && (
            <div>
              <label className="mb-1 block text-xs font-medium">Card Reference (Optional)</label>
              <input
                type="text"
                value={referenceId}
                onChange={(e) => setReferenceId(e.target.value)}
                placeholder="Auth code / RRN"
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm font-mono"
              />
            </div>
          )}

          {paymentMethod === 'mixed' && (
            <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Mixed Payment Split</span>
                <button
                  type="button"
                  onClick={() => setMixedRows((prev) => [...prev, createSplitRow('card', 0)])}
                  className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 text-[11px]"
                >
                  <Plus className="h-3 w-3" /> Add Row
                </button>
              </div>
              {mixedRows.map((row, idx) => (
                <div key={row.id} className="grid grid-cols-12 items-center gap-1.5">
                  <select
                    aria-label={`Renewal split row ${idx + 1} method`}
                    value={row.method}
                    onChange={(e) =>
                      setMixedRows((prev) =>
                        prev.map((r) =>
                          r.id === row.id ? { ...r, method: e.target.value as AllocationMethod } : r
                        )
                      )
                    }
                    className="col-span-3 rounded border border-input bg-background px-1.5 py-1 text-xs"
                  >
                    <option value="upi">UPI</option>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    aria-label={`Renewal split row ${idx + 1} amount`}
                    value={row.amount || ''}
                    onChange={(e) =>
                      setMixedRows((prev) =>
                        prev.map((r) =>
                          r.id === row.id ? { ...r, amount: Number(e.target.value) } : r
                        )
                      )
                    }
                    placeholder="Amount"
                    className="col-span-4 rounded border border-input bg-background px-2 py-1 text-xs"
                  />
                  <input
                    type="text"
                    aria-label={`Renewal split row ${idx + 1} reference`}
                    value={row.reference_id || ''}
                    onChange={(e) =>
                      setMixedRows((prev) =>
                        prev.map((r) => (r.id === row.id ? { ...r, reference_id: e.target.value } : r))
                      )
                    }
                    placeholder={row.method === 'upi' ? 'UTR *' : 'Ref'}
                    className="col-span-4 rounded border border-input bg-background px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    disabled={mixedRows.length <= 1}
                    onClick={() => setMixedRows((prev) => prev.filter((r) => r.id !== row.id))}
                    className="col-span-1 text-muted-foreground hover:text-destructive disabled:opacity-30"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              {mixedValidation && (
                <p
                  className={`text-[11px] font-medium ${
                    mixedValidation.valid ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                >
                  {mixedValidation.valid
                    ? `✓ Split total matches ${formatCurrency(amountPaid)}`
                    : mixedValidation.error}
                </p>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleActivate}
            disabled={!selectedMember || submitting}
            className="w-full rounded-lg bg-primary py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {submitting
              ? 'Processing...'
              : isRenewalMode
              ? 'Complete Renewal & Record Payment'
              : 'Activate Membership'}
          </button>
        </div>

        {calculation && (
          <div className="space-y-3 rounded-xl border border-border bg-card p-6 text-sm h-fit">
            <h2 className="text-base font-semibold">3. Calculation & Payment Summary</h2>
            <div className="flex justify-between border-b border-border pb-2">
              <span className="text-muted-foreground">Start Date</span>
              <span>{calculation.startDate}</span>
            </div>
            <div className="flex justify-between border-b border-border pb-2">
              <span className="text-muted-foreground">Calculated Expiry Date</span>
              <span className="font-bold text-primary">{calculation.expiryDate}</span>
            </div>
            <div className="flex justify-between border-b border-border pb-2">
              <span className="text-muted-foreground">Original Price</span>
              <span>{formatCurrency(calculation.originalPrice)}</span>
            </div>
            <div className="flex justify-between border-b border-border pb-2">
              <span className="text-muted-foreground">Discount</span>
              <span className="text-emerald-600">- {formatCurrency(calculation.discountAmount)}</span>
            </div>
            <div className="flex justify-between border-b border-border pb-2 font-bold">
              <span>Final Payable</span>
              <span>{formatCurrency(calculation.finalPrice)}</span>
            </div>
            <div className="flex justify-between pt-1">
              <span className="text-muted-foreground">Payment Status</span>
              <span className="font-semibold">{paymentStatus}</span>
            </div>
          </div>
        )}
      </div>

      {/* Membership List */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-semibold">Membership List</h2>
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Search member..."
              value={listSearch}
              onChange={(e) => {
                setListSearch(e.target.value)
                setPage(1)
              }}
              className="rounded-lg border border-input bg-background px-3 py-1.5 text-sm"
            />
            <select
              value={listStatus}
              onChange={(e) => {
                setListStatus(e.target.value)
                setPage(1)
              }}
              className="rounded-lg border border-input bg-background px-3 py-1.5 text-sm"
            >
              <option value="all">All</option>
              <option value="active">Active</option>
              <option value="expired">Expired</option>
            </select>
          </div>
        </div>
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Package</th>
                <th className="px-4 py-3">Start Date</th>
                <th className="px-4 py-3">Expiry Date</th>
                <th className="px-4 py-3">Amount</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {paginatedList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">
                    No memberships found.
                  </td>
                </tr>
              ) : (
                paginatedList.map((ms) => (
                  <tr key={ms.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-medium">
                      {ms.member?.full_name} ({ms.member?.member_code})
                    </td>
                    <td className="px-4 py-3">{ms.plan?.name}</td>
                    <td className="px-4 py-3">{ms.start_date}</td>
                    <td className="px-4 py-3">{ms.expiry_date}</td>
                    <td className="px-4 py-3">
                      {formatCurrency(ms.final_price)} (Paid: {formatCurrency(ms.paid_amount)})
                    </td>
                    <td className="px-4 py-3 capitalize">{ms.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Printable Payment Receipt */}
      {receiptPayment && (
        <PrintablePaymentReceipt
          payment={receiptPayment}
          organization={organization}
          organizationSettings={organizationSettings}
          onClose={() => setReceiptPayment(null)}
        />
      )}
    </div>
  )
}
