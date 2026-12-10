import { supabase } from '@/lib/supabase'
import type { Branch } from '@/types/database'

export function generateBranchCode(branchName: string, existingCodes: string[]): string {
  const cleaned = branchName.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  const prefix = cleaned.length >= 2 ? cleaned.slice(0, 3) : 'BRN'
  const existingSet = new Set(existingCodes.map((c) => c.toUpperCase()))
  let seq = existingCodes.length + 1
  let candidate = `${prefix}-${String(seq).padStart(2, '0')}`
  while (existingSet.has(candidate)) {
    seq += 1
    candidate = `${prefix}-${String(seq).padStart(2, '0')}`
  }
  return candidate
}

export const branchService = {
  async list(organizationId?: string) {
    let query = supabase
      .from('gym_branches')
      .select('*')
      .order('created_at', { ascending: false })
    if (organizationId) {
      query = query.eq('organization_id', organizationId)
    }
    const { data, error } = await query
    if (error) throw error
    return (data || []) as Branch[]
  },

  async create(payload: Partial<Branch>) {
    const { data, error } = await supabase
      .from('gym_branches')
      .insert(payload)
      .select()
      .single()
    if (error) throw error
    return data as Branch
  },

  async update(id: string, payload: Partial<Branch>) {
    const { data, error } = await supabase
      .from('gym_branches')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data as Branch
  },
}
