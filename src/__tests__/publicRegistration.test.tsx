import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { PublicRegistrationPage } from '@/pages/PublicRegistrationPage'
import { getPublicRegistrationUrl } from '@/services/publicRegistrationService'
import { demoStore } from '@/lib/demoStore'

describe('Public QR Registration & Branch Isolation', () => {
  beforeEach(() => {
    localStorage.clear()
    demoStore.reset()
  })

  it('generates permanent production QR URLs (never localhost)', () => {
    const url = getPublicRegistrationUrl('metro-gym', 'kinathukadavu')
    expect(url).not.toContain('localhost')
    expect(url).toMatch(/\/join\/metro-gym\/kinathukadavu$/)
  })

  it('allows customer to register via /join/:org/:branch without login/OTP, then admin approves to generate Member ID', async () => {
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

    expect(await screen.findByText('Metro Gym')).toBeInTheDocument()
    expect(screen.getByText(/Kinathukadavu/)).toBeInTheDocument()

    // Fill required fields
    const inputs = document.querySelectorAll('input')
    fireEvent.change(inputs[0], { target: { value: 'Karthik Public' } }) // Full Name
    fireEvent.change(inputs[1], { target: { value: '9898989898' } }) // Mobile
    fireEvent.change(inputs[2], { target: { value: '1999-05-10' } }) // DOB

    fireEvent.click(screen.getByRole('button', { name: /Submit Registration/i }))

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

    const members = demoStore.getMembers(metro.id, [kin.id])
    expect(members.some((m) => m.id === approved.member_id && m.full_name === 'Karthik Public')).toBe(
      true
    )
    expect(
      demoStore.getAuditLogs(metro.id).some((l) => l.action === 'PUBLIC_REGISTRATION_APPROVE')
    ).toBe(true)
  })
})
