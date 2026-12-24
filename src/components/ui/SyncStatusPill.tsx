"use client";

import React from "react";
import { Wifi, WifiOff, RefreshCw } from "lucide-react";
import { useTripMate } from "@/components/providers/TripMateStore";

export function SyncStatusPill({ compact = false }: { compact?: boolean }) {
  const { isOnline, isSyncing, pendingSyncCount, triggerSyncNow } = useTripMate();

  return (
    <button
      type="button"
      onClick={() => triggerSyncNow()}
      disabled={isSyncing}
      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all active:scale-95 min-h-[34px]"
      style={{
        background: isOnline ? "var(--accent-soft)" : "var(--amber-soft)",
        color: isOnline ? "var(--accent-text)" : "var(--amber)",
        border: "1px solid var(--border)",
      }}
      title={isOnline ? "Click to synchronize pending changes" : "Offline — changes saved in IndexedDB"}
    >
      {isSyncing ? (
        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
      ) : isOnline ? (
        <Wifi className="h-3.5 w-3.5" />
      ) : (
        <WifiOff className="h-3.5 w-3.5" />
      )}
      {!compact && (
        <span>
          {isSyncing
            ? "Syncing..."
            : isOnline
            ? pendingSyncCount > 0
              ? `Online · ${pendingSyncCount} pending`
              : "Online"
            : pendingSyncCount > 0
            ? `Offline · ${pendingSyncCount}`
            : "Offline"}
        </span>
      )}
      {compact && pendingSyncCount > 0 && <span>{pendingSyncCount}</span>}
    </button>
  );
}
