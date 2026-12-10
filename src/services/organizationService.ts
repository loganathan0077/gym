import { supabase } from '@/lib/supabase'
import type { Organization, OrganizationSettings } from '@/types/database'

const BRANDING_CACHE_KEY = 'gym_saas_branding_cache'

export interface CachedBranding {
  name: string
  logo_url?: string | null
}

export function getCachedBranding(): CachedBranding | null {
  try {
    const raw = localStorage.getItem(BRANDING_CACHE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as CachedBranding
  } catch {
    return null
  }
}

export function setCachedBranding(org: Pick<Organization, 'name' | 'logo_url'> | null) {
  try {
    if (!org) {
      localStorage.removeItem(BRANDING_CACHE_KEY)
      return
    }
    localStorage.setItem(
      BRANDING_CACHE_KEY,
      JSON.stringify({ name: org.name, logo_url: org.logo_url || null })
    )
  } catch {
    // Ignore storage quota errors
  }
}

export const organizationService = {
  async listAuthorized(): Promise<Organization[]> {
    const { data, error } = await supabase
      .from('gym_organizations')
      .select('*')
      .order('created_at', { ascending: true })
    if (error) throw error
    return (data || []) as Organization[]
  },

  async getById(id: string): Promise<Organization | null> {
    const { data, error } = await supabase
      .from('gym_organizations')
      .select('*')
      .eq('id', id)
      .maybeSingle()
    if (error) throw error
    return data as Organization | null
  },

  async getSettings(organizationId: string): Promise<OrganizationSettings | null> {
    const { data, error } = await supabase
      .from('gym_organization_settings')
      .select('*')
      .eq('organization_id', organizationId)
      .maybeSingle()
    if (error) return null
    return data as OrganizationSettings | null
  },

  async updateProfile(id: string, payload: Partial<Organization>): Promise<Organization> {
    const { data, error } = await supabase
      .from('gym_organizations')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()
    if (error) throw error
    return data as Organization
  },

  async upsertSettings(
    organizationId: string,
    payload: Partial<OrganizationSettings>
  ): Promise<OrganizationSettings> {
    const { data, error } = await supabase
      .from('gym_organization_settings')
      .upsert(
        {
          organization_id: organizationId,
          ...payload,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'organization_id' }
      )
      .select()
      .single()
    if (error) throw error
    return data as OrganizationSettings
  },

  async createOrganization(params: {
    name: string
    phone?: string
    email?: string
    address?: string
    city?: string
    state?: string
    country?: string
    pin_code?: string
    website?: string
    gst_number?: string
    logo_url?: string | null
    initial_branch_name?: string
  }) {
    const baseSlug = params.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'gym'
    const uniqueSuffix = Math.random().toString(36).slice(2, 6)
    const slug = `${baseSlug}-${uniqueSuffix}`

    const { data: org, error: orgErr } = await supabase
      .from('gym_organizations')
      .insert({
        name: params.name.trim(),
        slug,
        phone: params.phone || null,
        email: params.email || null,
        address: params.address || null,
        city: params.city || null,
        state: params.state || null,
        country: params.country || 'India',
        pin_code: params.pin_code || null,
        website: params.website || null,
        gst_number: params.gst_number || null,
        logo_url: params.logo_url || null,
        status: 'active',
      })
      .select()
      .single()
    if (orgErr) throw orgErr

    await supabase.from('gym_organization_settings').insert({
      organization_id: org.id,
    })

    const branchName = (params.initial_branch_name || 'Main Branch').trim()
    const branchSlug =
      branchName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'main-branch'
    const branchCode = `BR-${uniqueSuffix.toUpperCase()}`

    const { data: branch, error: brErr } = await supabase
      .from('gym_branches')
      .insert({
        organization_id: org.id,
        name: branchName,
        slug: branchSlug,
        code: branchCode,
        address: params.address || null,
        contact_number: params.phone || null,
        public_registration_enabled: true,
        status: 'active',
      })
      .select()
      .single()
    if (brErr) throw brErr

    return { organization_id: org.id as string, branch_id: branch.id as string, slug: org.slug as string }
  },

  async uploadLogo(organizationId: string, file: File): Promise<string> {
    const ext = file.name.split('.').pop() || 'png'
    const filePath = `${organizationId}/logo-${Date.now()}.${ext}`
    const { error: uploadErr } = await supabase.storage
      .from('organization-logos')
      .upload(filePath, file, { upsert: true })

    if (!uploadErr) {
      const { data } = supabase.storage.from('organization-logos').getPublicUrl(filePath)
      if (data?.publicUrl) return data.publicUrl
    }

    // Fallback to Data URL if storage bucket is not provisioned yet
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || ''))
      reader.onerror = () => reject(new Error('Failed to read logo file'))
      reader.readAsDataURL(file)
    })
  },
}
