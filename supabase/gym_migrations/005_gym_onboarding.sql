-- ============================================================================
-- GymFlow Pro: 005_gym_onboarding.sql
-- Additive Gym Onboarding Applications table & RLS (no APR tables modified)
-- ============================================================================

CREATE TABLE IF NOT EXISTS gym_onboarding_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gym_name TEXT NOT NULL,
  owner_full_name TEXT NOT NULL,
  owner_email TEXT NOT NULL,
  phone TEXT NOT NULL,
  address TEXT,
  city TEXT,
  state TEXT,
  country TEXT DEFAULT 'India',
  requested_branch_name TEXT NOT NULL DEFAULT 'Main Branch',
  status gym_registration_status NOT NULL DEFAULT 'pending',
  review_note TEXT,
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  organization_id UUID REFERENCES gym_organizations(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE gym_onboarding_applications ENABLE ROW LEVEL SECURITY;

-- Public can submit a pending onboarding application
CREATE POLICY gym_onboarding_insert ON gym_onboarding_applications
  FOR INSERT WITH CHECK (status = 'pending');

-- Only Platform Super Admin can view and review onboarding applications
CREATE POLICY gym_onboarding_super_admin_all ON gym_onboarding_applications
  FOR ALL USING (gym_is_super_admin()) WITH CHECK (gym_is_super_admin());
