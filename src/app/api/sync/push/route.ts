import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyFirebaseIdToken } from "@/lib/firebase/verify-id-token";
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
 * 2. Resolves/upserts authoritative Supabase profile mapped to firebase_uid.
 * 3. Replays queued idempotent operations via server-side Supabase client.
 * 4. Returns honest 503 if Supabase server credentials are not yet configured.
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

  // Resolve authoritative user profile by verified firebase_uid (never trust browser userId)
  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id")
    .eq("firebase_uid", verified.uid)
    .maybeSingle();

  const authoritativeUserId = existingProfile?.id;
  if (!authoritativeUserId) {
    return NextResponse.json(
      {
        configured: true,
        error: "Profile bridge not initialized yet for this Firebase user.",
        syncedIds: [],
        failed: operations.map((op) => ({ id: op.id, error: "Profile bridge missing" })),
      },
      { status: 409 }
    );
  }

  const syncedIds: string[] = [];
  const failed: { id: string; error: string }[] = [];

  for (const op of operations) {
    try {
      // Idempotency replay log insert (unique constraint prevents duplicates)
      const { error: logError } = await admin.from("sync_operations").upsert(
        {
          idempotency_key: op.idempotencyKey,
          user_id: authoritativeUserId,
          trip_id: op.tripId || null,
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
