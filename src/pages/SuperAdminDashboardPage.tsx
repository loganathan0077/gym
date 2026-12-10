import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Building2, CheckCircle2, GitBranch, PauseCircle, Shield, Users, UserCheck, Briefcase } from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { demoStore } from '@/lib/demoStore'
import type { Branch, Member, Organization } from '@/types/database'

export function SuperAdminDashboardPage() {
  const { isDemoMode } = useAuth()
  const [orgs, setOrgs] = useState<Organization[]>([])
  const [branches, setBranches] = useState<Branch[]>([])
  const [members, setMembers] = useState<Member[]>([])
  const [staffCount, setStaffCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const loadPlatformStats = async () => {
      setLoading(true)
      setError(null)
      try {
        if (isDemoMode) {
          setOrgs(demoStore.getOrganizations())
          setBranches(demoStore.getBranches())
          setMembers(demoStore.getMembers())
          setStaffCount(demoStore.getStaff().length)
          return
        }
        const [orgRes, brRes, memRes, stfRes] = await Promise.all([
          supabase.from('gym_organizations').select('*'),
          supabase.from('gym_branches').select('*'),
          supabase.from('gym_members').select('id, organization_id, status'),
          supabase.from('gym_staff').select('id', { count: 'exact', head: true }),
        ])
        if (orgRes.error) throw orgRes.error
        setOrgs((orgRes.data || []) as Organization[])
        setBranches((brRes.data || []) as Branch[])
        setMembers((memRes.data || []) as Member[])
        setStaffCount(stfRes.count || 0)
      } catch (err: any) {
        setError(err.message || 'Failed to load platform analytics')
      } finally {
        setLoading(false)
      }
    }
    void loadPlatformStats()
  }, [isDemoMode])

  const metrics = useMemo(() => {
    const activeOrgs = orgs.filter((o) => o.status === 'active').length
    const suspendedOrgs = orgs.filter((o) => o.status !== 'active').length
    const activeMembers = members.filter((m) => m.status === 'active').length
    const thisMonth = new Date().toISOString().slice(0, 7)
    const newOrgsThisMonth = orgs.filter((o) => ((o as any).created_at || '').startsWith(thisMonth)).length

    const orgDistribution = orgs.map((o) => ({
      name: o.name.length > 14 ? `${o.name.slice(0, 14)}…` : o.name,
      members: members.filter((m) => m.organization_id === o.id).length,
      branches: branches.filter((b) => b.organization_id === o.id).length,
    }))

    return {
      totalOrgs: orgs.length,
      activeOrgs,
      suspendedOrgs,
      totalBranches: branches.length,
      totalMembers: members.length,
      activeMembers,
      staffCount,
      newOrgsThisMonth,
      orgDistribution,
    }
  }, [orgs, branches, members, staffCount])

  if (loading) {
    return <div className="p-6 text-sm text-muted-foreground">Loading platform dashboard...</div>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Shield className="h-6 w-6 text-primary" />
            Platform Super Admin Dashboard
          </h1>
          <p className="text-sm text-muted-foreground">
            Consolidated SaaS overview across all gym organizations and branches
          </p>
        </div>
        <Link
          to="/organizations"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          <Building2 className="h-4 w-4" /> Manage Organizations
        </Link>
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Organizations</span>
            <Building2 className="h-4 w-4 text-primary" />
          </div>
          <p className="mt-2 text-2xl font-bold">{metrics.totalOrgs}</p>
          <p className="mt-1 text-xs text-muted-foreground">+{metrics.newOrgsThisMonth} this month</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Active Organizations</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-600">{metrics.activeOrgs}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Suspended Organizations</span>
            <PauseCircle className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-rose-600">{metrics.suspendedOrgs}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Branches</span>
            <GitBranch className="h-4 w-4 text-primary" />
          </div>
          <p className="mt-2 text-2xl font-bold">{metrics.totalBranches}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Members</span>
            <Users className="h-4 w-4 text-primary" />
          </div>
          <p className="mt-2 text-2xl font-bold">{metrics.totalMembers}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Active Members</span>
            <UserCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold">{metrics.activeMembers}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Total Staff</span>
            <Briefcase className="h-4 w-4 text-primary" />
          </div>
          <p className="mt-2 text-2xl font-bold">{metrics.staffCount}</p>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-5 shadow-xs">
        <h2 className="text-sm font-semibold mb-4">Organization-Wise Members & Branches</h2>
        {metrics.orgDistribution.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">No organizations available yet.</p>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.orgDistribution}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="members" name="Members" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="branches" name="Branches" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  )
}
