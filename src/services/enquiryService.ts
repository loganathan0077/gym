import { supabase } from '@/lib/supabase'
import type { Enquiry } from '@/types/database'

export const enquiryService = {
  async list() {
    const { data, error } = await supabase
      .from('enquiries')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) throw error
    return (data || []) as Enquiry[]
  },

  async create(payload: Partial<Enquiry>) {
    const { data, error } = await supabase
      .from('enquiries')
      .insert(payload)
      .select()
      .single()
    if (error) throw error
    return data as Enquiry
  },

  async update(id: string, payload: Partial<Enquiry>) {
    const { data, error } = await supabase
      .from('enquiries')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data as Enquiry
  },
}
