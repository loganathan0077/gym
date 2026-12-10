import {
  addDays,
  differenceInDays,
  endOfMonth,
  endOfWeek,
  format,
  parseISO,
  startOfMonth,
  startOfWeek,
  startOfYear,
  subDays,
  subMonths,
  subWeeks,
} from 'date-fns'
import { roundCurrency } from '@/lib/payment-utils'
import type {
  Branch,
  Expense,
  Member,
  Membership,
  Payment,
  PaymentRefund,
} from '@/types/database'

export type DateRangePreset =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_week'
  | 'last_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom'

export const DATE_PRESET_OPTIONS: Array<{ value: DateRangePreset; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last_7_days', label: 'Last 7 Days' },
  { value: 'last_30_days', label: 'Last 30 Days' },
  { value: 'this_week', label: 'This Week' },
  { value: 'last_week', label: 'Last Week' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'this_year', label: 'This Year' },
  { value: 'custom', label: 'Custom Date Range' },
]

export interface DateRangeResult {
  preset: DateRangePreset
  startDate: string
  endDate: string
  prevStartDate: string
  prevEndDate: string
  todayDate: string
  label: string
}

/**
 * Formats a Date or ISO timestamp into YYYY-MM-DD in the organization's configured timezone.
 */
export function toOrgDateKey(input: string | Date, timezone = 'Asia/Kolkata'): string {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim()
  }
  try {
    const date = typeof input === 'string' ? new Date(input) : input
    if (Number.isNaN(date.getTime())) return String(input).slice(0, 10)
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date)
    const y = parts.find((p) => p.type === 'year')?.value
    const m = parts.find((p) => p.type === 'month')?.value
    const d = parts.find((p) => p.type === 'day')?.value
    if (y && m && d) return `${y}-${m}-${d}`
  } catch {
    // Fallback if timezone is invalid
  }
  return typeof input === 'string' ? input.slice(0, 10) : format(input, 'yyyy-MM-dd')
}

export function getDateRangeForPreset(
  preset: DateRangePreset,
  timezone = 'Asia/Kolkata',
  customStart?: string,
  customEnd?: string,
  referenceDate: Date = new Date()
): DateRangeResult {
  const todayStr = toOrgDateKey(referenceDate, timezone)
  const today = parseISO(todayStr)

  let start = today
  let end = today
  let label = 'Today'

  switch (preset) {
    case 'today':
      start = today
      end = today
      label = 'Today'
      break
    case 'yesterday':
      start = subDays(today, 1)
      end = subDays(today, 1)
      label = 'Yesterday'
      break
    case 'last_7_days':
      start = subDays(today, 6)
      end = today
      label = 'Last 7 Days'
      break
    case 'last_30_days':
      start = subDays(today, 29)
      end = today
      label = 'Last 30 Days'
      break
    case 'this_week':
      start = startOfWeek(today, { weekStartsOn: 1 })
      end = today
      label = 'This Week'
      break
    case 'last_week': {
      const lastWk = subWeeks(today, 1)
      start = startOfWeek(lastWk, { weekStartsOn: 1 })
      end = endOfWeek(lastWk, { weekStartsOn: 1 })
      label = 'Last Week'
      break
    }
    case 'this_month':
      start = startOfMonth(today)
      end = today
      label = 'This Month'
      break
    case 'last_month': {
      const lastMo = subMonths(today, 1)
      start = startOfMonth(lastMo)
      end = endOfMonth(lastMo)
      label = 'Last Month'
      break
    }
    case 'this_year':
      start = startOfYear(today)
      end = today
      label = 'This Year'
      break
    case 'custom': {
      const s = customStart && /^\d{4}-\d{2}-\d{2}$/.test(customStart) ? parseISO(customStart) : today
      const e = customEnd && /^\d{4}-\d{2}-\d{2}$/.test(customEnd) ? parseISO(customEnd) : today
      start = s <= e ? s : e
      end = s <= e ? e : s
      label = `${format(start, 'dd MMM yyyy')} - ${format(end, 'dd MMM yyyy')}`
      break
    }
  }

  const spanDays = Math.max(1, differenceInDays(end, start) + 1)
  const prevEnd = subDays(start, 1)
  const prevStart = subDays(prevEnd, spanDays - 1)

  return {
    preset,
    startDate: format(start, 'yyyy-MM-dd'),
    endDate: format(end, 'yyyy-MM-dd'),
    prevStartDate: format(prevStart, 'yyyy-MM-dd'),
    prevEndDate: format(prevEnd, 'yyyy-MM-dd'),
    todayDate: todayStr,
    label,
  }
}

