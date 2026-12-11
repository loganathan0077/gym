-- ============================================================================
-- GymFlow Pro: 008_gym_record_payment_rpc.sql
-- Atomic Payment Transaction RPC for gym_payments & gym_payment_allocations
-- ============================================================================

CREATE OR REPLACE FUNCTION record_payment_transaction(
  p_member_id UUID,
  p_membership_id UUID,
  p_amount NUMERIC,
  p_payment_method TEXT,
  p_payment_date TIMESTAMPTZ DEFAULT now(),
  p_reference_id TEXT DEFAULT NULL,
  p_cash_received NUMERIC DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_allocations JSONB DEFAULT '[]'::jsonb,
  p_idempotency_key TEXT DEFAULT NULL,
  p_allow_expired_override BOOLEAN DEFAULT false,
  p_allow_overpayment BOOLEAN DEFAULT false,
  p_override_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ms gym_memberships%ROWTYPE;
  v_new_paid NUMERIC(12, 2);
  v_outstanding NUMERIC(12, 2);
  v_pay_status gym_payment_status;
  v_ms_status gym_membership_status;
  v_payment_id UUID;
  v_receipt_no TEXT;
  v_alloc JSONB;
  v_alloc_sum NUMERIC(12, 2) := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than 0';
  END IF;

  SELECT * INTO v_ms
  FROM gym_memberships
  WHERE id = p_membership_id
    AND member_id = p_member_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Membership not found for this member';
  END IF;

  IF NOT gym_has_branch_access(v_ms.organization_id, v_ms.branch_id) THEN
    RAISE EXCEPTION 'Unauthorized: no access to this organization or branch';
  END IF;

  IF v_ms.status IN ('expired', 'cancelled') AND NOT p_allow_expired_override THEN
    RAISE EXCEPTION 'Cannot record payment for % membership without override', v_ms.status;
  END IF;

  IF NOT p_allow_overpayment AND p_amount > v_ms.outstanding_balance + 0.01 THEN
    RAISE EXCEPTION 'Payment amount (%) exceeds outstanding balance (%)', p_amount, v_ms.outstanding_balance;
  END IF;

  IF p_payment_method = 'mixed' THEN
    FOR v_alloc IN SELECT * FROM jsonb_array_elements(COALESCE(p_allocations, '[]'::jsonb)) LOOP
      v_alloc_sum := v_alloc_sum + COALESCE((v_alloc->>'amount')::NUMERIC, 0);
    END LOOP;
    IF ABS(v_alloc_sum - p_amount) > 0.01 THEN
      RAISE EXCEPTION 'Mixed payment allocations (%) must equal payment amount (%)', v_alloc_sum, p_amount;
    END IF;
  END IF;

  -- Duplicate protection using idempotency key in notes/audit or recent identical payment
  IF p_idempotency_key IS NOT NULL AND EXISTS (
    SELECT 1 FROM gym_audit_logs
    WHERE organization_id = v_ms.organization_id
      AND module = 'payments'
      AND action = 'CREATE'
      AND details->>'idempotency_key' = p_idempotency_key
  ) THEN
    RAISE EXCEPTION 'Duplicate payment submission prevented';
  END IF;

  v_new_paid := ROUND(COALESCE(v_ms.paid_amount, 0) + p_amount, 2);
  v_outstanding := GREATEST(0, ROUND(v_ms.final_amount - v_new_paid, 2));

  IF v_outstanding = 0 THEN
    v_pay_status := 'paid';
  ELSE
    v_pay_status := 'partially_paid';
  END IF;

  v_ms_status := v_ms.status;
  IF v_outstanding = 0 AND v_ms.status = 'pending' AND v_ms.expiry_date >= CURRENT_DATE THEN
    v_ms_status := 'active';
  END IF;

  v_receipt_no := 'REC-' || to_char(CURRENT_DATE, 'YYYYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  INSERT INTO gym_payments (
    organization_id, branch_id, member_id, membership_id,
    receipt_number, amount, payment_method, payment_date,
    transaction_ref, notes, received_by, status
  ) VALUES (
    v_ms.organization_id, v_ms.branch_id, p_member_id, p_membership_id,
    v_receipt_no, p_amount, p_payment_method::gym_payment_method, COALESCE(p_payment_date::date, CURRENT_DATE),
    p_reference_id, p_notes, auth.uid(), v_pay_status
  )
  RETURNING id INTO v_payment_id;

  IF p_payment_method = 'mixed' THEN
    FOR v_alloc IN SELECT * FROM jsonb_array_elements(COALESCE(p_allocations, '[]'::jsonb)) LOOP
      IF COALESCE((v_alloc->>'amount')::NUMERIC, 0) > 0 THEN
        INSERT INTO gym_payment_allocations (
          organization_id, branch_id, payment_id, method, amount, reference_id
        ) VALUES (
          v_ms.organization_id, v_ms.branch_id, v_payment_id,
          v_alloc->>'method', (v_alloc->>'amount')::NUMERIC, v_alloc->>'reference_id'
        );
      END IF;
    END LOOP;
  END IF;

  UPDATE gym_memberships
  SET paid_amount = v_new_paid,
      outstanding_balance = v_outstanding,
      payment_status = v_pay_status,
      status = v_ms_status,
      updated_at = now()
  WHERE id = v_ms.id;

  INSERT INTO gym_audit_logs (organization_id, branch_id, actor_id, module, action, entity_id, details)
  VALUES (
    v_ms.organization_id, v_ms.branch_id, auth.uid(),
    'payments', 'CREATE', v_payment_id::text,
    jsonb_build_object(
      'receipt_number', v_receipt_no,
      'membership_id', v_ms.id,
      'amount', p_amount,
      'payment_method', p_payment_method,
      'outstanding_balance', v_outstanding,
      'idempotency_key', p_idempotency_key
    )
  );

  RETURN jsonb_build_object(
    'payment_id', v_payment_id,
    'receipt_number', v_receipt_no,
    'paid_amount', v_new_paid,
    'outstanding_balance', v_outstanding,
    'payment_status', v_pay_status,
    'membership_status', v_ms_status
  );
END;
$$;

GRANT EXECUTE ON FUNCTION record_payment_transaction(
  UUID, UUID, NUMERIC, TEXT, TIMESTAMPTZ, TEXT, NUMERIC, TEXT, JSONB, TEXT, BOOLEAN, BOOLEAN, TEXT
) TO authenticated;

NOTIFY pgrst, 'reload schema';
