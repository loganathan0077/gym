import { supabase } from '@/lib/supabase'
import type { Offer } from '@/types/database'

export const offerService = {
  async list() {
    const { data, error } = await supabase
      .from('offers')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) throw error
    return (data || []) as Offer[]
  },

  async create(payload: Partial<Offer>) {
    const { data, error } = await supabase
      .from('offers')
      .insert(payload)
      .select()
      .single()
    if (error) throw error
    return data as Offer
  },

  async update(id: string, payload: Partial<Offer>) {
    const { data, error } = await supabase
      .from('offers')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data as Offer
  },
}