export function calcPercentChange(current: number, previous: number): number | null {
  if (previous === 0) {
    return current === 0 ? 0 : null
  }
  return roundCurrency(((current - previous) / Math.abs(previous)) * 100)
}

export function isDateInRange(dateKey: string, startDate: string, endDate: string): boolean {
  return dateKey >= startDate && dateKey <= endDate
}

export interface AnalyticsDataset {
  branches: Branch[]
  members: Member[]
  memberships: Membership[]
  membershipTransactions: Array<{
    id: string
    membership_id: string
    member_id: string
    transaction_type: 'new' | 'renewal' | 'extension' | 'upgrade'
    plan_name: string
    final_price: number
    created_at: string
  }>
  payments: Payment[]
  refunds: PaymentRefund[]
  expenses: Expense[]
  attendance: Array<{
    id: string
    branch_id: string
    member_id: string
    check_in_time: string
    check_out_time?: string | null
    recorded_by?: string | null
    member?: Member
  }>
  staff: Array<{
    id: string
    branch_id: string
    profile_id?: string | null
    staff_code: string
    full_name: string
    designation: string
    employment_status: string
  }>
  trainers: Array<{
    id: string
    branch_id: string
    profile_id?: string | null
    full_name: string
    specialization?: string
    status: string
  }>
}

/**
 * Deduplicates rapid duplicate check-ins by the same member within 15 minutes.
 */
export function deduplicateAttendance<
  T extends { member_id: string; check_in_time: string }
>(records: T[]): T[] {
  const sorted = [...records].sort(
    (a, b) => new Date(a.check_in_time).getTime() - new Date(b.check_in_time).getTime()
  )
  const lastSeenByMember = new Map<string, number>()
  const result: T[] = []

  for (const rec of sorted) {
    const ts = new Date(rec.check_in_time).getTime()
    const prevTs = lastSeenByMember.get(rec.member_id)
    if (prevTs !== undefined && Math.abs(ts - prevTs) < 15 * 60 * 1000) {
      continue
    }
    lastSeenByMember.set(rec.member_id, ts)
    result.push(rec)
  }

  return result.sort(
    (a, b) => new Date(b.check_in_time).getTime() - new Date(a.check_in_time).getTime()
  )
}

