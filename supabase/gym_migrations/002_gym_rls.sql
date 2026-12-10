-- ============================================================================
-- GymFlow Pro: 002_gym_rls.sql
-- Strict Organization-Level & Branch-Level Row Level Security (RLS)
-- Independent of APR Vehicle Management profiles/user_role.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Security Helper Functions (all gym_ prefixed)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION gym_is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM gym_user_access
    WHERE user_id = auth.uid()
      AND role = 'platform_super_admin'
      AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION gym_has_org_access(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT gym_is_super_admin() OR EXISTS (
    SELECT 1
    FROM gym_user_access
    WHERE user_id = auth.uid()
      AND organization_id = p_org_id
      AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION gym_is_org_owner(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT gym_is_super_admin() OR EXISTS (
    SELECT 1
    FROM gym_user_access
    WHERE user_id = auth.uid()
      AND organization_id = p_org_id
      AND role = 'organization_owner'
      AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION gym_has_branch_access(p_org_id UUID, p_branch_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT gym_is_org_owner(p_org_id) OR EXISTS (
    SELECT 1
    FROM gym_user_access
    WHERE user_id = auth.uid()
      AND organization_id = p_org_id
      AND (branch_id IS NULL OR branch_id = p_branch_id)
      AND status = 'active'
  );
$$;

-- ----------------------------------------------------------------------------
-- 2. Enable RLS on all gym_* tables
-- ----------------------------------------------------------------------------
ALTER TABLE gym_organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_organization_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_user_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_registration_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_public_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_audit_logs ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 3. Policies
-- ----------------------------------------------------------------------------

-- Organizations: Super Admin can manage all; org members can read their own
CREATE POLICY gym_org_select ON gym_organizations
  FOR SELECT USING (gym_has_org_access(id));
CREATE POLICY gym_org_insert ON gym_organizations
  FOR INSERT WITH CHECK (gym_is_super_admin());
CREATE POLICY gym_org_update ON gym_organizations
  FOR UPDATE USING (gym_is_org_owner(id)) WITH CHECK (gym_is_org_owner(id));

-- Organization Settings
CREATE POLICY gym_org_settings_select ON gym_organization_settings
  FOR SELECT USING (gym_has_org_access(organization_id));
CREATE POLICY gym_org_settings_write ON gym_organization_settings
  FOR ALL USING (gym_is_org_owner(organization_id)) WITH CHECK (gym_is_org_owner(organization_id));

-- Branches
CREATE POLICY gym_branches_select ON gym_branches
  FOR SELECT USING (gym_has_branch_access(organization_id, id));
CREATE POLICY gym_branches_write ON gym_branches
  FOR ALL USING (gym_is_org_owner(organization_id)) WITH CHECK (gym_is_org_owner(organization_id));

-- User Access: users can read their own rows; owners/super admins manage org access
CREATE POLICY gym_user_access_select ON gym_user_access
  FOR SELECT USING (user_id = auth.uid() OR gym_is_org_owner(organization_id));
CREATE POLICY gym_user_access_write ON gym_user_access
  FOR ALL USING (gym_is_org_owner(organization_id)) WITH CHECK (gym_is_org_owner(organization_id));

-- Staff
CREATE POLICY gym_staff_select ON gym_staff
  FOR SELECT USING (
    branch_id IS NULL AND gym_has_org_access(organization_id)
    OR branch_id IS NOT NULL AND gym_has_branch_access(organization_id, branch_id)
  );
CREATE POLICY gym_staff_write ON gym_staff
  FOR ALL USING (gym_is_org_owner(organization_id)) WITH CHECK (gym_is_org_owner(organization_id));

-- Members (branch-isolated)
CREATE POLICY gym_members_select ON gym_members
  FOR SELECT USING (gym_has_branch_access(organization_id, branch_id));
CREATE POLICY gym_members_insert ON gym_members
  FOR INSERT WITH CHECK (gym_has_branch_access(organization_id, branch_id));
CREATE POLICY gym_members_update ON gym_members
  FOR UPDATE USING (gym_has_branch_access(organization_id, branch_id))
  WITH CHECK (gym_has_branch_access(organization_id, branch_id));

-- Packages & Offers (org-level, optional branch restriction)
CREATE POLICY gym_packages_select ON gym_packages
  FOR SELECT USING (gym_has_org_access(organization_id));
CREATE POLICY gym_packages_write ON gym_packages
  FOR ALL USING (gym_is_org_owner(organization_id)) WITH CHECK (gym_is_org_owner(organization_id));

CREATE POLICY gym_offers_select ON gym_offers
  FOR SELECT USING (gym_has_org_access(organization_id));
CREATE POLICY gym_offers_write ON gym_offers
  FOR ALL USING (gym_is_org_owner(organization_id)) WITH CHECK (gym_is_org_owner(organization_id));

-- Memberships, Payments, Allocations, Attendance, Expenses, Enquiries (branch-isolated)
CREATE POLICY gym_memberships_all ON gym_memberships
  FOR ALL USING (gym_has_branch_access(organization_id, branch_id))
  WITH CHECK (gym_has_branch_access(organization_id, branch_id));

CREATE POLICY gym_payments_all ON gym_payments
  FOR ALL USING (gym_has_branch_access(organization_id, branch_id))
  WITH CHECK (gym_has_branch_access(organization_id, branch_id));

CREATE POLICY gym_payment_allocations_all ON gym_payment_allocations
  FOR ALL USING (gym_has_branch_access(organization_id, branch_id))
  WITH CHECK (gym_has_branch_access(organization_id, branch_id));

CREATE POLICY gym_attendance_all ON gym_attendance
  FOR ALL USING (gym_has_branch_access(organization_id, branch_id))
  WITH CHECK (gym_has_branch_access(organization_id, branch_id));

CREATE POLICY gym_expenses_all ON gym_expenses
  FOR ALL USING (gym_has_branch_access(organization_id, branch_id))
  WITH CHECK (gym_has_branch_access(organization_id, branch_id));

CREATE POLICY gym_enquiries_all ON gym_enquiries
  FOR ALL USING (gym_has_branch_access(organization_id, branch_id))
  WITH CHECK (gym_has_branch_access(organization_id, branch_id));

-- Registration Links & Public Registrations (admin read/write; public uses SECURITY DEFINER RPC)
CREATE POLICY gym_reg_links_all ON gym_registration_links
  FOR ALL USING (gym_has_branch_access(organization_id, branch_id))
  WITH CHECK (gym_has_branch_access(organization_id, branch_id));

CREATE POLICY gym_public_reg_all ON gym_public_registrations
  FOR ALL USING (gym_has_branch_access(organization_id, branch_id))
  WITH CHECK (gym_has_branch_access(organization_id, branch_id));

-- Audit Logs (append-only for org members, read by org owners/super admins)
CREATE POLICY gym_audit_select ON gym_audit_logs
  FOR SELECT USING (gym_is_org_owner(organization_id));
CREATE POLICY gym_audit_insert ON gym_audit_logs
  FOR INSERT WITH CHECK (gym_has_org_access(organization_id));
