"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { useTripMate } from "@/components/providers/TripMateStore";
import { toPaise } from "@/lib/finance/money";
import type { ContributionStatus, PaymentMethod, Trip, TripMember } from "@/lib/types";

import { validateReceiptFile } from "@/lib/security/file-validation";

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
  const [amount, setAmount] = useState("10000");
  const [status, setStatus] = useState<ContributionStatus>("confirmed");
  const [isAdditional, setIsAdditional] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("upi");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [proofUrl, setProofUrl] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);

  const effectiveMemberId = memberId || members[0]?.id || "";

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
    if (!effectiveMemberId || amtPaise <= 0) return;
    setSaving(true);
    try {
      await addContribution({
        tripId: trip.id,
        memberId: effectiveMemberId,
        amountPaise: amtPaise,
        status,
        isAdditional,
        paymentMethod,
        reference,
        note,
        proofUrl,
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
      title="Record Wallet Contribution"
      subtitle="Confirmed contributions immediately fund the shared trip wallet. Pending ones wait for verification."
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
            Contributing Member
          </label>
          <select
            value={memberId}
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
              Status
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as ContributionStatus)}
              className="w-full rounded-xl px-3 py-2.5 text-sm outline-none min-h-[44px]"
              style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
            >
              <option value="confirmed">Confirmed (Adds to Wallet)</option>
              <option value="pending">Pending Verification</option>
            </select>
          </div>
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
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cash">Cash</option>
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
              placeholder="UPI / IMPS ref"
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
            Payment Proof (Optional)
          </label>
          <input
            type="file"
            accept="image/*"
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
            placeholder="Optional note..."
            className="w-full rounded-xl px-3.5 py-2.5 text-sm outline-none min-h-[42px]"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full rounded-xl py-3 text-sm font-bold text-white shadow-md min-h-[46px]"
          style={{ background: "linear-gradient(135deg, #059669 0%, #0e7490 100%)" }}
        >
          {saving ? "Recording..." : "Save Contribution"}
        </button>
      </form>
    </Modal>
  );
}
