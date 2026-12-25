"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { getLocalDB } from "@/lib/db/dexie";
import { buildDemoSeedData, DEMO_USER_ID } from "@/lib/finance/demo-data";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { getRedirectResult, onAuthStateChanged } from "firebase/auth";
import {
  getFirebaseAuth,
  isFirebaseConfigured,
  signInWithGoogleFirebase,
  signOutFirebase,
} from "@/lib/firebase/config";
import type {
  ActivityLog,
  AppNotification,
  Contribution,
  ContributionStatus,
  CurrencyCode,
  DepositStatus,
  Expense,
  MemberRole,
  PaymentMethod,
  Receipt,
  Settlement,
  SyncOperation,
  Trip,
  TripMember,
  UserProfile,
  WalletTransaction,
} from "@/lib/types";
import {
  generateId,
  generateInviteCode,
  generateInviteToken,
  getInitials,
  pickAvatarColor,
} from "@/lib/utils";

interface ToastMessage {
  id: string;
  title: string;
  type: "success" | "error" | "info";
}

interface TripMateContextValue {
  ready: boolean;
  firebaseConfigured: boolean;
  supabaseConfigured: boolean;
  isOnline: boolean;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  pendingSyncCount: number;
  profile: UserProfile | null;
  trips: Trip[];
  members: TripMember[];
  contributions: Contribution[];
  expenses: Expense[];
  walletTransactions: WalletTransaction[];
  settlements: Settlement[];
  receipts: Receipt[];
  activityLogs: ActivityLog[];
  notifications: AppNotification[];
  syncQueue: SyncOperation[];
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  pushToast: (title: string, type?: ToastMessage["type"]) => void;

  // Auth / Profile
  signInWithFirebaseGoogle: () => Promise<boolean>;
  enterDemoWorkspace: () => Promise<void>;
  signOut: () => Promise<void>;
  updateProfile: (patch: Partial<Pick<UserProfile, "fullName" | "avatarUrl" | "preferredCurrency" | "themePreference">>) => Promise<void>;
  refreshSupabaseSession: () => Promise<void>;

  // Trips
  createTrip: (input: {
    name: string;
    destination: string;
    description: string;
    startDate: string;
    endDate: string;
    currency: CurrencyCode;
    budgetPaise?: number;
    coverImage?: string;
    targetContributionPaise?: number;
  }) => Promise<Trip>;
  joinTripByCode: (code: string) => Promise<{ ok: boolean; trip?: Trip; message: string }>;
  joinTripByToken: (token: string) => Promise<{ ok: boolean; trip?: Trip; message: string }>;
  ensureTripInviteToken: (tripId: string, regenerate?: boolean) => Promise<string>;
  deleteTrip: (tripId: string) => Promise<void>;
  resetDemoData: () => Promise<void>;
  loadDemoTrips: () => Promise<void>;

  // Members
  addMember: (tripId: string, name: string, email?: string, targetContributionPaise?: number) => Promise<TripMember>;
  removeMember: (tripId: string, memberId: string) => Promise<void>;
  toggleMemberRole: (tripId: string, memberId: string) => Promise<void>;

  // Contributions & Wallet
  addContribution: (input: {
    tripId: string;
    memberId: string;
    recipientMemberId?: string;
    amountPaise: number;
    status: ContributionStatus;
    depositStatus?: DepositStatus;
    isAdditional?: boolean;
    paymentMethod: PaymentMethod;
    reference?: string;
    note?: string;
    proofUrl?: string;
    contributedAt?: string;
  }) => Promise<Contribution>;
  confirmContribution: (contributionId: string) => Promise<void>;
  depositContributionToWallet: (
    contributionId: string,
    depositAmountPaise: number,
    note?: string
  ) => Promise<void>;
  reverseContribution: (contributionId: string, reason: string) => Promise<void>;
  addWalletTransaction: (input: {
    tripId: string;
    type: "refund" | "adjustment";
    direction: "inflow" | "outflow";
    amountPaise: number;
    title: string;
    note?: string;
    occurredAt?: string;
  }) => Promise<WalletTransaction>;
  transferWalletHolder: (tripId: string, newHolderMemberId: string, note?: string) => Promise<void>;

  // Expenses
  addExpense: (expense: Omit<Expense, "id" | "createdAt" | "updatedAt" | "createdBy">) => Promise<Expense>;
  updateExpense: (id: string, patch: Partial<Expense>) => Promise<void>;
  deleteExpense: (id: string) => Promise<void>;

  // Settlements
  addSettlement: (input: {
    tripId: string;
    fromMemberId: string;
    toMemberId: string;
    amountPaise: number;
    paymentMethod?: PaymentMethod;
    note?: string;
    settledAt?: string;
    idempotencyKey?: string;
  }) => Promise<{ ok: boolean; message: string }>;

  // Receipts
  addReceipt: (receipt: Omit<Receipt, "id" | "createdAt" | "uploadedBy">) => Promise<Receipt>;
  verifyReceipt: (id: string, patch: Partial<Receipt>) => Promise<void>;

  // Notifications
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;

  // Offline Sync
  triggerSyncNow: () => Promise<void>;
}

const TripMateContext = createContext<TripMateContextValue | null>(null);

