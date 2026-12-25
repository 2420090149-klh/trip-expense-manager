export type CurrencyCode = "INR" | "USD" | "EUR" | "GBP" | "AED" | "SGD" | "THB" | "JPY";

export type ThemePreference = "light" | "dark" | "system";

export type TripStatus = "active" | "upcoming" | "completed";

export type MemberRole = "admin" | "member";

export type ContributionStatus = "confirmed" | "pending" | "cancelled";

export type DepositStatus =
  | "pending"
  | "received"
  | "partially_deposited"
  | "deposited"
  | "reversed";

export type PaymentMethod = "upi" | "bank_transfer" | "cash" | "card" | "other";

export type PaymentSource = "shared_wallet" | "personal" | "multiple_payers";

export type SplitMethod =
  | "equal"
  | "unequal"
  | "percentage"
  | "shares"
  | "custom"
  | "individual"
  | "multiple_payers";

export type ExpenseCategory =
  | "food"
  | "accommodation"
  | "transportation"
  | "fuel"
  | "shopping"
  | "activities"
  | "tickets"
  | "groceries"
  | "misc";

export type WalletTransactionType =
  | "contribution"
  | "additional_contribution"
  | "wallet_expense"
  | "refund"
  | "adjustment";

export type SyncOperationStatus = "pending" | "syncing" | "synced" | "conflict" | "failed";

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  avatarUrl?: string;
  preferredCurrency: CurrencyCode;
  themePreference: ThemePreference;
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
  authProvider: "google" | "email" | "magic_link" | "local_demo";
}

export interface Trip {
  id: string;
  name: string;
  destination: string;
  description: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  currency: CurrencyCode;
  budgetPaise?: number;
  coverImage?: string;
  inviteCode: string; // 6-char uppercase code
  inviteToken?: string; // secure random share link token
  status: TripStatus;
  createdBy: string;
  walletManagerMemberId: string;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TripMember {
  id: string;
  tripId: string;
  userId?: string;
  name: string;
  email?: string;
  avatarUrl?: string;
  initials: string;
  avatarColor: string;
  role: MemberRole;
  isWalletManager?: boolean;
  targetContributionPaise?: number;
  joinedAt: string;
}

export interface Contribution {
  id: string;
  tripId: string;
  memberId: string; // Contributor who gave the money
  recipientMemberId?: string; // Collector who physically received the money (defaults to wallet manager or self)
  recordedByMemberId?: string; // Person who entered the record
  amountPaise: number;
  depositedAmountPaise?: number; // Portion actually deposited into the common wallet (supports partial deposits)
  depositStatus?: DepositStatus;
  status: ContributionStatus;
  isAdditional?: boolean;
  paymentMethod: PaymentMethod;
  reference?: string;
  note?: string;
  proofUrl?: string;
  contributedAt: string;
  receivedAt?: string;
  reversedAt?: string;
  reversalReason?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CollectorSummary {
  collectorMemberId: string;
  collectorName: string;
  receivedPaise: number;
  depositedPaise: number;
  awaitingDepositPaise: number;
  transactionCount: number;
}

export interface CollectionOverview {
  totalTargetPaise: number;
  totalCollectedPaise: number; // received + deposited (non-pending, non-reversed)
  totalReceivedAwaitingDepositPaise: number;
  totalDepositedPaise: number;
  totalPendingPaise: number;
  remainingToCollectPaise: number;
  collectors: CollectorSummary[];
}

export interface WalletTransaction {
  id: string;
  tripId: string;
  type: WalletTransactionType;
  amountPaise: number; // Always positive integer paise
  direction: "inflow" | "outflow";
  title: string;
  memberId?: string;
  linkedExpenseId?: string;
  linkedContributionId?: string;
  note?: string;
  authorizedBy?: string;
  occurredAt: string;
  createdAt: string;
}

export interface ExpensePayer {
  id: string;
  expenseId: string;
  memberId: string;
  amountPaise: number;
  paymentMethod?: PaymentMethod;
}

export interface ExpenseShare {
  id: string;
  expenseId: string;
  memberId: string;
  amountPaise: number;
  percentage?: number;
  shares?: number;
}

export interface Expense {
  id: string;
  tripId: string;
  title: string;
  description?: string;
  category: ExpenseCategory;
  amountPaise: number;
  paymentSource: PaymentSource;
  paymentMethod?: PaymentMethod;
  splitMethod: SplitMethod;
  paidByMemberId?: string; // Set when personal or shared_wallet handler
  payers: ExpensePayer[];
  shares: ExpenseShare[];
  receiptId?: string;
  notes?: string;
  occurredAt: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface Settlement {
  id: string;
  tripId: string;
  fromMemberId: string;
  toMemberId: string;
  amountPaise: number;
  status: "completed" | "pending";
  settledAt: string;
  paymentMethod?: PaymentMethod;
  note?: string;
  idempotencyKey?: string;
  createdBy: string;
  createdAt: string;
}

export interface ReceiptLineItem {
  name: string;
  amountPaise: number;
}

export interface Receipt {
  id: string;
  tripId: string;
  expenseId?: string;
  fileName: string;
  mimeType: string;
  dataUrl: string; // Stored locally in IndexedDB; Supabase Storage URL when online
  storagePath?: string;
  merchant?: string;
  extractedAmountPaise?: number;
  extractedTaxPaise?: number;
  extractedDate?: string;
  lineItems?: ReceiptLineItem[];
  rawOcrText?: string;
  verified: boolean;
  uploadedBy: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  tripId?: string;
  title: string;
  message: string;
  type: "member" | "contribution" | "expense" | "receipt" | "settlement" | "trip" | "sync";
  read: boolean;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  tripId: string;
  actorName: string;
  action: string;
  entityType: "trip" | "member" | "contribution" | "wallet" | "expense" | "receipt" | "settlement";
  entityId?: string;
  amountPaise?: number;
  createdAt: string;
}

export interface SyncOperation {
  id: string;
  idempotencyKey: string;
  tripId?: string;
  entityType: string;
  entityId: string;
  operation: "create" | "update" | "delete";
  payload: unknown;
  status: SyncOperationStatus;
  retryCount: number;
  errorMessage?: string;
  createdAt: string;
  syncedAt?: string;
}

export interface WalletSummary {
  confirmedContributionsPaise: number;
  pendingContributionsPaise: number;
  refundsPaise: number;
  positiveAdjustmentsPaise: number;
  negativeAdjustmentsPaise: number;
  sharedWalletExpensesPaise: number;
  availableBalancePaise: number;
}

export interface MemberBalance {
  memberId: string;
  memberName: string;
  role: MemberRole;
  isWalletManager: boolean;
  confirmedContributionPaise: number;
  pendingContributionPaise: number;
  personalPaidPaise: number;
  personalExpenseSharePaise: number;
  totalExpenseSharePaise: number;
  settlementsPaidPaise: number;
  settlementsReceivedPaise: number;
  /** Personal Net Balance = Eligible Personal Payments - Eligible Personal Shares + Settlements Paid - Settlements Received */
  netBalancePaise: number;
}

export interface SimplifiedDebt {
  id: string;
  fromMemberId: string;
  fromMemberName: string;
  toMemberId: string;
  toMemberName: string;
  amountPaise: number;
}
