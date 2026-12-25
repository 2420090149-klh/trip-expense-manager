import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyFirebaseIdToken } from "@/lib/firebase/verify-id-token";
import { ensureProfileForFirebaseUser, toUuid } from "@/lib/supabase/firebase-bridge";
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
 * Trusted server-side offline sync endpoint.
 * 1. Verifies Firebase ID token cryptographically (RS256).
 * 2. Resolves/creates authoritative Supabase profile mapped to firebase_uid.
 * 3. Persists trips, trip_members, and wallets directly into PostgreSQL so other phones can join!
 * 4. Records idempotent sync_operations audit row.
 */
export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey || supabaseUrl.includes("your-project-ref")) {
    return NextResponse.json(
      {
        configured: false,
        syncedIds: [],
        failed: [],
        message:
          "Supabase cloud sync is not configured on the server yet. Add NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to enable multi-device synchronization.",
      },
      { status: 503 }
    );
  }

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

  const operations = Array.isArray(body.operations) ? body.operations.slice(0, 100) : [];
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
    return NextResponse.json(
      {
        configured: true,
        error: err instanceof Error ? err.message : "Failed to initialize cloud profile.",
        syncedIds: [],
        failed: operations.map((op) => ({ id: op.id, error: "Profile bridge failed" })),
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

      // Persist Trip creation into real PostgreSQL tables so other phones can join by code!
      if (op.entityType === "trip" && op.operation === "create") {
        const tripData = (payload.trip || payload) as Record<string, unknown>;
        const creatorMember = (payload.creatorMember || {}) as Record<string, unknown>;
        const rawTripId = String(tripData.id || op.entityId);
        const dbTripId = toUuid(rawTripId);
        const rawCreatorMemberId = String(
          creatorMember.id || tripData.walletManagerMemberId || `${rawTripId}_creator`
        );
        const dbCreatorMemberId = toUuid(rawCreatorMemberId);
        const inviteCode = String(tripData.inviteCode || "").trim().toUpperCase();

        if (inviteCode.length === 6) {
          const { error: tripErr } = await admin.from("trips").upsert(
            {
              id: dbTripId,
              name: String(tripData.name || "Shared Trip"),
              destination: String(tripData.destination || ""),
              description: String(tripData.description || ""),
              start_date: String(tripData.startDate || new Date().toISOString().slice(0, 10)),
              end_date: String(tripData.endDate || new Date().toISOString().slice(0, 10)),
              currency: String(tripData.currency || "INR"),
              budget_paise: typeof tripData.budgetPaise === "number" ? tripData.budgetPaise : null,
              cover_image: typeof tripData.coverImage === "string" ? tripData.coverImage : "/images/jaipur.jpg",
              invite_code: inviteCode,
              status: String(tripData.status || "active"),
              created_by: authoritativeUserId,
              wallet_manager_member_id: dbCreatorMemberId,
            },
            { onConflict: "id" }
          );
          if (tripErr) throw tripErr;

          await admin.from("trip_members").upsert(
            {
              id: dbCreatorMemberId,
              trip_id: dbTripId,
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
            { trip_id: dbTripId, balance_paise: 0 },
            { onConflict: "trip_id", ignoreDuplicates: true }
          );

          const inviteToken = typeof tripData.inviteToken === "string" ? tripData.inviteToken.trim() : "";
          if (inviteToken) {
            await admin.from("trip_invitations").upsert(
              {
                trip_id: dbTripId,
                token: inviteToken,
                created_by: authoritativeUserId,
              },
              { onConflict: "token" }
            );
          }
        }
      }

      if (op.entityType === "trip" && op.operation === "delete") {
        const dbTripId = toUuid(op.entityId);
        await admin.from("trips").delete().eq("id", dbTripId).eq("created_by", authoritativeUserId);
      }

      // Idempotency replay log insert (unique constraint prevents duplicates)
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
        error: err instanceof Error ? err.message : "Sync operation failed",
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
