"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Wallet, User, Users, AlertCircle, CheckCircle2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useTripMate } from "@/components/providers/TripMateStore";
import { calculateSplits, validateMultiplePayers } from "@/lib/finance/splits";
import { formatMoney, toPaise } from "@/lib/finance/money";
import { CATEGORY_META, SPLIT_METHOD_LABELS, generateId } from "@/lib/utils";
import type {
  ExpenseCategory,
  PaymentMethod,
  PaymentSource,
  SplitMethod,
  Trip,
  TripMember,
} from "@/lib/types";

interface AddExpenseModalProps {
  open: boolean;
  onClose: () => void;
  trip: Trip;
  members: TripMember[];
  availableWalletBalancePaise?: number;
  prefill?: {
    title?: string;
    amount?: string;
    date?: string;
    notes?: string;
    receiptId?: string;
  } | null;
}

const ALL_CATEGORIES = Object.keys(CATEGORY_META) as ExpenseCategory[];
const EXPENSE_PAYMENT_METHODS: { id: PaymentMethod; label: string }[] = [
  { id: "upi", label: "UPI" },
  { id: "cash", label: "Cash" },
  { id: "card", label: "Card" },
  { id: "bank_transfer", label: "Bank" },
  { id: "other", label: "Other" },
];
const SPLIT_METHODS: SplitMethod[] = [
  "equal",
  "unequal",
  "percentage",
  "shares",
  "custom",
  "individual",
  "multiple_payers",
];

