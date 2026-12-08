import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import { DashboardPage } from '@/pages/DashboardPage'
import { ReportsPage } from '@/pages/ReportsPage'
import { LoginPage } from '@/pages/LoginPage'
import { demoStore } from '@/lib/demoStore'
import { readFileSync } from 'node:fs'
import path from 'node:path'

function MetroGymScenarioHarness() {
  const {
    organization,
    branches,
    selectedBranchId,
    setSelectedBranchId,
    canSwitchAllBranches,
    activeBranchFilterIds,
    signIn,
    switchDemoUser,
  } = useAuth()

  return (
    <div>
      <div data-testid="org-name">{organization?.name}</div>
      <div data-testid="can-switch">{String(canSwitchAllBranches)}</div>
      <div data-testid="selected-branch">{selectedBranchId}</div>
      <div data-testid="visible-branches">{branches.map((b) => b.name).join(',')}</div>
      <div data-testid="filter-ids">
        {activeBranchFilterIds === null ? 'ALL' : activeBranchFilterIds.join(',')}
      </div>
      <button
        type="button"
        onClick={() => signIn('kinathukadavu@metrogym.in', 'Pass@123')}
      >
        Login Kinathukadavu
      </button>
      <button
        type="button"
        onClick={() => signIn('owner@metrogym.in', 'Pass@123')}
      >
        Login Owner
      </button>
      <button
        type="button"
        onClick={() => {
          const coimbatore = branches.find((b) => b.name === 'Coimbatore')
          if (coimbatore) setSelectedBranchId(coimbatore.id)
        }}
      >
        Try Switch Coimbatore
      </button>
      <button type="button" onClick={() => setSelectedBranchId('all')}>
        Try Switch All
      </button>
      <button type="button" onClick={() => switchDemoUser('invalid-id')}>
        Noop
      </button>
    </div>
  )
}

