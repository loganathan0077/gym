import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import {
  computeBusinessIntelligence,
  DATE_PRESET_OPTIONS,
  getDateRangeForPreset,
  type AnalyticsDataset,
  type DateRangePreset,
} from '@/lib/analytics-utils'
import { reportsService } from '@/services/reportsService'
import {
  downloadCsv,
  exportAnalyticsExcel,
  type CsvDatasetKey,
} from '@/lib/export-utils'
import { formatCurrency } from '@/lib/payment-utils'
import { PrintableAnalyticsReport } from '@/components/PrintableAnalyticsReport'
import {
  AlertCircle,
  Building2,
  Calendar,
  CalendarCheck,
  Download,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  Lock,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Wallet,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

type ReportTab =
  | 'overview'
  | 'revenue'
  | 'expenses'
  | 'memberships'
  | 'attendance'
  | 'pending'
  | 'branches'
  | 'staff'

function KpiCard({
  title,
  value,
  subtitle,
  change,
  icon: Icon,
  accent = 'text-primary',
  onClick,
}: {
  title: string
  value: string | number
  subtitle: string
  change?: number | null
  icon: React.ElementType
  accent?: string
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full rounded-xl border border-border bg-card p-4 text-left shadow-xs transition-all hover:border-primary/50 hover:shadow-sm"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{title}</span>
        <div className={`rounded-lg bg-muted p-2 ${accent}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="mt-2 text-2xl font-bold">{value}</p>
      <div className="mt-1 flex items-center justify-between gap-2 text-xs">
        <span className="truncate text-muted-foreground">{subtitle}</span>
        {change !== undefined && change !== null && (
          <span
            className={`shrink-0 font-semibold ${
              change >= 0 ? 'text-emerald-600' : 'text-rose-600'
            }`}
          >
            {change >= 0 ? `+${change}%` : `${change}%`}
          </span>
        )}
      </div>
    </button>
  )
}

export function ReportsPage() {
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
  const timezone = organization?.timezone || 'Asia/Kolkata'

  const canExport = hasPermission('revenue_reports', 'export')
  const canViewRevenue = hasPermission('revenue_reports', 'view')
  const canViewExpenses = hasPermission('expenses', 'view')
  const canViewPayments = hasPermission('payments', 'view')
  const canViewMembers = hasPermission('members', 'view')
  const canViewMemberships = hasPermission('memberships', 'view')
  const canViewAttendance = hasPermission('attendance', 'view')
  const canViewStaff = hasPermission('staff', 'view')

  const [preset, setPreset] = useState<DateRangePreset>('this_month')
  const [customStart, setCustomStart] = useState('')
  const [customEnd, setCustomEnd] = useState('')
  const [activeTab, setActiveTab] = useState<ReportTab>('overview')
  const [csvDataset, setCsvDataset] = useState<CsvDatasetKey>('revenue')
  const [pdfOpen, setPdfOpen] = useState(false)

  const [dataset, setDataset] = useState<AnalyticsDataset>({
    branches: [],
    members: [],
    memberships: [],
    membershipTransactions: [],
    payments: [],
    refunds: [],
    expenses: [],
    attendance: [],
    staff: [],
    trainers: [],
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const range = useMemo(
    () => getDateRangeForPreset(preset, timezone, customStart, customEnd),
    [preset, timezone, customStart, customEnd]
  )

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await reportsService.fetchDataset({
        organizationId: orgId,
        branchIds: activeBranchFilterIds,
        isDemoMode,
        permissions: {
          canViewMembers,
          canViewMemberships,
          canViewPayments,
          canViewExpenses,
          canViewAttendance,
          canViewStaff,
        },
      })
      setDataset(data)
    } catch (err: any) {
      setError(err.message || 'Failed to load analytics data')
    } finally {
      setLoading(false)
    }
  }, [
    activeBranchFilterIds,
    canViewAttendance,
    canViewExpenses,
    canViewMembers,
    canViewMemberships,
    canViewPayments,
    canViewStaff,
    isDemoMode,
    orgId,
  ])

  useEffect(() => {
    loadData()
    if (!isDemoMode) return
    return demoStore.subscribe(() => loadData())
  }, [isDemoMode, loadData])

  const bi = useMemo(
    () => computeBusinessIntelligence(dataset, range, timezone),
    [dataset, range, timezone]
  )

  const branchLabel = useMemo(() => {
    if (canSwitchAllBranches && selectedBranchId === 'all') {
      return `All Branches (${branches.length})`
    }
    const b = branches.find((br) => br.id === selectedBranchId) || branches[0]
    return b ? `${b.name} (${b.code})` : 'Assigned Branch'
  }, [branches, canSwitchAllBranches, selectedBranchId])

  const exportPermissions = {
    canViewMembers,
    canViewExpenses,
    canViewPayments,
    canViewRevenue,
  }

  const handleExcelExport = () => {
    exportAnalyticsExcel({
      organization,
      branchLabel,
      range,
      dataset,
      bi,
      permissions: exportPermissions,
    })
  }

  const handleCsvExport = () => {
    try {
      downloadCsv(csvDataset, dataset, bi, exportPermissions, organization?.name || 'gym')
    } catch (err: any) {
      setError(err.message || 'Export failed')
    }
  }

  const TABS: Array<{ id: ReportTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'revenue', label: 'Revenue' },
    { id: 'expenses', label: 'Expenses' },
    { id: 'memberships', label: 'Memberships' },
    { id: 'attendance', label: 'Attendance' },
    { id: 'pending', label: 'Pending Payments' },
    { id: 'branches', label: 'Branches' },
    { id: 'staff', label: 'Staff & Trainers' },
  ]

  return (
    <div className="space-y-6">
      {/* Header & Exports */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports & Analytics</h1>
          <p className="text-sm text-muted-foreground">
            {organization?.name || 'Organization'} • {branchLabel} • {range.startDate} to {range.endDate}
          </p>
        </div>

        {canExport && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExcelExport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <FileSpreadsheet className="h-4 w-4" />
              Export Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => setPdfOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
            >
              <FileText className="h-4 w-4" />
              Export PDF
            </button>
            <div className="flex items-center rounded-lg border border-border bg-card">
              <select
                aria-label="CSV dataset selector"
                value={csvDataset}
                onChange={(e) => setCsvDataset(e.target.value as CsvDatasetKey)}
                className="bg-transparent px-2.5 py-2 text-xs outline-none"
              >
                <option value="revenue">Revenue CSV</option>
                <option value="expenses">Expenses CSV</option>
                <option value="members">Members CSV</option>
                <option value="pending_payments">Pending Payments CSV</option>
                <option value="branch_performance">Branch Performance CSV</option>
                <option value="staff_performance">Staff Performance CSV</option>
              </select>
              <button
                type="button"
                onClick={handleCsvExport}
                className="inline-flex items-center gap-1 border-l border-border px-3 py-2 text-xs font-medium hover:bg-accent"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Global Date & Branch Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-primary" />
          <select
            aria-label="Global date range filter"
            value={preset}
            onChange={(e) => setPreset(e.target.value as DateRangePreset)}
            className="rounded-lg border border-input bg-background px-3 py-1.5 text-sm font-medium outline-none focus:ring-2 focus:ring-primary"
          >
            {DATE_PRESET_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="Custom start date"
              value={customStart || range.startDate}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-lg border border-input bg-background px-2.5 py-1.5 text-sm"
            />
            <span className="text-xs text-muted-foreground">to</span>
            <input
              type="date"
              aria-label="Custom end date"
              value={customEnd || range.endDate}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-lg border border-input bg-background px-2.5 py-1.5 text-sm"
            />
          </div>
        )}

        <div className="ml-auto flex items-center gap-2">
          {canSwitchAllBranches ? (
            <div className="flex items-center gap-1.5 rounded-lg border border-input bg-background px-3 py-1.5 text-sm">
              <Building2 className="h-4 w-4 text-primary" />
              <select
                aria-label="Reports branch selector"
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="bg-transparent font-medium outline-none"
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
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-xs font-medium">
              <Lock className="h-3.5 w-3.5 text-primary" />
              <span>{branchLabel}</span>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* 9 Clickable KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <KpiCard
          title="Total Members"
          value={loading ? '—' : bi.kpis.totalMembers}
          subtitle={`As of ${range.endDate}`}
          icon={Users}
          onClick={() => setActiveTab('memberships')}
        />
        <KpiCard
          title="Active Members"
          value={loading ? '—' : bi.kpis.activeMembers}
          subtitle={`${bi.kpis.activeRate}% Active Rate`}
          icon={UserCheck}
          accent="text-emerald-600"
          onClick={() => setActiveTab('memberships')}
        />
        <KpiCard
          title="Expired Memberships"
          value={loading ? '—' : bi.kpis.expiredMemberships}
          subtitle="Requires renewal"
          icon={UserX}
          accent="text-rose-600"
          onClick={() => setActiveTab('memberships')}
        />
        <KpiCard
          title="New Registrations"
          value={loading ? '—' : bi.kpis.newRegistrations}
          subtitle={range.label}
          change={bi.kpis.newRegistrationsChange}
          icon={UserPlus}
          accent="text-blue-600"
          onClick={() => setActiveTab('memberships')}
        />
        <KpiCard
          title="Today's Attendance"
          value={loading ? '—' : bi.kpis.todaysAttendance}
          subtitle="Always today's check-ins"
          icon={CalendarCheck}
          accent="text-indigo-600"
          onClick={() => setActiveTab('attendance')}
        />
        <KpiCard
          title="Pending Payments"
          value={loading ? '—' : formatCurrency(bi.kpis.pendingPayments)}
          subtitle={`${bi.kpis.pendingCount} unpaid/partial`}
          icon={AlertCircle}
          accent="text-amber-600"
          onClick={() => setActiveTab('pending')}
        />
        <KpiCard
          title="Total Revenue"
          value={loading ? '—' : formatCurrency(bi.kpis.totalRevenue)}
          subtitle={`Net collections (${range.label})`}
          change={bi.kpis.revenueChange}
          icon={IndianRupee}
          accent="text-emerald-600"
          onClick={() => setActiveTab('revenue')}
        />
        <KpiCard
          title="Total Expenses"
          value={loading ? '—' : formatCurrency(bi.kpis.totalExpenses)}
          subtitle={range.label}
          change={bi.kpis.expensesChange}
          icon={Wallet}
          accent="text-rose-600"
          onClick={() => setActiveTab('expenses')}
        />
        <KpiCard
          title="Net Operating Profit"
          value={loading ? '—' : formatCurrency(bi.kpis.netProfit)}
          subtitle="Revenue - Expenses"
          change={bi.kpis.netProfitChange}
          icon={TrendingUp}
          accent="text-primary"
          onClick={() => setActiveTab('overview')}
        />
      </div>

      {/* Report Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === t.id
                ? 'bg-primary text-primary-foreground'
                : 'border border-border bg-card hover:bg-accent'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Overview */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-border bg-card p-5">
              <h2 className="mb-4 text-sm font-semibold">Revenue vs Expenses Trend</h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={bi.trendSeries}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis dataKey="label" className="text-xs" />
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
                    <Area
                      type="monotone"
                      dataKey="expenses"
                      stroke="#e11d48"
                      fill="#e11d48"
                      fillOpacity={0.1}
                      name="Expenses (₹)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-5">
              <h2 className="mb-4 text-sm font-semibold">Attendance Trend</h2>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={bi.trendSeries}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                    <XAxis dataKey="label" className="text-xs" />
                    <YAxis allowDecimals={false} className="text-xs" />
                    <Tooltip />
                    <Bar dataKey="checkins" fill="#2563eb" radius={[4, 4, 0, 0]} name="Check-ins" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Revenue Analytics */}
      {activeTab === 'revenue' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">UPI Collections</p>
              <p className="mt-1 text-xl font-bold">{formatCurrency(bi.revenue.methodTotals.upi)}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Cash Collections</p>
              <p className="mt-1 text-xl font-bold">{formatCurrency(bi.revenue.methodTotals.cash)}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Card Collections</p>
              <p className="mt-1 text-xl font-bold">{formatCurrency(bi.revenue.methodTotals.card)}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Mixed Payments (Gross)</p>
              <p className="mt-1 text-xl font-bold">{formatCurrency(bi.revenue.methodTotals.mixed)}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">New Membership Revenue</p>
              <p className="mt-1 text-xl font-bold">{formatCurrency(bi.revenue.newMembershipRevenue)}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Renewal Revenue</p>
              <p className="mt-1 text-xl font-bold">{formatCurrency(bi.revenue.renewalRevenue)}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Discounts Given</p>
              <p className="mt-1 text-xl font-bold text-amber-600">
                {formatCurrency(bi.revenue.totalDiscounts)}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Refunds Deducted</p>
              <p className="mt-1 text-xl font-bold text-rose-600">
                {formatCurrency(bi.revenue.totalRefunds)}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-3 text-sm font-semibold">
              Revenue Transactions ({bi.revenue.transactions.length})
            </div>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Receipt #</th>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Package</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {bi.revenue.transactions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                      No revenue transactions in this period.
                    </td>
                  </tr>
                ) : (
                  bi.revenue.transactions.map((p) => (
                    <tr key={p.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-mono text-xs">{p.transaction_code}</td>
                      <td className="px-4 py-3">
                        {p.member?.full_name || '—'} ({p.member?.member_code || '—'})
                      </td>
                      <td className="px-4 py-3 text-xs">{p.branch?.name || '—'}</td>
                      <td className="px-4 py-3 text-xs">{p.membership?.plan?.name || '—'}</td>
                      <td className="px-4 py-3 text-xs">{p.payment_date.slice(0, 10)}</td>
                      <td className="px-4 py-3 uppercase text-xs">{p.payment_method}</td>
                      <td className="px-4 py-3 font-semibold">{formatCurrency(p.amount)}</td>
                      <td className="px-4 py-3 capitalize text-xs">{p.status || 'completed'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Expense Analytics */}
      {activeTab === 'expenses' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {bi.expenses.byCategory.map((c) => (
              <div key={c.category} className="rounded-xl border border-border bg-card p-4">
                <p className="text-xs text-muted-foreground">{c.category}</p>
                <p className="mt-1 text-xl font-bold text-rose-600">{formatCurrency(c.amount)}</p>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-3 text-sm font-semibold">
              Expense Records ({bi.expenses.records.length})
            </div>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {bi.expenses.records.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                      No expenses recorded in this period.
                    </td>
                  </tr>
                ) : (
                  bi.expenses.records.map((e) => (
                    <tr key={e.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 text-xs">{e.expense_date}</td>
                      <td className="px-4 py-3 font-medium">{e.category_name}</td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {e.description || '—'}
                      </td>
                      <td className="px-4 py-3 uppercase text-xs">{e.payment_method}</td>
                      <td className="px-4 py-3 text-right font-semibold">
                        {formatCurrency(e.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Membership Analytics */}
      {activeTab === 'memberships' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Upcoming Renewals (14d)</p>
              <p className="mt-1 text-2xl font-bold">{bi.memberships.upcomingRenewals.length}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Members Not Renewed</p>
              <p className="mt-1 text-2xl font-bold text-rose-600">
                {bi.memberships.notRenewedMembers.length}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Membership Renewal Rate</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600">
                {bi.memberships.renewalRate}%
              </p>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-border bg-card p-5">
              <h3 className="mb-3 text-sm font-semibold">Package-wise Member Distribution</h3>
              <div className="space-y-2 text-sm">
                {bi.memberships.packageDistribution.map((p) => (
                  <div key={p.name} className="flex justify-between border-b border-border pb-1.5">
                    <span>{p.name}</span>
                    <span className="font-semibold">{p.count}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-5">
              <h3 className="mb-3 text-sm font-semibold">Members Who Have Not Renewed</h3>
              {bi.memberships.notRenewedMembers.length === 0 ? (
                <p className="text-xs text-muted-foreground">All expired members have renewed.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {bi.memberships.notRenewedMembers.map((ms) => (
                    <div key={ms.id} className="flex justify-between border-b border-border pb-1.5">
                      <span className="font-medium">
                        {ms.member?.full_name || '—'} ({ms.member?.member_code || '—'})
                      </span>
                      <span className="text-rose-600">Expired {ms.expiry_date}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 5: Attendance Analytics */}
      {activeTab === 'attendance' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Period Check-ins</p>
              <p className="mt-1 text-xl font-bold">{bi.attendance.periodCheckins}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Avg Daily Check-ins</p>
              <p className="mt-1 text-xl font-bold">{bi.attendance.avgDailyCheckins}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Inactive ≥ 7 Days</p>
              <p className="mt-1 text-xl font-bold text-amber-600">{bi.attendance.inactive7Days}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Inactive ≥ 15 Days</p>
              <p className="mt-1 text-xl font-bold text-orange-600">{bi.attendance.inactive15Days}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Inactive ≥ 30 Days</p>
              <p className="mt-1 text-xl font-bold text-rose-600">{bi.attendance.inactive30Days}</p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-3 text-sm font-semibold">
              Most Active Members
            </div>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Member ID</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Period Visits</th>
                  <th className="px-4 py-3">Last Visit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {bi.attendance.mostActiveMembers.map((row) => (
                  <tr key={row.member.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-mono text-xs">{row.member.member_code}</td>
                    <td className="px-4 py-3 font-medium">{row.member.full_name}</td>
                    <td className="px-4 py-3 font-semibold">{row.visits}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{row.lastVisit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 6: Pending Payments */}
      {activeTab === 'pending' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-center justify-between">
            <span className="text-sm font-semibold text-amber-800 dark:text-amber-300">
              Total Outstanding Balance (As of {range.endDate})
            </span>
            <span className="text-xl font-bold text-amber-700 dark:text-amber-300">
              {formatCurrency(bi.pendingPayments.totalOutstanding)}
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Member ID</th>
                  <th className="px-4 py-3">Member Name</th>
                  <th className="px-4 py-3">Mobile</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Membership</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Paid</th>
                  <th className="px-4 py-3">Outstanding</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {bi.pendingPayments.rows.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-muted-foreground">
                      No pending payments found.
                    </td>
                  </tr>
                ) : (
                  bi.pendingPayments.rows.map((r) => (
                    <tr key={r.membershipId} className="hover:bg-muted/30">
                      <td className="px-4 py-3 font-mono text-xs">{r.memberCode}</td>
                      <td className="px-4 py-3 font-medium">{r.memberName}</td>
                      <td className="px-4 py-3 text-xs">{r.mobile}</td>
                      <td className="px-4 py-3 text-xs">{r.branchName}</td>
                      <td className="px-4 py-3 text-xs">{r.planName}</td>
                      <td className="px-4 py-3">{formatCurrency(r.totalAmount)}</td>
                      <td className="px-4 py-3 text-emerald-600">{formatCurrency(r.paidAmount)}</td>
                      <td className="px-4 py-3 font-semibold text-amber-600">
                        {formatCurrency(r.outstandingBalance)}
                      </td>
                      <td className="px-4 py-3 text-xs">{r.dueDate}</td>
                      <td className="px-4 py-3 text-xs">{r.paymentStatus}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 7: Branch-wise Analytics */}
      {activeTab === 'branches' && (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <div className="border-b border-border px-4 py-3 text-sm font-semibold flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" />
            Branch Performance ({branchLabel})
          </div>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Branch</th>
                <th className="px-4 py-3 text-right">Members</th>
                <th className="px-4 py-3 text-right">New Reg.</th>
                <th className="px-4 py-3 text-right">Attendance</th>
                <th className="px-4 py-3 text-right">Revenue</th>
                <th className="px-4 py-3 text-right">Expenses</th>
                <th className="px-4 py-3 text-right">Net Profit</th>
                <th className="px-4 py-3 text-right">Pending</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {bi.branchPerformance.map((row) => (
                <tr key={row.branchId} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium">
                    {row.branchName} ({row.branchCode})
                  </td>
                  <td className="px-4 py-3 text-right">{row.members}</td>
                  <td className="px-4 py-3 text-right">{row.newRegistrations}</td>
                  <td className="px-4 py-3 text-right">{row.attendance}</td>
                  <td className="px-4 py-3 text-right text-emerald-600 font-medium">
                    {formatCurrency(row.revenue)}
                  </td>
                  <td className="px-4 py-3 text-right text-rose-600 font-medium">
                    {formatCurrency(row.expenses)}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold">
                    {formatCurrency(row.netProfit)}
                  </td>
                  <td className="px-4 py-3 text-right text-amber-600">
                    {formatCurrency(row.pendingPayments)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab 8: Staff & Trainer Analytics */}
      {activeTab === 'staff' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-3 text-sm font-semibold">
              Staff Collections & Performance
            </div>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Staff</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3 text-right">Tx Count</th>
                  <th className="px-4 py-3 text-right">Collected</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {bi.staffPerformance.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">
                      No staff collections in this period.
                    </td>
                  </tr>
                ) : (
                  bi.staffPerformance.map((s) => (
                    <tr key={`${s.name}-${s.branchName}`}>
                      <td className="px-4 py-3 font-medium">{s.name}</td>
                      <td className="px-4 py-3 text-xs">{s.branchName}</td>
                      <td className="px-4 py-3 text-right">{s.txCount}</td>
                      <td className="px-4 py-3 text-right font-semibold">
                        {formatCurrency(s.collections)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-3 text-sm font-semibold">
              Trainer Assigned Members
            </div>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Trainer</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Specialization</th>
                  <th className="px-4 py-3 text-right">Assigned (Active)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {bi.trainerPerformance.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-3 font-medium">{t.name}</td>
                    <td className="px-4 py-3 text-xs">{t.branchName}</td>
                    <td className="px-4 py-3 text-xs">{t.specialization}</td>
                    <td className="px-4 py-3 text-right font-semibold">
                      {t.assignedCount} ({t.activeAssignedCount})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Printable PDF Report Modal */}
      {pdfOpen && (
        <PrintableAnalyticsReport
          organization={organization}
          branchLabel={branchLabel}
          range={range}
          bi={bi}
          onClose={() => setPdfOpen(false)}
        />
      )}
    </div>
  )
}
