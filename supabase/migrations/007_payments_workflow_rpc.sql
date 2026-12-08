-- 007_payments_workflow_rpc.sql
-- Complete Add Payment workflow: membership payment status & balance tracking,
-- payment status & idempotency, atomic payment RPC, refund/correction RPCs, and audit logging.

-- 1. Enhance memberships with payment_status and outstanding_balance
ALTER TABLE public.memberships
  ADD COLUMN IF NOT EXISTS outstanding_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'partially_paid', 'paid'));

-- Backfill existing memberships accurately
UPDATE public.memberships
SET
  outstanding_balance = GREATEST(0, final_price - paid_amount),
  payment_status = CASE
    WHEN paid_amount >= final_price AND final_price > 0 THEN 'paid'
    WHEN paid_amount = 0 AND final_price = 0 THEN 'paid'
    WHEN paid_amount > 0 THEN 'partially_paid'
    ELSE 'pending'
  END;

-- Trigger to automatically keep outstanding_balance and payment_status in sync
CREATE OR REPLACE FUNCTION public.sync_membership_payment_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.outstanding_balance := GREATEST(0, COALESCE(NEW.final_price, 0) - COALESCE(NEW.paid_amount, 0));
  IF COALESCE(NEW.paid_amount, 0) >= COALESCE(NEW.final_price, 0) AND (COALESCE(NEW.final_price, 0) > 0 OR COALESCE(NEW.paid_amount, 0) > 0) THEN
    NEW.payment_status := 'paid';
  ELSIF COALESCE(NEW.final_price, 0) = 0 AND COALESCE(NEW.paid_amount, 0) = 0 THEN
    NEW.payment_status := 'paid';
  ELSIF COALESCE(NEW.paid_amount, 0) > 0 THEN
    NEW.payment_status := 'partially_paid';
  ELSE
    NEW.payment_status := 'pending';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_membership_payment_fields ON public.memberships;
CREATE TRIGGER trg_sync_membership_payment_fields
  BEFORE INSERT OR UPDATE OF final_price, paid_amount ON public.memberships
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_membership_payment_fields();

