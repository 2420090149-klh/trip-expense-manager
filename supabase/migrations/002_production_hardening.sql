-- TripMate Production Hardening Migration (002)
-- Safe additive migration preserving existing tables and records.
-- Run in Supabase SQL Editor AFTER 001_initial_schema.sql.

-- 1. Link profiles to verified Firebase Auth identities (no browser-supplied impersonation)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS firebase_uid TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS idx_profiles_firebase_uid ON public.profiles(firebase_uid);

-- 2. Optimistic concurrency version columns for conflict detection
ALTER TABLE public.trips ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.contributions ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.expenses ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.settlements ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;

-- 3. Authoritative Wallets table (updated ONLY inside atomic server-side transactions)
CREATE TABLE IF NOT EXISTS public.wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL UNIQUE REFERENCES public.trips(id) ON DELETE CASCADE,
  balance_paise BIGINT NOT NULL DEFAULT 0 CHECK (balance_paise >= 0),
  allow_overdraft BOOLEAN NOT NULL DEFAULT false,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wallets_trip_id ON public.wallets(trip_id);

-- Backfill wallets for any existing trips
INSERT INTO public.wallets (trip_id, balance_paise)
SELECT t.id, GREATEST(0,
  COALESCE((SELECT SUM(c.amount_paise) FROM public.contributions c WHERE c.trip_id = t.id AND c.status = 'confirmed'), 0)
  + COALESCE((SELECT SUM(wt.amount_paise) FROM public.wallet_transactions wt WHERE wt.trip_id = t.id AND wt.type IN ('refund','adjustment') AND wt.direction = 'inflow'), 0)
  - COALESCE((SELECT SUM(wt.amount_paise) FROM public.wallet_transactions wt WHERE wt.trip_id = t.id AND wt.type = 'adjustment' AND wt.direction = 'outflow'), 0)
  - COALESCE((SELECT SUM(e.amount_paise) FROM public.expenses e WHERE e.trip_id = t.id AND e.payment_source = 'shared_wallet'), 0)
)
FROM public.trips t
ON CONFLICT (trip_id) DO NOTHING;

-- 4. Compatibility view exposing expense_shares as expense_splits
CREATE OR REPLACE VIEW public.expense_splits AS
SELECT id, expense_id, member_id, amount_paise, percentage, shares
FROM public.expense_shares;

-- 5. Enable RLS on wallets (read-only for trip members; mutations via atomic RPCs only)
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Members can view trip wallet" ON public.wallets;
CREATE POLICY "Members can view trip wallet" ON public.wallets
  FOR SELECT USING (public.is_trip_member(trip_id));

-- Prevent direct browser balance tampering on wallets
REVOKE INSERT, UPDATE, DELETE ON public.wallets FROM anon, authenticated;

-- 6. Strengthen duplicate prevention on settlements and activity logs
ALTER TABLE public.activity_logs
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT UNIQUE;

-- 7. Atomic Financial Operation: Confirm Contribution (prevents duplicate confirmation)
CREATE OR REPLACE FUNCTION public.tm_confirm_contribution(
  p_contribution_id UUID,
  p_actor_user_id UUID
) RETURNS public.contributions AS $$
DECLARE
  v_contrib public.contributions;
  v_wallet public.wallets;
  v_member_name TEXT;
