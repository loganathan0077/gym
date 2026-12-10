import { useCallback, useEffect, useMemo, useState } from 'react'
import { differenceInDays, format, parseISO, subDays } from 'date-fns'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import { supabase } from '@/lib/supabase'
import { calculateMembershipBalances, formatCurrency, roundCurrency } from '@/lib/payment-utils'
import type { Expense, Member, Membership, Payment } from '@/types/database'
import {
  Users,
  UserCheck,
  UserX,
  UserPlus,
  RefreshCw,
  IndianRupee,
  TrendingUp,
  Wallet,
  CalendarCheck,
  Building2,
  Lock,
  Award,
  AlertCircle,
} from 'lucide-react'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
} from 'recharts'

function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accent = 'text-primary',
}: {
  title: string
  value: string | number
  subtitle?: string
  icon: React.ElementType
  accent?: string
}) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-xs">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-muted-foreground">{title}</p>
        <div className={`rounded-lg bg-muted p-2 ${accent}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="mt-2 text-2xl font-bold">{value}</p>
      {subtitle && <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>}
    </div>
  )
}

export function DashboardPage() {
  const {
    profile,
    organization,
    branches,
    selectedBranchId,
    setSelectedBranchId,
    activeBranchFilterIds,
    canSwitchAllBranches,
    hasPermission,
    isDemoMode,
  } = useAuth()

  const orgId = organization?.id || profile?.organization_id || (isDemoMode ? 'demo-org-id' : '')
  const canViewRevenue = hasPermission('revenue_reports', 'view')
  const canViewExpenses = hasPermission('expenses', 'view')
  const canViewProfit = hasPermission('profit_reports', 'view')
  const canViewPayments = hasPermission('payments', 'view')

  const [members, setMembers] = useState<Member[]>([])
  const [memberships, setMemberships] = useState<Membership[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [attendance, setAttendance] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  const loadDashboardData = useCallback(async () => {
    setLoading(true)
    try {
      if (isDemoMode) {
        const trainerProfileId =
          profile?.role?.slug === 'trainer' ? profile.id : null
        setMembers(demoStore.getMembers(orgId, activeBranchFilterIds, trainerProfileId))
        setMemberships(demoStore.getMemberships(orgId, activeBranchFilterIds))
        setPayments(demoStore.getPayments(orgId, activeBranchFilterIds))
        setExpenses(demoStore.getExpenses(orgId, activeBranchFilterIds))
        setAttendance(demoStore.getAttendance(orgId, activeBranchFilterIds))
        return
      }

      const applyBranch = (q: any) => {
        let query = q.eq('organization_id', orgId)
        if (activeBranchFilterIds && activeBranchFilterIds.length > 0) {
          query =
            activeBranchFilterIds.length === 1
              ? query.eq('branch_id', activeBranchFilterIds[0])
              : query.in('branch_id', activeBranchFilterIds)
        }
        return query
      }

      const [memRes, msRes, payRes, expRes, attRes] = await Promise.all([
        applyBranch(supabase.from('gym_members').select('*')),
        applyBranch(
          supabase
            .from('gym_memberships')
            .select('*, member:gym_members(member_code, full_name, mobile), plan:gym_packages(name)')
        ),
        canViewPayments || canViewRevenue
          ? applyBranch(supabase.from('gym_payments').select('*'))
          : Promise.resolve({ data: [] }),
        canViewExpenses
          ? applyBranch(supabase.from('gym_expenses').select('*'))
          : Promise.resolve({ data: [] }),
        applyBranch(supabase.from('gym_attendance').select('*')),
      ])

      setMembers((memRes.data || []) as Member[])
      setMemberships((msRes.data || []) as Membership[])
      setPayments((payRes.data || []) as Payment[])
      setExpenses((expRes.data || []) as Expense[])
      setAttendance(attRes.data || [])
    } finally {
      setLoading(false)
    }
  }, [
    activeBranchFilterIds,
    canViewExpenses,
    canViewPayments,
    canViewRevenue,
    isDemoMode,
    orgId,
    profile?.id,
    profile?.role?.slug,
  ])

  useEffect(() => {
    loadDashboardData()
    if (!isDemoMode) return
    return demoStore.subscribe(() => loadDashboardData())
  }, [loadDashboardData, isDemoMode])

  const stats = useMemo(() => {
    const now = new Date()
    const currentMonth = format(now, 'yyyy-MM')
    const todayStr = format(now, 'yyyy-MM-dd')

    const totalMembers = members.length
    const activeMembers = members.filter((m) => m.status === 'active').length
    const expiredMemberships = memberships.filter((ms) => ms.status === 'expired').length
    const newRegistrations = members.filter((m) =>
      (m.joining_date || '').startsWith(currentMonth)
    ).length

    const completedPayments = payments.filter((p) => (p.status || 'completed') === 'completed')
    const totalRevenue = roundCurrency(
      completedPayments.reduce((s, p) => s + Number(p.amount || 0), 0)
    )
    const pendingPayments = roundCurrency(
      memberships
        .filter((ms) => ms.status !== 'cancelled')
        .reduce((s, ms) => s + calculateMembershipBalances(ms).outstandingBalance, 0)
    )
    const totalExpenses = roundCurrency(expenses.reduce((s, e) => s + Number(e.amount || 0), 0))
    const netProfit = roundCurrency(totalRevenue - totalExpenses)
    const todayAttendance = attendance.filter((a) =>
      (a.check_in_time || '').startsWith(todayStr)
    ).length

    // Staff Performance aggregation
    const staffMap = new Map<string, { name: string; collections: number; txCount: number; checkins: number }>()
    for (const p of completedPayments) {
      const staffName = p.collected_by_name || 'Staff Member'
      const entry = staffMap.get(staffName) || { name: staffName, collections: 0, txCount: 0, checkins: 0 }
      entry.collections = roundCurrency(entry.collections + Number(p.amount || 0))
      entry.txCount += 1
      staffMap.set(staffName, entry)
    }
    const staffPerformance = Array.from(staffMap.values()).sort(
      (a, b) => b.collections - a.collections
    )

    // Renewal Reports (expiring <= 14 days or expired)
    const renewalReports = memberships
      .map((ms) => {
        try {
          const daysLeft = differenceInDays(parseISO(ms.expiry_date), now)
          return { ...ms, daysLeft }
        } catch {
          return { ...ms, daysLeft: 999 }
        }
      })
      .filter((ms) => ms.status === 'expired' || ms.daysLeft <= 14)
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .slice(0, 8)

    // Monthly Revenue vs Expenses Chart
    const monthBuckets = new Map<string, { month: string; revenue: number; expenses: number }>()
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      const key = format(d, 'yyyy-MM')
      monthBuckets.set(key, { month: format(d, 'MMM'), revenue: 0, expenses: 0 })
    }
    for (const p of completedPayments) {
      const key = (p.payment_date || '').slice(0, 7)
      const b = monthBuckets.get(key)
      if (b) b.revenue = roundCurrency(b.revenue + Number(p.amount || 0))
    }
    for (const e of expenses) {
      const key = (e.expense_date || '').slice(0, 7)
      const b = monthBuckets.get(key)
      if (b) b.expenses = roundCurrency(b.expenses + Number(e.amount || 0))
    }

    // 7-day Attendance Chart
    const attendanceSeries = Array.from({ length: 7 }, (_, idx) => {
      const d = subDays(now, 6 - idx)
      const dateKey = format(d, 'yyyy-MM-dd')
      const count = attendance.filter((a) => (a.check_in_time || '').startsWith(dateKey)).length
      return { day: format(d, 'EEE'), checkins: count }
    })

    return {
      totalMembers,
      activeMembers,
      expiredMemberships,
      newRegistrations,
      totalRevenue,
      pendingPayments,
      totalExpenses,
      netProfit,
      todayAttendance,
      staffPerformance,
      renewalReports,
      revenueChartData: Array.from(monthBuckets.values()),
      attendanceSeries,
    }
  }, [attendance, expenses, members, memberships, payments])

  const activeBranchLabel = useMemo(() => {
    if (canSwitchAllBranches && selectedBranchId === 'all') {
      return `All Branches (${branches.length} branches consolidated)`
    }
    const found = branches.find((b) => b.id === selectedBranchId) || branches[0]
    return found ? `${found.name} (${found.code})` : 'Assigned Branch'
  }, [branches, canSwitchAllBranches, selectedBranchId])

  return (
    <div className="space-y-6">
      {/* Header + Branch Selector */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          {organization?.logo_url && (
            <img
              src={organization.logo_url}
              alt={organization.name}
              className="h-11 w-11 rounded-xl border border-border bg-white object-contain p-1"
            />
          )}
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              {organization?.name || 'Dashboard'}
            </h1>
            <p className="text-sm text-muted-foreground">
              Welcome back, {profile?.full_name} • {activeBranchLabel}
            </p>
          </div>
        </div>

        {/* Dashboard Branch Selector */}
        {canSwitchAllBranches ? (
          <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 shadow-xs">
            <Building2 className="h-4 w-4 text-primary shrink-0" />
            <span className="text-xs font-medium text-muted-foreground">Branch:</span>
            <select
              aria-label="Dashboard branch selector"
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="bg-transparent text-sm font-semibold outline-none"
            >
              <option value="all">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs font-medium">
            <Lock className="h-3.5 w-3.5 text-primary" />
            <span>{activeBranchLabel}</span>
          </div>
        )}
      </div>

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Members"
          value={loading ? '—' : stats.totalMembers}
          subtitle={`${stats.newRegistrations} registered this month`}
          icon={Users}
        />
        <StatCard
          title="Active Members"
          value={loading ? '—' : stats.activeMembers}
          subtitle={
            stats.totalMembers > 0
              ? `${Math.round((stats.activeMembers / stats.totalMembers) * 100)}% active rate`
              : 'No members yet'
          }
          icon={UserCheck}
          accent="text-emerald-600"
        />
        <StatCard
          title="Expired Memberships"
          value={loading ? '—' : stats.expiredMemberships}
          subtitle="Eligible for renewal"
          icon={UserX}
          accent="text-rose-600"
        />
        <StatCard
          title="New Registrations"
          value={loading ? '—' : stats.newRegistrations}
          subtitle="Current month"
          icon={UserPlus}
          accent="text-blue-600"
        />
        <StatCard
          title="Today's Attendance"
          value={loading ? '—' : stats.todayAttendance}
          subtitle={`${attendance.length} check-ins recorded`}
          icon={CalendarCheck}
          accent="text-indigo-600"
        />

        {(canViewRevenue || canViewPayments) && (
          <StatCard
            title="Pending Payments"
            value={loading ? '—' : formatCurrency(stats.pendingPayments)}
            subtitle="Outstanding balance"
            icon={AlertCircle}
            accent="text-amber-600"
          />
        )}

        {canViewRevenue && (
          <StatCard
            title="Revenue"
            value={loading ? '—' : formatCurrency(stats.totalRevenue)}
            subtitle="Successful collections"
            icon={IndianRupee}
            accent="text-emerald-600"
          />
        )}

        {canViewExpenses && (
          <StatCard
            title="Expenses"
            value={loading ? '—' : formatCurrency(stats.totalExpenses)}
            subtitle="Operational spend"
            icon={Wallet}
            accent="text-rose-600"
          />
        )}

        {canViewProfit && (
          <StatCard
            title="Net Profit"
            value={loading ? '—' : formatCurrency(stats.netProfit)}
            subtitle="Revenue minus expenses"
            icon={TrendingUp}
            accent="text-primary"
          />
        )}
      </div>

      {/* Charts Section */}
      <div className="grid gap-6 lg:grid-cols-2">
        {canViewRevenue && (
          <div className="rounded-xl border border-border bg-card p-5">
            <h2 className="mb-4 text-base font-semibold">
              Revenue vs Expenses — {selectedBranchId === 'all' ? 'All Branches' : activeBranchLabel}
            </h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={stats.revenueChartData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="month" className="text-xs" />
                  <YAxis className="text-xs" />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#2563eb"
                    fill="#2563eb"
                    fillOpacity={0.15}
                    name="Revenue (₹)"
                  />
                  {canViewExpenses && (
                    <Area
                      type="monotone"
                      dataKey="expenses"
                      stroke="#e11d48"
                      fill="#e11d48"
                      fillOpacity={0.1}
                      name="Expenses (₹)"
                    />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        <div className="rounded-xl border border-border bg-card p-5">
          <h2 className="mb-4 text-base font-semibold">
            7-Day Attendance Check-ins — {selectedBranchId === 'all' ? 'All Branches' : activeBranchLabel}
          </h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.attendanceSeries}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="day" className="text-xs" />
                <YAxis allowDecimals={false} className="text-xs" />
                <Tooltip />
                <Bar dataKey="checkins" fill="#2563eb" radius={[4, 4, 0, 0]} name="Check-ins" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Staff Performance & Renewal Reports */}
      <div className="grid gap-6 lg:grid-cols-2">
        {canViewPayments && (
          <div className="rounded-xl border border-border bg-card p-5">
            <div className="mb-4 flex items-center gap-2">
              <Award className="h-4 w-4 text-primary" />
              <h2 className="text-base font-semibold">Staff Performance (Collections)</h2>
            </div>
            {stats.staffPerformance.length === 0 ? (
              <p className="text-xs text-muted-foreground">No staff collections recorded yet for this view.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Staff</th>
                      <th className="px-3 py-2">Transactions</th>
                      <th className="px-3 py-2 text-right">Collected</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {stats.staffPerformance.map((sp) => (
                      <tr key={sp.name}>
                        <td className="px-3 py-2 font-medium">{sp.name}</td>
                        <td className="px-3 py-2 text-muted-foreground">{sp.txCount}</td>
                        <td className="px-3 py-2 text-right font-semibold">
                          {formatCurrency(sp.collections)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div className="rounded-xl border border-border bg-card p-5">
          <div className="mb-4 flex items-center gap-2">
            <RefreshCw className="h-4 w-4 text-primary" />
            <h2 className="text-base font-semibold">Membership Renewal Report</h2>
          </div>
          {stats.renewalReports.length === 0 ? (
            <p className="text-xs text-muted-foreground">No upcoming renewals or expired memberships in this branch.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Member</th>
                    <th className="px-3 py-2">Package</th>
                    <th className="px-3 py-2">Expiry</th>
                    <th className="px-3 py-2 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {stats.renewalReports.map((ms) => (
                    <tr key={ms.id}>
                      <td className="px-3 py-2 font-medium">
                        {ms.member?.full_name || '—'} ({ms.member?.member_code})
                      </td>
                      <td className="px-3 py-2 text-xs">{ms.plan?.name || '—'}</td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{ms.expiry_date}</td>
                      <td className="px-3 py-2 text-right">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            ms.daysLeft >= 0
                              ? 'bg-amber-500/10 text-amber-600'
                              : 'bg-rose-500/10 text-rose-600'
                          }`}
                        >
                          {ms.daysLeft >= 0 ? `${ms.daysLeft}d left` : 'Expired'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
