import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import { supabase } from '@/lib/supabase'
import { Dumbbell, Plus, Search, X } from 'lucide-react'

const trainerSchema = z.object({
  full_name: z.string().min(2, 'Name is required'),
  mobile: z.string().min(10, 'Valid mobile required'),
  email: z.string().email().optional().or(z.literal('')),
  specialization: z.string().optional(),
  status: z.enum(['active', 'inactive']).default('active'),
})

type TrainerForm = z.infer<typeof trainerSchema>

export function TrainersPage() {
  const { profile, organization, activeBranchFilterIds, activeBranchForCreate, branches, isDemoMode } = useAuth()
  const orgId = organization?.id || profile?.organization_id || (isDemoMode ? 'demo-org-id' : '')
  const [trainers, setTrainers] = useState<any[]>([])
  const [search, setSearch] = useState('')
  const [modalOpen, setModalOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const { register, handleSubmit, reset, formState: { isSubmitting } } = useForm<TrainerForm>({
    resolver: zodResolver(trainerSchema) as any,
    defaultValues: { status: 'active' },
  })

  useEffect(() => {
    if (isDemoMode) {
      setTrainers(demoStore.getTrainers(orgId, activeBranchFilterIds))
      return demoStore.subscribe(() => setTrainers(demoStore.getTrainers(orgId, activeBranchFilterIds)))
    }
    let query = supabase.from('gym_staff').select('*').eq('organization_id', orgId).eq('role', 'trainer').order('created_at', { ascending: false })
    if (activeBranchFilterIds && activeBranchFilterIds.length > 0) {
      query = activeBranchFilterIds.length === 1 ? query.eq('branch_id', activeBranchFilterIds[0]) : query.in('branch_id', activeBranchFilterIds)
    }
    query.then(({ data, error }) => {
      if (error) setError(error.message)
      else setTrainers(data || [])
    })
  }, [activeBranchFilterIds, isDemoMode, orgId])

  const onSubmit = async (values: TrainerForm) => {
    setError(null)
    const branchId = activeBranchForCreate || branches[0]?.id || profile?.default_branch_id
    if (!branchId) {
      setError('No active branch available')
      return
    }
    if (isDemoMode) {
      demoStore.addTrainer({ organization_id: orgId, branch_id: branchId, ...values })
      setModalOpen(false)
      reset()
      return
    }
    const { data, error } = await supabase
      .from('gym_staff')
      .insert({ ...values, organization_id: orgId, branch_id: branchId })
      .select()
      .single()
    if (error) { setError(error.message); return }
    setTrainers((prev) => [data, ...prev])
    setModalOpen(false)
    reset()
  }

  const filtered = trainers.filter((t) => t.full_name.toLowerCase().includes(search.toLowerCase()) || (t.specialization || '').toLowerCase().includes(search.toLowerCase()))

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Trainers</h1>
          <p className="text-sm text-muted-foreground">Manage trainers, specializations, and member assignments</p>
        </div>
        <button onClick={() => setModalOpen(true)} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
          <Plus className="h-4 w-4" /> Add Trainer
        </button>
      </div>
      {error && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search trainers..." className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm" />
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Mobile</th>
              <th className="px-4 py-3">Specialization</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filtered.map((t) => (
              <tr key={t.id} className="hover:bg-muted/30">
                <td className="px-4 py-3 font-medium flex items-center gap-2"><Dumbbell className="h-4 w-4 text-primary" />{t.full_name}</td>
                <td className="px-4 py-3">{t.mobile}</td>
                <td className="px-4 py-3">{t.specialization || '—'}</td>
                <td className="px-4 py-3"><span className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${t.status === 'active' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'}`}>{t.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">Add Trainer</h2><button onClick={() => setModalOpen(false)}><X className="h-5 w-5" /></button></div>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div><label className="mb-1 block text-xs font-medium">Full Name *</label><input {...register('full_name')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" /></div>
              <div><label className="mb-1 block text-xs font-medium">Mobile *</label><input {...register('mobile')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" /></div>
              <div><label className="mb-1 block text-xs font-medium">Specialization</label><input {...register('specialization')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" /></div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-border px-4 py-2 text-sm">Cancel</button>
                <button type="submit" disabled={isSubmitting} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
