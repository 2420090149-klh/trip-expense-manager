"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  MapPin,
  Calendar,
  Users,
  CheckCircle2,
  ArrowRight,
  LogIn,
  AlertTriangle,
} from "lucide-react";
import { BrandMark } from "@/components/ui/BrandMark";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useTripMate } from "@/components/providers/TripMateStore";
import { getLocalDB } from "@/lib/db/dexie";
import { formatDateShort } from "@/lib/utils";
import type { Trip, TripMember } from "@/lib/types";

export default function JoinInvitationPage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const token = decodeURIComponent(params?.token || "");
  const { ready, profile, joinTripByToken } = useTripMate();

  const [lookupDone, setLookupDone] = useState(false);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [memberCount, setMemberCount] = useState(0);
  const [organizerName, setOrganizerName] = useState("Trip Organizer");
  const [previewNames, setPreviewNames] = useState<string[]>([]);
  const [joining, setJoining] = useState(false);
  const [joinedTrip, setJoinedTrip] = useState<Trip | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        const db = getLocalDB();
        const allTrips = await db.trips.toArray();
        const found = allTrips.find(
          (t) => t.inviteToken === token || t.inviteCode.toUpperCase() === token.toUpperCase()
        );
        if (cancelled) return;
        if (found) {
          setTrip(found);
          const tMembers: TripMember[] = await db.members.where("tripId").equals(found.id).toArray();
          if (cancelled) return;
          setMemberCount(tMembers.length);
          const org = tMembers.find((m) => m.role === "admin" || m.isWalletManager) || tMembers[0];
          if (org) setOrganizerName(org.name);
          setPreviewNames(tMembers.slice(0, 3).map((m) => m.name));
        } else if (typeof navigator !== "undefined" && navigator.onLine) {
          // Cross-device invitation preview from Supabase
          const res = await fetch(`/api/trips/join?token=${encodeURIComponent(token)}`);
          if (res.ok && !cancelled) {
            const data = await res.json();
            if (data?.ok && data.trip) {
              setTrip(data.trip as Trip);
              setMemberCount(typeof data.memberCount === "number" ? data.memberCount : 1);
              setOrganizerName(data.organizerName || "Trip Organizer");
              setPreviewNames(Array.isArray(data.previewNames) ? data.previewNames : []);
            }
          }
        }
      } catch {
        // Leave trip null so unavailable UI renders gracefully
      } finally {
        if (!cancelled) setLookupDone(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleJoin = async () => {
    setErrorMsg(null);
    if (!profile) {
      // Preserve invitation token across Google Sign-In / registration
      try {
        sessionStorage.setItem("tripmate-pending-invite", token);
      } catch {
        // ignore
      }
      router.push(`/auth?next=${encodeURIComponent(`/join/${token}`)}`);
      return;
    }

    setJoining(true);
    try {
      const res = await joinTripByToken(token);
      if (res.ok && res.trip) {
        setJoinedTrip(res.trip);
      } else {
        setErrorMsg(res.message);
      }
    } finally {
      setJoining(false);
    }
  };

  if (!ready || !lookupDone) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 px-6">
        <BrandMark size="md" />
        <p className="text-xs font-medium animate-pulse" style={{ color: "var(--text-muted)" }}>
          Loading invitation details...
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col justify-between p-4 sm:p-8">
      <header className="mx-auto flex w-full max-w-lg items-center justify-between">
        <BrandMark size="sm" />
        <ThemeToggle compact />
      </header>

      <main className="mx-auto my-8 w-full max-w-lg">
        {!trip ? (
          <div className="glass-elevated rounded-3xl p-8 text-center space-y-4">
            <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
            <h1 className="font-display text-2xl font-bold" style={{ color: "var(--text)" }}>
              Invitation unavailable
            </h1>
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              This invitation link may be invalid, expired, revoked, or created on another device without cloud sync configured yet. You can still join using the 6-character invitation code on <strong>My Trips</strong>.
            </p>
            <Link
              href={profile ? "/trips" : "/auth"}
              className="inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white min-h-[46px]"
              style={{ background: "linear-gradient(135deg, #059669 0%, #0e7490 100%)" }}
            >
              {profile ? "Go to My Trips" : "Sign In"}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : joinedTrip ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="glass-elevated rounded-3xl p-8 text-center space-y-5"
          >
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Welcome Aboard!
              </div>
              <h1 className="mt-1 font-display text-2xl font-bold" style={{ color: "var(--text)" }}>
                You joined {joinedTrip.name}
              </h1>
              <p className="mt-1.5 text-sm" style={{ color: "var(--text-muted)" }}>
                Signed in as {profile?.fullName}. You can now view the Common Wallet, add contributions, split expenses, and settle up.
              </p>
            </div>
            <Link
              href={`/trips/${joinedTrip.id}`}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-bold text-white shadow-md min-h-[48px]"
              style={{ background: "linear-gradient(135deg, #059669 0%, #0e7490 100%)" }}
            >
              <span>Open Trip Workspace</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </motion.div>
        ) : (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className="glass-apple overflow-hidden rounded-[28px]"
          >
            {/* Cover Photography Banner */}
            <div className="relative h-60 w-full overflow-hidden">
              <img
                src={trip.coverImage || "/images/goa.jpg"}
                alt={trip.destination}
                className="h-full w-full object-cover"
              />
              <div
                className="absolute inset-0"
                style={{
                  background: "linear-gradient(180deg, rgba(7,20,15,0.22) 0%, rgba(7,20,15,0.88) 100%)",
                }}
              />
              <div
                className="absolute left-5 top-5 rounded-full px-3.5 py-1 text-[10px] font-bold uppercase tracking-[0.14em] backdrop-blur-xl border"
                style={{
                  background: "rgba(7, 41, 30, 0.72)",
                  borderColor: "rgba(212, 175, 106, 0.55)",
                  color: "#E8D2A4",
                }}
              >
                Exclusive Invitation
              </div>
              <div className="absolute bottom-5 left-5 right-5 text-white">
                <div className="mb-1 flex items-center gap-1.5 text-xs font-medium tracking-wide" style={{ color: "#E8D2A4" }}>
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{trip.destination}</span>
                </div>
                <h1 className="font-editorial text-3xl sm:text-[34px] font-semibold leading-tight">
                  {trip.name}
                </h1>
              </div>
            </div>

            {/* Invitation Details (NO private financial data exposed) */}
            <div className="p-6 sm:p-7 space-y-5">
              <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                You&apos;re invited by <strong style={{ color: "var(--text)" }}>{organizerName}</strong> to join this curated group journey
                {previewNames.length > 0 ? ` with ${previewNames.join(", ")}` : ""} and manage the shared wallet &amp; expenses seamlessly.
              </p>

              {/* Overlapping Member Avatars */}
              {previewNames.length > 0 && (
                <div className="flex items-center gap-3">
                  <div className="flex -space-x-2">
                    {previewNames.map((n, idx) => (
                      <div
                        key={n + idx}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-bold text-[#F2EFE9] ring-2 ring-[var(--surface-solid)]"
                        style={{
                          background: idx % 2 === 0
                            ? "linear-gradient(135deg, #0b5d44, #07291e)"
                            : "linear-gradient(135deg, #b88c4a, #7c5b29)",
                        }}
                      >
                        {n.slice(0, 1).toUpperCase()}
                      </div>
                    ))}
                  </div>
                  <span className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
                    {memberCount} travelers already in this trip
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 rounded-2xl p-4" style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}>
                <div className="flex items-center gap-2.5 text-xs">
                  <Calendar className="h-4 w-4 shrink-0" style={{ color: "var(--gold)" }} />
                  <div>
                    <div className="font-semibold uppercase text-[10px] tracking-wider" style={{ color: "var(--text-muted)" }}>
                      Dates
                    </div>
                    <div className="font-bold tabular-nums" style={{ color: "var(--text)" }}>
                      {formatDateShort(trip.startDate)} – {formatDateShort(trip.endDate)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 text-xs">
                  <Users className="h-4 w-4 shrink-0" style={{ color: "var(--gold)" }} />
                  <div>
                    <div className="font-semibold uppercase text-[10px] tracking-wider" style={{ color: "var(--text-muted)" }}>
                      Group Size
                    </div>
                    <div className="font-bold tabular-nums" style={{ color: "var(--text)" }}>
                      {memberCount} travelers
                    </div>
                  </div>
                </div>
              </div>

              {errorMsg && (
                <div
                  className="rounded-xl p-3 text-xs font-medium text-center"
                  style={{ background: "var(--coral-soft)", color: "var(--coral)" }}
                >
                  {errorMsg}
                </div>
              )}

              <button
                type="button"
                disabled={joining}
                onClick={handleJoin}
                className="btn-premium flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold text-white min-h-[50px]"
              >
                {profile ? (
                  <>
                    <span>{joining ? "Joining..." : "Accept & Join This Trip"}</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                ) : (
                  <>
                    <LogIn className="h-4 w-4" />
                    <span>Sign In with Google to Join</span>
                  </>
                )}
              </button>

              {!profile && (
                <p className="text-center text-[11px]" style={{ color: "var(--text-muted)" }}>
                  Your invitation is safely saved while you sign in — you&apos;ll return right here to confirm joining.
                </p>
              )}
            </div>
          </motion.div>
        )}
      </main>

      <footer className="text-center text-[11px]" style={{ color: "var(--text-muted)" }}>
        Travel Together. Spend Smarter. Settle Easier.
      </footer>
    </div>
  );
}
