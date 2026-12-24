-- TripMate Migration 003: Contribution Collection, Partial Deposits & Secure Invitations
-- Additive migration preserving all existing tables and data.

-- 1. Extend contributions for Contributor -> Collector -> Common Wallet tracking
ALTER TABLE public.contributions
  ADD COLUMN IF NOT EXISTS recipient_member_id UUID REFERENCES public.trip_members(id),
  ADD COLUMN IF NOT EXISTS recorded_by_member_id UUID REFERENCES public.trip_members(id),
  ADD COLUMN IF NOT EXISTS deposited_amount_paise BIGINT NOT NULL DEFAULT 0 CHECK (deposited_amount_paise >= 0),
  ADD COLUMN IF NOT EXISTS deposit_status TEXT NOT NULL DEFAULT 'deposited'
    CHECK (deposit_status IN ('pending','received','partially_deposited','deposited','reversed')),
  ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS deposit_transaction_id UUID REFERENCES public.wallet_transactions(id),
  ADD COLUMN IF NOT EXISTS reversed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reversal_reason TEXT;

-- Backfill legacy confirmed contributions as fully deposited
UPDATE public.contributions
SET deposited_amount_paise = amount_paise, deposit_status = 'deposited'
WHERE status = 'confirmed' AND deposited_amount_paise = 0;

UPDATE public.contributions
SET deposit_status = 'pending'
WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_contributions_recipient ON public.contributions(recipient_member_id);
CREATE INDEX IF NOT EXISTS idx_contributions_deposit_status ON public.contributions(deposit_status);

-- 2. Secure Random Trip Invitations (separate from internal trip UUIDs)
CREATE TABLE IF NOT EXISTS public.trip_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  created_by UUID REFERENCES public.profiles(id),
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  max_uses INTEGER,
  uses_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trip_invitations_token ON public.trip_invitations(token);
CREATE INDEX IF NOT EXISTS idx_trip_invitations_trip_id ON public.trip_invitations(trip_id);

ALTER TABLE public.trip_invitations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members can view invitations for their trips" ON public.trip_invitations;
CREATE POLICY "Members can view invitations for their trips" ON public.trip_invitations
  FOR SELECT USING (public.is_trip_member(trip_id));

DROP POLICY IF EXISTS "Admins can manage trip invitations" ON public.trip_invitations;
CREATE POLICY "Admins can manage trip invitations" ON public.trip_invitations
  FOR ALL USING (public.is_trip_admin(trip_id));

-- 3. Atomic Deposit RPC (supports partial & full deposits without double counting)
CREATE OR REPLACE FUNCTION public.tm_deposit_contribution(
  p_contribution_id UUID,
  p_actor_user_id UUID,
  p_deposit_amount_paise BIGINT,
  p_note TEXT,
  p_idempotency_key TEXT
) RETURNS public.contributions AS $$
DECLARE
  v_contrib public.contributions;
  v_wallet public.wallets;
  v_remaining BIGINT;
  v_new_deposited BIGINT;
  v_tx_id UUID;
BEGIN
  IF p_deposit_amount_paise <= 0 THEN
    RAISE EXCEPTION 'INVALID_DEPOSIT_AMOUNT';
  END IF;

  SELECT * INTO v_contrib FROM public.contributions WHERE id = p_contribution_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CONTRIBUTION_NOT_FOUND';
  END IF;

  IF v_contrib.deposit_status = 'reversed' OR v_contrib.status = 'cancelled' THEN
    RAISE EXCEPTION 'CONTRIBUTION_REVERSED';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.trip_members
    WHERE trip_id = v_contrib.trip_id AND user_id = p_actor_user_id
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED_TRIP_ACCESS';
  END IF;

  v_remaining := v_contrib.amount_paise - v_contrib.deposited_amount_paise;
  IF p_deposit_amount_paise > v_remaining THEN
    RAISE EXCEPTION 'DEPOSIT_EXCEEDS_REMAINING: remaining %', v_remaining;
  END IF;

  SELECT * INTO v_wallet FROM public.wallets WHERE trip_id = v_contrib.trip_id FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.wallets (trip_id, balance_paise) VALUES (v_contrib.trip_id, 0)
    RETURNING * INTO v_wallet;
  END IF;

  INSERT INTO public.wallet_transactions (
    trip_id, type, amount_paise, direction, title, member_id, linked_contribution_id, note, authorized_by, occurred_at
  ) VALUES (
    v_contrib.trip_id,
    CASE WHEN v_contrib.is_additional THEN 'additional_contribution' ELSE 'contribution' END,
    p_deposit_amount_paise,
    'inflow',
    'Wallet deposit from collected contribution',
    v_contrib.member_id,
    v_contrib.id,
    p_note,
    p_actor_user_id,
    now()
  ) RETURNING id INTO v_tx_id;

  v_new_deposited := v_contrib.deposited_amount_paise + p_deposit_amount_paise;

  UPDATE public.contributions
  SET
    deposited_amount_paise = v_new_deposited,
    deposit_status = CASE WHEN v_new_deposited >= amount_paise THEN 'deposited' ELSE 'partially_deposited' END,
    status = CASE WHEN v_new_deposited >= amount_paise THEN 'confirmed' ELSE status END,
    deposit_transaction_id = v_tx_id,
    version = version + 1,
    updated_at = now()
  WHERE id = p_contribution_id
  RETURNING * INTO v_contrib;

  UPDATE public.wallets
  SET balance_paise = balance_paise + p_deposit_amount_paise, version = version + 1, updated_at = now()
  WHERE id = v_wallet.id;

  RETURN v_contrib;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
