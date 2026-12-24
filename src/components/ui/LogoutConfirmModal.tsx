"use client";

import React, { useState } from "react";
import { LogOut, ShieldCheck, AlertCircle } from "lucide-react";
import { Modal } from "./Modal";

interface LogoutConfirmModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  userEmail?: string;
}

export function LogoutConfirmModal({
  open,
  onClose,
  onConfirm,
  userEmail,
}: LogoutConfirmModalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign out. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) {
          setError(null);
          onClose();
        }
      }}
      title="Log out of Trip Expense Manager?"
      subtitle={userEmail ? `Signed in as ${userEmail}` : "End your active session"}
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        <div
          className="flex items-start gap-3 rounded-2xl p-3.5 text-xs leading-relaxed"
          style={{ background: "var(--accent-soft)", color: "var(--accent-text)", border: "1px solid var(--border)" }}
        >
          <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
          <span>
            Your trips, wallet ledger, expenses, and receipts remain safely stored in local IndexedDB (and cloud when synced). Another account on this device will not see your private records.
          </span>
        </div>

        {error && (
          <div
            className="flex items-start gap-2.5 rounded-xl p-3 text-xs font-medium"
            style={{ background: "var(--coral-soft)", color: "var(--coral)" }}
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setError(null);
              onClose();
            }}
            className="glass-panel flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold min-h-[44px]"
            style={{ color: "var(--text)" }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirm}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-rose-500 disabled:opacity-60 min-h-[44px]"
          >
            <LogOut className="h-4 w-4" />
            <span>{busy ? "Logging out..." : "Log Out"}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
