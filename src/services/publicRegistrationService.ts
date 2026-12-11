import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { demoStore } from '@/lib/demoStore'
import type { MembershipPlan, Offer, PublicRegistration } from '@/types/database'

export const DEFAULT_TERMS_AND_CONDITIONS = `1. The customer confirms that all submitted information is accurate.
2. Membership is governed by the selected package and its validity.
3. Members must follow gym rules and safety instructions.
4. Members should inform gym management about relevant medical conditions and physical limitations.
5. Cancellation, refund and membership transfer are subject to the gym's published policies.
6. Registration and fitness information may be used for membership administration and fitness safety.`

export interface PublicOrgDirectoryItem {
  id: string
  name: string
  slug: string
  logo_url?: string | null
  branches: Array<{
    id: string
    name: string
    slug: string
    code: string
    address?: string | null
    contact_number?: string | null
  }>
}

export interface PublicRegistrationContext {
  organization: {
    id: string
    name: string
    slug: string
    logo_url?: string | null
    phone?: string | null
    email?: string | null
    address?: string | null
    branding_primary_color?: string | null
    terms_and_conditions?: string | null
  }
  branch: {
    id: string
    name: string
    slug: string
    code: string
    address?: string | null
    contact_number?: string | null
    public_registration_enabled: boolean
  }
  plans: MembershipPlan[]
  offers?: Offer[]
}

export interface SubmitPublicRegistrationInput {
  orgSlug: string
  branchSlug: string
  full_name: string
  mobile: string
  dob: string
  gender: 'male' | 'female' | 'other'
  plan_id: string
  offer_id?: string
  start_date: string
  email?: string
  emergency_contact?: string
  address?: string
  pin_code?: string
  aadhaar_number?: string
  blood_group?: string
  current_weight?: number | null
  height?: number | null
  target_weight?: number | null
  fitness_goals: string[]
  medical_conditions: string[]
  medical_notes?: string
  allergies?: string
  notes?: string
  health_consent: boolean
}

export function slugifyBranchName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function getPublicRegistrationUrl(
  orgSlug: string,
  branchSlug: string,
  baseUrl?: string
): string {
  const configuredBase =
    baseUrl ||
    (import.meta.env.VITE_PUBLIC_APP_URL as string | undefined) ||
    (typeof window !== 'undefined' && !window.location.origin.includes('localhost')
      ? window.location.origin
      : 'https://gym-delta-sandy-99.vercel.app')
  const cleanBase = configuredBase.replace(/\/+$/, '')
  return `${cleanBase}/join/${orgSlug}/${branchSlug}`
}

export const publicRegistrationService = {
  async getPublicDirectory(): Promise<PublicOrgDirectoryItem[]> {
    if (!isSupabaseConfigured) {
      return demoStore.getPublicDirectory()
    }
    const { data, error } = await supabase.rpc('get_public_organizations_and_branches')
    if (error) throw error
    return (data || []) as PublicOrgDirectoryItem[]
  },

  async getPublicContext(orgSlug: string, branchSlug: string): Promise<PublicRegistrationContext> {
    if (!isSupabaseConfigured) {
      return demoStore.getPublicRegistrationContext(orgSlug, branchSlug)
    }
    const { data, error } = await supabase.rpc('gym_get_public_registration_context', {
      p_org_slug: orgSlug,
      p_branch_slug: branchSlug,
    })
    if (error) throw error
    return data as PublicRegistrationContext
  },

  async submitPublic(input: SubmitPublicRegistrationInput) {
    if (!isSupabaseConfigured) {
      return demoStore.submitPublicRegistration(input)
    }
    const { data, error } = await supabase.rpc('gym_submit_public_registration', {
      p_org_slug: input.orgSlug,
      p_branch_slug: input.branchSlug,
      p_full_name: input.full_name,
      p_mobile: input.mobile,
      p_dob: input.dob,
      p_gender: input.gender,
      p_plan_id: input.plan_id,
      p_offer_id: input.offer_id || null,
      p_start_date: input.start_date,
      p_email: input.email || null,
      p_emergency_contact: input.emergency_contact || null,
      p_address: input.address || null,
      p_pin_code: input.pin_code || null,
      p_aadhaar_last4: input.aadhaar_number
        ? input.aadhaar_number.replace(/\D/g, '').slice(-4) || null
        : null,
      p_blood_group: input.blood_group || null,
      p_current_weight: input.current_weight ?? null,
      p_height: input.height ?? null,
      p_target_weight: input.target_weight ?? null,
      p_fitness_goals: input.fitness_goals,
      p_medical_conditions: input.medical_conditions,
      p_medical_notes: input.medical_notes || null,
      p_allergies: input.allergies || null,
      p_notes: input.notes || null,
      p_health_consent: input.health_consent,
      p_terms_accepted: true,
    })
    if (error) throw error
    return data as {
      registration_id: string
      application_code: string
      organization_name: string
      branch_name: string
      contact_number?: string
    }
  },

  async list(organizationId: string, branchIds?: string[] | null): Promise<PublicRegistration[]> {
    let query = supabase
      .from('gym_public_registrations')
      .select('*, branch:gym_branches(id, name, code, slug), plan:gym_packages(id, name)')
      .eq('organization_id', organizationId)
      .order('created_at', { ascending: false })
    if (branchIds && branchIds.length > 0) {
      query = branchIds.length === 1 ? query.eq('branch_id', branchIds[0]) : query.in('branch_id', branchIds)
    }
    const { data, error } = await query
    if (error) throw error
    return (data || []) as PublicRegistration[]
  },

  async approve(
    registrationId: string,
    options?: {
      package_id?: string
      payment_method?: 'cash' | 'upi' | 'card' | 'mixed' | 'credit'
      amount_paid?: number
      transaction_ref?: string | null
      notes?: string | null
      allocations?: { method: 'cash' | 'upi' | 'card'; amount: number; reference_id?: string | null }[]
    }
  ) {
    const { data, error } = await supabase.rpc('gym_approve_public_registration', {
      p_registration_id: registrationId,
      p_package_id: options?.package_id || null,
      p_payment_method: options?.payment_method || 'credit',
      p_amount_paid: options?.amount_paid ?? 0,
      p_transaction_ref: options?.transaction_ref || null,
      p_notes: options?.notes || null,
      p_allocations: options?.allocations || [],
    })
    if (error) throw error
    return data as {
      member_id: string
      member_code: string
      membership_id?: string
      receipt_number?: string | null
      payment_status?: string
      outstanding_balance?: number
    }
  },

  async reject(registrationId: string, reason: string) {
    const { error } = await supabase.rpc('gym_reject_public_registration', {
      p_registration_id: registrationId,
      p_reason: reason || null,
    })
    if (error) throw error
  },

  async updateDetails(registrationId: string, patch: Partial<PublicRegistration>) {
    const { data, error } = await supabase
      .from('gym_public_registrations')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', registrationId)
      .select()
      .single()
    if (error) throw error
    return data as PublicRegistration
  },
}
