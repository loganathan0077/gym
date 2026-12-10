import * as XLSX from 'xlsx'
import type { AnalyticsDataset, DateRangeResult } from '@/lib/analytics-utils'
import { computeBusinessIntelligence } from '@/lib/analytics-utils'
import type { Organization } from '@/types/database'

export type CsvDatasetKey =
  | 'revenue'
  | 'expenses'
  | 'members'
  | 'pending_payments'
  | 'branch_performance'
  | 'staff_performance'

export interface ExportPermissions {
  canViewMembers: boolean
  canViewExpenses: boolean
  canViewPayments: boolean
  canViewRevenue: boolean
}

export function buildAnalyticsWorkbook(params: {
  organization: Organization | null
  branchLabel: string
  range: DateRangeResult
  dataset: AnalyticsDataset
  bi: ReturnType<typeof computeBusinessIntelligence>
  permissions: ExportPermissions
}): XLSX.WorkBook {
  const { organization, branchLabel, range, dataset, bi, permissions } = params
  const wb = XLSX.utils.book_new()

  // 1. Executive Summary
  const summaryRows = [
    { Metric: 'Organization', Value: organization?.name || 'Gym Organization' },
    { Metric: 'Branch Scope', Value: branchLabel },
    { Metric: 'Reporting Period', Value: `${range.startDate} to ${range.endDate} (${range.label})` },
    { Metric: 'Generated At', Value: new Date().toISOString() },
    { Metric: 'Total Members', Value: bi.kpis.totalMembers },
    { Metric: 'Active Members', Value: bi.kpis.activeMembers },
    { Metric: 'Active Rate (%)', Value: bi.kpis.activeRate },
    { Metric: 'Expired Memberships', Value: bi.kpis.expiredMemberships },
    { Metric: 'New Registrations', Value: bi.kpis.newRegistrations },
    { Metric: "Today's Attendance", Value: bi.kpis.todaysAttendance },
    { Metric: 'Pending Payments (INR)', Value: permissions.canViewPayments ? bi.kpis.pendingPayments : 'Restricted' },
    { Metric: 'Total Revenue (INR)', Value: permissions.canViewRevenue ? bi.kpis.totalRevenue : 'Restricted' },
    { Metric: 'Total Expenses (INR)', Value: permissions.canViewExpenses ? bi.kpis.totalExpenses : 'Restricted' },
    {
      Metric: 'Net Operating Profit (INR)',
      Value: permissions.canViewRevenue && permissions.canViewExpenses ? bi.kpis.netProfit : 'Restricted',
    },
  ]
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Executive Summary')

  // 2. Members (never exports Aadhaar)
  const memberRows = permissions.canViewMembers
    ? dataset.members.map((m) => ({
        'Member ID': m.member_code,
        Name: m.full_name,
        Mobile: m.mobile,
        Gender: m.gender || '—',
        'Joining Date': m.joining_date,
        Status: m.status,
      }))
    : [{ Notice: 'Permission restricted' }]
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(memberRows.length ? memberRows : [{ Notice: 'No records' }]),
    'Members'
  )

  // 3. Memberships
  const membershipRows = dataset.memberships.map((ms) => ({
    'Member ID': ms.member?.member_code || '—',
    'Member Name': ms.member?.full_name || '—',
    Package: ms.plan?.name || '—',
    'Start Date': ms.start_date,
    'Expiry Date': ms.expiry_date,
    'Final Price': ms.final_price,
    'Paid Amount': ms.paid_amount,
    Status: ms.status,
  }))
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(membershipRows.length ? membershipRows : [{ Notice: 'No records' }]),
    'Memberships'
  )

  // 4. Revenue Transactions
  const revenueRows = permissions.canViewPayments
    ? bi.revenue.transactions.map((p) => ({
        'Receipt #': p.transaction_code,
        'Member ID': p.member?.member_code || '—',
        'Member Name': p.member?.full_name || '—',
        Branch: p.branch?.name || '—',
        Package: p.membership?.plan?.name || '—',
        'Payment Date': p.payment_date.slice(0, 10),
        Method: p.payment_method.toUpperCase(),
        Amount: p.amount,
        Status: p.status || 'completed',
      }))
    : [{ Notice: 'Permission restricted' }]
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(revenueRows.length ? revenueRows : [{ Notice: 'No records' }]),
    'Revenue Transactions'
  )

  // 5. Expenses
  const expenseRows = permissions.canViewExpenses
    ? bi.expenses.records.map((e) => ({
        Date: e.expense_date,
        Category: e.category_name,
        Description: e.description || '—',
        Method: e.payment_method.toUpperCase(),
        Amount: e.amount,
      }))
    : [{ Notice: 'Permission restricted' }]
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(expenseRows.length ? expenseRows : [{ Notice: 'No records' }]),
    'Expenses'
  )

  // 6. Attendance
  const attendanceRows = bi.attendance.records.map((a) => ({
    'Member ID': a.member?.member_code || '—',
    'Member Name': a.member?.full_name || '—',
    'Check-in Time': a.check_in_time,
    'Check-out Time': a.check_out_time || 'Active',
  }))
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(attendanceRows.length ? attendanceRows : [{ Notice: 'No records' }]),
    'Attendance'
  )

  // 7. Pending Payments
  const pendingRows = permissions.canViewPayments
    ? bi.pendingPayments.rows.map((r) => ({
        'Member ID': r.memberCode,
        'Member Name': r.memberName,
        Mobile: r.mobile,
        Branch: r.branchName,
        Membership: r.planName,
        'Total Amount': r.totalAmount,
        'Amount Paid': r.paidAmount,
        'Outstanding Balance': r.outstandingBalance,
        'Due Date': r.dueDate,
        Status: r.paymentStatus,
      }))
    : [{ Notice: 'Permission restricted' }]
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(pendingRows.length ? pendingRows : [{ Notice: 'No pending balances' }]),
    'Pending Payments'
  )

  // 8. Branch Performance
  const branchRows = bi.branchPerformance.map((b) => ({
    Branch: b.branchName,
    Code: b.branchCode,
    Revenue: permissions.canViewRevenue ? b.revenue : 'Restricted',
    Expenses: permissions.canViewExpenses ? b.expenses : 'Restricted',
    'Net Profit': permissions.canViewRevenue && permissions.canViewExpenses ? b.netProfit : 'Restricted',
    Members: b.members,
    'New Registrations': b.newRegistrations,
    Attendance: b.attendance,
    'Pending Payments': permissions.canViewPayments ? b.pendingPayments : 'Restricted',
  }))
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(branchRows.length ? branchRows : [{ Notice: 'No branches' }]),
    'Branch Performance'
  )

  // 9. Staff Performance (never includes salary)
  const staffRows = bi.staffPerformance.map((s) => ({
    Staff: s.name,
    Branch: s.branchName,
    Transactions: s.txCount,
    Collections: permissions.canViewPayments ? s.collections : 'Restricted',
  }))
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(staffRows.length ? staffRows : [{ Notice: 'No staff activity' }]),
    'Staff Performance'
  )

  return wb
}

