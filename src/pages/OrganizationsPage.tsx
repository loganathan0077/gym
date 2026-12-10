import React, { useEffect, useMemo, useState } from 'react'
import { Building2, Edit2, Plus, Power, Search, Users, X } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import { demoStore } from '@/lib/demoStore'
import { organizationService } from '@/services/organizationService'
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
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all')

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Organization | null>(null)
  const [saving, setSaving] = useState(false)

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [address, setAddress] = useState('')
  const [city, setCity] = useState('')
  const [stateVal, setStateVal] = useState('')
  const [country, setCountry] = useState('India')
  const [pinCode, setPinCode] = useState('')
  const [website, setWebsite] = useState('')
  const [gstNumber, setGstNumber] = useState('')
  const [firstBranchName, setFirstBranchName] = useState('Main Branch')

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
        supabase.from('gym_organizations').select('*').order('created_at', { ascending: false }),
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
      setError(err.message || 'Failed to load organizations')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [isDemoMode])

  const filteredOrgs = useMemo(() => {
    return orgs.filter((o) => {
      const matchesSearch =
        !search.trim() ||
        o.name.toLowerCase().includes(search.trim().toLowerCase()) ||
        (o.email || '').toLowerCase().includes(search.trim().toLowerCase())
      const matchesStatus = statusFilter === 'all' || o.status === statusFilter
      return matchesSearch && matchesStatus
    })
  }, [orgs, search, statusFilter])

  const openCreate = () => {
    setEditing(null)
    setName('')
    setEmail('')
    setPhone('')
    setAddress('')
    setCity('')
    setStateVal('')
    setCountry('India')
    setPinCode('')
    setWebsite('')
    setGstNumber('')
    setFirstBranchName('Main Branch')
    setModalOpen(true)
  }

  const openEdit = (org: Organization) => {
    setEditing(org)
    setName(org.name)
    setEmail(org.email || '')
    setPhone(org.phone || '')
    setAddress(org.address || '')
    setCity(org.city || '')
    setStateVal(org.state || '')
    setCountry(org.country || 'India')
    setPinCode(org.pin_code || '')
    setWebsite(org.website || '')
    setGstNumber(org.gst_number || '')
    setModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    setError(null)
    try {
      if (editing) {
        await organizationService.updateProfile(editing.id, {
          name: name.trim(),
          email: email.trim() || null,
          phone: phone.trim() || null,
          address: address.trim() || null,
          city: city.trim() || null,
          state: stateVal.trim() || null,
          country: country.trim() || null,
          pin_code: pinCode.trim() || null,
          website: website.trim() || null,
          gst_number: gstNumber.trim() || null,
        })
      } else {
        await organizationService.createOrganization({
          name: name.trim(),
          email: email.trim() || undefined,
          phone: phone.trim() || undefined,
          address: address.trim() || undefined,
          city: city.trim() || undefined,
          state: stateVal.trim() || undefined,
          country: country.trim() || undefined,
          pin_code: pinCode.trim() || undefined,
          website: website.trim() || undefined,
          gst_number: gstNumber.trim() || undefined,
          initial_branch_name: firstBranchName.trim() || 'Main Branch',
        })
      }
      setModalOpen(false)
      await loadData()
    } catch (err: any) {
      setError(err.message || 'Failed to save organization')
    } finally {
      setSaving(false)
    }
  }

  const toggleStatus = async (org: Organization) => {
    const nextStatus = org.status === 'active' ? 'inactive' : 'active'
    try {
      await organizationService.updateProfile(org.id, { status: nextStatus })
      await loadData()
    } catch (err: any) {
      setError(err.message || 'Failed to update organization status')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Organizations</h1>
          <p className="text-sm text-muted-foreground">Manage SaaS gym organizations, branches, and platform status</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          <Plus className="h-4 w-4" /> Create Organization
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by gym name or email..."
            className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
          className="rounded-lg border border-input bg-background px-3 py-2 text-sm"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Suspended</option>
        </select>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading organizations...</p>
      ) : filteredOrgs.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No organizations found.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredOrgs.map((org) => {
            const st = statsMap[org.id] || { branches: 0, members: 0, staff: 0 }
            const isActive = org.status === 'active'
            return (
              <div key={org.id} className="rounded-xl border border-border bg-card p-5 shadow-xs flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        <Building2 className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-foreground">{org.name}</h3>
                        <p className="text-xs text-muted-foreground">{org.city || org.email || org.slug}</p>
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        isActive ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'
                      }`}
                    >
                      {isActive ? 'Active' : 'Suspended'}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-muted/40 p-2.5 text-center text-xs">
                    <div>
                      <div className="font-bold text-foreground">{st.branches}</div>
                      <div className="text-muted-foreground">Branches</div>
                    </div>
                    <div>
                      <div className="font-bold text-foreground">{st.members}</div>
                      <div className="text-muted-foreground">Members</div>
                    </div>
                    <div>
                      <div className="font-bold text-foreground">{st.staff}</div>
                      <div className="text-muted-foreground">Staff</div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                  <button
                    type="button"
                    onClick={() => openEdit(org)}
                    className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium hover:bg-accent"
                  >
                    <Edit2 className="h-3.5 w-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleStatus(org)}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                      isActive
                        ? 'border-rose-200 text-rose-600 hover:bg-rose-50'
                        : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50'
                    }`}
                  >
                    <Power className="h-3.5 w-3.5" /> {isActive ? 'Suspend' : 'Reactivate'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-card p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                {editing ? 'Edit Organization' : 'Create Organization'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded p-1 hover:bg-accent">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Gym / Organization Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              {!editing && (
                <div>
                  <label className="mb-1 block text-xs font-medium">First Branch Name *</label>
                  <input
                    type="text"
                    required
                    value={firstBranchName}
                    onChange={(e) => setFirstBranchName(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Phone</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">City</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">State</label>
                  <input
                    type="text"
                    value={stateVal}
                    onChange={(e) => setStateVal(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">PIN Code</label>
                  <input
                    type="text"
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Website</label>
                  <input
                    type="text"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">GST Number</label>
                  <input
                    type="text"
                    value={gstNumber}
                    onChange={(e) => setGstNumber(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-accent"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Organization'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
