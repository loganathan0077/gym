import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useAuth } from '@/contexts/AuthContext'
import { packageService } from '@/services/packageService'
import type { MembershipPlan } from '@/types/database'
import { Package, Plus, Edit2, Trash2, X } from 'lucide-react'

const packageSchema = z.object({
  name: z.string().min(2, 'Package name is required'),
  duration_value: z.coerce.number().min(1, 'Duration must be at least 1'),
  duration_unit: z.enum(['days', 'months', 'years']),
  original_price: z.coerce.number().min(0),
  selling_price: z.coerce.number().min(0),
  description: z.string().optional(),
  status: z.enum(['active', 'inactive']),
})

type PackageFormValues = z.infer<typeof packageSchema>

export function PackagesPage() {
  const { profile, hasPermission, isDemoMode } = useAuth()
  const [plans, setPlans] = useState<MembershipPlan[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<MembershipPlan | null>(null)

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PackageFormValues>({
    resolver: zodResolver(packageSchema) as any,
    defaultValues: { duration_unit: 'months', duration_value: 1, status: 'active' },
  })

  const loadPlans = async () => {
    setLoading(true)
    setError(null)
    try {
      if (isDemoMode) {
        setPlans([
          { id: 'p1', organization_id: 'demo', branch_id: null, name: '1 Month Basic', duration_value: 1, duration_unit: 'months', original_price: 2000, selling_price: 1800, status: 'active' },
          { id: 'p2', organization_id: 'demo', branch_id: null, name: '3 Months Pro', duration_value: 3, duration_unit: 'months', original_price: 5500, selling_price: 4800, status: 'active' },
          { id: 'p3', organization_id: 'demo', branch_id: null, name: '12 Months Annual', duration_value: 12, duration_unit: 'months', original_price: 18000, selling_price: 15000, status: 'active' },
        ])
      } else {
        setPlans(await packageService.list())
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load packages')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadPlans()
  }, [isDemoMode])

  const openCreate = () => {
    setEditing(null)
    reset({ name: '', duration_value: 1, duration_unit: 'months', original_price: 0, selling_price: 0, description: '', status: 'active' })
    setModalOpen(true)
  }

  const openEdit = (plan: MembershipPlan) => {
    setEditing(plan)
    reset({
      name: plan.name,
      duration_value: plan.duration_value,
      duration_unit: plan.duration_unit,
      original_price: plan.original_price,
      selling_price: plan.selling_price,
      description: plan.description || '',
      status: plan.status,
    })
    setModalOpen(true)
  }

  const onSubmit = async (values: PackageFormValues) => {
    setError(null)
    try {
      if (isDemoMode) {
        if (editing) {
          setPlans((prev) => prev.map((p) => (p.id === editing.id ? { ...p, ...values } : p)))
        } else {
          setPlans((prev) => [{ id: crypto.randomUUID(), organization_id: 'demo', branch_id: null, ...values }, ...prev])
        }
        setModalOpen(false)
        return
      }
      if (editing) {
        await packageService.update(editing.id, values)
      } else {
        await packageService.create({ ...values, organization_id: profile?.organization_id })
      }
      setModalOpen(false)
      await loadPlans()
    } catch (err: any) {
      setError(err.message || 'Failed to save package')
    }
  }

  const handleDelete = async (id: string) => {
    try {
      if (isDemoMode) {
        setPlans((prev) => prev.filter((p) => p.id !== id))
        return
      }
      await packageService.remove(id)
      await loadPlans()
    } catch (err: any) {
      setError(err.message || 'Cannot delete package in use')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Membership Packages</h1>
          <p className="text-sm text-muted-foreground">Create dynamic packages with custom durations and pricing</p>
        </div>
        {hasPermission('packages', 'manage') && (
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            Add Package
          </button>
        )}
      </div>

      {error && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading packages...</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {plans.map((plan) => (
            <div key={plan.id} className="rounded-xl border border-border bg-card p-5 shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary">
                    <Package className="h-4 w-4" />
                    {plan.name}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${plan.status === 'active' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'}`}>
                    {plan.status}
                  </span>
                </div>
                <p className="mt-2 text-2xl font-bold">
                  ₹{plan.selling_price}
                  {plan.original_price > plan.selling_price && (
                    <span className="ml-2 text-sm font-normal text-muted-foreground line-through">₹{plan.original_price}</span>
                  )}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Duration: {plan.duration_value} {plan.duration_unit}
                </p>
                {plan.description && <p className="mt-2 text-xs text-muted-foreground">{plan.description}</p>}
              </div>

              {hasPermission('packages', 'manage') && (
                <div className="mt-4 flex gap-2 border-t border-border pt-3">
                  <button onClick={() => openEdit(plan)} className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent">
                    <Edit2 className="h-3.5 w-3.5" /> Edit
                  </button>
                  <button onClick={() => handleDelete(plan.id)} className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs text-destructive hover:bg-destructive/10">
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">{editing ? 'Edit Package' : 'Add Package'}</h2>
              <button onClick={() => setModalOpen(false)} className="rounded p-1 hover:bg-accent">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium">Package Name *</label>
                <input {...register('name')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                {errors.name && <p className="mt-1 text-xs text-destructive">{errors.name.message}</p>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Duration *</label>
                  <input type="number" {...register('duration_value')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Unit *</label>
                  <select {...register('duration_unit')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm">
                    <option value="days">Days</option>
                    <option value="months">Months</option>
                    <option value="years">Years</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Original Price (₹)</label>
                  <input type="number" {...register('original_price')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Selling Price (₹)</label>
                  <input type="number" {...register('selling_price')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Description</label>
                <textarea {...register('description')} rows={2} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-accent">Cancel</button>
                <button type="submit" disabled={isSubmitting} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                  {isSubmitting ? 'Saving...' : 'Save Package'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
