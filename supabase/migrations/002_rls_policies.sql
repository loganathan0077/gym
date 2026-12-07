-- Gym Management System (GMS) - Row Level Security (RLS) Policies
-- Helper functions for RBAC and Organization/Branch Isolation

CREATE OR REPLACE FUNCTION public.get_user_org_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT organization_id FROM public.profiles WHERE id = auth.uid() AND status = 'active' LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    JOIN public.roles r ON p.role_id = r.id
    WHERE p.id = auth.uid() AND p.status = 'active' AND r.slug = 'super_admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_permission(p_module TEXT, p_action TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    JOIN public.roles r ON p.role_id = r.id
    LEFT JOIN public.role_permissions rp ON rp.role_id = r.id
    LEFT JOIN public.permissions perm ON perm.id = rp.permission_id
    WHERE p.id = auth.uid()
      AND p.status = 'active'
      AND (
        r.slug = 'super_admin'
        OR (perm.module = p_module AND (perm.action = p_action OR perm.action = 'manage'))
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.has_branch_access(p_branch_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    JOIN public.roles r ON p.role_id = r.id
    WHERE p.id = auth.uid()
      AND p.status = 'active'
      AND (
        r.slug IN ('super_admin', 'admin', 'accountant')
        OR p.default_branch_id = p_branch_id
        OR EXISTS (
          SELECT 1 FROM public.user_branch_access uba
          WHERE uba.user_id = auth.uid() AND uba.branch_id = p_branch_id
        )
      )
  );
$$;

-- Enable RLS on all 26 tables
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_branch_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE members ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE trainers ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE member_freezes ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership_cancellations ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE gym_settings ENABLE ROW LEVEL SECURITY;

-- Organizations
CREATE POLICY "org_select" ON organizations FOR SELECT USING (id = public.get_user_org_id());
CREATE POLICY "org_update" ON organizations FOR UPDATE USING (id = public.get_user_org_id() AND public.is_super_admin());

-- Branches
CREATE POLICY "branches_select" ON branches FOR SELECT USING (organization_id = public.get_user_org_id() AND public.has_branch_access(id));
CREATE POLICY "branches_insert" ON branches FOR INSERT WITH CHECK (organization_id = public.get_user_org_id() AND public.has_permission('branches', 'create'));
CREATE POLICY "branches_update" ON branches FOR UPDATE USING (organization_id = public.get_user_org_id() AND public.has_permission('branches', 'edit'));

-- Profiles (Users can view own profile or if they have user_accounts.view; cannot self-escalate role)
CREATE POLICY "profiles_select" ON profiles FOR SELECT USING (
  organization_id = public.get_user_org_id() AND (id = auth.uid() OR public.has_permission('user_accounts', 'view'))
);
CREATE POLICY "profiles_insert" ON profiles FOR INSERT WITH CHECK (
  organization_id = public.get_user_org_id() AND public.has_permission('user_accounts', 'create')
);
CREATE POLICY "profiles_update_admin" ON profiles FOR UPDATE USING (
  organization_id = public.get_user_org_id() AND public.has_permission('user_accounts', 'edit')
);

-- Roles & Permissions
CREATE POLICY "roles_select" ON roles FOR SELECT USING (organization_id IS NULL OR organization_id = public.get_user_org_id());
CREATE POLICY "roles_manage" ON roles FOR ALL USING (organization_id = public.get_user_org_id() AND public.has_permission('user_accounts', 'manage'));
CREATE POLICY "permissions_select" ON permissions FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "role_permissions_select" ON role_permissions FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "role_permissions_manage" ON role_permissions FOR ALL USING (public.has_permission('user_accounts', 'manage'));

-- User Branch Access
CREATE POLICY "uba_select" ON user_branch_access FOR SELECT USING (user_id = auth.uid() OR public.has_permission('user_accounts', 'view'));
CREATE POLICY "uba_manage" ON user_branch_access FOR ALL USING (public.has_permission('user_accounts', 'manage'));

-- Members
CREATE POLICY "members_select" ON members FOR SELECT USING (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('members', 'view')
);
CREATE POLICY "members_insert" ON members FOR INSERT WITH CHECK (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('members', 'create')
);
CREATE POLICY "members_update" ON members FOR UPDATE USING (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('members', 'edit')
);

-- Membership Plans (Packages)
CREATE POLICY "plans_select" ON membership_plans FOR SELECT USING (
  organization_id = public.get_user_org_id() AND (branch_id IS NULL OR public.has_branch_access(branch_id))
);
CREATE POLICY "plans_manage" ON membership_plans FOR ALL USING (
  organization_id = public.get_user_org_id() AND public.has_permission('packages', 'manage')
);

-- Offers
CREATE POLICY "offers_select" ON offers FOR SELECT USING (
  organization_id = public.get_user_org_id() AND (branch_id IS NULL OR public.has_branch_access(branch_id))
);
CREATE POLICY "offers_manage" ON offers FOR ALL USING (
  organization_id = public.get_user_org_id() AND public.has_permission('offers', 'manage')
);

-- Memberships & Transactions
CREATE POLICY "memberships_select" ON memberships FOR SELECT USING (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('memberships', 'view')
);
CREATE POLICY "memberships_insert" ON memberships FOR INSERT WITH CHECK (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('memberships', 'create')
);
CREATE POLICY "memberships_update" ON memberships FOR UPDATE USING (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('memberships', 'edit')
);

CREATE POLICY "mt_select" ON membership_transactions FOR SELECT USING (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('memberships', 'view')
);
CREATE POLICY "mt_insert" ON membership_transactions FOR INSERT WITH CHECK (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('memberships', 'create')
);

-- Payments (Receptionist can create & view individual transactions if permitted, but NOT revenue_reports)
CREATE POLICY "payments_select" ON payments FOR SELECT USING (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('payments', 'view')
);
CREATE POLICY "payments_insert" ON payments FOR INSERT WITH CHECK (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('payments', 'create')
);

-- Payment Refunds
CREATE POLICY "refunds_select" ON payment_refunds FOR SELECT USING (
  organization_id = public.get_user_org_id() AND public.has_permission('payments', 'view')
);
CREATE POLICY "refunds_insert" ON payment_refunds FOR INSERT WITH CHECK (
  organization_id = public.get_user_org_id() AND public.has_permission('payments', 'create')
);
CREATE POLICY "refunds_approve" ON payment_refunds FOR UPDATE USING (
  organization_id = public.get_user_org_id() AND public.has_permission('payments', 'approve')
);

-- Attendance
CREATE POLICY "attendance_select" ON attendance FOR SELECT USING (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('attendance', 'view')
);
CREATE POLICY "attendance_insert" ON attendance FOR INSERT WITH CHECK (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('attendance', 'create')
);

-- Expenses (Strictly restricted to authorized financial roles)
CREATE POLICY "expenses_select" ON expenses FOR SELECT USING (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('expenses', 'view')
);
CREATE POLICY "expenses_insert" ON expenses FOR INSERT WITH CHECK (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('expenses', 'create')
);
CREATE POLICY "expenses_update" ON expenses FOR UPDATE USING (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('expenses', 'edit')
);
CREATE POLICY "expense_categories_select" ON expense_categories FOR SELECT USING (
  organization_id = public.get_user_org_id() AND public.has_permission('expenses', 'view')
);

-- Enquiries
CREATE POLICY "enquiries_select" ON enquiries FOR SELECT USING (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('enquiries', 'view')
);
CREATE POLICY "enquiries_insert" ON enquiries FOR INSERT WITH CHECK (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('enquiries', 'create')
);
CREATE POLICY "enquiries_update" ON enquiries FOR UPDATE USING (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('enquiries', 'edit')
);

-- Notifications
CREATE POLICY "notifications_select" ON notifications FOR SELECT USING (
  organization_id = public.get_user_org_id() AND (recipient_user_id = auth.uid() OR recipient_user_id IS NULL)
);
CREATE POLICY "notifications_update" ON notifications FOR UPDATE USING (
  organization_id = public.get_user_org_id() AND recipient_user_id = auth.uid()
);

-- Trainers & Staff
CREATE POLICY "trainers_select" ON trainers FOR SELECT USING (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id)
);
CREATE POLICY "staff_select" ON staff FOR SELECT USING (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('staff', 'view')
);

-- Freezes & Cancellations
CREATE POLICY "freezes_select" ON member_freezes FOR SELECT USING (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('memberships', 'view')
);
CREATE POLICY "freezes_insert" ON member_freezes FOR INSERT WITH CHECK (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('memberships', 'edit')
);
CREATE POLICY "cancellations_select" ON membership_cancellations FOR SELECT USING (
  organization_id = public.get_user_org_id() AND public.has_branch_access(branch_id) AND public.has_permission('memberships', 'view')
);

-- Audit Logs & Settings
CREATE POLICY "audit_logs_select" ON audit_logs FOR SELECT USING (
  organization_id = public.get_user_org_id() AND public.has_permission('settings', 'view')
);
CREATE POLICY "audit_logs_insert" ON audit_logs FOR INSERT WITH CHECK (
  organization_id = public.get_user_org_id() AND auth.uid() IS NOT NULL
);
CREATE POLICY "settings_select" ON gym_settings FOR SELECT USING (
  organization_id = public.get_user_org_id() AND public.has_permission('settings', 'view')
);
CREATE POLICY "settings_manage" ON gym_settings FOR ALL USING (
  organization_id = public.get_user_org_id() AND public.has_permission('settings', 'manage')
);
