"use client";

import React, { useEffect, useState } from "react";
import { formatMoney } from "@/lib/finance/money";
import type { CurrencyCode } from "@/lib/types";

export function AnimatedMoney({
  paise,
  currency = "INR",
  className = "",
  showSign = false,
}: {
  paise: number;
  currency?: CurrencyCode;
  className?: string;
  showSign?: boolean;
}) {
  const [display, setDisplay] = useState(paise);

  useEffect(() => {
    const start = display;
    const diff = paise - start;
    if (diff === 0) return;

    const duration = 420;
    const t0 = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(Math.round(start + diff * eased));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paise]);

  return (
    <span className={`tabular-nums ${className}`}>
      {formatMoney(display, currency, { showSign })}
    </span>
  );
}
