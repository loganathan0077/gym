import { useEffect, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { paymentService } from '@/services/paymentService'
import type { Payment } from '@/types/database'
import { Receipt, Printer, Search, X } from 'lucide-react'

export function PaymentsPage() {
  const { isDemoMode } = useAuth()
  const [payments, setPayments] = useState<Payment[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [receipt, setReceipt] = useState<Payment | null>(null)

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      try {
        if (isDemoMode) {
          setPayments([
            {
              id: 'pay1',
              organization_id: 'demo',
              branch_id: 'demo-branch-1',
              member_id: '1',
              transaction_code: 'RCP-20261201-A1B2C3',
              amount: 4800,
              payment_method: 'upi',
              payment_type: 'full',
              payment_date: '2026-12-01T10:30:00Z',
              member: { member_code: 'GYM-1001', full_name: 'Aarav Sharma' } as any,
            },
          ])
        } else {
          setPayments(await paymentService.list())
        }
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [isDemoMode])

  const filtered = payments.filter(
    (p) =>
      p.transaction_code.toLowerCase().includes(search.toLowerCase()) ||
      p.member?.full_name?.toLowerCase().includes(search.toLowerCase()) ||
      p.member?.member_code?.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Payments & Receipts</h1>
        <p className="text-sm text-muted-foreground">View permitted payment transactions and generate receipts</p>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <input
          type="text"
          placeholder="Search by receipt ID or member..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary"
        />
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Receipt #</th>
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Method</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3 text-right">Receipt</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">Loading payments...</td></tr>
            ) : filtered.map((p) => (
              <tr key={p.id} className="hover:bg-muted/30">
                <td className="px-4 py-3 font-mono text-xs font-medium">{p.transaction_code}</td>
                <td className="px-4 py-3 font-medium">{p.member?.full_name || '—'} ({p.member?.member_code})</td>
                <td className="px-4 py-3 text-muted-foreground">{new Date(p.payment_date).toLocaleDateString()}</td>
                <td className="px-4 py-3 uppercase text-xs">{p.payment_method}</td>
                <td className="px-4 py-3 capitalize">{p.payment_type}</td>
                <td className="px-4 py-3 font-semibold">₹{p.amount}</td>
                <td className="px-4 py-3 text-right">
                  <button onClick={() => setReceipt(p)} className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent">
                    <Receipt className="h-3.5 w-3.5" /> View
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {receipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-semibold">Payment Receipt</h3>
              <button onClick={() => setReceipt(null)} className="rounded p-1 hover:bg-accent"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-2 border-y border-border py-4 text-sm">
              <div className="flex justify-between"><span className="text-muted-foreground">Receipt #</span><span className="font-mono">{receipt.transaction_code}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Member</span><span>{receipt.member?.full_name}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Method</span><span className="uppercase">{receipt.payment_method}</span></div>
              <div className="flex justify-between font-bold text-base pt-2"><span>Amount Paid</span><span>₹{receipt.amount}</span></div>
            </div>
            <div className="mt-4 flex justify-end">
              <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
                <Printer className="h-4 w-4" /> Print Receipt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