export function exportAnalyticsExcel(params: Parameters<typeof buildAnalyticsWorkbook>[0]) {
  const wb = buildAnalyticsWorkbook(params)
  const slug = (params.organization?.name || 'gym').toLowerCase().replace(/[^a-z0-9]+/g, '-')
  XLSX.writeFile(wb, `${slug}-analytics-${params.range.startDate}-to-${params.range.endDate}.xlsx`)
}

export function buildCsvContent(
  datasetKey: CsvDatasetKey,
  dataset: AnalyticsDataset,
  bi: ReturnType<typeof computeBusinessIntelligence>,
  permissions: ExportPermissions
): string {
  let rows: Record<string, any>[] = []
  switch (datasetKey) {
    case 'revenue':
      if (!permissions.canViewPayments) throw new Error('Permission denied for revenue export')
      rows = bi.revenue.transactions.map((p) => ({
        Receipt: p.transaction_code,
        MemberID: p.member?.member_code || '',
        MemberName: p.member?.full_name || '',
        Branch: p.branch?.name || '',
        Package: p.membership?.plan?.name || '',
        Date: p.payment_date.slice(0, 10),
        Method: p.payment_method,
        Amount: p.amount,
        Status: p.status || 'completed',
      }))
      break
    case 'expenses':
      if (!permissions.canViewExpenses) throw new Error('Permission denied for expenses export')
      rows = bi.expenses.records.map((e) => ({
        Date: e.expense_date,
        Category: e.category_name,
        Description: e.description || '',
        Method: e.payment_method,
        Amount: e.amount,
      }))
      break
    case 'members':
      if (!permissions.canViewMembers) throw new Error('Permission denied for members export')
      rows = dataset.members.map((m) => ({
        MemberID: m.member_code,
        Name: m.full_name,
        Mobile: m.mobile,
        JoiningDate: m.joining_date,
        Status: m.status,
      }))
      break
    case 'pending_payments':
      if (!permissions.canViewPayments) throw new Error('Permission denied for pending payments export')
      rows = bi.pendingPayments.rows.map((r) => ({
        MemberID: r.memberCode,
        MemberName: r.memberName,
        Mobile: r.mobile,
        Branch: r.branchName,
        Membership: r.planName,
        TotalAmount: r.totalAmount,
        PaidAmount: r.paidAmount,
        OutstandingBalance: r.outstandingBalance,
        DueDate: r.dueDate,
        Status: r.paymentStatus,
      }))
      break
    case 'branch_performance':
      rows = bi.branchPerformance.map((b) => ({
        Branch: b.branchName,
        Code: b.branchCode,
        Revenue: permissions.canViewRevenue ? b.revenue : 0,
        Expenses: permissions.canViewExpenses ? b.expenses : 0,
        NetProfit: permissions.canViewRevenue && permissions.canViewExpenses ? b.netProfit : 0,
        Members: b.members,
        NewRegistrations: b.newRegistrations,
        Attendance: b.attendance,
        PendingPayments: permissions.canViewPayments ? b.pendingPayments : 0,
      }))
      break
    case 'staff_performance':
      rows = bi.staffPerformance.map((s) => ({
        Staff: s.name,
        Branch: s.branchName,
        Transactions: s.txCount,
        Collections: permissions.canViewPayments ? s.collections : 0,
      }))
      break
  }

  const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Notice: 'No records' }])
  return XLSX.utils.sheet_to_csv(ws)
}

export function downloadCsv(
  datasetKey: CsvDatasetKey,
  dataset: AnalyticsDataset,
  bi: ReturnType<typeof computeBusinessIntelligence>,
  permissions: ExportPermissions,
  orgName = 'gym'
) {
  const csv = buildCsvContent(datasetKey, dataset, bi, permissions)
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${orgName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${datasetKey}.csv`
  a.click()
  URL.revokeObjectURL(url)
}
