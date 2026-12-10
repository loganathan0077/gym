import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import { supabase } from '@/lib/supabase'
import { UserCog, Plus, X } from 'lucide-react'

const staffSchema = z.object({
  staff_code: z.string().min(2),
  full_name: z.string().min(2),
  mobile: z.string().min(10),
  designation: z.string().min(2),
  joining_date: z.string().min(1),
  employment_status: z.enum(['active', 'inactive', 'terminated']).default('active'),
})

type StaffForm = z.infer<typeof staffSchema>

export function StaffPage() {
  const { profile, organization, activeBranchFilterIds, activeBranchForCreate, branches, isDemoMode } = useAuth()
  const orgId = organization?.id || profile?.organization_id || (isDemoMode ? 'demo-org-id' : '')
  const [staff, setStaff] = useState<any[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { register, handleSubmit, reset, formState: { isSubmitting } } = useForm<StaffForm>({
    resolver: zodResolver(staffSchema) as any,
    defaultValues: { joining_date: new Date().toISOString().split('T')[0], employment_status: 'active' },
  })

  useEffect(() => {
    if (isDemoMode) {
      setStaff(demoStore.getStaff(orgId, activeBranchFilterIds))
      return demoStore.subscribe(() => setStaff(demoStore.getStaff(orgId, activeBranchFilterIds)))
    }
    let query = supabase.from('gym_staff').select('*').eq('organization_id', orgId).order('created_at', { ascending: false })
    if (activeBranchFilterIds && activeBranchFilterIds.length > 0) {
      query = activeBranchFilterIds.length === 1 ? query.eq('branch_id', activeBranchFilterIds[0]) : query.in('branch_id', activeBranchFilterIds)
    }
    query.then(({ data, error }) => {
      if (error) setError(error.message)
      else setStaff(data || [])
    })
  }, [activeBranchFilterIds, isDemoMode, orgId])

  const onSubmit = async (values: StaffForm) => {
    setError(null)
    const branchId = activeBranchForCreate || branches[0]?.id || profile?.default_branch_id
    if (!branchId) {
      setError('No active branch available')
      return
    }
    if (isDemoMode) {
      demoStore.addStaff({ organization_id: orgId, branch_id: branchId, ...values })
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
    setStaff((prev) => [data, ...prev])
    setModalOpen(false)
    reset()
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Staff Management</h1>
          <p className="text-sm text-muted-foreground">Manage employee profiles, designations, and employment status</p>
        </div>
        <button onClick={() => setModalOpen(true)} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
          <Plus className="h-4 w-4" /> Add Staff
        </button>
      </div>
      {error && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Staff ID</th>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Designation</th>
              <th className="px-4 py-3">Mobile</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {staff.map((s) => (
              <tr key={s.id} className="hover:bg-muted/30">
                <td className="px-4 py-3 font-mono">{s.staff_code}</td>
                <td className="px-4 py-3 font-medium flex items-center gap-2"><UserCog className="h-4 w-4 text-primary" />{s.full_name}</td>
                <td className="px-4 py-3">{s.designation}</td>
                <td className="px-4 py-3">{s.mobile}</td>
                <td className="px-4 py-3"><span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium capitalize text-emerald-600">{s.employment_status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">Add Staff Member</h2><button onClick={() => setModalOpen(false)}><X className="h-5 w-5" /></button></div>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div><label className="mb-1 block text-xs font-medium">Staff Code *</label><input {...register('staff_code')} placeholder="EMP-02" className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" /></div>
              <div><label className="mb-1 block text-xs font-medium">Full Name *</label><input {...register('full_name')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" /></div>
              <div><label className="mb-1 block text-xs font-medium">Designation *</label><input {...register('designation')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" /></div>
              <div><label className="mb-1 block text-xs font-medium">Mobile *</label><input {...register('mobile')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" /></div>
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
