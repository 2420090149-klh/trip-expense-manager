import crypto from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { VerifiedFirebaseToken } from "@/lib/firebase/verify-id-token";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DEFAULT_SUPABASE_URL = "https://voclqubnrmqdohxorqxy.supabase.co";
const LEGACY_WRONG_HOST = "kgitkwmunvqszorlswcz.supabase.co";

export function getServerSupabaseEnv(): { url: string; serviceKey: string } | null {
  const rawUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .replace(/\/+$/, "");
  const url =
    !rawUrl || rawUrl.includes("your-project-ref") || rawUrl.includes(LEGACY_WRONG_HOST)
      ? DEFAULT_SUPABASE_URL
      : rawUrl;
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  if (!serviceKey) {
    return null;
  }
  return { url, serviceKey };
}

export function formatSupabaseError(err: unknown, serviceKey: string, supabaseUrl?: string): string {
  const raw = err instanceof Error ? err.message : "Supabase request failed.";
  if (/invalid api key/i.test(raw)) {
    const kind = serviceKey.startsWith("sb_publishable_")
      ? "sb_publishable_ (wrong key — use secret/service_role)"
      : serviceKey.startsWith("sb_secret_")
      ? "sb_secret_"
      : serviceKey.startsWith("eyJ")
      ? "legacy JWT (eyJ...)"
      : "unrecognized format";
    let host = "unknown-host";
    try {
      if (supabaseUrl) host = new URL(supabaseUrl).host;
    } catch {
      host = supabaseUrl || "invalid-url";
    }
    const stage = raw.includes("[REST]")
      ? "[REST] "
      : raw.includes("[Auth Admin]")
      ? "[Auth Admin] "
      : "";
    return `${stage}Supabase (${host}) rejected SUPABASE_SERVICE_ROLE_KEY (${kind}, len ${serviceKey.length}). Replace it in Vercel with the legacy service_role key (eyJ...) from voclqubnrmqdohxorqxy and redeploy.`;
  }
  return raw;
}

/**
 * Converts any string ID (like "trip_1a2b3c4d5e6f") into a deterministic, valid UUID.
 * Already-valid UUIDs are returned unchanged.
 */
export function toUuid(raw: string): string {
  if (UUID_REGEX.test(raw)) return raw.toLowerCase();
  const hex = crypto.createHash("sha256").update(`tripmate:${raw}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Resolves or creates a real Supabase profile (backed by auth.users) for a verified Firebase user.
 * Never trusts browser-supplied user IDs.
 */
export async function ensureProfileForFirebaseUser(
  admin: SupabaseClient,
  verified: VerifiedFirebaseToken,
  fallbackName?: string
): Promise<{ id: string; fullName: string; email: string }> {
  const email = (verified.email || `${verified.uid}@firebase.tripmate.local`).toLowerCase();
  const displayName =
    fallbackName?.trim() || verified.name?.trim() || email.split("@")[0] || "Traveler";

  // 1. Check by firebase_uid
  const { data: byUid, error: byUidErr } = await admin
    .from("profiles")
    .select("id, full_name, email")
    .eq("firebase_uid", verified.uid)
    .maybeSingle();

  if (byUidErr) {
    throw new Error(`[REST] ${byUidErr.message}`);
  }

  if (byUid?.id) {
    return {
      id: byUid.id,
      fullName: byUid.full_name || displayName,
      email: byUid.email || email,
    };
  }

  // 2. Check by email and attach firebase_uid
  const { data: byEmail } = await admin
    .from("profiles")
    .select("id, full_name, email")
    .eq("email", email)
    .maybeSingle();

  if (byEmail?.id) {
    await admin
      .from("profiles")
      .update({ firebase_uid: verified.uid, updated_at: new Date().toISOString() })
      .eq("id", byEmail.id);
    return {
      id: byEmail.id,
      fullName: byEmail.full_name || displayName,
      email: byEmail.email || email,
    };
  }

  // 3. Create Supabase Auth user (satisfies profiles.id FK -> auth.users.id)
  const { data: createdAuth, error: authErr } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: {
      full_name: displayName,
      firebase_uid: verified.uid,
    },
  });

  if (authErr || !createdAuth?.user?.id) {
    // Handle race / existing auth user whose profile row wasn't created yet
    const { data: listData } = await admin.auth.admin.listUsers({ perPage: 200 });
    const existingAuth = listData?.users?.find((u) => u.email?.toLowerCase() === email);
    if (!existingAuth?.id) {
      throw new Error(`[Auth Admin] ${authErr?.message || "Could not provision Supabase user for Firebase login."}`);
    }
    const { error: upsertErr } = await admin.from("profiles").upsert(
      {
        id: existingAuth.id,
        firebase_uid: verified.uid,
        full_name: displayName,
        email,
      },
      { onConflict: "id" }
    );
    if (upsertErr) throw upsertErr;
    return { id: existingAuth.id, fullName: displayName, email };
  }

  const userId = createdAuth.user.id;
  await admin.from("profiles").upsert(
    {
      id: userId,
      firebase_uid: verified.uid,
      full_name: displayName,
      email,
    },
    { onConflict: "id" }
  );

  return { id: userId, fullName: displayName, email };
}
