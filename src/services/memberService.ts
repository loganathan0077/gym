import { supabase } from '@/lib/supabase'
import type { Member } from '@/types/database'

export const memberService = {
  async list(organizationId?: string, branchIds?: string[] | null) {
    let query = supabase
      .from('gym_members')
      .select('*')
      .order('created_at', { ascending: false })
    if (organizationId) {
      query = query.eq('organization_id', organizationId)
    }
    if (branchIds && branchIds.length > 0) {
      query = branchIds.length === 1 ? query.eq('branch_id', branchIds[0]) : query.in('branch_id', branchIds)
    }
    const { data, error } = await query
    if (error) throw error
    return (data || []) as Member[]
  },

  async registerWithMembership(params: {
    p_organization_id: string
    p_branch_id: string
    p_full_name: string
    p_mobile: string
    p_gender: string
    p_email?: string | null
    p_whatsapp_number?: string | null
    p_dob?: string | null
    p_address?: string | null
    p_emergency_contact?: string | null
    p_blood_group?: string | null
    p_assigned_trainer_id?: string | null
    p_plan_id?: string | null
    p_offer_id?: string | null
    p_start_date?: string
    p_expiry_date?: string
    p_original_price?: number
    p_discount_amount?: number
    p_final_price?: number
    p_paid_amount?: number
    p_payment_method?: string
    p_payment_notes?: string | null
  }) {
    const { data, error } = await supabase.rpc('register_member_with_membership', params)
    if (error) throw error
    return data
  },

  async update(id: string, payload: Partial<Member>) {
    const { data, error } = await supabase
      .from('gym_members')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data as Member
  },
}
