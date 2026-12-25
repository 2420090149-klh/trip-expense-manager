"use client";

import React, { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  Plus,
  KeyRound,
  Bell,
  LogOut,
  Users,
  Calendar,
  MapPin,
  ArrowRight,
  Sparkles,
  Wallet,
  Compass,
  Check,
  Trash2,
} from "lucide-react";
import { BrandMark } from "@/components/ui/BrandMark";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { SyncStatusPill } from "@/components/ui/SyncStatusPill";
import { Modal } from "@/components/ui/Modal";
import { LogoutConfirmModal } from "@/components/ui/LogoutConfirmModal";
import { InstallAppButton } from "@/components/ui/InstallAppButton";
import { useTripMate } from "@/components/providers/TripMateStore";
import { computeWalletSummary, scopeTripData } from "@/lib/finance/ledger";
import { formatMoney, toPaise } from "@/lib/finance/money";
import { formatDateShort } from "@/lib/utils";
import type { CurrencyCode, Trip, TripStatus } from "@/lib/types";

const COVER_OPTIONS = [
  { label: "Goa Coast", url: "/images/goa.jpg" },
  { label: "Manali Peaks", url: "/images/manali.jpg" },
  { label: "Jaipur Courtyard", url: "/images/jaipur.jpg" },
];

