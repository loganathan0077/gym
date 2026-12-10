import { supabase, isSupabaseConfigured } from '@/lib/supabase'
import { organizationService } from '@/services/organizationService'

export interface GymOnboardingApplication {
  id: string
  gym_name: string
  owner_full_name: string
  owner_email: string
  phone: string
  address?: string | null
  city?: string | null
  state?: string | null
  country?: string | null
  requested_branch_name: string
  status: 'pending' | 'approved' | 'rejected'
  review_note?: string | null
  reviewed_by?: string | null
  reviewed_at?: string | null
  organization_id?: string | null
  created_at: string
}

export const onboardingService = {
  async list(): Promise<GymOnboardingApplication[]> {
    if (!isSupabaseConfigured) return []
    const { data, error } = await supabase
      .from('gym_onboarding_applications')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) throw error
    return (data || []) as GymOnboardingApplication[]
  },

  async submit(input: {
    gym_name: string
    owner_full_name: string
    owner_email: string
    phone: string
    address?: string
    city?: string
    state?: string
    country?: string
    requested_branch_name?: string
  }) {
    if (!isSupabaseConfigured) throw new Error('Supabase is not configured')
    const { data, error } = await supabase
      .from('gym_onboarding_applications')
      .insert({
        ...input,
        requested_branch_name: input.requested_branch_name || 'Main Branch',
        status: 'pending',
      })
      .select()
      .single()
    if (error) throw error
    return data as GymOnboardingApplication
  },

  async approve(app: GymOnboardingApplication, reviewerId: string, reviewNote?: string) {
    if (!isSupabaseConfigured) throw new Error('Supabase is not configured')

    const { organization_id } = await organizationService.createOrganization({
      name: app.gym_name,
      email: app.owner_email,
      phone: app.phone,
      address: app.address || undefined,
      city: app.city || undefined,
      state: app.state || undefined,
      country: app.country || undefined,
      initial_branch_name: app.requested_branch_name || 'Main Branch',
    })

    const { data: inviteRes, error: inviteErr } = await supabase.functions.invoke('gym-admin-create-user', {
      body: {
        email: app.owner_email,
        full_name: app.owner_full_name,
        organization_id,
        branch_id: null,
        role: 'organization_owner',
      },
    })

    if (inviteErr) {
      throw new Error(`Organization created, but owner invitation failed: ${inviteErr.message}`)
    }

    const { error: updateErr } = await supabase
      .from('gym_onboarding_applications')
      .update({
        status: 'approved',
        review_note: reviewNote || null,
        reviewed_by: reviewerId,
        reviewed_at: new Date().toISOString(),
        organization_id,
      })
      .eq('id', app.id)

    if (updateErr) throw updateErr
    return { organization_id, inviteRes }
  },

  async reject(id: string, reviewerId: string, reviewNote?: string) {
    if (!isSupabaseConfigured) throw new Error('Supabase is not configured')
    const { error } = await supabase
      .from('gym_onboarding_applications')
      .update({
        status: 'rejected',
        review_note: reviewNote || null,
        reviewed_by: reviewerId,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', id)
    if (error) throw error
  },
}
