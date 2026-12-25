import { createBrowserClient } from "@supabase/ssr";

const DEFAULT_SUPABASE_URL = "https://voclqubnrmqdohxorqxy.supabase.co";
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_ZOmtMPfCuXe_XF-xm1lQtw_xCzJ4QBA";
const LEGACY_WRONG_HOST = "kgitkwmunvqszorlswcz.supabase.co";

function getSupabaseUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  if (!raw || raw.includes("your-project-ref") || raw.includes(LEGACY_WRONG_HOST)) {
    return DEFAULT_SUPABASE_URL;
  }
  return raw;
}

function getSupabasePublicKey(): string {
  const rawUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
  // If Vercel still has the old project URL/key pair, use the matching public publishable key for voclqubnrmqdohxorqxy
  if (!rawUrl || rawUrl.includes("your-project-ref") || rawUrl.includes(LEGACY_WRONG_HOST)) {
    return DEFAULT_SUPABASE_PUBLISHABLE_KEY;
  }
  return (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    DEFAULT_SUPABASE_PUBLISHABLE_KEY
  ).trim();
}

export function isSupabaseConfigured(): boolean {
  const url = getSupabaseUrl();
  const key = getSupabasePublicKey();
  return Boolean(url && key && url.startsWith("https://") && key.length > 20);
}

export function createClient() {
  if (!isSupabaseConfigured()) {
    return null;
  }
  return createBrowserClient(getSupabaseUrl(), getSupabasePublicKey());
}