export default function MyTripsPage() {
  const router = useRouter();
  const {
    ready,
    profile,
    trips,
    members,
    contributions,
    expenses,
    walletTransactions,
    notifications,
    createTrip,
    deleteTrip,
    joinTripByCode,
    loadDemoTrips,
    signOut,
    markAllNotificationsRead,
    pushToast,
  } = useTripMate();

  const [filter, setFilter] = useState<"all" | TripStatus>("all");
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);
  const [showNotifs, setShowNotifs] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [tripToDelete, setTripToDelete] = useState<Trip | null>(null);

  // Create Trip Form
  const [tripName, setTripName] = useState("");
  const [destination, setDestination] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState("2026-12-28");
  const [endDate, setEndDate] = useState("2027-01-02");
  const [currency, setCurrency] = useState<CurrencyCode>("INR");
  const [budget, setBudget] = useState("");
  const [targetContrib, setTargetContrib] = useState("10000");
  const [coverImage, setCoverImage] = useState(COVER_OPTIONS[0].url);
  const [creating, setCreating] = useState(false);

  // Join Trip Form
  const [inviteCode, setInviteCode] = useState("");
  const [joinResult, setJoinResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (ready && !profile) {
      router.replace("/auth");
    }
  }, [ready, profile, router]);

  const unreadCount = useMemo(() => notifications.filter((n) => !n.read).length, [notifications]);

  const myTrips = useMemo(() => {
    if (!profile) return [];
    const emailLower = profile.email?.toLowerCase();
    return trips.filter(
      (t) =>
        t.createdBy === profile.id ||
        members.some(
          (m) =>
            m.tripId === t.id &&
            (m.userId === profile.id ||
              (emailLower && m.email && m.email.toLowerCase() === emailLower))
        )
    );
  }, [trips, members, profile]);

  const filteredTrips = useMemo(() => {
    if (filter === "all") return myTrips;
    return myTrips.filter((t) => t.status === filter);
  }, [filter, myTrips]);

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tripName.trim() || !destination.trim()) return;
    setCreating(true);
    try {
      const trip = await createTrip({
        name: tripName,
        destination,
        description,
        startDate,
        endDate,
        currency,
        budgetPaise: budget ? toPaise(budget) : undefined,
        targetContributionPaise: targetContrib ? toPaise(targetContrib) : 0,
        coverImage,
      });
      setShowCreate(false);
      setTripName("");
      setDestination("");
      setDescription("");
      setBudget("");
      router.push(`/trips/${trip.id}`);
    } finally {
      setCreating(false);
    }
  };

  const handleJoinTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await joinTripByCode(inviteCode);
    setJoinResult(res);
    if (res.ok && res.trip) {
      setTimeout(() => {
        setShowJoin(false);
        setInviteCode("");
        setJoinResult(null);
        router.push(`/trips/${res.trip!.id}`);
      }, 650);
    }
  };

  const handleLogout = async () => {
    await signOut();
    router.replace("/auth");
  };

  if (!ready || !profile) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <BrandMark size="md" />
      </div>
    );
  }

  const totalPoolBalanceAll = myTrips.reduce((sum, trip) => {
    const tc = scopeTripData(contributions, trip.id);
    const te = scopeTripData(expenses, trip.id);
    const tw = scopeTripData(walletTransactions, trip.id);
    return sum + computeWalletSummary(tc, tw, te).availableBalancePaise;
  }, 0);

  return (
    <div className="min-h-dvh pb-16">
      {/* Sticky Top Header */}
      <header
        className="sticky top-0 z-30 backdrop-blur-xl pt-safe"
        style={{ background: "color-mix(in srgb, var(--bg) 78%, transparent)", borderBottom: "1px solid var(--border)" }}
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/trips" className="shrink-0">
            <BrandMark size="sm" />
          </Link>

          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <SyncStatusPill />
            </div>
            <div className="sm:hidden">
              <SyncStatusPill compact />
            </div>

            <div className="hidden sm:block">
              <InstallAppButton label="Add to Home Screen" />
            </div>
            <div className="sm:hidden">
              <InstallAppButton compact />
            </div>
            <ThemeToggle compact />

            <button
              type="button"
              onClick={() => setShowNotifs(true)}
              className="glass-panel relative inline-flex h-10 w-10 items-center justify-center rounded-xl transition-transform active:scale-95"
              style={{ color: "var(--text)" }}
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowLogoutConfirm(true)}
              className="glass-panel inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-transform active:scale-95 hover:bg-rose-500/10"
              style={{ color: "var(--coral)" }}
              title="Log Out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Log out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-8 space-y-6">
        {/* Welcome Hero Row */}
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="flex items-center gap-2.5 mb-2">
              {profile.avatarUrl ? (
                <img
                  src={profile.avatarUrl}
                  alt={profile.fullName}
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 rounded-full object-cover shadow-sm ring-2 ring-emerald-500/30"
                />
              ) : (
                <div
                  className="flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold text-white shadow-sm"
                  style={{ background: "linear-gradient(135deg, #0b5d44 0%, #07291e 100%)", border: "1px solid rgba(212, 175, 106, 0.45)" }}
                >
                  {profile.fullName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <span className="text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
                Welcome back, {profile.fullName}
                {profile.isDemo && " · Demo Workspace"}
              </span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight" style={{ color: "var(--text)" }}>
              My Trips
            </h1>
            <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>
              Every trip has its own isolated shared wallet, members, receipts, and settlement ledger.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowJoin(true)}
              className="glass-panel inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all hover:scale-[1.01] active:scale-[0.99] min-h-[44px]"
              style={{ color: "var(--text)" }}
            >
              <KeyRound className="h-4 w-4 text-emerald-500" />
              <span>Join with Code</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white shadow-md transition-all hover:opacity-95 active:scale-[0.99] min-h-[44px]"
              style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
            >
              <Plus className="h-4 w-4" />
              <span>Create New Trip</span>
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        {myTrips.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: "Total Trips", value: `${myTrips.length}`, icon: Compass, color: "var(--accent)" },
              {
                label: "Active Adventures",
                value: `${myTrips.filter((t) => t.status === "active").length}`,
                icon: MapPin,
                color: "var(--sky)",
              },
              {
                label: "Total Pool Balance",
                value: formatMoney(totalPoolBalanceAll, profile.preferredCurrency || "INR"),
                icon: Wallet,
                color: "var(--accent)",
              },
              {
                label: "Upcoming Trips",
                value: `${myTrips.filter((t) => t.status === "upcoming").length}`,
                icon: Calendar,
                color: "var(--amber)",
              },
            ].map(({ label, value, icon: Icon, color }) => (
              <div key={label} className="glass-panel rounded-2xl p-4">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                    {label}
                  </span>
                  <Icon className="h-4 w-4" style={{ color }} />
                </div>
                <div className="font-display text-xl sm:text-2xl font-bold tabular-nums" style={{ color: "var(--text)" }}>
                  {value}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Filter Pills */}
        {myTrips.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {(["all", "active", "upcoming", "completed"] as const).map((tab) => {
              const active = filter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className="rounded-full px-4 py-2 text-xs font-semibold capitalize transition-all whitespace-nowrap min-h-[38px]"
                  style={{
                    background: active ? "var(--accent)" : "var(--surface)",
                    color: active ? "#ffffff" : "var(--text-secondary)",
                    border: active ? "1px solid transparent" : "1px solid var(--border)",
                  }}
                >
                  {tab === "all" ? `All Trips (${myTrips.length})` : `${tab} (${myTrips.filter((t) => t.status === tab).length})`}
                </button>
              );
            })}
          </div>
        )}

        {/* Empty State */}
        {myTrips.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            className="glass-panel mx-auto max-w-xl rounded-3xl p-8 sm:p-12 text-center space-y-5"
          >
            <div
              className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl"
              style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
            >
              <Compass className="h-8 w-8" />
            </div>
            <div>
              <h2 className="font-display text-2xl font-bold" style={{ color: "var(--text)" }}>
                No adventures yet!
              </h2>
              <p className="mt-1.5 text-sm" style={{ color: "var(--text-muted)" }}>
                Create your first trip or join your friends with a 6-character invitation code.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-white min-h-[46px]"
                style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
              >
                <Plus className="h-4 w-4" />
                <span>Create First Trip</span>
              </button>
              <button
                type="button"
                onClick={() => setShowJoin(true)}
                className="glass-panel inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold min-h-[46px]"
                style={{ color: "var(--text)" }}
              >
                <KeyRound className="h-4 w-4 text-emerald-500" />
                <span>Join Existing Trip</span>
              </button>
            </div>
            <button
              type="button"
              onClick={loadDemoTrips}
              className="inline-flex items-center gap-1.5 text-xs font-semibold hover:underline pt-2"
              style={{ color: "var(--accent)" }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Load sample Goa & Manali demo trips</span>
            </button>
          </motion.div>
        ) : (
          /* Trip Cards Grid */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredTrips.map((trip, idx) => {
              const tMembers = scopeTripData(members, trip.id);
              const tContribs = scopeTripData(contributions, trip.id);
              const tExpenses = scopeTripData(expenses, trip.id);
              const tWalletTxs = scopeTripData(walletTransactions, trip.id);
              const wallet = computeWalletSummary(tContribs, tWalletTxs, tExpenses);
              const totalSpend = tExpenses.reduce((s, e) => s + e.amountPaise, 0);

              return (
                <motion.div
                  key={trip.id}
                  initial={{ opacity: 0, y: 20, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ delay: idx * 0.06, type: "spring", stiffness: 280, damping: 26 }}
                >
                  <Link
                    href={`/trips/${trip.id}`}
                    className="glass-panel card-hover group flex h-full flex-col overflow-hidden rounded-3xl"
                  >
                    {/* Cover Photography */}
                    <div className="relative h-44 w-full overflow-hidden">
                      <img
                        src={trip.coverImage || "/images/goa.jpg"}
                        alt={trip.destination}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div
                        className="absolute inset-0"
                        style={{
                          background: "linear-gradient(180deg, rgba(0,0,0,0.12) 0%, rgba(0,0,0,0.68) 100%)",
                        }}
                      />
                      <div className="absolute left-3.5 top-3.5 flex items-center gap-1.5">
                        <span
                          className="rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide backdrop-blur-md"
                          style={{
                            background:
                              trip.status === "active"
                                ? "rgba(16,185,129,0.88)"
                                : trip.status === "upcoming"
                                ? "rgba(2,132,199,0.88)"
                                : "rgba(100,116,139,0.88)",
                            color: "#ffffff",
                          }}
                        >
                          {trip.status}
                        </span>
                        {trip.isDemo && (
                          <span className="rounded-full bg-amber-500/90 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white backdrop-blur-md">
                            Demo
                          </span>
                        )}
                      </div>

                      <div className="absolute right-3.5 top-3.5 rounded-full bg-black/45 px-2.5 py-1 font-mono text-[11px] font-bold tracking-widest text-white backdrop-blur-md border border-white/15">
                        {trip.inviteCode}
                      </div>

                      <div className="absolute bottom-3.5 left-4 right-4 text-white">
                        <h3 className="font-display text-lg font-bold leading-snug truncate">{trip.name}</h3>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-white/85">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                          <span className="truncate">{trip.destination}</span>
                        </div>
                      </div>
                    </div>

                    {/* Metrics Body */}
                    <div className="flex flex-1 flex-col justify-between p-4 sm:p-5 space-y-4">
                      <div className="flex items-center justify-between text-xs" style={{ color: "var(--text-muted)" }}>
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5" />
                          {formatDateShort(trip.startDate)} – {formatDateShort(trip.endDate)}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" />
                          {tMembers.length} {tMembers.length === 1 ? "member" : "members"}
                        </span>
                      </div>

                      <div
                        className="grid grid-cols-3 gap-2 rounded-2xl p-3"
                        style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}
                      >
                        <div>
                          <div className="text-[10px] font-semibold uppercase" style={{ color: "var(--text-muted)" }}>
                            Pool
                          </div>
                          <div className="mt-0.5 text-xs sm:text-sm font-bold tabular-nums" style={{ color: "var(--text)" }}>
                            {formatMoney(wallet.confirmedContributionsPaise, trip.currency)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase" style={{ color: "var(--text-muted)" }}>
                            Spent
                          </div>
                          <div className="mt-0.5 text-xs sm:text-sm font-bold tabular-nums" style={{ color: "var(--coral)" }}>
                            {formatMoney(totalSpend, trip.currency)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase" style={{ color: "var(--text-muted)" }}>
                            Wallet Left
                          </div>
                          <div className="mt-0.5 text-xs sm:text-sm font-bold tabular-nums" style={{ color: "var(--accent)" }}>
                            {formatMoney(wallet.availableBalancePaise, trip.currency)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <div className="flex -space-x-2">
                          {tMembers.slice(0, 4).map((m) => (
                            <div
                              key={m.id}
                              className="flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-bold text-white ring-2"
                              style={{ background: m.avatarColor, borderColor: "var(--surface-solid)" }}
                              title={m.name}
                            >
                              {m.initials}
                            </div>
                          ))}
                          {tMembers.length > 4 && (
                            <div
                              className="flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-bold ring-2"
                              style={{ background: "var(--surface-muted)", color: "var(--text-secondary)" }}
                            >
                              +{tMembers.length - 4}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setTripToDelete(trip);
                            }}
                            className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-500/10 transition-colors"
                            title={`Delete ${trip.name}`}
                            aria-label={`Delete ${trip.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                          <span className="inline-flex items-center gap-1 text-xs font-bold group-hover:translate-x-0.5 transition-transform" style={{ color: "var(--accent)" }}>
                            Open Workspace <ArrowRight className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </div>
                    </div>
                  </Link>
                </motion.div>
              );
            })}
          </div>
        )}
      </main>

      {/* Create New Trip Modal */}
      <Modal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Create New Trip"
        subtitle="A dedicated shared wallet and 6-character invitation code are created automatically."
      >
        <form onSubmit={handleCreateTrip} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Trip Name *
            </label>
            <input
              type="text"
              required
              value={tripName}
              onChange={(e) => setTripName(e.target.value)}
              placeholder="e.g. Goa Family Vacation"
              className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500/40 min-h-[44px]"
              style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                Destination *
              </label>
              <input
                type="text"
                required
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="e.g. North Goa, India"
                className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500/40 min-h-[44px]"
                style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                Currency
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
                style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
              >
                {(["INR", "USD", "EUR", "GBP", "AED", "SGD", "THB", "JPY"] as CurrencyCode[]).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                Start Date *
              </label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl px-3 py-2.5 text-sm outline-none min-h-[44px]"
                style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                End Date *
              </label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-xl px-3 py-2.5 text-sm outline-none min-h-[44px]"
                style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                Optional Budget
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="e.g. 50000"
                className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
                style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                Target Contribution / Member
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={targetContrib}
                onChange={(e) => setTargetContrib(e.target.value)}
                placeholder="e.g. 10000"
                className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
                style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Cover Photo
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {COVER_OPTIONS.map((opt) => (
                <button
                  key={opt.url}
                  type="button"
                  onClick={() => setCoverImage(opt.url)}
                  className="relative overflow-hidden rounded-xl h-16 border-2 transition-all"
                  style={{ borderColor: coverImage === opt.url ? "var(--accent)" : "transparent" }}
                >
                  <img src={opt.url} alt={opt.label} className="h-full w-full object-cover" />
                  <div className="absolute inset-0 bg-black/30 flex items-end p-1.5">
                    <span className="text-[10px] font-bold text-white">{opt.label}</span>
                  </div>
                  {coverImage === opt.url && (
                    <div className="absolute right-1.5 top-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-emerald-500 text-white">
                      <Check className="h-3 w-3" />
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional notes about the itinerary or shared wallet plan..."
              className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none resize-none"
              style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
            />
          </div>

          <button
            type="submit"
            disabled={creating}
            className="w-full rounded-xl py-3 text-sm font-bold text-white shadow-md transition-all hover:opacity-95 min-h-[46px]"
            style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
          >
            {creating ? "Creating Trip..." : "Create Trip & Shared Wallet"}
          </button>
        </form>
      </Modal>

      {/* Join Trip Modal */}
      <Modal
        open={showJoin}
        onClose={() => {
          setShowJoin(false);
          setJoinResult(null);
        }}
        title="Join Existing Trip"
        subtitle="Enter the 6-character invitation code shared by your trip organizer."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleJoinTrip} className="space-y-4">
          <input
            type="text"
            maxLength={6}
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            placeholder="GOA26X"
            className="w-full rounded-2xl px-4 py-4 text-center font-mono text-2xl font-bold tracking-[0.35em] uppercase outline-none focus:ring-2 focus:ring-emerald-500/40"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          />
          {joinResult && (
            <div
              className="rounded-xl p-3 text-xs font-medium text-center"
              style={{
                background: joinResult.ok ? "var(--accent-soft)" : "var(--coral-soft)",
                color: joinResult.ok ? "var(--accent-text)" : "var(--coral)",
              }}
            >
              {joinResult.message}
            </div>
          )}
          <button
            type="submit"
            className="w-full rounded-xl py-3 text-sm font-bold text-white min-h-[46px]"
            style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
          >
            Validate & Join Trip
          </button>
          <p className="text-center text-[11px]" style={{ color: "var(--text-muted)" }}>
            Tip: Demo trips use codes <strong className="font-mono">GOA26X</strong> and <strong className="font-mono">MNL27P</strong>.
          </p>
        </form>
      </Modal>

      {/* Notifications Drawer */}
      <Modal
        open={showNotifs}
        onClose={() => setShowNotifs(false)}
        title="Notifications"
        subtitle={`${unreadCount} unread updates across your trips`}
        maxWidth="max-w-md"
      >
        <div className="space-y-3">
          {notifications.length > 0 && unreadCount > 0 && (
            <button
              type="button"
              onClick={() => {
                markAllNotificationsRead();
                pushToast("Notifications cleared", "info");
              }}
              className="text-xs font-semibold hover:underline"
              style={{ color: "var(--accent)" }}
            >
              Mark all as read
            </button>
          )}
          {notifications.length === 0 ? (
            <p className="py-8 text-center text-sm" style={{ color: "var(--text-muted)" }}>
              No notifications yet.
            </p>
          ) : (
            notifications.slice(0, 15).map((n) => (
              <div
                key={n.id}
                className="rounded-2xl p-3.5 text-xs"
                style={{
                  background: n.read ? "var(--surface-muted)" : "var(--accent-soft)",
                  border: "1px solid var(--border)",
                }}
              >
                <div className="flex items-center justify-between font-bold" style={{ color: "var(--text)" }}>
                  <span>{n.title}</span>
                  {!n.read && <span className="h-2 w-2 rounded-full bg-emerald-500" />}
                </div>
                <p className="mt-1" style={{ color: "var(--text-secondary)" }}>
                  {n.message}
                </p>
              </div>
            ))
          )}
        </div>
      </Modal>

      <LogoutConfirmModal
        open={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={handleLogout}
        userEmail={profile.email}
      />

      <Modal
        open={Boolean(tripToDelete)}
        onClose={() => setTripToDelete(null)}
        title={`Delete "${tripToDelete?.name || "Trip"}"?`}
        subtitle="This permanently removes this trip and its local records."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-xs sm:text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            All members, contributions, Common Wallet transactions, expenses, receipts, settlements, and activity logs for{" "}
            <strong>{tripToDelete?.name}</strong> will be deleted. Your other trips will not be affected.
          </p>
          <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setTripToDelete(null)}
              className="glass-panel flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold min-h-[44px]"
              style={{ color: "var(--text)" }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!tripToDelete) return;
                await deleteTrip(tripToDelete.id);
                setTripToDelete(null);
              }}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-500 min-h-[44px]"
            >
              <Trash2 className="h-4 w-4" />
              Delete Trip
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
