-- ============================================================================
-- GymFlow Pro: 004_gym_super_admin.sql
-- Additive Super Admin RLS hardening (no APR tables modified)
-- ============================================================================

-- 1. Prevent Organization Owners from assigning platform_super_admin
DROP POLICY IF EXISTS gym_user_access_write ON gym_user_access;
CREATE POLICY gym_user_access_write ON gym_user_access
  FOR ALL
  USING (gym_is_org_owner(organization_id))
  WITH CHECK (
    gym_is_org_owner(organization_id)
    AND (role <> 'platform_super_admin' OR gym_is_super_admin())
  );

-- 2. Allow Platform Super Admin to update/suspend/reactivate any organization
DROP POLICY IF EXISTS gym_org_update ON gym_organizations;
CREATE POLICY gym_org_update ON gym_organizations
  FOR UPDATE
  USING (gym_is_super_admin() OR gym_is_org_owner(id))
  WITH CHECK (gym_is_super_admin() OR gym_is_org_owner(id));
