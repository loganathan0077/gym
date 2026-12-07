import { supabase } from '@/lib/supabase'
import type { Expense } from '@/types/database'

export const expenseService = {
  async list() {
    const { data, error } = await supabase
      .from('expenses')
      .select('*')
      .order('expense_date', { ascending: false })
    if (error) throw error
    return (data || []) as Expense[]
  },

  async create(payload: Partial<Expense>) {
    const { data, error } = await supabase
      .from('expenses')
      .insert(payload)
      .select()
      .single()
    if (error) throw error
    return data as Expense
  },
}
