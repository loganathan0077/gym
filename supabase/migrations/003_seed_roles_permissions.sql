-- Seed Default Permissions
INSERT INTO permissions (module, action, description) VALUES
  ('dashboard', 'view', 'View dashboard'),
  ('branches', 'view', 'View branches'),
  ('branches', 'create', 'Create branches'),
  ('branches', 'edit', 'Edit branches'),
  ('branches', 'manage', 'Manage branches'),
  ('members', 'view', 'View members'),
  ('members', 'create', 'Register members'),
  ('members', 'edit', 'Edit members'),
  ('members', 'delete', 'Delete members'),
  ('memberships', 'view', 'View memberships'),
  ('memberships', 'create', 'Activate memberships'),
  ('memberships', 'edit', 'Modify/freeze/cancel memberships'),
  ('packages', 'view', 'View packages'),
  ('packages', 'manage', 'Manage packages'),
  ('offers', 'view', 'View offers'),
  ('offers', 'manage', 'Manage offers'),
  ('payments', 'view', 'View individual payment transactions'),
  ('payments', 'create', 'Record payments'),
  ('payments', 'approve', 'Approve refunds'),
  ('revenue_reports', 'view', 'View revenue reports and totals'),
  ('revenue_reports', 'export', 'Export revenue reports'),
  ('expenses', 'view', 'View expenses'),
  ('expenses', 'create', 'Create expenses'),
  ('expenses', 'edit', 'Edit expenses'),
  ('profit_reports', 'view', 'View profit & loss reports'),
  ('attendance', 'view', 'View attendance'),
  ('attendance', 'create', 'Record attendance'),
  ('enquiries', 'view', 'View enquiries'),
  ('enquiries', 'create', 'Create enquiries'),
  ('enquiries', 'edit', 'Edit enquiries'),
  ('staff', 'view', 'View staff'),
  ('staff', 'manage', 'Manage staff'),
  ('user_accounts', 'view', 'View user accounts'),
  ('user_accounts', 'create', 'Create user accounts'),
  ('user_accounts', 'edit', 'Edit user accounts'),
  ('user_accounts', 'manage', 'Manage roles and permissions'),
  ('settings', 'view', 'View settings and audit logs'),
  ('settings', 'manage', 'Manage application settings')
ON CONFLICT (module, action) DO NOTHING;

-- Seed Default System Roles (organization_id = NULL for global system templates)
INSERT INTO roles (id, organization_id, name, slug, description, is_system) VALUES
  ('00000000-0000-0000-0000-000000000001', NULL, 'Super Admin / Owner', 'super_admin', 'Full access to the entire application', TRUE),
  ('00000000-0000-0000-0000-000000000002', NULL, 'Admin', 'admin', 'Administrative access as configured by Super Admin', TRUE),
  ('00000000-0000-0000-0000-000000000003', NULL, 'Branch Manager', 'branch_manager', 'Access only to assigned branches', TRUE),
  ('00000000-0000-0000-0000-000000000004', NULL, 'Receptionist', 'receptionist', 'Front-desk operations without confidential financials', TRUE),
  ('00000000-0000-0000-0000-000000000005', NULL, 'Gym Staff', 'gym_staff', 'Daily gym floor and member operations', TRUE),
  ('00000000-0000-0000-0000-000000000006', NULL, 'Trainer', 'trainer', 'Assigned members, workout plans, and attendance', TRUE),
  ('00000000-0000-0000-0000-000000000007', NULL, 'Accountant', 'accountant', 'Financial reports, expenses, payments, and refunds', TRUE)
ON CONFLICT DO NOTHING;

-- Assign default permissions to Receptionist (NO revenue_reports, NO expenses, NO profit_reports, NO user_accounts, NO settings)
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000004', id FROM permissions
WHERE (module = 'dashboard' AND action = 'view')
   OR (module = 'members' AND action IN ('view', 'create', 'edit'))
   OR (module = 'memberships' AND action IN ('view', 'create', 'edit'))
   OR (module = 'packages' AND action = 'view')
   OR (module = 'offers' AND action = 'view')
   OR (module = 'payments' AND action IN ('view', 'create'))
   OR (module = 'attendance' AND action IN ('view', 'create'))
   OR (module = 'enquiries' AND action IN ('view', 'create', 'edit'))
ON CONFLICT DO NOTHING;

-- Assign default permissions to Accountant
INSERT INTO role_permissions (role_id, permission_id)
SELECT '00000000-0000-0000-0000-000000000007', id FROM permissions
WHERE (module = 'dashboard' AND action = 'view')
   OR (module = 'payments' AND action IN ('view', 'approve'))
   OR (module = 'expenses' AND action IN ('view', 'create', 'edit'))
   OR (module = 'revenue_reports' AND action IN ('view', 'export'))
   OR (module = 'profit_reports' AND action = 'view')
ON CONFLICT DO NOTHING;
