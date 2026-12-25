import { NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { verifyFirebaseIdToken } from "@/lib/firebase/verify-id-token";
import { ensureProfileForFirebaseUser } from "@/lib/supabase/firebase-bridge";
import appletConfig from "../../../../../firebase-applet-config.json";

const FIREBASE_PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || appletConfig.projectId;

async function findTripByCodeOrToken(
  admin: SupabaseClient,
  cleanCode: string,
  cleanToken: string
) {
  // 1. Lookup by secure token in public.trip_invitations
  if (cleanToken) {
    const { data: inviteRow } = await admin
      .from("trip_invitations")
      .select("trip_id, revoked_at, expires_at")
      .eq("token", cleanToken)
      .maybeSingle();

    if (inviteRow && !inviteRow.revoked_at) {
      const notExpired =
        !inviteRow.expires_at || new Date(inviteRow.expires_at).getTime() > Date.now();
      if (notExpired) {
        const { data: tripRow } = await admin
          .from("trips")
          .select("*")
          .eq("id", inviteRow.trip_id)
          .maybeSingle();
        if (tripRow) return tripRow;
      }
    }
  }

  // 2. Fallback: lookup by 6-char invite_code in public.trips
  const codeCandidate = cleanCode || (cleanToken.length === 6 ? cleanToken.toUpperCase() : "");
  if (codeCandidate.length === 6) {
    const { data: tripRow } = await admin
      .from("trips")
      .select("*")
      .eq("invite_code", codeCandidate)
      .maybeSingle();
    if (tripRow) return tripRow;
  }

  return null;
}

/**
 * Public read-only invitation preview (returns NO private financial data).
 * Allows /join/[token] on any phone to display the destination & organizer before signing in.
 */
export async function GET(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey || supabaseUrl.includes("your-project-ref")) {
    return NextResponse.json({ configured: false, ok: false }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const rawToken = (searchParams.get("token") || "").trim();
  const rawCode = (searchParams.get("code") || "").trim().toUpperCase();

  if (!rawToken && rawCode.length !== 6) {
    return NextResponse.json({ configured: true, ok: false, message: "Missing invitation token." }, { status: 400 });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const tripRow = await findTripByCodeOrToken(admin, rawCode, rawToken);
  if (!tripRow) {
    return NextResponse.json({ configured: true, ok: false, message: "Invitation not found." }, { status: 404 });
  }

  const { data: members } = await admin
    .from("trip_members")
    .select("name, role, is_wallet_manager")
    .eq("trip_id", tripRow.id);

  const memberList = members || [];
  const org = memberList.find((m) => m.role === "admin" || m.is_wallet_manager) || memberList[0];

  return NextResponse.json({
    configured: true,
    ok: true,
    trip: {
      id: tripRow.id,
      name: tripRow.name,
      destination: tripRow.destination,
      description: tripRow.description || "",
      startDate: tripRow.start_date,
      endDate: tripRow.end_date,
      currency: tripRow.currency || "INR",
      coverImage: tripRow.cover_image || "/images/goa.jpg",
      inviteCode: tripRow.invite_code,
      status: tripRow.status || "active",
      createdBy: tripRow.created_by,
      walletManagerMemberId: tripRow.wallet_manager_member_id || "",
      createdAt: tripRow.created_at,
      updatedAt: tripRow.updated_at,
    },
    memberCount: memberList.length,
    organizerName: org?.name || "Trip Organizer",
    previewNames: memberList.slice(0, 3).map((m) => m.name),
  });
}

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
      { configured: true, ok: false, message: "Please sign in with Google to join a trip." },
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

  const tripRow = await findTripByCodeOrToken(admin, cleanCode, cleanToken);
  if (!tripRow) {
    return NextResponse.json(
      {
        configured: true,
        ok: false,
        message: `No trip found with ${cleanToken ? "that invitation link" : `code "${cleanCode}"`}. Ask the trip organizer to tap the Online pill (Sync Now) on their phone first.`,
      },
      { status: 404 }
    );
  }

  let profile;
  try {
    profile = await ensureProfileForFirebaseUser(admin, verified, body.fullName);
  } catch (err) {
    return NextResponse.json(
      {
        configured: true,
        ok: false,
        message: err instanceof Error ? err.message : "Could not initialize user profile.",
      },
      { status: 500 }
    );
  }

  // Prevent duplicate membership
  const { data: existingMembers } = await admin
    .from("trip_members")
    .select("*")
    .eq("trip_id", tripRow.id);

  const alreadyMember = (existingMembers || []).some((m) => m.user_id === profile.id);

  if (!alreadyMember) {
    const { error: insertErr } = await admin.from("trip_members").insert({
      trip_id: tripRow.id,
      user_id: profile.id,
      name: profile.fullName,
      email: profile.email,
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
