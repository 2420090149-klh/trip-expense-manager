"use client";

import React from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { ThemeProvider } from "./ThemeProvider";
import { TripMateProvider, useTripMate } from "./TripMateStore";
import { AmbientBackground } from "@/components/ui/AmbientBackground";

function ToastViewport() {
  const { toasts, dismissToast } = useTripMate();

  return (
    <div
      className="fixed bottom-20 right-4 z-[90] flex flex-col gap-2 md:bottom-6 max-w-sm w-[calc(100%-2rem)] pointer-events-none"
      aria-live="polite"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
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
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <AmbientBackground />
        <TripMateProvider>
          {children}
          <ToastViewport />
        </TripMateProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}
