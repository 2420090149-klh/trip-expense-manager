"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "motion/react";
import {
  Eye,
  EyeOff,
  Mail,
  Lock,
  User,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  AlertTriangle,
  Info,
  CheckCircle2,
  Copy,
  Check,
  Wallet,
  WifiOff,
  Receipt,
} from "lucide-react";
import { BrandMark } from "@/components/ui/BrandMark";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Modal } from "@/components/ui/Modal";
import { useTripMate } from "@/components/providers/TripMateStore";
import { createClient } from "@/lib/supabase/client";

type AuthMode = "login" | "signup" | "magic" | "forgot";

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

function AuthContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    ready,
    profile,
    firebaseConfigured,
    supabaseConfigured,
    signInWithFirebaseGoogle,
    enterDemoWorkspace,
    pushToast,
  } = useTripMate();

  const [mode, setMode] = useState<AuthMode>("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(() => searchParams.get("error"));
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const nextParam = searchParams.get("next");
  const getSafeRedirectTarget = () => {
    if (nextParam && nextParam.startsWith("/")) return nextParam;
    if (typeof window !== "undefined") {
      try {
        const pendingInvite = sessionStorage.getItem("tripmate-pending-invite");
        if (pendingInvite) {
          sessionStorage.removeItem("tripmate-pending-invite");
          return `/join/${encodeURIComponent(pendingInvite)}`;
        }
      } catch {
        // ignore storage errors
      }
    }
    return "/trips";
  };

  useEffect(() => {
    if (ready && profile) {
      router.replace(getSafeRedirectTarget());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, profile, router]);

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setInfoMsg(null);

    // 1. Primary: Firebase Authentication for Google Sign-In
    if (firebaseConfigured) {
      setLoading(true);
      try {
        const signedIn = await signInWithFirebaseGoogle();
        if (signedIn) {
          router.replace(getSafeRedirectTarget());
        }
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code;
        if (code === "auth/popup-closed-by-user") {
          setInfoMsg("Sign-in window was closed. Click Continue with Google to try again.");
        } else if (code === "auth/unauthorized-domain") {
          setErrorMsg(
            `This domain (${typeof window !== "undefined" ? window.location.hostname : "current host"}) is not yet authorized in Firebase Console → Authentication → Settings → Authorized domains.`
          );
        } else if (code === "auth/network-request-failed") {
          setErrorMsg("Network error during Google Sign-In. Check your internet connection and try again.");
        } else {
          setErrorMsg(err instanceof Error ? err.message : "Firebase Google Sign-In failed.");
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    // 2. Fallback: Supabase Google OAuth if configured
    if (supabaseConfigured) {
      setLoading(true);
      try {
        const supabase = createClient();
        if (!supabase) throw new Error("Supabase client unavailable.");
        const { error } = await supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(getSafeRedirectTarget())}`,
          },
        });
        if (error) setErrorMsg(error.message);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Google Sign-In failed.");
      } finally {
        setLoading(false);
      }
      return;
    }

    setShowSetupGuide(true);
    setErrorMsg(
      "Firebase Google Sign-In requires NEXT_PUBLIC_FIREBASE_* credentials in .env.local. Review the setup guide or explore the Local Demo Workspace below."
    );
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!supabaseConfigured) {
      setErrorMsg(
        "Supabase credentials are not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local for live email authentication, or use the Local Demo Workspace."
      );
      return;
    }

    const supabase = createClient();
    if (!supabase) return;

    setLoading(true);
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace("/trips");
      } else if (mode === "signup") {
        if (password.length < 6) throw new Error("Password must be at least 6 characters.");
        if (password !== confirmPassword) throw new Error("Passwords do not match.");
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName.trim() || email.split("@")[0] },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=/trips`,
          },
        });
        if (error) throw error;
        setInfoMsg("Verification email sent! Please confirm your inbox to complete registration.");
      } else if (mode === "magic") {
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=/trips` },
        });
        if (error) throw error;
        setInfoMsg("Magic sign-in link sent to your email address.");
      } else if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth/callback?next=/trips`,
        });
        if (error) throw error;
        setInfoMsg("Password reset link sent! Check your email.");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleEnterDemo = async () => {
    setLoading(true);
    try {
      await enterDemoWorkspace();
      router.replace("/trips");
    } finally {
      setLoading(false);
    }
  };

  const callbackUrl =
    typeof window !== "undefined" ? `${window.location.origin}/auth/callback` : "http://localhost:3000/auth/callback";

  return (
    <div className="min-h-dvh w-full flex flex-col lg:flex-row">
      {/* Left Visual Hero Panel (Desktop) */}
      <div className="relative hidden lg:flex lg:w-[48%] xl:w-[52%] flex-col justify-between p-10 overflow-hidden">
        <img
          src="/images/auth-hero.jpg"
          alt="Coastal highway winding along emerald cliffs"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(6,24,28,0.52) 0%, rgba(6,24,28,0.34) 45%, rgba(6,24,28,0.86) 100%)",
          }}
        />

        <div className="relative z-10 flex items-center justify-between">
          <div className="inline-flex items-center gap-2.5 rounded-2xl bg-black/30 px-4 py-2 backdrop-blur-xl border border-white/15">
            <BrandMark size="sm" inverted />
          </div>
          <span
            className="rounded-full px-3.5 py-1 text-[11px] font-semibold tracking-wider uppercase backdrop-blur-xl border"
            style={{ background: "rgba(7, 41, 30, 0.55)", borderColor: "rgba(212, 175, 106, 0.4)", color: "#E8D2A4" }}
          >
            Offline-First PWA
          </span>
        </div>

        <div className="relative z-10 max-w-lg text-white space-y-6">
          <h1 className="font-editorial text-4xl xl:text-[54px] font-semibold leading-[1.08] tracking-tight">
            Travel Together.
            <br />
            Spend Smarter.
            <br />
            <span className="italic" style={{ color: "#D4AF6A" }}>Settle Easier.</span>
          </h1>
          <p className="text-base text-white/80 leading-relaxed">
            The complete shared trip wallet and group financial ledger. Pool contributions, record wallet and personal expenses separately, split seven ways with zero rounding drift, and sync offline.
          </p>

          <div className="grid grid-cols-3 gap-3 pt-2">
            {[
              { icon: Wallet, title: "Shared Wallet", desc: "True pooled ledger" },
              { icon: Receipt, title: "OCR Scanner", desc: "Tesseract.js built-in" },
              { icon: WifiOff, title: "Offline Ready", desc: "IndexedDB + sync" },
            ].map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="rounded-2xl bg-white/10 p-3.5 backdrop-blur-md border border-white/15"
              >
                <Icon className="h-4.5 w-4.5 text-emerald-300 mb-2" />
                <div className="text-xs font-bold text-white">{title}</div>
                <div className="text-[11px] text-white/70 mt-0.5">{desc}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Mobile Cinematic Hero Header (fills the top instead of blank white space) */}
      <div className="relative lg:hidden h-[290px] w-full shrink-0 overflow-hidden">
        <img
          src="/images/auth-hero.jpg"
          alt="Coastal highway winding along emerald cliffs"
          className="absolute inset-0 h-full w-full object-cover scale-105"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(5,14,22,0.55) 0%, rgba(5,14,22,0.28) 45%, rgba(5,14,22,0.88) 100%)",
          }}
        />
        {/* Floating Mobile Top Bar */}
        <div className="relative z-10 flex items-center justify-between px-4 pt-safe pt-3">
          <div className="inline-flex items-center rounded-2xl bg-black/30 px-3 py-1.5 backdrop-blur-xl border border-white/20 shadow-lg">
            <BrandMark size="sm" inverted />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSetupGuide(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-black/30 text-white backdrop-blur-xl border border-white/20 transition-transform active:scale-95"
              aria-label="OAuth Setup Guide"
              title="OAuth Setup"
            >
              <Info className="h-4 w-4" style={{ color: "#D4AF6A" }} />
            </button>
            <ThemeToggle compact />
          </div>
        </div>

        {/* Hero Headline & Floating Glass Pills */}
        <div className="absolute inset-x-0 bottom-12 z-10 px-5 text-white space-y-2.5">
          <motion.h1
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 24 }}
            className="font-editorial text-[34px] font-semibold leading-[1.08] tracking-tight"
          >
            Travel Together.
            <br />
            <span className="italic" style={{ color: "#D4AF6A" }}>Settle Easier.</span>
          </motion.h1>
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {[
              { icon: Wallet, label: "Shared Wallet" },
              { icon: Receipt, label: "OCR Scanner" },
              { icon: WifiOff, label: "Offline Ready" },
            ].map(({ icon: Icon, label }) => (
              <span
                key={label}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xl border border-white/20"
              >
                <Icon className="h-3 w-3 text-emerald-300" />
                {label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Right Authentication Form Panel (Apple Liquid Glass Card) */}
      <div className="relative flex flex-1 flex-col justify-between px-4 pb-6 lg:p-10 xl:p-12 -mt-8 lg:mt-0 z-20">
        {/* Desktop Top Bar */}
        <div className="hidden lg:flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setShowSetupGuide(true)}
            className="glass-panel inline-flex h-10 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-all hover:opacity-90"
            style={{ color: "var(--text-secondary)" }}
          >
            <Info className="h-3.5 w-3.5 text-emerald-500" />
            <span>OAuth Setup</span>
          </button>
          <ThemeToggle compact />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 280, damping: 28 }}
          className="glass-apple mx-auto w-full max-w-[440px] rounded-[28px] p-6 sm:p-8 lg:my-6"
        >
          <div className="mb-5">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight" style={{ color: "var(--text)" }}>
              {mode === "login" && "Welcome back"}
              {mode === "signup" && "Create your account"}
              {mode === "magic" && "Magic link sign-in"}
              {mode === "forgot" && "Reset your password"}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
              {mode === "login" && "Sign in to access your trips, shared wallets, and settlements."}
              {mode === "signup" && "Start managing group travel finances with clarity."}
              {mode === "magic" && "Receive a secure one-click sign-in link in your email."}
              {mode === "forgot" && "We will send a password recovery link to your inbox."}
            </p>
          </div>

          {!firebaseConfigured && !supabaseConfigured && (
            <div
              className="mb-5 flex items-start gap-3 rounded-2xl p-3.5 text-xs leading-relaxed"
              style={{ background: "var(--amber-soft)", color: "var(--text)", border: "1px solid var(--border)" }}
            >
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500 mt-0.5" />
              <div>
                <span className="font-bold">Firebase Google Sign-In Not Yet Configured.</span> Add{" "}
                <code className="font-mono text-[11px] font-semibold">NEXT_PUBLIC_FIREBASE_*</code> keys in{" "}
                <code className="font-mono text-[11px] font-semibold">.env.local</code> to enable Google login, or launch the{" "}
                <button
                  type="button"
                  onClick={handleEnterDemo}
                  className="font-bold underline text-emerald-600 dark:text-emerald-400"
                >
                  Local Demo Workspace
                </button>{" "}
                to test all features offline.
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              className="mb-4 flex items-start gap-2.5 rounded-2xl p-3.5 text-xs font-medium"
              style={{ background: "var(--coral-soft)", color: "var(--coral)" }}
            >
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div
              className="mb-4 flex items-start gap-2.5 rounded-2xl p-3.5 text-xs font-medium"
              style={{ background: "var(--accent-soft)", color: "var(--accent-text)" }}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {/* Primary Google Sign-In */}
          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading}
            className="glass-elevated flex w-full items-center justify-center gap-3 rounded-2xl px-4 py-3.5 text-sm font-semibold transition-all hover:scale-[1.01] active:scale-[0.98] min-h-[50px]"
            style={{ color: "var(--text)" }}
          >
            <GoogleIcon />
            <span>Continue with Google</span>
          </button>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1" style={{ background: "var(--border)" }} />
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              or with email
            </span>
            <div className="h-px flex-1" style={{ background: "var(--border)" }} />
          </div>

          <form onSubmit={handleEmailAuth} className="space-y-3.5">
            {mode === "signup" && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                  Full Name
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4" style={{ color: "var(--text-muted)" }} />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Dheeran Sharma"
                    className="w-full rounded-xl py-3 pl-10 pr-4 text-sm outline-none transition-all focus:ring-2 focus:ring-emerald-500/40 min-h-[46px]"
                    style={{
                      background: "var(--surface)",
                      border: "1px solid var(--border)",
                      color: "var(--text)",
                    }}
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4" style={{ color: "var(--text-muted)" }} />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl py-3 pl-10 pr-4 text-sm outline-none transition-all focus:ring-2 focus:ring-emerald-500/40 min-h-[46px]"
                  style={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    color: "var(--text)",
                  }}
                />
              </div>
            </div>

            {(mode === "login" || mode === "signup") && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Password
                  </label>
                  {mode === "login" && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode("forgot");
                        setErrorMsg(null);
                      }}
                      className="text-xs font-semibold hover:underline"
                      style={{ color: "var(--accent)" }}
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4" style={{ color: "var(--text-muted)" }} />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full rounded-xl py-3 pl-10 pr-11 text-sm outline-none transition-all focus:ring-2 focus:ring-emerald-500/40 min-h-[46px]"
                    style={{
                      background: "var(--surface)",
                      border: "1px solid var(--border)",
                      color: "var(--text)",
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 opacity-70 hover:opacity-100"
                    style={{ color: "var(--text-muted)" }}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === "signup" && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4" style={{ color: "var(--text-muted)" }} />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full rounded-xl py-3 pl-10 pr-4 text-sm outline-none transition-all focus:ring-2 focus:ring-emerald-500/40 min-h-[46px]"
                    style={{
                      background: "var(--surface)",
                      border: "1px solid var(--border)",
                      color: "var(--text)",
                    }}
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-premium flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-bold text-white min-h-[50px]"
            >
              <span>
                {mode === "login" && "Sign In"}
                {mode === "signup" && "Create Account"}
                {mode === "magic" && "Send Magic Link"}
                {mode === "forgot" && "Send Reset Link"}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs" style={{ color: "var(--text-muted)" }}>
            {mode !== "login" ? (
              <button
                type="button"
                onClick={() => setMode("login")}
                className="font-semibold hover:underline"
                style={{ color: "var(--accent)" }}
              >
                Back to Sign In
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setMode("signup")}
                  className="font-semibold hover:underline"
                  style={{ color: "var(--accent)" }}
                >
                  Create account
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => setMode("magic")}
                  className="font-semibold hover:underline"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Use Magic Link
                </button>
              </>
            )}
          </div>

          {/* Honest Local Demo Entry */}
          <div className="mt-6 pt-5" style={{ borderTop: "1px solid var(--border)" }}>
            <button
              type="button"
              onClick={handleEnterDemo}
              disabled={loading}
              className="glass-panel flex w-full items-center justify-center gap-2.5 rounded-2xl px-4 py-3 text-sm font-semibold transition-all hover:scale-[1.01] active:scale-[0.99] min-h-[46px]"
              style={{ color: "var(--accent-text)", background: "var(--accent-soft)" }}
            >
              <Sparkles className="h-4 w-4 text-emerald-500" />
              <span>Launch Local Demo Workspace (Goa & Manali)</span>
            </button>
            <p className="mt-2 text-center text-[11px]" style={{ color: "var(--text-muted)" }}>
              Runs 100% locally in IndexedDB with sample data — no credentials required.
            </p>
          </div>
        </motion.div>

        <div className="flex items-center justify-center gap-2 text-[11px]" style={{ color: "var(--text-muted)" }}>
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
          <span>Protected by Firebase Authentication &amp; Supabase Row Level Security</span>
        </div>
      </div>

      {/* Firebase & Supabase Auth Setup Guide Modal */}
      <Modal
        open={showSetupGuide}
        onClose={() => setShowSetupGuide(false)}
        title="Firebase Google Auth Setup Guide"
        subtitle="Enable Google Sign-In in under 3 minutes on the free Firebase Spark tier."
      >
        <div className="space-y-4 text-xs sm:text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
          <div className="rounded-2xl p-3.5 space-y-1.5" style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}>
            <div className="font-bold" style={{ color: "var(--text)" }}>Current Status</div>
            <div className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: firebaseConfigured ? "#10b981" : "#f59e0b" }}
              />
              <span>
                Firebase Google Auth:{" "}
                <strong>{firebaseConfigured ? "Configured & Active" : "Not configured yet"}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: supabaseConfigured ? "#10b981" : "#f59e0b" }}
              />
              <span>
                Supabase (Email / DB):{" "}
                <strong>{supabaseConfigured ? "Configured" : "Not configured (Local IndexedDB active)"}</strong>
              </span>
            </div>
          </div>

          <ol className="list-decimal list-inside space-y-2">
            <li>Open <strong>console.firebase.google.com</strong> and create or select a project.</li>
            <li>Go to <strong>Authentication → Sign-in method → Google</strong> and enable it.</li>
            <li>Add your deployed domain (e.g. your Vercel domain) under <strong>Authentication → Settings → Authorized domains</strong>.</li>
            <li>In <strong>Project Settings → General → Your apps</strong>, register a Web app and copy the config values into <strong>.env.local</strong> (and Vercel Env Vars):</li>
          </ol>

          <pre
            className="rounded-xl p-3 font-mono text-[11px] overflow-x-auto leading-relaxed"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          >
{`NEXT_PUBLIC_FIREBASE_API_KEY=...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=...appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
NEXT_PUBLIC_FIREBASE_APP_ID=...`}
          </pre>

          <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            If using Supabase Google OAuth instead, use this redirect URL:
          </div>
          <div
            className="flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 font-mono text-xs"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)", color: "var(--text)" }}
          >
            <span className="truncate">{callbackUrl}</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(callbackUrl);
                setCopiedUrl(true);
                pushToast("Callback URL copied", "info");
                setTimeout(() => setCopiedUrl(false), 2000);
              }}
              className="shrink-0 p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
              aria-label="Copy callback URL"
            >
              {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh flex items-center justify-center"><BrandMark size="md" /></div>}>
      <AuthContent />
    </Suspense>
  );
}
