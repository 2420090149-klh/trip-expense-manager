"use client";

import React, { useEffect, useState } from "react";
import { Download, Share, PlusSquare } from "lucide-react";
import { Modal } from "./Modal";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallAppButton({ compact = false }: { compact?: boolean }) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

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
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;
  if (!deferredPrompt && !isIos) return null;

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
    if (isIos) {
      setShowIosGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstall}
        className="glass-panel inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-transform active:scale-95"
        style={{ color: "var(--accent)" }}
        title="Install TripMate on your device"
      >
        <Download className="h-3.5 w-3.5" />
        {!compact && <span>Install App</span>}
      </button>

      <Modal
        open={showIosGuide}
        onClose={() => setShowIosGuide(false)}
        title="Install TripMate on iPhone / iPad"
        subtitle="Add TripMate to your Home Screen for full-screen offline access."
        maxWidth="max-w-sm"
      >
        <ol className="space-y-3 text-sm" style={{ color: "var(--text-secondary)" }}>
          <li className="flex items-start gap-2.5">
            <Share className="h-4 w-4 shrink-0 mt-0.5 text-emerald-500" />
            <span>Tap the <strong>Share</strong> button in Safari&apos;s toolbar.</span>
          </li>
          <li className="flex items-start gap-2.5">
            <PlusSquare className="h-4 w-4 shrink-0 mt-0.5 text-emerald-500" />
            <span>Scroll down and select <strong>Add to Home Screen</strong>.</span>
          </li>
          <li className="text-xs" style={{ color: "var(--text-muted)" }}>
            Once installed, TripMate launches in standalone mode with offline support.
          </li>
        </ol>
      </Modal>
    </>
  );
}
