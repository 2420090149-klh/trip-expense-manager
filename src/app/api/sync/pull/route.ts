import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyFirebaseIdToken } from "@/lib/firebase/verify-id-token";
import {
  ensureProfileForFirebaseUser,
  formatSupabaseError,
  getServerSupabaseEnv,
} from "@/lib/supabase/firebase-bridge";
import appletConfig from "../../../../../firebase-applet-config.json";

const FIREBASE_PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || appletConfig.projectId;

function initialsFrom(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "TM";
}

/**
 * Trusted server-side cloud pull endpoint.
 * Fetches ALL trips the authenticated Firebase user belongs to, along with
 * members, contributions, expenses (with payers & shares), wallet transactions,
 * and settlements so every joined phone sees live, identical data.
 */
export async function GET(request: Request) {
  const env = getServerSupabaseEnv();
  if (!env) {
    return NextResponse.json({ configured: false, ok: false }, { status: 503 });
  }
  const { url: supabaseUrl, serviceKey: serviceRoleKey } = env;

  const authHeader = request.headers.get("authorization") || "";
  const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!idToken) {
    return NextResponse.json({ configured: true, ok: false, error: "Missing auth token." }, { status: 401 });
  }

  let verified;
  try {
    verified = await verifyFirebaseIdToken(idToken, FIREBASE_PROJECT_ID);
  } catch (err) {
    return NextResponse.json(
      { configured: true, ok: false, error: err instanceof Error ? err.message : "Invalid token." },
      { status: 401 }
    );
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let profile;
  try {
    profile = await ensureProfileForFirebaseUser(admin, verified);
  } catch (err) {
    return NextResponse.json(
      { configured: true, ok: false, error: formatSupabaseError(err, serviceRoleKey, supabaseUrl) },
      { status: 500 }
    );
  }

  // Find all trip IDs where this user is a member or creator
  const [{ data: memberRows }, { data: createdTrips }] = await Promise.all([
    admin.from("trip_members").select("trip_id").eq("user_id", profile.id),
    admin.from("trips").select("id").eq("created_by", profile.id),
  ]);

  const tripIdSet = new Set<string>();
  for (const r of memberRows || []) if (r.trip_id) tripIdSet.add(r.trip_id);
  for (const r of createdTrips || []) if (r.id) tripIdSet.add(r.id);

  const tripIds = Array.from(tripIdSet);
  if (tripIds.length === 0) {
    return NextResponse.json({
      configured: true,
      ok: true,
      profileId: profile.id,
      trips: [],
      members: [],
      contributions: [],
      expenses: [],
      walletTransactions: [],
      settlements: [],
    });
  }

  const [
    { data: tripsRows },
    { data: inviteRows },
    { data: membersRows },
    { data: contribRows },
    { data: expenseRows },
    { data: walletTxRows },
    { data: settlementRows },
  ] = await Promise.all([
    admin.from("trips").select("*").in("id", tripIds),
    admin.from("trip_invitations").select("trip_id, token, revoked_at").in("trip_id", tripIds),
    admin.from("trip_members").select("*").in("trip_id", tripIds),
    admin.from("contributions").select("*").in("trip_id", tripIds),
    admin.from("expenses").select("*").in("trip_id", tripIds),
    admin.from("wallet_transactions").select("*").in("trip_id", tripIds),
    admin.from("settlements").select("*").in("trip_id", tripIds),
  ]);

  const expenseIds = (expenseRows || []).map((e) => e.id);
  const [{ data: payerRows }, { data: shareRows }] =
    expenseIds.length > 0
      ? await Promise.all([
          admin.from("expense_payers").select("*").in("expense_id", expenseIds),
          admin.from("expense_shares").select("*").in("expense_id", expenseIds),
        ])
      : [{ data: [] }, { data: [] }];

  const inviteByTrip = new Map<string, string>();
  for (const inv of inviteRows || []) {
    if (!inv.revoked_at && inv.trip_id && inv.token) {
      inviteByTrip.set(inv.trip_id, inv.token);
    }
  }

  const payersByExpense = new Map<string, Record<string, unknown>[]>();
  for (const p of payerRows || []) {
    const list = payersByExpense.get(p.expense_id) || [];
    list.push({
      id: p.id,
      expenseId: p.expense_id,
      memberId: p.member_id,
      amountPaise: Number(p.amount_paise || 0),
    });
    payersByExpense.set(p.expense_id, list);
  }

  const sharesByExpense = new Map<string, Record<string, unknown>[]>();
  for (const s of shareRows || []) {
    const list = sharesByExpense.get(s.expense_id) || [];
    list.push({
      id: s.id,
      expenseId: s.expense_id,
      memberId: s.member_id,
      amountPaise: Number(s.amount_paise || 0),
      percentage: s.percentage != null ? Number(s.percentage) : undefined,
      shares: s.shares != null ? Number(s.shares) : undefined,
    });
    sharesByExpense.set(s.expense_id, list);
  }

  return NextResponse.json({
    configured: true,
    ok: true,
    profileId: profile.id,
    trips: (tripsRows || []).map((t) => ({
      id: t.id,
      name: t.name,
      destination: t.destination,
      description: t.description || "",
      startDate: t.start_date,
      endDate: t.end_date,
      currency: t.currency || "INR",
      budgetPaise: t.budget_paise != null ? Number(t.budget_paise) : undefined,
      coverImage: t.cover_image || "/images/jaipur.jpg",
      inviteCode: String(t.invite_code || "").toUpperCase(),
      inviteToken: inviteByTrip.get(t.id),
      status: t.status || "active",
      createdBy: t.created_by,
      walletManagerMemberId: t.wallet_manager_member_id || "",
      createdAt: t.created_at,
      updatedAt: t.updated_at,
    })),
    members: (membersRows || []).map((m) => ({
      id: m.id,
      tripId: m.trip_id,
      userId: m.user_id || undefined,
      name: m.name,
      email: m.email || undefined,
      avatarUrl: m.avatar_url || undefined,
      initials: initialsFrom(m.name || "TM"),
      avatarColor: m.avatar_color || "#0b5d44",
      role: m.role || "member",
      isWalletManager: Boolean(m.is_wallet_manager),
      targetContributionPaise:
        m.target_contribution_paise != null ? Number(m.target_contribution_paise) : 0,
      joinedAt: m.joined_at,
    })),
    contributions: (contribRows || []).map((c) => ({
      id: c.id,
      tripId: c.trip_id,
      memberId: c.member_id,
      recipientMemberId: c.recipient_member_id || undefined,
      recordedByMemberId: c.recorded_by_member_id || undefined,
      amountPaise: Number(c.amount_paise || 0),
      depositedAmountPaise:
        c.deposited_amount_paise != null ? Number(c.deposited_amount_paise) : 0,
      depositStatus: c.deposit_status || "deposited",
      status: c.status || "confirmed",
      isAdditional: Boolean(c.is_additional),
      paymentMethod: c.payment_method || "upi",
      reference: c.reference || undefined,
      note: c.note || undefined,
      contributedAt: c.contributed_at,
      createdBy: c.created_by,
      createdAt: c.created_at,
      updatedAt: c.updated_at,
    })),
    expenses: (expenseRows || []).map((e) => ({
      id: e.id,
      tripId: e.trip_id,
      title: e.title,
      description: e.description || undefined,
      category: e.category || "misc",
      amountPaise: Number(e.amount_paise || 0),
      paymentSource: e.payment_source || "shared_wallet",
      splitMethod: e.split_method || "equal",
      paidByMemberId: e.paid_by_member_id || undefined,
      payers: payersByExpense.get(e.id) || [],
      shares: sharesByExpense.get(e.id) || [],
      notes: e.notes || undefined,
      occurredAt: e.occurred_at,
      createdBy: e.created_by,
      createdAt: e.created_at,
      updatedAt: e.updated_at,
    })),
    walletTransactions: (walletTxRows || []).map((w) => ({
      id: w.id,
      tripId: w.trip_id,
      type: w.type,
      amountPaise: Number(w.amount_paise || 0),
      direction: w.direction,
      title: w.title,
      memberId: w.member_id || undefined,
      linkedExpenseId: w.linked_expense_id || undefined,
      linkedContributionId: w.linked_contribution_id || undefined,
      note: w.note || undefined,
      authorizedBy: w.authorized_by || undefined,
      occurredAt: w.occurred_at,
      createdAt: w.created_at,
    })),
    settlements: (settlementRows || []).map((s) => ({
      id: s.id,
      tripId: s.trip_id,
      fromMemberId: s.from_member_id,
      toMemberId: s.to_member_id,
      amountPaise: Number(s.amount_paise || 0),
      status: s.status || "completed",
      settledAt: s.settled_at,
      paymentMethod: s.payment_method || "upi",
      note: s.note || undefined,
      createdBy: s.created_by,
      createdAt: s.created_at,
    })),
  });
}
