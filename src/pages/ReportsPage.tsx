import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import { paymentService } from '@/services/paymentService'
import { expenseService } from '@/services/expenseService'
import { formatCurrency, roundCurrency } from '@/lib/payment-utils'
import type { Expense, Payment } from '@/types/database'
import { Building2, Download } from 'lucide-react'

export function ReportsPage() {
  const {
    profile,
    organization,
    branches,
    selectedBranchId,
    activeBranchFilterIds,
    hasPermission,
    isDemoMode,
  } = useAuth()
  const orgId = organization?.id || profile?.organization_id || 'demo-org-id'

  const [payments, setPayments] = useState<Payment[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])

  useEffect(() => {
    if (isDemoMode) {
      const loadDemo = () => {
        setPayments(demoStore.getPayments(orgId, activeBranchFilterIds))
        setExpenses(demoStore.getExpenses(orgId, activeBranchFilterIds))
      }
      loadDemo()
      return demoStore.subscribe(loadDemo)
    }
    Promise.all([
      paymentService.list(orgId, activeBranchFilterIds),
      expenseService.list(orgId, activeBranchFilterIds),
    ]).then(([payList, expList]) => {
      setPayments(payList)
      setExpenses(expList)
    })
  }, [activeBranchFilterIds, isDemoMode, orgId])

  const completedPayments = useMemo(
    () => payments.filter((p) => (p.status || 'completed') === 'completed'),
    [payments]
  )

  const totalRevenue = useMemo(
    () => roundCurrency(completedPayments.reduce((acc, p) => acc + Number(p.amount), 0)),
    [completedPayments]
  )
  const totalExpenses = useMemo(
    () => roundCurrency(expenses.reduce((acc, e) => acc + Number(e.amount), 0)),
    [expenses]
  )

  const branchBreakdown = useMemo(() => {
    return branches.map((b) => {
      const rev = roundCurrency(
        completedPayments
          .filter((p) => p.branch_id === b.id)
          .reduce((s, p) => s + Number(p.amount), 0)
      )
      const exp = roundCurrency(
        expenses.filter((e) => e.branch_id === b.id).reduce((s, e) => s + Number(e.amount), 0)
      )
      return {
        branch: b,
        revenue: rev,
        expenses: exp,
        profit: roundCurrency(rev - exp),
      }
    })
  }, [branches, completedPayments, expenses])

  const exportCsv = () => {
    const lines = [
      'Branch,Revenue,Expenses,Net Profit',
      ...branchBreakdown.map(
        (row) => `${row.branch.name},${row.revenue},${row.expenses},${row.profit}`
      ),
      `Total,${totalRevenue},${totalExpenses},${roundCurrency(totalRevenue - totalExpenses)}`,
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${(organization?.name || 'gym').toLowerCase().replace(/\s+/g, '-')}-financial-report.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports & Analytics</h1>
          <p className="text-sm text-muted-foreground">
            Financial summaries for {organization?.name} (
            {selectedBranchId === 'all'
              ? 'All Branches Consolidated'
              : branches.find((b) => b.id === selectedBranchId)?.name || 'Assigned Branch'}
            )
          </p>
        </div>
        {hasPermission('revenue_reports', 'export') && (
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            <Download className="h-4 w-4" /> Export CSV
          </button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-5">
          <p className="text-sm text-muted-foreground">Total Revenue</p>
          <p className="mt-2 text-2xl font-bold text-emerald-600">{formatCurrency(totalRevenue)}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <p className="text-sm text-muted-foreground">Total Expenses</p>
          <p className="mt-2 text-2xl font-bold text-rose-600">{formatCurrency(totalExpenses)}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <p className="text-sm text-muted-foreground">Net Operating Profit</p>
          <p className="mt-2 text-2xl font-bold text-primary">
            {formatCurrency(roundCurrency(totalRevenue - totalExpenses))}
          </p>
        </div>
      </div>

      {selectedBranchId === 'all' && branchBreakdown.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <div className="border-b border-border px-4 py-3 text-sm font-semibold flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" />
            Branch-wise Consolidated Breakdown
          </div>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Branch</th>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3 text-right">Revenue</th>
                <th className="px-4 py-3 text-right">Expenses</th>
                <th className="px-4 py-3 text-right">Net Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {branchBreakdown.map((row) => (
                <tr key={row.branch.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-medium">{row.branch.name}</td>
                  <td className="px-4 py-3 font-mono text-xs">{row.branch.code}</td>
                  <td className="px-4 py-3 text-right text-emerald-600 font-medium">
                    {formatCurrency(row.revenue)}
                  </td>
                  <td className="px-4 py-3 text-right text-rose-600 font-medium">
                    {formatCurrency(row.expenses)}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold">
                    {formatCurrency(row.profit)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
