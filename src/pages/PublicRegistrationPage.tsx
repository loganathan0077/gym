import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { calculateMembershipDetails } from '@/lib/membership-utils'
import { formatCurrency, getTodayLocalDate } from '@/lib/payment-utils'
import {
  publicRegistrationService,
  type PublicRegistrationContext,
} from '@/services/publicRegistrationService'
import {
  CheckCircle2,
  Dumbbell,
  MapPin,
  Phone,
  ShieldCheck,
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

export function PublicRegistrationPage() {
  const { organizationSlug = '', branchSlug = '' } = useParams()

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

  // Step 2: Fitness Info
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
  const [startDate, setStartDate] = useState(getTodayLocalDate)

  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submittedResult, setSubmittedResult] = useState<{
    application_code: string
    organization_name: string
    branch_name: string
    contact_number?: string
  } | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setLoading(true)
      setLoadError(null)
      try {
        const data = await publicRegistrationService.getPublicContext(
          organizationSlug,
          branchSlug
        )
        if (cancelled) return
        setCtx(data)
        if (data.plans.length > 0) {
          setSelectedPlanId(data.plans[0].id)
        }
      } catch (err: any) {
        if (!cancelled) setLoadError(err.message || 'Registration page not found')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [organizationSlug, branchSlug])

  const selectedPlan = useMemo(
    () => ctx?.plans.find((p) => p.id === selectedPlanId) || null,
    [ctx, selectedPlanId]
  )

  const calculation = useMemo(() => {
    if (!selectedPlan) return null
    return calculateMembershipDetails(startDate, selectedPlan)
  }, [selectedPlan, startDate])

  const toggleItem = (list: string[], setList: (v: string[]) => void, value: string) => {
    setList(list.includes(value) ? list.filter((i) => i !== value) : [...list, value])
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting || !ctx) return
    setSubmitError(null)

    if (!fullName.trim() || !mobile.trim() || !dob) {
      setSubmitError('Please fill in Full Name, Mobile Number, and Date of Birth.')
      return
    }
    if (!selectedPlanId) {
      setSubmitError('Please select a membership package.')
      return
    }

    setSubmitting(true)
    try {
      const res = await publicRegistrationService.submitPublic({
        orgSlug: organizationSlug,
        branchSlug,
        full_name: fullName.trim(),
        mobile: mobile.trim(),
        dob,
        gender,
        plan_id: selectedPlanId,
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
      setSubmitError(err.message || 'Failed to submit registration. Please try again.')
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

  if (loadError || !ctx) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
          <h1 className="text-lg font-bold">Registration Unavailable</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {loadError || 'This gym registration link is invalid or inactive.'}
          </p>
        </div>
      </div>
    )
  }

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
            Please visit the front desk at <strong>{submittedResult.branch_name}</strong> to complete your payment and activate your membership.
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

  return (
    <div className="min-h-screen bg-muted/30 pb-12">
      {/* Branded Header */}
      <header
        className="border-b border-border bg-card px-4 py-5 shadow-xs"
        style={brandColor ? { borderTop: `4px solid ${brandColor}` } : undefined}
      >
        <div className="mx-auto flex max-w-2xl items-center gap-3.5">
          {ctx.organization.logo_url ? (
            <img
              src={ctx.organization.logo_url}
              alt={ctx.organization.name}
              className="h-12 w-12 shrink-0 rounded-xl border border-border bg-white object-contain p-1"
            />
          ) : (
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
              <Dumbbell className="h-6 w-6" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold sm:text-xl">{ctx.organization.name}</h1>
            <p className="text-xs font-medium text-primary">
              {ctx.branch.name} ({ctx.branch.code})
            </p>
            {(ctx.branch.address || ctx.branch.contact_number) && (
              <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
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

      <main className="mx-auto mt-5 max-w-2xl px-3 sm:px-4">
        <form onSubmit={handleSubmit} className="space-y-5">
          {submitError && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-sm text-destructive">
              {submitError}
            </div>
          )}

          {/* Section 1: Personal Information */}
          <section className="rounded-2xl border border-border bg-card p-4 sm:p-6 space-y-4 shadow-xs">
            <h2 className="text-sm font-bold uppercase tracking-wider text-primary">
              1. Personal Information
            </h2>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Full Name *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Mobile Number *</label>
                <input
                  type="tel"
                  required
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
                  required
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

          {/* Section 2: Fitness Information */}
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
                <label className="mb-1 block text-xs font-medium">Weight (kg)</label>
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
                <label className="mb-1 block text-xs font-medium">Target (kg)</label>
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
              <label className="mb-1.5 block text-xs font-medium">Fitness Goal</label>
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
              <label className="mb-1.5 block text-xs font-medium">Existing Medical Conditions</label>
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
                <label className="mb-1 block text-xs font-medium">Allergies / Limitations</label>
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

            <label className="flex items-start gap-2 rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={healthConsent}
                onChange={(e) => setHealthConsent(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I consent to {ctx.organization.name} securely storing my health details for fitness safety (visible only to authorized staff).
              </span>
            </label>
          </section>

          {/* Section 3: Membership Selection */}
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
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setSelectedPlanId(p.id)}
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
                      {discount > 0 && (
                        <p className="mt-0.5 text-[11px] font-medium text-emerald-600">
                          Save {formatCurrency(discount)}
                        </p>
                      )}
                    </button>
                  )
                })}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">Preferred Start Date</label>
                <input
                  type="date"
                  value={startDate}
                  min={getTodayLocalDate()}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm"
                />
              </div>
              {calculation && (
                <div className="rounded-xl border border-border bg-muted/30 p-3 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Expiry Date:</span>
                    <span className="font-semibold">{calculation.expiryDate}</span>
                  </div>
                  <div className="flex justify-between font-bold text-sm">
                    <span>Payable at Gym:</span>
                    <span className="text-primary">{formatCurrency(calculation.finalPrice)}</span>
                  </div>
                </div>
              )}
            </div>
          </section>

          <button
            type="submit"
            disabled={submitting || ctx.plans.length === 0}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3.5 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" />
            {submitting ? 'Submitting Registration...' : 'Submit Registration'}
          </button>
        </form>
      </main>
    </div>
  )
}
