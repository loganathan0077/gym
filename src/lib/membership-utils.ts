import { addDays, addMonths, addYears, differenceInDays, format, parseISO } from 'date-fns'
import type { MembershipPlan, Offer } from '@/types/database'

/**
 * Calculates membership expiry date and payable amount given a plan, start date, and optional offer.
 * Example: Start Date 2026-12-01 + 3 Months + 15 Bonus Days => 2027-03-16 (or 15-03-2027 inclusive).
 * We define expiry-day inclusivity consistently: expiry_date is the last valid day.
 */
export function getPlanDurationInDays(
  plan: Pick<MembershipPlan, 'duration_value' | 'duration_unit'>
): number {
  if (plan.duration_unit === 'days') return plan.duration_value
  if (plan.duration_unit === 'years') return plan.duration_value * 365
  return plan.duration_value * 30
}

export function isOfferEligibleForPlanAndBranch(
  offer: Offer,
  plan: Pick<MembershipPlan, 'id' | 'duration_value' | 'duration_unit'>,
  branchId: string,
  todayStr: string = format(new Date(), 'yyyy-MM-dd')
): { eligible: boolean; reason?: string } {
  if (offer.status !== 'active' || !offer.is_approved) {
    return { eligible: false, reason: 'Offer is inactive or unapproved' }
  }
  if (todayStr < offer.start_date || todayStr > offer.end_date) {
    return { eligible: false, reason: 'Offer is expired or not yet active' }
  }
  if (
    offer.applicable_plan_ids &&
    offer.applicable_plan_ids.length > 0 &&
    !offer.applicable_plan_ids.includes(plan.id)
  ) {
    return { eligible: false, reason: 'Offer does not apply to this package' }
  }
  if (
    offer.applicable_branch_ids &&
    offer.applicable_branch_ids.length > 0 &&
    !offer.applicable_branch_ids.includes(branchId)
  ) {
    return { eligible: false, reason: 'Offer is not valid for this branch' }
  }
  if (offer.min_duration_days && getPlanDurationInDays(plan) < offer.min_duration_days) {
    return {
      eligible: false,
      reason: `Requires minimum ${offer.min_duration_days} days membership`,
    }
  }
  return { eligible: true }
}

export function calculateMembershipDetails(
  startDateStr: string,
  plan: Pick<MembershipPlan, 'duration_value' | 'duration_unit' | 'selling_price'>,
  offer?: Pick<
    Offer,
    | 'offer_type'
    | 'discount_percentage'
    | 'discount_amount'
    | 'bonus_days'
    | 'bonus_months'
    | 'max_discount_amount'
  > | null
) {
  const startDate = parseISO(startDateStr)
  let expiryDate = startDate

  if (plan.duration_unit === 'days') {
    expiryDate = addDays(expiryDate, plan.duration_value)
  } else if (plan.duration_unit === 'months') {
    expiryDate = addMonths(expiryDate, plan.duration_value)
  } else if (plan.duration_unit === 'years') {
    expiryDate = addYears(expiryDate, plan.duration_value)
  }

  let discountAmount = 0
  let bonusMonths = 0
  let bonusDays = 0

  if (offer) {
    if (offer.offer_type === 'percentage_discount') {
      discountAmount = (plan.selling_price * (offer.discount_percentage || 0)) / 100
    } else if (offer.offer_type === 'fixed_discount') {
      discountAmount = Math.min(plan.selling_price, offer.discount_amount || 0)
    } else if (offer.offer_type === 'buy_one_get_one') {
      // Double the plan duration
      if (plan.duration_unit === 'months') bonusMonths = plan.duration_value
      else if (plan.duration_unit === 'days') bonusDays = plan.duration_value
      else if (plan.duration_unit === 'years') bonusMonths = plan.duration_value * 12
    } else if (offer.offer_type === 'bonus_duration' || offer.offer_type === 'custom') {
      bonusMonths = offer.bonus_months || 0
      bonusDays = offer.bonus_days || 0
      if (offer.discount_percentage) {
        discountAmount += (plan.selling_price * offer.discount_percentage) / 100
      }
      if (offer.discount_amount) {
        discountAmount += offer.discount_amount
      }
    }
  }

  if (offer?.max_discount_amount && offer.max_discount_amount > 0) {
    discountAmount = Math.min(discountAmount, offer.max_discount_amount)
  }
  discountAmount = Math.min(plan.selling_price, discountAmount)

  if (bonusMonths > 0) {
    expiryDate = addMonths(expiryDate, bonusMonths)
  }
  if (bonusDays > 0) {
    expiryDate = addDays(expiryDate, bonusDays)
  }

  const finalPrice = Math.max(0, Number((plan.selling_price - discountAmount).toFixed(2)))

  return {
    startDate: format(startDate, 'yyyy-MM-dd'),
    expiryDate: format(expiryDate, 'yyyy-MM-dd'),
    originalPrice: plan.selling_price,
    discountAmount: Number(discountAmount.toFixed(2)),
    finalPrice,
    bonusDays,
    bonusMonths,
  }
}

export function getMembershipStatus(
  startDateStr: string,
  expiryDateStr: string,
  currentStatus?: string
): 'active' | 'upcoming' | 'expiring_soon' | 'expired' | 'frozen' | 'cancelled' {
  if (currentStatus === 'frozen' || currentStatus === 'cancelled') {
    return currentStatus
  }
  const today = new Date()
  const start = parseISO(startDateStr)
  const expiry = parseISO(expiryDateStr)

  if (differenceInDays(start, today) > 0) return 'upcoming'
  const daysLeft = differenceInDays(expiry, today)
  if (daysLeft < 0) return 'expired'
  if (daysLeft <= 7) return 'expiring_soon'
  return 'active'
}
