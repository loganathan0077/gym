import React, { useEffect, useState } from 'react'
import { Edit2, Plus, Tag, X } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { offerService } from '@/services/offerService'
import { packageService } from '@/services/packageService'
import { branchService } from '@/services/branchService'
import { demoStore } from '@/lib/demoStore'
const formatCurrency = (val: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(val)
const formatDate = (d: string) => d
import type { Branch, MembershipPlan, Offer, OfferType } from '@/types/database'

interface OffersManagementPanelProps {
  title?: string
  subtitle?: string
  compactHeader?: boolean
}

const OFFER_TYPE_LABELS: Record<OfferType, string> = {
  percentage_discount: 'Percentage Discount',
  fixed_discount: 'Fixed Amount Discount',
  buy_one_get_one: 'Buy One Get One',
  bonus_duration: 'Bonus Membership Days',
  custom: 'Custom Offer',
}

export const OffersManagementPanel: React.FC<OffersManagementPanelProps> = ({
  title = 'Offers & Discounts',
  subtitle = 'Configure promotional discounts, bonus days, and branch/package restrictions',
  compactHeader = false,
}) => {
  const { organization, selectedBranchId, hasPermission, isDemoMode } = useAuth()
  const organizationId = organization?.id
  const canManage = hasPermission('offers', 'manage')

  const [offers, setOffers] = useState<Offer[]>([])
  const [plans, setPlans] = useState<MembershipPlan[]>([])
  const [branches, setBranches] = useState<Branch[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [description, setDescription] = useState('')
  const [offerType, setOfferType] = useState<OfferType>('percentage_discount')
  const [discountValue, setDiscountValue] = useState('10')
  const [maxDiscountAmount, setMaxDiscountAmount] = useState('')
  const [minDurationDays, setMinDurationDays] = useState('')
  const [validFrom, setValidFrom] = useState(new Date().toISOString().split('T')[0])
  const [validTo, setValidTo] = useState(new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0])
  const [status, setStatus] = useState<'active' | 'inactive'>('active')
  const [packageScope, setPackageScope] = useState<'all' | 'selected'>('all')
  const [selectedPlanIds, setSelectedPlanIds] = useState<string[]>([])
  const [branchScope, setBranchScope] = useState<'all' | 'selected'>('all')
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([])

  const loadData = async () => {
    setLoading(true)
    setErrorMsg(null)
    try {
      const [offerList, planList, branchList] = await Promise.all([
        offerService.list(organizationId || undefined),
        packageService.list(organizationId || undefined),
        branchService.list(organizationId || undefined),
      ])
      setOffers(offerList)
      setPlans(planList)
      setBranches(branchList)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load offers')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [organizationId, selectedBranchId])

  useEffect(() => {
    if (!isDemoMode) return
    return demoStore.subscribe(() => {
      void loadData()
    })
  }, [isDemoMode, organizationId, selectedBranchId])

  const resetForm = () => {
    setEditingId(null)
    setName('')
    setCode('')
    setDescription('')
    setOfferType('percentage_discount')
    setDiscountValue('10')
    setMaxDiscountAmount('')
    setMinDurationDays('')
    setValidFrom(new Date().toISOString().split('T')[0])
    setValidTo(new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0])
    setStatus('active')
    setPackageScope('all')
    setSelectedPlanIds([])
    setBranchScope('all')
    setSelectedBranchIds([])
    setErrorMsg(null)
  }

  const openCreateModal = () => {
    resetForm()
    setModalOpen(true)
  }

  const openEditModal = (offer: Offer) => {
    setEditingId(offer.id)
    setName(offer.name)
    setCode(offer.code || '')
    setDescription(offer.description || '')
    setOfferType(offer.offer_type)
    if (offer.offer_type === 'percentage_discount') {
      setDiscountValue(String(offer.discount_percentage ?? 0))
    } else if (offer.offer_type === 'fixed_discount') {
      setDiscountValue(String(offer.discount_amount ?? 0))
    } else if (offer.offer_type === 'bonus_duration') {
      setDiscountValue(String(offer.bonus_days ?? (offer.bonus_months ? offer.bonus_months * 30 : 0)))
    } else {
      setDiscountValue('0')
    }
    setMaxDiscountAmount(offer.max_discount_amount != null ? String(offer.max_discount_amount) : '')
    setMinDurationDays(offer.min_duration_days != null ? String(offer.min_duration_days) : '')
    setValidFrom(offer.start_date)
    setValidTo(offer.end_date)
    setStatus(offer.status === 'active' ? 'active' : 'inactive')

    const pkgIds = offer.applicable_plan_ids || []
    setPackageScope(pkgIds.length > 0 ? 'selected' : 'all')
    setSelectedPlanIds(pkgIds)

    const brIds = offer.applicable_branch_ids || []
    setBranchScope(brIds.length > 0 ? 'selected' : 'all')
    setSelectedBranchIds(brIds)

    setModalOpen(true)
  }

  const toggleId = (list: string[], id: string, setter: (next: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setErrorMsg('Offer name is required')
      return
    }
    if (validTo < validFrom) {
      setErrorMsg('End date must be on or after start date')
      return
    }
    if (packageScope === 'selected' && selectedPlanIds.length === 0) {
      setErrorMsg('Select at least one package or choose All Packages')
      return
    }
    if (branchScope === 'selected' && selectedBranchIds.length === 0) {
      setErrorMsg('Select at least one branch or choose All Branches')
      return
    }

    setSaving(true)
    setErrorMsg(null)
    try {
      const numericVal = Number(discountValue) || 0
      const payload: Omit<Offer, 'id'> = {
        organization_id: organizationId || '',
        branch_id:
          branchScope === 'selected' && selectedBranchIds.length === 1
            ? selectedBranchIds[0]
            : selectedBranchId || null,
        name: name.trim(),
        code: code.trim() ? code.trim().toUpperCase() : null,
        description: description.trim() || null,
        offer_type: offerType,
        discount_percentage: offerType === 'percentage_discount' ? numericVal : 0,
        discount_amount: offerType === 'fixed_discount' ? numericVal : 0,
        bonus_days: offerType === 'bonus_duration' ? numericVal : 0,
        bonus_months: 0,
        max_discount_amount:
          offerType === 'percentage_discount' && maxDiscountAmount.trim()
            ? Number(maxDiscountAmount)
            : null,
        min_duration_days: minDurationDays.trim() ? Number(minDurationDays) : undefined,
        applicable_plan_ids: packageScope === 'selected' ? selectedPlanIds : [],
        applicable_branch_ids: branchScope === 'selected' ? selectedBranchIds : [],
        start_date: validFrom,
        end_date: validTo,
        status,
        is_approved: true,
        usage_count: 0,
      }

      if (editingId) {
        await offerService.update(editingId, payload)
      } else {
        await offerService.create(payload)
      }
      setModalOpen(false)
      resetForm()
      await loadData()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save offer')
    } finally {
      setSaving(false)
    }
  }

  const formatDiscountSummary = (offer: Offer) => {
    if (offer.offer_type === 'percentage_discount') {
      const cap = offer.max_discount_amount ? ` (max ${formatCurrency(offer.max_discount_amount)})` : ''
      return `${offer.discount_percentage ?? 0}% OFF${cap}`
    }
    if (offer.offer_type === 'fixed_discount') {
      return `${formatCurrency(offer.discount_amount ?? 0)} OFF`
    }
    if (offer.offer_type === 'bonus_duration') {
      const days = offer.bonus_days ?? (offer.bonus_months ? offer.bonus_months * 30 : 0)
      return `+${days} Bonus Days`
    }
    return 'Buy One Get One'
  }

  const formatApplicablePackages = (offer: Offer) => {
    if (!offer.applicable_plan_ids || offer.applicable_plan_ids.length === 0) return 'All Packages'
    const names = offer.applicable_plan_ids
      .map((id) => plans.find((p) => p.id === id)?.name)
      .filter(Boolean)
    return names.length > 0 ? names.join(', ') : `${offer.applicable_plan_ids.length} selected`
  }

  const formatApplicableBranches = (offer: Offer) => {
    if (!offer.applicable_branch_ids || offer.applicable_branch_ids.length === 0) return 'All Branches'
    const names = offer.applicable_branch_ids
      .map((id) => branches.find((b) => b.id === id)?.name)
      .filter(Boolean)
    return names.length > 0 ? names.join(', ') : `${offer.applicable_branch_ids.length} selected`
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className={compactHeader ? 'text-lg font-semibold text-foreground' : 'text-2xl font-bold text-foreground'}>
            {title}
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">{subtitle}</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Plus className="w-4 h-4" /> Add Offer
          </button>
        )}
      </div>

      {errorMsg && !modalOpen && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2 text-sm text-destructive">
          {errorMsg}
        </div>
      )}

      <div className="bg-card rounded-xl border border-border overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50 text-xs font-semibold text-muted-foreground uppercase border-b border-border">
              <tr>
                <th className="px-4 py-3">Offer</th>
                <th className="px-4 py-3">Discount</th>
                <th className="px-4 py-3">Applicable Packages</th>
                <th className="px-4 py-3">Applicable Branches</th>
                <th className="px-4 py-3">Validity</th>
                <th className="px-4 py-3">Status</th>
                {canManage && <th className="px-4 py-3 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={canManage ? 7 : 6} className="px-4 py-8 text-center text-muted-foreground">
                    Loading offers...
                  </td>
                </tr>
              ) : offers.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 7 : 6} className="px-4 py-8 text-center text-muted-foreground">
                    No offers configured yet.
                  </td>
                </tr>
              ) : (
                offers.map((offer) => (
                  <tr key={offer.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <div className="flex items-start gap-2">
                        <Tag className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                        <div>
                          <div className="font-medium text-foreground">
                            {offer.name}
                            {offer.code && (
                              <span className="ml-2 text-xs font-mono bg-primary/10 text-primary px-1.5 py-0.5 rounded">
                                {offer.code}
                              </span>
                            )}
                          </div>
                          {offer.description && (
                            <div className="text-xs text-muted-foreground mt-0.5">{offer.description}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium text-emerald-600 whitespace-nowrap">
                      {formatDiscountSummary(offer)}
                      <div className="text-xs font-normal text-muted-foreground">
                        {OFFER_TYPE_LABELS[offer.offer_type]}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground max-w-[200px]">
                      {formatApplicablePackages(offer)}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground max-w-[200px]">
                      {formatApplicableBranches(offer)}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                      {formatDate(offer.start_date)} – {formatDate(offer.end_date)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium capitalize ${
                          offer.status === 'active'
                            ? 'bg-emerald-500/10 text-emerald-600'
                            : 'bg-muted text-muted-foreground'
                        }`}
                      >
                        {offer.status}
                      </span>
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openEditModal(offer)}
                          className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium hover:bg-accent"
                        >
                          <Edit2 className="w-3.5 h-3.5" /> Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-card border border-border p-5 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-lg font-semibold text-foreground">
                {editingId ? 'Edit Offer' : 'Create Promotional Offer'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false)
                  resetForm()
                }}
                className="rounded-lg p-1 text-muted-foreground hover:bg-accent"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 pt-4">
              {errorMsg && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1">Offer Name *</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. New Year 15% Off"
                    required
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1">Offer Code (Optional)</label>
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="e.g. NY2026"
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground mb-1">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Offer details shown to staff and customers"
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1">Discount Type</label>
                  <select
                    value={offerType}
                    onChange={(e) => setOfferType(e.target.value as OfferType)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="percentage_discount">Percentage Discount</option>
                    <option value="fixed_discount">Fixed Amount Discount</option>
                    <option value="buy_one_get_one">Buy One Get One</option>
                    <option value="bonus_duration">Bonus Membership Days</option>
                  </select>
                </div>

                {offerType !== 'buy_one_get_one' && (
                  <div>
                    <label className="block text-xs font-medium text-foreground mb-1">
                      {offerType === 'percentage_discount'
                        ? 'Discount (%) *'
                        : offerType === 'fixed_discount'
                          ? 'Discount Amount (₹) *'
                          : 'Bonus Days *'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                      required
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-foreground mb-1">Offer Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1">
                    Minimum Membership Duration (Days)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={minDurationDays}
                    onChange={(e) => setMinDurationDays(e.target.value)}
                    placeholder="Optional (e.g. 90)"
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                {offerType === 'percentage_discount' && (
                  <div>
                    <label className="block text-xs font-medium text-foreground mb-1">Maximum Discount (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={maxDiscountAmount}
                      onChange={(e) => setMaxDiscountAmount(e.target.value)}
                      placeholder="Optional cap"
                      className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1">Start Date *</label>
                  <input
                    type="date"
                    value={validFrom}
                    onChange={(e) => setValidFrom(e.target.value)}
                    required
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-foreground mb-1">End Date *</label>
                  <input
                    type="date"
                    value={validTo}
                    onChange={(e) => setValidTo(e.target.value)}
                    required
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div className="border border-border rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-foreground">Applicable Packages</span>
                    <select
                      value={packageScope}
                      onChange={(e) => setPackageScope(e.target.value as 'all' | 'selected')}
                      className="rounded border border-input bg-background px-2 py-1 text-xs"
                    >
                      <option value="all">All Packages</option>
                      <option value="selected">Selected Packages</option>
                    </select>
                  </div>
                  {packageScope === 'selected' && (
                    <div className="max-h-32 overflow-y-auto space-y-1.5 pt-1">
                      {plans.map((p) => (
                        <label key={p.id} className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedPlanIds.includes(p.id)}
                            onChange={() => toggleId(selectedPlanIds, p.id, setSelectedPlanIds)}
                            className="rounded border-input text-primary"
                          />
                          <span>{p.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                <div className="border border-border rounded-lg p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-foreground">Applicable Branches</span>
                    <select
                      value={branchScope}
                      onChange={(e) => setBranchScope(e.target.value as 'all' | 'selected')}
                      className="rounded border border-input bg-background px-2 py-1 text-xs"
                    >
                      <option value="all">All Branches</option>
                      <option value="selected">Selected Branches</option>
                    </select>
                  </div>
                  {branchScope === 'selected' && (
                    <div className="max-h-32 overflow-y-auto space-y-1.5 pt-1">
                      {branches.map((b) => (
                        <label key={b.id} className="flex items-center gap-2 text-xs text-foreground cursor-pointer">
                          <input
                            type="checkbox"
                            checked={selectedBranchIds.includes(b.id)}
                            onChange={() => toggleId(selectedBranchIds, b.id, setSelectedBranchIds)}
                            className="rounded border-input text-primary"
                          />
                          <span>{b.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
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
                  disabled={saving}
                  className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Offer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
