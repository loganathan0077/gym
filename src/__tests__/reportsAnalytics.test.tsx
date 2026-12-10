import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '@/contexts/AuthContext'
import { ReportsPage } from '@/pages/ReportsPage'
import {
  computeBusinessIntelligence,
  DATE_PRESET_OPTIONS,
  deduplicateAttendance,
  getDateRangeForPreset,
  type AnalyticsDataset,
} from '@/lib/analytics-utils'
import { buildAnalyticsWorkbook, buildCsvContent } from '@/lib/export-utils'
import { demoStore } from '@/lib/demoStore'

describe('Reports & Analytics Business Intelligence', () => {
  beforeEach(() => {
    localStorage.clear()
    demoStore.reset()
  })

  it('computes all 10 date filter presets accurately including custom range', () => {
    const ref = new Date('2026-12-10T10:00:00Z')
    for (const opt of DATE_PRESET_OPTIONS) {
      const res = getDateRangeForPreset(
        opt.value,
        'Asia/Kolkata',
        '2026-12-01',
        '2026-12-08',
        ref
      )
      expect(res.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(res.endDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(res.startDate <= res.endDate).toBe(true)
      if (opt.value === 'custom') {
        expect(res.startDate).toBe('2026-12-01')
        expect(res.endDate).toBe('2026-12-08')
      }
    }
  })

  it('calculates revenue (partial, mixed, refunds), expenses, pending balances, expiry, and deduplicated attendance accurately', () => {
    const dataset: AnalyticsDataset = {
      branches: [
        { id: 'b1', organization_id: 'o1', name: 'Branch A', code: 'BR-A', status: 'active' },
        { id: 'b2', organization_id: 'o1', name: 'Branch B', code: 'BR-B', status: 'active' },
      ],
      members: [
        {
          id: 'm1',
          organization_id: 'o1',
          branch_id: 'b1',
          member_code: 'M-1',
          full_name: 'Member One',
          mobile: '9000000001',
          joining_date: '2026-12-01',
          status: 'active',
          created_at: '2026-12-01T08:00:00Z',
        },
        {
          id: 'm2',
          organization_id: 'o1',
          branch_id: 'b2',
          member_code: 'M-2',
          full_name: 'Member Two',
          mobile: '9000000002',
          joining_date: '2026-11-01',
          status: 'expired',
          created_at: '2026-11-01T08:00:00Z',
        },
      ],
      memberships: [
        {
          id: 'ms1',
          organization_id: 'o1',
          branch_id: 'b1',
          member_id: 'm1',
          plan_id: 'p1',
          start_date: '2026-12-01',
          expiry_date: '2027-03-01',
          original_price: 5000,
          discount_amount: 500,
          final_price: 4500,
          paid_amount: 3000,
          status: 'active',
          plan: { id: 'p1', organization_id: 'o1', branch_id: null, name: 'Pro', duration_value: 3, duration_unit: 'months', original_price: 5000, selling_price: 4500, status: 'active' },
        },
        {
          id: 'ms2',
          organization_id: 'o1',
          branch_id: 'b2',
          member_id: 'm2',
          plan_id: 'p1',
          start_date: '2026-11-01',
          expiry_date: '2026-12-01',
          original_price: 2000,
          discount_amount: 0,
          final_price: 2000,
          paid_amount: 2000,
          status: 'expired',
        },
      ],
      membershipTransactions: [],
      payments: [
        {
          id: 'pay1',
          organization_id: 'o1',
          branch_id: 'b1',
          member_id: 'm1',
          membership_id: 'ms1',
          transaction_code: 'RCP-1',
          amount: 3000,
          payment_method: 'mixed',
          payment_type: 'partial',
          payment_date: '2026-12-05T10:00:00Z',
          status: 'completed',
          allocations: [
            { id: 'a1', organization_id: 'o1', payment_id: 'pay1', method: 'upi', amount: 2000 },
            { id: 'a2', organization_id: 'o1', payment_id: 'pay1', method: 'cash', amount: 1000 },
          ],
        },
      ],
      refunds: [
        {
          id: 'ref1',
          organization_id: 'o1',
          branch_id: 'b1',
          payment_id: 'pay1',
          member_id: 'm1',
          amount: 500,
          reason: 'Adjustment',
          status: 'approved',
          refunded_at: '2026-12-06T10:00:00Z',
        },
      ],
      expenses: [
        {
          id: 'e1',
          organization_id: 'o1',
          branch_id: 'b1',
          category_name: 'Rent',
          amount: 1000,
          expense_date: '2026-12-02',
          payment_method: 'bank_transfer',
        },
      ],
      attendance: [
        { id: 'att1', branch_id: 'b1', member_id: 'm1', check_in_time: '2026-12-10T07:00:00Z' },
        { id: 'att2', branch_id: 'b1', member_id: 'm1', check_in_time: '2026-12-10T07:05:00Z' }, // duplicate within 15m
        { id: 'att3', branch_id: 'b1', member_id: 'm1', check_in_time: '2026-12-10T18:00:00Z' }, // legitimate evening session
      ],
      staff: [],
      trainers: [],
    }

    expect(deduplicateAttendance(dataset.attendance)).toHaveLength(2)

    const range = getDateRangeForPreset('this_month', 'Asia/Kolkata', undefined, undefined, new Date('2026-12-10T10:00:00Z'))
    const bi = computeBusinessIntelligence(dataset, range, 'Asia/Kolkata')

    // Net revenue = 3000 - 500 refund = 2500 (mixed not double counted)
    expect(bi.kpis.totalRevenue).toBe(2500)
    expect(bi.revenue.methodTotals.upi).toBe(2000)
    expect(bi.revenue.methodTotals.cash).toBe(1000)
    expect(bi.revenue.methodTotals.mixed).toBe(3000)
    // Expenses = 1000, Net Profit = 1500
    expect(bi.kpis.totalExpenses).toBe(1000)
    expect(bi.kpis.netProfit).toBe(1500)
    // Pending payments: ms1 final 4500 - (3000 - 500) = 2000; ms2 fully paid (0) -> excluded
    expect(bi.kpis.pendingPayments).toBe(2000)
    expect(bi.pendingPayments.rows).toHaveLength(1)
    // Active rate: 1 / 2 = 50%
    expect(bi.kpis.activeRate).toBe(50)
    expect(bi.kpis.expiredMemberships).toBe(1)
    // Today's attendance (deduplicated) = 2
    expect(bi.kpis.todaysAttendance).toBe(2)

    // Excel workbook has all 9 required worksheets
    const wb = buildAnalyticsWorkbook({
      organization: demoStore.getOrganization(),
      branchLabel: 'All Branches',
      range,
      dataset,
      bi,
      permissions: { canViewMembers: true, canViewExpenses: true, canViewPayments: true, canViewRevenue: true },
    })
    expect(wb.SheetNames).toEqual([
      'Executive Summary',
      'Members',
      'Memberships',
      'Revenue Transactions',
      'Expenses',
      'Attendance',
      'Pending Payments',
      'Branch Performance',
      'Staff Performance',
    ])

    // CSV export respects permissions
    expect(() =>
      buildCsvContent('expenses', dataset, bi, {
        canViewMembers: true,
        canViewExpenses: false,
        canViewPayments: true,
        canViewRevenue: true,
      })
    ).toThrow(/permission denied/i)
  })

  it('renders ReportsPage with date filter, tabs, and PDF export modal', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {})

    render(
      <MemoryRouter>
        <AuthProvider>
          <ReportsPage />
        </AuthProvider>
      </MemoryRouter>
    )

    expect(await screen.findByText('Reports & Analytics')).toBeInTheDocument()
    const dateSelect = screen.getByLabelText('Global date range filter') as HTMLSelectElement
    fireEvent.change(dateSelect, { target: { value: 'custom' } })
    expect(screen.getByLabelText('Custom start date')).toBeInTheDocument()

    // Open PDF preview and print
    fireEvent.click(screen.getByRole('button', { name: /Export PDF/i }))
    expect(await screen.findByText('Executive Analytics PDF Preview')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Print \/ Save as PDF/i }))
    expect(printSpy).toHaveBeenCalledTimes(1)
  })
})
