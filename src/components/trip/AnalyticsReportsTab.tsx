"use client";

import React, { useMemo } from "react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  AreaChart,
  Area,
} from "recharts";
import { Download, FileSpreadsheet, FileText, Share2 } from "lucide-react";
import type {
  Contribution,
  Expense,
  MemberBalance,
  Settlement,
  SimplifiedDebt,
  Trip,
  TripMember,
  WalletSummary,
  WalletTransaction,
} from "@/lib/types";
import { formatMoney, fromPaise } from "@/lib/finance/money";
import { CATEGORY_META, formatDateShort } from "@/lib/utils";
import {
  buildShareableSummaryText,
  exportContributionsCSV,
  exportExpensesCSV,
  exportSettlementsCSV,
  exportTripPDF,
  exportWalletLedgerCSV,
} from "@/lib/reports/export";
import { useTripMate } from "@/components/providers/TripMateStore";

export function AnalyticsReportsTab({
  trip,
  wallet,
  members,
  contributions,
  expenses,
  walletTransactions,
  settlements,
  balances,
  debts,
}: {
  trip: Trip;
  wallet: WalletSummary;
  members: TripMember[];
  contributions: Contribution[];
  expenses: Expense[];
  walletTransactions: WalletTransaction[];
  settlements: Settlement[];
  balances: MemberBalance[];
  debts: SimplifiedDebt[];
}) {
  const { pushToast } = useTripMate();

  const categoryData = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expenses) {
      map.set(e.category, (map.get(e.category) || 0) + e.amountPaise);
    }
    return Array.from(map.entries()).map(([cat, paise]) => ({
      name: CATEGORY_META[cat as keyof typeof CATEGORY_META]?.label || cat,
      value: fromPaise(paise),
      color: CATEGORY_META[cat as keyof typeof CATEGORY_META]?.color || "#64748b",
    }));
  }, [expenses]);

  const dailyData = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expenses) {
      const day = e.occurredAt.slice(0, 10);
      map.set(day, (map.get(day) || 0) + e.amountPaise);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, paise]) => ({ day: formatDateShort(day), amount: fromPaise(paise) }));
  }, [expenses]);

  const memberCompareData = useMemo(() => {
    return balances.map((b) => ({
      name: b.memberName,
      Contributed: fromPaise(b.confirmedContributionPaise),
      Share: fromPaise(b.totalExpenseSharePaise),
    }));
  }, [balances]);

  const walletTrendData = useMemo(() => {
    const sorted = [...walletTransactions].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
    return sorted.reduce<{ date: string; balance: number; runningPaise: number }[]>((acc, t) => {
      const prev = acc.length > 0 ? acc[acc.length - 1].runningPaise : 0;
      const next = prev + (t.direction === "inflow" ? t.amountPaise : -t.amountPaise);
      acc.push({ date: formatDateShort(t.occurredAt), balance: fromPaise(next), runningPaise: next });
      return acc;
    }, []);
  }, [walletTransactions]);

  const handleCopySummary = () => {
    const text = buildShareableSummaryText(trip, wallet, expenses, debts);
    navigator.clipboard.writeText(text);
    pushToast("Shareable trip summary copied to clipboard", "success");
  };

  const personalSpendPaise = useMemo(
    () =>
      expenses
        .filter((e) => e.paymentSource !== "shared_wallet")
        .reduce((sum, e) => sum + e.amountPaise, 0),
    [expenses]
  );

  return (
    <div className="space-y-6">
      {/* Two Independent Ledgers Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Common Wallet Balance
          </div>
          <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: "var(--accent)" }}>
            {formatMoney(wallet.availableBalancePaise, trip.currency)}
          </div>
          <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>Group pooled funds</div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Common Wallet Spent
          </div>
          <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: "var(--text)" }}>
            {formatMoney(wallet.sharedWalletExpensesPaise, trip.currency)}
          </div>
          <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>No personal debt created</div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Personal Spending
          </div>
          <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: "var(--sky)" }}>
            {formatMoney(personalSpendPaise, trip.currency)}
          </div>
          <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>Personal &amp; multi-payer</div>
        </div>
        <div className="glass-panel rounded-2xl p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Confirmed Contributions
          </div>
          <div className="mt-1 font-display text-xl font-bold tabular-nums" style={{ color: "var(--text)" }}>
            {formatMoney(wallet.confirmedContributionsPaise, trip.currency)}
          </div>
          <div className="text-[11px]" style={{ color: "var(--amber)" }}>
            +{formatMoney(wallet.pendingContributionsPaise, trip.currency)} pending
          </div>
        </div>
      </div>

      {/* Export Actions Bar */}
      <div className="glass-panel rounded-3xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold" style={{ color: "var(--text)" }}>
            Reports & Exports
          </h2>
          <p className="text-xs sm:text-sm" style={{ color: "var(--text-muted)" }}>
            Download exact financial ledgers as CSV or formatted PDF matching your trip records.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              exportTripPDF({ trip, wallet, members, expenses, balances, debts });
              pushToast("PDF report downloaded", "success");
            }}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white min-h-[40px]"
            style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
          >
            <FileText className="h-3.5 w-3.5" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={() => exportExpensesCSV(trip, expenses, members)}
            className="glass-panel inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold min-h-[40px]"
            style={{ color: "var(--text)" }}
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500" />
            Expenses CSV
          </button>
          <button
            type="button"
            onClick={() => exportContributionsCSV(trip, contributions, members)}
            className="glass-panel inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold min-h-[40px]"
            style={{ color: "var(--text)" }}
          >
            <Download className="h-3.5 w-3.5 text-sky-500" />
            Contributions CSV
          </button>
          <button
            type="button"
            onClick={() => exportWalletLedgerCSV(trip, walletTransactions)}
            className="glass-panel inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold min-h-[40px]"
            style={{ color: "var(--text)" }}
          >
            <Download className="h-3.5 w-3.5 text-amber-500" />
            Wallet CSV
          </button>
          <button
            type="button"
            onClick={() => exportSettlementsCSV(trip, settlements, members)}
            className="glass-panel inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold min-h-[40px]"
            style={{ color: "var(--text)" }}
          >
            <Download className="h-3.5 w-3.5 text-teal-500" />
            Settlements CSV
          </button>
          <button
            type="button"
            onClick={handleCopySummary}
            className="glass-panel inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold min-h-[40px]"
            style={{ color: "var(--accent)" }}
          >
            <Share2 className="h-3.5 w-3.5" />
            Copy Summary
          </button>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="glass-panel rounded-3xl p-5">
          <h3 className="font-display text-base font-bold mb-4" style={{ color: "var(--text)" }}>
            Spending by Category
          </h3>
          {categoryData.length === 0 ? (
            <p className="py-12 text-center text-xs" style={{ color: "var(--text-muted)" }}>No expenses yet.</p>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categoryData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={56}
                    outerRadius={88}
                    paddingAngle={3}
                  >
                    {categoryData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => formatMoney(Math.round(Number(val) * 100), trip.currency)}
                    contentStyle={{
                      background: "var(--surface-solid)",
                      border: "1px solid var(--border)",
                      borderRadius: "12px",
                      fontSize: "12px",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            {categoryData.map((c) => (
              <span key={c.name} className="inline-flex items-center gap-1.5 text-[11px] font-medium" style={{ color: "var(--text-secondary)" }}>
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
                {c.name}
              </span>
            ))}
          </div>
        </div>

        <div className="glass-panel rounded-3xl p-5">
          <h3 className="font-display text-base font-bold mb-4" style={{ color: "var(--text)" }}>
            Daily Expenses
          </h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
                <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
                <Tooltip
                  formatter={(val) => formatMoney(Math.round(Number(val) * 100), trip.currency)}
                  contentStyle={{
                    background: "var(--surface-solid)",
                    border: "1px solid var(--border)",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="amount" fill="#059669" radius={[8, 8, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-panel rounded-3xl p-5">
          <h3 className="font-display text-base font-bold mb-4" style={{ color: "var(--text)" }}>
            Member Contributions vs Total Share
          </h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={memberCompareData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
                <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
                <Tooltip
                  formatter={(val) => formatMoney(Math.round(Number(val) * 100), trip.currency)}
                  contentStyle={{
                    background: "var(--surface-solid)",
                    border: "1px solid var(--border)",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="Contributed" fill="#10b981" radius={[6, 6, 0, 0]} />
                <Bar dataKey="Share" fill="#0284c7" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-panel rounded-3xl p-5">
          <h3 className="font-display text-base font-bold mb-4" style={{ color: "var(--text)" }}>
            Shared Wallet Balance Over Time
          </h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={walletTrendData}>
                <defs>
                  <linearGradient id="walletAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
                <YAxis tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
                <Tooltip
                  formatter={(val) => formatMoney(Math.round(Number(val) * 100), trip.currency)}
                  contentStyle={{
                    background: "var(--surface-solid)",
                    border: "1px solid var(--border)",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                />
                <Area type="monotone" dataKey="balance" stroke="#059669" strokeWidth={2.5} fill="url(#walletAreaGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