export function computeBusinessIntelligence(
  dataset: AnalyticsDataset,
  range: DateRangeResult,
  timezone = 'Asia/Kolkata'
) {
  const { startDate, endDate, prevStartDate, prevEndDate, todayDate } = range

  const branchMap = new Map(dataset.branches.map((b) => [b.id, b]))
  const memberMap = new Map(dataset.members.map((m) => [m.id, m]))
  const txTypeByMembership = new Map<string, string>()
  for (const tx of dataset.membershipTransactions) {
    txTypeByMembership.set(tx.membership_id, tx.transaction_type)
  }

  // 1. Members as of endDate
  const membersAsOfEnd = dataset.members.filter(
    (m) => toOrgDateKey(m.joining_date || m.created_at, timezone) <= endDate
  )
  const totalMembers = membersAsOfEnd.length

  // Avoid double-counting members with multiple membership records
  const activeMemberIds = new Set<string>()
  for (const m of membersAsOfEnd) {
    if (m.status === 'active') activeMemberIds.add(m.id)
  }
  const activeMembers = activeMemberIds.size
  const activeRate = totalMembers > 0 ? roundCurrency((activeMembers / totalMembers) * 100) : 0

  const newRegistrations = dataset.members.filter((m) =>
    isDateInRange(toOrgDateKey(m.joining_date || m.created_at, timezone), startDate, endDate)
  ).length
  const prevNewRegistrations = dataset.members.filter((m) =>
    isDateInRange(toOrgDateKey(m.joining_date || m.created_at, timezone), prevStartDate, prevEndDate)
  ).length

  // 2. Expired & Upcoming Memberships
  const isMembershipExpiredAsOf = (ms: Membership, refDate: string) => {
    if (ms.status === 'cancelled' || ms.status === 'frozen') return false
    return ms.status === 'expired' || ms.expiry_date < refDate
  }

  const expiredMembershipsList = dataset.memberships.filter(
    (ms) => ms.start_date <= endDate && isMembershipExpiredAsOf(ms, todayDate)
  )
  const expiredMemberships = expiredMembershipsList.length

  const upcomingRenewalsList = dataset.memberships.filter((ms) => {
    if (ms.status === 'cancelled' || ms.status === 'frozen') return false
    const days = differenceInDays(parseISO(ms.expiry_date), parseISO(todayDate))
    return days >= 0 && days <= 14
  })

  // Members who have not renewed (expired and no newer active membership)
  const notRenewedMembers = expiredMembershipsList
    .filter((exp) => {
      const hasActive = dataset.memberships.some(
        (other) =>
          other.member_id === exp.member_id &&
          other.id !== exp.id &&
          !isMembershipExpiredAsOf(other, todayDate) &&
          other.status !== 'cancelled'
      )
      return !hasActive
    })
    .map((ms) => ({
      ...ms,
      member: ms.member || memberMap.get(ms.member_id),
      branch: ms.branch || branchMap.get(ms.branch_id),
    }))

  const renewalMembershipsCount = dataset.memberships.filter(
    (ms) => txTypeByMembership.get(ms.id) === 'renewal'
  ).length
  const renewalDenominator = renewalMembershipsCount + notRenewedMembers.length
  const renewalRate =
    renewalDenominator > 0 ? roundCurrency((renewalMembershipsCount / renewalDenominator) * 100) : 0

  // 3. Payments & Refunds (Net Collections)
  const successfulPayments = dataset.payments.filter(
    (p) => (p.status || 'completed') === 'completed'
  )
  const approvedRefunds = dataset.refunds.filter((r) => r.status === 'approved')

  const periodPayments = successfulPayments.filter((p) =>
    isDateInRange(toOrgDateKey(p.payment_date, timezone), startDate, endDate)
  )
  const prevPeriodPayments = successfulPayments.filter((p) =>
    isDateInRange(toOrgDateKey(p.payment_date, timezone), prevStartDate, prevEndDate)
  )

  const periodRefunds = approvedRefunds.filter((r) =>
    isDateInRange(toOrgDateKey(r.refunded_at || r.created_at || '', timezone), startDate, endDate)
  )
  const prevPeriodRefunds = approvedRefunds.filter((r) =>
    isDateInRange(
      toOrgDateKey(r.refunded_at || r.created_at || '', timezone),
      prevStartDate,
      prevEndDate
    )
  )

  const grossRevenue = roundCurrency(periodPayments.reduce((s, p) => s + Number(p.amount || 0), 0))
  const totalRefunds = roundCurrency(periodRefunds.reduce((s, r) => s + Number(r.amount || 0), 0))
  const totalRevenue = Math.max(0, roundCurrency(grossRevenue - totalRefunds))

  const prevGrossRevenue = roundCurrency(
    prevPeriodPayments.reduce((s, p) => s + Number(p.amount || 0), 0)
  )
  const prevTotalRefunds = roundCurrency(
    prevPeriodRefunds.reduce((s, r) => s + Number(r.amount || 0), 0)
  )
  const prevTotalRevenue = Math.max(0, roundCurrency(prevGrossRevenue - prevTotalRefunds))

  // Method breakdown (mixed payments attributed to allocations without double-counting totalRevenue)
  const methodTotals = {
    upi: 0,
    cash: 0,
    card: 0,
    mixed: 0,
    bank_transfer: 0,
    other: 0,
  }
  let newMembershipRevenue = 0
  let renewalRevenue = 0

  for (const p of periodPayments) {
    const amt = Number(p.amount || 0)
    if (p.payment_method === 'mixed') {
      methodTotals.mixed = roundCurrency(methodTotals.mixed + amt)
      if (p.allocations && p.allocations.length > 0) {
        for (const alloc of p.allocations) {
          const m = alloc.method as keyof typeof methodTotals
          if (m in methodTotals) {
            methodTotals[m] = roundCurrency(methodTotals[m] + Number(alloc.amount || 0))
          }
        }
      }
    } else {
      const m = (p.payment_method || 'other') as keyof typeof methodTotals
      if (m in methodTotals) {
        methodTotals[m] = roundCurrency(methodTotals[m] + amt)
      }
    }

    const txType = p.membership_id ? txTypeByMembership.get(p.membership_id) : undefined
    if (txType === 'renewal') {
      renewalRevenue = roundCurrency(renewalRevenue + amt)
    } else {
      newMembershipRevenue = roundCurrency(newMembershipRevenue + amt)
    }
  }

  const totalDiscounts = roundCurrency(
    dataset.memberships
      .filter((ms) => isDateInRange(ms.start_date, startDate, endDate))
      .reduce((s, ms) => s + Number(ms.discount_amount || 0), 0)
  )

  // Package-wise revenue
  const packageRevMap = new Map<string, { name: string; revenue: number; count: number }>()
  for (const p of periodPayments) {
    const pkgName = p.membership?.plan?.name || 'Membership Package'
    const entry = packageRevMap.get(pkgName) || { name: pkgName, revenue: 0, count: 0 }
    entry.revenue = roundCurrency(entry.revenue + Number(p.amount || 0))
    entry.count += 1
    packageRevMap.set(pkgName, entry)
  }

  // 4. Expenses
  const periodExpenses = dataset.expenses.filter((e) =>
    isDateInRange(toOrgDateKey(e.expense_date, timezone), startDate, endDate)
  )
  const prevPeriodExpenses = dataset.expenses.filter((e) =>
    isDateInRange(toOrgDateKey(e.expense_date, timezone), prevStartDate, prevEndDate)
  )
  const totalExpenses = roundCurrency(periodExpenses.reduce((s, e) => s + Number(e.amount || 0), 0))
  const prevTotalExpenses = roundCurrency(
    prevPeriodExpenses.reduce((s, e) => s + Number(e.amount || 0), 0)
  )
  const netProfit = roundCurrency(totalRevenue - totalExpenses)
  const prevNetProfit = roundCurrency(prevTotalRevenue - prevTotalExpenses)

  const expenseCategories = [
    'Rent',
    'Electricity',
    'Salary',
    'Maintenance',
    'Equipment',
    'Marketing',
    'Other',
  ]
  const expenseByCategoryMap = new Map<string, number>()
  for (const cat of expenseCategories) expenseByCategoryMap.set(cat, 0)
  for (const e of periodExpenses) {
    const key = expenseCategories.includes(e.category_name) ? e.category_name : 'Other'
    expenseByCategoryMap.set(key, roundCurrency((expenseByCategoryMap.get(key) || 0) + Number(e.amount || 0)))
  }

  // 5. Pending Payments as of endDate (never includes fully paid or cancelled)
  const pendingPaymentsList = dataset.memberships
    .filter((ms) => ms.status !== 'cancelled' && ms.start_date <= endDate)
    .map((ms) => {
      const msPayments = successfulPayments.filter(
        (p) =>
          p.membership_id === ms.id &&
          toOrgDateKey(p.payment_date, timezone) <= endDate
      )
      const msRefunds = approvedRefunds.filter((r) => {
        const pay = dataset.payments.find((p) => p.id === r.payment_id)
        return (
          pay?.membership_id === ms.id &&
          toOrgDateKey(r.refunded_at || r.created_at || '', timezone) <= endDate
        )
      })
      const paidFromRows = roundCurrency(
        msPayments.reduce((s, p) => s + Number(p.amount || 0), 0) -
          msRefunds.reduce((s, r) => s + Number(r.amount || 0), 0)
      )
      const paidAmount = Math.max(0, msPayments.length > 0 ? paidFromRows : Number(ms.paid_amount || 0))
      const finalPrice = roundCurrency(Number(ms.final_price || 0))
      const outstanding = Math.max(0, roundCurrency(finalPrice - paidAmount))
      const member = ms.member || memberMap.get(ms.member_id)
      const branch = ms.branch || branchMap.get(ms.branch_id)
      return {
        membershipId: ms.id,
        memberId: ms.member_id,
        memberCode: member?.member_code || '—',
        memberName: member?.full_name || '—',
        mobile: member?.mobile || '—',
        branchId: ms.branch_id,
        branchName: branch?.name || '—',
        planName: ms.plan?.name || 'Package',
        totalAmount: finalPrice,
        paidAmount,
        outstandingBalance: outstanding,
        dueDate: ms.expiry_date,
        paymentStatus: paidAmount > 0 ? 'Partially Paid' : 'Pending',
      }
    })
    .filter((row) => row.outstandingBalance > 0)

  const totalPendingPayments = roundCurrency(
    pendingPaymentsList.reduce((s, r) => s + r.outstandingBalance, 0)
  )

  // 6. Attendance Analytics (deduplicated)
  const deduplicatedAttendance = deduplicateAttendance(dataset.attendance)
  const todaysAttendance = deduplicatedAttendance.filter(
    (a) => toOrgDateKey(a.check_in_time, timezone) === todayDate
  ).length
  const periodAttendance = deduplicatedAttendance.filter((a) =>
    isDateInRange(toOrgDateKey(a.check_in_time, timezone), startDate, endDate)
  )
  const periodDays = Math.max(1, differenceInDays(parseISO(endDate), parseISO(startDate)) + 1)
  const avgDailyCheckins = roundCurrency(periodAttendance.length / periodDays)

  // Member attendance counts & inactivity (7, 15, 30 days)
  const visitsByMember = new Map<string, { count: number; lastVisit: string }>()
  for (const a of deduplicatedAttendance) {
    const dateKey = toOrgDateKey(a.check_in_time, timezone)
    const prev = visitsByMember.get(a.member_id)
    if (!prev) {
      visitsByMember.set(a.member_id, {
        count: isDateInRange(dateKey, startDate, endDate) ? 1 : 0,
        lastVisit: dateKey,
      })
    } else {
      if (isDateInRange(dateKey, startDate, endDate)) prev.count += 1
      if (dateKey > prev.lastVisit) prev.lastVisit = dateKey
    }
  }

  const mostActiveMembers = membersAsOfEnd
    .map((m) => ({
      member: m,
      visits: visitsByMember.get(m.id)?.count || 0,
      lastVisit: visitsByMember.get(m.id)?.lastVisit || 'Never',
    }))
    .sort((a, b) => b.visits - a.visits)
    .slice(0, 10)

  const inactive7Days = membersAsOfEnd.filter((m) => {
    const last = visitsByMember.get(m.id)?.lastVisit
    if (!last) return true
    return differenceInDays(parseISO(todayDate), parseISO(last)) >= 7
  }).length
  const inactive15Days = membersAsOfEnd.filter((m) => {
    const last = visitsByMember.get(m.id)?.lastVisit
    if (!last) return true
    return differenceInDays(parseISO(todayDate), parseISO(last)) >= 15
  }).length
  const inactive30Days = membersAsOfEnd.filter((m) => {
    const last = visitsByMember.get(m.id)?.lastVisit
    if (!last) return true
    return differenceInDays(parseISO(todayDate), parseISO(last)) >= 30
  }).length

  // 7. Daily Trend Series (Revenue, Expenses, Attendance)
  const trendBuckets = new Map<
    string,
    { date: string; label: string; revenue: number; expenses: number; checkins: number }
  >()
  const totalSpan = Math.min(90, periodDays)
  for (let i = 0; i < totalSpan; i++) {
    const d = addDays(parseISO(startDate), i)
    const key = format(d, 'yyyy-MM-dd')
    trendBuckets.set(key, {
      date: key,
      label: format(d, 'dd MMM'),
      revenue: 0,
      expenses: 0,
      checkins: 0,
    })
  }
  for (const p of periodPayments) {
    const key = toOrgDateKey(p.payment_date, timezone)
    const b = trendBuckets.get(key)
    if (b) b.revenue = roundCurrency(b.revenue + Number(p.amount || 0))
  }
  for (const e of periodExpenses) {
    const key = toOrgDateKey(e.expense_date, timezone)
    const b = trendBuckets.get(key)
    if (b) b.expenses = roundCurrency(b.expenses + Number(e.amount || 0))
  }
  for (const a of periodAttendance) {
    const key = toOrgDateKey(a.check_in_time, timezone)
    const b = trendBuckets.get(key)
    if (b) b.checkins += 1
  }

  // 8. Branch Performance
  const branchPerformance = dataset.branches.map((b) => {
    const bRev = roundCurrency(
      periodPayments.filter((p) => p.branch_id === b.id).reduce((s, p) => s + Number(p.amount || 0), 0) -
        periodRefunds.filter((r) => r.branch_id === b.id).reduce((s, r) => s + Number(r.amount || 0), 0)
    )
    const bExp = roundCurrency(
      periodExpenses.filter((e) => e.branch_id === b.id).reduce((s, e) => s + Number(e.amount || 0), 0)
    )
    const bMembers = membersAsOfEnd.filter((m) => m.branch_id === b.id).length
    const bNewReg = dataset.members.filter(
      (m) =>
        m.branch_id === b.id &&
        isDateInRange(toOrgDateKey(m.joining_date || m.created_at, timezone), startDate, endDate)
    ).length
    const bAttendance = periodAttendance.filter((a) => a.branch_id === b.id).length
    const bPending = roundCurrency(
      pendingPaymentsList
        .filter((r) => r.branchId === b.id)
        .reduce((s, r) => s + r.outstandingBalance, 0)
    )
    return {
      branchId: b.id,
      branchName: b.name,
      branchCode: b.code,
      revenue: Math.max(0, bRev),
      expenses: bExp,
      netProfit: roundCurrency(Math.max(0, bRev) - bExp),
      members: bMembers,
      newRegistrations: bNewReg,
      attendance: bAttendance,
      pendingPayments: bPending,
    }
  })

  // 9. Staff & Trainer Performance (never exposes confidential salaries)
  const staffPerformanceMap = new Map<
    string,
    {
      name: string
      branchName: string
      collections: number
      txCount: number
      checkinsRecorded: number
    }
  >()
  for (const p of periodPayments) {
    const name = p.collected_by_name || 'Staff Member'
    const branchName = branchMap.get(p.branch_id)?.name || '—'
    const key = `${name}::${branchName}`
    const cur = staffPerformanceMap.get(key) || {
      name,
      branchName,
      collections: 0,
      txCount: 0,
      checkinsRecorded: 0,
    }
    cur.collections = roundCurrency(cur.collections + Number(p.amount || 0))
    cur.txCount += 1
    staffPerformanceMap.set(key, cur)
  }

  const trainerPerformance = dataset.trainers.map((t) => {
    const assignedMembers = membersAsOfEnd.filter((m) => m.assigned_trainer_id === t.id)
    const assignedActive = assignedMembers.filter((m) => m.status === 'active').length
    const branchName = branchMap.get(t.branch_id)?.name || '—'
    return {
      id: t.id,
      name: t.full_name,
      specialization: t.specialization || 'General',
      branchName,
      assignedCount: assignedMembers.length,
      activeAssignedCount: assignedActive,
      status: t.status,
    }
  })

  // Package-wise member distribution
  const packageMemberDist = new Map<string, number>()
  for (const ms of dataset.memberships) {
    if (ms.status === 'cancelled') continue
    const pName = ms.plan?.name || 'Package'
    packageMemberDist.set(pName, (packageMemberDist.get(pName) || 0) + 1)
  }

  return {
    kpis: {
      totalMembers,
      activeMembers,
      activeRate,
      expiredMemberships,
      newRegistrations,
      newRegistrationsChange: calcPercentChange(newRegistrations, prevNewRegistrations),
      todaysAttendance,
      pendingPayments: totalPendingPayments,
      pendingCount: pendingPaymentsList.length,
      totalRevenue,
      revenueChange: calcPercentChange(totalRevenue, prevTotalRevenue),
      totalExpenses,
      expensesChange: calcPercentChange(totalExpenses, prevTotalExpenses),
      netProfit,
      netProfitChange: calcPercentChange(netProfit, prevNetProfit),
    },
    revenue: {
      grossRevenue,
      totalRefunds,
      netRevenue: totalRevenue,
      totalDiscounts,
      newMembershipRevenue,
      renewalRevenue,
      methodTotals,
      packageBreakdown: Array.from(packageRevMap.values()).sort((a, b) => b.revenue - a.revenue),
      transactions: periodPayments,
    },
    expenses: {
      totalExpenses,
      byCategory: Array.from(expenseByCategoryMap.entries()).map(([category, amount]) => ({
        category,
        amount,
      })),
      records: periodExpenses,
    },
    memberships: {
      totalMembers,
      activeMembers,
      expiredMemberships,
      newRegistrations,
      upcomingRenewals: upcomingRenewalsList,
      notRenewedMembers,
      renewalRate,
      packageDistribution: Array.from(packageMemberDist.entries()).map(([name, count]) => ({
        name,
        count,
      })),
    },
    attendance: {
      todaysAttendance,
      periodCheckins: periodAttendance.length,
      avgDailyCheckins,
      mostActiveMembers,
      inactive7Days,
      inactive15Days,
      inactive30Days,
      records: periodAttendance,
    },
    pendingPayments: {
      totalOutstanding: totalPendingPayments,
      rows: pendingPaymentsList,
    },
    branchPerformance,
    staffPerformance: Array.from(staffPerformanceMap.values()).sort(
      (a, b) => b.collections - a.collections
    ),
    trainerPerformance,
    trendSeries: Array.from(trendBuckets.values()),
  }
}
