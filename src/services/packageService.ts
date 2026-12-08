import { supabase } from '@/lib/supabase'
import type { MembershipPlan } from '@/types/database'

export const packageService = {
  async list(organizationId?: string) {
    let query = supabase
      .from('membership_plans')
      .select('*')
      .order('selling_price', { ascending: true })
    if (organizationId) query = query.eq('organization_id', organizationId)
    const { data, error } = await query
    if (error) throw error
    return (data || []) as MembershipPlan[]
  },

  async create(payload: Partial<MembershipPlan>) {
    const { data, error } = await supabase
      .from('membership_plans')
      .insert(payload)
      .select()
      .single()
    if (error) throw error
    return data as MembershipPlan
  },

  async update(id: string, payload: Partial<MembershipPlan>) {
    const { data, error } = await supabase
      .from('membership_plans')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data as MembershipPlan
  },

  async remove(id: string) {
    const { error } = await supabase.from('membership_plans').delete().eq('id', id)
    if (error) throw error
  },
}
