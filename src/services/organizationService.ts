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
    const { data, error } = await supabase.rpc('create_organization_with_setup', {
      p_name: params.name,
      p_phone: params.phone || null,
      p_email: params.email || null,
      p_address: params.address || null,
      p_city: params.city || null,
      p_state: params.state || null,
      p_country: params.country || 'India',
      p_pin_code: params.pin_code || null,
      p_website: params.website || null,
      p_gst_number: params.gst_number || null,
      p_logo_url: params.logo_url || null,
      p_initial_branch_name: params.initial_branch_name || 'Main Branch',
    })
    if (error) throw error
    return data as { organization_id: string; branch_id: string; slug: string }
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
