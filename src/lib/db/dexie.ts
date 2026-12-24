import Dexie, { type Table } from "dexie";
import type {
  ActivityLog,
  AppNotification,
  Contribution,
  Expense,
  Receipt,
  Settlement,
  SyncOperation,
  Trip,
  TripMember,
  UserProfile,
  WalletTransaction,
} from "@/lib/types";

export class TripMateDB extends Dexie {
  profiles!: Table<UserProfile, string>;
  trips!: Table<Trip, string>;
  members!: Table<TripMember, string>;
  contributions!: Table<Contribution, string>;
  expenses!: Table<Expense, string>;
  walletTransactions!: Table<WalletTransaction, string>;
  settlements!: Table<Settlement, string>;
  receipts!: Table<Receipt, string>;
  activityLogs!: Table<ActivityLog, string>;
  notifications!: Table<AppNotification, string>;
  syncQueue!: Table<SyncOperation, string>;

  constructor() {
    super("TripMateOfflineDB");
    this.version(1).stores({
      profiles: "id, email",
      trips: "id, inviteCode, status, createdBy",
      members: "id, tripId, userId",
      contributions: "id, tripId, memberId, status",
      expenses: "id, tripId, category, paymentSource, occurredAt",
      walletTransactions: "id, tripId, type, occurredAt",
      settlements: "id, tripId, fromMemberId, toMemberId, status, idempotencyKey",
      receipts: "id, tripId, expenseId",
      activityLogs: "id, tripId, createdAt",
      notifications: "id, tripId, read, createdAt",
      syncQueue: "id, idempotencyKey, tripId, status, createdAt",
    });
  }
}

let dbInstance: TripMateDB | null = null;

export function getLocalDB(): TripMateDB {
  if (!dbInstance) {
    dbInstance = new TripMateDB();
  }
  return dbInstance;
}
