import { supabase } from '@/lib/supabase'
import type { Enquiry } from '@/types/database'

export const enquiryService = {
  async list(organizationId?: string, branchIds?: string[] | null) {
    let query = supabase
      .from('gym_enquiries')
      .select('*')
      .order('created_at', { ascending: false })
    if (organizationId) query = query.eq('organization_id', organizationId)
    if (branchIds && branchIds.length > 0) {
      query = branchIds.length === 1 ? query.eq('branch_id', branchIds[0]) : query.in('branch_id', branchIds)
    }
    const { data, error } = await query
    if (error) throw error
    return (data || []) as Enquiry[]
  },

  async create(payload: Partial<Enquiry>) {
    const { data, error } = await supabase
      .from('gym_enquiries')
      .insert(payload)
      .select()
      .single()
    if (error) throw error
    return data as Enquiry
  },

  async update(id: string, payload: Partial<Enquiry>) {
    const { data, error } = await supabase
      .from('gym_enquiries')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data as Enquiry
  },
}
