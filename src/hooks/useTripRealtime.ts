"use client";

import { useEffect, useRef } from "react";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

/**
 * Subscribes to Supabase Realtime changes for a specific trip when Supabase is configured.
 * Deduplicates rapid bursts, cleans up cleanly on unmount/trip switch/logout,
 * and avoids excessive subscriptions or traffic.
 */
export function useTripRealtime(
  tripId: string | undefined,
  onRemoteChange: (table: string) => void
) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastEventRef = useRef<string>("");

  useEffect(() => {
    if (!tripId || !isSupabaseConfigured()) return;
    const supabase = createClient();
    if (!supabase) return;

    const handlePayload = (table: string, eventKey: string) => {
      if (lastEventRef.current === eventKey) return;
      lastEventRef.current = eventKey;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        onRemoteChange(table);
      }, 250);
    };

    const channel = supabase
      .channel(`tripmate-trip-${tripId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "expenses", filter: `trip_id=eq.${tripId}` },
        (payload) => handlePayload("expenses", `expenses:${payload.commit_timestamp}`)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "contributions", filter: `trip_id=eq.${tripId}` },
        (payload) => handlePayload("contributions", `contributions:${payload.commit_timestamp}`)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "wallet_transactions", filter: `trip_id=eq.${tripId}` },
        (payload) => handlePayload("wallet_transactions", `wallet:${payload.commit_timestamp}`)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "settlements", filter: `trip_id=eq.${tripId}` },
        (payload) => handlePayload("settlements", `settlements:${payload.commit_timestamp}`)
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "trip_members", filter: `trip_id=eq.${tripId}` },
        (payload) => handlePayload("trip_members", `members:${payload.commit_timestamp}`)
      )
      .subscribe();

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      supabase.removeChannel(channel).catch(() => undefined);
    };
  }, [tripId, onRemoteChange]);
}
