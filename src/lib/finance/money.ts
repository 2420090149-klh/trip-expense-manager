import type { CurrencyCode } from "@/lib/types";

export const CURRENCY_META: Record<
  CurrencyCode,
  { symbol: string; locale: string; name: string; decimals: number }
> = {
  INR: { symbol: "₹", locale: "en-IN", name: "Indian Rupee", decimals: 2 },
  USD: { symbol: "$", locale: "en-US", name: "US Dollar", decimals: 2 },
  EUR: { symbol: "€", locale: "en-IE", name: "Euro", decimals: 2 },
  GBP: { symbol: "£", locale: "en-GB", name: "British Pound", decimals: 2 },
  AED: { symbol: "AED ", locale: "en-AE", name: "UAE Dirham", decimals: 2 },
  SGD: { symbol: "S$", locale: "en-SG", name: "Singapore Dollar", decimals: 2 },
  THB: { symbol: "฿", locale: "th-TH", name: "Thai Baht", decimals: 2 },
  JPY: { symbol: "¥", locale: "ja-JP", name: "Japanese Yen", decimals: 0 },
};

/**
 * Converts a major currency unit amount (e.g., 125.50 INR) into integer paise (12550).
 * Uses Math.round on scaled value to avoid IEEE-754 drift (e.g., 19.99 * 100 = 1998.9999999999998).
 */
export function toPaise(amount: number | string): number {
  const num = typeof amount === "string" ? parseFloat(amount.replace(/,/g, "")) : amount;
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function formatMoney(
  paise: number,
  currency: CurrencyCode = "INR",
  options?: { showSign?: boolean; compact?: boolean; hideDecimalsIfWhole?: boolean }
): string {
  const meta = CURRENCY_META[currency] || CURRENCY_META.INR;
  const isNegative = paise < 0;
  const absPaise = Math.abs(Math.round(paise));
  const major = absPaise / 100;

  if (options?.compact && major >= 100000) {
    const lakhs = major / 100000;
    const prefix = isNegative ? "-" : options.showSign && paise > 0 ? "+" : "";
    return `${prefix}${meta.symbol}${lakhs.toFixed(lakhs >= 10 ? 1 : 2)}L`;
  }

  const isWhole = absPaise % 100 === 0;
  const fractionDigits =
    options?.hideDecimalsIfWhole && isWhole
      ? 0
      : meta.decimals === 0
      ? 0
      : isWhole
      ? 0
      : 2;

  const formatted = new Intl.NumberFormat(meta.locale, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: meta.decimals === 0 ? 0 : 2,
  }).format(major);

  const prefix = isNegative ? "-" : options?.showSign && paise > 0 ? "+" : "";
  return `${prefix}${meta.symbol}${formatted}`;
}
