-- TripMate Complete Relational Schema (PostgreSQL / Supabase)
-- Run in Supabase SQL Editor or via `supabase db push`
-- All monetary amounts are stored as BIGINT integer paise (minor currency units)
-- to guarantee zero floating-point rounding drift.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. User Profiles (linked to Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  avatar_url TEXT,
  preferred_currency TEXT NOT NULL DEFAULT 'INR',
  theme_preference TEXT NOT NULL DEFAULT 'system' CHECK (theme_preference IN ('light', 'dark', 'system')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Auto-create profile on first Google OAuth or Email sign-up (no duplicates)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. Trips
CREATE TABLE IF NOT EXISTS public.trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  destination TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  budget_paise BIGINT CHECK (budget_paise IS NULL OR budget_paise >= 0),
  cover_image TEXT,
  invite_code CHAR(6) NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'upcoming', 'completed')),
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  wallet_manager_member_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trips_invite_code ON public.trips(invite_code);
CREATE INDEX IF NOT EXISTS idx_trips_created_by ON public.trips(created_by);

-- 3. Trip Members (Wallet manager is a normal row with is_wallet_manager = true)
CREATE TABLE IF NOT EXISTS public.trip_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  email TEXT,
  avatar_url TEXT,
  avatar_color TEXT NOT NULL DEFAULT '#059669',
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  is_wallet_manager BOOLEAN NOT NULL DEFAULT false,
  target_contribution_paise BIGINT DEFAULT 0 CHECK (target_contribution_paise >= 0),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (trip_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_trip_members_trip_id ON public.trip_members(trip_id);
CREATE INDEX IF NOT EXISTS idx_trip_members_user_id ON public.trip_members(user_id);

-- 4. Shared Wallet Contributions (Separate ledger from personal payments)
CREATE TABLE IF NOT EXISTS public.contributions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.trip_members(id) ON DELETE RESTRICT,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'pending', 'cancelled')),
  is_additional BOOLEAN NOT NULL DEFAULT false,
  payment_method TEXT NOT NULL DEFAULT 'upi' CHECK (payment_method IN ('upi', 'bank_transfer', 'cash', 'card', 'other')),
  reference TEXT,
  note TEXT,
  proof_url TEXT,
  contributed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contributions_trip_id ON public.contributions(trip_id);
CREATE INDEX IF NOT EXISTS idx_contributions_member_id ON public.contributions(member_id);

-- 5. Receipts (uploaded to Supabase Storage private bucket 'receipts')
CREATE TABLE IF NOT EXISTS public.receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  merchant TEXT,
  extracted_amount_paise BIGINT CHECK (extracted_amount_paise IS NULL OR extracted_amount_paise >= 0),
  extracted_tax_paise BIGINT CHECK (extracted_tax_paise IS NULL OR extracted_tax_paise >= 0),
  extracted_date DATE,
  line_items JSONB DEFAULT '[]'::jsonb,
  raw_ocr_text TEXT,
  verified BOOLEAN NOT NULL DEFAULT false,
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_receipts_trip_id ON public.receipts(trip_id);

-- 6. Expenses
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL CHECK (category IN ('food','accommodation','transportation','fuel','shopping','activities','tickets','groceries','misc')),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  payment_source TEXT NOT NULL CHECK (payment_source IN ('shared_wallet', 'personal', 'multiple_payers')),
  split_method TEXT NOT NULL CHECK (split_method IN ('equal','unequal','percentage','shares','custom','individual','multiple_payers')),
  paid_by_member_id UUID REFERENCES public.trip_members(id),
  receipt_id UUID REFERENCES public.receipts(id) ON DELETE SET NULL,
  notes TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_expenses_trip_id ON public.expenses(trip_id);
CREATE INDEX IF NOT EXISTS idx_expenses_category ON public.expenses(category);
CREATE INDEX IF NOT EXISTS idx_expenses_occurred_at ON public.expenses(occurred_at DESC);

-- 7. Expense Payers (tracks each payer separately for multi-payer & personal bills)
CREATE TABLE IF NOT EXISTS public.expense_payers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id UUID NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.trip_members(id) ON DELETE RESTRICT,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  UNIQUE (expense_id, member_id)
);

-- 8. Expense Shares (exact integer paise allocations; sum ALWAYS equals expense.amount_paise)
CREATE TABLE IF NOT EXISTS public.expense_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id UUID NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.trip_members(id) ON DELETE RESTRICT,
  amount_paise BIGINT NOT NULL CHECK (amount_paise >= 0),
  percentage NUMERIC(7,4),
  shares NUMERIC(10,4),
  UNIQUE (expense_id, member_id)
);

-- 9. Shared Wallet Transactions Ledger
CREATE TABLE IF NOT EXISTS public.wallet_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('contribution','additional_contribution','wallet_expense','refund','adjustment')),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  direction TEXT NOT NULL CHECK (direction IN ('inflow', 'outflow')),
  title TEXT NOT NULL,
  member_id UUID REFERENCES public.trip_members(id),
  linked_expense_id UUID REFERENCES public.expenses(id) ON DELETE SET NULL,
  linked_contribution_id UUID REFERENCES public.contributions(id) ON DELETE SET NULL,
  note TEXT,
  authorized_by UUID REFERENCES public.profiles(id),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wallet_tx_trip_id ON public.wallet_transactions(trip_id);

-- 10. Settlements (personal obligations only; never created from shared wallet expenses)
CREATE TABLE IF NOT EXISTS public.settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  from_member_id UUID NOT NULL REFERENCES public.trip_members(id) ON DELETE RESTRICT,
  to_member_id UUID NOT NULL REFERENCES public.trip_members(id) ON DELETE RESTRICT,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'pending')),
  payment_method TEXT DEFAULT 'upi',
  note TEXT,
  idempotency_key TEXT UNIQUE,
  settled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by UUID NOT NULL REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (from_member_id <> to_member_id)
);

