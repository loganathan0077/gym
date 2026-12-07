import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { calculateMembershipDetails } from '@/lib/membership-utils'
import { memberService } from '@/services/memberService'
import { packageService } from '@/services/packageService'
import { offerService } from '@/services/offerService'
import type { Member, Membership, MembershipPlan, Offer } from '@/types/database'
import { CreditCard, Search, UserCheck, CheckCircle2, Printer, X } from 'lucide-react'

const DEMO_PLANS: MembershipPlan[] = [
  { id: 'p1', organization_id: 'demo', branch_id: null, name: '1 Month Basic', duration_value: 1, duration_unit: 'months', original_price: 2000, selling_price: 1800, status: 'active' },
  { id: 'p2', organization_id: 'demo', branch_id: null, name: '3 Months Pro', duration_value: 3, duration_unit: 'months', original_price: 5500, selling_price: 4800, status: 'active' },
  { id: 'p3', organization_id: 'demo', branch_id: null, name: '12 Months Annual', duration_value: 12, duration_unit: 'months', original_price: 18000, selling_price: 15000, status: 'active' },
]

const DEMO_OFFERS: Offer[] = [
  { id: 'o1', organization_id: 'demo', branch_id: null, name: 'New Year 20% Off', offer_type: 'percentage_discount', discount_percentage: 20, discount_amount: 0, bonus_days: 0, bonus_months: 0, start_date: '2026-01-01', end_date: '2027-01-31', usage_count: 12, is_approved: true, status: 'active' },
  { id: 'o2', organization_id: 'demo', branch_id: null, name: '+15 Bonus Days', offer_type: 'bonus_duration', discount_percentage: 0, discount_amount: 0, bonus_days: 15, bonus_months: 0, start_date: '2026-01-01', end_date: '2027-01-31', usage_count: 8, is_approved: true, status: 'active' },
  { id: 'o3', organization_id: 'demo', branch_id: null, name: 'Buy 1 Get 1 Free', offer_type: 'buy_one_get_one', discount_percentage: 0, discount_amount: 0, bonus_days: 0, bonus_months: 0, start_date: '2026-01-01', end_date: '2027-01-31', usage_count: 3, is_approved: true, status: 'active' },
]

const DEMO_MEMBERS: Member[] = [
  { id: '1', organization_id: 'demo', branch_id: 'demo-branch-1', member_code: 'GYM-1001', full_name: 'Aarav Sharma', dob: '1995-04-12', mobile: '9876543210', joining_date: '2026-10-01', status: 'active', created_at: '' },
  { id: '2', organization_id: 'demo', branch_id: 'demo-branch-1', member_code: 'GYM-1002', full_name: 'Priya Nair', dob: '1998-08-22', mobile: '9876501234', joining_date: '2026-11-15', status: 'active', created_at: '' },
  { id: '3', organization_id: 'demo', branch_id: 'demo-branch-1', member_code: 'GYM-1003', full_name: 'Rohan Verma', dob: '1992-01-30', mobile: '9811122233', joining_date: '2026-06-01', status: 'expired', created_at: '' },
]