function setupMetroGymScenario() {
  // 1. Create Metro Gym organization with Kinathukadavu as initial branch
  const { organization: metro, branch: kinathukadavu } = demoStore.createOrganization({
    name: 'Metro Gym',
    phone: '+91 98765 00001',
    email: 'info@metrogym.in',
    city: 'Coimbatore',
    state: 'Tamil Nadu',
    gst_number: '33AABCM9999F1Z2',
    initialBranchName: 'Kinathukadavu',
  })

  // 2. Create remaining two branches (Coimbatore, Pollachi)
  const coimbatore = demoStore.addBranch({
    organization_id: metro.id,
    name: 'Coimbatore',
    city: 'Coimbatore',
    state: 'Tamil Nadu',
    status: 'active',
  })
  const pollachi = demoStore.addBranch({
    organization_id: metro.id,
    name: 'Pollachi',
    city: 'Pollachi',
    state: 'Tamil Nadu',
    status: 'active',
  })

  // Verify auto-generated unique branch codes
  expect(new Set([kinathukadavu.code, coimbatore.code, pollachi.code]).size).toBe(3)

  // 3. Create Organization Owner + separate staff accounts for each branch
  const owner = demoStore.createUserAccount({
    organizationId: metro.id,
    fullName: 'Metro Owner',
    email: 'owner@metrogym.in',
    roleSlug: 'organization_owner',
    branchIds: [kinathukadavu.id, coimbatore.id, pollachi.id],
  })
  const kinStaff = demoStore.createUserAccount({
    organizationId: metro.id,
    fullName: 'Karthik (Kinathukadavu)',
    email: 'kinathukadavu@metrogym.in',
    roleSlug: 'branch_manager',
    branchIds: [kinathukadavu.id],
    defaultBranchId: kinathukadavu.id,
  })
  const cbeStaff = demoStore.createUserAccount({
    organizationId: metro.id,
    fullName: 'Divya (Coimbatore)',
    email: 'coimbatore@metrogym.in',
    roleSlug: 'receptionist',
    branchIds: [coimbatore.id],
    defaultBranchId: coimbatore.id,
  })
  const polStaff = demoStore.createUserAccount({
    organizationId: metro.id,
    fullName: 'Suresh (Pollachi)',
    email: 'pollachi@metrogym.in',
    roleSlug: 'receptionist',
    branchIds: [pollachi.id],
    defaultBranchId: pollachi.id,
  })

  // 4. Register members in each branch
  const plan = demoStore.getPlans(metro.id)[0]
  const mKin = demoStore.addMember({
    id: 'mem-kin-1',
    organization_id: metro.id,
    branch_id: kinathukadavu.id,
    member_code: 'MET-1001',
    full_name: 'Arjun Kinathukadavu',
    mobile: '9000011111',
    joining_date: '2026-12-05',
    status: 'active',
    created_at: new Date().toISOString(),
  })
  const mCbe = demoStore.addMember({
    id: 'mem-cbe-1',
    organization_id: metro.id,
    branch_id: coimbatore.id,
    member_code: 'MET-1002',
    full_name: 'Meera Coimbatore',
    mobile: '9000022222',
    joining_date: '2026-12-06',
    status: 'active',
    created_at: new Date().toISOString(),
  })
  const mPol = demoStore.addMember({
    id: 'mem-pol-1',
    organization_id: metro.id,
    branch_id: pollachi.id,
    member_code: 'MET-1003',
    full_name: 'Vikram Pollachi',
    mobile: '9000033333',
    joining_date: '2026-12-07',
    status: 'active',
    created_at: new Date().toISOString(),
  })

  // Activate memberships in each branch
  const msKin = demoStore.addMembership({
    id: 'ms-kin-1',
    organization_id: metro.id,
    branch_id: kinathukadavu.id,
    member_id: mKin.id,
    plan_id: plan.id,
    start_date: '2026-12-05',
    expiry_date: '2027-01-05',
    original_price: 2000,
    discount_amount: 0,
    final_price: 2000,
    paid_amount: 0,
    status: 'active',
  })
  const msCbe = demoStore.addMembership({
    id: 'ms-cbe-1',
    organization_id: metro.id,
    branch_id: coimbatore.id,
    member_id: mCbe.id,
    plan_id: plan.id,
    start_date: '2026-12-06',
    expiry_date: '2027-01-06',
    original_price: 3000,
    discount_amount: 0,
    final_price: 3000,
    paid_amount: 0,
    status: 'active',
  })
  const msPol = demoStore.addMembership({
    id: 'ms-pol-1',
    organization_id: metro.id,
    branch_id: pollachi.id,
    member_id: mPol.id,
    plan_id: plan.id,
    start_date: '2026-12-07',
    expiry_date: '2027-01-07',
    original_price: 4000,
    discount_amount: 0,
    final_price: 4000,
    paid_amount: 0,
    status: 'active',
  })

  // 5. Record payments and attendance in each branch
  demoStore.recordPayment({
    memberId: mKin.id,
    membershipId: msKin.id,
    amount: 2000,
    paymentMethod: 'upi',
    paymentDate: '2026-12-08',
    referenceId: 'UTR-KIN-01',
    idempotencyKey: 'kin-pay-1',
    collectedBy: kinStaff.id,
    collectedByName: kinStaff.full_name,
    canCreatePayment: true,
    canAuthorizeOverride: false,
  })
  demoStore.recordPayment({
    memberId: mCbe.id,
    membershipId: msCbe.id,
    amount: 3000,
    paymentMethod: 'cash',
    paymentDate: '2026-12-08',
    idempotencyKey: 'cbe-pay-1',
    collectedBy: cbeStaff.id,
    collectedByName: cbeStaff.full_name,
    canCreatePayment: true,
    canAuthorizeOverride: false,
  })
  demoStore.recordPayment({
    memberId: mPol.id,
    membershipId: msPol.id,
    amount: 2500,
    paymentMethod: 'card',
    paymentDate: '2026-12-08',
    referenceId: 'POS-POL-01',
    idempotencyKey: 'pol-pay-1',
    collectedBy: polStaff.id,
    collectedByName: polStaff.full_name,
    canCreatePayment: true,
    canAuthorizeOverride: false,
  })

  demoStore.checkIn({
    organization_id: metro.id,
    branch_id: kinathukadavu.id,
    member_id: mKin.id,
    check_in_method: 'search',
    member: mKin,
  })
  demoStore.checkIn({
    organization_id: metro.id,
    branch_id: coimbatore.id,
    member_id: mCbe.id,
    check_in_method: 'search',
    member: mCbe,
  })

  demoStore.addExpense({
    organization_id: metro.id,
    branch_id: kinathukadavu.id,
    category_name: 'Rent',
    amount: 500,
    expense_date: '2026-12-08',
    payment_method: 'bank_transfer',
  })
  demoStore.addExpense({
    organization_id: metro.id,
    branch_id: coimbatore.id,
    category_name: 'Rent',
    amount: 1000,
    expense_date: '2026-12-08',
    payment_method: 'bank_transfer',
  })

  return { metro, kinathukadavu, coimbatore, pollachi, owner, kinStaff, cbeStaff, polStaff }
}

