"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useTripMate } from "@/components/providers/TripMateStore";
import { BrandMark } from "@/components/ui/BrandMark";

export default function HomePage() {
  const router = useRouter();
  const { ready, profile } = useTripMate();

  useEffect(() => {
    if (!ready) return;
    if (profile) {
      router.replace("/trips");
    } else {
      router.replace("/auth");
    }
  }, [ready, profile, router]);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6">
      <BrandMark size="lg" />
      <p className="text-sm font-medium animate-pulse" style={{ color: "var(--text-muted)" }}>
        Preparing your travel workspace...
      </p>
    </div>
  );
}
