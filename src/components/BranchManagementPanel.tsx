import { useCallback, useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import { branchService, generateBranchCode } from '@/services/branchService'
import { userService } from '@/services/userService'
import type { Branch, UserProfile } from '@/types/database'
import { Building2, Edit2, Plus, Power, RefreshCw, Search, X } from 'lucide-react'

const branchSchema = z.object({
  name: z.string().min(2, 'Branch name is required'),
  code: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  pin_code: z.string().optional(),
  contact_number: z.string().optional(),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  manager_id: z.string().optional(),
  opening_date: z.string().optional(),
  status: z.enum(['active', 'inactive']),
})

type BranchFormValues = z.infer<typeof branchSchema>

export function BranchManagementPanel() {
  const {
    profile,
    organization,
    branches: contextBranches,
    hasPermission,
    isDemoMode,
    refreshTenantContext,
  } = useAuth()

  const orgId = organization?.id || profile?.organization_id || (isDemoMode ? 'demo-org-id' : '')
  const [branches, setBranches] = useState<Branch[]>([])
  const [managers, setManagers] = useState<UserProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Branch | null>(null)

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<BranchFormValues>({
    resolver: zodResolver(branchSchema),
    defaultValues: { status: 'active' },
  })

  const watchedName = watch('name')

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      if (isDemoMode) {
        setBranches(demoStore.getBranches(orgId))
        setManagers(demoStore.getUsers(orgId))
      } else {
        const [bList, uList] = await Promise.all([
          branchService.list(orgId),
          userService.listUsers(orgId).catch(() => []),
        ])
        setBranches(bList)
        setManagers(uList)
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load branches')
    } finally {
      setLoading(false)
    }
  }, [isDemoMode, orgId])

  useEffect(() => {
    loadData()
  }, [loadData, contextBranches.length])

  const openCreate = () => {
    setEditing(null)
    const today = new Date().toISOString().split('T')[0]
    reset({
      name: '',
      code: '',
      address: '',
      city: '',
      state: '',
      pin_code: '',
      contact_number: '',
      email: '',
      manager_id: '',
      opening_date: today,
      status: 'active',
    })
    setModalOpen(true)
  }

  const openEdit = (branch: Branch) => {
    setEditing(branch)
    reset({
      name: branch.name,
      code: branch.code,
      address: branch.address || '',
      city: branch.city || '',
      state: branch.state || '',
      pin_code: branch.pin_code || '',
      contact_number: branch.contact_number || '',
      email: branch.email || '',
      manager_id: branch.manager_id || '',
      opening_date: branch.opening_date || '',
      status: branch.status,
    })
    setModalOpen(true)
  }

  const regenerateCode = () => {
    const code = generateBranchCode(
      watchedName || 'BRN',
      branches.filter((b) => b.id !== editing?.id).map((b) => b.code)
    )
    setValue('code', code)
  }

  const onSubmit = async (values: BranchFormValues) => {
    setError(null)
    try {
      const autoCode =
        values.code?.trim().toUpperCase() ||
        generateBranchCode(
          values.name,
          branches.filter((b) => b.id !== editing?.id).map((b) => b.code)
        )

      const payload = {
        name: values.name.trim(),
        code: autoCode,
        address: values.address?.trim() || undefined,
        city: values.city?.trim() || undefined,
        state: values.state?.trim() || undefined,
        pin_code: values.pin_code?.trim() || undefined,
        contact_number: values.contact_number?.trim() || undefined,
        email: values.email?.trim() || undefined,
        manager_id: values.manager_id || null,
        opening_date: values.opening_date || undefined,
        status: values.status,
      }

      if (isDemoMode) {
        if (editing) {
          demoStore.updateBranch(editing.id, payload, profile?.id)
        } else {
          demoStore.addBranch(
            {
              ...payload,
              organization_id: orgId,
            },
            profile?.id
          )
        }
        setModalOpen(false)
        await loadData()
        await refreshTenantContext()
        return
      }

      if (editing) {
        await branchService.update(editing.id, payload)
      } else {
        await branchService.create({
          ...payload,
          organization_id: orgId,
        })
      }
      setModalOpen(false)
      await loadData()
      await refreshTenantContext()
    } catch (err: any) {
      setError(err.message || 'Failed to save branch')
    }
  }

  const toggleStatus = async (branch: Branch) => {
    const nextStatus = branch.status === 'active' ? 'inactive' : 'active'
    setError(null)
    try {
      if (isDemoMode) {
        demoStore.updateBranch(branch.id, { status: nextStatus }, profile?.id)
        await loadData()
        await refreshTenantContext()
        return
      }
      await branchService.update(branch.id, { status: nextStatus })
      await loadData()
      await refreshTenantContext()
    } catch (err: any) {
      setError(err.message || 'Failed to update branch status')
    }
  }

  const filtered = branches.filter(
    (b) =>
      b.name.toLowerCase().includes(search.toLowerCase()) ||
      b.code.toLowerCase().includes(search.toLowerCase()) ||
      (b.city || '').toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold">
            Branches — {organization?.name || 'Organization'}
          </h2>
          <p className="text-xs text-muted-foreground">
            Create and manage branches with auto-generated branch codes and assigned managers
          </p>
        </div>
        {hasPermission('branches', 'create') && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            Add Branch
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <input
          type="text"
          placeholder="Search branches by name, code, or city..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary"
        />
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Branch Name</th>
              <th className="px-4 py-3">Address</th>
              <th className="px-4 py-3">Contact</th>
              <th className="px-4 py-3">Manager</th>
              <th className="px-4 py-3">Opening Date</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                  Loading branches...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                  No branches found.
                </td>
              </tr>
            ) : (
              filtered.map((branch) => {
                const managerName =
                  branch.manager?.full_name ||
                  managers.find((m) => m.id === branch.manager_id)?.full_name ||
                  '—'
                return (
                  <tr key={branch.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-mono text-xs font-semibold">{branch.code}</td>
                    <td className="px-4 py-3 font-medium">
                      <div className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-primary shrink-0" />
                        <span>{branch.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {[branch.address, branch.city, branch.state, branch.pin_code]
                        .filter(Boolean)
                        .join(', ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs">{branch.contact_number || '—'}</td>
                    <td className="px-4 py-3 text-xs">{managerName}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {branch.opening_date || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                          branch.status === 'active'
                            ? 'bg-emerald-500/10 text-emerald-600'
                            : 'bg-rose-500/10 text-rose-600'
                        }`}
                      >
                        {branch.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      {hasPermission('branches', 'edit') && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEdit(branch)}
                            className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleStatus(branch)}
                            className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent"
                          >
                            <Power className="h-3.5 w-3.5" />
                            {branch.status === 'active' ? 'Deactivate' : 'Activate'}
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-xl border border-border bg-card p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold">
                {editing ? 'Edit Branch' : 'Add New Branch'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded p-1 hover:bg-accent"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Branch Name *</label>
                  <input
                    {...register('name')}
                    placeholder="e.g., Kinathukadavu"
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                  {errors.name && (
                    <p className="mt-1 text-xs text-destructive">{errors.name.message}</p>
                  )}
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-medium">Branch Code (Auto-generated)</label>
                    <button
                      type="button"
                      onClick={regenerateCode}
                      className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline"
                    >
                      <RefreshCw className="h-3 w-3" /> Generate
                    </button>
                  </div>
                  <input
                    {...register('code')}
                    placeholder="Auto if blank (e.g., KIN-01)"
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm font-mono uppercase"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium">Branch Address</label>
                  <input
                    {...register('address')}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">City</label>
                  <input
                    {...register('city')}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">State / PIN Code</label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      {...register('state')}
                      placeholder="State"
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    />
                    <input
                      {...register('pin_code')}
                      placeholder="PIN"
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Contact Number</label>
                  <input
                    {...register('contact_number')}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Email</label>
                  <input
                    {...register('email')}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Branch Manager</label>
                  <select
                    {...register('manager_id')}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="">Unassigned</option>
                    {managers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.full_name} ({m.role?.name || 'Staff'})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Opening Date</label>
                  <input
                    type="date"
                    {...register('opening_date')}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Status</label>
                  <select
                    {...register('status')}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-accent"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                >
                  {isSubmitting ? 'Saving...' : 'Save Branch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
