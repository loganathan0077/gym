import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import { enquiryService } from '@/services/enquiryService'
import type { Enquiry } from '@/types/database'
import { MessageSquare, Plus, X } from 'lucide-react'

const enquirySchema = z.object({
  full_name: z.string().min(2),
  phone: z.string().min(10),
  email: z.string().email().optional().or(z.literal('')),
  follow_up_date: z.string().optional(),
  notes: z.string().optional(),
  status: z.enum(['new', 'contacted', 'interested', 'follow_up', 'converted', 'not_interested']).default('new'),
})

type EnquiryFormValues = z.infer<typeof enquirySchema>

export function EnquiriesPage() {
  const { profile, organization, activeBranchFilterIds, activeBranchForCreate, branches, isDemoMode } = useAuth()
  const orgId = organization?.id || profile?.organization_id || (isDemoMode ? 'demo-org-id' : '')
  const [enquiries, setEnquiries] = useState<Enquiry[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const { register, handleSubmit, reset, formState: { isSubmitting } } = useForm<EnquiryFormValues>({
    resolver: zodResolver(enquirySchema) as any,
    defaultValues: { status: 'new' },
  })

  useEffect(() => {
    if (isDemoMode) {
      setEnquiries(demoStore.getEnquiries(orgId, activeBranchFilterIds))
      return demoStore.subscribe(() => setEnquiries(demoStore.getEnquiries(orgId, activeBranchFilterIds)))
    }
    enquiryService.list(orgId, activeBranchFilterIds).then(setEnquiries)
  }, [activeBranchFilterIds, isDemoMode, orgId])

  const onSubmit = async (values: EnquiryFormValues) => {
    const branchId = activeBranchForCreate || branches[0]?.id || profile?.default_branch_id
    if (!branchId) return
    if (isDemoMode) {
      demoStore.addEnquiry({
        organization_id: orgId,
        branch_id: branchId,
        enquiry_date: new Date().toISOString().split('T')[0],
        ...values,
      })
      setModalOpen(false)
      reset()
      return
    }
    const created = await enquiryService.create({
      ...values,
      organization_id: orgId,
      branch_id: branchId,
    })
    setEnquiries((prev) => [created, ...prev])
    setModalOpen(false)
    reset()
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Enquiries & Leads</h1>
          <p className="text-sm text-muted-foreground">Track potential members and follow-ups</p>
        </div>
        <button onClick={() => setModalOpen(true)} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
          <Plus className="h-4 w-4" /> Add Enquiry
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Phone</th>
              <th className="px-4 py-3">Enquiry Date</th>
              <th className="px-4 py-3">Follow-up</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {enquiries.map((e) => (
              <tr key={e.id} className="hover:bg-muted/30">
                <td className="px-4 py-3 font-medium flex items-center gap-2"><MessageSquare className="h-4 w-4 text-primary" />{e.full_name}</td>
                <td className="px-4 py-3">{e.phone}</td>
                <td className="px-4 py-3">{e.enquiry_date}</td>
                <td className="px-4 py-3">{e.follow_up_date || '—'}</td>
                <td className="px-4 py-3"><span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium capitalize text-primary">{e.status.replace('_', ' ')}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Add Enquiry</h2>
              <button onClick={() => setModalOpen(false)}><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div><label className="mb-1 block text-xs font-medium">Name *</label><input {...register('full_name')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" /></div>
              <div><label className="mb-1 block text-xs font-medium">Phone *</label><input {...register('phone')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" /></div>
              <div><label className="mb-1 block text-xs font-medium">Follow-up Date</label><input type="date" {...register('follow_up_date')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" /></div>
              <div><label className="mb-1 block text-xs font-medium">Notes</label><textarea {...register('notes')} rows={2} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" /></div>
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
