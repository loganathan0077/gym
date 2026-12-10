import { supabase } from '@/lib/supabase'
import type { Role, UserProfile } from '@/types/database'

const GYM_ROLES: Role[] = [
  { id: 'platform_super_admin', organization_id: null, name: 'Platform Super Admin', slug: 'platform_super_admin', description: 'Global SaaS administrator', is_system: true },
  { id: 'organization_owner', organization_id: null, name: 'Organization Owner', slug: 'organization_owner', description: 'Full access to organization and all branches', is_system: true },
  { id: 'branch_manager', organization_id: null, name: 'Branch Manager', slug: 'branch_manager', description: 'Manage assigned branch operations', is_system: true },
  { id: 'receptionist', organization_id: null, name: 'Receptionist', slug: 'receptionist', description: 'Front-desk member & payment operations', is_system: true },
  { id: 'trainer', organization_id: null, name: 'Trainer', slug: 'trainer', description: 'Assigned member fitness & attendance', is_system: true },
]

export const userService = {
  async listUsers(organizationId: string): Promise<UserProfile[]> {
    if (!organizationId) return []
    const { data, error } = await supabase
      .from('gym_user_access')
      .select('*')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false })
    if (error) throw error
    return (data || []).map((u: any) => ({
      id: u.user_id,
      full_name: u.full_name || u.email || 'GymFlow User',
      email: u.email || '',
      role_id: u.role,
      organization_id: u.organization_id,
      default_branch_id: u.branch_id,
      status: u.status,
      role: GYM_ROLES.find((r) => r.slug === u.role) || GYM_ROLES[3],
      assigned_branch_ids: u.branch_id ? [u.branch_id] : [],
    })) as UserProfile[]
  },

  async listRoles(): Promise<Role[]> {
    return GYM_ROLES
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
