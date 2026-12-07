import { useAuth } from '@/contexts/AuthContext'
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
  Dumbbell,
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

const REVENUE_DATA = [
  { month: 'Jul', revenue: 185000, expenses: 72000 },
  { month: 'Aug', revenue: 210000, expenses: 75000 },
  { month: 'Sep', revenue: 198000, expenses: 71000 },
  { month: 'Oct', revenue: 245000, expenses: 82000 },
  { month: 'Nov', revenue: 268000, expenses: 84000 },
  { month: 'Dec', revenue: 294000, expenses: 86000 },
]

const ATTENDANCE_DATA = [
  { day: 'Mon', checkins: 142 },
  { day: 'Tue', checkins: 128 },
  { day: 'Wed', checkins: 156 },
  { day: 'Thu', checkins: 139 },
  { day: 'Fri', checkins: 164 },
  { day: 'Sat', checkins: 188 },
  { day: 'Sun', checkins: 94 },
]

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
  const { profile, hasPermission, hasRole } = useAuth()
  const canViewRevenue = hasPermission('revenue_reports', 'view')
  const canViewExpenses = hasPermission('expenses', 'view')
  const canViewProfit = hasPermission('profit_reports', 'view')

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Welcome back, {profile?.full_name}
        </h1>
        <p className="text-sm text-muted-foreground">
          {profile?.role?.name} Dashboard — Real-time overview
        </p>
      </div>

      {/* Role-Based KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {!hasRole('accountant') && (
          <>
            <StatCard title="Total Members" value={428} subtitle="+18 this month" icon={Users} />
            <StatCard
              title="Active Members"
              value={364}
              subtitle="85% retention"
              icon={UserCheck}
              accent="text-emerald-600"
            />
            <StatCard
              title="Expiring Soon (7d)"
              value={24}
              subtitle="Follow-up required"
              icon={RefreshCw}
              accent="text-amber-600"
            />
            <StatCard
              title="Today's Attendance"
              value={142}
              subtitle="Peak: 6:00 PM - 8:00 PM"
              icon={CalendarCheck}
              accent="text-blue-600"
            />
          </>
        )}

        {hasRole('receptionist') || hasRole('gym_staff') ? (
          <>
            <StatCard title="Today's Registrations" value={6} subtitle="2 pending ID cards" icon={UserPlus} />
            <StatCard title="Expired Members" value={38} subtitle="Eligible for renewal" icon={UserX} accent="text-rose-600" />
          </>
        ) : null}

        {hasRole('trainer') && (
          <StatCard title="Assigned Members" value={28} subtitle="4 sessions today" icon={Dumbbell} />
        )}

        {/* Financial KPIs: Strictly gated by permissions */}
        {canViewRevenue && (
          <StatCard
            title="Monthly Revenue"
            value="₹2,94,000"
            subtitle="+9.7% vs last month"
            icon={IndianRupee}
            accent="text-emerald-600"
          />
        )}
        {canViewExpenses && (
          <StatCard
            title="Monthly Expenses"
            value="₹86,000"
            subtitle="Rent, utilities & salaries"
            icon={Wallet}
            accent="text-rose-600"
          />
        )}
        {canViewProfit && (
          <StatCard
            title="Net Profit"
            value="₹2,08,000"
            subtitle="70.7% operating margin"
            icon={TrendingUp}
            accent="text-primary"
          />
        )}
      </div>

      {/* Charts Section */}
      <div className="grid gap-6 lg:grid-cols-2">
        {canViewRevenue && (
          <div className="rounded-xl border border-border bg-card p-5">
            <h2 className="mb-4 text-base font-semibold">Revenue vs Expenses (6 Months)</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={REVENUE_DATA}>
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
          <h2 className="mb-4 text-base font-semibold">Weekly Attendance Check-ins</h2>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ATTENDANCE_DATA}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="day" className="text-xs" />
                <YAxis className="text-xs" />
                <Tooltip />
                <Bar dataKey="checkins" fill="#2563eb" radius={[4, 4, 0, 0]} name="Check-ins" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  )
}