BEGIN
  SELECT * INTO v_contrib FROM public.contributions WHERE id = p_contribution_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONTRIBUTION_NOT_FOUND';
  END IF;

  -- Authorization: actor must be a trip admin or creator
  IF NOT EXISTS (
    SELECT 1 FROM public.trip_members
    WHERE trip_id = v_contrib.trip_id AND user_id = p_actor_user_id AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED_WALLET_ACTION';
  END IF;

  IF v_contrib.status = 'confirmed' THEN
    RETURN v_contrib; -- Idempotent: already confirmed
  END IF;

  UPDATE public.contributions
    SET status = 'confirmed', version = version + 1, updated_at = now()
    WHERE id = p_contribution_id
    RETURNING * INTO v_contrib;

  SELECT * INTO v_wallet FROM public.wallets WHERE trip_id = v_contrib.trip_id FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.wallets (trip_id, balance_paise) VALUES (v_contrib.trip_id, 0)
    RETURNING * INTO v_wallet;
  END IF;

  UPDATE public.wallets
    SET balance_paise = balance_paise + v_contrib.amount_paise, version = version + 1, updated_at = now()
    WHERE id = v_wallet.id;

  SELECT name INTO v_member_name FROM public.trip_members WHERE id = v_contrib.member_id;

  INSERT INTO public.wallet_transactions (
    trip_id, type, amount_paise, direction, title, member_id, linked_contribution_id, note, authorized_by, occurred_at
  ) VALUES (
    v_contrib.trip_id,
    CASE WHEN v_contrib.is_additional THEN 'additional_contribution' ELSE 'contribution' END,
    v_contrib.amount_paise,
    'inflow',
    'Contribution from ' || COALESCE(v_member_name, 'Member'),
    v_contrib.member_id,
    v_contrib.id,
    v_contrib.note,
    p_actor_user_id,
    now()
  );

  RETURN v_contrib;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 8. Atomic Financial Operation: Record Expense + Splits + Wallet Deduction
CREATE OR REPLACE FUNCTION public.tm_record_expense(
  p_trip_id UUID,
  p_actor_user_id UUID,
  p_title TEXT,
  p_category TEXT,
  p_amount_paise BIGINT,
  p_payment_source TEXT,
  p_split_method TEXT,
  p_paid_by_member_id UUID,
  p_payers JSONB,
  p_shares JSONB,
  p_notes TEXT,
  p_occurred_at TIMESTAMPTZ,
  p_idempotency_key TEXT
) RETURNS public.expenses AS $$
DECLARE
  v_existing public.expenses;
  v_expense public.expenses;
  v_wallet public.wallets;
  v_shares_sum BIGINT;
  v_payers_sum BIGINT;
  v_item JSONB;
BEGIN
  IF p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT';
  END IF;

  -- Idempotency check (safe retry for offline sync)
  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.expenses WHERE idempotency_key = p_idempotency_key;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;

  -- Authorization check: must be member of trip
  IF NOT EXISTS (
    SELECT 1 FROM public.trip_members WHERE trip_id = p_trip_id AND user_id = p_actor_user_id
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED_TRIP_ACCESS';
  END IF;

  -- Strict integer split total validation
  SELECT COALESCE(SUM((s->>'amountPaise')::BIGINT), 0) INTO v_shares_sum
  FROM jsonb_array_elements(p_shares) AS s;
  IF v_shares_sum <> p_amount_paise THEN
    RAISE EXCEPTION 'SPLIT_TOTAL_MISMATCH: expected %, got %', p_amount_paise, v_shares_sum;
  END IF;

  -- Strict payer validation for non-wallet bills
  IF p_payment_source IN ('personal', 'multiple_payers') THEN
    SELECT COALESCE(SUM((p->>'amountPaise')::BIGINT), 0) INTO v_payers_sum
    FROM jsonb_array_elements(p_payers) AS p;
    IF v_payers_sum <> p_amount_paise THEN
      RAISE EXCEPTION 'PAYER_TOTAL_MISMATCH: expected %, got %', p_amount_paise, v_payers_sum;
    END IF;
  END IF;

  -- Atomic shared wallet deduction with negative-balance guard
  IF p_payment_source = 'shared_wallet' THEN
    SELECT * INTO v_wallet FROM public.wallets WHERE trip_id = p_trip_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'WALLET_NOT_FOUND';
    END IF;
    IF NOT v_wallet.allow_overdraft AND v_wallet.balance_paise < p_amount_paise THEN
      RAISE EXCEPTION 'INSUFFICIENT_WALLET_BALANCE';
    END IF;
    UPDATE public.wallets
      SET balance_paise = balance_paise - p_amount_paise, version = version + 1, updated_at = now()
      WHERE id = v_wallet.id;
  END IF;

  INSERT INTO public.expenses (
    trip_id, title, category, amount_paise, payment_source, split_method,
    paid_by_member_id, notes, occurred_at, created_by, idempotency_key
  ) VALUES (
    p_trip_id, p_title, p_category, p_amount_paise, p_payment_source, p_split_method,
    p_paid_by_member_id, p_notes, COALESCE(p_occurred_at, now()), p_actor_user_id, p_idempotency_key
  ) RETURNING * INTO v_expense;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_shares) LOOP
    INSERT INTO public.expense_shares (expense_id, member_id, amount_paise, percentage, shares)
    VALUES (
      v_expense.id,
      (v_item->>'memberId')::UUID,
      (v_item->>'amountPaise')::BIGINT,
      NULLIF(v_item->>'percentage', '')::NUMERIC,
      NULLIF(v_item->>'shares', '')::NUMERIC
    );
  END LOOP;

  IF p_payment_source IN ('personal', 'multiple_payers') THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_payers) LOOP
      INSERT INTO public.expense_payers (expense_id, member_id, amount_paise)
      VALUES (
        v_expense.id,
        (v_item->>'memberId')::UUID,
        (v_item->>'amountPaise')::BIGINT
      )
      ON CONFLICT (expense_id, member_id) DO NOTHING;
    END LOOP;
  ELSE
    INSERT INTO public.wallet_transactions (
      trip_id, type, amount_paise, direction, title, member_id, linked_expense_id, note, authorized_by, occurred_at
    ) VALUES (
      p_trip_id, 'wallet_expense', p_amount_paise, 'outflow', p_title,
      p_paid_by_member_id, v_expense.id, p_notes, p_actor_user_id, COALESCE(p_occurred_at, now())
    );
  END IF;

  RETURN v_expense;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 9. Private Receipt Storage Bucket & Trip-Scoped Policies
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'receipts',
  'receipts',
  false,
  8388608,
  ARRAY['image/jpeg','image/png','image/webp','application/pdf']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Trip members read receipts" ON storage.objects;
CREATE POLICY "Trip members read receipts" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'receipts'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    AND public.is_trip_member(((storage.foldername(name))[1])::UUID)
  );

DROP POLICY IF EXISTS "Trip members upload receipts" ON storage.objects;
CREATE POLICY "Trip members upload receipts" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'receipts'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f-]{36}$'
    AND public.is_trip_member(((storage.foldername(name))[1])::UUID)
  );

-- 10. Supabase Realtime publication for shared trip collaboration
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.expenses;
  ALTER PUBLICATION supabase_realtime ADD TABLE public.contributions;
  ALTER PUBLICATION supabase_realtime ADD TABLE public.wallet_transactions;
  ALTER PUBLICATION supabase_realtime ADD TABLE public.settlements;
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  ALTER PUBLICATION supabase_realtime ADD TABLE public.activity_logs;
  ALTER PUBLICATION supabase_realtime ADD TABLE public.trip_members;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
