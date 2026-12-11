import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { demoStore } from '@/lib/demoStore'
import { supabase } from '@/lib/supabase'
import { organizationService } from '@/services/organizationService'
import { BranchManagementPanel } from '@/components/BranchManagementPanel'
import { QrCodeManagementPanel } from '@/components/QrCodeManagementPanel'
import { DEFAULT_TERMS_AND_CONDITIONS } from '@/services/publicRegistrationService'
import type { Organization } from '@/types/database'
import {
  Building2,
  CheckCircle2,
  Dumbbell,
  FileText,
  Globe,
  QrCode,
  Settings,
  Trash2,
  Upload,
} from 'lucide-react'

type SettingsTab = 'organization' | 'branches' | 'qr' | 'audit'

export function SettingsPage() {
  const {
    profile,
    organization,
    organizationSettings,
    isOrgOwnerOrAdmin,
    hasPermission,
    isDemoMode,
    refreshTenantContext,
  } = useAuth()

  const [searchParams, setSearchParams] = useSearchParams()
  const initialTab = (searchParams.get('tab') as SettingsTab) || 'organization'
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab)

  useEffect(() => {
    const paramTab = searchParams.get('tab') as SettingsTab | null
    if (paramTab && ['organization', 'branches', 'qr', 'audit'].includes(paramTab)) {
      setActiveTab(paramTab)
    }
  }, [searchParams])

  const selectTab = (tab: SettingsTab) => {
    setActiveTab(tab)
    setSearchParams(tab === 'organization' ? {} : { tab })
  }

  // Organization Settings form state
  const [name, setName] = useState('')
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [address, setAddress] = useState('')
  const [city, setCity] = useState('')
  const [stateVal, setStateVal] = useState('')
  const [country, setCountry] = useState('India')
  const [pinCode, setPinCode] = useState('')
  const [website, setWebsite] = useState('')
  const [gstNumber, setGstNumber] = useState('')
  const [receiptFooter, setReceiptFooter] = useState('')
  const [termsAndConditions, setTermsAndConditions] = useState(DEFAULT_TERMS_AND_CONDITIONS)
  const [allowCrossBranchCheckin, setAllowCrossBranchCheckin] = useState(false)

  const [savingOrg, setSavingOrg] = useState(false)
  const [orgMessage, setOrgMessage] = useState<string | null>(null)
  const [orgError, setOrgError] = useState<string | null>(null)

  // Audit logs
  const [auditLogs, setAuditLogs] = useState<any[]>([])


  useEffect(() => {
    if (!organization) return
    setName(organization.name || '')
    setLogoUrl(organization.logo_url || null)
    setPhone(organization.phone || '')
    setEmail(organization.email || '')
    setAddress(organization.address || '')
    setCity(organization.city || '')
    setStateVal(organization.state || '')
    setCountry(organization.country || 'India')
    setPinCode(organization.pin_code || '')
    setWebsite(organization.website || '')
    setGstNumber(organization.gst_number || '')
    setReceiptFooter(organizationSettings?.receipt_footer || '')
    setTermsAndConditions(
      organizationSettings?.terms_and_conditions || DEFAULT_TERMS_AND_CONDITIONS
    )
    setAllowCrossBranchCheckin(Boolean(organizationSettings?.allow_cross_branch_checkin))
  }, [organization, organizationSettings])

  useEffect(() => {
    if (isDemoMode) {
      const orgId = organization?.id || profile?.organization_id
      setAuditLogs(demoStore.getAuditLogs(orgId))
      return demoStore.subscribe(() => setAuditLogs(demoStore.getAuditLogs(orgId)))
    }
    if (!organization?.id) return
    supabase
      .from('gym_audit_logs')
      .select('*')
      .eq('organization_id', organization.id)
      .order('created_at', { ascending: false })
      .limit(50)
      .then(({ data }) => {
        setAuditLogs(data || [])
      })
  }, [isDemoMode, organization?.id, profile?.organization_id])

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !organization) return
    setOrgError(null)
    try {
      if (isDemoMode) {
        const reader = new FileReader()
        reader.onload = () => setLogoUrl(String(reader.result || ''))
        reader.readAsDataURL(file)
        return
      }
      const uploadedUrl = await organizationService.uploadLogo(organization.id, file)
      setLogoUrl(uploadedUrl)
    } catch (err: any) {
      setOrgError(err.message || 'Failed to upload logo')
    }
  }

  const handleSaveOrgSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    setOrgError(null)
    setOrgMessage(null)
    if (!organization?.id) {
      setOrgError('No organization selected. Please create or select an organization first.')
      return
    }

    if (!name.trim()) {
      setOrgError('Organization / Gym Name is required.')
      return
    }

    setSavingOrg(true)
    try {
      const orgPayload: Partial<Organization> = {
        name: name.trim(),
        logo_url: logoUrl,
        phone: phone.trim() || null,
        email: email.trim() || null,
        address: address.trim() || null,
        city: city.trim() || null,
        state: stateVal.trim() || null,
        country: country.trim() || 'India',
        pin_code: pinCode.trim() || null,
        website: website.trim() || null,
        gst_number: gstNumber.trim() || null,
      }

      if (isDemoMode) {
        demoStore.updateOrganization(organization.id, orgPayload, profile?.id)
        demoStore.updateOrganizationSettings(organization.id, {
          receipt_footer: receiptFooter.trim() || null,
          terms_and_conditions: termsAndConditions.trim() || DEFAULT_TERMS_AND_CONDITIONS,
          allow_cross_branch_checkin: allowCrossBranchCheckin,
        })
      } else {
        await organizationService.updateProfile(organization.id, orgPayload)
        await organizationService.upsertSettings(organization.id, {
          terms_and_conditions: termsAndConditions.trim() || DEFAULT_TERMS_AND_CONDITIONS,
        })
      }

      await refreshTenantContext()
      setOrgMessage('Organization profile and branding saved successfully.')
    } catch (err: any) {
      setOrgError(err.message || 'Failed to save organization settings')
    } finally {
      setSavingOrg(false)
    }
  }


  const canEditOrg =
    isOrgOwnerOrAdmin || hasPermission('organizations', 'manage') || hasPermission('settings', 'manage')

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Settings & Organization</h1>
          <p className="text-sm text-muted-foreground">
            Manage organization branding, branches, multi-tenant configuration, and audit logs
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => selectTab('organization')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
            activeTab === 'organization'
              ? 'bg-primary text-primary-foreground'
              : 'border border-border bg-card hover:bg-accent'
          }`}
        >
          <Settings className="h-4 w-4" />
          Organization Settings
        </button>

        {hasPermission('branches', 'view') && (
          <>
            <button
              type="button"
              onClick={() => selectTab('branches')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                activeTab === 'branches'
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border bg-card hover:bg-accent'
              }`}
            >
              <Building2 className="h-4 w-4" />
              Branch Management
            </button>
            <button
              type="button"
              onClick={() => selectTab('qr')}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                activeTab === 'qr'
                  ? 'bg-primary text-primary-foreground'
                  : 'border border-border bg-card hover:bg-accent'
              }`}
            >
              <QrCode className="h-4 w-4" />
              QR Code Management
            </button>
          </>
        )}

        

        <button
          type="button"
          onClick={() => selectTab('audit')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
            activeTab === 'audit'
              ? 'bg-primary text-primary-foreground'
              : 'border border-border bg-card hover:bg-accent'
          }`}
        >
          <FileText className="h-4 w-4" />
          Audit Logs
        </button>
      </div>

      {orgError && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {orgError}
        </div>
      )}
      {orgMessage && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-600">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{orgMessage}</span>
        </div>
      )}

      {/* Tab 1: Organization Settings */}
      {activeTab === 'organization' && (
        <form onSubmit={handleSaveOrgSettings} className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-3">
            {/* Logo & Branding Preview */}
            <div className="rounded-xl border border-border bg-card p-6 space-y-4">
              <h2 className="text-base font-semibold">Organization Branding</h2>
              <p className="text-xs text-muted-foreground">
                Appears in sidebar, login screen, receipts, joining forms, and member ID cards.
              </p>

              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/30 p-6 text-center">
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt={name || 'Organization Logo'}
                    className="h-24 w-24 rounded-xl object-contain border border-border bg-white p-1.5"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Dumbbell className="h-10 w-10" />
                  </div>
                )}
                <p className="mt-3 text-sm font-bold">{name || 'Organization Name'}</p>
                {gstNumber && (
                  <p className="text-[11px] font-mono text-muted-foreground">GST: {gstNumber}</p>
                )}

                {canEditOrg && (
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-accent">
                      <Upload className="h-3.5 w-3.5" />
                      Upload Logo
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>
                    {logoUrl && (
                      <button
                        type="button"
                        onClick={() => setLogoUrl(null)}
                        className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Organization Profile Fields */}
            <div className="rounded-xl border border-border bg-card p-6 space-y-4 lg:col-span-2">
              <h2 className="text-base font-semibold">Business & Contact Details</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium">
                    Organization / Gym Name *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!canEditOrg}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Metro Gym"
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Phone Number</label>
                  <input
                    type="text"
                    disabled={!canEditOrg}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Email Address</label>
                  <input
                    type="email"
                    disabled={!canEditOrg}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="contact@metrogym.in"
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-60"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium">Address</label>
                  <input
                    type="text"
                    disabled={!canEditOrg}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">City</label>
                  <input
                    type="text"
                    disabled={!canEditOrg}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">State</label>
                  <input
                    type="text"
                    disabled={!canEditOrg}
                    value={stateVal}
                    onChange={(e) => setStateVal(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Country</label>
                  <input
                    type="text"
                    disabled={!canEditOrg}
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">PIN Code</label>
                  <input
                    type="text"
                    disabled={!canEditOrg}
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Website</label>
                  <div className="relative">
                    <Globe className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <input
                      type="text"
                      disabled={!canEditOrg}
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      placeholder="https://metrogym.in"
                      className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm disabled:opacity-60"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">GST Number</label>
                  <input
                    type="text"
                    disabled={!canEditOrg}
                    value={gstNumber}
                    onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                    placeholder="33AABCM1234F1Z5"
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm font-mono uppercase disabled:opacity-60"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium">Receipt Footer Note</label>
                  <input
                    type="text"
                    disabled={!canEditOrg}
                    value={receiptFooter}
                    onChange={(e) => setReceiptFooter(e.target.value)}
                    placeholder="Thank you for training with us!"
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-60"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium">
                    Public Registration Terms & Conditions
                  </label>
                  <textarea
                    rows={5}
                    disabled={!canEditOrg}
                    value={termsAndConditions}
                    onChange={(e) => setTermsAndConditions(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs leading-relaxed disabled:opacity-60"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="flex items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      disabled={!canEditOrg}
                      checked={allowCrossBranchCheckin}
                      onChange={(e) => setAllowCrossBranchCheckin(e.target.checked)}
                    />
                    Allow cross-branch member check-ins (for organization-wide memberships)
                  </label>
                </div>
              </div>

              {canEditOrg && (
                <div className="flex justify-end border-t border-border pt-4">
                  <button
                    type="submit"
                    disabled={savingOrg}
                    className="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                  >
                    {savingOrg ? 'Saving...' : 'Save Organization Settings'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </form>
      )}

      {/* Tab 2: Branch Management inside Settings */}
      {activeTab === 'branches' && <BranchManagementPanel />}

      {/* Tab 2b: QR Code Management */}
      {activeTab === 'qr' && <QrCodeManagementPanel />}

      {/* Tab 3: Organizations Management (Platform Super Admin / Multi-org) */}
      

      {/* Tab 4: Audit Logs */}
      {activeTab === 'audit' && (
        <div className="rounded-xl border border-border bg-card p-5">
          <div className="mb-4 flex items-center gap-2 font-semibold">
            <FileText className="h-4 w-4 text-primary" />
            Tenant Audit Logs ({organization?.name})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-2">Module</th>
                  <th className="px-4 py-2">Action</th>
                  <th className="px-4 py-2">Details</th>
                  <th className="px-4 py-2">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-muted-foreground">
                      No audit logs recorded yet.
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-2 font-medium capitalize">{log.module}</td>
                      <td className="px-4 py-2 font-mono text-xs">{log.action}</td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">
                        {log.new_values ? JSON.stringify(log.new_values) : '—'}
                      </td>
                      <td className="px-4 py-2 text-xs text-muted-foreground">
                        {new Date(log.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