CREATE INDEX IF NOT EXISTS idx_settlements_trip_id ON public.settlements(trip_id);

-- 11. Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID REFERENCES public.trips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('member','contribution','expense','receipt','settlement','trip','sync')),
  read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 12. Activity Audit Logs
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  actor_name TEXT NOT NULL,
  actor_user_id UUID REFERENCES public.profiles(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  amount_paise BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_activity_trip_id ON public.activity_logs(trip_id, created_at DESC);

-- 13. Offline Sync Operations (idempotent replay log)
CREATE TABLE IF NOT EXISTS public.sync_operations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  trip_id UUID REFERENCES public.trips(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('create', 'update', 'delete')),
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'synced',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  synced_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Helper: membership check for RLS
CREATE OR REPLACE FUNCTION public.is_trip_member(target_trip_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.trip_members
    WHERE trip_id = target_trip_id AND user_id = auth.uid()
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.is_trip_admin(target_trip_id UUID)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.trip_members
    WHERE trip_id = target_trip_id AND user_id = auth.uid() AND role = 'admin'
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Enable Row Level Security on ALL tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contributions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_payers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_operations ENABLE ROW LEVEL SECURITY;

-- Policies
CREATE POLICY "Users can view own profile" ON public.profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE USING (auth.uid() = id);

CREATE POLICY "Members can view trips" ON public.trips FOR SELECT USING (public.is_trip_member(id) OR created_by = auth.uid());
CREATE POLICY "Authenticated users can create trips" ON public.trips FOR INSERT WITH CHECK (auth.uid() = created_by);
CREATE POLICY "Admins can update trips" ON public.trips FOR UPDATE USING (public.is_trip_admin(id));
CREATE POLICY "Admins can delete trips" ON public.trips FOR DELETE USING (public.is_trip_admin(id));

CREATE POLICY "Members can view trip members" ON public.trip_members FOR SELECT USING (public.is_trip_member(trip_id));
CREATE POLICY "Admins can manage members" ON public.trip_members FOR INSERT WITH CHECK (public.is_trip_admin(trip_id) OR user_id = auth.uid());
CREATE POLICY "Admins can update members" ON public.trip_members FOR UPDATE USING (public.is_trip_admin(trip_id));
CREATE POLICY "Admins can remove members" ON public.trip_members FOR DELETE USING (public.is_trip_admin(trip_id));

CREATE POLICY "Members can view contributions" ON public.contributions FOR SELECT USING (public.is_trip_member(trip_id));
CREATE POLICY "Members can record contributions" ON public.contributions FOR INSERT WITH CHECK (public.is_trip_member(trip_id));
CREATE POLICY "Creator or admin can update contributions" ON public.contributions FOR UPDATE USING (created_by = auth.uid() OR public.is_trip_admin(trip_id));

CREATE POLICY "Members can view expenses" ON public.expenses FOR SELECT USING (public.is_trip_member(trip_id));
CREATE POLICY "Members can add expenses" ON public.expenses FOR INSERT WITH CHECK (public.is_trip_member(trip_id));
CREATE POLICY "Creator or admin can update expenses" ON public.expenses FOR UPDATE USING (created_by = auth.uid() OR public.is_trip_admin(trip_id));
CREATE POLICY "Creator or admin can delete expenses" ON public.expenses FOR DELETE USING (created_by = auth.uid() OR public.is_trip_admin(trip_id));

CREATE POLICY "Members can view expense payers" ON public.expense_payers FOR SELECT USING (EXISTS (SELECT 1 FROM public.expenses e WHERE e.id = expense_id AND public.is_trip_member(e.trip_id)));
CREATE POLICY "Members can insert expense payers" ON public.expense_payers FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM public.expenses e WHERE e.id = expense_id AND public.is_trip_member(e.trip_id)));

CREATE POLICY "Members can view expense shares" ON public.expense_shares FOR SELECT USING (EXISTS (SELECT 1 FROM public.expenses e WHERE e.id = expense_id AND public.is_trip_member(e.trip_id)));
CREATE POLICY "Members can insert expense shares" ON public.expense_shares FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM public.expenses e WHERE e.id = expense_id AND public.is_trip_member(e.trip_id)));

CREATE POLICY "Members can view wallet tx" ON public.wallet_transactions FOR SELECT USING (public.is_trip_member(trip_id));
CREATE POLICY "Members can insert wallet tx" ON public.wallet_transactions FOR INSERT WITH CHECK (public.is_trip_member(trip_id));

CREATE POLICY "Members can view settlements" ON public.settlements FOR SELECT USING (public.is_trip_member(trip_id));
CREATE POLICY "Members can record settlements" ON public.settlements FOR INSERT WITH CHECK (public.is_trip_member(trip_id));

CREATE POLICY "Members can view receipts" ON public.receipts FOR SELECT USING (public.is_trip_member(trip_id));
CREATE POLICY "Members can upload receipts" ON public.receipts FOR INSERT WITH CHECK (public.is_trip_member(trip_id));

CREATE POLICY "Users see own notifications" ON public.notifications FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "Users update own notifications" ON public.notifications FOR UPDATE USING (user_id = auth.uid());

CREATE POLICY "Members view activity logs" ON public.activity_logs FOR SELECT USING (public.is_trip_member(trip_id));
CREATE POLICY "Members insert activity logs" ON public.activity_logs FOR INSERT WITH CHECK (public.is_trip_member(trip_id));

CREATE POLICY "Users manage own sync ops" ON public.sync_operations FOR ALL USING (user_id = auth.uid());
