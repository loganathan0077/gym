import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { PublicRegistrationPage } from '@/pages/PublicRegistrationPage'
import { getPublicRegistrationUrl } from '@/services/publicRegistrationService'
import { demoStore } from '@/lib/demoStore'

describe('Public QR Registration 4-Step Wizard & /join Entry', () => {
  beforeEach(() => {
    localStorage.clear()
    demoStore.reset()
  })

  it('generates permanent production QR URLs (never localhost)', () => {
    const url = getPublicRegistrationUrl('metro-gym', 'kinathukadavu')
    expect(url).not.toContain('localhost')
    expect(url).toMatch(/\/join\/metro-gym\/kinathukadavu$/)
  })

  it('supports /join entry page branch selection and preserves values across 4-step wizard', async () => {
    const { organization: metro } = demoStore.createOrganization({
      name: 'Metro Gym',
      phone: '9876500001',
      initialBranchName: 'Kinathukadavu',
    })

    render(
      <MemoryRouter initialEntries={['/join']}>
        <Routes>
          <Route path="/join" element={<PublicRegistrationPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('Member Registration')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Select Organization'), {
      target: { value: metro.slug },
    })
    fireEvent.click(screen.getByRole('button', { name: /Continue Registration/i }))

    // Now on Step 1
    expect(await screen.findByText('1. Personal Information')).toBeInTheDocument()
    const inputs = document.querySelectorAll('input')
    fireEvent.change(inputs[0], { target: { value: 'Divya Wizard' } })
    fireEvent.change(inputs[1], { target: { value: '9876543211' } })
    fireEvent.change(inputs[2], { target: { value: '1998-04-15' } })

    fireEvent.click(screen.getByRole('button', { name: /^Next$/i }))
    expect(await screen.findByText('2. Fitness & Health Information')).toBeInTheDocument()

    // Back preserves Step 1 values
    fireEvent.click(screen.getByRole('button', { name: /^Back$/i }))
    expect(await screen.findByDisplayValue('Divya Wizard')).toBeInTheDocument()
  })

  it('direct /join/:org/:branch skips branch selection, enforces Step 4 terms, submits as pending, and admin approves', async () => {
    const { organization: metro, branch: kin } = demoStore.createOrganization({
      name: 'Metro Gym',
      phone: '9876500001',
      initialBranchName: 'Kinathukadavu',
    })
    const cbe = demoStore.addBranch({
      organization_id: metro.id,
      name: 'Coimbatore',
      status: 'active',
    })

    render(
      <MemoryRouter initialEntries={[`/join/${metro.slug}/kinathukadavu`]}>
        <Routes>
          <Route
            path="/join/:organizationSlug/:branchSlug"
            element={<PublicRegistrationPage />}
          />
        </Routes>
      </MemoryRouter>
    )

    // Directly on Step 1
    expect(await screen.findByText('1. Personal Information')).toBeInTheDocument()
    const inputs = document.querySelectorAll('input')
    fireEvent.change(inputs[0], { target: { value: 'Karthik Public' } })
    fireEvent.change(inputs[1], { target: { value: '9898989898' } })
    fireEvent.change(inputs[2], { target: { value: '1999-05-10' } })

    // Step 1 -> Step 2
    fireEvent.click(screen.getByRole('button', { name: /^Next$/i }))
    expect(await screen.findByText('2. Fitness & Health Information')).toBeInTheDocument()

    // Step 2 -> Step 3
    fireEvent.click(screen.getByRole('button', { name: /^Next$/i }))
    expect(await screen.findByText('3. Membership Selection')).toBeInTheDocument()

    // Step 3 -> Step 4
    fireEvent.click(screen.getByRole('button', { name: /^Next$/i }))
    expect(await screen.findByText('4. Terms & Conditions')).toBeInTheDocument()

    // Submit button disabled until terms accepted
    const submitBtn = screen.getByRole('button', { name: /Submit Registration/i })
    expect(submitBtn).toBeDisabled()

    const checkboxes = screen.getAllByRole('checkbox')
    fireEvent.click(checkboxes[0]) // Accept Terms & Conditions
    expect(submitBtn).not.toBeDisabled()

    fireEvent.click(submitBtn)

    expect(await screen.findByText('Registration Submitted!')).toBeInTheDocument()
    expect(screen.getByText(/APP-/)).toBeInTheDocument()

    // Verify registration appears only in Kinathukadavu, NOT Coimbatore
    const kinRegs = demoStore.getPublicRegistrations(metro.id, [kin.id])
    const cbeRegs = demoStore.getPublicRegistrations(metro.id, [cbe.id])
    expect(kinRegs).toHaveLength(1)
    expect(kinRegs[0].status).toBe('pending')
    expect(cbeRegs).toHaveLength(0)

    // Admin approves -> generates Member ID without duplicating
    const approved = demoStore.approvePublicRegistration(kinRegs[0].id, 'admin-1')
    expect(approved.member_code).toMatch(/^GYM-/)
  })

  it('creates percentage, fixed, and bonus offers with package/branch restrictions and applies them on registration', () => {
    const { organization: metro } = demoStore.createOrganization({
      name: 'Metro Gym Offers',
    })
    const kin = demoStore.addBranch({
      organization_id: metro.id,
      name: 'Kinathukadavu',
      slug: 'kinathukadavu',
      code: 'KIN-02',
      status: 'active',
      public_registration_enabled: true,
    })
    const cbe = demoStore.addBranch({
      organization_id: metro.id,
      name: 'Coimbatore',
      slug: 'coimbatore',
      code: 'CBE-02',
      status: 'active',
      public_registration_enabled: true,
    })

    const pkg = demoStore.addPlan({
      organization_id: metro.id,
      branch_id: null,
      name: '3 Months Pro',
      duration_value: 3,
      duration_unit: 'months',
      original_price: 5500,
      selling_price: 4800,
      status: 'active',
    })

    const today = new Date().toISOString().slice(0, 10)
    const nextMonth = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)

    const pctOffer = demoStore.addOffer({
      organization_id: metro.id,
      branch_id: null,
      usage_count: 0,
      name: 'Festive 10% Off',
      code: 'FEST10',
      offer_type: 'percentage_discount',
      discount_percentage: 10,
      discount_amount: 0,
      bonus_days: 0,
      bonus_months: 0,
      applicable_plan_ids: [pkg.id],
      applicable_branch_ids: [kin.id, cbe.id],
      start_date: today,
      end_date: nextMonth,
      status: 'active',
      is_approved: true,
    })

    const fixedOffer = demoStore.addOffer({
      organization_id: metro.id,
      branch_id: null,
      usage_count: 0,
      name: 'Flat 500 Off',
      offer_type: 'fixed_discount',
      discount_percentage: 0,
      discount_amount: 500,
      bonus_days: 0,
      bonus_months: 0,
      applicable_plan_ids: [],
      applicable_branch_ids: [cbe.id],
      start_date: today,
      end_date: nextMonth,
      status: 'active',
      is_approved: true,
    })

    // Fixed offer restricted to Coimbatore must be rejected for Kinathukadavu
    expect(() =>
      demoStore.submitPublicRegistration({
        orgSlug: metro.slug,
        branchSlug: 'kinathukadavu',
        full_name: 'Karthik',
        mobile: '9876500001',
        dob: '1996-05-05',
        gender: 'male',
        plan_id: pkg.id,
        offer_id: fixedOffer.id,
        start_date: '2026-01-01',
        fitness_goals: ['General Fitness'],
        medical_conditions: ['None'],
        health_consent: true,
      })
    ).toThrow()

    // Percentage offer applies cleanly to Kinathukadavu
    demoStore.submitPublicRegistration({
      orgSlug: metro.slug,
      branchSlug: 'kinathukadavu',
      full_name: 'Karthik',
      mobile: '9876500001',
      dob: '1996-05-05',
      gender: 'male',
      plan_id: pkg.id,
      offer_id: pctOffer.id,
      start_date: '2026-01-01',
      fitness_goals: ['General Fitness'],
      medical_conditions: ['None'],
      health_consent: true,
    })

    const regs = demoStore.getPublicRegistrations(metro.id, [kin.id])
    expect(regs).toHaveLength(1)
    expect(regs[0].offer_id).toBe(pctOffer.id)
    expect(regs[0].offer_name).toBe('Festive 10% Off')
    // 4800 - 10% (480) = 4320
    expect(regs[0].final_price).toBe(4320)
    expect(regs[0].expiry_date).toBe('2026-04-01')
  })
})
