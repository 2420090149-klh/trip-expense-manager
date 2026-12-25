import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

const DEFAULT_SUPABASE_URL = "https://voclqubnrmqdohxorqxy.supabase.co";
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_ZOmtMPfCuXe_XF-xm1lQtw_xCzJ4QBA";
const LEGACY_WRONG_HOST = "kgitkwmunvqszorlswcz.supabase.co";

export async function createServerSupabaseClient() {
  const rawUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const isStale = !rawUrl || rawUrl.includes("your-project-ref") || rawUrl.includes(LEGACY_WRONG_HOST);
  const url = isStale ? DEFAULT_SUPABASE_URL : rawUrl;
  const key = isStale
    ? DEFAULT_SUPABASE_PUBLISHABLE_KEY
    : (
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
        DEFAULT_SUPABASE_PUBLISHABLE_KEY
      ).trim();

  const cookieStore = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Called from a Server Component — ignored when middleware handles refresh
        }
      },
    },
  });
}
