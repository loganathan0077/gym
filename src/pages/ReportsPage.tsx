import { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { paymentService } from '@/services/paymentService'
import { expenseService } from '@/services/expenseService'
import { Download } from 'lucide-react'

export function ReportsPage() {
  const { hasPermission, isDemoMode } = useAuth()
  const [totalRevenue, setTotalRevenue] = useState(0)
  const [totalExpenses, setTotalExpenses] = useState(0)

  useEffect(() => {
    if (isDemoMode) {
      setTotalRevenue(294000)
      setTotalExpenses(86000)
      return
    }
    Promise.all([paymentService.list(), expenseService.list()]).then(([payments, expenses]) => {
      setTotalRevenue(payments.reduce((acc, p) => acc + Number(p.amount), 0))
      setTotalExpenses(expenses.reduce((acc, e) => acc + Number(e.amount), 0))
    })
  }, [isDemoMode])

  const exportCsv = () => {
    const csv = `Metric,Amount\nTotal Revenue,${totalRevenue}\nTotal Expenses,${totalExpenses}\nNet Profit,${totalRevenue - totalExpenses}\n`
    const blob = new Blob([csv], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'gymflow-financial-report.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reports & Analytics</h1>
          <p className="text-sm text-muted-foreground">Financial summaries calculated from actual payment and expense records</p>
        </div>
        {hasPermission('revenue_reports', 'export') && (
          <button onClick={exportCsv} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
            <Download className="h-4 w-4" /> Export CSV
          </button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-5">
          <p className="text-sm text-muted-foreground">Total Revenue</p>
          <p className="mt-2 text-2xl font-bold text-emerald-600">₹{totalRevenue.toLocaleString()}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <p className="text-sm text-muted-foreground">Total Expenses</p>
          <p className="mt-2 text-2xl font-bold text-rose-600">₹{totalExpenses.toLocaleString()}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <p className="text-sm text-muted-foreground">Net Operating Profit</p>
          <p className="mt-2 text-2xl font-bold text-primary">₹{(totalRevenue - totalExpenses).toLocaleString()}</p>
        </div>
      </div>
    </div>
  )
}
