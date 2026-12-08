-- 008_multi_tenant_organizations_rls.sql
-- Multi-Organization & Multi-Branch SaaS Architecture
-- Preserves all existing data safely and upgrades RBAC, tenant tables, RLS, and anti-tampering triggers.

-- 1. Expand organizations table with full business & branding profile
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS state TEXT,
  ADD COLUMN IF NOT EXISTS country TEXT NOT NULL DEFAULT 'India',
  ADD COLUMN IF NOT EXISTS pin_code TEXT,
  ADD COLUMN IF NOT EXISTS website TEXT,
  ADD COLUMN IF NOT EXISTS gst_number TEXT;

-- 2. Organization Settings table
CREATE TABLE IF NOT EXISTS public.organization_settings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
  branding_primary_color TEXT,
  receipt_footer TEXT,
  allow_cross_branch_checkin BOOLEAN NOT NULL DEFAULT FALSE,
  auto_generate_branch_code BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Organization Members (links users to authorized organizations & roles)
CREATE TABLE IF NOT EXISTS public.organization_members (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id),
  is_owner BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(organization_id, user_id)
);

-- 4. User Branch Assignments (multi-branch staff access)
CREATE TABLE IF NOT EXISTS public.user_branch_assignments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, branch_id)
);

CREATE INDEX IF NOT EXISTS idx_org_members_user ON public.organization_members(user_id, status);
CREATE INDEX IF NOT EXISTS idx_org_members_org ON public.organization_members(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_uba_user_branch ON public.user_branch_assignments(user_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_uba_org ON public.user_branch_assignments(organization_id);

-- 5. Seed SaaS Permissions & Roles safely (preserving existing roles)
INSERT INTO public.permissions (module, action, description) VALUES
  ('organizations', 'view', 'View organization settings and profile'),
  ('organizations', 'manage', 'Create and manage organizations and branding')
ON CONFLICT (module, action) DO NOTHING;

INSERT INTO public.roles (id, organization_id, name, slug, description, is_system) VALUES
  ('00000000-0000-0000-0000-000000000008', NULL, 'Platform Super Admin', 'platform_super_admin', 'Platform-wide access across authorized organizations', TRUE),
  ('00000000-0000-0000-0000-000000000009', NULL, 'Organization Owner', 'organization_owner', 'Full owner access across all branches in their organization', TRUE),
  ('00000000-0000-0000-0000-000000000010', NULL, 'Organization Admin', 'organization_admin', 'Administrative access across organization branches', TRUE)
ON CONFLICT DO NOTHING;

-- Grant full organization permissions to platform_super_admin, organization_owner, and organization_admin
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.slug IN ('platform_super_admin', 'organization_owner')
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000010', id FROM public.permissions
WHERE module IN (
  'dashboard', 'organizations', 'branches', 'members', 'memberships',
  'packages', 'offers', 'payments', 'revenue_reports', 'expenses',
  'profit_reports', 'attendance', 'enquiries', 'staff', 'user_accounts', 'settings'
)
ON CONFLICT DO NOTHING;

-- Ensure admin & branch_manager & trainer permissions are complete
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000002', id FROM public.permissions
WHERE module IN (
  'dashboard', 'organizations', 'branches', 'members', 'memberships',
  'packages', 'offers', 'payments', 'revenue_reports', 'expenses',
  'profit_reports', 'attendance', 'enquiries', 'staff', 'user_accounts', 'settings'
)
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000003', id FROM public.permissions
WHERE (module = 'dashboard' AND action = 'view')
   OR (module = 'branches' AND action = 'view')
   OR (module = 'members' AND action IN ('view', 'create', 'edit'))
   OR (module = 'memberships' AND action IN ('view', 'create', 'edit'))
   OR (module = 'packages' AND action = 'view')
   OR (module = 'offers' AND action = 'view')
   OR (module = 'payments' AND action IN ('view', 'create'))
   OR (module = 'revenue_reports' AND action = 'view')
   OR (module = 'expenses' AND action IN ('view', 'create'))
   OR (module = 'attendance' AND action IN ('view', 'create'))
   OR (module = 'enquiries' AND action IN ('view', 'create', 'edit'))
   OR (module = 'staff' AND action = 'view')
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000006', id FROM public.permissions
WHERE (module = 'dashboard' AND action = 'view')
   OR (module = 'members' AND action = 'view')
   OR (module = 'memberships' AND action = 'view')
   OR (module = 'attendance' AND action = 'view')
ON CONFLICT DO NOTHING;

-- 6. Safe Migration / Backfill of existing data (never deletes or resets existing rows)
INSERT INTO public.organization_settings (organization_id)
SELECT id FROM public.organizations
ON CONFLICT (organization_id) DO NOTHING;

INSERT INTO public.organization_members (organization_id, user_id, role_id, is_owner, status)
SELECT
  p.organization_id,
  p.id,
  p.role_id,
  (r.slug IN ('super_admin', 'organization_owner', 'platform_super_admin')),
  p.status
FROM public.profiles p
JOIN public.roles r ON r.id = p.role_id
ON CONFLICT (organization_id, user_id) DO NOTHING;

-- Backfill branch assignments from legacy user_branch_access and profiles.default_branch_id
INSERT INTO public.user_branch_assignments (organization_id, user_id, branch_id, is_default)
SELECT
  b.organization_id,
  uba.user_id,
  uba.branch_id,
  (p.default_branch_id = uba.branch_id)
FROM public.user_branch_access uba
JOIN public.branches b ON b.id = uba.branch_id
JOIN public.profiles p ON p.id = uba.user_id
ON CONFLICT (user_id, branch_id) DO NOTHING;

INSERT INTO public.user_branch_assignments (organization_id, user_id, branch_id, is_default)
SELECT
  b.organization_id,
  p.id,
  p.default_branch_id,
  TRUE
FROM public.profiles p
JOIN public.branches b ON b.id = p.default_branch_id
WHERE p.default_branch_id IS NOT NULL
ON CONFLICT (user_id, branch_id) DO NOTHING;

-- 7. Auto-generate Branch Code helper & trigger
CREATE OR REPLACE FUNCTION public.generate_branch_code(p_org_id UUID, p_branch_name TEXT)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  v_prefix TEXT;
  v_seq INTEGER;
  v_candidate TEXT;
BEGIN
  v_prefix := UPPER(REGEXP_REPLACE(COALESCE(p_branch_name, 'BR'), '[^A-Za-z0-9]', '', 'g'));
  v_prefix := SUBSTRING(v_prefix FROM 1 FOR 3);
  IF LENGTH(v_prefix) < 2 THEN
    v_prefix := 'BRN';
  END IF;

  SELECT COUNT(*) + 1 INTO v_seq FROM public.branches WHERE organization_id = p_org_id;
  LOOP
    v_candidate := v_prefix || '-' || LPAD(v_seq::TEXT, 2, '0');
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.branches WHERE organization_id = p_org_id AND code = v_candidate
    );
    v_seq := v_seq + 1;
  END LOOP;

  RETURN v_candidate;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_auto_branch_code()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.code IS NULL OR TRIM(NEW.code) = '' THEN
    NEW.code := public.generate_branch_code(NEW.organization_id, NEW.name);
  ELSE
    NEW.code := UPPER(TRIM(NEW.code));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_branches_auto_code ON public.branches;
CREATE TRIGGER trg_branches_auto_code
  BEFORE INSERT ON public.branches
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_auto_branch_code();

-- 8. Upgraded Security / RBAC / Tenant Isolation Helper Functions
CREATE OR REPLACE FUNCTION public.get_user_role_slug()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.slug
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = auth.uid() AND p.status = 'active'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_platform_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    JOIN public.roles r ON p.role_id = r.id
    WHERE p.id = auth.uid()
      AND p.status = 'active'
      AND r.slug IN ('platform_super_admin', 'super_admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_platform_super_admin();
$$;

CREATE OR REPLACE FUNCTION public.has_org_access(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_org_id IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.status = 'active' AND p.organization_id = p_org_id
    )
    OR EXISTS (
      SELECT 1 FROM public.organization_members om
      WHERE om.user_id = auth.uid() AND om.organization_id = p_org_id AND om.status = 'active'
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_org_owner_or_admin(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_org_access(p_org_id) AND (
    public.get_user_role_slug() IN (
      'platform_super_admin', 'super_admin', 'organization_owner', 'organization_admin', 'admin'
    )
    OR EXISTS (
      SELECT 1 FROM public.organization_members om
      WHERE om.user_id = auth.uid() AND om.organization_id = p_org_id AND om.is_owner = TRUE AND om.status = 'active'
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.has_permission(p_module TEXT, p_action TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    JOIN public.roles r ON p.role_id = r.id
    LEFT JOIN public.role_permissions rp ON rp.role_id = r.id
    LEFT JOIN public.permissions perm ON perm.id = rp.permission_id
    WHERE p.id = auth.uid()
      AND p.status = 'active'
      AND (
        r.slug IN ('platform_super_admin', 'super_admin', 'organization_owner')
        OR (perm.module = p_module AND (perm.action = p_action OR perm.action = 'manage'))
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.has_branch_access(p_branch_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.branches b
    JOIN public.profiles p ON p.id = auth.uid()
    JOIN public.roles r ON r.id = p.role_id
    WHERE b.id = p_branch_id
      AND p.status = 'active'
      AND public.has_org_access(b.organization_id)
      AND (
        r.slug IN ('platform_super_admin', 'super_admin', 'organization_owner', 'organization_admin', 'admin')
        OR EXISTS (
          SELECT 1 FROM public.organization_members om
          WHERE om.user_id = auth.uid() AND om.organization_id = b.organization_id AND om.is_owner = TRUE AND om.status = 'active'
        )
        OR EXISTS (
          SELECT 1 FROM public.user_branch_assignments uba
          WHERE uba.user_id = auth.uid() AND uba.branch_id = p_branch_id
        )
        OR (
          NOT EXISTS (SELECT 1 FROM public.user_branch_assignments uba_any WHERE uba_any.user_id = auth.uid())
          AND (
            p.default_branch_id = p_branch_id
            OR EXISTS (SELECT 1 FROM public.user_branch_access uba_legacy WHERE uba_legacy.user_id = auth.uid() AND uba_legacy.branch_id = p_branch_id)
          )
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_assigned_trainer_for_member(p_assigned_trainer_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN public.get_user_role_slug() = 'trainer' THEN
      p_assigned_trainer_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.trainers t
        WHERE t.id = p_assigned_trainer_id AND t.profile_id = auth.uid()
      )
    ELSE TRUE
  END;
$$;

-- 9. Anti-Tampering Trigger: Prevent changing organization_id or reassigning to unauthorized branch_id
CREATE OR REPLACE FUNCTION public.prevent_tenant_reassignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW; -- Allow migrations / service role
  END IF;

  IF NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
    RAISE EXCEPTION 'Security violation: organization_id cannot be changed';
  END IF;

  IF TG_TABLE_NAME IN ('payments', 'expenses', 'memberships') THEN
    IF NEW.branch_id IS DISTINCT FROM OLD.branch_id THEN
      RAISE EXCEPTION 'Security violation: branch_id cannot be changed on financial/membership records';
    END IF;
  ELSIF TG_TABLE_NAME <> 'branches' AND TG_TABLE_NAME <> 'organization_settings' THEN
    IF NEW.branch_id IS DISTINCT FROM OLD.branch_id AND NOT public.has_branch_access(NEW.branch_id) THEN
      RAISE EXCEPTION 'Security violation: no access to target branch_id';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'members', 'memberships', 'payments', 'expenses', 'attendance',
    'enquiries', 'staff', 'trainers', 'branches'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_prevent_tenant_reassignment ON public.%I', tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_prevent_tenant_reassignment BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.prevent_tenant_reassignment()',
      tbl
    );
  END LOOP;
END $$;

-- 10. Enable RLS & Enforce Strict Policies on New & Existing Tables
ALTER TABLE public.organization_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_branch_assignments ENABLE ROW LEVEL SECURITY;

-- Organizations
DROP POLICY IF EXISTS "org_select" ON public.organizations;
DROP POLICY IF EXISTS "org_update" ON public.organizations;
DROP POLICY IF EXISTS "org_insert" ON public.organizations;
CREATE POLICY "org_select" ON public.organizations FOR SELECT USING (
  public.has_org_access(id)
);
CREATE POLICY "org_insert" ON public.organizations FOR INSERT WITH CHECK (
  public.is_platform_super_admin()
);
CREATE POLICY "org_update" ON public.organizations FOR UPDATE USING (
  public.is_org_owner_or_admin(id) AND public.has_permission('organizations', 'manage')
) WITH CHECK (
  public.is_org_owner_or_admin(id)
);

-- Organization Settings
DROP POLICY IF EXISTS "org_settings_select" ON public.organization_settings;
DROP POLICY IF EXISTS "org_settings_manage" ON public.organization_settings;
CREATE POLICY "org_settings_select" ON public.organization_settings FOR SELECT USING (
  public.has_org_access(organization_id)
);
CREATE POLICY "org_settings_manage" ON public.organization_settings FOR ALL USING (
  public.is_org_owner_or_admin(organization_id)
) WITH CHECK (
  public.is_org_owner_or_admin(organization_id)
);

-- Organization Members
DROP POLICY IF EXISTS "org_members_select" ON public.organization_members;
DROP POLICY IF EXISTS "org_members_manage" ON public.organization_members;
CREATE POLICY "org_members_select" ON public.organization_members FOR SELECT USING (
  user_id = auth.uid()
  OR (public.has_org_access(organization_id) AND public.has_permission('user_accounts', 'view'))
);
CREATE POLICY "org_members_manage" ON public.organization_members FOR ALL USING (
  public.is_org_owner_or_admin(organization_id) AND public.has_permission('user_accounts', 'manage')
) WITH CHECK (
  public.is_org_owner_or_admin(organization_id)
);

-- User Branch Assignments
DROP POLICY IF EXISTS "uba_assign_select" ON public.user_branch_assignments;
DROP POLICY IF EXISTS "uba_assign_manage" ON public.user_branch_assignments;
CREATE POLICY "uba_assign_select" ON public.user_branch_assignments FOR SELECT USING (
  user_id = auth.uid()
  OR (public.has_org_access(organization_id) AND public.has_permission('user_accounts', 'view'))
);
CREATE POLICY "uba_assign_manage" ON public.user_branch_assignments FOR ALL USING (
  public.is_org_owner_or_admin(organization_id) AND public.has_permission('user_accounts', 'manage')
) WITH CHECK (
  public.is_org_owner_or_admin(organization_id)
);

-- Branches (Owners/Admins see & manage all org branches; branch staff see only assigned branches)
DROP POLICY IF EXISTS "branches_select" ON public.branches;
DROP POLICY IF EXISTS "branches_insert" ON public.branches;
DROP POLICY IF EXISTS "branches_update" ON public.branches;
CREATE POLICY "branches_select" ON public.branches FOR SELECT USING (
  public.has_org_access(organization_id) AND public.has_branch_access(id)
);
CREATE POLICY "branches_insert" ON public.branches FOR INSERT WITH CHECK (
  public.has_org_access(organization_id) AND public.has_permission('branches', 'create')
);
CREATE POLICY "branches_update" ON public.branches FOR UPDATE USING (
  public.has_org_access(organization_id) AND public.has_permission('branches', 'edit')
) WITH CHECK (
  public.has_org_access(organization_id)
);

-- Profiles
DROP POLICY IF EXISTS "profiles_select" ON public.profiles;
DROP POLICY IF EXISTS "profiles_insert" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_admin" ON public.profiles;
CREATE POLICY "profiles_select" ON public.profiles FOR SELECT USING (
  id = auth.uid()
  OR (public.has_org_access(organization_id) AND public.has_permission('user_accounts', 'view'))
);
CREATE POLICY "profiles_insert" ON public.profiles FOR INSERT WITH CHECK (
  public.has_org_access(organization_id) AND public.has_permission('user_accounts', 'create')
);
CREATE POLICY "profiles_update_admin" ON public.profiles FOR UPDATE USING (
  public.has_org_access(organization_id) AND public.has_permission('user_accounts', 'edit')
) WITH CHECK (
  public.has_org_access(organization_id)
);

-- Members (enforce org, branch, and trainer assignment isolation)
DROP POLICY IF EXISTS "members_select" ON public.members;
DROP POLICY IF EXISTS "members_insert" ON public.members;
DROP POLICY IF EXISTS "members_update" ON public.members;
CREATE POLICY "members_select" ON public.members FOR SELECT USING (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('members', 'view')
  AND public.is_assigned_trainer_for_member(assigned_trainer_id)
);
CREATE POLICY "members_insert" ON public.members FOR INSERT WITH CHECK (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('members', 'create')
);
CREATE POLICY "members_update" ON public.members FOR UPDATE USING (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('members', 'edit')
) WITH CHECK (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
);

-- Membership Plans & Offers
DROP POLICY IF EXISTS "plans_select" ON public.membership_plans;
DROP POLICY IF EXISTS "plans_manage" ON public.membership_plans;
CREATE POLICY "plans_select" ON public.membership_plans FOR SELECT USING (
  public.has_org_access(organization_id)
  AND (branch_id IS NULL OR public.has_branch_access(branch_id))
);
CREATE POLICY "plans_manage" ON public.membership_plans FOR ALL USING (
  public.has_org_access(organization_id) AND public.has_permission('packages', 'manage')
) WITH CHECK (
  public.has_org_access(organization_id)
  AND (branch_id IS NULL OR public.has_branch_access(branch_id))
);

DROP POLICY IF EXISTS "offers_select" ON public.offers;
DROP POLICY IF EXISTS "offers_manage" ON public.offers;
CREATE POLICY "offers_select" ON public.offers FOR SELECT USING (
  public.has_org_access(organization_id)
  AND (branch_id IS NULL OR public.has_branch_access(branch_id))
);
CREATE POLICY "offers_manage" ON public.offers FOR ALL USING (
  public.has_org_access(organization_id) AND public.has_permission('offers', 'manage')
) WITH CHECK (
  public.has_org_access(organization_id)
  AND (branch_id IS NULL OR public.has_branch_access(branch_id))
);

-- Memberships & Transactions
DROP POLICY IF EXISTS "memberships_select" ON public.memberships;
DROP POLICY IF EXISTS "memberships_insert" ON public.memberships;
DROP POLICY IF EXISTS "memberships_update" ON public.memberships;
CREATE POLICY "memberships_select" ON public.memberships FOR SELECT USING (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('memberships', 'view')
);
CREATE POLICY "memberships_insert" ON public.memberships FOR INSERT WITH CHECK (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('memberships', 'create')
);
CREATE POLICY "memberships_update" ON public.memberships FOR UPDATE USING (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('memberships', 'edit')
) WITH CHECK (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
);

-- Payments & Allocations (strict branch & org isolation)
DROP POLICY IF EXISTS "payments_select" ON public.payments;
DROP POLICY IF EXISTS "payments_insert" ON public.payments;
CREATE POLICY "payments_select" ON public.payments FOR SELECT USING (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('payments', 'view')
);
CREATE POLICY "payments_insert" ON public.payments FOR INSERT WITH CHECK (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('payments', 'create')
);

DROP POLICY IF EXISTS "pa_select" ON public.payment_allocations;
DROP POLICY IF EXISTS "pa_insert" ON public.payment_allocations;
CREATE POLICY "pa_select" ON public.payment_allocations FOR SELECT USING (
  public.has_org_access(organization_id)
  AND public.has_permission('payments', 'view')
  AND EXISTS (
    SELECT 1 FROM public.payments p
    WHERE p.id = payment_id AND public.has_branch_access(p.branch_id)
  )
);
CREATE POLICY "pa_insert" ON public.payment_allocations FOR INSERT WITH CHECK (
  public.has_org_access(organization_id)
  AND public.has_permission('payments', 'create')
);

-- Attendance, Expenses, Enquiries, Trainers, Staff
DROP POLICY IF EXISTS "attendance_select" ON public.attendance;
DROP POLICY IF EXISTS "attendance_insert" ON public.attendance;
DROP POLICY IF EXISTS "attendance_update" ON public.attendance;
CREATE POLICY "attendance_select" ON public.attendance FOR SELECT USING (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('attendance', 'view')
);
CREATE POLICY "attendance_insert" ON public.attendance FOR INSERT WITH CHECK (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('attendance', 'create')
);
CREATE POLICY "attendance_update" ON public.attendance FOR UPDATE USING (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('attendance', 'create')
);

DROP POLICY IF EXISTS "expenses_select" ON public.expenses;
DROP POLICY IF EXISTS "expenses_insert" ON public.expenses;
DROP POLICY IF EXISTS "expenses_update" ON public.expenses;
CREATE POLICY "expenses_select" ON public.expenses FOR SELECT USING (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('expenses', 'view')
);
CREATE POLICY "expenses_insert" ON public.expenses FOR INSERT WITH CHECK (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('expenses', 'create')
);
CREATE POLICY "expenses_update" ON public.expenses FOR UPDATE USING (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('expenses', 'edit')
);

DROP POLICY IF EXISTS "enquiries_select" ON public.enquiries;
DROP POLICY IF EXISTS "enquiries_insert" ON public.enquiries;
DROP POLICY IF EXISTS "enquiries_update" ON public.enquiries;
CREATE POLICY "enquiries_select" ON public.enquiries FOR SELECT USING (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('enquiries', 'view')
);
CREATE POLICY "enquiries_insert" ON public.enquiries FOR INSERT WITH CHECK (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('enquiries', 'create')
);
CREATE POLICY "enquiries_update" ON public.enquiries FOR UPDATE USING (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('enquiries', 'edit')
);

DROP POLICY IF EXISTS "trainers_select" ON public.trainers;
DROP POLICY IF EXISTS "trainers_insert" ON public.trainers;
DROP POLICY IF EXISTS "trainers_update" ON public.trainers;
CREATE POLICY "trainers_select" ON public.trainers FOR SELECT USING (
  public.has_org_access(organization_id) AND public.has_branch_access(branch_id)
);
CREATE POLICY "trainers_insert" ON public.trainers FOR INSERT WITH CHECK (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('staff', 'manage')
);
CREATE POLICY "trainers_update" ON public.trainers FOR UPDATE USING (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('staff', 'manage')
);

DROP POLICY IF EXISTS "staff_select" ON public.staff;
DROP POLICY IF EXISTS "staff_insert" ON public.staff;
DROP POLICY IF EXISTS "staff_update" ON public.staff;
CREATE POLICY "staff_select" ON public.staff FOR SELECT USING (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('staff', 'view')
);
CREATE POLICY "staff_insert" ON public.staff FOR INSERT WITH CHECK (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('staff', 'manage')
);
CREATE POLICY "staff_update" ON public.staff FOR UPDATE USING (
  public.has_org_access(organization_id)
  AND public.has_branch_access(branch_id)
  AND public.has_permission('staff', 'manage')
);

-- Audit Logs (org-scoped, branch-filtered if branch_id present)
DROP POLICY IF EXISTS "audit_logs_select" ON public.audit_logs;
DROP POLICY IF EXISTS "audit_logs_insert" ON public.audit_logs;
CREATE POLICY "audit_logs_select" ON public.audit_logs FOR SELECT USING (
  public.has_org_access(organization_id)
  AND public.has_permission('settings', 'view')
  AND (branch_id IS NULL OR public.has_branch_access(branch_id))
);
CREATE POLICY "audit_logs_insert" ON public.audit_logs FOR INSERT WITH CHECK (
  public.has_org_access(organization_id) AND auth.uid() IS NOT NULL
);

-- 11. SaaS RPCs: Organization Creation, Organization Settings Update, Branch Assignment
CREATE OR REPLACE FUNCTION public.create_organization_with_setup(
  p_name TEXT,
  p_phone TEXT DEFAULT NULL,
  p_email TEXT DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL,
  p_state TEXT DEFAULT NULL,
  p_country TEXT DEFAULT 'India',
  p_pin_code TEXT DEFAULT NULL,
  p_website TEXT DEFAULT NULL,
  p_gst_number TEXT DEFAULT NULL,
  p_logo_url TEXT DEFAULT NULL,
  p_initial_branch_name TEXT DEFAULT 'Main Branch'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org_id UUID;
  v_branch_id UUID;
  v_slug TEXT;
  v_owner_role_id UUID;
BEGIN
  IF NOT public.is_platform_super_admin() THEN
    RAISE EXCEPTION 'Permission denied: only Platform Super Admin can create organizations';
  END IF;

  IF COALESCE(TRIM(p_name), '') = '' THEN
    RAISE EXCEPTION 'Organization name is required';
  END IF;

  v_slug := LOWER(REGEXP_REPLACE(TRIM(p_name), '[^a-zA-Z0-9]+', '-', 'g')) || '-' ||
    SUBSTRING(REPLACE(uuid_generate_v4()::TEXT, '-', ''), 1, 4);

  INSERT INTO public.organizations (
    name, slug, logo_url, phone, email, address, city, state, country, pin_code, website, gst_number, status
  ) VALUES (
    TRIM(p_name), v_slug, p_logo_url, p_phone, p_email, p_address, p_city, p_state,
    COALESCE(NULLIF(TRIM(p_country), ''), 'India'), p_pin_code, p_website, p_gst_number, 'active'
  )
  RETURNING id INTO v_org_id;

  INSERT INTO public.organization_settings (organization_id)
  VALUES (v_org_id);

  INSERT INTO public.branches (
    organization_id, name, address, city, state, pin_code, contact_number, email, opening_date, status
  ) VALUES (
    v_org_id,
    COALESCE(NULLIF(TRIM(p_initial_branch_name), ''), 'Main Branch'),
    p_address, p_city, p_state, p_pin_code, p_phone, p_email, CURRENT_DATE, 'active'
  )
  RETURNING id INTO v_branch_id;

  SELECT id INTO v_owner_role_id FROM public.roles WHERE slug = 'platform_super_admin' LIMIT 1;
  IF v_owner_role_id IS NULL THEN
    SELECT id INTO v_owner_role_id FROM public.roles WHERE slug = 'super_admin' LIMIT 1;
  END IF;

  IF auth.uid() IS NOT NULL AND v_owner_role_id IS NOT NULL THEN
    INSERT INTO public.organization_members (organization_id, user_id, role_id, is_owner, status)
    VALUES (v_org_id, auth.uid(), v_owner_role_id, TRUE, 'active')
    ON CONFLICT (organization_id, user_id) DO NOTHING;
  END IF;

  INSERT INTO public.audit_logs (organization_id, branch_id, user_id, action, module, record_id, new_values)
  VALUES (
    v_org_id, v_branch_id, auth.uid(), 'ORGANIZATION_CREATE', 'organizations', v_org_id,
    jsonb_build_object('name', TRIM(p_name), 'slug', v_slug)
  );

  RETURN jsonb_build_object('organization_id', v_org_id, 'branch_id', v_branch_id, 'slug', v_slug);
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_user_role_and_branches(
  p_organization_id UUID,
  p_user_id UUID,
  p_role_id UUID,
  p_branch_ids UUID[],
  p_default_branch_id UUID DEFAULT NULL,
  p_status TEXT DEFAULT 'active'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role_slug TEXT;
  v_caller_slug TEXT;
  v_default_branch UUID;
  v_branch_id UUID;
BEGIN
  IF NOT (public.is_org_owner_or_admin(p_organization_id) AND public.has_permission('user_accounts', 'manage')) THEN
    RAISE EXCEPTION 'Permission denied: cannot manage user accounts and branch assignments';
  END IF;

  SELECT slug INTO v_role_slug FROM public.roles WHERE id = p_role_id;
  IF v_role_slug IS NULL THEN
    RAISE EXCEPTION 'Invalid role selected';
  END IF;

  v_caller_slug := public.get_user_role_slug();
  IF v_role_slug IN ('platform_super_admin', 'super_admin') AND v_caller_slug NOT IN ('platform_super_admin', 'super_admin') THEN
    RAISE EXCEPTION 'Permission denied: only Platform Super Admin can assign Super Admin role';
  END IF;

  -- Verify all target branches belong to the organization
  IF p_branch_ids IS NOT NULL AND array_length(p_branch_ids, 1) > 0 THEN
    IF EXISTS (
      SELECT 1 FROM unnest(p_branch_ids) AS bid
      WHERE NOT EXISTS (
        SELECT 1 FROM public.branches b WHERE b.id = bid AND b.organization_id = p_organization_id
      )
    ) THEN
      RAISE EXCEPTION 'Security violation: one or more branches do not belong to this organization';
    END IF;
    v_default_branch := COALESCE(p_default_branch_id, p_branch_ids[1]);
  ELSE
    v_default_branch := p_default_branch_id;
  END IF;

  UPDATE public.profiles
  SET
    role_id = p_role_id,
    default_branch_id = v_default_branch,
    status = p_status,
    updated_at = NOW()
  WHERE id = p_user_id AND organization_id = p_organization_id;

  INSERT INTO public.organization_members (organization_id, user_id, role_id, is_owner, status)
  VALUES (
    p_organization_id, p_user_id, p_role_id,
    (v_role_slug IN ('organization_owner', 'super_admin', 'platform_super_admin')), p_status
  )
  ON CONFLICT (organization_id, user_id) DO UPDATE SET
    role_id = EXCLUDED.role_id,
    is_owner = EXCLUDED.is_owner,
    status = EXCLUDED.status,
    updated_at = NOW();

  -- Replace branch assignments cleanly inside transaction
  DELETE FROM public.user_branch_assignments
  WHERE user_id = p_user_id AND organization_id = p_organization_id;

  DELETE FROM public.user_branch_access
  WHERE user_id = p_user_id AND branch_id IN (
    SELECT id FROM public.branches WHERE organization_id = p_organization_id
  );

  IF p_branch_ids IS NOT NULL THEN
    FOREACH v_branch_id IN ARRAY p_branch_ids LOOP
      INSERT INTO public.user_branch_assignments (organization_id, user_id, branch_id, is_default)
      VALUES (p_organization_id, p_user_id, v_branch_id, (v_branch_id = v_default_branch))
      ON CONFLICT (user_id, branch_id) DO UPDATE SET is_default = EXCLUDED.is_default;

      INSERT INTO public.user_branch_access (user_id, branch_id)
      VALUES (p_user_id, v_branch_id)
      ON CONFLICT (user_id, branch_id) DO NOTHING;
    END LOOP;
  END IF;

  INSERT INTO public.audit_logs (organization_id, user_id, action, module, record_id, new_values)
  VALUES (
    p_organization_id, auth.uid(), 'USER_BRANCH_ASSIGNMENT', 'user_accounts', p_user_id,
    jsonb_build_object('role_slug', v_role_slug, 'branch_ids', p_branch_ids, 'status', p_status)
  );

  RETURN jsonb_build_object('user_id', p_user_id, 'role_slug', v_role_slug, 'branch_ids', p_branch_ids);
END;
$$;
