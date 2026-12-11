import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import { expenseService } from '@/services/expenseService'
import type { Expense } from '@/types/database'
import { Wallet, Plus, X, Pencil, Trash2 } from 'lucide-react'

const PAYMENT_METHODS = ['cash', 'upi', 'bank_transfer', 'card', 'other'] as const
type PaymentMethod = (typeof PAYMENT_METHODS)[number]

function parseExpenseMeta(ex: Expense): { category: string; description: string; paymentMethod: PaymentMethod } {
  const category = (ex as any).category || ex.category_name || 'Other'
  const rawDesc = ex.description || ''
  const match = rawDesc.match(/(?:^|\s*\|\s*)Method:\s*(cash|upi|bank_transfer|card|other)\s*$/i)
  const paymentMethod = (match?.[1]?.toLowerCase() as PaymentMethod) || ex.payment_method || 'bank_transfer'
  const description = match ? rawDesc.slice(0, match.index).trim() : rawDesc
  return { category, description, paymentMethod }
}

function buildExpenseDescription(description?: string, paymentMethod?: string) {
  return [description?.trim(), paymentMethod ? `Method: ${paymentMethod}` : ''].filter(Boolean).join(' | ') || undefined
}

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
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null)
  const [deletingExpense, setDeletingExpense] = useState<Expense | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null)
  const { register, handleSubmit, reset, formState: { isSubmitting } } = useForm<ExpenseFormValues>({
    resolver: zodResolver(expenseSchema) as any,
    defaultValues: { category_name: 'Rent', expense_date: new Date().toISOString().split('T')[0], payment_method: 'bank_transfer' },
  })

  const refreshExpenses = async () => {
    if (isDemoMode) {
      setExpenses(demoStore.getExpenses(orgId, activeBranchFilterIds))
      return
    }
    if (!orgId) return
    const rows = await expenseService.list(orgId, activeBranchFilterIds)
    setExpenses(rows)
  }

  useEffect(() => {
    if (isDemoMode) {
      setExpenses(demoStore.getExpenses(orgId, activeBranchFilterIds))
      return demoStore.subscribe(() => setExpenses(demoStore.getExpenses(orgId, activeBranchFilterIds)))
    }
    if (!orgId) return
    expenseService.list(orgId, activeBranchFilterIds).then(setExpenses).catch((err) => {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to load expenses.' })
    })
  }, [activeBranchFilterIds, isDemoMode, orgId])

  const openCreateModal = () => {
    setEditingExpense(null)
    setFeedback(null)
    reset({ category_name: 'Rent', amount: undefined as any, expense_date: new Date().toISOString().split('T')[0], description: '', payment_method: 'bank_transfer' })
    setModalOpen(true)
  }

  const openEditModal = (ex: Expense) => {
    const meta = parseExpenseMeta(ex)
    setEditingExpense(ex)
    setFeedback(null)
    reset({
      category_name: meta.category,
      amount: ex.amount,
      expense_date: ex.expense_date,
      description: meta.description,
      payment_method: meta.paymentMethod,
    })
    setModalOpen(true)
  }

  const onSubmit = async (values: ExpenseFormValues) => {
    setFeedback(null)
    const branchId = activeBranchForCreate || branches[0]?.id || profile?.default_branch_id
    if (!branchId) return
    try {
      if (isDemoMode) {
        if (!editingExpense) {
          demoStore.addExpense({ organization_id: orgId, branch_id: branchId, ...values })
        }
        setModalOpen(false)
        setEditingExpense(null)
        reset()
        return
      }
      if (editingExpense) {
        await expenseService.update(editingExpense.id, orgId, {
          category: values.category_name,
          amount: values.amount,
          expense_date: values.expense_date,
          description: buildExpenseDescription(values.description, values.payment_method),
        } as any)
        await refreshExpenses()
        setFeedback({ type: 'success', message: 'Expense updated successfully.' })
      } else {
        const targetBranchId = activeBranchForCreate || branches[0]?.id
        if (!targetBranchId) return
        await expenseService.create({
          organization_id: orgId,
          branch_id: targetBranchId,
          category: values.category_name,
          amount: values.amount,
          expense_date: values.expense_date,
          description: buildExpenseDescription(values.description, values.payment_method),
          recorded_by: profile?.id || undefined,
        } as any)
        await refreshExpenses()
        setFeedback({ type: 'success', message: 'Expense recorded successfully.' })
      }
      setModalOpen(false)
      setEditingExpense(null)
      reset()
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to save expense.' })
    }
  }

  const handleConfirmDelete = async () => {
    if (!deletingExpense) return
    setIsDeleting(true)
    setFeedback(null)
    try {
      if (!isDemoMode) {
        await expenseService.remove(deletingExpense.id, orgId)
        await refreshExpenses()
      }
      setDeletingExpense(null)
      setFeedback({ type: 'success', message: 'Expense deleted successfully.' })
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Failed to delete expense.' })
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Expense Management</h1>
          <p className="text-sm text-muted-foreground">Track operational expenses (Restricted to financial roles)</p>
        </div>
        <button onClick={openCreateModal} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
          <Plus className="h-4 w-4" /> Add Expense
        </button>
      </div>

      {feedback && (
        <div className={`rounded-lg border px-4 py-3 text-sm ${feedback.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
          {feedback.message}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Description</th>
              <th className="px-4 py-3">Method</th>
              <th className="px-4 py-3 text-right">Amount</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {expenses.map((ex) => {
              const meta = parseExpenseMeta(ex)
              return (
                <tr key={ex.id} className="hover:bg-muted/30">
                  <td className="px-4 py-3">{ex.expense_date}</td>
                  <td className="px-4 py-3 font-medium flex items-center gap-2"><Wallet className="h-4 w-4 text-rose-500" />{meta.category}</td>
                  <td className="px-4 py-3 text-muted-foreground">{meta.description || '—'}</td>
                  <td className="px-4 py-3 uppercase text-xs">{meta.paymentMethod.replace('_', ' ')}</td>
                  <td className="px-4 py-3 text-right font-semibold">₹{ex.amount}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(ex)}
                        className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted"
                      >
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingExpense(ex)}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">{editingExpense ? 'Edit Expense' : 'Record Expense'}</h2>
              <button onClick={() => { setModalOpen(false); setEditingExpense(null) }}><X className="h-5 w-5" /></button>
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
              <div>
                <label className="mb-1 block text-xs font-medium">Payment Method *</label>
                <select {...register('payment_method')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm">
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="card">Card</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => { setModalOpen(false); setEditingExpense(null) }} className="rounded-lg border border-border px-4 py-2 text-sm">Cancel</button>
                <button type="submit" disabled={isSubmitting} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Save</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deletingExpense && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-lg">
            <h2 className="text-lg font-semibold">Delete Expense</h2>
            <p className="mt-2 text-sm text-muted-foreground">Are you sure you want to delete this expense?</p>
            <div className="mt-4 rounded-lg border border-border bg-muted/40 p-3 text-sm space-y-1">
              <div><span className="font-medium">Category:</span> {parseExpenseMeta(deletingExpense).category}</div>
              <div><span className="font-medium">Date:</span> {deletingExpense.expense_date}</div>
              <div><span className="font-medium">Amount:</span> ₹{deletingExpense.amount}</div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingExpense(null)}
                disabled={isDeleting}
                className="rounded-lg border border-border px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {isDeleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
