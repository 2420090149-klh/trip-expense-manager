import type { ReceiptLineItem } from "@/lib/types";
import { toPaise } from "@/lib/finance/money";

export interface ParsedReceiptData {
  merchant: string;
  amountPaise: number;
  taxPaise: number;
  date: string;
  lineItems: ReceiptLineItem[];
}

export function parseReceiptOcrText(rawText: string): ParsedReceiptData {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // Merchant is usually the first meaningful non-numeric header line
  const merchant =
    lines.find((l) => l.length >= 3 && !/^[\d\s\-:/.,]+$/.test(l) && !/invoice|receipt|tax|gst/i.test(l)) ||
    lines[0] ||
    "Receipt Merchant";

  // Extract total amount (prioritize lines containing total / grand total / net amount)
  let amountPaise = 0;
  const amountRegex = /(?:₹|rs\.?|inr|\$|€)?\s*([\d,]+(?:\.\d{1,2})?)/gi;

  for (const line of lines) {
    if (/(grand\s*total|net\s*amount|amount\s*due|total\s*payable|^total\b)/i.test(line)) {
      const matches = [...line.matchAll(amountRegex)];
      if (matches.length > 0) {
        const last = matches[matches.length - 1][1];
        const parsed = toPaise(last);
        if (parsed > amountPaise) amountPaise = parsed;
      }
    }
  }

  // Fallback: pick the largest plausible monetary value
  if (amountPaise === 0) {
    let maxFound = 0;
    for (const line of lines) {
      if (/(phone|tel|gstin|bill\s*no|invoice\s*no)/i.test(line)) continue;
      for (const m of line.matchAll(amountRegex)) {
        const val = parseFloat(m[1].replace(/,/g, ""));
        if (Number.isFinite(val) && val > 0 && val < 500000 && val > maxFound) {
          maxFound = val;
        }
      }
    }
    amountPaise = toPaise(maxFound);
  }

  // Extract tax / GST
  let taxPaise = 0;
  for (const line of lines) {
    if (/(gst|cgst|sgst|tax|vat)/i.test(line)) {
      const matches = [...line.matchAll(amountRegex)];
      if (matches.length > 0) {
        taxPaise = Math.max(taxPaise, toPaise(matches[matches.length - 1][1]));
      }
    }
  }

  // Extract date (YYYY-MM-DD or DD/MM/YYYY or DD-MM-YYYY)
  let date = new Date().toISOString().slice(0, 10);
  const isoMatch = rawText.match(/(\d{4})-(\d{2})-(\d{2})/);
  const dmyMatch = rawText.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2})/);
  if (isoMatch) {
    date = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  } else if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, "0");
    const mm = dmyMatch[2].padStart(2, "0");
    date = `${dmyMatch[3]}-${mm}-${dd}`;
  }

  // Heuristic line items
  const lineItems: ReceiptLineItem[] = [];
  for (const line of lines) {
    if (/(total|subtotal|gst|tax|cgst|sgst|discount|thank|cash|upi)/i.test(line)) continue;
    const match = line.match(/^([A-Za-z][A-Za-z0-9\s\-&]{2,32})\s+(?:₹|rs\.?|inr|\$)?\s*([\d,]+\.\d{2})$/i);
    if (match) {
      const itemPaise = toPaise(match[2]);
      if (itemPaise > 0 && itemPaise <= (amountPaise || 10000000)) {
        lineItems.push({ name: match[1].trim(), amountPaise: itemPaise });
      }
    }
  }

  return { merchant: merchant.slice(0, 60), amountPaise, taxPaise, date, lineItems: lineItems.slice(0, 10) };
}
