import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import { expenseService } from '@/services/expenseService'
import type { Expense } from '@/types/database'
import { Wallet, Plus, X } from 'lucide-react'

const expenseSchema = z.object({
  category_name: z.string().min(1),
  description: z.string().optional(),
  amount: z.coerce.number().positive(),
  expense_date: z.string().min(1),
  payment_method: z.enum(['cash', 'upi', 'bank_transfer', 'card', 'other']),
})

type ExpenseFormValues = z.infer<typeof expenseSchema>

export function ExpensesPage() {
  const { profile, organization, activeBranchFilterIds, activeBranchForCreate, branches, isDemoMode } = useAuth()
  const orgId = organization?.id || profile?.organization_id || (isDemoMode ? 'demo-org-id' : '')
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [modalOpen, setModalOpen] = useState(false)
  const { register, handleSubmit, reset, formState: { isSubmitting } } = useForm<ExpenseFormValues>({
    resolver: zodResolver(expenseSchema) as any,
    defaultValues: { category_name: 'Rent', expense_date: new Date().toISOString().split('T')[0], payment_method: 'bank_transfer' },
  })

  useEffect(() => {
    if (isDemoMode) {
      setExpenses(demoStore.getExpenses(orgId, activeBranchFilterIds))
      return demoStore.subscribe(() => setExpenses(demoStore.getExpenses(orgId, activeBranchFilterIds)))
    }
    expenseService.list(orgId, activeBranchFilterIds).then(setExpenses)
  }, [activeBranchFilterIds, isDemoMode, orgId])

  const onSubmit = async (values: ExpenseFormValues) => {
    const branchId = activeBranchForCreate || branches[0]?.id || profile?.default_branch_id
    if (!branchId) return
    if (isDemoMode) {
      demoStore.addExpense({ organization_id: orgId, branch_id: branchId, ...values })
      setModalOpen(false)
      reset()
      return
    }
    const targetBranchId = activeBranchForCreate || branches[0]?.id
    if (!targetBranchId) return
    const created = await expenseService.create({
      organization_id: orgId,
      branch_id: targetBranchId,
      category: values.category_name,
      amount: values.amount,
      expense_date: values.expense_date,
      description:
        [values.description?.trim(), values.payment_method ? `Method: ${values.payment_method}` : '']
          .filter(Boolean)
          .join(' | ') || undefined,
      recorded_by: profile?.id || undefined,
    } as any)
    setExpenses((prev) => [created, ...prev])
    setModalOpen(false)
    reset()
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Expense Management</h1>
          <p className="text-sm text-muted-foreground">Track operational expenses (Restricted to financial roles)</p>
        </div>
        <button onClick={() => setModalOpen(true)} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
          <Plus className="h-4 w-4" /> Add Expense
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Description</th>
              <th className="px-4 py-3">Method</th>
              <th className="px-4 py-3 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {expenses.map((ex) => (
              <tr key={ex.id} className="hover:bg-muted/30">
                <td className="px-4 py-3">{ex.expense_date}</td>
                <td className="px-4 py-3 font-medium flex items-center gap-2"><Wallet className="h-4 w-4 text-rose-500" />{ex.category_name}</td>
                <td className="px-4 py-3 text-muted-foreground">{ex.description || '—'}</td>
                <td className="px-4 py-3 uppercase text-xs">{ex.payment_method}</td>
                <td className="px-4 py-3 text-right font-semibold">₹{ex.amount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Record Expense</h2>
              <button onClick={() => setModalOpen(false)}><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium">Category</label>
                <select {...register('category_name')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm">
                  <option value="Rent">Rent</option>
                  <option value="Electricity">Electricity</option>
                  <option value="Salary">Salary</option>
                  <option value="Equipment">Equipment</option>
                  <option value="Maintenance">Maintenance</option>
                  <option value="Marketing">Marketing</option>
                  <option value="Cleaning">Cleaning</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div><label className="mb-1 block text-xs font-medium">Amount (₹) *</label><input type="number" {...register('amount')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" /></div>
              <div><label className="mb-1 block text-xs font-medium">Date *</label><input type="date" {...register('expense_date')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" /></div>
              <div><label className="mb-1 block text-xs font-medium">Description</label><input {...register('description')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" /></div>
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
