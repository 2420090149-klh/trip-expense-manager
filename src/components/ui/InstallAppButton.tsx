"use client";

import React, { useEffect, useState } from "react";
import { Smartphone, Share, PlusSquare, MoreVertical, Download } from "lucide-react";
import { Modal } from "./Modal";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallAppButton({ compact = false, label = "Add to Home Screen" }: { compact?: boolean; label?: string }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    queueMicrotask(() => {
      const standalone =
        window.matchMedia("(display-mode: standalone)").matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setInstalled(standalone);
      const ua = window.navigator.userAgent.toLowerCase();
      setIsIos(/iphone|ipad|ipod/.test(ua) && !/crios|fxios/.test(ua));
    });

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setShowGuide(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstall}
        className="glass-panel inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-transform active:scale-95"
        style={{ color: "var(--accent)" }}
        title="Add shortcut to your mobile home screen"
      >
        {deferredPrompt ? <Download className="h-3.5 w-3.5 shrink-0" /> : <Smartphone className="h-3.5 w-3.5 shrink-0" />}
        {!compact && <span>{label}</span>}
      </button>

      <Modal
        open={showGuide}
        onClose={() => setShowGuide(false)}
        title="Add Shortcut to Home Screen"
        subtitle="Launch TripMate like a native mobile app with offline support and quick shortcuts."
        maxWidth="max-w-md"
      >
        <div className="space-y-4 text-sm" style={{ color: "var(--text-secondary)" }}>
          <div className="rounded-2xl p-4 space-y-2.5" style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}>
            <div className="font-bold text-xs uppercase tracking-wider" style={{ color: "var(--accent)" }}>
              Android (Chrome)
            </div>
            <ol className="space-y-2 text-xs sm:text-sm">
              <li className="flex items-start gap-2.5">
                <MoreVertical className="h-4 w-4 shrink-0 mt-0.5 text-emerald-500" />
                <span>Tap the <strong>three-dot menu (⋮)</strong> in the top-right corner of Chrome.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <PlusSquare className="h-4 w-4 shrink-0 mt-0.5 text-emerald-500" />
                <span>Tap <strong>Add to Home screen</strong> or <strong>Install app</strong>, then confirm.</span>
              </li>
            </ol>
          </div>

          <div
            className={`rounded-2xl p-4 space-y-2.5 ${isIos ? "ring-2 ring-emerald-500/40" : ""}`}
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}
          >
            <div className="font-bold text-xs uppercase tracking-wider" style={{ color: "var(--accent)" }}>
              iPhone / iPad (Safari)
            </div>
            <ol className="space-y-2 text-xs sm:text-sm">
              <li className="flex items-start gap-2.5">
                <Share className="h-4 w-4 shrink-0 mt-0.5 text-emerald-500" />
                <span>Tap the <strong>Share</strong> button in Safari&apos;s toolbar.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <PlusSquare className="h-4 w-4 shrink-0 mt-0.5 text-emerald-500" />
                <span>Scroll down and select <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</span>
              </li>
            </ol>
          </div>

          <p className="text-[11px] text-center" style={{ color: "var(--text-muted)" }}>
            Once added, long-press the TripMate app icon for quick shortcuts: <strong>Add Expense</strong>, <strong>Add Contribution</strong>, <strong>Scan Receipt</strong>, and <strong>My Trips</strong>.
          </p>
        </div>
      </Modal>
    </>
  );
}
