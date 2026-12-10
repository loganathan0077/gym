import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { calculateMembershipDetails, isOfferEligibleForPlanAndBranch } from '@/lib/membership-utils'
import { formatCurrency, getTodayLocalDate } from '@/lib/payment-utils'
import {
  DEFAULT_TERMS_AND_CONDITIONS,
  publicRegistrationService,
  type PublicOrgDirectoryItem,
  type PublicRegistrationContext,
} from '@/services/publicRegistrationService'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Dumbbell,
  FileText,
  MapPin,
  Phone,
  ShieldCheck,
  X,
} from 'lucide-react'

const FITNESS_GOALS = [
  'Weight Gain',
  'Weight Loss',
  'General Fitness',
  'Muscle Building',
  'Strength Training',
  'Flexibility',
  'Other',
]

const MEDICAL_CONDITIONS = [
  'Diabetes',
  'Blood Pressure',
  'Asthma',
  'Heart-related Conditions',
  'Thyroid Conditions',
  'Bone Fracture / Injury',
  'Joint Pain',
  'Other',
  'None',
]

const WIZARD_STEPS = [
  { id: 1, title: 'Personal Information' },
  { id: 2, title: 'Fitness & Health' },
  { id: 3, title: 'Membership' },
  { id: 4, title: 'Terms & Conditions' },
]

