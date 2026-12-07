import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useAuth } from '@/contexts/AuthContext'
import { branchService } from '@/services/branchService'
import type { Branch } from '@/types/database'
import { Building2, Plus, Search, Edit2, X, Power } from 'lucide-react'

const branchSchema = z.object({
  name: z.string().min(2, 'Branch name is required'),
  code: z.string().min(2, 'Branch code is required').toUpperCase(),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  pin_code: z.string().optional(),
  contact_number: z.string().optional(),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  opening_date: z.string().optional(),
  status: z.enum(['active', 'inactive']),
})

type BranchFormValues = z.infer<typeof branchSchema>

export function BranchesPage() {
  const { profile, hasPermission, isDemoMode } = useAuth()
  const [branches, setBranches] = useState<Branch[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Branch | null>(null)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<BranchFormValues>({
    resolver: zodResolver(branchSchema),
    defaultValues: { status: 'active' },
  })

  const loadBranches = async () => {
    setLoading(true)
    setError(null)
    try {
      if (isDemoMode) {
        setBranches([
          {
            id: 'demo-branch-1',
            organization_id: 'demo-org',
            name: 'Main Downtown Branch',
            code: 'MAIN-01',
            address: '123 MG Road, Bengaluru',
            contact_number: '9876543210',
            email: 'main@gymflow.local',
            status: 'active',
          },
        ])
      } else {
        const data = await branchService.list()
        setBranches(data)
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load branches')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadBranches()
  }, [isDemoMode])

  const openCreate = () => {
    setEditing(null)
    reset({ status: 'active', name: '', code: '', address: '', contact_number: '', email: '' })
    setModalOpen(true)
  }

  const openEdit = (branch: Branch) => {
    setEditing(branch)
    reset({
      name: branch.name,
      code: branch.code,
      address: branch.address || '',
      contact_number: branch.contact_number || '',
      email: branch.email || '',
      opening_date: branch.opening_date || '',
      status: branch.status,
    })
    setModalOpen(true)
  }

  const onSubmit = async (values: BranchFormValues) => {
    setError(null)
    try {
      if (isDemoMode) {
        if (editing) {
          setBranches((prev) => prev.map((b) => (b.id === editing.id ? { ...b, ...values } : b)))
        } else {
          if (branches.some((b) => b.code.toUpperCase() === values.code.toUpperCase())) {
            setError('Branch code already exists in this organization')
            return
          }
          setBranches((prev) => [
            { id: crypto.randomUUID(), organization_id: 'demo-org', ...values },
            ...prev,
          ])
        }
        setModalOpen(false)
        return
      }

      if (editing) {
        await branchService.update(editing.id, values)
      } else {
        await branchService.create({
          ...values,
          organization_id: profile?.organization_id,
        })
      }
      setModalOpen(false)
      await loadBranches()
    } catch (err: any) {
      setError(err.message || 'Failed to save branch')
    }
  }

  const toggleStatus = async (branch: Branch) => {
    const nextStatus = branch.status === 'active' ? 'inactive' : 'active'
    try {
      if (isDemoMode) {
        setBranches((prev) => prev.map((b) => (b.id === branch.id ? { ...b, status: nextStatus } : b)))
        return
      }
      await branchService.update(branch.id, { status: nextStatus })
      await loadBranches()
    } catch (err: any) {
      setError(err.message || 'Failed to update branch status')
    }
  }

  const filtered = branches.filter(
    (b) =>
      b.name.toLowerCase().includes(search.toLowerCase()) ||
      b.code.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Branch Management</h1>
          <p className="text-sm text-muted-foreground">Manage gym branches, codes, and operational status</p>
        </div>
        {hasPermission('branches', 'create') && (
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            Add Branch
          </button>
        )}
      </div>

      {error && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <input
          type="text"
          placeholder="Search branches by name or code..."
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
              <th className="px-4 py-3">Location</th>
              <th className="px-4 py-3">Contact</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  Loading branches...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                  No branches found.
                </td>
              </tr>
            ) : (
              filtered.map((branch) => (
                <tr key={branch.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3 font-mono font-medium">{branch.code}</td>
                  <td className="px-4 py-3 font-medium flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-primary" />
                    {branch.name}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{branch.address || '—'}</td>
                  <td className="px-4 py-3">{branch.contact_number || '—'}</td>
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
                  <td className="px-4 py-3 text-right space-x-2">
                    {hasPermission('branches', 'edit') && (
                      <>
                        <button
                          onClick={() => openEdit(branch)}
                          className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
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
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">{editing ? 'Edit Branch' : 'Add New Branch'}</h2>
              <button onClick={() => setModalOpen(false)} className="rounded p-1 hover:bg-accent">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Branch Name *</label>
                  <input {...register('name')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                  {errors.name && <p className="mt-1 text-xs text-destructive">{errors.name.message}</p>}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Branch Code *</label>
                  <input {...register('code')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm uppercase" />
                  {errors.code && <p className="mt-1 text-xs text-destructive">{errors.code.message}</p>}
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium">Address</label>
                  <input {...register('address')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Contact Number</label>
                  <input {...register('contact_number')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Email</label>
                  <input {...register('email')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Status</label>
                  <select {...register('status')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm">
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-accent">
                  Cancel
                </button>
                <button type="submit" disabled={isSubmitting} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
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
