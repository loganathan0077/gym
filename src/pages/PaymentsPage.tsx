import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import { memberService } from '@/services/memberService'
import { paymentService } from '@/services/paymentService'
import {
  canAuthorizePaymentOverrides,
  formatCurrency,
  formatPaymentMethodLabel,
} from '@/lib/payment-utils'
import { AddPaymentModal } from '@/components/AddPaymentModal'
import { PrintablePaymentReceipt } from '@/components/PrintablePaymentReceipt'
import type { Member, Membership, Organization, Payment } from '@/types/database'
import {
  Plus,
  Receipt,
  RotateCcw,
  Search,
  X,
} from 'lucide-react'

export function PaymentsPage() {
  const {
    profile,
    organization: activeOrganization,
    organizationSettings,
    activeBranchFilterIds,
    hasPermission,
    hasRole,
    isDemoMode,
  } = useAuth()
  const orgId = activeOrganization?.id || profile?.organization_id || (isDemoMode ? 'demo-org-id' : '')
  const canCreatePayment = hasPermission('payments', 'create')
  const canAuthorizeAdjustment = canAuthorizePaymentOverrides(hasPermission, hasRole)

  const [payments, setPayments] = useState<Payment[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [memberships, setMemberships] = useState<Membership[]>([])
  const [organization, setOrganization] = useState<Organization | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Table Filters
  const [search, setSearch] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [methodFilter, setMethodFilter] = useState<string>('all')
  const [typeFilter, setTypeFilter] = useState<string>('all')

  // Modals
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null)
  const [adjustPayment, setAdjustPayment] = useState<Payment | null>(null)
  const [adjustMode, setAdjustMode] = useState<'refund' | 'correction'>('refund')
  const [adjustAmount, setAdjustAmount] = useState('')
  const [adjustReason, setAdjustReason] = useState('')
  const [adjustSubmitting, setAdjustSubmitting] = useState(false)
  const [adjustError, setAdjustError] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      if (isDemoMode) {
        setPayments(demoStore.getPayments(orgId, activeBranchFilterIds))
        setMembers(demoStore.getMembers(orgId, activeBranchFilterIds))
        setMemberships(demoStore.getMemberships(orgId, activeBranchFilterIds))
        setOrganization(demoStore.getOrganization(orgId))
        return
      }

      const [payList, memList, msList, org] = await Promise.all([
        paymentService.list(orgId, activeBranchFilterIds),
        memberService.list(orgId, activeBranchFilterIds),
        paymentService.listAllMemberships(orgId, activeBranchFilterIds),
        paymentService.getOrganization(orgId),
      ])
      setPayments(payList)
      setMembers(memList)
      setMemberships(msList)
      setOrganization(org)
    } catch (err: any) {
      setError(err.message || 'Failed to load payments')
    } finally {
      setLoading(false)
    }
  }, [activeBranchFilterIds, isDemoMode, orgId])

  useEffect(() => {
    loadData()
    if (!isDemoMode) return
    return demoStore.subscribe(() => {
      setPayments(demoStore.getPayments(orgId, activeBranchFilterIds))
      setMembers(demoStore.getMembers(orgId, activeBranchFilterIds))
      setMemberships(demoStore.getMemberships(orgId, activeBranchFilterIds))
      setOrganization(demoStore.getOrganization(orgId))
    })
  }, [activeBranchFilterIds, isDemoMode, loadData, orgId])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return payments.filter((p) => {
      const matchesSearch =
        !q ||
        ((p as any).receipt_number || p.transaction_code || '').toLowerCase().includes(q) ||
        (p.member?.full_name || '').toLowerCase().includes(q) ||
        (p.member?.member_code || '').toLowerCase().includes(q) ||
        (p.member?.mobile || '').includes(q) ||
        (p.membership?.plan?.name || '').toLowerCase().includes(q)

      const paymentDay = (p.payment_date || '').slice(0, 10)
      const matchesFrom = !dateFrom || paymentDay >= dateFrom
      const matchesTo = !dateTo || paymentDay <= dateTo
      const matchesMethod = methodFilter === 'all' || p.payment_method === methodFilter
      const matchesType = typeFilter === 'all' || p.payment_type === typeFilter

      return matchesSearch && matchesFrom && matchesTo && matchesMethod && matchesType
    })
  }, [payments, search, dateFrom, dateTo, methodFilter, typeFilter])

  const hasActiveFilters =
    Boolean(search.trim()) ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    methodFilter !== 'all' ||
    typeFilter !== 'all'

  const clearFilters = () => {
    setSearch('')
    setDateFrom('')
    setDateTo('')
    setMethodFilter('all')
    setTypeFilter('all')
  }

  const handlePaymentSaved = async (savedPayment: Payment) => {
    setAddModalOpen(false)
    if (isDemoMode) {
      setPayments(demoStore.getPayments(orgId, activeBranchFilterIds))
      setMembers(demoStore.getMembers(orgId, activeBranchFilterIds))
      setMemberships(demoStore.getMemberships(orgId, activeBranchFilterIds))
    } else {
      await loadData()
    }
    setReceiptPayment(savedPayment)
  }

  const openAdjustmentModal = (payment: Payment) => {
    setAdjustPayment(payment)
    setAdjustMode('refund')
    setAdjustAmount(String(payment.amount))
    setAdjustReason('')
    setAdjustError(null)
  }

  const handleAdjustmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!adjustPayment || adjustSubmitting) return
    setAdjustError(null)
    setAdjustSubmitting(true)
    try {
      if (isDemoMode) {
        if (adjustMode === 'refund') {
          demoStore.refundPayment({
            paymentId: adjustPayment.id,
            amount: Number(adjustAmount),
            reason: adjustReason,
            actorId: profile?.id || 'demo-user-id',
            canApprove: canAuthorizeAdjustment,
          })
        } else {
          demoStore.logCorrection({
            paymentId: adjustPayment.id,
            note: adjustReason,
            actorId: profile?.id || 'demo-user-id',
            canApprove: canAuthorizeAdjustment,
          })
        }
        setPayments(demoStore.getPayments())
        setMemberships(demoStore.getMemberships())
      } else {
        if (adjustMode === 'refund') {
          await paymentService.processRefund(adjustPayment.id, Number(adjustAmount), adjustReason)
        } else {
          await paymentService.logCorrection(adjustPayment.id, adjustReason)
        }
        await loadData()
      }
      setAdjustPayment(null)
    } catch (err: any) {
      setAdjustError(err.message || 'Failed to record adjustment')
    } finally {
      setAdjustSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Heading & + Add Payment Action */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Payments & Receipts</h1>
          <p className="text-sm text-muted-foreground">
            View permitted payment transactions, collect installments, and generate receipts
          </p>
        </div>
        {canCreatePayment && (
          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-xs hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            Add Payment
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Search & Filters Bar */}
      <div className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative sm:col-span-2">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search receipt #, member name, ID, or mobile..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        <div>
          <input
            type="date"
            aria-label="Filter from date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        <div>
          <input
            type="date"
            aria-label="Filter to date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        <div>
          <select
            aria-label="Filter by payment method"
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="all">All Methods</option>
            <option value="upi">UPI</option>
            <option value="cash">Cash</option>
            <option value="card">Card</option>
            <option value="mixed">Mixed</option>
            <option value="bank_transfer">Bank Transfer</option>
          </select>
        </div>

        <div className="flex gap-2">
          <select
            aria-label="Filter by payment type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="all">All Types</option>
            <option value="full">Full Payment</option>
            <option value="partial">Partial / Installment</option>
            <option value="advance">Advance</option>
          </select>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              title="Clear filters"
              className="rounded-lg border border-border px-2.5 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Payments Table */}
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Receipt #</th>
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">Package</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Method</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Received By</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">
                  Loading payments...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">
                  No matching payment transactions found.
                </td>
              </tr>
            ) : (
              filtered.map((p) => (
                <tr key={p.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-mono text-xs font-semibold">
                    <div>{p.transaction_code}</div>
                    {p.status && p.status !== 'completed' && (
                      <span className="mt-0.5 inline-block rounded bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-sans uppercase text-rose-600">
                        {p.status}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{p.member?.full_name || '—'}</div>
                    <div className="text-xs text-muted-foreground">
                      {p.member?.member_code} {p.member?.mobile ? `• ${p.member.mobile}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-xs font-medium">
                      {p.membership?.plan?.name || '—'}
                    </div>
                    {p.remaining_balance !== undefined && (
                      <div className="text-[11px] text-muted-foreground">
                        Bal: {formatCurrency(p.remaining_balance)}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {new Date(p.payment_date).toLocaleDateString('en-IN')}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex rounded-md bg-muted px-2 py-0.5 text-[11px] font-semibold uppercase">
                      {formatPaymentMethodLabel(p.payment_method)}
                    </span>
                    {p.payment_method === 'mixed' && p.allocations && p.allocations.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {p.allocations.map((a) => (
                          <span
                            key={a.id}
                            className="rounded border border-border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground"
                          >
                            {formatPaymentMethodLabel(a.method)} {formatCurrency(a.amount)}
                          </span>
                        ))}
                      </div>
                    )}
                    {p.payment_method !== 'mixed' && p.reference_id && (
                      <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                        Ref: {p.reference_id}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium capitalize ${
                        p.payment_type === 'full'
                          ? 'bg-emerald-500/10 text-emerald-600'
                          : 'bg-amber-500/10 text-amber-600'
                      }`}
                    >
                      {p.payment_type}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-semibold">{formatCurrency(p.amount)}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {p.collected_by_name || '—'}
                  </td>
                  <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setReceiptPayment(p)}
                      className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-accent"
                    >
                      <Receipt className="h-3.5 w-3.5" /> View Receipt
                    </button>
                    {canAuthorizeAdjustment && (p.status || 'completed') === 'completed' && (
                      <button
                        type="button"
                        onClick={() => openAdjustmentModal(p)}
                        title="Record Refund or Audited Correction"
                        className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add Payment Modal */}
      {addModalOpen && (
        <AddPaymentModal
          members={members}
          allMemberships={memberships}
          existingPayments={payments}
          onClose={() => setAddModalOpen(false)}
          onPaymentSaved={handlePaymentSaved}
        />
      )}

      {/* Printable Receipt Modal */}
      {receiptPayment && (
        <PrintablePaymentReceipt
          payment={receiptPayment}
          organization={organization || activeOrganization}
          organizationSettings={organizationSettings}
          onClose={() => setReceiptPayment(null)}
        />
      )}

      {/* Audited Refund / Correction Modal (never silently edits/deletes payments) */}
      {adjustPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold">Audited Payment Adjustment</h3>
                <p className="text-xs text-muted-foreground">
                  {adjustPayment.transaction_code} • {formatCurrency(adjustPayment.amount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustPayment(null)}
                className="rounded p-1 hover:bg-accent"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {adjustError && (
              <div className="mb-3 rounded-lg bg-destructive/10 p-2.5 text-xs text-destructive">
                {adjustError}
              </div>
            )}

            <form onSubmit={handleAdjustmentSubmit} className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustMode('refund')}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                    adjustMode === 'refund'
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border'
                  }`}
                >
                  Process Refund
                </button>
                <button
                  type="button"
                  onClick={() => setAdjustMode('correction')}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                    adjustMode === 'correction'
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border'
                  }`}
                >
                  Log Correction Note
                </button>
              </div>

              {adjustMode === 'refund' && (
                <div>
                  <label className="mb-1 block text-xs font-medium">Refund Amount (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={adjustPayment.amount}
                    value={adjustAmount}
                    onChange={(e) => setAdjustAmount(e.target.value)}
                    required
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium">
                  {adjustMode === 'refund' ? 'Refund Reason *' : 'Correction Details *'}
                </label>
                <textarea
                  rows={3}
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  required
                  placeholder="Recorded permanently in audit logs..."
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustPayment(null)}
                  className="rounded-lg border border-border px-4 py-2 text-xs font-medium hover:bg-accent"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjustSubmitting}
                  className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {adjustSubmitting ? 'Recording...' : 'Confirm & Log Audit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
