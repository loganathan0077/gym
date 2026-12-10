import { supabase } from '@/lib/supabase'
import { demoStore } from '@/lib/demoStore'
import type { AnalyticsDataset } from '@/lib/analytics-utils'
import type { Branch, Expense, Member, Membership, Payment, PaymentRefund } from '@/types/database'

export interface ReportsPermissions {
  canViewMembers: boolean
  canViewMemberships: boolean
  canViewPayments: boolean
  canViewExpenses: boolean
  canViewAttendance: boolean
  canViewStaff: boolean
}

export const reportsService = {
  async fetchDataset(params: {
    organizationId: string
    branchIds: string[] | null
    isDemoMode: boolean
    permissions: ReportsPermissions
  }): Promise<AnalyticsDataset> {
    const { organizationId, branchIds, isDemoMode, permissions } = params

    if (isDemoMode) {
      const memberships = permissions.canViewMemberships
        ? demoStore.getMemberships(organizationId, branchIds)
        : []
      const payments = permissions.canViewPayments
        ? demoStore.getPayments(organizationId, branchIds)
        : []
      const expenses = permissions.canViewExpenses
        ? demoStore.getExpenses(organizationId, branchIds)
        : []
      const members = permissions.canViewMembers
        ? demoStore.getMembers(organizationId, branchIds)
        : []
      const attendance = permissions.canViewAttendance
        ? demoStore.getAttendance(organizationId, branchIds)
        : []
      const staff = permissions.canViewStaff
        ? demoStore.getStaff(organizationId, branchIds)
        : []
      const trainers = demoStore.getTrainers(organizationId, branchIds)
      const branches = demoStore.getBranches(organizationId, branchIds)

      return {
        branches,
        members,
        memberships,
        membershipTransactions: [],
        payments,
        refunds: [],
        expenses,
        attendance,
        staff,
        trainers,
      }
    }

    const applyBranch = (q: any) => {
      let query = q.eq('organization_id', organizationId)
      if (branchIds && branchIds.length > 0) {
        query = branchIds.length === 1 ? query.eq('branch_id', branchIds[0]) : query.in('branch_id', branchIds)
      }
      return query
    }

    const [
      branchesRes,
      membersRes,
      membershipsRes,
      txRes,
      paymentsRes,
      refundsRes,
      expensesRes,
      attendanceRes,
      staffRes,
      trainersRes,
    ] = await Promise.all([
      (() => {
        let q = supabase.from('gym_branches').select('*').eq('organization_id', organizationId)
        if (branchIds && branchIds.length > 0) {
          q = branchIds.length === 1 ? q.eq('id', branchIds[0]) : q.in('id', branchIds)
        }
        return q
      })(),
      permissions.canViewMembers
        ? applyBranch(supabase.from('gym_members').select('*'))
        : Promise.resolve({ data: [] }),
      permissions.canViewMemberships
        ? applyBranch(
            supabase
              .from('gym_memberships')
              .select(
                '*, member:gym_members(id, member_code, full_name, mobile), plan:gym_packages(id, name), branch:gym_branches(id, name, code)'
              )
          )
        : Promise.resolve({ data: [] }),
      permissions.canViewMemberships
        ? applyBranch(supabase.from('membership_transactions').select('*'))
        : Promise.resolve({ data: [] }),
      permissions.canViewPayments
        ? applyBranch(
            supabase
              .from('gym_payments')
              .select(
                '*, member:gym_members(id, member_code, full_name, mobile), membership:gym_memberships(id, plan:gym_packages(name)), branch:gym_branches(id, name, code), allocations:gym_payment_allocations(*)'
              )
          )
        : Promise.resolve({ data: [] }),
      permissions.canViewPayments
        ? applyBranch(supabase.from('payment_refunds').select('*'))
        : Promise.resolve({ data: [] }),
      permissions.canViewExpenses
        ? applyBranch(supabase.from('gym_expenses').select('*'))
        : Promise.resolve({ data: [] }),
      permissions.canViewAttendance
        ? applyBranch(
            supabase
              .from('gym_attendance')
              .select('id, branch_id, member_id, check_in_time, check_out_time, recorded_by, member:gym_members(id, member_code, full_name)')
          )
        : Promise.resolve({ data: [] }),
      permissions.canViewStaff
        ? applyBranch(
            // Explicitly exclude confidential salary column
            supabase
              .from('gym_staff')
              .select('id, branch_id, profile_id, staff_code, full_name, designation, employment_status')
          )
        : Promise.resolve({ data: [] }),
      applyBranch(supabase.from('gym_staff').select('id, branch_id, user_id, full_name, specialization, status').eq('role', 'trainer')),
    ])

    return {
      branches: (branchesRes.data || []) as Branch[],
      members: (membersRes.data || []) as Member[],
      memberships: (membershipsRes.data || []) as Membership[],
      membershipTransactions: (txRes.data || []) as AnalyticsDataset['membershipTransactions'],
      payments: (paymentsRes.data || []) as Payment[],
      refunds: (refundsRes.data || []) as PaymentRefund[],
      expenses: (expensesRes.data || []) as Expense[],
      attendance: (attendanceRes.data || []) as AnalyticsDataset['attendance'],
      staff: (staffRes.data || []) as AnalyticsDataset['staff'],
      trainers: (trainersRes.data || []) as AnalyticsDataset['trainers'],
    }
  },
}
