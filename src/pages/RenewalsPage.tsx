import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { differenceInDays, parseISO } from 'date-fns'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import { supabase } from '@/lib/supabase'
import type { Membership } from '@/types/database'
import { RefreshCw, RotateCw } from 'lucide-react'

export function RenewalsPage() {
  const { profile, organization, activeBranchFilterIds, hasPermission, isDemoMode } = useAuth()
  const navigate = useNavigate()
  const orgId = organization?.id || profile?.organization_id || (isDemoMode ? 'demo-org-id' : '')
  const canRenew = hasPermission('memberships', 'create')
  const [tab, setTab] = useState<'upcoming' | 'expired'>('upcoming')
  const [memberships, setMemberships] = useState<Membership[]>([])

  useEffect(() => {
    if (isDemoMode) {
      setMemberships(demoStore.getMemberships(orgId, activeBranchFilterIds))
      return demoStore.subscribe(() =>
        setMemberships(demoStore.getMemberships(orgId, activeBranchFilterIds))
      )
    }
    let query = supabase
      .from('gym_memberships')
      .select('*, member:gym_members(member_code, full_name, mobile), plan:gym_packages(name)')
      .eq('organization_id', orgId)
      .order('expiry_date', { ascending: true })
    if (activeBranchFilterIds && activeBranchFilterIds.length > 0) {
      query =
        activeBranchFilterIds.length === 1
          ? query.eq('branch_id', activeBranchFilterIds[0])
          : query.in('branch_id', activeBranchFilterIds)
    }
    query.then(({ data }) => setMemberships((data || []) as Membership[]))
  }, [activeBranchFilterIds, isDemoMode, orgId])

  const filtered = useMemo(() => {
    const now = new Date()
    return memberships
      .map((ms) => {
        let daysLeft = 0
        try {
          daysLeft = differenceInDays(parseISO(ms.expiry_date), now)
        } catch {
          daysLeft = 0
        }
        return { ...ms, daysLeft }
      })
      .filter((ms) => {
        if (tab === 'expired') return ms.status === 'expired' || ms.daysLeft < 0
        return ms.status !== 'expired' && ms.daysLeft >= 0 && ms.daysLeft <= 30
      })
  }, [memberships, tab])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Renewal Management</h1>
        <p className="text-sm text-muted-foreground">
          Track upcoming renewals, expiring memberships, and follow-ups for the selected branch
        </p>
      </div>

      <div className="flex gap-2">
        <button
          onClick={() => setTab('upcoming')}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${
            tab === 'upcoming' ? 'bg-primary text-primary-foreground' : 'border border-border bg-card'
          }`}
        >
          Upcoming Renewals
        </button>
        <button
          onClick={() => setTab('expired')}
          className={`rounded-lg px-4 py-2 text-sm font-medium ${
            tab === 'expired' ? 'bg-primary text-primary-foreground' : 'border border-border bg-card'
          }`}
        >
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
              <th className="px-4 py-3">{tab === 'expired' ? 'Expired Duration' : 'Status'}</th>
              {canRenew && <th className="px-4 py-3 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={canRenew ? 7 : 6} className="px-4 py-8 text-center text-muted-foreground">
                  No {tab} memberships found for this view.
                </td>
              </tr>
            ) : (
              filtered.map((r) => (
                <tr key={r.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-mono">{r.member?.member_code || '—'}</td>
                  <td className="px-4 py-3 font-medium flex items-center gap-2">
                    <RefreshCw className="h-4 w-4 text-primary" />
                    {r.member?.full_name || '—'}
                  </td>
                  <td className="px-4 py-3">{r.member?.mobile || '—'}</td>
                  <td className="px-4 py-3">{r.plan?.name || '—'}</td>
                  <td className="px-4 py-3">{r.expiry_date}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        r.daysLeft >= 0
                          ? 'bg-amber-500/10 text-amber-600'
                          : 'bg-rose-500/10 text-rose-600'
                      }`}
                    >
                      {r.daysLeft >= 0
                        ? `${r.daysLeft} days left`
                        : `Expired ${Math.abs(r.daysLeft)}d ago`}
                    </span>
                  </td>
                  {canRenew && (
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            `/memberships?memberId=${r.member_id}&mode=renew&previousMembershipId=${r.id}`
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        Renew
                      </button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
