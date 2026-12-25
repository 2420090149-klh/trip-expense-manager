import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyFirebaseIdToken } from "@/lib/firebase/verify-id-token";
import appletConfig from "../../../../../firebase-applet-config.json";

const FIREBASE_PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || appletConfig.projectId;

/**
 * Trusted server-side endpoint to look up and join a trip across devices
 * by 6-character invitation code or secure invitation token.
 */
export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey || supabaseUrl.includes("your-project-ref")) {
    return NextResponse.json(
      {
        configured: false,
        ok: false,
        message:
          "Cloud trip sharing is not connected on the server yet. Add NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel to join trips created on other devices.",
      },
      { status: 503 }
    );
  }

  const authHeader = request.headers.get("authorization") || "";
  const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!idToken) {
    return NextResponse.json(
      { configured: true, ok: false, message: "Please sign in to join a trip." },
      { status: 401 }
    );
  }

  let verified;
  try {
    verified = await verifyFirebaseIdToken(idToken, FIREBASE_PROJECT_ID);
  } catch (err) {
    return NextResponse.json(
      {
        configured: true,
        ok: false,
        message: err instanceof Error ? err.message : "Invalid authentication token.",
      },
      { status: 401 }
    );
  }

  let body: { code?: string; token?: string; fullName?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { configured: true, ok: false, message: "Invalid JSON body." },
      { status: 400 }
    );
  }

  const cleanCode = (body.code || "").trim().toUpperCase();
  const cleanToken = (body.token || "").trim();

  if (!cleanToken && cleanCode.length !== 6) {
    return NextResponse.json(
      { configured: true, ok: false, message: "Invitation code must be exactly 6 characters." },
      { status: 400 }
    );
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Resolve trip by invite_token or uppercase invite_code
  const query = admin.from("trips").select("*");
  const { data: tripRow, error: tripError } = cleanToken
    ? await query.eq("invite_token", cleanToken).maybeSingle()
    : await query.eq("invite_code", cleanCode).maybeSingle();

  if (tripError || !tripRow) {
    return NextResponse.json(
      {
        configured: true,
        ok: false,
        message: `No trip found with ${cleanToken ? "that invitation link" : `code "${cleanCode}"`}.`,
      },
      { status: 404 }
    );
  }

  // Ensure profile exists for verified Firebase UID
  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id, full_name, email")
    .eq("firebase_uid", verified.uid)
    .maybeSingle();

  let profileId = existingProfile?.id as string | undefined;
  const displayName =
    existingProfile?.full_name || body.fullName?.trim() || verified.email?.split("@")[0] || "Traveler";

  if (!profileId) {
    const { data: createdProfile, error: profErr } = await admin
      .from("profiles")
      .insert({
        firebase_uid: verified.uid,
        email: verified.email || null,
        full_name: displayName,
      })
      .select("id")
      .single();

    if (profErr || !createdProfile) {
      return NextResponse.json(
        { configured: true, ok: false, message: "Could not create user profile." },
        { status: 500 }
      );
    }
    profileId = createdProfile.id;
  }

  // Prevent duplicate membership
  const { data: existingMembers } = await admin
    .from("trip_members")
    .select("*")
    .eq("trip_id", tripRow.id);

  const alreadyMember = (existingMembers || []).some((m) => m.user_id === profileId);

  if (!alreadyMember) {
    const { error: insertErr } = await admin.from("trip_members").insert({
      trip_id: tripRow.id,
      user_id: profileId,
      name: displayName,
      email: verified.email || null,
      role: "member",
      is_wallet_manager: false,
    });
    if (insertErr) {
      return NextResponse.json(
        { configured: true, ok: false, message: "Could not add you to this trip." },
        { status: 500 }
      );
    }
  }

  const { data: updatedMembers } = await admin
    .from("trip_members")
    .select("*")
    .eq("trip_id", tripRow.id);

  return NextResponse.json({
    configured: true,
    ok: true,
    alreadyMember,
    trip: tripRow,
    members: updatedMembers || [],
    message: alreadyMember
      ? `You're already a member of "${tripRow.name}".`
      : `Successfully joined "${tripRow.name}"!`,
  });
}
