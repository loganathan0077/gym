import { supabase } from '@/lib/supabase'

export const attendanceService = {
  async listToday(organizationId?: string, branchIds?: string[] | null) {
    const startOfDay = new Date()
    startOfDay.setHours(0, 0, 0, 0)
    let query = supabase
      .from('gym_attendance')
      .select('*, member:gym_members(member_code, full_name, mobile, status)')
      .gte('check_in_at', startOfDay.toISOString())
      .order('check_in_at', { ascending: false })
    if (organizationId) query = query.eq('organization_id', organizationId)
    if (branchIds && branchIds.length > 0) {
      query = branchIds.length === 1 ? query.eq('branch_id', branchIds[0]) : query.in('branch_id', branchIds)
    }
    const { data, error } = await query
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
      .from('gym_attendance')
      .insert(payload)
      .select('*, member:gym_members(member_code, full_name, mobile, status)')
      .single()
    if (error) throw error
    return data
  },

  async checkOut(id: string) {
    const { data, error } = await supabase
      .from('gym_attendance')
      .update({ check_out_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data
  },
}
