import { supabase } from '@/lib/supabase'
import type { Role, UserProfile } from '@/types/database'

export const userService = {
  async listUsers(organizationId: string): Promise<UserProfile[]> {
    const { data, error } = await supabase
      .from('gym_user_access')
      .select(
        '*, role:roles(*), branch_assignments:user_branch_assignments(id, organization_id, user_id, branch_id, is_default, branch:branches(id, name, code))'
      )
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false })
    if (error) throw error
    return (data || []).map((u: any) => ({
      ...u,
      assigned_branch_ids: (u.branch_assignments || []).map((ba: any) => ba.branch_id),
    })) as UserProfile[]
  },

  async listRoles(): Promise<Role[]> {
    const { data, error } = await supabase
      .from('roles')
      .select('*')
      .order('name', { ascending: true })
    if (error) throw error
    return (data || []) as Role[]
  },

  async assignRoleAndBranches(params: {
    organizationId: string
    userId: string
    roleId: string
    branchIds: string[]
    defaultBranchId?: string | null
    status?: 'active' | 'inactive' | 'suspended'
  }) {
    const { data, error } = await supabase.rpc('assign_user_role_and_branches', {
      p_organization_id: params.organizationId,
      p_user_id: params.userId,
      p_role_id: params.roleId,
      p_branch_ids: params.branchIds,
      p_default_branch_id: params.defaultBranchId || params.branchIds[0] || null,
      p_status: params.status || 'active',
    })
    if (error) throw error
    return data
  },

  async createStaffAccount(params: {
    organizationId: string
    fullName: string
    email: string
    password: string
    mobile?: string
    roleId: string
    branchIds: string[]
    defaultBranchId?: string | null
  }) {
    const { data, error } = await supabase.functions.invoke('create-staff-user', {
      body: {
        organization_id: params.organizationId,
        full_name: params.fullName,
        email: params.email,
        password: params.password,
        mobile: params.mobile,
        role_id: params.roleId,
        branch_ids: params.branchIds,
        default_branch_id: params.defaultBranchId || params.branchIds[0] || null,
      },
    })
    if (error) {
      throw new Error(
        error.message ||
          'Staff account creation requires the create-staff-user Supabase Edge Function to be deployed.'
      )
    }
    if ((data as any)?.error) {
      throw new Error((data as any).error)
    }
    return data
  },
}
