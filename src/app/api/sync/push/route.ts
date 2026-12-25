import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyFirebaseIdToken } from "@/lib/firebase/verify-id-token";
import {
  ensureProfileForFirebaseUser,
  formatSupabaseError,
  getServerSupabaseEnv,
  toUuid,
} from "@/lib/supabase/firebase-bridge";
import appletConfig from "../../../../../firebase-applet-config.json";

const FIREBASE_PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || appletConfig.projectId;

interface PushOperation {
  id: string;
  idempotencyKey: string;
  tripId?: string;
  entityType: string;
  entityId: string;
  operation: "create" | "update" | "delete";
  payload: unknown;
}

/**
 * Trusted server-side sync endpoint.
 * Persists trips, members, contributions, expenses (with payers & shares),
 * wallet transactions, settlements, and activity logs into PostgreSQL
 * using deterministic UUIDs so all members across all phones stay in sync.
 */
export async function POST(request: Request) {
  const env = getServerSupabaseEnv();
  if (!env) {
    return NextResponse.json(
      {
        configured: false,
        syncedIds: [],
        failed: [],
        message:
          "Supabase cloud sync is not configured on the server yet. Add SUPABASE_SERVICE_ROLE_KEY in Vercel.",
      },
      { status: 503 }
    );
  }
  const { url: supabaseUrl, serviceKey: serviceRoleKey } = env;

  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return NextResponse.json({ error: "Missing Authorization Bearer token." }, { status: 401 });
  }

  let verified;
  try {
    verified = await verifyFirebaseIdToken(token, FIREBASE_PROJECT_ID);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid Firebase ID token." },
      { status: 401 }
    );
  }

  let body: { operations?: PushOperation[] };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const operations = Array.isArray(body.operations) ? body.operations.slice(0, 150) : [];
  if (operations.length === 0) {
    return NextResponse.json({ configured: true, syncedIds: [], failed: [] });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let profile;
  try {
    profile = await ensureProfileForFirebaseUser(admin, verified);
  } catch (err) {
    const formatted = formatSupabaseError(err, serviceRoleKey, supabaseUrl);
    return NextResponse.json(
      {
        configured: true,
        error: formatted,
        syncedIds: [],
        failed: operations.map((op) => ({ id: op.id, error: formatted })),
      },
      { status: 500 }
    );
  }

  const authoritativeUserId = profile.id;
  const syncedIds: string[] = [];
  const failed: { id: string; error: string }[] = [];

  for (const op of operations) {
    try {
      const payload = (op.payload || {}) as Record<string, unknown>;
      const rawTripId = op.tripId || (typeof payload.tripId === "string" ? payload.tripId : "");
      const dbTripId = rawTripId ? toUuid(rawTripId) : null;

      // 1. TRIP
      if (op.entityType === "trip" && op.operation === "create") {
        const tripData = (payload.trip || payload) as Record<string, unknown>;
        const creatorMember = (payload.creatorMember || {}) as Record<string, unknown>;
        const tId = String(tripData.id || op.entityId);
        const mappedTripId = toUuid(tId);
        const rawCreatorId = String(
          creatorMember.id || tripData.walletManagerMemberId || `${tId}_creator`
        );
        const mappedCreatorId = toUuid(rawCreatorId);
        const inviteCode = String(tripData.inviteCode || "").trim().toUpperCase();

        if (inviteCode.length === 6) {
          const { error: tripErr } = await admin.from("trips").upsert(
            {
              id: mappedTripId,
              name: String(tripData.name || "Shared Trip"),
              destination: String(tripData.destination || ""),
              description: String(tripData.description || ""),
              start_date: String(tripData.startDate || new Date().toISOString().slice(0, 10)),
              end_date: String(tripData.endDate || new Date().toISOString().slice(0, 10)),
              currency: String(tripData.currency || "INR"),
              budget_paise: typeof tripData.budgetPaise === "number" ? tripData.budgetPaise : null,
              cover_image:
                typeof tripData.coverImage === "string" ? tripData.coverImage : "/images/jaipur.jpg",
              invite_code: inviteCode,
              status: String(tripData.status || "active"),
              created_by: authoritativeUserId,
              wallet_manager_member_id: mappedCreatorId,
            },
            { onConflict: "id" }
          );
          if (tripErr) throw tripErr;

          await admin.from("trip_members").upsert(
            {
              id: mappedCreatorId,
              trip_id: mappedTripId,
              user_id: authoritativeUserId,
              name: String(creatorMember.name || profile.fullName),
              email: profile.email,
              role: "admin",
              is_wallet_manager: true,
              target_contribution_paise:
                typeof creatorMember.targetContributionPaise === "number"
                  ? creatorMember.targetContributionPaise
                  : 0,
            },
            { onConflict: "trip_id,user_id" }
          );

          await admin.from("wallets").upsert(
            { trip_id: mappedTripId, balance_paise: 0 },
            { onConflict: "trip_id", ignoreDuplicates: true }
          );

          const inviteToken =
            typeof tripData.inviteToken === "string" ? tripData.inviteToken.trim() : "";
          if (inviteToken) {
            await admin.from("trip_invitations").upsert(
              {
                trip_id: mappedTripId,
                token: inviteToken,
                created_by: authoritativeUserId,
              },
              { onConflict: "token" }
            );
          }
        }
      } else if (op.entityType === "trip" && op.operation === "update" && dbTripId) {
        const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
        if (typeof payload.inviteToken === "string" && payload.inviteToken.trim()) {
          await admin.from("trip_invitations").upsert(
            {
              trip_id: dbTripId,
              token: payload.inviteToken.trim(),
              created_by: authoritativeUserId,
            },
            { onConflict: "token" }
          );
        }
        if (typeof payload.walletManagerMemberId === "string") {
          patch.wallet_manager_member_id = toUuid(payload.walletManagerMemberId);
        }
        if (typeof payload.name === "string") patch.name = payload.name;
        if (typeof payload.status === "string") patch.status = payload.status;
        if (Object.keys(patch).length > 1) {
          await admin.from("trips").update(patch).eq("id", dbTripId);
        }
      } else if (op.entityType === "trip" && op.operation === "delete") {
        const mappedTripId = toUuid(op.entityId);
        await admin.from("trips").delete().eq("id", mappedTripId).eq("created_by", authoritativeUserId);
      }

      // 2. MEMBER
      else if (op.entityType === "member" && op.operation === "create" && dbTripId) {
        const mId = toUuid(String(payload.id || op.entityId));
        const { error: memErr } = await admin.from("trip_members").upsert(
          {
            id: mId,
            trip_id: dbTripId,
            user_id: payload.userId === "local_demo" ? null : payload.userId ? authoritativeUserId : null,
            name: String(payload.name || "Member"),
            email: typeof payload.email === "string" ? payload.email : null,
            avatar_url: typeof payload.avatarUrl === "string" ? payload.avatarUrl : null,
            avatar_color: typeof payload.avatarColor === "string" ? payload.avatarColor : "#0b5d44",
            role: payload.role === "admin" ? "admin" : "member",
            is_wallet_manager: Boolean(payload.isWalletManager),
            target_contribution_paise:
              typeof payload.targetContributionPaise === "number"
                ? payload.targetContributionPaise
                : 0,
            joined_at:
              typeof payload.joinedAt === "string" ? payload.joinedAt : new Date().toISOString(),
          },
          { onConflict: "id" }
        );
        if (memErr && !/duplicate key/i.test(memErr.message)) throw memErr;
      } else if (op.entityType === "member" && op.operation === "update") {
        const mId = toUuid(op.entityId);
        const patch: Record<string, unknown> = {};
        if (payload.role === "admin" || payload.role === "member") patch.role = payload.role;
        if (typeof payload.isWalletManager === "boolean")
          patch.is_wallet_manager = payload.isWalletManager;
        if (typeof payload.targetContributionPaise === "number")
          patch.target_contribution_paise = payload.targetContributionPaise;
        if (Object.keys(patch).length > 0) {
          await admin.from("trip_members").update(patch).eq("id", mId);
        }
      } else if (op.entityType === "member" && op.operation === "delete") {
        await admin.from("trip_members").delete().eq("id", toUuid(op.entityId));
      }

      // 3. CONTRIBUTION
      else if (
        op.entityType === "contribution" &&
        (op.operation === "create" || op.operation === "update") &&
        dbTripId
      ) {
        const cId = toUuid(String(payload.id || op.entityId));
        if (typeof payload.memberId === "string" && typeof payload.amountPaise === "number") {
          const { error: cErr } = await admin.from("contributions").upsert(
            {
              id: cId,
              trip_id: dbTripId,
              member_id: toUuid(payload.memberId),
              recipient_member_id:
                typeof payload.recipientMemberId === "string"
                  ? toUuid(payload.recipientMemberId)
                  : null,
              recorded_by_member_id:
                typeof payload.recordedByMemberId === "string"
                  ? toUuid(payload.recordedByMemberId)
                  : null,
              amount_paise: Math.max(1, Math.round(payload.amountPaise)),
              deposited_amount_paise:
                typeof payload.depositedAmountPaise === "number"
                  ? Math.max(0, Math.round(payload.depositedAmountPaise))
                  : 0,
              deposit_status:
                typeof payload.depositStatus === "string" ? payload.depositStatus : "deposited",
              status: typeof payload.status === "string" ? payload.status : "confirmed",
              is_additional: Boolean(payload.isAdditional),
              payment_method:
                typeof payload.paymentMethod === "string" ? payload.paymentMethod : "upi",
              reference: typeof payload.reference === "string" ? payload.reference : null,
              note: typeof payload.note === "string" ? payload.note : null,
              contributed_at:
                typeof payload.contributedAt === "string"
                  ? payload.contributedAt
                  : new Date().toISOString(),
              created_by: authoritativeUserId,
              idempotency_key: op.idempotencyKey,
            },
            { onConflict: "id" }
          );
          if (cErr) throw cErr;
        }
      }

      // 4. EXPENSE (+ PAYERS + SHARES)
      else if (op.entityType === "expense" && op.operation === "create" && dbTripId) {
        const eId = toUuid(String(payload.id || op.entityId));
        const amountPaise =
          typeof payload.amountPaise === "number" ? Math.max(1, Math.round(payload.amountPaise)) : 0;
        if (amountPaise > 0) {
          const { error: eErr } = await admin.from("expenses").upsert(
            {
              id: eId,
              trip_id: dbTripId,
              title: String(payload.title || "Expense"),
              description: typeof payload.description === "string" ? payload.description : null,
              category: typeof payload.category === "string" ? payload.category : "misc",
              amount_paise: amountPaise,
              payment_source:
                typeof payload.paymentSource === "string" ? payload.paymentSource : "shared_wallet",
              split_method:
                typeof payload.splitMethod === "string" ? payload.splitMethod : "equal",
              paid_by_member_id:
                typeof payload.paidByMemberId === "string"
                  ? toUuid(payload.paidByMemberId)
                  : null,
              notes: typeof payload.notes === "string" ? payload.notes : null,
              occurred_at:
                typeof payload.occurredAt === "string"
                  ? payload.occurredAt
                  : new Date().toISOString(),
              created_by: authoritativeUserId,
              idempotency_key: op.idempotencyKey,
            },
            { onConflict: "id" }
          );
          if (eErr) throw eErr;

          const payers = Array.isArray(payload.payers)
            ? (payload.payers as Record<string, unknown>[])
            : [];
          for (const p of payers) {
            if (typeof p.memberId === "string" && typeof p.amountPaise === "number" && p.amountPaise > 0) {
              await admin.from("expense_payers").upsert(
                {
                  id: toUuid(String(p.id || `${eId}_${p.memberId}_payer`)),
                  expense_id: eId,
                  member_id: toUuid(p.memberId),
                  amount_paise: Math.round(p.amountPaise),
                },
                { onConflict: "expense_id,member_id" }
              );
            }
          }

          const shares = Array.isArray(payload.shares)
            ? (payload.shares as Record<string, unknown>[])
            : [];
          for (const s of shares) {
            if (typeof s.memberId === "string" && typeof s.amountPaise === "number") {
              await admin.from("expense_shares").upsert(
                {
                  id: toUuid(String(s.id || `${eId}_${s.memberId}_share`)),
                  expense_id: eId,
                  member_id: toUuid(s.memberId),
                  amount_paise: Math.max(0, Math.round(s.amountPaise)),
                  percentage: typeof s.percentage === "number" ? s.percentage : null,
                  shares: typeof s.shares === "number" ? s.shares : null,
                },
                { onConflict: "expense_id,member_id" }
              );
            }
          }
        }
      } else if (op.entityType === "expense" && op.operation === "delete") {
        await admin.from("expenses").delete().eq("id", toUuid(op.entityId));
      }

      // 5. WALLET TRANSACTION
      else if (op.entityType === "wallet_tx" && op.operation === "create" && dbTripId) {
        const wId = toUuid(String(payload.id || op.entityId));
        if (typeof payload.amountPaise === "number" && payload.amountPaise > 0) {
          await admin.from("wallet_transactions").upsert(
            {
              id: wId,
              trip_id: dbTripId,
              type: typeof payload.type === "string" ? payload.type : "adjustment",
              amount_paise: Math.round(payload.amountPaise),
              direction: payload.direction === "outflow" ? "outflow" : "inflow",
              title: String(payload.title || "Wallet transaction"),
              member_id:
                typeof payload.memberId === "string" ? toUuid(payload.memberId) : null,
              linked_expense_id:
                typeof payload.linkedExpenseId === "string"
                  ? toUuid(payload.linkedExpenseId)
                  : null,
              linked_contribution_id:
                typeof payload.linkedContributionId === "string"
                  ? toUuid(payload.linkedContributionId)
                  : null,
              note: typeof payload.note === "string" ? payload.note : null,
              authorized_by: authoritativeUserId,
              occurred_at:
                typeof payload.occurredAt === "string"
                  ? payload.occurredAt
                  : new Date().toISOString(),
            },
            { onConflict: "id" }
          );
        }
      }

      // 6. SETTLEMENT
      else if (op.entityType === "settlement" && op.operation === "create" && dbTripId) {
        const sId = toUuid(String(payload.id || op.entityId));
        if (
          typeof payload.fromMemberId === "string" &&
          typeof payload.toMemberId === "string" &&
          typeof payload.amountPaise === "number" &&
          payload.amountPaise > 0
        ) {
          await admin.from("settlements").upsert(
            {
              id: sId,
              trip_id: dbTripId,
              from_member_id: toUuid(payload.fromMemberId),
              to_member_id: toUuid(payload.toMemberId),
              amount_paise: Math.round(payload.amountPaise),
              status: payload.status === "pending" ? "pending" : "completed",
              payment_method:
                typeof payload.paymentMethod === "string" ? payload.paymentMethod : "upi",
              note: typeof payload.note === "string" ? payload.note : null,
              idempotency_key: op.idempotencyKey,
              settled_at:
                typeof payload.settledAt === "string"
                  ? payload.settledAt
                  : new Date().toISOString(),
              created_by: authoritativeUserId,
            },
            { onConflict: "id" }
          );
        }
      }

      // Audit log insert (unique idempotency_key prevents duplicates)
      const { error: logError } = await admin.from("sync_operations").upsert(
        {
          idempotency_key: op.idempotencyKey,
          user_id: authoritativeUserId,
          trip_id: null,
          entity_type: op.entityType,
          entity_id: op.entityId,
          operation: op.operation,
          payload: op.payload ?? {},
          status: "synced",
          synced_at: new Date().toISOString(),
        },
        { onConflict: "idempotency_key", ignoreDuplicates: true }
      );

      if (logError) throw logError;
      syncedIds.push(op.id);
    } catch (err) {
      failed.push({
        id: op.id,
        error: formatSupabaseError(err, serviceRoleKey, supabaseUrl),
      });
    }
  }

  return NextResponse.json({
    configured: true,
    syncedIds,
    failed,
    syncedAt: new Date().toISOString(),
  });
}