export function AddExpenseModal({
  open,
  onClose,
  trip,
  members,
  availableWalletBalancePaise,
  prefill,
}: AddExpenseModalProps) {
  const { addExpense } = useTripMate();

  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("food");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentSource, setPaymentSource] = useState<PaymentSource>("shared_wallet");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("upi");
  const [paidByMemberId, setPaidByMemberId] = useState("");
  const [splitMethod, setSplitMethod] = useState<SplitMethod>("equal");
  const [participantIds, setParticipantIds] = useState<string[]>([]);
  const [individualMemberId, setIndividualMemberId] = useState("");
  const [unequalInputs, setUnequalInputs] = useState<Record<string, string>>({});
  const [pctInputs, setPctInputs] = useState<Record<string, string>>({});
  const [shareInputs, setShareInputs] = useState<Record<string, string>>({});
  const [payerInputs, setPayerInputs] = useState<Record<string, string>>({});
  const [payerMethods, setPayerMethods] = useState<Record<string, PaymentMethod>>({});
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    queueMicrotask(() => {
      setTitle(prefill?.title ?? "");
      setAmount(prefill?.amount ?? "");
      setDate(prefill?.date ?? new Date().toISOString().slice(0, 10));
      setNotes(prefill?.notes ?? "");
      const allIds = members.map((m) => m.id);
      setParticipantIds(allIds);
      const defaultPayer = members.find((m) => m.isWalletManager)?.id || allIds[0] || "";
      setPaidByMemberId(defaultPayer);
      setIndividualMemberId(allIds[0] || "");
      const equalPct = allIds.length > 0 ? (100 / allIds.length).toFixed(2) : "0";
      const initialPct: Record<string, string> = {};
      const initialShares: Record<string, string> = {};
      const initialUnequal: Record<string, string> = {};
      const initialPayers: Record<string, string> = {};
      const initialPayerMethods: Record<string, PaymentMethod> = {};
      for (const id of allIds) {
        initialPct[id] = equalPct;
        initialShares[id] = "1";
        initialUnequal[id] = "";
        initialPayers[id] = "";
        initialPayerMethods[id] = "cash";
      }
      setPctInputs(initialPct);
      setShareInputs(initialShares);
      setUnequalInputs(initialUnequal);
      setPayerInputs(initialPayers);
      setPayerMethods(initialPayerMethods);
      setPaymentSource("shared_wallet");
      setPaymentMethod("upi");
      setSplitMethod("equal");
    });
  }, [open, members, prefill]);

  const totalPaise = useMemo(() => toPaise(amount), [amount]);

  const toggleParticipant = (id: string) => {
    setParticipantIds((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((x) => x !== id) : prev) : [...prev, id]
    );
  };

  const splitResult = useMemo(() => {
    const unequalAmountsPaise: Record<string, number> = {};
    const percentages: Record<string, number> = {};
    const shares: Record<string, number> = {};
    for (const id of participantIds) {
      unequalAmountsPaise[id] = toPaise(unequalInputs[id] || "0");
      percentages[id] = parseFloat(pctInputs[id] || "0") || 0;
      shares[id] = parseFloat(shareInputs[id] || "0") || 0;
    }
    return calculateSplits({
      totalPaise,
      method: splitMethod,
      participantIds,
      unequalAmountsPaise,
      percentages,
      shares,
      individualMemberId,
    });
  }, [totalPaise, splitMethod, participantIds, unequalInputs, pctInputs, shareInputs, individualMemberId]);

  const payerValidation = useMemo(() => {
    if (paymentSource !== "multiple_payers") return { valid: true, sumPaise: totalPaise };
    const list = members.map((m) => ({
      memberId: m.id,
      amountPaise: toPaise(payerInputs[m.id] || "0"),
    }));
    return validateMultiplePayers(totalPaise, list);
  }, [paymentSource, members, payerInputs, totalPaise]);

  const exceedsWalletBalance =
    paymentSource === "shared_wallet" &&
    typeof availableWalletBalancePaise === "number" &&
    totalPaise > availableWalletBalancePaise;

  const canSubmit =
    title.trim().length > 0 &&
    totalPaise > 0 &&
    splitResult.valid &&
    payerValidation.valid &&
    !exceedsWalletBalance &&
    !submitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      const methodLabel = (m: PaymentMethod) =>
        EXPENSE_PAYMENT_METHODS.find((x) => x.id === m)?.label || m.toUpperCase();

      const payers =
        paymentSource === "shared_wallet"
          ? []
          : paymentSource === "multiple_payers"
          ? members
              .map((m) => ({
                id: generateId("py"),
                expenseId: "",
                memberId: m.id,
                amountPaise: toPaise(payerInputs[m.id] || "0"),
                paymentMethod: payerMethods[m.id] || paymentMethod,
              }))
              .filter((p) => p.amountPaise > 0)
          : [
              {
                id: generateId("py"),
                expenseId: "",
                memberId: paidByMemberId,
                amountPaise: totalPaise,
                paymentMethod,
              },
            ];

      const paymentSummaryNote =
        paymentSource === "personal"
          ? `[Paid via ${methodLabel(paymentMethod)}]`
          : paymentSource === "multiple_payers"
          ? `[Paid: ${payers
              .map((p) => {
                const name = members.find((m) => m.id === p.memberId)?.name || "Member";
                return `${name} ${formatMoney(p.amountPaise, trip.currency)} (${methodLabel(p.paymentMethod || paymentMethod)})`;
              })
              .join(", ")}]`
          : "";
      const combinedNotes = [notes.trim(), paymentSummaryNote].filter(Boolean).join(" ").trim();

      await addExpense({
        tripId: trip.id,
        title: title.trim(),
        category,
        amountPaise: totalPaise,
        paymentSource,
        paymentMethod: paymentSource === "shared_wallet" ? undefined : paymentMethod,
        splitMethod,
        paidByMemberId: paymentSource === "multiple_payers" ? undefined : paidByMemberId,
        payers,
        shares: splitResult.allocations.map((a) => ({
          id: generateId("sh"),
          expenseId: "",
          memberId: a.memberId,
          amountPaise: a.amountPaise,
          percentage: a.percentage,
          shares: a.shares,
        })),
        receiptId: prefill?.receiptId,
        notes: combinedNotes || undefined,
        occurredAt: new Date(`${date}T12:00:00`).toISOString(),
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record Expense"
      subtitle="All calculations run in exact integer paise with deterministic rounding."
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Expense Title *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Beachside Dinner"
              className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-emerald-500/40 min-h-[44px]"
              style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Amount ({trip.currency}) *
            </label>
            <input
              type="number"
              required
              min="0.01"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-xl px-3.5 py-2.5 text-sm font-bold tabular-nums outline-none focus:ring-2 focus:ring-emerald-500/40 min-h-[44px]"
              style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
              className="w-full rounded-xl px-3 py-2.5 text-sm outline-none min-h-[44px]"
              style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
            >
              {ALL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_META[c].label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Date
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-xl px-3 py-2.5 text-sm outline-none min-h-[44px]"
              style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
            />
          </div>
        </div>

        {/* Payment Source Selector */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
            Payment Source
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: "shared_wallet", label: "Common Wallet", Icon: Wallet },
                { id: "personal", label: "Personal Payment", Icon: User },
                { id: "multiple_payers", label: "Multiple Payers", Icon: Users },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = paymentSource === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setPaymentSource(id);
                    if (id === "multiple_payers") setSplitMethod("multiple_payers");
                  }}
                  className="flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-semibold transition-all min-h-[46px]"
                  style={{
                    background: active ? "var(--accent-soft)" : "var(--surface-muted)",
                    color: active ? "var(--accent-text)" : "var(--text-secondary)",
                    border: active ? "1.5px solid var(--accent)" : "1px solid var(--border)",
                  }}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </div>
          {paymentSource === "shared_wallet" && typeof availableWalletBalancePaise === "number" && (
            <div
              className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold"
              style={{
                background: exceedsWalletBalance ? "var(--coral-soft)" : "var(--accent-soft)",
                color: exceedsWalletBalance ? "var(--coral)" : "var(--accent-text)",
                border: "1px solid var(--border)",
              }}
            >
              <span>Available Common Wallet: {formatMoney(availableWalletBalancePaise, trip.currency)}</span>
              {totalPaise > 0 && (
                <span>
                  {exceedsWalletBalance
                    ? `Exceeds balance by ${formatMoney(totalPaise - availableWalletBalancePaise, trip.currency)}`
                    : `Remaining: ${formatMoney(availableWalletBalancePaise - totalPaise, trip.currency)}`}
                </span>
              )}
            </div>
          )}
          <p className="mt-1.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
            {paymentSource === "shared_wallet" &&
              "Deducted from the group's Common Wallet pool. Does NOT give personal credit or create debt for the recorder."}
            {paymentSource === "personal" &&
              "Common Wallet remains unchanged. Payer receives personal credit and splits update personal settlement balances."}
            {paymentSource === "multiple_payers" &&
              "Common Wallet remains unchanged. Each payer is credited independently for the exact amount they paid."}
          </p>
        </div>

        {/* Paid By / Multi-payer Amounts */}
        {paymentSource === "personal" && (
          <div className="space-y-3 rounded-2xl p-3.5" style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}>
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                Who Paid Personally?
              </label>
              <select
                value={paidByMemberId}
                onChange={(e) => setPaidByMemberId(e.target.value)}
                className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
                style={{ background: "var(--surface-solid)", border: "1px solid var(--border)", color: "var(--text)" }}
              >
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.isWalletManager ? "(Wallet Manager)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                Payment Method (Cash / UPI / Card)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {EXPENSE_PAYMENT_METHODS.map(({ id, label }) => {
                  const active = paymentMethod === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPaymentMethod(id)}
                      className="rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all min-h-[34px]"
                      style={{
                        background: active ? "var(--accent)" : "var(--surface-solid)",
                        color: active ? "#ffffff" : "var(--text-secondary)",
                        border: active ? "1px solid transparent" : "1px solid var(--border)",
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setPaymentSource("multiple_payers");
                setSplitMethod("multiple_payers");
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"
              style={{ color: "var(--accent)" }}
            >
              <Users className="h-3.5 w-3.5" />
              Paid by multiple people? (e.g. cash + UPI) →
            </button>
          </div>
        )}

        {paymentSource === "multiple_payers" && (
          <div className="rounded-2xl p-3.5 space-y-3" style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}>
            <div className="flex items-center justify-between gap-2 text-xs font-semibold">
              <span style={{ color: "var(--text)" }}>How much did each person pay? (Cash / UPI)</span>
              <span className="tabular-nums shrink-0" style={{ color: payerValidation.valid ? "var(--accent)" : "var(--coral)" }}>
                {formatMoney(payerValidation.sumPaise, trip.currency)} / {formatMoney(totalPaise, trip.currency)}
              </span>
            </div>
            <div className="space-y-2">
              {members.map((m) => (
                <div key={m.id} className="flex items-center gap-2">
                  <span className="text-xs font-medium flex-1 truncate" style={{ color: "var(--text-secondary)" }}>
                    {m.name}
                  </span>
                  <select
                    value={payerMethods[m.id] || "cash"}
                    onChange={(e) =>
                      setPayerMethods((prev) => ({
                        ...prev,
                        [m.id]: e.target.value as PaymentMethod,
                      }))
                    }
                    aria-label={`Payment method for ${m.name}`}
                    className="rounded-lg px-2 py-1.5 text-xs font-semibold outline-none min-h-[36px]"
                    style={{ background: "var(--surface-solid)", border: "1px solid var(--border)", color: "var(--text)" }}
                  >
                    {EXPENSE_PAYMENT_METHODS.map(({ id, label }) => (
                      <option key={id} value={id}>{label}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0"
                    value={payerInputs[m.id] || ""}
                    onChange={(e) => setPayerInputs((prev) => ({ ...prev, [m.id]: e.target.value }))}
                    className="w-24 rounded-lg px-2.5 py-1.5 text-xs font-bold tabular-nums outline-none min-h-[36px]"
                    style={{ background: "var(--surface-solid)", border: "1px solid var(--border)", color: "var(--text)" }}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Participating Members Chips */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
            Participating Members ({participantIds.length}/{members.length})
          </label>
          <div className="flex flex-wrap gap-2">
            {members.map((m) => {
              const selected = participantIds.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleParticipant(m.id)}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all min-h-[34px]"
                  style={{
                    background: selected ? "var(--accent)" : "var(--surface-muted)",
                    color: selected ? "#ffffff" : "var(--text-secondary)",
                    border: "1px solid var(--border)",
                  }}
                >
                  <span>{m.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Split Method Selector (All 7 methods) */}
        <div>
          <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
            Split Method
          </label>
          <select
            value={splitMethod}
            onChange={(e) => setSplitMethod(e.target.value as SplitMethod)}
            className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          >
            {SPLIT_METHODS.map((sm) => (
              <option key={sm} value={sm}>
                {SPLIT_METHOD_LABELS[sm]}
              </option>
            ))}
          </select>
        </div>

        {/* Dynamic Inputs for Unequal / Custom / Percentage / Shares / Individual */}
        {splitMethod === "individual" && (
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Assigned Member (100% of expense)
            </label>
            <select
              value={individualMemberId}
              onChange={(e) => setIndividualMemberId(e.target.value)}
              className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
              style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>
        )}

        {(splitMethod === "unequal" || splitMethod === "custom") && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-2xl p-3.5" style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}>
            {participantIds.map((id) => {
              const m = members.find((x) => x.id === id);
              return (
                <div key={id} className="flex items-center gap-2">
                  <span className="text-xs font-medium flex-1 truncate">{m?.name}</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={unequalInputs[id] || ""}
                    onChange={(e) => setUnequalInputs((prev) => ({ ...prev, [id]: e.target.value }))}
                    className="w-28 rounded-lg px-2.5 py-1.5 text-xs font-bold tabular-nums outline-none"
                    style={{ background: "var(--surface-solid)", border: "1px solid var(--border)", color: "var(--text)" }}
                  />
                </div>
              );
            })}
          </div>
        )}

        {splitMethod === "percentage" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-2xl p-3.5" style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}>
            {participantIds.map((id) => {
              const m = members.find((x) => x.id === id);
              return (
                <div key={id} className="flex items-center gap-2">
                  <span className="text-xs font-medium flex-1 truncate">{m?.name}</span>
                  <div className="relative w-24">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={pctInputs[id] || ""}
                      onChange={(e) => setPctInputs((prev) => ({ ...prev, [id]: e.target.value }))}
                      className="w-full rounded-lg px-2.5 py-1.5 pr-6 text-xs font-bold tabular-nums outline-none"
                      style={{ background: "var(--surface-solid)", border: "1px solid var(--border)", color: "var(--text)" }}
                    />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] opacity-60">%</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {splitMethod === "shares" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-2xl p-3.5" style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}>
            {participantIds.map((id) => {
              const m = members.find((x) => x.id === id);
              return (
                <div key={id} className="flex items-center gap-2">
                  <span className="text-xs font-medium flex-1 truncate">{m?.name}</span>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={shareInputs[id] || "1"}
                    onChange={(e) => setShareInputs((prev) => ({ ...prev, [id]: e.target.value }))}
                    className="w-24 rounded-lg px-2.5 py-1.5 text-xs font-bold tabular-nums outline-none"
                    style={{ background: "var(--surface-solid)", border: "1px solid var(--border)", color: "var(--text)" }}
                  />
                </div>
              );
            })}
          </div>
        )}

        {/* Live Exact Split Preview */}
        {totalPaise > 0 && (
          <div
            className="rounded-2xl p-3.5 space-y-2"
            style={{
              background: splitResult.valid && payerValidation.valid ? "var(--accent-soft)" : "var(--coral-soft)",
              border: "1px solid var(--border)",
            }}
          >
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="inline-flex items-center gap-1.5" style={{ color: splitResult.valid && payerValidation.valid ? "var(--accent-text)" : "var(--coral)" }}>
                {splitResult.valid && payerValidation.valid ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5" />
                )}
                Exact Split Preview
              </span>
              <span className="tabular-nums" style={{ color: "var(--text)" }}>
                {formatMoney(totalPaise, trip.currency)}
              </span>
            </div>
            {splitResult.valid ? (
              <div className="flex flex-wrap gap-2">
                {splitResult.allocations.map((a) => {
                  const m = members.find((x) => x.id === a.memberId);
                  return (
                    <span
                      key={a.memberId}
                      className="rounded-lg px-2.5 py-1 text-[11px] font-semibold tabular-nums"
                      style={{ background: "var(--surface-solid)", color: "var(--text)" }}
                    >
                      {m?.name}: {formatMoney(a.amountPaise, trip.currency)}
                    </span>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs font-medium" style={{ color: "var(--coral)" }}>
                {splitResult.error || payerValidation.error}
              </p>
            )}
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
            Notes (Optional)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Any bill reference or details..."
            className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[42px]"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          />
        </div>

        <button
          type="submit"
          disabled={!canSubmit}
          className="w-full rounded-xl py-3 text-sm font-bold text-white shadow-md transition-all disabled:opacity-45 min-h-[48px]"
          style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
        >
          {submitting ? "Saving Expense..." : `Save Expense (${formatMoney(totalPaise, trip.currency)})`}
        </button>
      </form>
    </Modal>
  );
}
