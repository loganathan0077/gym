import { supabase } from '@/lib/supabase'
import type {
  AllocationMethod,
  Membership,
  Organization,
  Payment,
  PaymentMethod,
} from '@/types/database'

const PAYMENT_SELECT = `
  *,
  member:gym_members(id, member_code, full_name, mobile, dob, status),
  membership:gym_memberships(
    id, package_id, start_date, expiry_date, original_amount, discount_amount, final_amount, paid_amount, outstanding_balance, payment_status, status,
    plan:gym_packages(id, name, duration_value, duration_unit)
  ),
  branch:gym_branches(id, name, code, address, contact_number, email),
  allocations:gym_payment_allocations(id, organization_id, branch_id, payment_id, method, amount, reference_id, created_at)
`

export interface CreatePaymentRpcInput {
  memberId: string
  membershipId: string
  amount: number
  paymentMethod: PaymentMethod
  paymentDate: string
  referenceId?: string
  cashReceived?: number
  notes?: string
  allocations?: Array<{
    method: AllocationMethod
    amount: number
    reference_id?: string
    cash_received?: number
  }>
  idempotencyKey?: string
  allowExpiredOverride?: boolean
  allowOverpayment?: boolean
  overrideReason?: string
}

export const paymentService = {
  async list(organizationId?: string, branchIds?: string[] | null): Promise<Payment[]> {
    let query = supabase
      .from('gym_payments')
      .select(PAYMENT_SELECT)
      .order('payment_date', { ascending: false })
    if (organizationId) query = query.eq('organization_id', organizationId)
    if (branchIds && branchIds.length > 0) {
      query = branchIds.length === 1 ? query.eq('branch_id', branchIds[0]) : query.in('branch_id', branchIds)
    }
    const { data, error } = await query
    if (error) throw error
    return (data || []) as Payment[]
  },

  async getById(paymentId: string): Promise<Payment> {
    const { data, error } = await supabase
      .from('gym_payments')
      .select(PAYMENT_SELECT)
      .eq('id', paymentId)
      .single()
    if (error) throw error
    return data as Payment
  },

  async listMembershipsByMember(memberId: string): Promise<Membership[]> {
    const { data, error } = await supabase
      .from('gym_memberships')
      .select('*, plan:gym_packages(*), branch:gym_branches(id, name, code, address, contact_number)')
      .eq('member_id', memberId)
      .order('created_at', { ascending: false })
    if (error) throw error
    return (data || []) as Membership[]
  },

  async listAllMemberships(organizationId?: string, branchIds?: string[] | null): Promise<Membership[]> {
    let query = supabase
      .from('gym_memberships')
      .select('*, plan:gym_packages(id, name, duration_value, duration_unit)')
      .order('created_at', { ascending: false })
    if (organizationId) query = query.eq('organization_id', organizationId)
    if (branchIds && branchIds.length > 0) {
      query = branchIds.length === 1 ? query.eq('branch_id', branchIds[0]) : query.in('branch_id', branchIds)
    }
    const { data, error } = await query
    if (error) throw error
    return (data || []) as Membership[]
  },

  async getOrganization(organizationId: string): Promise<Organization | null> {
    const { data, error } = await supabase
      .from('gym_organizations')
      .select('*')
      .eq('id', organizationId)
      .maybeSingle()
    if (error) return null
    return data as Organization | null
  },

  async recordPayment(input: CreatePaymentRpcInput): Promise<Payment> {
    const paymentDateIso = input.paymentDate.includes('T')
      ? input.paymentDate
      : `${input.paymentDate}T${new Date().toTimeString().slice(0, 8)}`

    const { data, error } = await supabase.rpc('record_payment_transaction', {
      p_member_id: input.memberId,
      p_membership_id: input.membershipId,
      p_amount: input.amount,
      p_payment_method: input.paymentMethod,
      p_payment_date: paymentDateIso,
      p_reference_id: input.referenceId || null,
      p_cash_received: input.cashReceived ?? null,
      p_notes: input.notes || null,
      p_allocations: input.allocations || [],
      p_idempotency_key: input.idempotencyKey || null,
      p_allow_expired_override: Boolean(input.allowExpiredOverride),
      p_allow_overpayment: Boolean(input.allowOverpayment),
      p_override_reason: input.overrideReason || null,
    })

    if (error) throw error
    const paymentId = (data as any)?.payment_id
    if (!paymentId) throw new Error('Payment saved but payment ID was not returned.')
    return this.getById(paymentId)
  },

  async processRefund(paymentId: string, amount: number, reason: string) {
    const { data, error } = await supabase.rpc('process_payment_refund', {
      p_payment_id: paymentId,
      p_amount: amount,
      p_reason: reason,
    })
    if (error) throw error
    return data
  },

  async logCorrection(paymentId: string, correctionNote: string) {
    const { data, error } = await supabase.rpc('log_payment_correction', {
      p_payment_id: paymentId,
      p_correction_note: correctionNote,
    })
    if (error) throw error
    return data
  },
}
