"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { useTripMate } from "@/components/providers/TripMateStore";
import { toPaise } from "@/lib/finance/money";
import { validateReceiptFile } from "@/lib/security/file-validation";
import type { DepositStatus, PaymentMethod, Trip, TripMember } from "@/lib/types";

export function ContributionModal({
  open,
  onClose,
  trip,
  members,
}: {
  open: boolean;
  onClose: () => void;
  trip: Trip;
  members: TripMember[];
}) {
  const { addContribution, pushToast } = useTripMate();
  const [memberId, setMemberId] = useState("");
  const [recipientMemberId, setRecipientMemberId] = useState("");
  const [amount, setAmount] = useState("10000");
  const [depositStatus, setDepositStatus] = useState<DepositStatus>("received");
  const [isAdditional, setIsAdditional] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("upi");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [proofUrl, setProofUrl] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  const walletManagerId =
    members.find((m) => m.isWalletManager)?.id || trip.walletManagerMemberId || members[0]?.id || "";
  const effectiveContributorId = memberId || members[0]?.id || "";
  const effectiveRecipientId = recipientMemberId || walletManagerId;

  const handleProofUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validation = validateReceiptFile(file);
    if (!validation.valid) {
      pushToast(validation.error || "Invalid payment proof file.", "error");
      e.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setProofUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amtPaise = toPaise(amount);
    if (!effectiveContributorId || amtPaise <= 0) return;
    setSaving(true);
    try {
      await addContribution({
        tripId: trip.id,
        memberId: effectiveContributorId,
        recipientMemberId: effectiveRecipientId,
        amountPaise: amtPaise,
        status: depositStatus === "deposited" ? "confirmed" : "pending",
        depositStatus,
        isAdditional,
        paymentMethod,
        reference,
        note,
        proofUrl,
        contributedAt: new Date(`${date}T12:00:00`).toISOString(),
      });
      setReference("");
      setNote("");
      setProofUrl(undefined);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add Contribution / Collection"
      subtitle="Track who gave the money, who physically received it, and whether it has entered the Common Wallet."
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Contributor (Who Gave)
            </label>
            <select
              value={effectiveContributorId}
              onChange={(e) => setMemberId(e.target.value)}
              className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
              style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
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
              Received By (Collector)
            </label>
            <select
              value={effectiveRecipientId}
              onChange={(e) => setRecipientMemberId(e.target.value)}
              className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
              style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
            >
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id === effectiveContributorId ? `${m.name} (Self contribution)` : m.name}
                  {m.isWalletManager ? " · Manager" : ""}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Amount ({trip.currency}) *
            </label>
            <input
              type="number"
              required
              min="1"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full rounded-xl px-3.5 py-2.5 text-sm font-bold tabular-nums outline-none min-h-[44px]"
              style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
            />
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

        <div>
          <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
            Stage / Deposit Status
          </label>
          <select
            value={depositStatus}
            onChange={(e) => setDepositStatus(e.target.value as DepositStatus)}
            className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          >
            <option value="received">Received by Collector (Awaiting Wallet Deposit)</option>
            <option value="deposited">Deposited &amp; Confirmed in Common Wallet</option>
            <option value="pending">Pending Payment (Not Received Yet)</option>
          </select>
          <p className="mt-1.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
            {depositStatus === "received" &&
              "Tracks that the collector holds the money. Does NOT increase the Common Wallet balance until deposited."}
            {depositStatus === "deposited" &&
              "Records both the contribution and confirmed deposit into the Common Wallet together (no double count)."}
            {depositStatus === "pending" &&
              "Awaiting transfer. Does not count as collected or increase the Common Wallet."}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Payment Method
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
              className="w-full rounded-xl px-3 py-2.5 text-sm outline-none min-h-[44px]"
              style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
            >
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="card">Card</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Reference ID
            </label>
            <input
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="UPI / IMPS / Cash ref"
              className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[44px]"
              style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs font-medium cursor-pointer" style={{ color: "var(--text-secondary)" }}>
          <input
            type="checkbox"
            checked={isAdditional}
            onChange={(e) => setIsAdditional(e.target.checked)}
            className="h-4 w-4 accent-emerald-600 rounded"
          />
          <span>Mark as additional / top-up contribution</span>
        </label>

        <div>
          <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
            Payment Proof (Optional — JPG/PNG/WebP/PDF, max 8MB)
          </label>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={handleProofUpload}
            className="w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
            Note
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Handed cash at departure point"
            className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[42px]"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full rounded-xl py-3 text-sm font-bold text-white shadow-md min-h-[46px]"
          style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
        >
          {saving ? "Recording..." : "Save Contribution Record"}
        </button>
      </form>
    </Modal>
  );
}
