import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import { packageService } from '@/services/packageService'
import { offerService } from '@/services/offerService'
import { calculateMembershipDetails } from '@/lib/membership-utils'
import type { MembershipPlan, Offer } from '@/types/database'
import { Package, Plus, Edit2, Trash2, X, Tag } from 'lucide-react'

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
  const { profile, organization, activeBranchFilterIds, hasPermission, isDemoMode } = useAuth()
  const orgId = organization?.id || profile?.organization_id || (isDemoMode ? 'demo-org-id' : '')
  const [plans, setPlans] = useState<MembershipPlan[]>([])
  const [offers, setOffers] = useState<Offer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<MembershipPlan | null>(null)

  // Package-level Offer state
  const [editingOffer, setEditingOffer] = useState<Offer | null>(null)
  const [offerEnabled, setOfferEnabled] = useState(false)
  const [offerType, setOfferType] = useState<'percentage_discount' | 'fixed_discount' | 'bonus_duration'>('percentage_discount')
  const [offerValue, setOfferValue] = useState('10')
  const [bonusMonths, setBonusMonths] = useState('1')
  const [offerDescription, setOfferDescription] = useState('')
  const [offerStartDate, setOfferStartDate] = useState(new Date().toISOString().split('T')[0])
  const [offerEndDate, setOfferEndDate] = useState(new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0])
  const [offerStatus, setOfferStatus] = useState<'active' | 'inactive'>('active')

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
        setPlans(demoStore.getPlans(orgId, activeBranchFilterIds))
        setOffers(demoStore.getOffers(orgId, activeBranchFilterIds))
      } else {
        const [planList, offerList] = await Promise.all([
          packageService.list(orgId),
          offerService.list(orgId),
        ])
        setPlans(planList)
        setOffers(offerList)
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load packages')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadPlans()
    if (!isDemoMode) return
    return demoStore.subscribe(() => {
      setPlans(demoStore.getPlans(orgId, activeBranchFilterIds))
      setOffers(demoStore.getOffers(orgId, activeBranchFilterIds))
    })
  }, [activeBranchFilterIds, isDemoMode, orgId])

  const todayStr = new Date().toISOString().split('T')[0]

  const getPackageOffer = (planId: string): Offer | null =>
    offers.find((o) => Array.isArray(o.applicable_plan_ids) && o.applicable_plan_ids.includes(planId)) || null

  const getActivePackageOffer = (planId: string): Offer | null =>
    offers.find(
      (o) =>
        o.status === 'active' &&
        o.start_date <= todayStr &&
        o.end_date >= todayStr &&
        Array.isArray(o.applicable_plan_ids) &&
        o.applicable_plan_ids.includes(planId)
    ) || null

  const formatPackageOfferLabel = (plan: MembershipPlan, offer: Offer): string => {
    if (offer.offer_type === 'percentage_discount') {
      return `${offer.discount_percentage}% OFF`
    }
    if (offer.offer_type === 'fixed_discount') {
      return `₹${offer.discount_amount} OFF`
    }
    if (offer.offer_type === 'bonus_duration') {
      if (offer.bonus_months > 0) {
        if (plan.duration_unit === 'months' && offer.bonus_months === plan.duration_value) {
          return `${plan.duration_value}+${offer.bonus_months} Month${plan.duration_value > 1 ? 's' : ''} FREE`
        }
        return `${offer.bonus_months} Extra Month${offer.bonus_months > 1 ? 's' : ''} FREE`
      }
      if (offer.bonus_days > 0) {
        return `+${offer.bonus_days} Extra Days FREE`
      }
    }
    return offer.name
  }

  const resetOfferForm = () => {
    setEditingOffer(null)
    setOfferEnabled(false)
    setOfferType('percentage_discount')
    setOfferValue('10')
    setBonusMonths('1')
    setOfferDescription('')
    setOfferStartDate(todayStr)
    setOfferEndDate(new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0])
    setOfferStatus('active')
  }

  const openCreate = () => {
    setEditing(null)
    resetOfferForm()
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
    const existingOffer = getPackageOffer(plan.id)
    if (existingOffer) {
      setEditingOffer(existingOffer)
      setOfferEnabled(existingOffer.status === 'active')
      setOfferType(
        existingOffer.offer_type === 'fixed_discount' || existingOffer.offer_type === 'bonus_duration'
          ? existingOffer.offer_type
          : 'percentage_discount'
      )
      setOfferValue(
        existingOffer.offer_type === 'fixed_discount'
          ? String(existingOffer.discount_amount ?? 0)
          : String(existingOffer.discount_percentage ?? 0)
      )
      setBonusMonths(String(existingOffer.bonus_months || 1))
      setOfferDescription(existingOffer.description || '')
      setOfferStartDate(existingOffer.start_date)
      setOfferEndDate(existingOffer.end_date)
      setOfferStatus(existingOffer.status === 'active' ? 'active' : 'inactive')
    } else {
      resetOfferForm()
    }
    setModalOpen(true)
  }

  const onSubmit = async (values: PackageFormValues) => {
    setError(null)
    if (offerEnabled && offerEndDate < offerStartDate) {
      setError('Offer end date must be on or after start date')
      return
    }
    try {
      let savedPlanId = editing?.id || ''
      if (isDemoMode) {
        if (editing) {
          demoStore.updatePlan(editing.id, values)
        } else {
          const created = demoStore.addPlan({ organization_id: orgId, branch_id: null, ...values })
          savedPlanId = created.id
        }
      } else {
        if (editing) {
          await packageService.update(editing.id, values)
        } else {
          const created = await packageService.create({ ...values, organization_id: orgId })
          savedPlanId = created.id
        }
      }

      if (savedPlanId && (offerEnabled || editingOffer)) {
        const numericVal = Number(offerValue) || 0
        const numericBonusMonths = Number(bonusMonths) || 0
        const offerPayload: Omit<Offer, 'id'> = {
          organization_id: orgId,
          branch_id: null,
          name: `${values.name} Offer`,
          description: offerDescription.trim() || null,
          offer_type: offerType,
          discount_percentage: offerType === 'percentage_discount' ? numericVal : 0,
          discount_amount: offerType === 'fixed_discount' ? numericVal : 0,
          bonus_days: 0,
          bonus_months: offerType === 'bonus_duration' ? numericBonusMonths : 0,
          applicable_plan_ids: [savedPlanId],
          applicable_branch_ids: [],
          start_date: offerStartDate,
          end_date: offerEndDate,
          status: offerEnabled ? offerStatus : 'inactive',
          is_approved: true,
          usage_count: editingOffer?.usage_count ?? 0,
        }

        if (isDemoMode) {
          if (editingOffer) {
            demoStore.updateOffer(editingOffer.id, offerPayload)
          } else if (offerEnabled) {
            demoStore.addOffer(offerPayload)
          }
        } else {
          if (editingOffer) {
            await offerService.update(editingOffer.id, offerPayload)
          } else if (offerEnabled) {
            await offerService.create(offerPayload)
          }
        }
      }

      setModalOpen(false)
      if (!isDemoMode) await loadPlans()
    } catch (err: any) {
      setError(err.message || 'Failed to save package')
    }
  }

  const handleDelete = async (id: string) => {
    try {
      if (isDemoMode) {
        demoStore.deletePlan(id)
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
          {plans.map((plan) => {
            const activeOffer = getActivePackageOffer(plan.id)
            const offerCalc = activeOffer ? calculateMembershipDetails(todayStr, plan, activeOffer) : null
            return (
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

                  {activeOffer && (
                    <div className="mt-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                        <Tag className="h-3.5 w-3.5 shrink-0" />
                        <span>{formatPackageOfferLabel(plan, activeOffer)}</span>
                      </div>
                      {offerCalc && offerCalc.discountAmount > 0 && (
                        <p className="mt-0.5 text-[11px] text-emerald-700/90">
                          Final Payable: ₹{offerCalc.finalPrice} (Save ₹{offerCalc.discountAmount})
                        </p>
                      )}
                      {activeOffer.offer_type === 'bonus_duration' && activeOffer.bonus_months > 0 && plan.duration_unit === 'months' && (
                        <p className="mt-0.5 text-[11px] text-emerald-700/90">
                          Pay ₹{plan.selling_price} • Get {plan.duration_value + activeOffer.bonus_months} months
                        </p>
                      )}
                    </div>
                  )}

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
            )
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-border bg-card p-6 shadow-lg">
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

              <div className="border-t border-border pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-foreground">Package Offer</h3>
                  <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                    <input
                      type="checkbox"
                      checked={offerEnabled}
                      onChange={(e) => setOfferEnabled(e.target.checked)}
                      className="rounded border-input text-primary"
                    />
                    <span>Enable Offer</span>
                  </label>
                </div>

                {offerEnabled && (
                  <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium">Offer Type</label>
                        <select
                          value={offerType}
                          onChange={(e) => setOfferType(e.target.value as any)}
                          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        >
                          <option value="percentage_discount">Percentage Discount</option>
                          <option value="fixed_discount">Fixed Amount Discount</option>
                          <option value="bonus_duration">Bonus Membership Duration</option>
                        </select>
                      </div>

                      {offerType === 'bonus_duration' ? (
                        <div>
                          <label className="mb-1 block text-xs font-medium">Bonus Duration (Months)</label>
                          <input
                            type="number"
                            min="1"
                            value={bonusMonths}
                            onChange={(e) => setBonusMonths(e.target.value)}
                            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                          />
                        </div>
                      ) : (
                        <div>
                          <label className="mb-1 block text-xs font-medium">
                            {offerType === 'percentage_discount' ? 'Offer Value (%)' : 'Offer Value (₹)'}
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={offerValue}
                            onChange={(e) => setOfferValue(e.target.value)}
                            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                          />
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium">Offer Description</label>
                      <input
                        type="text"
                        value={offerDescription}
                        onChange={(e) => setOfferDescription(e.target.value)}
                        placeholder="e.g. 1+1 Month FREE or 20% Festive Discount"
                        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium">Offer Start Date</label>
                        <input
                          type="date"
                          value={offerStartDate}
                          onChange={(e) => setOfferStartDate(e.target.value)}
                          className="w-full rounded-lg border border-input bg-background px-2.5 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">Offer End Date</label>
                        <input
                          type="date"
                          value={offerEndDate}
                          onChange={(e) => setOfferEndDate(e.target.value)}
                          className="w-full rounded-lg border border-input bg-background px-2.5 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium">Offer Status</label>
                        <select
                          value={offerStatus}
                          onChange={(e) => setOfferStatus(e.target.value as 'active' | 'inactive')}
                          className="w-full rounded-lg border border-input bg-background px-2.5 py-2 text-xs"
                        >
                          <option value="active">Active</option>
                          <option value="inactive">Inactive</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}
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
