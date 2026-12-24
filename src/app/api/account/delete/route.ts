import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyFirebaseIdToken } from "@/lib/firebase/verify-id-token";
import appletConfig from "../../../../../firebase-applet-config.json";

const FIREBASE_PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || appletConfig.projectId;

/**
 * Trusted server-side account deletion endpoint.
 * Anonymizes personal PII while preserving financial ledger integrity for other trip members.
 * Never deletes trips that have other participating members.
 */
export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey || supabaseUrl.includes("your-project-ref")) {
    return NextResponse.json(
      {
        configured: false,
        message:
          "Local profile anonymized/removed. Cloud account deletion requires Supabase server credentials (NEXT_PUBLIC_SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY).",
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

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: profile } = await admin
    .from("profiles")
    .select("id")
    .eq("firebase_uid", verified.uid)
    .maybeSingle();

  if (!profile) {
    return NextResponse.json({ ok: true, message: "No cloud profile found to remove." });
  }

  // Anonymize PII while keeping immutable financial ledger entries intact for co-travelers
  const { error } = await admin
    .from("profiles")
    .update({
      full_name: "Deleted Traveler",
      email: `deleted-${profile.id}@anonymized.invalid`,
      avatar_url: null,
      deleted_at: new Date().toISOString(),
    })
    .eq("id", profile.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    message: "Cloud profile anonymized while preserving shared trip financial records.",
  });
}