export function TripMateProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [firebaseConfigured] = useState(() => isFirebaseConfigured());
  const [supabaseConfigured] = useState(() => isSupabaseConfigured());
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [members, setMembers] = useState<TripMember[]>([]);
  const [contributions, setContributions] = useState<Contribution[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [walletTransactions, setWalletTransactions] = useState<WalletTransaction[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [syncQueue, setSyncQueue] = useState<SyncOperation[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((title: string, type: ToastMessage["type"] = "success") => {
    const id = generateId("toast");
    setToasts((prev) => [...prev.slice(-3), { id, title, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadAllFromDexie = useCallback(async () => {
    const db = getLocalDB();
    const [
      profList,
      tList,
      mList,
      cList,
      eList,
      wList,
      sList,
      rList,
      aList,
      nList,
      qList,
    ] = await Promise.all([
      db.profiles.toArray(),
      db.trips.toArray(),
      db.members.toArray(),
      db.contributions.toArray(),
      db.expenses.toArray(),
      db.walletTransactions.toArray(),
      db.settlements.toArray(),
      db.receipts.toArray(),
      db.activityLogs.toArray(),
      db.notifications.toArray(),
      db.syncQueue.toArray(),
    ]);

    const activeProfId = typeof window !== "undefined" ? localStorage.getItem("tripmate-active-user") : null;
    const activeProf = activeProfId ? profList.find((p) => p.id === activeProfId) ?? null : null;
    setProfile(activeProf);
    setTrips(tList.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    setMembers(mList);
    setContributions(cList.sort((a, b) => b.contributedAt.localeCompare(a.contributedAt)));
    setExpenses(eList.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)));
    setWalletTransactions(wList.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)));
    setSettlements(sList.sort((a, b) => b.settledAt.localeCompare(a.settledAt)));
    setReceipts(rList.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    setActivityLogs(aList.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    setNotifications(nList.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    setSyncQueue(qList.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  }, []);

  const refreshSupabaseSession = useCallback(async () => {
    const supabase = createClient();
    if (!supabase) return;
    const { data } = await supabase.auth.getUser();
    if (data?.user) {
      const user = data.user;
      const meta = user.user_metadata || {};
      const mapped: UserProfile = {
        id: user.id,
        fullName: meta.full_name || meta.name || user.email?.split("@")[0] || "Traveler",
        email: user.email || "",
        avatarUrl: meta.avatar_url || meta.picture,
        preferredCurrency: "INR",
        themePreference: "system",
        createdAt: user.created_at,
        updatedAt: new Date().toISOString(),
        authProvider: user.app_metadata?.provider === "google" ? "google" : "email",
      };
      const db = getLocalDB();
      await db.profiles.put(mapped);
      localStorage.setItem("tripmate-active-user", mapped.id);
      setProfile(mapped);
    }
  }, []);

  const enqueueSync = useCallback(
    async (
      entityType: string,
      entityId: string,
      operation: "create" | "update" | "delete",
      payload: unknown,
      tripId?: string
    ) => {
      const op: SyncOperation = {
        id: generateId("sync"),
        idempotencyKey: `${entityType}:${entityId}:${operation}:${Date.now()}`,
        tripId,
        entityType,
        entityId,
        operation,
        payload,
        status: "pending",
        retryCount: 0,
        createdAt: new Date().toISOString(),
      };
      const db = getLocalDB();
      await db.syncQueue.put(op);
      setSyncQueue((prev) => [op, ...prev]);

      // Immediately push to Supabase when online and signed in with Firebase
      if (isOnline && supabaseConfigured && typeof navigator !== "undefined" && navigator.onLine) {
        try {
          const auth = getFirebaseAuth();
          const idToken = await auth?.currentUser?.getIdToken().catch(() => undefined);
          if (idToken) {
            fetch("/api/sync/push", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({ operations: [op] }),
            })
              .then(async (res) => {
                if (!res.ok) return;
                const data = (await res.json().catch(() => ({}))) as { syncedIds?: string[]; syncedAt?: string };
                if (Array.isArray(data.syncedIds) && data.syncedIds.includes(op.id)) {
                  const syncedAt = data.syncedAt || new Date().toISOString();
                  await db.syncQueue.update(op.id, { status: "synced", syncedAt });
                  setSyncQueue((prev) =>
                    prev.map((item) => (item.id === op.id ? { ...item, status: "synced", syncedAt } : item))
                  );
                }
              })
              .catch(() => undefined);
          }
        } catch {
          // Remains safely queued as pending for next Sync Now
        }
      }
    },
    [isOnline, supabaseConfigured]
  );

  const logActivityAndNotify = useCallback(
    async (params: {
      tripId: string;
      action: string;
      entityType: ActivityLog["entityType"];
      notifTitle: string;
      notifMessage: string;
      notifType: AppNotification["type"];
      amountPaise?: number;
      entityId?: string;
    }) => {
      const db = getLocalDB();
      const now = new Date().toISOString();
      const act: ActivityLog = {
        id: generateId("act"),
        tripId: params.tripId,
        actorName: profile?.fullName || "Traveler",
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        amountPaise: params.amountPaise,
        createdAt: now,
      };
      const notif: AppNotification = {
        id: generateId("notif"),
        tripId: params.tripId,
        title: params.notifTitle,
        message: params.notifMessage,
        type: params.notifType,
        read: false,
        createdAt: now,
      };
      await Promise.all([db.activityLogs.put(act), db.notifications.put(notif)]);
      setActivityLogs((prev) => [act, ...prev]);
      setNotifications((prev) => [notif, ...prev]);
    },
    [profile]
  );

  // Register Service Worker + online/offline listeners + bootstrap DB
  useEffect(() => {
    queueMicrotask(() => {
      setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    });
    const onOnline = () => {
      setIsOnline(true);
      pushToast("Back online — ready to sync", "info");
    };
    const onOffline = () => {
      setIsOnline(false);
      pushToast("Offline mode — changes saved locally in IndexedDB", "info");
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    const savedLastSync = localStorage.getItem("tripmate-last-sync");
    if (savedLastSync) {
      queueMicrotask(() => setLastSyncedAt(savedLastSync));
    }

    let unsubscribeFirebase: (() => void) | undefined;
    const fbAuth = getFirebaseAuth();
    if (fbAuth) {
      getRedirectResult(fbAuth).catch((err) => {
        const code = (err as { code?: string })?.code;
        if (code && code !== "auth/popup-closed-by-user") {
          pushToast(
            code === "auth/unauthorized-domain"
              ? "Add this domain under Firebase Console → Auth → Authorized domains."
              : "Google Sign-In redirect failed. Please try again.",
            "error"
          );
        }
      });

      unsubscribeFirebase = onAuthStateChanged(fbAuth, async (fbUser) => {
        if (fbUser) {
          const db = getLocalDB();
          const existing = await db.profiles.get(fbUser.uid);
          const mapped: UserProfile = {
            id: fbUser.uid,
            fullName: existing?.fullName || fbUser.displayName || fbUser.email?.split("@")[0] || "Traveler",
            email: fbUser.email || existing?.email || "",
            avatarUrl: fbUser.photoURL || existing?.avatarUrl,
            preferredCurrency: existing?.preferredCurrency || "INR",
            themePreference: existing?.themePreference || "system",
            createdAt: existing?.createdAt || fbUser.metadata?.creationTime || new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            authProvider: "google",
          };
          await db.profiles.put(mapped);
          localStorage.setItem("tripmate-active-user", mapped.id);
          setProfile(mapped);
        }
      });
    }

    (async () => {
      try {
        await refreshSupabaseSession();
        await loadAllFromDexie();
      } catch (err) {
        console.error("Failed initializing TripMate store:", err);
      } finally {
        setReady(true);
      }
    })();

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      if (unsubscribeFirebase) unsubscribeFirebase();
    };
  }, [loadAllFromDexie, pushToast, refreshSupabaseSession]);

  const loadDemoTrips = useCallback(async () => {
    const db = getLocalDB();
    const userId = profile?.id || DEMO_USER_ID;
    const seed = buildDemoSeedData(userId);
    await Promise.all([
      db.trips.bulkPut(seed.trips),
      db.members.bulkPut(seed.members),
      db.contributions.bulkPut(seed.contributions),
      db.expenses.bulkPut(seed.expenses),
      db.walletTransactions.bulkPut(seed.walletTransactions),
      db.settlements.bulkPut(seed.settlements),
      db.activityLogs.bulkPut(seed.activityLogs),
      db.notifications.bulkPut(seed.notifications),
    ]);
    await loadAllFromDexie();
    pushToast("Demo trips loaded: Goa & Manali", "success");
  }, [loadAllFromDexie, profile, pushToast]);

  const enterDemoWorkspace = useCallback(async () => {
    const db = getLocalDB();
    const demoProfile: UserProfile = {
      id: DEMO_USER_ID,
      fullName: "Dheeran",
      email: "dheeran@tripmate.demo",
      preferredCurrency: "INR",
      themePreference: "system",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isDemo: true,
      authProvider: "local_demo",
    };
    await db.profiles.put(demoProfile);
    localStorage.setItem("tripmate-active-user", DEMO_USER_ID);
    const existingTrips = await db.trips.count();
    if (existingTrips === 0) {
      const seed = buildDemoSeedData(DEMO_USER_ID);
      await Promise.all([
        db.trips.bulkPut(seed.trips),
        db.members.bulkPut(seed.members),
        db.contributions.bulkPut(seed.contributions),
        db.expenses.bulkPut(seed.expenses),
        db.walletTransactions.bulkPut(seed.walletTransactions),
        db.settlements.bulkPut(seed.settlements),
        db.activityLogs.bulkPut(seed.activityLogs),
        db.notifications.bulkPut(seed.notifications),
      ]);
    }
    await loadAllFromDexie();
    pushToast("Welcome to Trip Expense Manager Demo Workspace", "success");
  }, [loadAllFromDexie, pushToast]);

  const resetDemoData = useCallback(async () => {
    const db = getLocalDB();
    const demoTrips = (await db.trips.toArray()).filter((t) => t.isDemo);
    const demoTripIds = new Set(demoTrips.map((t) => t.id));
    await Promise.all([
      db.trips.bulkDelete(Array.from(demoTripIds)),
      db.members.where("tripId").anyOf(Array.from(demoTripIds)).delete(),
      db.contributions.where("tripId").anyOf(Array.from(demoTripIds)).delete(),
      db.expenses.where("tripId").anyOf(Array.from(demoTripIds)).delete(),
      db.walletTransactions.where("tripId").anyOf(Array.from(demoTripIds)).delete(),
      db.settlements.where("tripId").anyOf(Array.from(demoTripIds)).delete(),
      db.activityLogs.where("tripId").anyOf(Array.from(demoTripIds)).delete(),
      db.notifications.where("tripId").anyOf(Array.from(demoTripIds)).delete(),
    ]);
    await loadDemoTrips();
  }, [loadDemoTrips]);

  const signInWithFirebaseGoogle = useCallback(async (): Promise<boolean> => {
    const fbUser = await signInWithGoogleFirebase();
    if (!fbUser) return false;
    const db = getLocalDB();
    const existing = await db.profiles.get(fbUser.uid);
    const mapped: UserProfile = {
      id: fbUser.uid,
      fullName: existing?.fullName || fbUser.displayName || fbUser.email?.split("@")[0] || "Traveler",
      email: fbUser.email || existing?.email || "",
      avatarUrl: fbUser.photoURL || existing?.avatarUrl,
      preferredCurrency: existing?.preferredCurrency || "INR",
      themePreference: existing?.themePreference || "system",
      createdAt: existing?.createdAt || fbUser.metadata?.creationTime || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      authProvider: "google",
    };
    await db.profiles.put(mapped);
    localStorage.setItem("tripmate-active-user", mapped.id);
    await loadAllFromDexie();
    pushToast(`Signed in as ${mapped.fullName}`, "success");
    return true;
  }, [loadAllFromDexie, pushToast]);

  const signOut = useCallback(async () => {
    await signOutFirebase().catch(() => undefined);
    const supabase = createClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => undefined);
    }
    localStorage.removeItem("tripmate-active-user");
    setProfile(null);
    pushToast("Signed out", "info");
  }, [pushToast]);

  const updateProfile = useCallback(
    async (patch: Partial<Pick<UserProfile, "fullName" | "avatarUrl" | "preferredCurrency" | "themePreference">>) => {
      if (!profile) return;
      const updated: UserProfile = {
        ...profile,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      const db = getLocalDB();
      await db.profiles.put(updated);
      setProfile(updated);
      await enqueueSync("profile", updated.id, "update", patch);
      pushToast("Profile updated", "success");
    },
    [enqueueSync, profile, pushToast]
  );

  const createTrip = useCallback(
    async (input: {
      name: string;
      destination: string;
      description: string;
      startDate: string;
      endDate: string;
      currency: CurrencyCode;
      budgetPaise?: number;
      coverImage?: string;
      targetContributionPaise?: number;
    }) => {
      const db = getLocalDB();
      const now = new Date().toISOString();
      const tripId = generateId("trip");
      const creatorMemberId = generateId("mem");
      const creatorName = profile?.fullName || "Organizer";
      const inviteCode = generateInviteCode();

      const today = new Date().toISOString().slice(0, 10);
      const status: Trip["status"] =
        input.endDate < today ? "completed" : input.startDate > today ? "upcoming" : "active";

      const trip: Trip = {
        id: tripId,
        name: input.name.trim(),
        destination: input.destination.trim(),
        description: input.description.trim(),
        startDate: input.startDate,
        endDate: input.endDate,
        currency: input.currency,
        budgetPaise: input.budgetPaise,
        coverImage: input.coverImage || "/images/jaipur.jpg",
        inviteCode,
        status,
        createdBy: profile?.id || DEMO_USER_ID,
        walletManagerMemberId: creatorMemberId,
        createdAt: now,
        updatedAt: now,
      };

      const creatorMember: TripMember = {
        id: creatorMemberId,
        tripId,
        userId: profile?.id || DEMO_USER_ID,
        name: creatorName,
        email: profile?.email,
        avatarUrl: profile?.avatarUrl,
        initials: getInitials(creatorName),
        avatarColor: pickAvatarColor(creatorName),
        role: "admin",
        isWalletManager: true,
        targetContributionPaise: input.targetContributionPaise ?? 0,
        joinedAt: now,
      };

      await Promise.all([db.trips.put(trip), db.members.put(creatorMember)]);
      setTrips((prev) => [trip, ...prev]);
      setMembers((prev) => [...prev, creatorMember]);

      await enqueueSync("trip", trip.id, "create", { trip, creatorMember }, trip.id);
      // Immediately push to cloud when online so other phones can join with the 6-char code right away
      if (typeof navigator !== "undefined" && navigator.onLine) {
        try {
          const auth = getFirebaseAuth();
          const idToken = await auth?.currentUser?.getIdToken().catch(() => undefined);
          if (idToken) {
            fetch("/api/sync/push", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({
                operations: [
                  {
                    id: generateId("op"),
                    idempotencyKey: `trip_create_${trip.id}`,
                    tripId: trip.id,
                    entityType: "trip",
                    entityId: trip.id,
                    operation: "create",
                    payload: { trip, creatorMember },
                  },
                ],
              }),
            }).catch(() => undefined);
          }
        } catch {
          // Safely stays in local sync queue
        }
      }
      await logActivityAndNotify({
        tripId: trip.id,
        action: `Created trip "${trip.name}" with invite code ${trip.inviteCode}`,
        entityType: "trip",
        notifTitle: "Trip created",
        notifMessage: `${trip.name} is ready. Share code ${trip.inviteCode} to invite friends.`,
        notifType: "trip",
        entityId: trip.id,
      });
      pushToast(`Created "${trip.name}"`, "success");
      return trip;
    },
    [enqueueSync, logActivityAndNotify, profile, pushToast]
  );

  const deleteTrip = useCallback(
    async (tripId: string) => {
      const target = trips.find((t) => t.id === tripId);
      const db = getLocalDB();
      await Promise.all([
        db.trips.delete(tripId),
        db.members.where("tripId").equals(tripId).delete(),
        db.contributions.where("tripId").equals(tripId).delete(),
        db.expenses.where("tripId").equals(tripId).delete(),
        db.walletTransactions.where("tripId").equals(tripId).delete(),
        db.settlements.where("tripId").equals(tripId).delete(),
        db.receipts.where("tripId").equals(tripId).delete(),
        db.activityLogs.where("tripId").equals(tripId).delete(),
        db.notifications.where("tripId").equals(tripId).delete(),
      ]);

      setTrips((prev) => prev.filter((t) => t.id !== tripId));
      setMembers((prev) => prev.filter((m) => m.tripId !== tripId));
      setContributions((prev) => prev.filter((c) => c.tripId !== tripId));
      setExpenses((prev) => prev.filter((e) => e.tripId !== tripId));
      setWalletTransactions((prev) => prev.filter((w) => w.tripId !== tripId));
      setSettlements((prev) => prev.filter((s) => s.tripId !== tripId));
      setReceipts((prev) => prev.filter((r) => r.tripId !== tripId));
      setActivityLogs((prev) => prev.filter((a) => a.tripId !== tripId));
      setNotifications((prev) => prev.filter((n) => n.tripId !== tripId));

      await enqueueSync("trip", tripId, "delete", { tripId }, tripId);
      pushToast(`Deleted trip "${target?.name || "Trip"}"`, "info");
    },
    [enqueueSync, pushToast, trips]
  );

  const joinTripByCode = useCallback(
    async (rawCode: string): Promise<{ ok: boolean; trip?: Trip; message: string }> => {
      const code = rawCode.trim().toUpperCase();
      if (code.length !== 6) {
        return { ok: false, message: "Invitation code must be exactly 6 characters." };
      }
      const db = getLocalDB();
      const allLocalTrips = await db.trips.toArray();
      let target = allLocalTrips.find((t) => (t.inviteCode || "").trim().toUpperCase() === code);

      // If not found on this device, try the cloud database if online & configured
      if (!target && typeof navigator !== "undefined" && navigator.onLine) {
        try {
          const auth = getFirebaseAuth();
          const idToken = await auth?.currentUser?.getIdToken().catch(() => undefined);
          if (idToken) {
            const res = await fetch("/api/trips/join", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({ code, fullName: profile?.fullName }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.ok && data.trip) {
              const row = data.trip as Record<string, unknown>;
              const syncedTrip: Trip = {
                id: String(row.id),
                name: String(row.name || "Shared Trip"),
                destination: String(row.destination || ""),
                description: String(row.description || ""),
                startDate: String(row.start_date || new Date().toISOString().slice(0, 10)),
                endDate: String(row.end_date || new Date().toISOString().slice(0, 10)),
                currency: (row.currency as CurrencyCode) || "INR",
                budgetPaise: typeof row.budget_paise === "number" ? row.budget_paise : undefined,
                coverImage: typeof row.cover_image === "string" ? row.cover_image : "/images/goa.jpg",
                inviteCode: String(row.invite_code || code).toUpperCase(),
                inviteToken: typeof row.invite_token === "string" ? row.invite_token : undefined,
                status: (row.status as Trip["status"]) || "active",
                createdBy: String(row.created_by || ""),
                walletManagerMemberId: typeof row.wallet_manager_member_id === "string" ? row.wallet_manager_member_id : "",
                createdAt: String(row.created_at || new Date().toISOString()),
                updatedAt: String(row.updated_at || new Date().toISOString()),
              };
              await db.trips.put(syncedTrip);
              setTrips((prev) => [syncedTrip, ...prev.filter((t) => t.id !== syncedTrip.id)]);
              target = syncedTrip;
              pushToast(data.message || `Joined "${syncedTrip.name}"`, "success");
              return { ok: true, trip: syncedTrip, message: data.message || `Successfully joined "${syncedTrip.name}"!` };
            }
            if (res.status === 503) {
              return {
                ok: false,
                message: `No trip with code "${code}" exists on this phone. Trips created on another phone require Supabase cloud sync to be connected in Vercel (currently running in local device mode).`,
              };
            }
            if (typeof data?.message === "string" && data.message) {
              return { ok: false, message: data.message };
            }
          }
        } catch {
          // Fall through to honest local-only message
        }
      }

      if (!target) {
        return {
          ok: false,
          message: supabaseConfigured
            ? `No trip found with code "${code}". Double-check the 6-character code and your internet connection.`
            : `No trip with code "${code}" exists on this phone yet. Multi-device trip sharing needs Supabase cloud sync connected in Vercel — right now trips are stored only on the device that created them. (Demo codes: GOA26X / MNL27P)`,
        };
      }

      const existingMembers = await db.members.where("tripId").equals(target.id).toArray();
      const alreadyIn = existingMembers.some(
        (m) =>
          (profile?.id && m.userId === profile.id) ||
          (profile?.email && m.email && m.email.toLowerCase() === profile.email.toLowerCase())
      );

      if (alreadyIn) {
        return { ok: true, trip: target, message: `You're already a member of "${target.name}".` };
      }

      const newMember: TripMember = {
        id: generateId("mem"),
        tripId: target.id,
        userId: profile?.id || DEMO_USER_ID,
        name: profile?.fullName || "New Traveler",
        email: profile?.email,
        initials: getInitials(profile?.fullName || "NT"),
        avatarColor: pickAvatarColor(profile?.fullName || code),
        role: "member",
        isWalletManager: false,
        joinedAt: new Date().toISOString(),
      };
      await db.members.put(newMember);
      setMembers((prev) => [...prev, newMember]);
      await enqueueSync("member", newMember.id, "create", newMember, target.id);
      await logActivityAndNotify({
        tripId: target.id,
        action: `${newMember.name} joined using code ${code}`,
        entityType: "member",
        notifTitle: "Member joined",
        notifMessage: `${newMember.name} joined ${target.name}.`,
        notifType: "member",
        entityId: newMember.id,
      });
      pushToast(`Joined "${target.name}"`, "success");
      return { ok: true, trip: target, message: `Successfully joined "${target.name}"!` };
    },
    [enqueueSync, logActivityAndNotify, profile, pushToast, supabaseConfigured]
  );

  const addMember = useCallback(
    async (tripId: string, name: string, email?: string, targetContributionPaise?: number) => {
      const db = getLocalDB();
      const member: TripMember = {
        id: generateId("mem"),
        tripId,
        name: name.trim(),
        email: email?.trim() || undefined,
        initials: getInitials(name),
        avatarColor: pickAvatarColor(name + Date.now()),
        role: "member",
        isWalletManager: false,
        targetContributionPaise: targetContributionPaise ?? 0,
        joinedAt: new Date().toISOString(),
      };
      await db.members.put(member);
      setMembers((prev) => [...prev, member]);
      await enqueueSync("member", member.id, "create", member, tripId);
      await logActivityAndNotify({
        tripId,
        action: `Added ${member.name} to the trip`,
        entityType: "member",
        notifTitle: "New member added",
        notifMessage: `${member.name} is now part of this trip.`,
        notifType: "member",
        entityId: member.id,
      });
      pushToast(`Added ${member.name}`, "success");
      return member;
    },
    [enqueueSync, logActivityAndNotify, pushToast]
  );

  const removeMember = useCallback(
    async (tripId: string, memberId: string) => {
      const db = getLocalDB();
      await db.members.delete(memberId);
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
      await enqueueSync("member", memberId, "delete", { memberId }, tripId);
      pushToast("Member removed", "info");
    },
    [enqueueSync, pushToast]
  );

  const toggleMemberRole = useCallback(
    async (tripId: string, memberId: string) => {
      const target = members.find((m) => m.id === memberId);
      if (!target) return;
      const nextRole: MemberRole = target.role === "admin" ? "member" : "admin";
      const updated: TripMember = { ...target, role: nextRole };
      const db = getLocalDB();
      await db.members.put(updated);
      setMembers((prev) => prev.map((m) => (m.id === memberId ? updated : m)));
      await enqueueSync("member", memberId, "update", { role: nextRole }, tripId);
      pushToast(`${target.name} is now ${nextRole === "admin" ? "Trip Admin" : "Member"}`, "success");
    },
    [enqueueSync, members, pushToast]
  );

  const transferWalletHolder = useCallback(
    async (tripId: string, newHolderMemberId: string, note?: string) => {
      const trip = trips.find((t) => t.id === tripId);
      const newHolder = members.find((m) => m.tripId === tripId && m.id === newHolderMemberId);
      if (!trip || !newHolder) return;
      const oldHolder = members.find((m) => m.tripId === tripId && m.isWalletManager);
      if (oldHolder?.id === newHolder.id) {
        pushToast(`${newHolder.name} already holds the common wallet`, "info");
        return;
      }

      const db = getLocalDB();
      const updatedTrip: Trip = {
        ...trip,
        walletManagerMemberId: newHolder.id,
        updatedAt: new Date().toISOString(),
      };
      const updatedMembers = members
        .filter((m) => m.tripId === tripId)
        .map((m) => ({ ...m, isWalletManager: m.id === newHolder.id }));

      await Promise.all([db.trips.put(updatedTrip), db.members.bulkPut(updatedMembers)]);
      setTrips((prev) => prev.map((t) => (t.id === tripId ? updatedTrip : t)));
      setMembers((prev) =>
        prev.map((m) => (m.tripId === tripId ? { ...m, isWalletManager: m.id === newHolder.id } : m))
      );

      await enqueueSync(
        "trip",
        tripId,
        "update",
        { walletManagerMemberId: newHolder.id, note: note?.trim() || undefined },
        tripId
      );
      await logActivityAndNotify({
        tripId,
        action: `Transferred common wallet custody from ${oldHolder?.name || "previous holder"} to ${newHolder.name}${note?.trim() ? ` (${note.trim()})` : ""}`,
        entityType: "wallet",
        notifTitle: "Common wallet holder changed",
        notifMessage: `${newHolder.name} now holds the common trip wallet money.`,
        notifType: "contribution",
        entityId: newHolder.id,
      });
      pushToast(`Common wallet is now held by ${newHolder.name}`, "success");
    },
    [enqueueSync, logActivityAndNotify, members, pushToast, trips]
  );

  const addContribution = useCallback(
    async (input: {
      tripId: string;
      memberId: string;
      recipientMemberId?: string;
      amountPaise: number;
      status: ContributionStatus;
      depositStatus?: DepositStatus;
      isAdditional?: boolean;
      paymentMethod: PaymentMethod;
      reference?: string;
      note?: string;
      proofUrl?: string;
      contributedAt?: string;
    }) => {
      const db = getLocalDB();
      const now = new Date().toISOString();
      const memberName = members.find((m) => m.id === input.memberId)?.name ?? "Member";
      const recipientId = input.recipientMemberId || input.memberId;
      const recipientName = members.find((m) => m.id === recipientId)?.name ?? memberName;

      // Determine exact deposit status:
      // - "received" means physically handed to collector, NOT yet in Common Wallet!
      // - "deposited" / "confirmed" without explicit "received" enters the Common Wallet immediately.
      const effectiveDepositStatus: DepositStatus =
        input.depositStatus || (input.status === "confirmed" ? "deposited" : "pending");
      const depositedAmountPaise =
        effectiveDepositStatus === "deposited" ? Math.round(input.amountPaise) : 0;

      const contribution: Contribution = {
        id: generateId("contrib"),
        tripId: input.tripId,
        memberId: input.memberId,
        recipientMemberId: recipientId,
        recordedByMemberId: members.find((m) => m.tripId === input.tripId && m.userId === profile?.id)?.id,
        amountPaise: Math.round(input.amountPaise),
        depositedAmountPaise,
        depositStatus: effectiveDepositStatus,
        status: effectiveDepositStatus === "deposited" ? "confirmed" : input.status,
        isAdditional: input.isAdditional,
        paymentMethod: input.paymentMethod,
        reference: input.reference?.trim() || undefined,
        note: input.note?.trim() || undefined,
        proofUrl: input.proofUrl,
        contributedAt: input.contributedAt || now,
        receivedAt:
          effectiveDepositStatus === "received" || effectiveDepositStatus === "deposited" ? now : undefined,
        createdBy: profile?.id || DEMO_USER_ID,
        createdAt: now,
        updatedAt: now,
      };

      await db.contributions.put(contribution);
      setContributions((prev) => [contribution, ...prev]);

      // CRITICAL: Only deposited money enters the Common Wallet ledger!
      if (depositedAmountPaise > 0) {
        const wtx: WalletTransaction = {
          id: `wtx_${contribution.id}`,
          tripId: input.tripId,
          type: input.isAdditional ? "additional_contribution" : "contribution",
          amountPaise: depositedAmountPaise,
          direction: "inflow",
          title: `${input.isAdditional ? "Additional contribution" : "Contribution"} from ${memberName}${recipientId !== input.memberId ? ` (via ${recipientName})` : ""}`,
          memberId: input.memberId,
          linkedContributionId: contribution.id,
          note: input.note,
          occurredAt: contribution.contributedAt,
          createdAt: now,
        };
        await db.walletTransactions.put(wtx);
        setWalletTransactions((prev) => [wtx, ...prev]);
      }

      await enqueueSync("contribution", contribution.id, "create", contribution, input.tripId);
      await logActivityAndNotify({
        tripId: input.tripId,
        action:
          effectiveDepositStatus === "received"
            ? `${memberName} handed contribution to ${recipientName} (awaiting wallet deposit)`
            : `Recorded ${effectiveDepositStatus} contribution from ${memberName}${recipientId !== input.memberId ? ` received by ${recipientName}` : ""}`,
        entityType: "contribution",
        notifTitle:
          effectiveDepositStatus === "deposited"
            ? "Deposited to Common Wallet"
            : effectiveDepositStatus === "received"
            ? "Received by collector"
            : "Pending contribution",
        notifMessage:
          effectiveDepositStatus === "received"
            ? `${recipientName} received funds from ${memberName}. Deposit to pool to update Common Wallet.`
            : `${memberName} recorded a contribution (${effectiveDepositStatus}).`,
        notifType: "contribution",
        amountPaise: contribution.amountPaise,
        entityId: contribution.id,
      });
      pushToast(
        effectiveDepositStatus === "deposited"
          ? "Deposited into Common Wallet"
          : effectiveDepositStatus === "received"
          ? `Recorded as received by ${recipientName} (awaiting deposit)`
          : "Contribution saved as pending",
        "success"
      );
      return contribution;
    },
    [enqueueSync, logActivityAndNotify, members, profile, pushToast]
  );

  const depositContributionToWallet = useCallback(
    async (contributionId: string, depositAmountPaise: number, note?: string) => {
      const target = contributions.find((c) => c.id === contributionId);
      if (!target || target.depositStatus === "reversed" || target.status === "cancelled") return;

      const alreadyDeposited = Math.round(target.depositedAmountPaise ?? 0);
      const remaining = Math.max(0, Math.round(target.amountPaise) - alreadyDeposited);
      const toDeposit = Math.min(Math.round(depositAmountPaise), remaining);
      if (toDeposit <= 0) {
        pushToast("Contribution is already fully deposited in the Common Wallet.", "info");
        return;
      }

      const now = new Date().toISOString();
      const newDeposited = alreadyDeposited + toDeposit;
      const isFull = newDeposited >= Math.round(target.amountPaise);
      const updated: Contribution = {
        ...target,
        depositedAmountPaise: newDeposited,
        depositStatus: isFull ? "deposited" : "partially_deposited",
        status: isFull ? "confirmed" : target.status,
        receivedAt: target.receivedAt || now,
        updatedAt: now,
      };

      const memberName = members.find((m) => m.id === target.memberId)?.name ?? "Member";
      const collectorName =
        members.find((m) => m.id === (target.recipientMemberId || target.memberId))?.name ?? "Collector";

      const wtx: WalletTransaction = {
        id: generateId("wtx_dep"),
        tripId: target.tripId,
        type: target.isAdditional ? "additional_contribution" : "contribution",
        amountPaise: toDeposit,
        direction: "inflow",
        title: `Pool deposit: ${memberName} (via ${collectorName})`,
        memberId: target.memberId,
        linkedContributionId: target.id,
        note: note?.trim() || (isFull ? "Full deposit into Common Wallet" : "Partial deposit into Common Wallet"),
        authorizedBy: profile?.fullName || collectorName,
        occurredAt: now,
        createdAt: now,
      };

      const db = getLocalDB();
      await Promise.all([db.contributions.put(updated), db.walletTransactions.put(wtx)]);
      setContributions((prev) => prev.map((c) => (c.id === contributionId ? updated : c)));
      setWalletTransactions((prev) => [wtx, ...prev]);

      await enqueueSync("contribution", contributionId, "update", { depositAmountPaise: toDeposit, note }, target.tripId);
      await logActivityAndNotify({
        tripId: target.tripId,
        action: `${collectorName} deposited ${isFull ? "full" : "partial"} contribution from ${memberName} into Common Wallet`,
        entityType: "wallet",
        notifTitle: isFull ? "Full deposit to Common Wallet" : "Partial deposit to Common Wallet",
        notifMessage: `${collectorName} transferred collected funds from ${memberName} to the pool.`,
        notifType: "contribution",
        amountPaise: toDeposit,
        entityId: target.id,
      });
      pushToast(
        isFull ? "Full amount deposited into Common Wallet" : "Partial deposit added to Common Wallet",
        "success"
      );
    },
    [contributions, enqueueSync, logActivityAndNotify, members, profile, pushToast]
  );

  const reverseContribution = useCallback(
    async (contributionId: string, reason: string) => {
      const target = contributions.find((c) => c.id === contributionId);
      if (!target || target.depositStatus === "reversed") return;

      const now = new Date().toISOString();
      const deposited = Math.round(target.depositedAmountPaise ?? (target.status === "confirmed" ? target.amountPaise : 0));
      const updated: Contribution = {
        ...target,
        status: "cancelled",
        depositStatus: "reversed",
        depositedAmountPaise: 0,
        reversedAt: now,
        reversalReason: reason.trim() || "Audited reversal",
        updatedAt: now,
      };

      const db = getLocalDB();
      await db.contributions.put(updated);
      setContributions((prev) => prev.map((c) => (c.id === contributionId ? updated : c)));

      if (deposited > 0) {
        const memberName = members.find((m) => m.id === target.memberId)?.name ?? "Member";
        const wtx: WalletTransaction = {
          id: generateId("wtx_rev"),
          tripId: target.tripId,
          type: "adjustment",
          direction: "outflow",
          amountPaise: deposited,
          title: `Reversal: ${memberName}'s contribution`,
          memberId: target.memberId,
          linkedContributionId: target.id,
          note: updated.reversalReason,
          authorizedBy: profile?.fullName || "Admin",
          occurredAt: now,
          createdAt: now,
        };
        await db.walletTransactions.put(wtx);
        setWalletTransactions((prev) => [wtx, ...prev]);
      }

      await enqueueSync("contribution", contributionId, "update", { depositStatus: "reversed", reason }, target.tripId);
      await logActivityAndNotify({
        tripId: target.tripId,
        action: `Reversed contribution record (${updated.reversalReason})`,
        entityType: "wallet",
        notifTitle: "Contribution reversed",
        notifMessage: updated.reversalReason || "An authorized reversal was logged.",
        notifType: "contribution",
        amountPaise: target.amountPaise,
        entityId: target.id,
      });
      pushToast("Contribution reversed with audit trail", "info");
    },
    [contributions, enqueueSync, logActivityAndNotify, members, profile, pushToast]
  );

  const ensureTripInviteToken = useCallback(
    async (tripId: string, regenerate = false): Promise<string> => {
      const target = trips.find((t) => t.id === tripId);
      if (!target) return "";
      if (target.inviteToken && !regenerate) return target.inviteToken;

      const token = generateInviteToken();
      const updated: Trip = { ...target, inviteToken: token, updatedAt: new Date().toISOString() };
      const db = getLocalDB();
      await db.trips.put(updated);
      setTrips((prev) => prev.map((t) => (t.id === tripId ? updated : t)));
      await enqueueSync("trip", tripId, "update", { inviteToken: token }, tripId);
      if (regenerate) pushToast("New secure invitation link generated", "success");
      return token;
    },
    [enqueueSync, pushToast, trips]
  );

  const joinTripByToken = useCallback(
    async (token: string): Promise<{ ok: boolean; trip?: Trip; message: string }> => {
      const db = getLocalDB();
      const all = await db.trips.toArray();
      let target = all.find(
        (t) => t.inviteToken === token || t.inviteCode.toUpperCase() === token.toUpperCase()
      );

      if (!target && typeof navigator !== "undefined" && navigator.onLine) {
        try {
          const auth = getFirebaseAuth();
          const idToken = await auth?.currentUser?.getIdToken().catch(() => undefined);
          if (idToken) {
            const res = await fetch("/api/trips/join", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({ token, fullName: profile?.fullName }),
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.ok && data.trip) {
              const row = data.trip as Record<string, unknown>;
              const syncedTrip: Trip = {
                id: String(row.id),
                name: String(row.name || "Shared Trip"),
                destination: String(row.destination || ""),
                description: String(row.description || ""),
                startDate: String(row.start_date || new Date().toISOString().slice(0, 10)),
                endDate: String(row.end_date || new Date().toISOString().slice(0, 10)),
                currency: (row.currency as CurrencyCode) || "INR",
                budgetPaise: typeof row.budget_paise === "number" ? row.budget_paise : undefined,
                coverImage: typeof row.cover_image === "string" ? row.cover_image : "/images/goa.jpg",
                inviteCode: String(row.invite_code || "").toUpperCase(),
                inviteToken: token,
                status: (row.status as Trip["status"]) || "active",
                createdBy: String(row.created_by || ""),
                walletManagerMemberId: typeof row.wallet_manager_member_id === "string" ? row.wallet_manager_member_id : "",
                createdAt: String(row.created_at || new Date().toISOString()),
                updatedAt: String(row.updated_at || new Date().toISOString()),
              };
              await db.trips.put(syncedTrip);
              setTrips((prev) => [syncedTrip, ...prev.filter((t) => t.id !== syncedTrip.id)]);
              target = syncedTrip;
              pushToast(data.message || `Joined "${syncedTrip.name}"!`, "success");
              return { ok: true, trip: syncedTrip, message: data.message || `Successfully joined "${syncedTrip.name}"!` };
            }
            if (typeof data?.message === "string" && data.message) {
              return { ok: false, message: data.message };
            }
          }
        } catch {
          // fall through
        }
      }

      if (!target) {
        return { ok: false, message: "Invitation link is invalid, expired, or has been revoked." };
      }
      const existingMembers = await db.members.where("tripId").equals(target.id).toArray();
      const alreadyIn = existingMembers.some(
        (m) =>
          (profile?.id && m.userId === profile.id) ||
          (profile?.email && m.email && m.email.toLowerCase() === profile.email.toLowerCase())
      );
      if (alreadyIn) {
        return { ok: true, trip: target, message: `You're already a member of "${target.name}".` };
      }

      const newMember: TripMember = {
        id: generateId("mem"),
        tripId: target.id,
        userId: profile?.id || DEMO_USER_ID,
        name: profile?.fullName || "New Traveler",
        email: profile?.email,
        avatarUrl: profile?.avatarUrl,
        initials: getInitials(profile?.fullName || "NT"),
        avatarColor: pickAvatarColor(profile?.fullName || token),
        role: "member",
        isWalletManager: false,
        joinedAt: new Date().toISOString(),
      };
      await db.members.put(newMember);
      setMembers((prev) => [...prev, newMember]);
      await enqueueSync("member", newMember.id, "create", newMember, target.id);
      await logActivityAndNotify({
        tripId: target.id,
        action: `${newMember.name} joined via invitation link`,
        entityType: "member",
        notifTitle: "Member joined",
        notifMessage: `${newMember.name} joined ${target.name}.`,
        notifType: "member",
        entityId: newMember.id,
      });
      pushToast(`Joined "${target.name}"!`, "success");
      return { ok: true, trip: target, message: `Successfully joined "${target.name}"!` };
    },
    [enqueueSync, logActivityAndNotify, profile, pushToast]
  );

  const confirmContribution = useCallback(
    async (contributionId: string) => {
      const target = contributions.find((c) => c.id === contributionId);
      if (!target) return;
      const remaining = Math.max(0, Math.round(target.amountPaise) - Math.round(target.depositedAmountPaise ?? 0));
      await depositContributionToWallet(contributionId, remaining || target.amountPaise, "Confirmed & deposited to pool");
    },
    [contributions, depositContributionToWallet]
  );

  const addWalletTransaction = useCallback(
    async (input: {
      tripId: string;
      type: "refund" | "adjustment";
      direction: "inflow" | "outflow";
      amountPaise: number;
      title: string;
      note?: string;
      occurredAt?: string;
    }) => {
      const db = getLocalDB();
      const now = new Date().toISOString();
      const wtx: WalletTransaction = {
        id: generateId("wtx"),
        tripId: input.tripId,
        type: input.type,
        direction: input.direction,
        amountPaise: Math.round(input.amountPaise),
        title: input.title.trim(),
        note: input.note?.trim() || undefined,
        authorizedBy: profile?.fullName || "Admin",
        occurredAt: input.occurredAt || now,
        createdAt: now,
      };
      await db.walletTransactions.put(wtx);
      setWalletTransactions((prev) => [wtx, ...prev]);
      await enqueueSync("wallet_transaction", wtx.id, "create", wtx, input.tripId);
      await logActivityAndNotify({
        tripId: input.tripId,
        action: `Recorded wallet ${input.type}: ${wtx.title}`,
        entityType: "wallet",
        notifTitle: input.type === "refund" ? "Wallet refund recorded" : "Wallet adjustment",
        notifMessage: wtx.title,
        notifType: "contribution",
        amountPaise: wtx.amountPaise,
        entityId: wtx.id,
      });
      pushToast(`${input.type === "refund" ? "Refund" : "Adjustment"} recorded`, "success");
      return wtx;
    },
    [enqueueSync, logActivityAndNotify, profile, pushToast]
  );

  const addExpense = useCallback(
    async (input: Omit<Expense, "id" | "createdAt" | "updatedAt" | "createdBy">) => {
      const db = getLocalDB();
      const now = new Date().toISOString();
      const expenseId = generateId("exp");
      const expense: Expense = {
        ...input,
        id: expenseId,
        amountPaise: Math.round(input.amountPaise),
        payers: input.payers.map((p) => ({ ...p, expenseId })),
        shares: input.shares.map((s) => ({ ...s, expenseId })),
        createdBy: profile?.id || DEMO_USER_ID,
        createdAt: now,
        updatedAt: now,
      };

      await db.expenses.put(expense);
      setExpenses((prev) => [expense, ...prev]);

      // Shared wallet expenses create a corresponding ledger outflow
      if (expense.paymentSource === "shared_wallet") {
        const wtx: WalletTransaction = {
          id: `wtx_${expense.id}`,
          tripId: expense.tripId,
          type: "wallet_expense",
          amountPaise: expense.amountPaise,
          direction: "outflow",
          title: expense.title,
          memberId: expense.paidByMemberId,
          linkedExpenseId: expense.id,
          note: expense.description,
          occurredAt: expense.occurredAt,
          createdAt: now,
        };
        await db.walletTransactions.put(wtx);
        setWalletTransactions((prev) => [wtx, ...prev]);
      }

      await enqueueSync("expense", expense.id, "create", expense, expense.tripId);
      await logActivityAndNotify({
        tripId: expense.tripId,
        action: `Added ${expense.paymentSource === "shared_wallet" ? "wallet" : "personal"} expense: ${expense.title}`,
        entityType: "expense",
        notifTitle: "Expense added",
        notifMessage: `${expense.title} (${expense.paymentSource === "shared_wallet" ? "Shared Wallet" : "Personal"}).`,
        notifType: "expense",
        amountPaise: expense.amountPaise,
        entityId: expense.id,
      });
      pushToast(`Saved "${expense.title}"`, "success");
      return expense;
    },
    [enqueueSync, logActivityAndNotify, profile, pushToast]
  );

  const updateExpense = useCallback(
    async (id: string, patch: Partial<Expense>) => {
      const existing = expenses.find((e) => e.id === id);
      if (!existing) return;
      const updated: Expense = { ...existing, ...patch, updatedAt: new Date().toISOString() };
      const db = getLocalDB();
      await db.expenses.put(updated);
      setExpenses((prev) => prev.map((e) => (e.id === id ? updated : e)));
      await enqueueSync("expense", id, "update", patch, existing.tripId);
      pushToast("Expense updated", "success");
    },
    [enqueueSync, expenses, pushToast]
  );

  const deleteExpense = useCallback(
    async (id: string) => {
      const existing = expenses.find((e) => e.id === id);
      if (!existing) return;
      const db = getLocalDB();
      await Promise.all([db.expenses.delete(id), db.walletTransactions.delete(`wtx_${id}`)]);
      setExpenses((prev) => prev.filter((e) => e.id !== id));
      setWalletTransactions((prev) => prev.filter((w) => w.linkedExpenseId !== id));
      await enqueueSync("expense", id, "delete", { id }, existing.tripId);
      pushToast("Expense deleted", "info");
    },
    [enqueueSync, expenses, pushToast]
  );

  const addSettlement = useCallback(
    async (input: {
      tripId: string;
      fromMemberId: string;
      toMemberId: string;
      amountPaise: number;
      paymentMethod?: PaymentMethod;
      note?: string;
      settledAt?: string;
      idempotencyKey?: string;
    }) => {
      const db = getLocalDB();
      const key =
        input.idempotencyKey ||
        `set:${input.tripId}:${input.fromMemberId}:${input.toMemberId}:${Math.round(input.amountPaise)}:${input.settledAt?.slice(0, 10) || new Date().toISOString().slice(0, 10)}`;

      const existingDup = settlements.find((s) => s.idempotencyKey === key);
      if (existingDup) {
        return { ok: false, message: "This exact settlement has already been recorded (duplicate prevented)." };
      }

      const now = new Date().toISOString();
      const settlement: Settlement = {
        id: generateId("set"),
        tripId: input.tripId,
        fromMemberId: input.fromMemberId,
        toMemberId: input.toMemberId,
        amountPaise: Math.round(input.amountPaise),
        status: "completed",
        paymentMethod: input.paymentMethod || "upi",
        note: input.note?.trim() || undefined,
        settledAt: input.settledAt || now,
        idempotencyKey: key,
        createdBy: profile?.id || DEMO_USER_ID,
        createdAt: now,
      };
      await db.settlements.put(settlement);
      setSettlements((prev) => [settlement, ...prev]);

      const fromName = members.find((m) => m.id === input.fromMemberId)?.name ?? "Member";
      const toName = members.find((m) => m.id === input.toMemberId)?.name ?? "Member";
      await enqueueSync("settlement", settlement.id, "create", settlement, input.tripId);
      await logActivityAndNotify({
        tripId: input.tripId,
        action: `${fromName} settled with ${toName}`,
        entityType: "settlement",
        notifTitle: "Settlement completed",
        notifMessage: `${fromName} marked settlement to ${toName} as paid.`,
        notifType: "settlement",
        amountPaise: settlement.amountPaise,
        entityId: settlement.id,
      });
      pushToast(`Settlement recorded: ${fromName} → ${toName}`, "success");
      return { ok: true, message: "Settlement recorded successfully." };
    },
    [enqueueSync, logActivityAndNotify, members, profile, pushToast, settlements]
  );

  const addReceipt = useCallback(
    async (input: Omit<Receipt, "id" | "createdAt" | "uploadedBy">) => {
      const db = getLocalDB();
      const receipt: Receipt = {
        ...input,
        id: generateId("rcpt"),
        uploadedBy: profile?.id || DEMO_USER_ID,
        createdAt: new Date().toISOString(),
      };
      await db.receipts.put(receipt);
      setReceipts((prev) => [receipt, ...prev]);
      await enqueueSync("receipt", receipt.id, "create", { id: receipt.id, fileName: receipt.fileName }, receipt.tripId);
      await logActivityAndNotify({
        tripId: receipt.tripId,
        action: `Uploaded receipt: ${receipt.fileName}`,
        entityType: "receipt",
        notifTitle: "Receipt uploaded",
        notifMessage: `${receipt.merchant || receipt.fileName} saved for verification.`,
        notifType: "receipt",
        entityId: receipt.id,
      });
      pushToast("Receipt saved locally", "success");
      return receipt;
    },
    [enqueueSync, logActivityAndNotify, profile, pushToast]
  );

  const verifyReceipt = useCallback(
    async (id: string, patch: Partial<Receipt>) => {
      const existing = receipts.find((r) => r.id === id);
      if (!existing) return;
      const updated: Receipt = { ...existing, ...patch, verified: true };
      const db = getLocalDB();
      await db.receipts.put(updated);
      setReceipts((prev) => prev.map((r) => (r.id === id ? updated : r)));
      pushToast("Receipt verified", "success");
    },
    [pushToast, receipts]
  );

  const markNotificationRead = useCallback(async (id: string) => {
    const db = getLocalDB();
    await db.notifications.update(id, { read: true });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    const db = getLocalDB();
    await db.notifications.toCollection().modify({ read: true });
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    pushToast("All notifications marked as read", "info");
  }, [pushToast]);

  const pullCloudData = useCallback(
    async (silent = false): Promise<{ ok: boolean; tripCount: number }> => {
      if (!isOnline || !supabaseConfigured) return { ok: false, tripCount: 0 };
      const fbAuth = getFirebaseAuth();
      const idToken = await fbAuth?.currentUser?.getIdToken().catch(() => undefined);
      if (!idToken) return { ok: false, tripCount: 0 };

      try {
        const res = await fetch("/api/sync/pull", {
          method: "GET",
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (!res.ok) return { ok: false, tripCount: 0 };
        const data = (await res.json()) as {
          ok?: boolean;
          trips?: Trip[];
          members?: TripMember[];
          contributions?: Contribution[];
          expenses?: Expense[];
          walletTransactions?: WalletTransaction[];
          settlements?: Settlement[];
        };
        if (!data.ok) return { ok: false, tripCount: 0 };

        const db = getLocalDB();
        const mergeById = <T extends { id: string }>(local: T[], remote: T[]): T[] => {
          const map = new Map<string, T>();
          for (const item of local) map.set(item.id, item);
          for (const item of remote) map.set(item.id, item);
          return Array.from(map.values());
        };

        if (Array.isArray(data.trips) && data.trips.length > 0) {
          await db.trips.bulkPut(data.trips);
          setTrips((prev) => mergeById(prev, data.trips!));
        }
        if (Array.isArray(data.members) && data.members.length > 0) {
          await db.members.bulkPut(data.members);
          setMembers((prev) => mergeById(prev, data.members!));
        }
        if (Array.isArray(data.contributions) && data.contributions.length > 0) {
          await db.contributions.bulkPut(data.contributions);
          setContributions((prev) => mergeById(prev, data.contributions!));
        }
        if (Array.isArray(data.expenses) && data.expenses.length > 0) {
          await db.expenses.bulkPut(data.expenses);
          setExpenses((prev) => mergeById(prev, data.expenses!));
        }
        if (Array.isArray(data.walletTransactions) && data.walletTransactions.length > 0) {
          await db.walletTransactions.bulkPut(data.walletTransactions);
          setWalletTransactions((prev) => mergeById(prev, data.walletTransactions!));
        }
        if (Array.isArray(data.settlements) && data.settlements.length > 0) {
          await db.settlements.bulkPut(data.settlements);
          setSettlements((prev) => mergeById(prev, data.settlements!));
        }

        const now = new Date().toISOString();
        setLastSyncedAt(now);
        try {
          localStorage.setItem("tripmate-last-sync", now);
        } catch {
          // ignore
        }
        return { ok: true, tripCount: data.trips?.length || 0 };
      } catch {
        if (!silent) {
          pushToast("Could not refresh trip data from cloud right now.", "error");
        }
        return { ok: false, tripCount: 0 };
      }
    },
    [isOnline, pushToast, supabaseConfigured]
  );

  // Auto-pull latest shared trip data when signed in & online
  useEffect(() => {
    if (!ready || !profile || profile.isDemo || !isOnline || !supabaseConfigured) return;
    queueMicrotask(() => {
      pullCloudData(true).catch(() => undefined);
    });
  }, [ready, profile, isOnline, supabaseConfigured, pullCloudData]);

  const triggerSyncNow = useCallback(async () => {
    if (!isOnline) {
      pushToast("You are offline. Changes remain queued safely in IndexedDB.", "info");
      return;
    }
    setIsSyncing(true);
    try {
      const db = getLocalDB();
      let pending = syncQueue.filter((q) => q.status === "pending" || q.status === "failed");

      if (!supabaseConfigured) {
        pushToast(
          `${pending.length} changes saved locally in IndexedDB. Connect Supabase server credentials to sync across devices.`,
          "info"
        );
        return;
      }

      const fbAuth = getFirebaseAuth();
      const idToken = fbAuth?.currentUser ? await fbAuth.currentUser.getIdToken() : "";
      if (!idToken) {
        pushToast("Sign in with Google to synchronize with the cloud.", "error");
        return;
      }

      // If queue is empty, backfill-push all local non-demo trips & their records
      let isBackfill = false;
      if (pending.length === 0) {
        const localTrips = trips.filter((t) => !t.isDemo && !t.id.startsWith("trip_demo_"));
        if (localTrips.length > 0) {
          isBackfill = true;
          const localTripIds = new Set(localTrips.map((t) => t.id));
          const ops: SyncOperation[] = [];
          for (const trip of localTrips) {
            const creatorMember =
              members.find((m) => m.tripId === trip.id && m.isWalletManager) ||
              members.find((m) => m.tripId === trip.id && m.role === "admin") ||
              members.find((m) => m.tripId === trip.id);
            ops.push({
              id: `backfill_trip_${trip.id}`,
              idempotencyKey: `trip_backfill_${trip.id}`,
              tripId: trip.id,
              entityType: "trip",
              entityId: trip.id,
              operation: "create",
              payload: { trip, creatorMember },
              status: "pending",
              retryCount: 0,
              createdAt: new Date().toISOString(),
            });
          }
          for (const m of members.filter((x) => localTripIds.has(x.tripId))) {
            ops.push({
              id: `backfill_mem_${m.id}`,
              idempotencyKey: `mem_backfill_${m.id}`,
              tripId: m.tripId,
              entityType: "member",
              entityId: m.id,
              operation: "create",
              payload: m,
              status: "pending",
              retryCount: 0,
              createdAt: new Date().toISOString(),
            });
          }
          for (const c of contributions.filter((x) => localTripIds.has(x.tripId))) {
            ops.push({
              id: `backfill_c_${c.id}`,
              idempotencyKey: `contrib_backfill_${c.id}`,
              tripId: c.tripId,
              entityType: "contribution",
              entityId: c.id,
              operation: "create",
              payload: c,
              status: "pending",
              retryCount: 0,
              createdAt: new Date().toISOString(),
            });
          }
          for (const e of expenses.filter((x) => localTripIds.has(x.tripId))) {
            ops.push({
              id: `backfill_e_${e.id}`,
              idempotencyKey: `exp_backfill_${e.id}`,
              tripId: e.tripId,
              entityType: "expense",
              entityId: e.id,
              operation: "create",
              payload: e,
              status: "pending",
              retryCount: 0,
              createdAt: new Date().toISOString(),
            });
          }
          for (const w of walletTransactions.filter((x) => localTripIds.has(x.tripId))) {
            ops.push({
              id: `backfill_w_${w.id}`,
              idempotencyKey: `wtx_backfill_${w.id}`,
              tripId: w.tripId,
              entityType: "wallet_tx",
              entityId: w.id,
              operation: "create",
              payload: w,
              status: "pending",
              retryCount: 0,
              createdAt: new Date().toISOString(),
            });
          }
          for (const s of settlements.filter((x) => localTripIds.has(x.tripId))) {
            ops.push({
              id: `backfill_s_${s.id}`,
              idempotencyKey: `settle_backfill_${s.id}`,
              tripId: s.tripId,
              entityType: "settlement",
              entityId: s.id,
              operation: "create",
              payload: s,
              status: "pending",
              retryCount: 0,
              createdAt: new Date().toISOString(),
            });
          }
          pending = ops;
        }
      }

      let syncedCount = 0;
      const failedMessages: string[] = [];

      if (pending.length > 0) {
        const res = await fetch("/api/sync/push", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ operations: pending }),
        });

        const data = (await res.json()) as {
          configured?: boolean;
          syncedIds?: string[];
          failed?: { id: string; error: string }[];
          syncedAt?: string;
          message?: string;
          error?: string;
        };

        if (res.status === 503 || data.configured === false) {
          pushToast(data.message || "Cloud sync server credentials are not configured yet.", "info");
          return;
        }

        if (!res.ok) {
          throw new Error(data.error || "Cloud synchronization failed.");
        }

        const syncedSet = new Set(data.syncedIds || []);
        const failedMap = new Map((data.failed || []).map((f) => [f.id, f.error]));
        syncedCount = syncedSet.size;
        for (const msg of failedMap.values()) failedMessages.push(msg);
        const now = data.syncedAt || new Date().toISOString();

        if (!isBackfill) {
          for (const op of pending) {
            if (syncedSet.has(op.id)) {
              await db.syncQueue.update(op.id, { status: "synced", syncedAt: now, errorMessage: undefined });
            } else if (failedMap.has(op.id)) {
              await db.syncQueue.update(op.id, {
                status: "failed",
                retryCount: op.retryCount + 1,
                errorMessage: failedMap.get(op.id),
              });
            }
          }

          setSyncQueue((prev) =>
            prev.map((op) => {
              if (syncedSet.has(op.id)) return { ...op, status: "synced", syncedAt: now, errorMessage: undefined };
              if (failedMap.has(op.id)) {
                return {
                  ...op,
                  status: "failed",
                  retryCount: op.retryCount + 1,
                  errorMessage: failedMap.get(op.id),
                };
              }
              return op;
            })
          );
        }
      }

      // Always pull latest shared trip data from Supabase after pushing
      const pulled = await pullCloudData(true);

      if (failedMessages.length > 0) {
        pushToast(`Sync failed (${failedMessages.length}): ${failedMessages[0]}`, "error");
      } else if (syncedCount > 0 || pulled.ok) {
        pushToast(
          `Synced with cloud${pulled.tripCount > 0 ? ` (${pulled.tripCount} trip(s) live)` : ""}!`,
          "success"
        );
      } else {
        pushToast("Everything is up to date.", "info");
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Sync failed. Changes preserved locally.", "error");
    } finally {
      setIsSyncing(false);
    }
  }, [
    contributions,
    expenses,
    isOnline,
    members,
    pullCloudData,
    pushToast,
    settlements,
    supabaseConfigured,
    syncQueue,
    trips,
    walletTransactions,
  ]);

  const pendingSyncCount = syncQueue.filter((q) => q.status === "pending").length;

  return (
    <TripMateContext.Provider
      value={{
        ready,
        firebaseConfigured,
        supabaseConfigured,
        isOnline,
        isSyncing,
        lastSyncedAt,
        pendingSyncCount,
        profile,
        trips,
        members,
        contributions,
        expenses,
        walletTransactions,
        settlements,
        receipts,
        activityLogs,
        notifications,
        syncQueue,
        toasts,
        dismissToast,
        pushToast,
        signInWithFirebaseGoogle,
        enterDemoWorkspace,
        signOut,
        updateProfile,
        refreshSupabaseSession,
        createTrip,
        joinTripByCode,
        joinTripByToken,
        ensureTripInviteToken,
        deleteTrip,
        resetDemoData,
        loadDemoTrips,
        addMember,
        removeMember,
        toggleMemberRole,
        addContribution,
        confirmContribution,
        depositContributionToWallet,
        reverseContribution,
        addWalletTransaction,
        transferWalletHolder,
        addExpense,
        updateExpense,
        deleteExpense,
        addSettlement,
        addReceipt,
        verifyReceipt,
        markNotificationRead,
        markAllNotificationsRead,
        triggerSyncNow,
      }}
    >
      {children}
    </TripMateContext.Provider>
  );
}

export function useTripMate() {
  const ctx = useContext(TripMateContext);
  if (!ctx) throw new Error("useTripMate must be used within TripMateProvider");
  return ctx;
}