export function PublicRegistrationPage() {
  const { organizationSlug, branchSlug } = useParams()
  const hasDirectRoute = Boolean(organizationSlug && branchSlug)

  // Step 0 = Branch Selection (only when opened at /join without params), Steps 1..4 = Wizard
  const [step, setStep] = useState<number>(hasDirectRoute ? 1 : 0)
  const [directory, setDirectory] = useState<PublicOrgDirectoryItem[]>([])
  const [selectedOrgSlug, setSelectedOrgSlug] = useState(organizationSlug || '')
  const [selectedBranchSlug, setSelectedBranchSlug] = useState(branchSlug || '')

  const [ctx, setCtx] = useState<PublicRegistrationContext | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Step 1: Personal Info
  const [fullName, setFullName] = useState('')
  const [mobile, setMobile] = useState('')
  const [dob, setDob] = useState('')
  const [gender, setGender] = useState<'male' | 'female' | 'other'>('male')
  const [email, setEmail] = useState('')
  const [emergencyContact, setEmergencyContact] = useState('')
  const [address, setAddress] = useState('')
  const [pinCode, setPinCode] = useState('')
  const [aadhaarNumber, setAadhaarNumber] = useState('')

  // Step 2: Fitness & Health Info
  const [bloodGroup, setBloodGroup] = useState('Unknown')
  const [currentWeight, setCurrentWeight] = useState('')
  const [height, setHeight] = useState('')
  const [targetWeight, setTargetWeight] = useState('')
  const [fitnessGoals, setFitnessGoals] = useState<string[]>([])
  const [medicalConditions, setMedicalConditions] = useState<string[]>([])
  const [medicalNotes, setMedicalNotes] = useState('')
  const [allergies, setAllergies] = useState('')
  const [notes, setNotes] = useState('')
  const [healthConsent, setHealthConsent] = useState(false)

  // Step 3: Membership Selection
  const [selectedPlanId, setSelectedPlanId] = useState('')
  const [selectedOfferId, setSelectedOfferId] = useState('')
  const [startDate, setStartDate] = useState(getTodayLocalDate)

  // Step 4: Terms & Conditions
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [termsModalOpen, setTermsModalOpen] = useState(false)

  const [stepError, setStepError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submittedResult, setSubmittedResult] = useState<{
    application_code: string
    organization_name: string
    branch_name: string
    contact_number?: string
  } | null>(null)

  // Load directory for /join OR direct context for /join/:org/:branch
  useEffect(() => {
    let cancelled = false
    const init = async () => {
      setLoading(true)
      setLoadError(null)
      try {
        if (hasDirectRoute && organizationSlug && branchSlug) {
          const data = await publicRegistrationService.getPublicContext(
            organizationSlug,
            branchSlug
          )
          if (cancelled) return
          setCtx(data)
          setSelectedOrgSlug(organizationSlug)
          setSelectedBranchSlug(branchSlug)
          if (data.plans.length > 0) setSelectedPlanId(data.plans[0].id)
          setStep(1)
        } else {
          const dir = await publicRegistrationService.getPublicDirectory()
          if (cancelled) return
          setDirectory(dir)
          if (dir.length > 0) {
            setSelectedOrgSlug(dir[0].slug)
            if (dir[0].branches.length > 0) {
              setSelectedBranchSlug(dir[0].branches[0].slug)
            }
          }
          setStep(0)
        }
      } catch (err: any) {
        if (!cancelled) setLoadError(err.message || 'Registration page not found')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    init()
    return () => {
      cancelled = true
    }
  }, [hasDirectRoute, organizationSlug, branchSlug])

  const selectedOrgItem = useMemo(
    () => directory.find((o) => o.slug === selectedOrgSlug) || null,
    [directory, selectedOrgSlug]
  )

  const selectedPlan = useMemo(
    () => ctx?.plans.find((p) => p.id === selectedPlanId) || null,
    [ctx, selectedPlanId]
  )

  const eligibleOffers = useMemo(() => {
    if (!ctx?.offers || !selectedPlan) return []
    return ctx.offers.filter((o) => isOfferEligibleForPlanAndBranch(o, selectedPlan, ctx.branch.id).eligible)
  }, [ctx, selectedPlan])

  const selectedOffer = useMemo(
    () => eligibleOffers.find((o) => o.id === selectedOfferId) || null,
    [eligibleOffers, selectedOfferId]
  )

  const calculation = useMemo(() => {
    if (!selectedPlan) return null
    return calculateMembershipDetails(startDate, selectedPlan, selectedOffer)
  }, [selectedPlan, startDate, selectedOffer])

  const toggleItem = (list: string[], setList: (v: string[]) => void, value: string) => {
    setList(list.includes(value) ? list.filter((i) => i !== value) : [...list, value])
  }

  const handleContinueFromEntry = async () => {
    if (!selectedOrgSlug || !selectedBranchSlug) {
      setStepError('Please select an organization and branch.')
      return
    }
    setLoading(true)
    setStepError(null)
    try {
      const data = await publicRegistrationService.getPublicContext(
        selectedOrgSlug,
        selectedBranchSlug
      )
      setCtx(data)
      if (data.plans.length > 0) setSelectedPlanId(data.plans[0].id)
      setStep(1)
    } catch (err: any) {
      setStepError(err.message || 'Failed to load branch registration details')
    } finally {
      setLoading(false)
    }
  }

  const handleNext = () => {
    setStepError(null)
    if (step === 1) {
      if (!fullName.trim() || !mobile.trim() || !dob) {
        setStepError('Full Name, Mobile Number, and Date of Birth are required.')
        return
      }
      if (mobile.replace(/\D/g, '').length < 10) {
        setStepError('Please enter a valid 10-digit mobile number.')
        return
      }
      setStep(2)
      return
    }
    if (step === 2) {
      setStep(3)
      return
    }
    if (step === 3) {
      if (!selectedPlanId) {
        setStepError('Please select a membership package to continue.')
        return
      }
      setStep(4)
    }
  }

  const handleBack = () => {
    setStepError(null)
    if (step > 1) {
      setStep((s) => s - 1)
    } else if (step === 1 && !hasDirectRoute) {
      setStep(0)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting || !ctx) return
    setStepError(null)

    if (!termsAccepted) {
      setStepError('Please accept the Terms & Conditions to submit your registration.')
      return
    }

    setSubmitting(true)
    try {
      const res = await publicRegistrationService.submitPublic({
        orgSlug: selectedOrgSlug,
        branchSlug: selectedBranchSlug,
        full_name: fullName.trim(),
        mobile: mobile.trim(),
        dob,
        gender,
        plan_id: selectedPlanId,
        offer_id: selectedOffer?.id || undefined,
        start_date: startDate,
        email: email.trim() || undefined,
        emergency_contact: emergencyContact.trim() || undefined,
        address: address.trim() || undefined,
        pin_code: pinCode.trim() || undefined,
        aadhaar_number: aadhaarNumber.trim() || undefined,
        blood_group: bloodGroup !== 'Unknown' ? bloodGroup : undefined,
        current_weight: currentWeight ? Number(currentWeight) : null,
        height: height ? Number(height) : null,
        target_weight: targetWeight ? Number(targetWeight) : null,
        fitness_goals: fitnessGoals,
        medical_conditions: medicalConditions,
        medical_notes: medicalNotes.trim() || undefined,
        allergies: allergies.trim() || undefined,
        notes: notes.trim() || undefined,
        health_consent: healthConsent,
      })
      setSubmittedResult(res)
    } catch (err: any) {
      setStepError(err.message || 'Failed to submit registration. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    )
  }

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
          <h1 className="text-lg font-bold">Registration Unavailable</h1>
          <p className="mt-2 text-sm text-muted-foreground">{loadError}</p>
        </div>
      </div>
    )
  }

  // Entry Screen: /join (Select Organization & Branch)
  if (step === 0) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm space-y-5">
          <div className="text-center space-y-2">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Building2 className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold">Member Registration</h1>
            <p className="text-xs text-muted-foreground">
              Select your gym organization and branch to begin registration
            </p>
          </div>

          {stepError && (
            <div className="rounded-lg bg-destructive/10 p-3 text-xs text-destructive">
              {stepError}
            </div>
          )}

          {directory.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground">
              No branches currently have public registration enabled.
            </p>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium">Select Organization *</label>
                <select
                  aria-label="Select Organization"
                  value={selectedOrgSlug}
                  onChange={(e) => {
                    const nextOrg = e.target.value
                    setSelectedOrgSlug(nextOrg)
                    const org = directory.find((o) => o.slug === nextOrg)
                    setSelectedBranchSlug(org?.branches[0]?.slug || '')
                  }}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                >
                  {directory.map((o) => (
                    <option key={o.id} value={o.slug}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">Select Branch *</label>
                <select
                  aria-label="Select Branch"
                  value={selectedBranchSlug}
                  onChange={(e) => setSelectedBranchSlug(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                >
                  {(selectedOrgItem?.branches || []).map((b) => (
                    <option key={b.id} value={b.slug}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleContinueFromEntry}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
              >
                Continue Registration
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  if (!ctx) return null

  if (!ctx.branch.public_registration_enabled) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
          <h1 className="text-lg font-bold">{ctx.organization.name}</h1>
          <p className="mt-1 text-sm font-medium text-muted-foreground">{ctx.branch.name}</p>
          <p className="mt-3 text-sm text-muted-foreground">
            Public registration is currently paused for this branch. Please contact the gym front desk.
          </p>
        </div>
      </div>
    )
  }

  if (submittedResult) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-lg space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h1 className="text-xl font-bold">Registration Submitted!</h1>
          <p className="text-sm text-muted-foreground">
            Thank you for registering with <strong>{submittedResult.organization_name}</strong> ({submittedResult.branch_name}).
          </p>
          <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm">
            <p className="text-xs text-muted-foreground">Application Reference</p>
            <p className="mt-1 font-mono text-base font-bold text-primary">
              {submittedResult.application_code}
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            Your application status is <strong>Pending</strong>. Please visit the front desk at{' '}
            <strong>{submittedResult.branch_name}</strong> to complete payment and activate your membership.
          </p>
          {submittedResult.contact_number && (
            <p className="inline-flex items-center justify-center gap-1.5 text-xs font-medium">
              <Phone className="h-3.5 w-3.5 text-primary" />
              Contact: {submittedResult.contact_number}
            </p>
          )}
        </div>
      </div>
    )
  }

  const brandColor = ctx.organization.branding_primary_color || undefined
  const termsText = ctx.organization.terms_and_conditions || DEFAULT_TERMS_AND_CONDITIONS

  return (
    <div className="min-h-screen bg-muted/30 pb-12">
      {/* Branded Header */}
      <header
        className="border-b border-border bg-card px-4 py-4 shadow-xs"
        style={brandColor ? { borderTop: `4px solid ${brandColor}` } : undefined}
      >
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          {ctx.organization.logo_url ? (
            <img
              src={ctx.organization.logo_url}
              alt={ctx.organization.name}
              className="h-11 w-11 shrink-0 rounded-xl border border-border bg-white object-contain p-1"
            />
          ) : (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Dumbbell className="h-5 w-5" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold sm:text-lg">{ctx.organization.name}</h1>
            <p className="text-xs font-medium text-primary">
              {ctx.branch.name} ({ctx.branch.code})
            </p>
            {(ctx.branch.address || ctx.branch.contact_number) && (
              <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[11px] text-muted-foreground">
                {ctx.branch.address && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3" /> {ctx.branch.address}
                  </span>
                )}
                {ctx.branch.contact_number && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3 w-3" /> {ctx.branch.contact_number}
                  </span>
                )}
              </p>
            )}
          </div>
        </div>
      </header>

      {/* 4-Step Progress Indicator */}
      <div className="mx-auto mt-4 max-w-2xl px-3 sm:px-4">
        <div className="grid grid-cols-4 gap-1.5 rounded-xl border border-border bg-card p-2">
          {WIZARD_STEPS.map((ws) => {
            const active = ws.id === step
            const completed = ws.id < step
            return (
              <div
                key={ws.id}
                className={`rounded-lg px-2 py-2 text-center transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground'
                    : completed
                    ? 'bg-emerald-500/10 text-emerald-700'
                    : 'text-muted-foreground'
                }`}
              >
                <p className="text-[11px] font-bold uppercase">Step {ws.id}</p>
              </div>
            )
          })}
        </div>
      </div>

      <main className="mx-auto mt-4 max-w-2xl px-3 sm:px-4">
        <form onSubmit={handleSubmit} className="space-y-4">
          {stepError && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs sm:text-sm text-destructive">
              {stepError}
            </div>
          )}

          {/* Step 1: Personal Information */}
          {step === 1 && (
            <section className="rounded-2xl border border-border bg-card p-4 sm:p-6 space-y-4 shadow-xs">
              <h2 className="text-sm font-bold uppercase tracking-wider text-primary">
                1. Personal Information
              </h2>
              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Full Name *</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter full name"
                    className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Mobile Number *</label>
                  <input
                    type="tel"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="10-digit mobile"
                    className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Date of Birth *</label>
                  <input
                    type="date"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Gender *</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as any)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                  >
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Email (Optional)</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Emergency Contact Number</label>
                  <input
                    type="tel"
                    value={emergencyContact}
                    onChange={(e) => setEmergencyContact(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Residential Address</label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium">PIN Code</label>
                    <input
                      type="text"
                      value={pinCode}
                      onChange={(e) => setPinCode(e.target.value)}
                      className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium">Aadhaar (Optional)</label>
                    <input
                      type="text"
                      maxLength={12}
                      value={aadhaarNumber}
                      onChange={(e) => setAadhaarNumber(e.target.value)}
                      placeholder="12 digits"
                      className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                    />
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Step 2: Fitness & Health Information */}
          {step === 2 && (
            <section className="rounded-2xl border border-border bg-card p-4 sm:p-6 space-y-4 shadow-xs">
              <h2 className="text-sm font-bold uppercase tracking-wider text-primary">
                2. Fitness & Health Information
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-xs font-medium">Blood Group</label>
                  <select
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                  >
                    {['Unknown', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Current Weight (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={currentWeight}
                    onChange={(e) => setCurrentWeight(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Height (cm)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={height}
                    onChange={(e) => setHeight(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Target Weight (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={targetWeight}
                    onChange={(e) => setTargetWeight(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium">Fitness Goals</label>
                <div className="flex flex-wrap gap-2">
                  {FITNESS_GOALS.map((g) => (
                    <label
                      key={g}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-accent"
                    >
                      <input
                        type="checkbox"
                        checked={fitnessGoals.includes(g)}
                        onChange={() => toggleItem(fitnessGoals, setFitnessGoals, g)}
                      />
                      {g}
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium">Medical Conditions</label>
                <div className="flex flex-wrap gap-2">
                  {MEDICAL_CONDITIONS.map((c) => (
                    <label
                      key={c}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-accent"
                    >
                      <input
                        type="checkbox"
                        checked={medicalConditions.includes(c)}
                        onChange={() => toggleItem(medicalConditions, setMedicalConditions, c)}
                      />
                      {c}
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Medical Details / Medications</label>
                  <textarea
                    rows={2}
                    value={medicalNotes}
                    onChange={(e) => setMedicalNotes(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Allergies / Physical Limitations</label>
                  <textarea
                    rows={2}
                    value={allergies}
                    onChange={(e) => setAllergies(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium">Additional Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                />
              </div>
            </section>
          )}

          {/* Step 3: Membership Selection */}
          {step === 3 && (
            <section className="rounded-2xl border border-border bg-card p-4 sm:p-6 space-y-4 shadow-xs">
              <h2 className="text-sm font-bold uppercase tracking-wider text-primary">
                3. Membership Selection
              </h2>

              {ctx.plans.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No active packages configured for this branch yet.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {ctx.plans.map((p) => {
                    const selected = p.id === selectedPlanId
                    const discount = Math.max(0, p.original_price - p.selling_price)
                    const planOffers = (ctx.offers || []).filter(
                      (o) => isOfferEligibleForPlanAndBranch(o, p, ctx.branch.id).eligible
                    )
                    const primaryOffer = planOffers[0] || null
                    const offerBadge = primaryOffer
                      ? primaryOffer.offer_type === 'percentage_discount'
                        ? `${primaryOffer.discount_percentage}% OFF`
                        : primaryOffer.offer_type === 'fixed_discount'
                          ? `${formatCurrency(primaryOffer.discount_amount ?? 0)} OFF`
                          : primaryOffer.offer_type === 'bonus_duration'
                            ? primaryOffer.bonus_months > 0
                              ? p.duration_unit === 'months' && primaryOffer.bonus_months === p.duration_value
                                ? `${p.duration_value}+${primaryOffer.bonus_months} Month${p.duration_value > 1 ? 's' : ''} FREE`
                                : `${primaryOffer.bonus_months} Extra Month${primaryOffer.bonus_months > 1 ? 's' : ''} FREE`
                              : `+${primaryOffer.bonus_days ?? 0} Bonus Days`
                            : 'Buy 1 Get 1'
                      : null
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setSelectedPlanId(p.id)
                          setSelectedOfferId(primaryOffer ? primaryOffer.id : '')
                        }}
                        className={`rounded-xl border p-4 text-left transition-all ${
                          selected
                            ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
                            : 'border-border bg-background hover:border-primary/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold text-sm">{p.name}</span>
                          <span className="text-xs font-medium text-muted-foreground">
                            {p.duration_value} {p.duration_unit}
                          </span>
                        </div>
                        <div className="mt-2 flex items-baseline gap-2">
                          <span className="text-lg font-bold text-primary">
                            {formatCurrency(p.selling_price)}
                          </span>
                          {discount > 0 && (
                            <span className="text-xs text-muted-foreground line-through">
                              {formatCurrency(p.original_price)}
                            </span>
                          )}
                        </div>
                        {offerBadge && (
                          <span className="mt-1.5 inline-block rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            {offerBadge}
                          </span>
                        )}
                        {discount > 0 && (
                          <p className="mt-0.5 text-[11px] font-medium text-emerald-600">
                            Save {formatCurrency(discount)}
                          </p>
                        )}
                        {p.description && (
                          <p className="mt-1.5 text-[11px] text-muted-foreground">{p.description}</p>
                        )}
                      </button>
                    )
                  })}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium">Membership Start Date</label>
                  <input
                    type="date"
                    value={startDate}
                    min={getTodayLocalDate()}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                  />
                </div>
                {selectedPlan && eligibleOffers.length > 0 && (
                  <div className="space-y-2 pt-2">
                    <label className="block text-xs font-medium text-foreground">
                      Available Offers (Optional)
                    </label>
                    <div className="space-y-2">
                      {eligibleOffers.map((offer) => {
                        const isSelected = selectedOfferId === offer.id
                        return (
                          <button
                            key={offer.id}
                            type="button"
                            onClick={() => setSelectedOfferId(isSelected ? '' : offer.id)}
                            className={`w-full text-left rounded-xl border p-3 transition-all ${
                              isSelected
                                ? 'border-primary bg-primary/5 ring-1 ring-primary'
                                : 'border-border hover:border-primary/40'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-foreground">{offer.name}</span>
                              <span className="text-xs font-bold text-emerald-600">
                                {offer.offer_type === 'percentage_discount'
                                  ? `${offer.discount_percentage}% OFF`
                                  : offer.offer_type === 'fixed_discount'
                                    ? `${formatCurrency(offer.discount_amount ?? 0)} OFF`
                                    : offer.offer_type === 'bonus_duration'
                                      ? `+${offer.bonus_days ?? 0} Bonus Days`
                                      : 'Buy 1 Get 1'}
                              </span>
                            </div>
                            {offer.description && (
                              <p className="text-[11px] text-muted-foreground mt-0.5">{offer.description}</p>
                            )}
                            <p className="text-[11px] text-muted-foreground mt-0.5">
                              Valid till {offer.end_date}
                            </p>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {calculation && selectedPlan && (
                  <div className="rounded-xl border border-border bg-muted/30 p-3 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Selected Package:</span>
                      <span className="font-semibold">{selectedPlan.name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Original Package Price:</span>
                      <span>{formatCurrency(selectedPlan.selling_price)}</span>
                    </div>
                    {calculation.discountAmount > 0 && (
                      <div className="flex justify-between text-emerald-600">
                        <span>Less: Offer Discount ({selectedOffer?.name}):</span>
                        <span>-{formatCurrency(calculation.discountAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Calculated Expiry Date:</span>
                      <span className="font-semibold">{calculation.expiryDate}</span>
                    </div>
                    <div className="flex justify-between font-bold text-sm pt-1 border-t border-border">
                      <span>Final Payable Amount:</span>
                      <span className="text-primary">{formatCurrency(calculation.finalPrice)}</span>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* Step 4: Terms & Conditions */}
          {step === 4 && (
            <section className="rounded-2xl border border-border bg-card p-4 sm:p-6 space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold uppercase tracking-wider text-primary">
                  4. Terms & Conditions
                </h2>
                <button
                  type="button"
                  onClick={() => setTermsModalOpen(true)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  <FileText className="h-3.5 w-3.5" />
                  View full Terms & Conditions
                </button>
              </div>

              <div className="max-h-48 overflow-y-auto rounded-xl border border-border bg-muted/30 p-3.5 text-xs whitespace-pre-line leading-relaxed text-muted-foreground">
                {termsText}
              </div>

              <div className="space-y-3 pt-1">
                <label className="flex items-start gap-2.5 rounded-lg border border-border p-3 text-xs cursor-pointer hover:bg-accent/40">
                  <input
                    type="checkbox"
                    checked={termsAccepted}
                    onChange={(e) => setTermsAccepted(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    <strong>I accept the Terms & Conditions *</strong> — I confirm that all submitted information is accurate and agree to abide by the gym&apos;s policies.
                  </span>
                </label>

                <label className="flex items-start gap-2.5 rounded-lg border border-border p-3 text-xs cursor-pointer hover:bg-accent/40">
                  <input
                    type="checkbox"
                    checked={healthConsent}
                    onChange={(e) => setHealthConsent(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    <strong>Health Information Consent</strong> — I consent to {ctx.organization.name} securely storing my health and fitness details for membership safety (visible only to authorized staff).
                  </span>
                </label>
              </div>
            </section>
          )}

          {/* Step Navigation */}
          <div className="flex items-center justify-between gap-3 pt-2">
            {(step > 1 || (step === 1 && !hasDirectRoute)) ? (
              <button
                type="button"
                onClick={handleBack}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-3 text-sm font-medium hover:bg-accent"
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
            ) : (
              <div />
            )}

            {step < 4 ? (
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
              >
                Next
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!termsAccepted || submitting}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4" />
                {submitting ? 'Submitting...' : 'Submit Registration'}
              </button>
            )}
          </div>
        </form>
      </main>

      {/* Full Terms & Conditions Modal */}
      {termsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-xl space-y-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="font-semibold">{ctx.organization.name} — Terms & Conditions</h3>
              <button onClick={() => setTermsModalOpen(false)} className="rounded p-1 hover:bg-accent">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
              {termsText}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setTermsModalOpen(false)}
                className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
