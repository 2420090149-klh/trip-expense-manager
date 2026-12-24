"use client";

import React from "react";
import { MotionConfig } from "motion/react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { ThemeProvider } from "./ThemeProvider";
import { TripMateProvider, useTripMate } from "./TripMateStore";

function ToastViewport() {
  const { toasts, dismissToast } = useTripMate();
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-20 right-4 z-[90] flex flex-col gap-2 md:bottom-6 max-w-sm w-[calc(100%-2rem)] pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="glass-elevated pointer-events-auto flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium shadow-lg"
          style={{ color: "var(--text)" }}
        >
          {t.type === "success" && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />}
          {t.type === "error" && <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />}
          {t.type === "info" && <Info className="h-4 w-4 shrink-0 text-sky-500" />}
          <span className="flex-1">{t.title}</span>
          <button
            onClick={() => dismissToast(t.id)}
            className="opacity-60 hover:opacity-100 transition-opacity p-1"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <TripMateProvider>
          {children}
          <ToastViewport />
        </TripMateProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}
