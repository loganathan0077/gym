-- 004_rpc_and_schema_updates.sql
-- Add missing fields required for Phase 2 modules

ALTER TABLE branches
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS state TEXT,
  ADD COLUMN IF NOT EXISTS pin_code TEXT;

ALTER TABLE membership_plans
  ADD COLUMN IF NOT EXISTS code TEXT;

ALTER TABLE offers
  ADD COLUMN IF NOT EXISTS code TEXT;

ALTER TABLE attendance
  ADD COLUMN IF NOT EXISTS check_out_time TIMESTAMPTZ;

-- Atomic RPC for Member Registration + Membership Activation + Initial Payment
CREATE OR REPLACE FUNCTION public.register_member_with_membership(
  p_organization_id UUID,
  p_branch_id UUID,
  p_full_name TEXT,
  p_mobile TEXT,
  p_gender TEXT,
  p_email TEXT DEFAULT NULL,
  p_whatsapp_number TEXT DEFAULT NULL,
  p_dob DATE DEFAULT NULL,
  p_address TEXT DEFAULT NULL,
  p_emergency_contact TEXT DEFAULT NULL,
  p_blood_group TEXT DEFAULT NULL,
  p_assigned_trainer_id UUID DEFAULT NULL,
  p_plan_id UUID DEFAULT NULL,
  p_offer_id UUID DEFAULT NULL,
  p_start_date DATE DEFAULT CURRENT_DATE,
  p_expiry_date DATE DEFAULT CURRENT_DATE,
  p_original_price NUMERIC DEFAULT 0,
  p_discount_amount NUMERIC DEFAULT 0,
  p_final_price NUMERIC DEFAULT 0,
  p_paid_amount NUMERIC DEFAULT 0,
  p_payment_method TEXT DEFAULT 'cash',
  p_payment_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_member_id UUID;
  v_member_code TEXT;
  v_membership_id UUID;
  v_payment_id UUID;
  v_tx_code TEXT;
  v_count INTEGER;
BEGIN
  IF NOT public.has_permission('members', 'create') THEN
    RAISE EXCEPTION 'Permission denied: cannot register members';
  END IF;

  IF NOT public.has_branch_access(p_branch_id) THEN
    RAISE EXCEPTION 'Permission denied: no access to selected branch';
  END IF;

  SELECT COUNT(*) + 1001 INTO v_count FROM public.members WHERE organization_id = p_organization_id;
  v_member_code := 'GYM-' || v_count::TEXT;

  INSERT INTO public.members (
    organization_id, branch_id, member_code, full_name, gender, dob, mobile,
    whatsapp_number, email, address, emergency_contact, blood_group,
    joining_date, assigned_trainer_id, status, created_by
  ) VALUES (
    p_organization_id, p_branch_id, v_member_code, p_full_name, p_gender, p_dob, p_mobile,
    p_whatsapp_number, p_email, p_address, p_emergency_contact, p_blood_group,
    CURRENT_DATE, p_assigned_trainer_id, 'active', auth.uid()
  )
  RETURNING id INTO v_member_id;

  IF p_plan_id IS NOT NULL THEN
    INSERT INTO public.memberships (
      organization_id, branch_id, member_id, plan_id, offer_id,
      start_date, expiry_date, original_price, discount_amount, final_price,
      paid_amount, status, created_by
    ) VALUES (
      p_organization_id, p_branch_id, v_member_id, p_plan_id, p_offer_id,
      p_start_date, p_expiry_date, p_original_price, p_discount_amount, p_final_price,
      p_paid_amount, 'active', auth.uid()
    )
    RETURNING id INTO v_membership_id;

    IF p_paid_amount > 0 THEN
      v_tx_code := 'RCP-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || SUBSTRING(v_member_id::TEXT, 1, 6);
      INSERT INTO public.payments (
        organization_id, branch_id, member_id, membership_id, transaction_code,
        amount, payment_method, payment_type, notes, collected_by
      ) VALUES (
        p_organization_id, p_branch_id, v_member_id, v_membership_id, v_tx_code,
        p_paid_amount, p_payment_method,
        CASE WHEN p_paid_amount >= p_final_price THEN 'full' ELSE 'partial' END,
        p_payment_notes, auth.uid()
      )
      RETURNING id INTO v_payment_id;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'member_id', v_member_id,
    'member_code', v_member_code,
    'membership_id', v_membership_id,
    'payment_id', v_payment_id,
    'transaction_code', v_tx_code
  );
END;
$$;
