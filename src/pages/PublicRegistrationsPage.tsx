import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import { publicRegistrationService } from '@/services/publicRegistrationService'
import { formatCurrency, maskAadhaar } from '@/lib/payment-utils'
import { PrintableJoiningForm } from '@/components/PrintableJoiningForm'
import type { PublicRegistration } from '@/types/database'
import {
  Check,
  CreditCard,
  Edit2,
  Eye,
  Printer,
  Search,
  X,
  XCircle,
} from 'lucide-react'

export function PublicRegistrationsPage() {
  const {
    profile,
    organization,
    activeBranchFilterIds,
    hasPermission,
    hasRole,
    isDemoMode,
  } = useAuth()
  const navigate = useNavigate()
  const orgId = organization?.id || profile?.organization_id || (isDemoMode ? 'demo-org-id' : '')
  const canEdit = hasPermission('members', 'edit') || hasPermission('members', 'create')
  const canViewSensitive = hasRole([
    'platform_super_admin',
    'super_admin',
    'organization_owner',
    'organization_admin',
    'admin',
    'trainer',
  ])

  const [items, setItems] = useState<PublicRegistration[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [statusTab, setStatusTab] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending')
  const [search, setSearch] = useState('')

  const [viewing, setViewing] = useState<PublicRegistration | null>(null)
  const [editing, setEditing] = useState<PublicRegistration | null>(null)
  const [editName, setEditName] = useState('')
  const [editMobile, setEditMobile] = useState('')
  const [editDob, setEditDob] = useState('')
  const [editAddress, setEditAddress] = useState('')
  const [printReg, setPrintReg] = useState<PublicRegistration | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      if (isDemoMode) {
        setItems(demoStore.getPublicRegistrations(orgId, activeBranchFilterIds))
      } else {
        setItems(await publicRegistrationService.list(orgId, activeBranchFilterIds))
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load public registrations')
    } finally {
      setLoading(false)
    }
  }, [activeBranchFilterIds, isDemoMode, orgId])

  useEffect(() => {
    loadData()
    if (!isDemoMode) return
    return demoStore.subscribe(() => {
      setItems(demoStore.getPublicRegistrations(orgId, activeBranchFilterIds))
    })
  }, [activeBranchFilterIds, isDemoMode, loadData, orgId])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter((r) => {
      const matchTab = statusTab === 'all' || r.status === statusTab
      const matchSearch =
        !q ||
        r.application_code.toLowerCase().includes(q) ||
        r.full_name.toLowerCase().includes(q) ||
        r.mobile.includes(q)
      return matchTab && matchSearch
    })
  }, [items, search, statusTab])

  const handleApprove = async (reg: PublicRegistration) => {
    setError(null)
    try {
      if (isDemoMode) {
        demoStore.approvePublicRegistration(reg.id, profile?.id)
      } else {
        await publicRegistrationService.approve(reg.id)
      }
      await loadData()
    } catch (err: any) {
      setError(err.message || 'Failed to approve registration')
    }
  }

  const handleReject = async (reg: PublicRegistration) => {
    const reason = window.prompt('Enter rejection reason:', 'Incomplete details')
    if (reason === null) return
    setError(null)
    try {
      if (isDemoMode) {
        demoStore.rejectPublicRegistration(reg.id, reason || 'Rejected by staff', profile?.id)
      } else {
        await publicRegistrationService.reject(reg.id, reason || 'Rejected by staff')
      }
      await loadData()
    } catch (err: any) {
      setError(err.message || 'Failed to reject registration')
    }
  }

  const openEdit = (reg: PublicRegistration) => {
    setEditing(reg)
    setEditName(reg.full_name)
    setEditMobile(reg.mobile)
    setEditDob(reg.dob)
    setEditAddress(reg.address || '')
  }

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editing) return
    try {
      const patch = {
        full_name: editName.trim(),
        mobile: editMobile.trim(),
        dob: editDob,
        address: editAddress.trim() || null,
      }
      if (isDemoMode) {
        demoStore.updatePublicRegistration(editing.id, patch)
      } else {
        await publicRegistrationService.updateDetails(editing.id, patch)
      }
      setEditing(null)
      await loadData()
    } catch (err: any) {
      setError(err.message || 'Failed to update application')
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Public Registrations</h1>
        <p className="text-sm text-muted-foreground">
          Review QR registration applications, approve members, and collect membership payments
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {(['pending', 'approved', 'rejected', 'all'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusTab(tab)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize ${
                statusTab === tab
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border bg-card hover:bg-accent'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative max-w-xs w-full">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search application ID, name, mobile..."
            className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Application ID</th>
              <th className="px-4 py-3">Applicant</th>
              <th className="px-4 py-3">Mobile</th>
              <th className="px-4 py-3">DOB</th>
              <th className="px-4 py-3">Branch</th>
              <th className="px-4 py-3">Selected Package</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">
                  Loading applications...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground">
                  No applications found.
                </td>
              </tr>
            ) : (
              filtered.map((reg) => (
                <tr key={reg.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-mono text-xs font-semibold">
                    {reg.application_code}
                  </td>
                  <td className="px-4 py-3 font-medium">{reg.full_name}</td>
                  <td className="px-4 py-3 text-xs">{reg.mobile}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{reg.dob}</td>
                  <td className="px-4 py-3 text-xs">{reg.branch?.name || '—'}</td>
                  <td className="px-4 py-3 text-xs">
                    {reg.plan_name || reg.plan?.name || '—'} ({formatCurrency(reg.final_price)})
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {reg.created_at.slice(0, 10)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                        reg.status === 'approved'
                          ? 'bg-emerald-500/10 text-emerald-600'
                          : reg.status === 'rejected'
                          ? 'bg-rose-500/10 text-rose-600'
                          : 'bg-amber-500/10 text-amber-600'
                      }`}
                    >
                      {reg.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setViewing(reg)}
                      className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-accent"
                    >
                      <Eye className="h-3.5 w-3.5" /> View
                    </button>
                    {canEdit && reg.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(reg)}
                          className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-accent"
                        >
                          <Edit2 className="h-3.5 w-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApprove(reg)}
                          className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                        >
                          <Check className="h-3.5 w-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReject(reg)}
                          className="inline-flex items-center gap-1 rounded border border-rose-500/30 px-2 py-1 text-xs text-rose-600 hover:bg-rose-500/10"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </button>
                      </>
                    )}
                    {reg.status === 'approved' && reg.member_id && (
                      <button
                        type="button"
                        onClick={() => navigate(`/memberships?memberId=${reg.member_id}`)}
                        className="inline-flex items-center gap-1 rounded bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                      >
                        <CreditCard className="h-3.5 w-3.5" /> Collect & Activate
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPrintReg(reg)}
                      className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-xs hover:bg-accent"
                    >
                      <Printer className="h-3.5 w-3.5" /> Print
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* View Details Modal */}
      {viewing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 sm:p-4">
          <div className="h-full w-full sm:h-auto sm:max-h-[90vh] sm:max-w-lg sm:rounded-xl border border-border bg-card p-5 shadow-xl overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h2 className="text-base font-semibold">{viewing.full_name}</h2>
                <p className="font-mono text-xs text-muted-foreground">{viewing.application_code}</p>
              </div>
              <button onClick={() => setViewing(null)} className="rounded p-1 hover:bg-accent">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <p><strong>Mobile:</strong> {viewing.mobile}</p>
              <p><strong>DOB:</strong> {viewing.dob} • <strong className="capitalize">Gender:</strong> {viewing.gender}</p>
              <p><strong>Address:</strong> {viewing.address || '—'} {viewing.pin_code ? `(${viewing.pin_code})` : ''}</p>
              <p><strong>Package:</strong> {viewing.plan_name} ({formatCurrency(viewing.final_price)})</p>
              <p><strong>Start / Expiry:</strong> {viewing.start_date} to {viewing.expiry_date || '—'}</p>
              <p><strong>Fitness Goals:</strong> {viewing.fitness_goals.join(', ') || '—'}</p>
              {canViewSensitive && (
                <>
                  <p><strong>Aadhaar:</strong> {maskAadhaar(viewing.aadhaar_number)}</p>
                  <p><strong>Medical Conditions:</strong> {viewing.medical_conditions.join(', ') || 'None'}</p>
                  <p><strong>Medical Notes:</strong> {viewing.medical_notes || '—'}</p>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 sm:p-4">
          <div className="h-full w-full sm:h-auto sm:max-w-md sm:rounded-xl border border-border bg-card p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold">Edit Application</h2>
              <button onClick={() => setEditing(null)}><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={saveEdit} className="space-y-3 text-sm">
              <div>
                <label className="mb-1 block text-xs font-medium">Full Name</label>
                <input value={editName} onChange={(e) => setEditName(e.target.value)} required className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Mobile</label>
                <input value={editMobile} onChange={(e) => setEditMobile(e.target.value)} required className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">DOB</label>
                <input type="date" value={editDob} onChange={(e) => setEditDob(e.target.value)} required className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Address</label>
                <input value={editAddress} onChange={(e) => setEditAddress(e.target.value)} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-border px-4 py-2 text-xs">Cancel</button>
                <button type="submit" className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Printable Joining Form */}
      {printReg && (
        <PrintableJoiningForm
          member={{
            ...printReg,
            member_code: printReg.application_code,
            joining_date: printReg.created_at.slice(0, 10),
          }}
          organization={organization}
          branch={printReg.branch}
          membership={{
            plan: { name: printReg.plan_name },
            start_date: printReg.start_date,
            expiry_date: printReg.expiry_date,
            original_price: printReg.original_price,
            discount_amount: printReg.discount_amount,
            paid_amount: 0,
          }}
          canViewSensitive={canViewSensitive}
          canViewPayments={hasPermission('payments', 'view')}
          onClose={() => setPrintReg(null)}
        />
      )}
    </div>
  )
}