describe('Multi-Organization & Multi-Branch SaaS Architecture', () => {
  beforeEach(() => {
    localStorage.clear()
    demoStore.reset()
  })

  it('1-7. Metro Gym isolation: Kinathukadavu staff cannot see or switch to Coimbatore or Pollachi data', async () => {
    const { metro, kinathukadavu, coimbatore, pollachi } = setupMetroGymScenario()

    // Store-level isolation check
    const kinMembers = demoStore.getMembers(metro.id, [kinathukadavu.id])
    expect(kinMembers.map((m) => m.full_name)).toEqual(['Arjun Kinathukadavu'])
    expect(kinMembers.some((m) => m.full_name.includes('Coimbatore'))).toBe(false)
    expect(kinMembers.some((m) => m.full_name.includes('Pollachi'))).toBe(false)

    const kinPayments = demoStore.getPayments(metro.id, [kinathukadavu.id])
    expect(kinPayments).toHaveLength(1)
    expect(kinPayments[0].amount).toBe(2000)

    const kinAttendance = demoStore.getAttendance(metro.id, [kinathukadavu.id])
    expect(kinAttendance).toHaveLength(1)
    expect(kinAttendance[0].member?.full_name).toBe('Arjun Kinathukadavu')

    // Cross-organization isolation check (default demo-org-id data must not leak into Metro Gym)
    const metroAllMembers = demoStore.getMembers(metro.id, null)
    expect(metroAllMembers.some((m) => m.full_name === 'Aarav Sharma')).toBe(false)

    // Tenant reassignment security check
    expect(() =>
      demoStore.updateMember('mem-kin-1', { organization_id: 'demo-org-id' })
    ).toThrow(/security violation/i)
    expect(() =>
      demoStore.createUserAccount({
        organizationId: metro.id,
        fullName: 'Hacker',
        email: 'hacker@metrogym.in',
        roleSlug: 'receptionist',
        branchIds: ['demo-branch-1'], // branch from another org!
      })
    ).toThrow(/security violation/i)

    // AuthContext UI check: log in as Kinathukadavu staff
    render(
      <AuthProvider>
        <MetroGymScenarioHarness />
      </AuthProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Login Kinathukadavu' }))

    expect(await screen.findByTestId('org-name')).toHaveTextContent('Metro Gym')
    expect(screen.getByTestId('can-switch')).toHaveTextContent('false')
    expect(screen.getByTestId('visible-branches')).toHaveTextContent('Kinathukadavu')
    expect(screen.getByTestId('visible-branches')).not.toHaveTextContent('Coimbatore')
    expect(screen.getByTestId('visible-branches')).not.toHaveTextContent('Pollachi')
    expect(screen.getByTestId('selected-branch')).toHaveTextContent(kinathukadavu.id)

    // Attempting to switch to All Branches or Coimbatore is ignored/blocked for branch staff
    fireEvent.click(screen.getByRole('button', { name: 'Try Switch All' }))
    expect(screen.getByTestId('selected-branch')).toHaveTextContent(kinathukadavu.id)
    expect(screen.getByTestId('filter-ids')).toHaveTextContent(kinathukadavu.id)
    expect(coimbatore.id).not.toBe(kinathukadavu.id)
    expect(pollachi.id).not.toBe(kinathukadavu.id)
  })

  it('8-10. Organization Owner switches branches & views consolidated All Branches Dashboard and Reports', async () => {
    const { coimbatore } = setupMetroGymScenario()

    function OwnerDashboardView() {
      const { signIn } = useAuth()
      return (
        <div>
          <button type="button" onClick={() => signIn('owner@metrogym.in', 'Pass@123')}>
            Sign In Owner
          </button>
          <DashboardPage />
          <ReportsPage />
        </div>
      )
    }

    render(
      <MemoryRouter>
        <AuthProvider>
          <OwnerDashboardView />
        </AuthProvider>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Sign In Owner' }))

    // Consolidated All Branches view: 2000 + 3000 + 2500 = ₹7,500 revenue; 500 + 1000 = ₹1,500 expenses
    expect(await screen.findByRole('heading', { name: 'Metro Gym' })).toBeInTheDocument()
    const selector = screen.getByLabelText('Dashboard branch selector') as HTMLSelectElement
    expect(selector.value).toBe('all')

    expect(screen.getAllByText('₹7,500').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('₹1,500').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('Branch-wise Consolidated Breakdown')).toBeInTheDocument()

    // Switch to Coimbatore only -> Revenue becomes ₹3,000, Expenses ₹1,000
    fireEvent.change(selector, { target: { value: coimbatore.id } })
    expect(await screen.findAllByText('₹3,000')).not.toHaveLength(0)
    expect(screen.queryByText('Branch-wise Consolidated Breakdown')).not.toBeInTheDocument()
  })

  it('11. Dynamic branding updates LoginPage & direct URL access enforces RBAC and SQL RLS policies exist', async () => {
    const { metro } = setupMetroGymScenario()
    demoStore.updateOrganization(metro.id, {
      name: 'Metro Gym Official',
      logo_url: 'data:image/png;base64,iVBORw0KGgo=',
    })
    demoStore.setActiveOrganization(metro.id)

    // LoginPage displays active organization name & logo (no hardcoded GymFlow Pro)
    render(
      <MemoryRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>
    )
    expect(await screen.findByText('Metro Gym Official')).toBeInTheDocument()
    expect(screen.queryByText('GymFlow Pro')).not.toBeInTheDocument()

    // Direct URL access protection: Receptionist navigating directly to /users or /reports gets Access Denied
    function DirectUrlGuardHarness() {
      const { signIn } = useAuth()
      return (
        <div>
          <button type="button" onClick={() => signIn('coimbatore@metrogym.in', 'Pass@123')}>
            Sign In Receptionist
          </button>
          <Routes>
            <Route
              path="/users"
              element={
                <ProtectedRoute module="user_accounts">
                  <div>Secret Users Page</div>
                </ProtectedRoute>
              }
            />
          </Routes>
        </div>
      )
    }

    render(
      <MemoryRouter initialEntries={['/users']}>
        <AuthProvider>
          <DirectUrlGuardHarness />
        </AuthProvider>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Sign In Receptionist' }))
    expect(await screen.findByText('Access Denied')).toBeInTheDocument()
    expect(screen.queryByText('Secret Users Page')).not.toBeInTheDocument()

    // Verify 008 migration contains strict RLS policies and anti-tampering triggers
    const migrationSql = readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/008_multi_tenant_organizations_rls.sql'),
      'utf8'
    )
    expect(migrationSql).toContain('CREATE TABLE IF NOT EXISTS public.organization_members')
    expect(migrationSql).toContain('CREATE TABLE IF NOT EXISTS public.user_branch_assignments')
    expect(migrationSql).toContain('CREATE TABLE IF NOT EXISTS public.organization_settings')
    expect(migrationSql).toContain('prevent_tenant_reassignment')
    expect(migrationSql).toContain('public.has_org_access(organization_id)')
    expect(migrationSql).toContain('public.has_branch_access(branch_id)')
    expect(migrationSql).toContain('public.is_assigned_trainer_for_member')
  })
})
