import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { ExpenseCategory } from "./types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function generateId(prefix = "tm"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}

export function generateInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function generateInviteToken(): string {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => chars[b % chars.length]).join("");
  }
  return `${generateId("inv")}${Math.random().toString(36).slice(2, 12)}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const AVATAR_COLORS = [
  "#059669",
  "#0284c7",
  "#d97706",
  "#e55844",
  "#0d9488",
  "#475569",
  "#15803d",
  "#0369a1",
];

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function formatDateShort(dateStr: string): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function formatDateFull(dateStr: string): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(dateStr: string): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const CATEGORY_META: Record<
  ExpenseCategory,
  { label: string; color: string; bg: string }
> = {
  food: { label: "Food & Drinks", color: "#e55844", bg: "rgba(229,88,68,0.14)" },
  accommodation: { label: "Accommodation", color: "#0284c7", bg: "rgba(2,132,199,0.14)" },
  transportation: { label: "Transportation", color: "#059669", bg: "rgba(5,150,105,0.14)" },
  fuel: { label: "Fuel", color: "#d97706", bg: "rgba(217,119,6,0.14)" },
  shopping: { label: "Shopping", color: "#0d9488", bg: "rgba(13,148,136,0.14)" },
  activities: { label: "Activities", color: "#16a34a", bg: "rgba(22,163,74,0.14)" },
  tickets: { label: "Tickets", color: "#0369a1", bg: "rgba(3,105,161,0.14)" },
  groceries: { label: "Groceries", color: "#65a30d", bg: "rgba(101,163,13,0.14)" },
  misc: { label: "Miscellaneous", color: "#64748b", bg: "rgba(100,116,139,0.14)" },
};

export const SPLIT_METHOD_LABELS: Record<string, string> = {
  equal: "Equal Split",
  unequal: "Unequal Amounts",
  percentage: "Percentage Split",
  shares: "Share-Based Split",
  custom: "Custom Amount",
  individual: "Individual Expense",
  multiple_payers: "Multiple Payers",
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  upi: "UPI",
  bank_transfer: "Bank Transfer",
  cash: "Cash",
  card: "Card",
  other: "Other",
};

export const PAYMENT_SOURCE_LABELS: Record<string, string> = {
  shared_wallet: "Shared Trip Wallet",
  personal: "Personal Payment",
  multiple_payers: "Multiple Payers",
};
