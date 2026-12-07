import { supabase } from '@/lib/supabase'

export const attendanceService = {
  async listToday() {
    const startOfDay = new Date()
    startOfDay.setHours(0, 0, 0, 0)
    const { data, error } = await supabase
      .from('attendance')
      .select('*, member:members(member_code, full_name, mobile, status)')
      .gte('check_in_time', startOfDay.toISOString())
      .order('check_in_time', { ascending: false })
    if (error) throw error
    return data || []
  },

  async checkIn(payload: {
    organization_id: string
    branch_id: string
    member_id: string
    check_in_method: 'manual' | 'qr' | 'search'
    recorded_by?: string
  }) {
    const { data, error } = await supabase
      .from('attendance')
      .insert(payload)
      .select('*, member:members(member_code, full_name, mobile, status)')
      .single()
    if (error) throw error
    return data
  },

  async checkOut(id: string) {
    const { data, error } = await supabase
      .from('attendance')
      .update({ check_out_time: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data
  },
}
