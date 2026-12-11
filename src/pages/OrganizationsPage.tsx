import { useEffect, useState } from 'react'
import { Building2, Mail, MapPin, Phone } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { demoStore } from '@/lib/demoStore'
import type { Organization } from '@/types/database'

interface OrgStats {
  branches: number
  members: number
  staff: number
}

export function OrganizationsPage() {
  const { isDemoMode } = useAuth()
  const [orgs, setOrgs] = useState<Organization[]>([])
  const [statsMap, setStatsMap] = useState<Record<string, OrgStats>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const loadData = async () => {
      setLoading(true)
      setError(null)
      try {
        if (isDemoMode) {
          const list = demoStore.getOrganizations()
          setOrgs(list)
          const map: Record<string, OrgStats> = {}
          list.forEach((o) => {
            map[o.id] = {
              branches: demoStore.getBranches(o.id).length,
              members: demoStore.getMembers(o.id, null).length,
              staff: demoStore.getStaff(o.id, null).length,
            }
          })
          setStatsMap(map)
          return
        }

        const [orgRes, brRes, memRes, stfRes] = await Promise.all([
          supabase.from('gym_organizations').select('*').order('created_at', { ascending: true }),
          supabase.from('gym_branches').select('id, organization_id'),
          supabase.from('gym_members').select('id, organization_id'),
          supabase.from('gym_staff').select('id, organization_id'),
        ])
        if (orgRes.error) throw orgRes.error
        const list = (orgRes.data || []) as Organization[]
        setOrgs(list)

        const map: Record<string, OrgStats> = {}
        list.forEach((o) => {
          map[o.id] = { branches: 0, members: 0, staff: 0 }
        })
        ;(brRes.data || []).forEach((b: any) => {
          if (map[b.organization_id]) map[b.organization_id].branches += 1
        })
        ;(memRes.data || []).forEach((m: any) => {
          if (map[m.organization_id]) map[m.organization_id].members += 1
        })
        ;(stfRes.data || []).forEach((s: any) => {
          if (map[s.organization_id]) map[s.organization_id].staff += 1
        })
        setStatsMap(map)
      } catch (err: any) {
        setError(err.message || 'Failed to load organization overview')
      } finally {
        setLoading(false)
      }
    }
    void loadData()
  }, [isDemoMode])

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Organization Overview</h1>
        <p className="text-sm text-muted-foreground">
          Organization profile, branch count, and operational summary
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading organization overview...</p>
      ) : orgs.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No organization record found.
        </div>
      ) : (
        <div className="grid gap-4 max-w-2xl">
          {orgs.map((org) => {
            const st = statsMap[org.id] || { branches: 0, members: 0, staff: 0 }
            const isActive = org.status === 'active'
            return (
              <div key={org.id} className="rounded-xl border border-border bg-card p-6 shadow-xs space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {org.logo_url ? (
                      <img
                        src={org.logo_url}
                        alt={org.name}
                        className="h-12 w-12 rounded-xl border border-border bg-white object-contain p-1"
                      />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
                        <Building2 className="h-6 w-6" />
                      </div>
                    )}
                    <div>
                      <h2 className="text-lg font-bold text-foreground">{org.name}</h2>
                      <p className="text-xs text-muted-foreground">{org.slug}</p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      isActive ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'
                    }`}
                  >
                    {isActive ? 'Active' : 'Suspended'}
                  </span>
                </div>

                <div className="grid gap-2 text-xs text-muted-foreground">
                  {org.email && (
                    <div className="flex items-center gap-2">
                      <Mail className="h-3.5 w-3.5" />
                      <span>{org.email}</span>
                    </div>
                  )}
                  {org.phone && (
                    <div className="flex items-center gap-2">
                      <Phone className="h-3.5 w-3.5" />
                      <span>{org.phone}</span>
                    </div>
                  )}
                  {(org.address || org.city) && (
                    <div className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5" />
                      <span>{[org.address, org.city, org.state, org.pin_code].filter(Boolean).join(', ')}</span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-3 rounded-lg bg-muted/40 p-3 text-center text-xs">
                  <div>
                    <div className="text-base font-bold text-foreground">{st.branches}</div>
                    <div className="text-muted-foreground">Branches</div>
                  </div>
                  <div>
                    <div className="text-base font-bold text-foreground">{st.members}</div>
                    <div className="text-muted-foreground">Members</div>
                  </div>
                  <div>
                    <div className="text-base font-bold text-foreground">{st.staff}</div>
                    <div className="text-muted-foreground">Staff</div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
