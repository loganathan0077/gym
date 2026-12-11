import { supabase } from '@/lib/supabase'
import type { Expense } from '@/types/database'

export const expenseService = {
  async list(organizationId?: string, branchIds?: string[] | null) {
    let query = supabase
      .from('gym_expenses')
      .select('*')
      .order('expense_date', { ascending: false })
    if (organizationId) query = query.eq('organization_id', organizationId)
    if (branchIds && branchIds.length > 0) {
      query = branchIds.length === 1 ? query.eq('branch_id', branchIds[0]) : query.in('branch_id', branchIds)
    }
    const { data, error } = await query
    if (error) throw error
    return (data || []) as Expense[]
  },

  async create(payload: Partial<Expense>) {
    const { data, error } = await supabase
      .from('gym_expenses')
      .insert(payload)
      .select()
      .single()
    if (error) throw error
    return data as Expense
  },

  async update(id: string, organizationId: string, payload: Partial<Expense>) {
    const { data, error } = await supabase
      .from('gym_expenses')
      .update(payload)
      .eq('id', id)
      .eq('organization_id', organizationId)
      .select()
      .single()
    if (error) throw error
    return data as Expense
  },

  async remove(id: string, organizationId: string) {
    const { error } = await supabase
      .from('gym_expenses')
      .delete()
      .eq('id', id)
      .eq('organization_id', organizationId)
    if (error) throw error
  },
}
