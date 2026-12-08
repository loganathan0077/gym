-- 006_payment_allocations_and_rpc.sql
-- Support 'mixed' payment method, reference_id, and payment_allocations table

ALTER TABLE payments DROP CONSTRAINT IF EXISTS payments_payment_method_check;
ALTER TABLE payments ADD CONSTRAINT payments_payment_method_check
  CHECK (payment_method IN ('cash', 'upi', 'bank_transfer', 'card', 'mixed', 'other'));

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS reference_id TEXT;

CREATE TABLE IF NOT EXISTS payment_allocations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  payment_id UUID NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
  method TEXT NOT NULL CHECK (method IN ('cash', 'upi', 'card', 'bank_transfer')),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  reference_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE payment_allocations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pa_select" ON payment_allocations FOR SELECT USING (
  organization_id = public.get_user_org_id() AND public.has_permission('payments', 'view')
);
CREATE POLICY "pa_insert" ON payment_allocations FOR INSERT WITH CHECK (
  organization_id = public.get_user_org_id() AND public.has_permission('payments', 'create')
);
