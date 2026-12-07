import { supabase } from '@/lib/supabase'
import type { Payment } from '@/types/database'

export const paymentService = {
  async list() {
    const { data, error } = await supabase
      .from('payments')
      .select('*, member:members(member_code, full_name)')
      .order('payment_date', { ascending: false })
    if (error) throw error
    return (data || []) as Payment[]
  },

  async create(payload: Partial<Payment>) {
    const { data, error } = await supabase
      .from('payments')
      .insert(payload)
      .select('*, member:members(member_code, full_name)')
      .single()
    if (error) throw error
    return data as Payment
  },
}
