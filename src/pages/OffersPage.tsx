import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useAuth } from '@/contexts/AuthContext'
import { offerService } from '@/services/offerService'
import type { Offer } from '@/types/database'
import { Tag, Plus, X } from 'lucide-react'

const offerSchema = z.object({
  name: z.string().min(2, 'Offer name is required'),
  offer_type: z.enum(['percentage_discount', 'fixed_discount', 'buy_one_get_one', 'bonus_duration', 'custom']),
  discount_percentage: z.coerce.number().min(0).max(100).default(0),
  discount_amount: z.coerce.number().min(0).default(0),
  bonus_days: z.coerce.number().min(0).default(0),
  bonus_months: z.coerce.number().min(0).default(0),
  start_date: z.string().min(1),
  end_date: z.string().min(1),
  is_approved: z.boolean().default(true),
  status: z.enum(['active', 'inactive', 'expired']).default('active'),
})

type OfferFormValues = z.infer<typeof offerSchema>

export function OffersPage() {
  const { profile, hasPermission, isDemoMode } = useAuth()
  const [offers, setOffers] = useState<Offer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { isSubmitting },
  } = useForm<OfferFormValues>({
    resolver: zodResolver(offerSchema) as any,
    defaultValues: {
      offer_type: 'percentage_discount',
      start_date: new Date().toISOString().split('T')[0],
      end_date: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
      is_approved: true,
      status: 'active',
    },
  })

  const offerType = watch('offer_type')

  const loadOffers = async () => {
    setLoading(true)
    try {
      if (isDemoMode) {
        setOffers([
          { id: 'o1', organization_id: 'demo', branch_id: null, name: 'New Year 20% Off', offer_type: 'percentage_discount', discount_percentage: 20, discount_amount: 0, bonus_days: 0, bonus_months: 0, start_date: '2026-01-01', end_date: '2027-01-31', usage_count: 12, is_approved: true, status: 'active' },
          { id: 'o2', organization_id: 'demo', branch_id: null, name: '+15 Bonus Days', offer_type: 'bonus_duration', discount_percentage: 0, discount_amount: 0, bonus_days: 15, bonus_months: 0, start_date: '2026-01-01', end_date: '2027-01-31', usage_count: 8, is_approved: true, status: 'active' },
        ])
      } else {
        setOffers(await offerService.list())
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load offers')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadOffers()
  }, [isDemoMode])

  const onSubmit = async (values: OfferFormValues) => {
    setError(null)
    try {
      if (isDemoMode) {
        setOffers((prev) => [{ id: crypto.randomUUID(), organization_id: 'demo', branch_id: null, usage_count: 0, ...values }, ...prev])
        setModalOpen(false)
        reset()
        return
      }
      await offerService.create({ ...values, organization_id: profile?.organization_id })
      setModalOpen(false)
      reset()
      await loadOffers()
    } catch (err: any) {
      setError(err.message || 'Failed to create offer')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Offer Management</h1>
          <p className="text-sm text-muted-foreground">Manage discounts, BOGO, and bonus duration offers</p>
        </div>
        {hasPermission('offers', 'manage') && (
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            Add Offer
          </button>
        )}
      </div>

      {error && <div className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Offer Name</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Benefit</th>
              <th className="px-4 py-3">Validity</th>
              <th className="px-4 py-3">Usage</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">Loading offers...</td></tr>
            ) : offers.map((offer) => (
              <tr key={offer.id} className="hover:bg-muted/30">
                <td className="px-4 py-3 font-medium flex items-center gap-2">
                  <Tag className="h-4 w-4 text-primary" />
                  {offer.name}
                </td>
                <td className="px-4 py-3 capitalize">{offer.offer_type.replace(/_/g, ' ')}</td>
                <td className="px-4 py-3">
                  {offer.discount_percentage > 0 && `${offer.discount_percentage}% off `}
                  {offer.discount_amount > 0 && `₹${offer.discount_amount} off `}
                  {offer.bonus_months > 0 && `+${offer.bonus_months}m `}
                  {offer.bonus_days > 0 && `+${offer.bonus_days}d `}
                  {offer.offer_type === 'buy_one_get_one' && '1+1 Free'}
                </td>
                <td className="px-4 py-3 text-xs text-muted-foreground">{offer.start_date} to {offer.end_date}</td>
                <td className="px-4 py-3">{offer.usage_count}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${offer.status === 'active' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'}`}>
                    {offer.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Create Offer</h2>
              <button onClick={() => setModalOpen(false)} className="rounded p-1 hover:bg-accent"><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium">Offer Name *</label>
                <input {...register('name')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Offer Type *</label>
                <select {...register('offer_type')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm">
                  <option value="percentage_discount">Percentage Discount</option>
                  <option value="fixed_discount">Fixed Amount Discount</option>
                  <option value="buy_one_get_one">Buy 1 Get 1</option>
                  <option value="bonus_duration">Bonus Duration</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
              {offerType === 'percentage_discount' && (
                <div>
                  <label className="mb-1 block text-xs font-medium">Discount (%)</label>
                  <input type="number" {...register('discount_percentage')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                </div>
              )}
              {offerType === 'fixed_discount' && (
                <div>
                  <label className="mb-1 block text-xs font-medium">Discount Amount (₹)</label>
                  <input type="number" {...register('discount_amount')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                </div>
              )}
              {(offerType === 'bonus_duration' || offerType === 'custom') && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium">Bonus Months</label>
                    <input type="number" {...register('bonus_months')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Bonus Days</label>
                    <input type="number" {...register('bonus_days')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                  </div>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Start Date</label>
                  <input type="date" {...register('start_date')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">End Date</label>
                  <input type="date" {...register('end_date')} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-accent">Cancel</button>
                <button type="submit" disabled={isSubmitting} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                  {isSubmitting ? 'Saving...' : 'Save Offer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
