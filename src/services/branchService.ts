import { supabase } from '@/lib/supabase'
import type { Branch } from '@/types/database'

export const branchService = {
  async list() {
    const { data, error } = await supabase
      .from('branches')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) throw error
    return (data || []) as Branch[]
  },

  async create(payload: Partial<Branch>) {
    const { data, error } = await supabase
      .from('branches')
      .insert(payload)
      .select()
      .single()
    if (error) throw error
    return data as Branch
  },

  async update(id: string, payload: Partial<Branch>) {
    const { data, error } = await supabase
      .from('branches')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data as Branch
  },
}
