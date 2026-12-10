import { supabase } from '@/lib/supabase'
import type { Offer } from '@/types/database'

export const offerService = {
  async list(organizationId?: string) {
    let query = supabase
      .from('gym_offers')
      .select('*')
      .order('created_at', { ascending: false })
    if (organizationId) query = query.eq('organization_id', organizationId)
    const { data, error } = await query
    if (error) throw error
    return (data || []) as Offer[]
  },

  async create(payload: Partial<Offer>) {
    const { data, error } = await supabase
      .from('gym_offers')
      .insert(payload)
      .select()
      .single()
    if (error) throw error
    return data as Offer
  },

  async update(id: string, payload: Partial<Offer>) {
    const { data, error } = await supabase
      .from('gym_offers')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data as Offer
  },
}