-- 2. Enhance payments table with status, cash_received, balance snapshots, staff snapshot, idempotency
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'completed'
    CHECK (status IN ('completed', 'pending', 'failed', 'refunded', 'reversed')),
  ADD COLUMN IF NOT EXISTS cash_received NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS previous_paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS remaining_balance NUMERIC(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS collected_by_name TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_org_idempotency
  ON public.payments(organization_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payments_membership_status
  ON public.payments(membership_id, status);

CREATE INDEX IF NOT EXISTS idx_payment_allocations_payment_id
  ON public.payment_allocations(payment_id);

-- 3. Enhance payment_allocations to optionally record cash_received on cash legs
ALTER TABLE public.payment_allocations
  ADD COLUMN IF NOT EXISTS cash_received NUMERIC(12, 2);

-- 4. Atomic RPC: record_payment_transaction
CREATE OR REPLACE FUNCTION public.record_payment_transaction(
  p_member_id UUID,
  p_membership_id UUID,
  p_amount NUMERIC,
  p_payment_method TEXT,
  p_payment_date TIMESTAMPTZ DEFAULT NOW(),
  p_reference_id TEXT DEFAULT NULL,
  p_cash_received NUMERIC DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_allocations JSONB DEFAULT '[]'::jsonb,
  p_idempotency_key TEXT DEFAULT NULL,
  p_allow_expired_override BOOLEAN DEFAULT FALSE,
  p_allow_overpayment BOOLEAN DEFAULT FALSE,
  p_override_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile RECORD;
  v_membership RECORD;
  v_can_override BOOLEAN := FALSE;
  v_previous_paid NUMERIC(12, 2);
  v_new_paid NUMERIC(12, 2);
  v_remaining_balance NUMERIC(12, 2);
  v_payment_type TEXT;
  v_tx_code TEXT;
  v_payment_id UUID;
  v_alloc RECORD;
  v_alloc_sum NUMERIC(12, 2) := 0;
  v_alloc_count INTEGER := 0;
  v_attempts INTEGER := 0;
BEGIN
  -- Verify caller profile
  SELECT p.id, p.organization_id, p.full_name, r.slug AS role_slug
  INTO v_profile
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = auth.uid() AND p.status = 'active'
  LIMIT 1;

  IF v_profile.id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: active user profile not found';
  END IF;

  IF NOT public.has_permission('payments', 'create') THEN
    RAISE EXCEPTION 'Permission denied: cannot record payments';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  IF p_payment_method NOT IN ('upi', 'cash', 'card', 'mixed', 'bank_transfer') THEN
    RAISE EXCEPTION 'Invalid payment method: %', p_payment_method;
  END IF;

  IF p_payment_method = 'upi' AND COALESCE(TRIM(p_reference_id), '') = '' THEN
    RAISE EXCEPTION 'Transaction/reference ID is required for UPI payments';
  END IF;

  -- Duplicate submission / idempotency check
  IF p_idempotency_key IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.payments
    WHERE organization_id = v_profile.organization_id
      AND idempotency_key = p_idempotency_key
  ) THEN
    RAISE EXCEPTION 'Duplicate payment submission prevented';
  END IF;

  -- Lock membership row to prevent concurrent race conditions
  SELECT *
  INTO v_membership
  FROM public.memberships
  WHERE id = p_membership_id
    AND organization_id = v_profile.organization_id
  FOR UPDATE;

  IF v_membership.id IS NULL THEN
    RAISE EXCEPTION 'Membership not found';
  END IF;

  IF v_membership.member_id <> p_member_id THEN
    RAISE EXCEPTION 'Selected membership does not belong to this member';
  END IF;

  IF NOT public.has_branch_access(v_membership.branch_id) THEN
    RAISE EXCEPTION 'Permission denied: no access to membership branch';
  END IF;

  v_can_override := v_profile.role_slug IN ('super_admin', 'admin', 'accountant')
    OR public.has_permission('payments', 'approve');

  IF v_membership.status IN ('expired', 'cancelled', 'frozen') THEN
    IF NOT (p_allow_expired_override AND v_can_override) THEN
      RAISE EXCEPTION 'Payment not allowed against % membership without authorization', v_membership.status;
    END IF;
    IF COALESCE(TRIM(p_override_reason), '') = '' THEN
      RAISE EXCEPTION 'Authorization reason is required for % membership payment override', v_membership.status;
    END IF;
  END IF;

  v_previous_paid := COALESCE(v_membership.paid_amount, 0);
  v_new_paid := ROUND(v_previous_paid + p_amount, 2);

  IF v_new_paid > v_membership.final_price THEN
    IF NOT (p_allow_overpayment AND v_can_override) THEN
      RAISE EXCEPTION 'Overpayment prevented: amount exceeds remaining balance';
    END IF;
    IF COALESCE(TRIM(p_override_reason), '') = '' THEN
      RAISE EXCEPTION 'Authorization reason is required for overpayment override';
    END IF;
  END IF;

  v_remaining_balance := GREATEST(0, ROUND(v_membership.final_price - v_new_paid, 2));

  IF p_amount >= v_membership.final_price AND v_previous_paid = 0 THEN
    v_payment_type := 'full';
  ELSIF p_amount >= v_membership.final_price THEN
    v_payment_type := 'full';
  ELSE
    v_payment_type := 'partial';
  END IF;

  -- Validate mixed allocations
  IF p_payment_method = 'mixed' THEN
    IF p_allocations IS NULL OR jsonb_typeof(p_allocations) <> 'array' OR jsonb_array_length(p_allocations) = 0 THEN
      RAISE EXCEPTION 'Mixed payment requires at least one payment method allocation';
    END IF;

    FOR v_alloc IN
      SELECT
        (elem->>'method')::TEXT AS method,
        ROUND((elem->>'amount')::NUMERIC, 2) AS amount,
        NULLIF(TRIM(elem->>'reference_id'), '') AS reference_id
      FROM jsonb_array_elements(p_allocations) AS elem
    LOOP
      IF v_alloc.method NOT IN ('cash', 'upi', 'card', 'bank_transfer') THEN
        RAISE EXCEPTION 'Invalid allocation method: %', v_alloc.method;
      END IF;
      IF v_alloc.amount IS NULL OR v_alloc.amount <= 0 THEN
        RAISE EXCEPTION 'Each mixed payment allocation must be greater than zero';
      END IF;
      IF v_alloc.method = 'upi' AND v_alloc.reference_id IS NULL THEN
        RAISE EXCEPTION 'Reference ID is required for UPI rows in mixed payment';
      END IF;
      v_alloc_sum := v_alloc_sum + v_alloc.amount;
      v_alloc_count := v_alloc_count + 1;
    END LOOP;

    IF ABS(v_alloc_sum - ROUND(p_amount, 2)) > 0.01 THEN
      RAISE EXCEPTION 'Mixed payment breakdown (%) does not match total payment amount (%)', v_alloc_sum, p_amount;
    END IF;
  END IF;

  -- Generate guaranteed unique receipt number
  LOOP
    v_attempts := v_attempts + 1;
    v_tx_code := 'RCP-' || TO_CHAR(COALESCE(p_payment_date, NOW()), 'YYYYMMDD') || '-' ||
      UPPER(SUBSTRING(REPLACE(uuid_generate_v4()::TEXT, '-', ''), 1, 6));
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.payments
      WHERE organization_id = v_profile.organization_id
        AND transaction_code = v_tx_code
    ) OR v_attempts > 10;
  END LOOP;

  -- Insert immutable payment transaction
  INSERT INTO public.payments (
    organization_id, branch_id, member_id, membership_id, transaction_code,
    amount, payment_method, payment_type, payment_date, notes,
    reference_id, cash_received, previous_paid_amount, remaining_balance,
    collected_by, collected_by_name, status, idempotency_key
  ) VALUES (
    v_profile.organization_id, v_membership.branch_id, p_member_id, p_membership_id, v_tx_code,
    ROUND(p_amount, 2), p_payment_method, v_payment_type, COALESCE(p_payment_date, NOW()), NULLIF(TRIM(p_notes), ''),
    NULLIF(TRIM(p_reference_id), ''), p_cash_received, v_previous_paid, v_remaining_balance,
    v_profile.id, v_profile.full_name, 'completed', p_idempotency_key
  )
  RETURNING id INTO v_payment_id;

  -- Insert mixed payment allocations linked to parent payment
  IF p_payment_method = 'mixed' THEN
    INSERT INTO public.payment_allocations (
      organization_id, payment_id, method, amount, reference_id, cash_received
    )
    SELECT
      v_profile.organization_id,
      v_payment_id,
      (elem->>'method')::TEXT,
      ROUND((elem->>'amount')::NUMERIC, 2),
      NULLIF(TRIM(elem->>'reference_id'), ''),
      CASE WHEN (elem->>'cash_received') IS NOT NULL THEN (elem->>'cash_received')::NUMERIC ELSE NULL END
    FROM jsonb_array_elements(p_allocations) AS elem;
  END IF;

  -- Update membership paid_amount (trigger updates outstanding_balance and payment_status)
  UPDATE public.memberships
  SET
    paid_amount = v_new_paid,
    updated_at = NOW()
  WHERE id = p_membership_id;

  UPDATE public.members
  SET updated_at = NOW()
  WHERE id = p_member_id;

  -- Re-read updated membership fields
  SELECT paid_amount, outstanding_balance, payment_status
  INTO v_membership
  FROM public.memberships
  WHERE id = p_membership_id;

  -- Write audit log (never includes sensitive PII such as Aadhaar)
  INSERT INTO public.audit_logs (
    organization_id, branch_id, user_id, action, module, record_id, old_values, new_values
  ) VALUES (
    v_profile.organization_id,
    (SELECT branch_id FROM public.memberships WHERE id = p_membership_id),
    v_profile.id,
    'PAYMENT_CREATE',
    'payments',
    v_payment_id,
    jsonb_build_object(
      'membership_id', p_membership_id,
      'previous_paid_amount', v_previous_paid
    ),
    jsonb_build_object(
      'transaction_code', v_tx_code,
      'amount', ROUND(p_amount, 2),
      'payment_method', p_payment_method,
      'payment_type', v_payment_type,
      'remaining_balance', v_remaining_balance,
      'payment_status', v_membership.payment_status,
      'expired_override', p_allow_expired_override,
      'overpayment_override', p_allow_overpayment,
      'override_reason', NULLIF(TRIM(p_override_reason), '')
    )
  );

  RETURN jsonb_build_object(
    'payment_id', v_payment_id,
    'transaction_code', v_tx_code,
    'previous_paid_amount', v_previous_paid,
    'paid_amount', v_membership.paid_amount,
    'outstanding_balance', v_membership.outstanding_balance,
    'payment_status', v_membership.payment_status
  );
END;
$$;

-- 5. Atomic RPC: process_payment_refund (immutable refund + audit log, never edits/deletes payment amount)
CREATE OR REPLACE FUNCTION public.process_payment_refund(
  p_payment_id UUID,
  p_amount NUMERIC,
  p_reason TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile RECORD;
  v_payment RECORD;
  v_membership RECORD;
  v_refund_id UUID;
  v_new_paid NUMERIC(12, 2);
BEGIN
  SELECT p.id, p.organization_id, p.full_name, r.slug AS role_slug
  INTO v_profile
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = auth.uid() AND p.status = 'active'
  LIMIT 1;

  IF v_profile.id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF NOT (v_profile.role_slug IN ('super_admin', 'admin', 'accountant') OR public.has_permission('payments', 'approve')) THEN
    RAISE EXCEPTION 'Permission denied: cannot approve or process refunds';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Refund amount must be greater than zero';
  END IF;

  IF COALESCE(TRIM(p_reason), '') = '' THEN
    RAISE EXCEPTION 'Refund reason is required';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id AND organization_id = v_profile.organization_id
  FOR UPDATE;

  IF v_payment.id IS NULL THEN
    RAISE EXCEPTION 'Payment not found';
  END IF;

  IF v_payment.status <> 'completed' THEN
    RAISE EXCEPTION 'Only completed payments can be refunded';
  END IF;

  IF p_amount > v_payment.amount THEN
    RAISE EXCEPTION 'Refund amount cannot exceed original payment amount';
  END IF;

  INSERT INTO public.payment_refunds (
    organization_id, branch_id, payment_id, member_id, amount, reason,
    status, requested_by, approved_by, refunded_at
  ) VALUES (
    v_profile.organization_id, v_payment.branch_id, v_payment.id, v_payment.member_id,
    ROUND(p_amount, 2), TRIM(p_reason), 'approved', v_profile.id, v_profile.id, NOW()
  )
  RETURNING id INTO v_refund_id;

  IF v_payment.membership_id IS NOT NULL THEN
    SELECT * INTO v_membership
    FROM public.memberships
    WHERE id = v_payment.membership_id
    FOR UPDATE;

    IF v_membership.id IS NOT NULL THEN
      v_new_paid := GREATEST(0, ROUND(v_membership.paid_amount - p_amount, 2));
      UPDATE public.memberships
      SET paid_amount = v_new_paid, updated_at = NOW()
      WHERE id = v_membership.id;
    END IF;
  END IF;

  INSERT INTO public.audit_logs (
    organization_id, branch_id, user_id, action, module, record_id, old_values, new_values
  ) VALUES (
    v_profile.organization_id, v_payment.branch_id, v_profile.id,
    'PAYMENT_REFUND', 'payments', v_payment.id,
    jsonb_build_object('payment_amount', v_payment.amount, 'transaction_code', v_payment.transaction_code),
    jsonb_build_object('refund_id', v_refund_id, 'refund_amount', ROUND(p_amount, 2), 'reason', TRIM(p_reason))
  );

  RETURN jsonb_build_object('refund_id', v_refund_id, 'payment_id', v_payment.id);
END;
$$;

-- 6. Atomic RPC: log_payment_correction (records immutable correction note/audit without mutating financial history)
CREATE OR REPLACE FUNCTION public.log_payment_correction(
  p_payment_id UUID,
  p_correction_note TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile RECORD;
  v_payment RECORD;
  v_log_id UUID;
BEGIN
  SELECT p.id, p.organization_id, r.slug AS role_slug
  INTO v_profile
  FROM public.profiles p
  JOIN public.roles r ON r.id = p.role_id
  WHERE p.id = auth.uid() AND p.status = 'active'
  LIMIT 1;

  IF v_profile.id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF NOT (v_profile.role_slug IN ('super_admin', 'admin', 'accountant') OR public.has_permission('payments', 'approve')) THEN
    RAISE EXCEPTION 'Permission denied: cannot log payment corrections';
  END IF;

  IF COALESCE(TRIM(p_correction_note), '') = '' THEN
    RAISE EXCEPTION 'Correction note is required';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE id = p_payment_id AND organization_id = v_profile.organization_id;

  IF v_payment.id IS NULL THEN
    RAISE EXCEPTION 'Payment not found';
  END IF;

  INSERT INTO public.audit_logs (
    organization_id, branch_id, user_id, action, module, record_id, old_values, new_values
  ) VALUES (
    v_profile.organization_id, v_payment.branch_id, v_profile.id,
    'PAYMENT_CORRECTION', 'payments', v_payment.id,
    jsonb_build_object('transaction_code', v_payment.transaction_code, 'amount', v_payment.amount, 'notes', v_payment.notes),
    jsonb_build_object('correction_note', TRIM(p_correction_note))
  )
  RETURNING id INTO v_log_id;

  RETURN jsonb_build_object('audit_log_id', v_log_id);
END;
$$;
