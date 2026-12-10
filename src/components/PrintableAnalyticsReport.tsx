import { Dumbbell, Printer, X } from 'lucide-react'
import { formatCurrency } from '@/lib/payment-utils'
import type { computeBusinessIntelligence, DateRangeResult } from '@/lib/analytics-utils'
import type { Organization } from '@/types/database'

interface PrintableAnalyticsReportProps {
  organization: Organization | null
  branchLabel: string
  range: DateRangeResult
  bi: ReturnType<typeof computeBusinessIntelligence>
  onClose: () => void
}

export function PrintableAnalyticsReport({
  organization,
  branchLabel,
  range,
  bi,
  onClose,
}: PrintableAnalyticsReportProps) {
  const gymName = organization?.name || 'Gym Organization'

  const handlePrintPdf = () => {
    const prev = document.title
    document.title = `${gymName}-Analytics-Report-${range.startDate}-to-${range.endDate}`
    window.print()
    setTimeout(() => {
      document.title = prev
    }, 500)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-xl border border-border bg-white text-black shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="no-print sticky top-0 z-10 flex items-center justify-between border-b border-gray-200 bg-gray-50 px-6 py-3">
          <span className="text-sm font-semibold text-gray-800">
            Executive Analytics PDF Preview
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintPdf}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700"
            >
              <Printer className="h-4 w-4" />
              Print / Save as PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close PDF preview"
              className="rounded-lg border border-gray-300 p-2 text-gray-600 hover:bg-gray-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="print-analytics p-8 space-y-6 text-xs leading-relaxed">
          {/* Header */}
          <div className="flex items-start justify-between border-b-2 border-gray-900 pb-4">
            <div className="flex items-center gap-3">
              {organization?.logo_url ? (
                <img
                  src={organization.logo_url}
                  alt={gymName}
                  className="h-12 w-12 rounded-lg border border-gray-300 object-contain p-1"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-lg border-2 border-gray-900 bg-gray-900 text-white">
                  <Dumbbell className="h-6 w-6" />
                </div>
              )}
              <div>
                <h1 className="text-xl font-bold uppercase tracking-wide">{gymName}</h1>
                <p className="text-xs font-semibold text-gray-700">
                  Business Intelligence & Financial Report
                </p>
                <p className="text-[11px] text-gray-600">Branch Scope: {branchLabel}</p>
              </div>
            </div>
            <div className="text-right text-[11px] text-gray-600">
              <p className="font-semibold text-gray-900">
                Period: {range.startDate} to {range.endDate}
              </p>
              <p>Filter: {range.label}</p>
              <p>Generated: {new Date().toLocaleString('en-IN')}</p>
            </div>
          </div>

          {/* KPI Summary */}
          <div>
            <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-gray-700">
              Executive KPI Summary
            </h2>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded border border-gray-200 p-2.5">
                <p className="text-gray-500">Total Members</p>
                <p className="text-base font-bold">{bi.kpis.totalMembers}</p>
              </div>
              <div className="rounded border border-gray-200 p-2.5">
                <p className="text-gray-500">Active Members ({bi.kpis.activeRate}%)</p>
                <p className="text-base font-bold">{bi.kpis.activeMembers}</p>
              </div>
              <div className="rounded border border-gray-200 p-2.5">
                <p className="text-gray-500">Expired Memberships</p>
                <p className="text-base font-bold">{bi.kpis.expiredMemberships}</p>
              </div>
              <div className="rounded border border-gray-200 p-2.5">
                <p className="text-gray-500">Total Revenue (Net)</p>
                <p className="text-base font-bold text-emerald-700">
                  {formatCurrency(bi.kpis.totalRevenue)}
                </p>
              </div>
              <div className="rounded border border-gray-200 p-2.5">
                <p className="text-gray-500">Total Expenses</p>
                <p className="text-base font-bold text-rose-700">
                  {formatCurrency(bi.kpis.totalExpenses)}
                </p>
              </div>
              <div className="rounded border border-gray-200 p-2.5">
                <p className="text-gray-500">Net Operating Profit</p>
                <p className="text-base font-bold">{formatCurrency(bi.kpis.netProfit)}</p>
              </div>
            </div>
          </div>

          {/* Financial Breakdown */}
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded border border-gray-200 p-3 space-y-1">
              <h3 className="font-bold uppercase text-gray-700 mb-1">Revenue by Method</h3>
              <div className="flex justify-between"><span>UPI</span><span>{formatCurrency(bi.revenue.methodTotals.upi)}</span></div>
              <div className="flex justify-between"><span>Cash</span><span>{formatCurrency(bi.revenue.methodTotals.cash)}</span></div>
              <div className="flex justify-between"><span>Card</span><span>{formatCurrency(bi.revenue.methodTotals.card)}</span></div>
              <div className="flex justify-between"><span>Mixed (Gross)</span><span>{formatCurrency(bi.revenue.methodTotals.mixed)}</span></div>
              <div className="flex justify-between border-t border-gray-200 pt-1 font-semibold">
                <span>Pending Receivables</span>
                <span>{formatCurrency(bi.kpis.pendingPayments)}</span>
              </div>
            </div>

            <div className="rounded border border-gray-200 p-3 space-y-1">
              <h3 className="font-bold uppercase text-gray-700 mb-1">Expenses by Category</h3>
              {bi.expenses.byCategory.map((c) => (
                <div key={c.category} className="flex justify-between">
                  <span>{c.category}</span>
                  <span>{formatCurrency(c.amount)}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Branch Comparison */}
          {bi.branchPerformance.length > 0 && (
            <div>
              <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-gray-700">
                Branch Comparison
              </h2>
              <table className="w-full border-collapse border border-gray-200 text-left">
                <thead className="bg-gray-100">
                  <tr>
                    <th className="border border-gray-200 px-2 py-1.5">Branch</th>
                    <th className="border border-gray-200 px-2 py-1.5 text-right">Members</th>
                    <th className="border border-gray-200 px-2 py-1.5 text-right">Revenue</th>
                    <th className="border border-gray-200 px-2 py-1.5 text-right">Expenses</th>
                    <th className="border border-gray-200 px-2 py-1.5 text-right">Net Profit</th>
                    <th className="border border-gray-200 px-2 py-1.5 text-right">Pending</th>
                  </tr>
                </thead>
                <tbody>
                  {bi.branchPerformance.map((b) => (
                    <tr key={b.branchId}>
                      <td className="border border-gray-200 px-2 py-1.5 font-medium">
                        {b.branchName} ({b.branchCode})
                      </td>
                      <td className="border border-gray-200 px-2 py-1.5 text-right">{b.members}</td>
                      <td className="border border-gray-200 px-2 py-1.5 text-right">
                        {formatCurrency(b.revenue)}
                      </td>
                      <td className="border border-gray-200 px-2 py-1.5 text-right">
                        {formatCurrency(b.expenses)}
                      </td>
                      <td className="border border-gray-200 px-2 py-1.5 text-right font-semibold">
                        {formatCurrency(b.netProfit)}
                      </td>
                      <td className="border border-gray-200 px-2 py-1.5 text-right">
                        {formatCurrency(b.pendingPayments)}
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