export function MembershipsPage() {
  const { profile, isDemoMode } = useAuth()
  const [searchParams] = useSearchParams()
  const preselectedMemberId = searchParams.get('memberId')

  const [members, setMembers] = useState<Member[]>([])
  const [plans, setPlans] = useState<MembershipPlan[]>([])
  const [offers, setOffers] = useState<Offer[]>([])
  const [memberships, setMemberships] = useState<Membership[]>([])

  const [memberSearch, setMemberSearch] = useState('')
  const [selectedMember, setSelectedMember] = useState<Member | null>(null)
  const [selectedPlanId, setSelectedPlanId] = useState('')
  const [selectedOfferId, setSelectedOfferId] = useState('')
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0])
  const [amountPaid, setAmountPaid] = useState<number>(0)
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'bank_transfer' | 'card'>('cash')

  const [listSearch, setListSearch] = useState('')
  const [listStatus, setListStatus] = useState('all')
  const [page, setPage] = useState(1)
  const pageSize = 10

  const [error, setError] = useState<string | null>(null)
  const [activatedMessage, setActivatedMessage] = useState<string | null>(null)
  const [receiptData, setReceiptData] = useState<{ code: string; member: string; amount: number; method: string } | null>(null)

  useEffect(() => {
    const load = async () => {
      if (isDemoMode) {
        setMembers(DEMO_MEMBERS)
        setPlans(DEMO_PLANS)
        setOffers(DEMO_OFFERS)
        setSelectedPlanId(DEMO_PLANS[1].id)
        if (preselectedMemberId) {
          const found = DEMO_MEMBERS.find((m) => m.id === preselectedMemberId)
          if (found) setSelectedMember(found)
        }
        return
      }
      const [mems, plns, offs, mships] = await Promise.all([
        memberService.list(),
        packageService.list(),
        offerService.list(),
        supabase.from('memberships').select('*, member:members(member_code, full_name, mobile), plan:membership_plans(name)').order('created_at', { ascending: false }),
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
  }, [isDemoMode, preselectedMemberId])

  const plan = plans.find((p) => p.id === selectedPlanId) || plans[0]
  const offer = offers.find((o) => o.id === selectedOfferId) || null

  const calculation = useMemo(() => {
    if (!plan) return null
    return calculateMembershipDetails(startDate, plan, offer)
  }, [startDate, plan, offer])

  useEffect(() => {
    if (calculation) setAmountPaid(calculation.finalPrice)
  }, [calculation?.finalPrice])

  const paymentStatus = !calculation
    ? 'Pending'
    : amountPaid >= calculation.finalPrice
    ? 'Paid'
    : amountPaid > 0
    ? 'Partially Paid'
    : 'Pending'

  const matchingMembers = memberSearch.trim()
    ? members.filter(
        (m) =>
          m.full_name.toLowerCase().includes(memberSearch.toLowerCase()) ||
          m.member_code.toLowerCase().includes(memberSearch.toLowerCase()) ||
          m.mobile.includes(memberSearch) ||
          (m.dob || '').includes(memberSearch)
      )
    : []

  const handleActivate = async () => {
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

    if (isDemoMode) {
      const newMembership: Membership = {
        id: crypto.randomUUID(),
        organization_id: 'demo',
        branch_id: selectedMember.branch_id,
        member_id: selectedMember.id,
        plan_id: plan.id,
        offer_id: offer?.id || null,
        start_date: calculation.startDate,
        expiry_date: calculation.expiryDate,
        original_price: calculation.originalPrice,
        discount_amount: calculation.discountAmount,
        final_price: calculation.finalPrice,
        paid_amount: amountPaid,
        status: 'active',
        member: selectedMember,
        plan,
      }
      setMemberships((prev) => [newMembership, ...prev])
      setActivatedMessage(`Membership activated for ${selectedMember.full_name} until ${calculation.expiryDate}.`)
      if (amountPaid > 0) {
        setReceiptData({
          code: `RCP-${Date.now().toString().slice(-6)}`,
          member: selectedMember.full_name,
          amount: amountPaid,
          method: paymentMethod,
        })
      }
      return
    }

    try {
      const { data: mship, error: mErr } = await supabase
        .from('memberships')
        .insert({
          organization_id: profile?.organization_id,
          branch_id: selectedMember.branch_id,
          member_id: selectedMember.id,
          plan_id: plan.id,
          offer_id: offer?.id || null,
          start_date: calculation.startDate,
          expiry_date: calculation.expiryDate,
          original_price: calculation.originalPrice,
          discount_amount: calculation.discountAmount,
          final_price: calculation.finalPrice,
          paid_amount: amountPaid,
          status: 'active',
          created_by: profile?.id,
        })
        .select('*, member:members(member_code, full_name, mobile), plan:membership_plans(name)')
        .single()

      if (mErr) throw mErr

      if (amountPaid > 0) {
        const txCode = `RCP-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${mship.id.slice(0, 6).toUpperCase()}`
        const { error: pErr } = await supabase.from('payments').insert({
          organization_id: profile?.organization_id,
          branch_id: selectedMember.branch_id,
          member_id: selectedMember.id,
          membership_id: mship.id,
          transaction_code: txCode,
          amount: amountPaid,
          payment_method: paymentMethod,
          payment_type: amountPaid >= calculation.finalPrice ? 'full' : 'partial',
          collected_by: profile?.id,
        })
        if (pErr) throw pErr
        setReceiptData({ code: txCode, member: selectedMember.full_name, amount: amountPaid, method: paymentMethod })
      }

      setMemberships((prev) => [mship as Membership, ...prev])
      setActivatedMessage(`Membership activated for ${selectedMember.full_name} until ${calculation.expiryDate}.`)
    } catch (err: any) {
      setError(err.message || 'Failed to activate membership')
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
        <h1 className="text-2xl font-bold tracking-tight">Memberships & Activation</h1>
        <p className="text-sm text-muted-foreground">Select a member, apply package & offer, record payment, and track membership history</p>
      </div>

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
            placeholder="Search by Name, Mobile, Member ID, or DOB (YYYY-MM-DD)..."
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
                  <p className="text-xs text-muted-foreground">{m.mobile} {m.dob ? `• DOB: ${m.dob}` : ''}</p>
                </div>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs capitalize">{m.status}</span>
              </button>
            ))}
          </div>
        )}
        {selectedMember && (
          <div className="flex items-center justify-between rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm">
            <div>
              <p className="font-semibold">{selectedMember.full_name} ({selectedMember.member_code})</p>
              <p className="text-xs text-muted-foreground">Mobile: {selectedMember.mobile} • Status: {selectedMember.status}</p>
            </div>
            <button onClick={() => setSelectedMember(null)} className="text-xs text-muted-foreground hover:text-foreground">Change</button>
          </div>
        )}
      </div>

      {/* Step 2 & 3: Package, Offer, Dates & Payment */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-xl border border-border bg-card p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <CreditCard className="h-5 w-5 text-primary" />
            2. Package, Offer & Start Date
          </h2>
          <div>
            <label className="mb-1 block text-xs font-medium">Membership Package *</label>
            <select value={selectedPlanId} onChange={(e) => setSelectedPlanId(e.target.value)} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm">
              {plans.map((p) => (
                <option key={p.id} value={p.id}>{p.name} — ₹{p.selling_price} ({p.duration_value} {p.duration_unit})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Apply Approved Offer</label>
            <select value={selectedOfferId} onChange={(e) => setSelectedOfferId(e.target.value)} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm">
              <option value="">No Offer</option>
              {offers.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Membership Start Date *</label>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Amount Paid (₹)</label>
              <input type="number" min={0} value={amountPaid} onChange={(e) => setAmountPaid(Number(e.target.value))} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Payment Method</label>
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as any)} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm">
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">Card</option>
              </select>
            </div>
          </div>
          <button
            onClick={handleActivate}
            disabled={!selectedMember}
            className="w-full rounded-lg bg-primary py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            Activate Membership
          </button>
        </div>

        {calculation && (
          <div className="space-y-3 rounded-xl border border-border bg-card p-6 text-sm">
            <h2 className="text-base font-semibold">3. Calculation & Payment Summary</h2>
            <div className="flex justify-between border-b border-border pb-2"><span className="text-muted-foreground">Start Date</span><span>{calculation.startDate}</span></div>
            <div className="flex justify-between border-b border-border pb-2"><span className="text-muted-foreground">Calculated Expiry Date</span><span className="font-bold text-primary">{calculation.expiryDate}</span></div>
            <div className="flex justify-between border-b border-border pb-2"><span className="text-muted-foreground">Original Price</span><span>₹{calculation.originalPrice}</span></div>
            <div className="flex justify-between border-b border-border pb-2"><span className="text-muted-foreground">Discount</span><span className="text-emerald-600">- ₹{calculation.discountAmount}</span></div>
            <div className="flex justify-between border-b border-border pb-2 font-bold"><span>Final Payable</span><span>₹{calculation.finalPrice}</span></div>
            <div className="flex justify-between pt-1"><span className="text-muted-foreground">Payment Status</span><span className="font-semibold">{paymentStatus}</span></div>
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
              onChange={(e) => { setListSearch(e.target.value); setPage(1) }}
              className="rounded-lg border border-input bg-background px-3 py-1.5 text-sm"
            />
            <select value={listStatus} onChange={(e) => { setListStatus(e.target.value); setPage(1) }} className="rounded-lg border border-input bg-background px-3 py-1.5 text-sm">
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
                <tr><td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">No memberships found.</td></tr>
              ) : paginatedList.map((ms) => (
                <tr key={ms.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium">{ms.member?.full_name} ({ms.member?.member_code})</td>
                  <td className="px-4 py-3">{ms.plan?.name}</td>
                  <td className="px-4 py-3">{ms.start_date}</td>
                  <td className="px-4 py-3">{ms.expiry_date}</td>
                  <td className="px-4 py-3">₹{ms.final_price} (Paid: ₹{ms.paid_amount})</td>
                  <td className="px-4 py-3 capitalize">{ms.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Printable Receipt Modal */}
      {receiptData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-xl border border-border bg-card p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-semibold">Payment Receipt</h3>
              <button onClick={() => setReceiptData(null)}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-2 border-y border-border py-4 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Receipt #</span><span className="font-mono">{receiptData.code}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Member</span><span>{receiptData.member}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Method</span><span className="uppercase">{receiptData.method}</span></div>
              <div className="flex justify-between font-bold text-base pt-2"><span>Paid</span><span>₹{receiptData.amount}</span></div>
            </div>
            <div className="mt-4 flex justify-end">
              <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
                <Printer className="h-4 w-4" /> Print
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
