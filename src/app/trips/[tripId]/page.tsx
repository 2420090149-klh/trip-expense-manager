"use client";

import React, { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { motion } from "motion/react";
import {
  ArrowLeft,
  LayoutDashboard,
  Wallet,
  ReceiptText,
  ScanLine,
  Users,
  Scale,
  BarChart3,
  Bell,
  Settings,
  Plus,
  Copy,
  Check,
  Search,
  Trash2,
  ArrowUpRight,
  ArrowDownLeft,
  Shield,
  RefreshCw,
  RotateCcw,
  Share2,
  UserPlus,
  CheckCircle2,
  Calendar,
  MapPin,
  LogOut,
} from "lucide-react";
import { BrandMark } from "@/components/ui/BrandMark";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { SyncStatusPill } from "@/components/ui/SyncStatusPill";
import { Modal } from "@/components/ui/Modal";
import { LogoutConfirmModal } from "@/components/ui/LogoutConfirmModal";
import { InstallAppButton } from "@/components/ui/InstallAppButton";
import { AnimatedMoney } from "@/components/ui/AnimatedCounter";
import { AddExpenseModal } from "@/components/trip/AddExpenseModal";
import { ContributionModal } from "@/components/trip/ContributionModal";
import { ReceiptScannerTab } from "@/components/trip/ReceiptScannerTab";
import { AnalyticsReportsTab } from "@/components/trip/AnalyticsReportsTab";
import { useTripMate } from "@/components/providers/TripMateStore";
import {
  computeCollectionOverview,
  computeMemberBalances,
  computeWalletSummary,
  getDepositedContributionPaise,
  scopeTripData,
  simplifyDebts,
} from "@/lib/finance/ledger";
import { formatMoney, fromPaise, toPaise } from "@/lib/finance/money";
import {
  CATEGORY_META,
  formatDateFull,
  formatDateShort,
  formatDateTime,
  PAYMENT_METHOD_LABELS,
  PAYMENT_SOURCE_LABELS,
  SPLIT_METHOD_LABELS,
} from "@/lib/utils";
import type { Contribution, CurrencyCode, PaymentMethod, SimplifiedDebt } from "@/lib/types";

type WorkspaceTab =
  | "overview"
  | "wallet"
  | "expenses"
  | "receipts"
  | "members"
  | "settlements"
  | "analytics"
  | "activity"
  | "settings";

const NAV_ITEMS: { id: WorkspaceTab; label: string; Icon: React.ElementType }[] = [
  { id: "overview", label: "Overview", Icon: LayoutDashboard },
  { id: "wallet", label: "Common Wallet", Icon: Wallet },
  { id: "expenses", label: "Expenses", Icon: ReceiptText },
  { id: "receipts", label: "Receipts", Icon: ScanLine },
  { id: "settlements", label: "Settle", Icon: Scale },
  { id: "members", label: "Members", Icon: Users },
  { id: "analytics", label: "Reports", Icon: BarChart3 },
  { id: "activity", label: "Activity", Icon: Bell },
  { id: "settings", label: "Settings", Icon: Settings },
];

export default function TripWorkspacePage() {
  const params = useParams<{ tripId: string }>();
  const router = useRouter();
  const tripId = params?.tripId;

  const {
    ready,
    profile,
    firebaseConfigured,
    supabaseConfigured,
    isOnline,
    isSyncing,
    lastSyncedAt,
    pendingSyncCount,
    trips,
    members,
    contributions,
    expenses,
    walletTransactions,
    settlements,
    receipts,
    activityLogs,
    notifications,
    confirmContribution,
    addWalletTransaction,
    transferWalletHolder,
    depositContributionToWallet,
    reverseContribution,
    ensureTripInviteToken,
    deleteExpense,
    addMember,
    removeMember,
    toggleMemberRole,
    addSettlement,
    markNotificationRead,
    markAllNotificationsRead,
    updateProfile,
    deleteTrip,
    resetDemoData,
    triggerSyncNow,
    signOut,
    pushToast,
  } = useTripMate();

  const [tab, setTab] = useState<WorkspaceTab>("overview");
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [expensePrefill, setExpensePrefill] = useState<{
    title: string;
    amount: string;
    date: string;
    notes: string;
    receiptId: string;
  } | null>(null);
  const [showContribution, setShowContribution] = useState(false);
  const [showWalletAdj, setShowWalletAdj] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [settleTarget, setSettleTarget] = useState<SimplifiedDebt | null>(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [showDeleteTripConfirm, setShowDeleteTripConfirm] = useState(false);
  const [showTransferHolder, setShowTransferHolder] = useState(false);
  const [nextHolderId, setNextHolderId] = useState("");
  const [holderNote, setHolderNote] = useState("");

  // Contribution Collection filters & modals
  const [contribFilter, setContribFilter] = useState<
    "all" | "received" | "partially_deposited" | "deposited" | "pending" | "reversed"
  >("all");
  const [depositTarget, setDepositTarget] = useState<Contribution | null>(null);
  const [depositAmount, setDepositAmount] = useState("");
  const [depositNote, setDepositNote] = useState("");
  const [reverseTarget, setReverseTarget] = useState<Contribution | null>(null);
  const [reverseReason, setReverseReason] = useState("");

  // Share Invitation Link modal
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareUrl, setShareUrl] = useState("");

  // Filters for expenses tab
  const [searchQuery, setSearchQuery] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");

  // Invite copy state
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Wallet Refund / Adjustment form
  const [adjType, setAdjType] = useState<"refund" | "adjustment">("refund");
  const [adjDir, setAdjDir] = useState<"inflow" | "outflow">("inflow");
  const [adjTitle, setAdjTitle] = useState("");
  const [adjAmount, setAdjAmount] = useState("");
  const [adjNote, setAdjNote] = useState("");

  // Add Member form
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberEmail, setNewMemberEmail] = useState("");
  const [newMemberTarget, setNewMemberTarget] = useState("10000");

  // Settlement form
  const [settleNote, setSettleNote] = useState("");
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>("upi");

  // Settings profile form
  const [editName, setEditName] = useState("");
  const [editCurrency, setEditCurrency] = useState<CurrencyCode>("INR");

  useEffect(() => {
    if (ready && !profile) {
      router.replace("/auth");
    }
  }, [ready, profile, router]);

  useEffect(() => {
    if (!profile) return;
    queueMicrotask(() => {
      setEditName(profile.fullName);
      setEditCurrency(profile.preferredCurrency || "INR");
    });
  }, [profile]);

  const trip = useMemo(() => trips.find((t) => t.id === tripId), [trips, tripId]);

  // Strict multi-trip isolation!
  const tMembers = useMemo(() => scopeTripData(members, tripId || ""), [members, tripId]);
  const tContribs = useMemo(() => scopeTripData(contributions, tripId || ""), [contributions, tripId]);
  const tExpenses = useMemo(() => scopeTripData(expenses, tripId || ""), [expenses, tripId]);
  const tWalletTxs = useMemo(() => scopeTripData(walletTransactions, tripId || ""), [walletTransactions, tripId]);
  const tSettlements = useMemo(() => scopeTripData(settlements, tripId || ""), [settlements, tripId]);
  const tReceipts = useMemo(() => scopeTripData(receipts, tripId || ""), [receipts, tripId]);
  const tLogs = useMemo(() => scopeTripData(activityLogs, tripId || ""), [activityLogs, tripId]);
  const tNotifs = useMemo(
    () => notifications.filter((n) => !n.tripId || n.tripId === tripId),
    [notifications, tripId]
  );

  const wallet = useMemo(
    () => computeWalletSummary(tContribs, tWalletTxs, tExpenses),
    [tContribs, tWalletTxs, tExpenses]
  );

  const memberBalances = useMemo(
    () => computeMemberBalances(tMembers, tExpenses, tContribs, tSettlements),
    [tMembers, tExpenses, tContribs, tSettlements]
  );

  const simplifiedDebts = useMemo(() => simplifyDebts(memberBalances), [memberBalances]);

  const collectionOverview = useMemo(
    () => computeCollectionOverview(tMembers, tContribs),
    [tMembers, tContribs]
  );

  const filteredContribs = useMemo(() => {
    if (contribFilter === "all") return tContribs;
    return tContribs.filter((c) => {
      const deposited = getDepositedContributionPaise(c);
      const effectiveStatus =
        c.depositStatus ||
        (c.status === "cancelled"
          ? "reversed"
          : c.status === "pending"
          ? "pending"
          : deposited >= c.amountPaise
          ? "deposited"
          : deposited > 0
          ? "partially_deposited"
          : "received");
      return effectiveStatus === contribFilter;
    });
  }, [tContribs, contribFilter]);

  const totalTripSpend = useMemo(
    () => tExpenses.reduce((s, e) => s + e.amountPaise, 0),
    [tExpenses]
  );

  const personalSpendTotal = useMemo(
    () =>
      tExpenses
        .filter((e) => e.paymentSource !== "shared_wallet")
        .reduce((s, e) => s + e.amountPaise, 0),
    [tExpenses]
  );

  const filteredExpenses = useMemo(() => {
    return tExpenses.filter((e) => {
      const q = searchQuery.trim().toLowerCase();
      if (q && !e.title.toLowerCase().includes(q) && !(e.description || "").toLowerCase().includes(q)) {
        return false;
      }
      if (catFilter !== "all" && e.category !== catFilter) return false;
      if (sourceFilter !== "all" && e.paymentSource !== sourceFilter) return false;
      return true;
    });
  }, [tExpenses, searchQuery, catFilter, sourceFilter]);

  const memberMap = useMemo(() => new Map(tMembers.map((m) => [m.id, m])), [tMembers]);
  const unreadNotifs = tNotifs.filter((n) => !n.read).length;

  if (!ready || !profile) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <BrandMark size="md" />
      </div>
    );
  }

  if (!trip) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
        <BrandMark size="md" />
        <h1 className="font-display text-2xl font-bold" style={{ color: "var(--text)" }}>
          Trip not found
        </h1>
        <p className="text-sm max-w-sm" style={{ color: "var(--text-muted)" }}>
          This trip may have been deleted or isn&apos;t synced to this device yet.
        </p>
        <Link
          href="/trips"
          className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white"
          style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
        >
          <ArrowLeft className="h-4 w-4" />
          Back to My Trips
        </Link>
      </div>
    );
  }

  const handleCopyInvite = () => {
    navigator.clipboard.writeText(trip.inviteCode);
    setCopiedInvite(true);
    pushToast(`Invite code ${trip.inviteCode} copied`, "success");
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  const handleShareInvite = async () => {
    const token = await ensureTripInviteToken(trip.id);
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    setShareUrl(`${origin}/join/${token || trip.inviteCode}`);
    setShowShareModal(true);
  };

  const handleWalletAdjSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const paise = toPaise(adjAmount);
    if (!adjTitle.trim() || paise <= 0) return;
    await addWalletTransaction({
      tripId: trip.id,
      type: adjType,
      direction: adjType === "refund" ? "inflow" : adjDir,
      amountPaise: paise,
      title: adjTitle,
      note: adjNote,
    });
    setAdjTitle("");
    setAdjAmount("");
    setAdjNote("");
    setShowWalletAdj(false);
  };

  const handleAddMemberSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim()) return;
    await addMember(trip.id, newMemberName, newMemberEmail, toPaise(newMemberTarget || "0"));
    setNewMemberName("");
    setNewMemberEmail("");
    setShowAddMember(false);
  };

  const handleConfirmSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    const res = await addSettlement({
      tripId: trip.id,
      fromMemberId: settleTarget.fromMemberId,
      toMemberId: settleTarget.toMemberId,
      amountPaise: settleTarget.amountPaise,
      paymentMethod: settleMethod,
      note: settleNote,
    });
    if (!res.ok) {
      pushToast(res.message, "error");
    }
    setSettleNote("");
    setSettleTarget(null);
  };

  const walletManager = tMembers.find((m) => m.isWalletManager);
  const walletProgressPct =
    wallet.confirmedContributionsPaise > 0
      ? Math.min(100, Math.round((wallet.sharedWalletExpensesPaise / wallet.confirmedContributionsPaise) * 100))
      : 0;

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside
        className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:sticky lg:top-0 lg:h-dvh p-3.5 justify-between"
        style={{
          background: "var(--surface)",
          borderRight: "1px solid var(--border)",
          backdropFilter: "blur(20px)",
        }}
      >
        <div className="space-y-3 overflow-y-auto pr-1 min-h-0 flex-1">
          <div className="flex items-center justify-between px-1">
            <Link href="/trips">
              <BrandMark size="sm" />
            </Link>
          </div>

          <Link
            href="/trips"
            className="flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-black/5 dark:hover:bg-white/5"
            style={{ color: "var(--text-secondary)" }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to My Trips
          </Link>

          {/* Trip Switcher */}
          <div>
            <label className="mb-1 block px-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              Switch Trip
            </label>
            <select
              value={trip.id}
              onChange={(e) => router.push(`/trips/${e.target.value}`)}
              className="w-full rounded-xl px-3 py-1.5 text-xs font-bold outline-none"
              style={{
                background: "var(--surface-muted)",
                border: "1px solid var(--border)",
                color: "var(--text)",
              }}
            >
              {trips.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {tr.name}
                </option>
              ))}
            </select>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-0.5">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold transition-all min-h-[36px]"
                  style={{
                    background: active ? "var(--accent-soft)" : "transparent",
                    color: active ? "var(--accent-text)" : "var(--text-secondary)",
                  }}
                >
                  <Icon className="h-4 w-4 shrink-0" style={{ color: active ? "var(--accent)" : undefined }} />
                  <span className="flex-1 text-left">{label}</span>
                  {id === "activity" && unreadNotifs > 0 && (
                    <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {unreadNotifs}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 space-y-2.5" style={{ borderTop: "1px solid var(--border)" }}>
          <button
            type="button"
            onClick={() => {
              setExpensePrefill(null);
              setShowAddExpense(true);
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold text-white shadow-md transition-all hover:opacity-95 min-h-[44px]"
            style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
          >
            <Plus className="h-4 w-4" />
            Add Expense
          </button>
          <div className="flex items-center justify-between gap-2 px-1">
            <SyncStatusPill compact />
            <div className="flex items-center gap-1.5">
              <ThemeToggle compact />
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(true)}
                className="glass-panel inline-flex h-10 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition-colors hover:bg-rose-500/10"
                style={{ color: "var(--coral)" }}
                title="Log out"
                aria-label="Log out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Header */}
        <header
          className="sticky top-0 z-30 flex items-center justify-between gap-2 px-4 py-3 backdrop-blur-xl lg:hidden pt-safe"
          style={{ background: "color-mix(in srgb, var(--bg) 82%, transparent)", borderBottom: "1px solid var(--border)" }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href="/trips"
              className="glass-panel flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
              aria-label="Back to My Trips"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold truncate" style={{ color: "var(--text)" }}>
                {trip.name}
              </div>
              <div className="text-[11px] truncate" style={{ color: "var(--text-muted)" }}>
                {trip.destination}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <SyncStatusPill compact />
            <ThemeToggle compact />
            <button
              type="button"
              onClick={() => setShowLogoutConfirm(true)}
              className="glass-panel inline-flex h-10 w-10 items-center justify-center rounded-xl transition-colors hover:bg-rose-500/10"
              style={{ color: "var(--coral)" }}
              title="Log out"
              aria-label="Log out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Desktop Subtle Topbar */}
        <div
          className="hidden lg:flex items-center justify-between px-8 py-4"
          style={{ borderBottom: "1px solid var(--border)" }}
        >
          <div className="flex items-center gap-3">
            <h1 className="font-display text-xl font-bold" style={{ color: "var(--text)" }}>
              {NAV_ITEMS.find((n) => n.id === tab)?.label}
            </h1>
            {trip.isDemo && (
              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-600 dark:text-amber-400">
                Demo Trip
              </span>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyInvite}
              className="glass-panel inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-mono font-bold min-h-[36px]"
              style={{ color: "var(--text)" }}
            >
              <span>Code: {trip.inviteCode}</span>
              {copiedInvite ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5 opacity-60" />}
            </button>
            <SyncStatusPill />
            <ThemeToggle />
          </div>
        </div>

        {/* Workspace Tab Content */}
        <main className="mx-auto w-full max-w-6xl px-4 py-5 sm:px-6 lg:px-8 pb-28 lg:pb-10 space-y-6">
          {/* ==================== OVERVIEW TAB ==================== */}
          {tab === "overview" && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="space-y-6"
            >
              {/* Cinematic Trip Hero + Shared Wallet Liquid Glass Composition */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                {/* Hero Banner */}
                <div className="relative xl:col-span-7 overflow-hidden rounded-3xl min-h-[240px] flex flex-col justify-between p-6 text-white shadow-lg">
                  <img
                    src={trip.coverImage || "/images/goa.jpg"}
                    alt={trip.destination}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background: "linear-gradient(180deg, rgba(6,24,28,0.28) 0%, rgba(6,24,28,0.84) 100%)",
                    }}
                  />
                  <div className="relative z-10 flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-md border border-white/15">
                      <Calendar className="h-3.5 w-3.5 text-emerald-300" />
                      {formatDateShort(trip.startDate)} – {formatDateShort(trip.endDate)}
                    </span>
                    <button
                      type="button"
                      onClick={handleShareInvite}
                      className="inline-flex items-center gap-1.5 rounded-full bg-black/35 px-3 py-1 text-xs font-mono font-bold backdrop-blur-md border border-white/20 hover:bg-black/50"
                    >
                      <Share2 className="h-3 w-3" />
                      {trip.inviteCode}
                    </button>
                  </div>

                  <div className="relative z-10 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                      <MapPin className="h-3.5 w-3.5" />
                      {trip.destination}
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold leading-tight">
                      {trip.name}
                    </h2>
                    {trip.description && (
                      <p className="text-xs sm:text-sm text-white/80 line-clamp-2 max-w-xl">
                        {trip.description}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setExpensePrefill(null);
                          setShowAddExpense(true);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-md transition-all hover:opacity-95 min-h-[40px]"
                        style={{
                          background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 100%)",
                          border: "1px solid rgba(212, 175, 106, 0.45)",
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" style={{ color: "#E8D2A4" }} />
                        Add Expense
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowContribution(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-4 py-2 text-xs font-bold text-white backdrop-blur-md border border-white/20 hover:bg-white/25 min-h-[40px]"
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        Contribute
                      </button>
                      <button
                        type="button"
                        onClick={() => setTab("receipts")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-4 py-2 text-xs font-bold text-white backdrop-blur-md border border-white/20 hover:bg-white/25 min-h-[40px]"
                      >
                        <ScanLine className="h-3.5 w-3.5" />
                        Scan Receipt
                      </button>
                    </div>
                  </div>
                </div>

                {/* Shared Trip Wallet Centerpiece */}
                <div className="wallet-surface xl:col-span-5 rounded-3xl p-6 text-white flex flex-col justify-between gap-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-[0.14em]" style={{ color: "#E8D2A4" }}>
                        Shared Trip Wallet
                      </div>
                      <div className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight tabular-nums">
                        <AnimatedMoney paise={wallet.availableBalancePaise} currency={trip.currency} />
                      </div>
                      <div className="mt-1 text-xs text-white/75">
                        Available pooled balance
                      </div>
                    </div>
                    <div
                      className="rounded-2xl p-2.5 backdrop-blur-md border"
                      style={{ background: "rgba(255, 255, 255, 0.08)", borderColor: "rgba(212, 175, 106, 0.35)" }}
                    >
                      <Wallet className="h-5 w-5" style={{ color: "#E8D2A4" }} />
                    </div>
                  </div>

                  {/* Utilization bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-medium text-emerald-100/85">
                      <span>Wallet spent ({walletProgressPct}%)</span>
                      <span className="tabular-nums">
                        {formatMoney(wallet.sharedWalletExpensesPaise, trip.currency)} /{" "}
                        {formatMoney(wallet.confirmedContributionsPaise, trip.currency)}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-black/25 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-emerald-300 transition-all duration-500"
                        style={{ width: `${walletProgressPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-2xl bg-black/20 p-3 text-center backdrop-blur-sm">
                    <div>
                      <div className="text-[10px] uppercase text-emerald-100/70">Confirmed</div>
                      <div className="text-xs sm:text-sm font-bold tabular-nums">
                        {formatMoney(wallet.confirmedContributionsPaise, trip.currency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-emerald-100/70">Pending</div>
                      <div className="text-xs sm:text-sm font-bold tabular-nums text-amber-300">
                        {formatMoney(wallet.pendingContributionsPaise, trip.currency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase text-emerald-100/70">Refunds</div>
                      <div className="text-xs sm:text-sm font-bold tabular-nums text-sky-200">
                        {formatMoney(wallet.refundsPaise, trip.currency)}
                      </div>
                    </div>
                  </div>

                  <div className="text-[11px] text-emerald-100/80 flex items-center justify-between">
                    <span>Manager: <strong>{walletManager?.name || "Admin"}</strong> (normal participant)</span>
                    <button
                      type="button"
                      onClick={() => setTab("wallet")}
                      className="font-bold underline hover:text-white"
                    >
                      View Ledger →
                    </button>
                  </div>
                </div>
              </div>

              {/* Compact KPI Row */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                {[
                  { label: "Total Trip Spending", value: formatMoney(totalTripSpend, trip.currency), sub: `${tExpenses.length} expenses` },
                  { label: "Personal Payments", value: formatMoney(personalSpendTotal, trip.currency), sub: "Reimbursable ledger" },
                  { label: "Members", value: `${tMembers.length}`, sub: "Isolated trip group" },
                  { label: "Pending Settlements", value: `${simplifiedDebts.length}`, sub: simplifiedDebts.length === 0 ? "All clear!" : "Simplified transfers" },
                ].map((kpi) => (
                  <div key={kpi.label} className="glass-panel rounded-2xl p-4">
                    <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                      {kpi.label}
                    </div>
                    <div className="mt-1 font-display text-xl sm:text-2xl font-bold tabular-nums" style={{ color: "var(--text)" }}>
                      {kpi.value}
                    </div>
                    <div className="mt-0.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
                      {kpi.sub}
                    </div>
                  </div>
                ))}
              </div>

              {/* Recent Expenses & Simplified Settlements Preview */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="glass-panel lg:col-span-7 rounded-3xl p-5 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-bold" style={{ color: "var(--text)" }}>
                      Recent Expenses
                    </h3>
                    <button
                      type="button"
                      onClick={() => setTab("expenses")}
                      className="text-xs font-bold hover:underline"
                      style={{ color: "var(--accent)" }}
                    >
                      View all →
                    </button>
                  </div>
                  {tExpenses.length === 0 ? (
                    <p className="py-8 text-center text-xs" style={{ color: "var(--text-muted)" }}>
                      No expenses recorded yet.
                    </p>
                  ) : (
                    <div className="divide-y" style={{ borderColor: "var(--border)" }}>
                      {tExpenses.slice(0, 5).map((e) => {
                        const meta = CATEGORY_META[e.category];
                        return (
                          <div key={e.id} className="flex items-center justify-between gap-3 py-3">
                            <div className="min-w-0">
                              <div className="font-semibold text-sm truncate" style={{ color: "var(--text)" }}>
                                {e.title}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
                                <span
                                  className="rounded-md px-1.5 py-0.5 font-semibold"
                                  style={{ background: meta?.bg, color: meta?.color }}
                                >
                                  {meta?.label}
                                </span>
                                <span>·</span>
                                <span>{PAYMENT_SOURCE_LABELS[e.paymentSource]}</span>
                                <span>·</span>
                                <span>{formatDateShort(e.occurredAt)}</span>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-bold text-sm tabular-nums" style={{ color: "var(--text)" }}>
                                {formatMoney(e.amountPaise, trip.currency)}
                              </div>
                              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                                {SPLIT_METHOD_LABELS[e.splitMethod]}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="glass-panel lg:col-span-5 rounded-3xl p-5 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-bold" style={{ color: "var(--text)" }}>
                      Simplified Repayments
                    </h3>
                    <button
                      type="button"
                      onClick={() => setTab("settlements")}
                      className="text-xs font-bold hover:underline"
                      style={{ color: "var(--accent)" }}
                    >
                      Settle up →
                    </button>
                  </div>
                  {simplifiedDebts.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-8 text-center gap-2">
                      <CheckCircle2 className="h-8 w-8 text-emerald-500" />
                      <div className="text-sm font-bold" style={{ color: "var(--text)" }}>
                        All personal balances settled!
                      </div>
                      <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                        Shared wallet expenses do not create personal debts.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {simplifiedDebts.map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center justify-between gap-2 rounded-2xl p-3"
                          style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}
                        >
                          <div className="text-xs">
                            <span className="font-bold" style={{ color: "var(--text)" }}>{d.fromMemberName}</span>{" "}
                            <span style={{ color: "var(--text-muted)" }}>pays</span>{" "}
                            <span className="font-bold" style={{ color: "var(--text)" }}>{d.toMemberName}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSettleTarget(d)}
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white tabular-nums hover:bg-emerald-500"
                          >
                            {formatMoney(d.amountPaise, trip.currency)}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}

          {/* ==================== COMMON WALLET TAB ==================== */}
          {tab === "wallet" && (
            <div className="space-y-6">
              <div className="wallet-surface rounded-3xl p-6 text-white flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                  <div className="text-xs uppercase tracking-wider font-semibold text-emerald-200">
                    Common Trip Wallet · Everyone&apos;s Pooled Money
                  </div>
                  <div className="mt-1 font-display text-4xl font-bold tabular-nums">
                    {formatMoney(wallet.availableBalancePaise, trip.currency)}
                  </div>
                  <div className="mt-1 text-xs text-emerald-100/85">
                    Currently held by <strong>{walletManager?.name || "Trip Admin"}</strong> · Confirmed Contributions + Refunds − Shared Wallet Expenses
                  </div>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowContribution(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-emerald-900 shadow-sm min-h-[42px]"
                  >
                    <Plus className="h-4 w-4" />
                    Add Money to Pool
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const other = tMembers.find((m) => m.id !== walletManager?.id);
                      setNextHolderId(other?.id || walletManager?.id || "");
                      setShowTransferHolder(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-4 py-2.5 text-xs font-bold text-white border border-white/25 min-h-[42px]"
                  >
                    <Users className="h-3.5 w-3.5" />
                    Change Holder
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowWalletAdj(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-4 py-2.5 text-xs font-bold text-white border border-white/25 min-h-[42px]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Refund / Adjust
                  </button>
                </div>
              </div>

              {/* Who Holds the Common Money Card */}
              <div className="glass-panel rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-sm font-bold text-white shadow-sm"
                    style={{ background: walletManager?.avatarColor || "#059669" }}
                  >
                    {walletManager?.initials || "WM"}
                  </div>
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: "var(--accent)" }}>
                      Who Holds the Common Money Right Now?
                    </div>
                    <div className="font-display text-lg font-bold" style={{ color: "var(--text)" }}>
                      {walletManager?.name || "Trip Organizer"}
                    </div>
                    <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                      Holding {formatMoney(wallet.availableBalancePaise, trip.currency)} in pooled funds · Also participates normally in all splits
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const other = tMembers.find((m) => m.id !== walletManager?.id);
                    setNextHolderId(other?.id || walletManager?.id || "");
                    setShowTransferHolder(true);
                  }}
                  className="glass-panel inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold shrink-0 min-h-[42px]"
                  style={{ color: "var(--accent)" }}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Transfer Custody
                </button>
              </div>

              {/* Member Contribution Progress */}
              <div className="glass-panel rounded-3xl p-5 space-y-4">
                <h3 className="font-display text-base font-bold" style={{ color: "var(--text)" }}>
                  Everyone&apos;s Money in the Common Wallet
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {memberBalances.map((b) => {
                    const m = memberMap.get(b.memberId);
                    const target = m?.targetContributionPaise || 1000000;
                    const pct = Math.min(100, Math.round((b.confirmedContributionPaise / target) * 100));
                    return (
                      <div
                        key={b.memberId}
                        className="rounded-2xl p-4 space-y-2.5"
                        style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <div
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                              style={{ background: m?.avatarColor || "#059669" }}
                            >
                              {m?.initials}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-bold truncate" style={{ color: "var(--text)" }}>
                                {b.memberName}
                              </div>
                              {b.isWalletManager && (
                                <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  Wallet Manager · Participant
                                </div>
                              )}
                            </div>
                          </div>
                          <span className="text-xs font-bold tabular-nums" style={{ color: "var(--accent)" }}>
                            {pct}%
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]" style={{ color: "var(--text-muted)" }}>
                          <span>Confirmed: {formatMoney(b.confirmedContributionPaise, trip.currency)}</span>
                          <span>Target: {formatMoney(target, trip.currency)}</span>
                        </div>
                        <div className="flex items-center justify-between text-[11px]" style={{ color: "var(--text-muted)" }}>
                          <span>
                            {b.confirmedContributionPaise >= target
                              ? "Target met ✓"
                              : `Remaining: ${formatMoney(target - b.confirmedContributionPaise, trip.currency)}`}
                          </span>
                          {b.pendingContributionPaise > 0 && (
                            <span className="text-amber-600 dark:text-amber-400 font-semibold">
                              +{formatMoney(b.pendingContributionPaise, trip.currency)} pending
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Collection Overview — Collector Accountability */}
              <div className="glass-panel rounded-3xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold" style={{ color: "var(--text)" }}>
                      Collection Overview (Who Received What)
                    </h3>
                    <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                      Tracks money handed to collectors before it is deposited into the Common Wallet.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-2xl p-3" style={{ background: "var(--surface-muted)" }}>
                    <div className="text-[10px] font-semibold uppercase" style={{ color: "var(--text-muted)" }}>
                      Total Collected
                    </div>
                    <div className="text-base font-bold tabular-nums" style={{ color: "var(--text)" }}>
                      {formatMoney(collectionOverview.totalCollectedPaise, trip.currency)}
                    </div>
                  </div>
                  <div className="rounded-2xl p-3" style={{ background: "var(--accent-soft)" }}>
                    <div className="text-[10px] font-semibold uppercase" style={{ color: "var(--accent-text)" }}>
                      Deposited in Pool
                    </div>
                    <div className="text-base font-bold tabular-nums" style={{ color: "var(--accent)" }}>
                      {formatMoney(collectionOverview.totalDepositedPaise, trip.currency)}
                    </div>
                  </div>
                  <div className="rounded-2xl p-3" style={{ background: "var(--amber-soft)" }}>
                    <div className="text-[10px] font-semibold uppercase" style={{ color: "var(--amber)" }}>
                      Awaiting Deposit
                    </div>
                    <div className="text-base font-bold tabular-nums" style={{ color: "var(--amber)" }}>
                      {formatMoney(collectionOverview.totalReceivedAwaitingDepositPaise, trip.currency)}
                    </div>
                  </div>
                  <div className="rounded-2xl p-3" style={{ background: "var(--surface-muted)" }}>
                    <div className="text-[10px] font-semibold uppercase" style={{ color: "var(--text-muted)" }}>
                      Remaining Target
                    </div>
                    <div className="text-base font-bold tabular-nums" style={{ color: "var(--text)" }}>
                      {formatMoney(collectionOverview.remainingToCollectPaise, trip.currency)}
                    </div>
                  </div>
                </div>

                {collectionOverview.collectors.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {collectionOverview.collectors.map((col) => (
                      <div
                        key={col.collectorMemberId}
                        className="rounded-2xl p-3.5 space-y-1.5"
                        style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-sm" style={{ color: "var(--text)" }}>
                            {col.collectorName}
                          </span>
                          <span className="text-[10px] font-semibold" style={{ color: "var(--text-muted)" }}>
                            {col.transactionCount} txn{col.transactionCount === 1 ? "" : "s"}
                          </span>
                        </div>
                        <div className="flex justify-between text-xs">
                          <span style={{ color: "var(--text-muted)" }}>Received</span>
                          <strong className="tabular-nums">{formatMoney(col.receivedPaise, trip.currency)}</strong>
                        </div>
                        <div className="flex justify-between text-xs">
                          <span style={{ color: "var(--text-muted)" }}>Deposited to Pool</span>
                          <strong className="tabular-nums text-emerald-600 dark:text-emerald-400">
                            {formatMoney(col.depositedPaise, trip.currency)}
                          </strong>
                        </div>
                        {col.awaitingDepositPaise > 0 && (
                          <div className="flex justify-between text-xs">
                            <span style={{ color: "var(--amber)" }}>Awaiting Deposit</span>
                            <strong className="tabular-nums" style={{ color: "var(--amber)" }}>
                              {formatMoney(col.awaitingDepositPaise, trip.currency)}
                            </strong>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Contributions History (with Filters, Partial Deposit & Reversal) */}
              <div className="glass-panel rounded-3xl p-5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold" style={{ color: "var(--text)" }}>
                    Contributions ({filteredContribs.length}/{tContribs.length})
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: "all", label: "All" },
                        { id: "received", label: "Awaiting Deposit" },
                        { id: "partially_deposited", label: "Partial" },
                        { id: "deposited", label: "Deposited" },
                        { id: "pending", label: "Pending" },
                        { id: "reversed", label: "Reversed" },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setContribFilter(f.id)}
                        className="rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all"
                        style={{
                          background: contribFilter === f.id ? "var(--accent)" : "var(--surface-muted)",
                          color: contribFilter === f.id ? "#ffffff" : "var(--text-secondary)",
                        }}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="divide-y" style={{ borderColor: "var(--border)" }}>
                  {filteredContribs.map((c) => {
                    const deposited = getDepositedContributionPaise(c);
                    const remainingToDeposit = Math.max(0, c.amountPaise - deposited);
                    const collectorName = memberMap.get(c.recipientMemberId || c.memberId)?.name || "Collector";
                    const isReversed = c.depositStatus === "reversed" || c.status === "cancelled";
                    const isSelf = !c.recipientMemberId || c.recipientMemberId === c.memberId;

                    return (
                      <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div>
                          <div className="text-sm font-semibold" style={{ color: isReversed ? "var(--text-muted)" : "var(--text)" }}>
                            {memberMap.get(c.memberId)?.name || "Member"}{" "}
                            <span className="text-xs font-normal" style={{ color: "var(--text-muted)" }}>
                              {isSelf ? "(Self)" : `→ received by ${collectorName}`} · via {PAYMENT_METHOD_LABELS[c.paymentMethod]}
                            </span>
                          </div>
                          <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                            {formatDateFull(c.contributedAt)}
                            {c.reference ? ` · ${c.reference}` : ""}
                            {c.note ? ` · ${c.note}` : ""}
                            {!isReversed && remainingToDeposit > 0 && deposited > 0
                              ? ` · Deposited ${formatMoney(deposited, trip.currency)}, awaiting ${formatMoney(remainingToDeposit, trip.currency)}`
                              : ""}
                            {isReversed && c.reversalReason ? ` · Reversed: ${c.reversalReason}` : ""}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`font-bold text-sm tabular-nums ${isReversed ? "line-through opacity-50" : ""}`}
                            style={{ color: "var(--text)" }}
                          >
                            {formatMoney(c.amountPaise, trip.currency)}
                          </span>
                          {isReversed ? (
                            <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                              Reversed
                            </span>
                          ) : remainingToDeposit > 0 ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setDepositTarget(c);
                                  setDepositAmount(String(fromPaise(remainingToDeposit)));
                                  setDepositNote("");
                                }}
                                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                              >
                                Deposit to Pool
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setReverseTarget(c);
                                  setReverseReason("");
                                }}
                                className="rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-500 hover:bg-rose-500/10"
                              >
                                Reverse
                              </button>
                            </>
                          ) : (
                            <>
                              <span
                                className="rounded-full px-2.5 py-0.5 text-[11px] font-bold"
                                style={{ background: "var(--accent-soft)", color: "var(--accent-text)" }}
                              >
                                Deposited
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setReverseTarget(c);
                                  setReverseReason("");
                                }}
                                className="rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-500 hover:bg-rose-500/10"
                              >
                                Reverse
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {filteredContribs.length === 0 && (
                    <p className="py-6 text-center text-xs" style={{ color: "var(--text-muted)" }}>
                      No contributions match this filter.
                    </p>
                  )}
                </div>
              </div>

              {/* Wallet Transaction Ledger */}
              <div className="glass-panel rounded-3xl p-5 space-y-3">
                <h3 className="font-display text-base font-bold" style={{ color: "var(--text)" }}>
                  Shared Wallet Transaction Ledger ({tWalletTxs.length})
                </h3>
                <div className="divide-y" style={{ borderColor: "var(--border)" }}>
                  {tWalletTxs.map((tx) => (
                    <div key={tx.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                          style={{
                            background: tx.direction === "inflow" ? "var(--accent-soft)" : "var(--coral-soft)",
                            color: tx.direction === "inflow" ? "var(--accent)" : "var(--coral)",
                          }}
                        >
                          {tx.direction === "inflow" ? (
                            <ArrowDownLeft className="h-4 w-4" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate" style={{ color: "var(--text)" }}>
                            {tx.title}
                          </div>
                          <div className="text-[11px] capitalize" style={{ color: "var(--text-muted)" }}>
                            {tx.type.replace("_", " ")} · {formatDateShort(tx.occurredAt)}
                          </div>
                        </div>
                      </div>
                      <span
                        className="font-bold text-sm tabular-nums shrink-0"
                        style={{ color: tx.direction === "inflow" ? "var(--accent)" : "var(--coral)" }}
                      >
                        {tx.direction === "inflow" ? "+" : "−"}
                        {formatMoney(tx.amountPaise, trip.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ==================== EXPENSES TAB ==================== */}
          {tab === "expenses" && (
            <div className="space-y-5">
              <div className="glass-panel rounded-3xl p-4 sm:p-5 flex flex-col md:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4" style={{ color: "var(--text-muted)" }} />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search expenses..."
                    className="w-full rounded-xl py-2.5 pl-10 pr-4 text-sm outline-none min-h-[42px]"
                    style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
                  />
                </div>
                <select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                  className="rounded-xl px-3 py-2 text-xs font-semibold outline-none min-h-[42px]"
                  style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
                >
                  <option value="all">All Categories</option>
                  {Object.entries(CATEGORY_META).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
                <select
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                  className="rounded-xl px-3 py-2 text-xs font-semibold outline-none min-h-[42px]"
                  style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
                >
                  <option value="all">All Sources</option>
                  <option value="shared_wallet">Shared Wallet</option>
                  <option value="personal">Personal Payment</option>
                  <option value="multiple_payers">Multiple Payers</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setExpensePrefill(null);
                    setShowAddExpense(true);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white min-h-[42px] shrink-0"
                  style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
                >
                  <Plus className="h-4 w-4" />
                  Add Expense
                </button>
              </div>

              <div className="space-y-3">
                {filteredExpenses.length === 0 ? (
                  <div className="glass-panel rounded-3xl p-10 text-center text-sm" style={{ color: "var(--text-muted)" }}>
                    No matching expenses found.
                  </div>
                ) : (
                  filteredExpenses.map((e) => {
                    const meta = CATEGORY_META[e.category];
                    return (
                      <div key={e.id} className="glass-panel rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm" style={{ color: "var(--text)" }}>
                              {e.title}
                            </span>
                            <span
                              className="rounded-md px-2 py-0.5 text-[10px] font-bold"
                              style={{ background: meta.bg, color: meta.color }}
                            >
                              {meta.label}
                            </span>
                            <span
                              className="rounded-md px-2 py-0.5 text-[10px] font-bold"
                              style={{
                                background: e.paymentSource === "shared_wallet" ? "var(--accent-soft)" : "var(--sky-soft)",
                                color: e.paymentSource === "shared_wallet" ? "var(--accent-text)" : "var(--sky)",
                              }}
                            >
                              {PAYMENT_SOURCE_LABELS[e.paymentSource]}
                            </span>
                          </div>
                          <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                            {formatDateFull(e.occurredAt)} · {SPLIT_METHOD_LABELS[e.splitMethod]} · {e.shares.length} participants
                            {e.notes ? ` · ${e.notes}` : ""}
                          </div>
                          {e.paymentSource === "multiple_payers" && e.payers.length > 0 && (
                            <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                              Paid by:{" "}
                              {e.payers
                                .map((p) => `${memberMap.get(p.memberId)?.name ?? "Member"} (${formatMoney(p.amountPaise, trip.currency)})`)
                                .join(", ")}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                          <div className="font-display text-lg font-bold tabular-nums" style={{ color: "var(--text)" }}>
                            {formatMoney(e.amountPaise, trip.currency)}
                          </div>
                          <button
                            type="button"
                            onClick={() => deleteExpense(e.id)}
                            className="rounded-xl p-2 text-rose-500 hover:bg-rose-500/10 transition-colors"
                            aria-label={`Delete ${e.title}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* ==================== RECEIPTS TAB ==================== */}
          {tab === "receipts" && (
            <ReceiptScannerTab
              trip={trip}
              receipts={tReceipts}
              onCreateExpenseFromReceipt={(prefill) => {
                setExpensePrefill(prefill);
                setShowAddExpense(true);
              }}
            />
          )}

          {/* ==================== MEMBERS TAB ==================== */}
          {tab === "members" && (
            <div className="space-y-5">
              <div className="glass-panel rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-bold" style={{ color: "var(--text)" }}>
                    Invite Friends
                  </h2>
                  <p className="text-xs sm:text-sm" style={{ color: "var(--text-muted)" }}>
                    Share the 6-character code so members can join this trip wallet.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="glass-panel inline-flex items-center gap-2 rounded-xl px-4 py-2.5 font-mono text-sm font-bold tracking-widest min-h-[44px]"
                    style={{ color: "var(--accent)" }}
                  >
                    {trip.inviteCode}
                    {copiedInvite ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={handleShareInvite}
                    className="glass-panel inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold min-h-[44px]"
                    style={{ color: "var(--text)" }}
                  >
                    <Share2 className="h-4 w-4" />
                    Share
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddMember(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold text-white min-h-[44px]"
                    style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
                  >
                    <UserPlus className="h-4 w-4" />
                    Add Member
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {memberBalances.map((b) => {
                  const m = memberMap.get(b.memberId)!;
                  return (
                    <div key={b.memberId} className="glass-panel rounded-2xl p-5 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div
                            className="flex h-11 w-11 items-center justify-center rounded-2xl text-sm font-bold text-white shadow-sm"
                            style={{ background: m.avatarColor }}
                          >
                            {m.initials}
                          </div>
                          <div>
                            <div className="font-bold text-base flex items-center gap-2" style={{ color: "var(--text)" }}>
                              {m.name}
                              {m.role === "admin" && (
                                <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                  Admin
                                </span>
                              )}
                            </div>
                            <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                              {m.isWalletManager ? "Shared Wallet Manager · Ordinary Participant" : m.email || "Trip Member"}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => toggleMemberRole(trip.id, m.id)}
                            className="rounded-lg p-1.5 hover:bg-black/5 dark:hover:bg-white/10"
                            title="Toggle Admin/Member role"
                          >
                            <Shield className="h-4 w-4" style={{ color: "var(--text-muted)" }} />
                          </button>
                          {tMembers.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeMember(trip.id, m.id)}
                              className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-500/10"
                              title="Remove member"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-xl p-3 text-center" style={{ background: "var(--surface-muted)" }}>
                        <div>
                          <div className="text-[10px] uppercase" style={{ color: "var(--text-muted)" }}>Contributed</div>
                          <div className="text-xs font-bold tabular-nums" style={{ color: "var(--text)" }}>
                            {formatMoney(b.confirmedContributionPaise, trip.currency)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase" style={{ color: "var(--text-muted)" }}>Personal Paid</div>
                          <div className="text-xs font-bold tabular-nums" style={{ color: "var(--sky)" }}>
                            {formatMoney(b.personalPaidPaise, trip.currency)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase" style={{ color: "var(--text-muted)" }}>Net Balance</div>
                          <div
                            className="text-xs font-bold tabular-nums"
                            style={{
                              color:
                                b.netBalancePaise > 0
                                  ? "var(--accent)"
                                  : b.netBalancePaise < 0
                                  ? "var(--coral)"
                                  : "var(--text-muted)",
                            }}
                          >
                            {formatMoney(b.netBalancePaise, trip.currency, { showSign: true })}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ==================== SETTLEMENTS TAB ==================== */}
          {tab === "settlements" && (
            <div className="space-y-6">
              <div
                className="rounded-2xl p-4 text-xs leading-relaxed"
                style={{ background: "var(--accent-soft)", color: "var(--accent-text)", border: "1px solid var(--border)" }}
              >
                <strong>Accounting Separation Guarantee:</strong> Personal Net Balance = Eligible Personal Payments − Eligible Personal Shares ± Completed Settlements. Pooled wallet contributions &amp; shared wallet expenses are kept completely separate.
              </div>

              {/* Net Balances Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {memberBalances.map((b) => (
                  <div key={b.memberId} className="glass-panel rounded-2xl p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm" style={{ color: "var(--text)" }}>
                        {b.memberName}
                      </span>
                      <span
                        className="font-display text-lg font-bold tabular-nums"
                        style={{
                          color:
                            b.netBalancePaise > 0
                              ? "var(--accent)"
                              : b.netBalancePaise < 0
                              ? "var(--coral)"
                              : "var(--text-muted)",
                        }}
                      >
                        {formatMoney(b.netBalancePaise, trip.currency, { showSign: true })}
                      </span>
                    </div>
                    <div className="flex justify-between text-[11px]" style={{ color: "var(--text-muted)" }}>
                      <span>Personal Paid: {formatMoney(b.personalPaidPaise, trip.currency)}</span>
                      <span>Share: {formatMoney(b.personalExpenseSharePaise, trip.currency)}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Simplified Repayment Plan */}
              <div className="glass-panel rounded-3xl p-5 space-y-4">
                <h3 className="font-display text-base font-bold" style={{ color: "var(--text)" }}>
                  Simplified Repayment Plan
                </h3>
                {simplifiedDebts.length === 0 ? (
                  <div className="py-8 text-center space-y-2">
                    <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-500" />
                    <div className="font-bold text-sm" style={{ color: "var(--text)" }}>
                      Everyone is completely settled!
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {simplifiedDebts.map((d) => (
                      <div
                        key={d.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
                        style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}
                      >
                        <div className="text-sm">
                          <strong style={{ color: "var(--text)" }}>{d.fromMemberName}</strong>{" "}
                          <span style={{ color: "var(--text-muted)" }}>owes</span>{" "}
                          <strong style={{ color: "var(--text)" }}>{d.toMemberName}</strong>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-display text-lg font-bold tabular-nums" style={{ color: "var(--text)" }}>
                            {formatMoney(d.amountPaise, trip.currency)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSettleTarget(d)}
                            className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 min-h-[38px]"
                          >
                            Mark as Settled
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Settlement History */}
              <div className="glass-panel rounded-3xl p-5 space-y-3">
                <h3 className="font-display text-base font-bold" style={{ color: "var(--text)" }}>
                  Settlement History ({tSettlements.length})
                </h3>
                {tSettlements.length === 0 ? (
                  <p className="py-4 text-xs" style={{ color: "var(--text-muted)" }}>No settlements completed yet.</p>
                ) : (
                  <div className="divide-y" style={{ borderColor: "var(--border)" }}>
                    {tSettlements.map((s) => (
                      <div key={s.id} className="flex items-center justify-between py-3 text-sm">
                        <div>
                          <div className="font-semibold" style={{ color: "var(--text)" }}>
                            {memberMap.get(s.fromMemberId)?.name} → {memberMap.get(s.toMemberId)?.name}
                          </div>
                          <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                            {formatDateFull(s.settledAt)} {s.note ? `· ${s.note}` : ""}
                          </div>
                        </div>
                        <span className="font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                          {formatMoney(s.amountPaise, trip.currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== ANALYTICS & REPORTS TAB ==================== */}
          {tab === "analytics" && (
            <AnalyticsReportsTab
              trip={trip}
              wallet={wallet}
              members={tMembers}
              contributions={tContribs}
              expenses={tExpenses}
              walletTransactions={tWalletTxs}
              settlements={tSettlements}
              balances={memberBalances}
              debts={simplifiedDebts}
            />
          )}

          {/* ==================== ACTIVITY TAB ==================== */}
          {tab === "activity" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="glass-panel rounded-3xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold" style={{ color: "var(--text)" }}>
                    Notifications ({unreadNotifs} unread)
                  </h3>
                  {unreadNotifs > 0 && (
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      className="text-xs font-semibold hover:underline"
                      style={{ color: "var(--accent)" }}
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="space-y-2">
                  {tNotifs.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => markNotificationRead(n.id)}
                      className="w-full text-left rounded-2xl p-3.5 text-xs transition-all"
                      style={{
                        background: n.read ? "var(--surface-muted)" : "var(--accent-soft)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      <div className="font-bold flex items-center justify-between" style={{ color: "var(--text)" }}>
                        <span>{n.title}</span>
                        {!n.read && <span className="h-2 w-2 rounded-full bg-emerald-500" />}
                      </div>
                      <p className="mt-1" style={{ color: "var(--text-secondary)" }}>{n.message}</p>
                      <div className="mt-1 text-[10px]" style={{ color: "var(--text-muted)" }}>
                        {formatDateTime(n.createdAt)}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="glass-panel rounded-3xl p-5 space-y-3">
                <h3 className="font-display text-base font-bold" style={{ color: "var(--text)" }}>
                  Trip Audit Trail ({tLogs.length})
                </h3>
                <div className="space-y-2.5">
                  {tLogs.map((l) => (
                    <div key={l.id} className="rounded-2xl p-3 text-xs" style={{ background: "var(--surface-muted)" }}>
                      <div className="font-semibold" style={{ color: "var(--text)" }}>
                        {l.actorName} — {l.action}
                      </div>
                      <div className="mt-0.5 flex justify-between text-[11px]" style={{ color: "var(--text-muted)" }}>
                        <span>{formatDateTime(l.createdAt)}</span>
                        {l.amountPaise && <span className="font-bold tabular-nums">{formatMoney(l.amountPaise, trip.currency)}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ==================== SETTINGS TAB ==================== */}
          {tab === "settings" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="glass-panel rounded-3xl p-5 space-y-4">
                <h3 className="font-display text-base font-bold" style={{ color: "var(--text)" }}>
                  Profile & Preferences
                </h3>
                <div>
                  <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Display Name
                  </label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[42px]"
                    style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Preferred Currency
                  </label>
                  <select
                    value={editCurrency}
                    onChange={(e) => setEditCurrency(e.target.value as CurrencyCode)}
                    className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[42px]"
                    style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
                  >
                    {(["INR", "USD", "EUR", "GBP", "AED", "SGD", "THB", "JPY"] as CurrencyCode[]).map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Appearance Theme
                  </label>
                  <ThemeToggle />
                </div>
                <button
                  type="button"
                  onClick={() => updateProfile({ fullName: editName, preferredCurrency: editCurrency })}
                  className="rounded-xl px-5 py-2.5 text-xs font-bold text-white min-h-[42px]"
                  style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
                >
                  Save Profile
                </button>
              </div>

              <div className="glass-panel rounded-3xl p-5 space-y-4">
                <h3 className="font-display text-base font-bold" style={{ color: "var(--text)" }}>
                  Offline-First Sync & System Status
                </h3>
                <div className="space-y-2 text-xs" style={{ color: "var(--text-secondary)" }}>
                  <div className="flex justify-between rounded-xl p-3" style={{ background: "var(--surface-muted)" }}>
                    <span>Network Status</span>
                    <strong className={isOnline ? "text-emerald-500" : "text-amber-500"}>
                      {isOnline ? "Online" : "Offline"}
                    </strong>
                  </div>
                  <div className="flex justify-between rounded-xl p-3" style={{ background: "var(--surface-muted)" }}>
                    <span>Pending Sync Operations</span>
                    <strong className="tabular-nums">{pendingSyncCount}</strong>
                  </div>
                  <div className="flex justify-between rounded-xl p-3" style={{ background: "var(--surface-muted)" }}>
                    <span>Last Synchronized</span>
                    <strong>{lastSyncedAt ? formatDateTime(lastSyncedAt) : "Not synced yet"}</strong>
                  </div>
                  <div className="flex justify-between rounded-xl p-3" style={{ background: "var(--surface-muted)" }}>
                    <span>Signed In As</span>
                    <strong className="truncate max-w-[180px]">{profile.email || profile.fullName}</strong>
                  </div>
                  <div className="flex justify-between rounded-xl p-3" style={{ background: "var(--surface-muted)" }}>
                    <span>Firebase Google Auth</span>
                    <strong className={firebaseConfigured ? "text-emerald-500" : "text-amber-500"}>
                      {firebaseConfigured ? "Connected" : "Not Configured"}
                    </strong>
                  </div>
                  <div className="flex justify-between rounded-xl p-3" style={{ background: "var(--surface-muted)" }}>
                    <span>Supabase Cloud Auth</span>
                    <strong className={supabaseConfigured ? "text-emerald-500" : "text-amber-500"}>
                      {supabaseConfigured ? "Configured" : "Local IndexedDB Mode"}
                    </strong>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={triggerSyncNow}
                    disabled={isSyncing}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white min-h-[42px]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
                    Sync Now
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await resetDemoData();
                      router.push("/trips");
                    }}
                    className="glass-panel inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold min-h-[42px]"
                    style={{ color: "var(--coral)" }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Demo Data
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const backup = {
                        exportedAt: new Date().toISOString(),
                        profile,
                        trip,
                        members: tMembers,
                        contributions: tContribs,
                        expenses: tExpenses,
                        walletTransactions: tWalletTxs,
                        settlements: tSettlements,
                        activityLogs: tLogs,
                      };
                      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `${trip.name.toLowerCase().replace(/\s+/g, "-")}-backup.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                      pushToast("Trip backup JSON downloaded", "success");
                    }}
                    className="glass-panel inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold min-h-[42px]"
                    style={{ color: "var(--accent)" }}
                  >
                    Export Backup JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLogoutConfirm(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/15 px-4 py-2.5 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/25 min-h-[42px]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Log Out
                  </button>
                  <InstallAppButton label="Add to Home Screen" />
                  <button
                    type="button"
                    onClick={() => setShowDeleteTripConfirm(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-rose-500 min-h-[42px]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Trip
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Mobile Floating Add Expense Button */}
      <button
        type="button"
        onClick={() => {
          setExpensePrefill(null);
          setShowAddExpense(true);
        }}
        className="fixed bottom-20 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full text-white shadow-xl transition-transform active:scale-95 lg:hidden"
        style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
        aria-label="Add expense"
      >
        <Plus className="h-6 w-6" />
      </button>

      {/* Mobile Bottom Navigation */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around px-1 pt-1.5 pb-safe backdrop-blur-xl lg:hidden"
        style={{
          background: "var(--surface-elevated)",
          borderTop: "1px solid var(--border)",
        }}
      >
        {NAV_ITEMS.slice(0, 6).map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className="flex flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 min-w-[52px] min-h-[48px] transition-colors"
              style={{ color: active ? "var(--accent)" : "var(--text-muted)" }}
            >
              <Icon className="h-4.5 w-4.5" />
              <span className="text-[10px] font-semibold">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      <AddExpenseModal
        open={showAddExpense}
        onClose={() => {
          setShowAddExpense(false);
          setExpensePrefill(null);
        }}
        trip={trip}
        members={tMembers}
        availableWalletBalancePaise={wallet.availableBalancePaise}
        prefill={expensePrefill}
      />

      <ContributionModal
        open={showContribution}
        onClose={() => setShowContribution(false)}
        trip={trip}
        members={tMembers}
      />

      <Modal
        open={showWalletAdj}
        onClose={() => setShowWalletAdj(false)}
        title="Wallet Refund or Adjustment"
        subtitle="Authorized changes are recorded directly in the shared wallet ledger."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleWalletAdjSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <select
              value={adjType}
              onChange={(e) => setAdjType(e.target.value as "refund" | "adjustment")}
              className="rounded-xl px-3 py-2.5 text-sm outline-none min-h-[44px]"
              style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
            >
              <option value="refund">Refund (Inflow)</option>
              <option value="adjustment">Authorized Adjustment</option>
            </select>
            {adjType === "adjustment" && (
              <select
                value={adjDir}
                onChange={(e) => setAdjDir(e.target.value as "inflow" | "outflow")}
                className="rounded-xl px-3 py-2.5 text-sm outline-none min-h-[44px]"
                style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
              >
                <option value="inflow">Add (+)</option>
                <option value="outflow">Deduct (−)</option>
              </select>
            )}
          </div>
          <input
            type="text"
            required
            placeholder="Title (e.g. Ferry cancellation refund)"
            value={adjTitle}
            onChange={(e) => setAdjTitle(e.target.value)}
            className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          />
          <input
            type="number"
            required
            min="0.01"
            step="0.01"
            placeholder={`Amount (${trip.currency})`}
            value={adjAmount}
            onChange={(e) => setAdjAmount(e.target.value)}
            className="w-full rounded-xl px-3.5 py-2.5 text-sm font-bold tabular-nums outline-none min-h-[44px]"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          />
          <input
            type="text"
            placeholder="Optional note"
            value={adjNote}
            onChange={(e) => setAdjNote(e.target.value)}
            className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[42px]"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          />
          <button
            type="submit"
            className="w-full rounded-xl py-3 text-sm font-bold text-white min-h-[46px]"
            style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
          >
            Save Ledger Entry
          </button>
        </form>
      </Modal>

      <Modal
        open={showAddMember}
        onClose={() => setShowAddMember(false)}
        title="Add Trip Member"
        subtitle="Add a member directly or share the 6-character invite code."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAddMemberSubmit} className="space-y-4">
          <input
            type="text"
            required
            placeholder="Full Name"
            value={newMemberName}
            onChange={(e) => setNewMemberName(e.target.value)}
            className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          />
          <input
            type="email"
            placeholder="Email (optional)"
            value={newMemberEmail}
            onChange={(e) => setNewMemberEmail(e.target.value)}
            className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          />
          <input
            type="number"
            min="0"
            placeholder={`Target Contribution (${trip.currency})`}
            value={newMemberTarget}
            onChange={(e) => setNewMemberTarget(e.target.value)}
            className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          />
          <button
            type="submit"
            className="w-full rounded-xl py-3 text-sm font-bold text-white min-h-[46px]"
            style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
          >
            Add Member
          </button>
        </form>
      </Modal>

      <Modal
        open={Boolean(settleTarget)}
        onClose={() => setSettleTarget(null)}
        title="Mark Settlement Paid"
        subtitle={
          settleTarget
            ? `${settleTarget.fromMemberName} pays ${settleTarget.toMemberName} ${formatMoney(settleTarget.amountPaise, trip.currency)}`
            : ""
        }
        maxWidth="max-w-md"
      >
        <form onSubmit={handleConfirmSettle} className="space-y-4">
          <select
            value={settleMethod}
            onChange={(e) => setSettleMethod(e.target.value as PaymentMethod)}
            className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          >
            <option value="upi">UPI</option>
            <option value="bank_transfer">Bank Transfer</option>
            <option value="cash">Cash</option>
            <option value="card">Card</option>
          </select>
          <input
            type="text"
            placeholder="Payment note / UPI ref (optional)"
            value={settleNote}
            onChange={(e) => setSettleNote(e.target.value)}
            className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          />
          <button
            type="submit"
            className="w-full rounded-xl py-3 text-sm font-bold text-white min-h-[46px]"
            style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
          >
            Confirm Settlement
          </button>
        </form>
      </Modal>

      <LogoutConfirmModal
        open={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={async () => {
          await signOut();
          router.replace("/auth");
        }}
        userEmail={profile.email}
      />

      <Modal
        open={showDeleteTripConfirm}
        onClose={() => setShowDeleteTripConfirm(false)}
        title={`Delete "${trip.name}"?`}
        subtitle="This permanently removes this trip, its wallet ledger, contributions, expenses, receipts, and settlements from this device."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-rose-500/10 p-3 text-xs font-medium text-rose-600 dark:text-rose-400">
            This action cannot be undone. Consider exporting a Backup JSON from Settings before deleting.
          </div>
          <div className="flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setShowDeleteTripConfirm(false)}
              className="glass-panel rounded-xl px-4 py-2.5 text-xs font-semibold min-h-[42px]"
              style={{ color: "var(--text)" }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                setShowDeleteTripConfirm(false);
                await deleteTrip(trip.id);
                router.replace("/trips");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-rose-500 min-h-[42px]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Trip
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={showTransferHolder}
        onClose={() => setShowTransferHolder(false)}
        title="Transfer Common Wallet Holder"
        subtitle={`Currently held by ${walletManager?.name || "Admin"} (${formatMoney(wallet.availableBalancePaise, trip.currency)})`}
        maxWidth="max-w-md"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!nextHolderId) return;
            await transferWalletHolder(trip.id, nextHolderId, holderNote);
            setHolderNote("");
            setShowTransferHolder(false);
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Who will hold the common money now?
            </label>
            <select
              value={nextHolderId}
              onChange={(e) => setNextHolderId(e.target.value)}
              className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
              style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
            >
              {tMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} {m.isWalletManager ? "(Current Holder)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Handover Note (Optional)
            </label>
            <input
              type="text"
              value={holderNote}
              onChange={(e) => setHolderNote(e.target.value)}
              placeholder="e.g. Sent remaining pool cash/UPI via GPay"
              className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
              style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-xl py-3 text-sm font-bold text-white min-h-[46px]"
            style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
          >
            Confirm Custody Transfer
          </button>
        </form>
      </Modal>

      {/* Partial / Full Deposit into Common Wallet Modal */}
      <Modal
        open={Boolean(depositTarget)}
        onClose={() => setDepositTarget(null)}
        title="Deposit Collected Money into Common Wallet"
        subtitle={
          depositTarget
            ? `From ${memberMap.get(depositTarget.memberId)?.name || "Member"} (via ${memberMap.get(depositTarget.recipientMemberId || depositTarget.memberId)?.name || "Collector"})`
            : ""
        }
        maxWidth="max-w-md"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!depositTarget) return;
            const paise = toPaise(depositAmount);
            if (paise <= 0) return;
            await depositContributionToWallet(depositTarget.id, paise, depositNote);
            setDepositTarget(null);
            setDepositAmount("");
            setDepositNote("");
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Amount to Deposit Now ({trip.currency}) — Partial deposits supported
            </label>
            <input
              type="number"
              required
              min="0.01"
              step="0.01"
              value={depositAmount}
              onChange={(e) => setDepositAmount(e.target.value)}
              className="w-full rounded-xl px-3.5 py-2.5 text-sm font-bold tabular-nums outline-none min-h-[44px]"
              style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
            />
          </div>
          <input
            type="text"
            value={depositNote}
            onChange={(e) => setDepositNote(e.target.value)}
            placeholder="Deposit note / UPI reference (optional)"
            className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          />
          <button
            type="submit"
            className="w-full rounded-xl py-3 text-sm font-bold text-white min-h-[46px]"
            style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
          >
            Confirm Deposit to Common Wallet
          </button>
        </form>
      </Modal>

      {/* Auditable Contribution Reversal Modal */}
      <Modal
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title="Reverse Contribution Record"
        subtitle="Preserves full financial audit history instead of silently deleting."
        maxWidth="max-w-md"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!reverseTarget) return;
            await reverseContribution(reverseTarget.id, reverseReason);
            setReverseTarget(null);
            setReverseReason("");
          }}
          className="space-y-4"
        >
          <input
            type="text"
            required
            value={reverseReason}
            onChange={(e) => setReverseReason(e.target.value)}
            placeholder="Reason for reversal (e.g. duplicate cash entry)"
            className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-rose-600 py-3 text-sm font-bold text-white hover:bg-rose-500 min-h-[46px]"
          >
            Confirm Audited Reversal
          </button>
        </form>
      </Modal>

      {/* Premium Share Invitation Link Modal */}
      <Modal
        open={showShareModal}
        onClose={() => setShowShareModal(false)}
        title={`Invite Friends to ${trip.name}`}
        subtitle={`Share the link below or code ${trip.inviteCode}. No private financial balances are shown on the invite page.`}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div
            className="flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 font-mono text-xs"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          >
            <span className="truncate">{shareUrl}</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(shareUrl);
                pushToast("Invitation link copied!", "success");
              }}
              className="shrink-0 rounded-lg p-1.5 hover:bg-black/5 dark:hover:bg-white/10"
              aria-label="Copy invite link"
            >
              <Copy className="h-4 w-4 text-emerald-500" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`You're invited to join "${trip.name}" on TripMate! Open: ${shareUrl} (or enter code ${trip.inviteCode})`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-500 min-h-[42px]"
            >
              WhatsApp
            </a>
            <a
              href={`sms:?body=${encodeURIComponent(`Join "${trip.name}" on TripMate: ${shareUrl} (code ${trip.inviteCode})`)}`}
              className="glass-panel flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold min-h-[42px]"
              style={{ color: "var(--text)" }}
            >
              SMS
            </a>
            <a
              href={`mailto:?subject=${encodeURIComponent(`Join ${trip.name} on TripMate`)}&body=${encodeURIComponent(`Hi! Join our trip "${trip.name}" (${trip.destination}) on TripMate:\n${shareUrl}\n\nOr use code: ${trip.inviteCode}`)}`}
              className="glass-panel flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold min-h-[42px]"
              style={{ color: "var(--text)" }}
            >
              Email
            </a>
            <button
              type="button"
              onClick={() => {
                if (typeof navigator !== "undefined" && navigator.share) {
                  navigator.share({
                    title: `Join ${trip.name}`,
                    text: `Join "${trip.name}" on TripMate!`,
                    url: shareUrl,
                  }).catch(() => undefined);
                } else {
                  navigator.clipboard.writeText(shareUrl);
                  pushToast("Invitation link copied!", "success");
                }
              }}
              className="glass-panel flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold min-h-[42px]"
              style={{ color: "var(--accent)" }}
            >
              Share Sheet
            </button>
          </div>

          <button
            type="button"
            onClick={async () => {
              const newToken = await ensureTripInviteToken(trip.id, true);
              setShareUrl(`${window.location.origin}/join/${newToken}`);
            }}
            className="w-full text-center text-xs font-semibold hover:underline pt-1"
            style={{ color: "var(--text-muted)" }}
          >
            Regenerate secure invitation link (invalidates old link)
          </button>
        </div>
      </Modal>
    </div>
  );
}
