import { useState } from 'react'
import { RefreshCw } from 'lucide-react'

const DEMO_RENEWALS = [
  { id: 'r1', memberCode: 'GYM-1001', name: 'Aarav Sharma', mobile: '9876543210', plan: '3 Months Pro', expiry: '2026-12-12', daysLeft: 5, category: 'upcoming' },
  { id: 'r2', memberCode: 'GYM-1003', name: 'Rohan Verma', mobile: '9811122233', plan: '1 Month Basic', expiry: '2026-12-01', daysLeft: -6, category: 'expired' },
]

export function RenewalsPage() {
  const [tab, setTab] = useState<'upcoming' | 'expired'>('upcoming')
  const filtered = DEMO_RENEWALS.filter((r) => r.category === tab)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Renewal Management</h1>
        <p className="text-sm text-muted-foreground">Track upcoming renewals, expiring memberships, and follow-ups</p>
      </div>

      <div className="flex gap-2">
        <button onClick={() => setTab('upcoming')} className={`rounded-lg px-4 py-2 text-sm font-medium ${tab === 'upcoming' ? 'bg-primary text-primary-foreground' : 'border border-border bg-card'}`}>
          Upcoming Renewals
        </button>
        <button onClick={() => setTab('expired')} className={`rounded-lg px-4 py-2 text-sm font-medium ${tab === 'expired' ? 'bg-primary text-primary-foreground' : 'border border-border bg-card'}`}>
          Expired Members
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Member ID</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Mobile</th>
              <th className="px-4 py-3">Current Plan</th>
              <th className="px-4 py-3">Expiry Date</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.map((r) => (
              <tr key={r.id} className="hover:bg-muted/30">
                <td className="px-4 py-3 font-mono">{r.memberCode}</td>
                <td className="px-4 py-3 font-medium flex items-center gap-2"><RefreshCw className="h-4 w-4 text-primary" />{r.name}</td>
                <td className="px-4 py-3">{r.mobile}</td>
                <td className="px-4 py-3">{r.plan}</td>
                <td className="px-4 py-3">{r.expiry}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${r.daysLeft >= 0 ? 'bg-amber-500/10 text-amber-600' : 'bg-rose-500/10 text-rose-600'}`}>
                    {r.daysLeft >= 0 ? `${r.daysLeft} days left` : `Expired ${Math.abs(r.daysLeft)}d ago`}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
