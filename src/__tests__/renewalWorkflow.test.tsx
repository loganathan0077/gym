import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/contexts/AuthContext'
import { RenewalsPage } from '@/pages/RenewalsPage'
import { MembershipsPage } from '@/pages/MembershipsPage'
import { demoStore } from '@/lib/demoStore'

describe('Renew Expired Membership Workflow', () => {
  beforeEach(() => {
    localStorage.clear()
    demoStore.reset()
  })

  it('navigates from Expired Members Renew button to MembershipsPage, completes renewal with payment & receipt, and preserves history', async () => {
    render(
      <MemoryRouter initialEntries={['/renewals']}>
        <AuthProvider>
          <Routes>
            <Route path="/renewals" element={<RenewalsPage />} />
            <Route path="/memberships" element={<MembershipsPage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    )

    // Switch to Expired Members tab
    fireEvent.click(screen.getByRole('button', { name: /Expired Members/i }))
    expect(await screen.findByText('Rohan Verma')).toBeInTheDocument()

    // Click Renew button
    const renewBtn = screen.getByRole('button', { name: /^Renew$/i })
    fireEvent.click(renewBtn)

    // Redirected to MembershipsPage in renewal mode with Rohan Verma preselected
    expect(await screen.findByRole('heading', { name: /Renew Membership/i })).toBeInTheDocument()
    expect(screen.getByText(/Renewing Membership — Previous record will be preserved/i)).toBeInTheDocument()
    expect(screen.getAllByText(/Rohan Verma \(GYM-1003\)/).length).toBeGreaterThanOrEqual(1)

    // Choose UPI and enter reference ID
    const methodSelect = screen.getAllByRole('combobox').find((el) =>
      Array.from((el as HTMLSelectElement).options).some((o) => o.value === 'upi')
    ) as HTMLSelectElement
    fireEvent.change(methodSelect, { target: { value: 'upi' } })

    const refInput = screen.getByPlaceholderText(/UTR4321987654/i)
    fireEvent.change(refInput, { target: { value: 'UTR-RENEW-999' } })

    // Complete renewal
    fireEvent.click(screen.getByRole('button', { name: /Complete Renewal & Record Payment/i }))

    // Receipt opens automatically
    expect(await screen.findByText(/Receipt Preview/i)).toBeInTheDocument()
    expect(screen.getByText('UTR-RENEW-999')).toBeInTheDocument()

    // Data integrity checks: old expired membership ms4 is preserved, new active membership created, member is active, audit log recorded
    const rohanMemberships = demoStore.getMemberships('demo-org-id').filter((m) => m.member_id === '3')
    expect(rohanMemberships).toHaveLength(2)
    expect(rohanMemberships.some((m) => m.id === 'ms4' && m.status === 'expired')).toBe(true)
    expect(rohanMemberships.some((m) => m.id !== 'ms4' && m.status === 'active')).toBe(true)

    const rohan = demoStore.getMembers('demo-org-id').find((m) => m.id === '3')!
    expect(rohan.status).toBe('active')

    const logs = demoStore.getAuditLogs('demo-org-id')
    expect(logs.some((l) => l.action === 'MEMBERSHIP_RENEW')).toBe(true)
  })
})
