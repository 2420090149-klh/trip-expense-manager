"use client";

import React, { useRef, useState } from "react";
import {
  Camera,
  Upload,
  FileText,
  Sparkles,
  CheckCircle2,
  Download,
  ArrowRight,
  Loader2,
} from "lucide-react";
import { useTripMate } from "@/components/providers/TripMateStore";
import { parseReceiptOcrText } from "@/lib/ocr/receipt-parser";
import { validateReceiptFile } from "@/lib/security/file-validation";
import { formatMoney, fromPaise, toPaise } from "@/lib/finance/money";
import type { Receipt, Trip } from "@/lib/types";

export function ReceiptScannerTab({
  trip,
  receipts,
  onCreateExpenseFromReceipt,
}: {
  trip: Trip;
  receipts: Receipt[];
  onCreateExpenseFromReceipt: (prefill: {
    title: string;
    amount: string;
    date: string;
    notes: string;
    receiptId: string;
  }) => void;
}) {
  const { addReceipt, verifyReceipt, pushToast } = useTripMate();
  const fileRef = useRef<HTMLInputElement>(null);

  const [scanning, setScanning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [mimeType, setMimeType] = useState("");

  // Review screen fields
  const [merchant, setMerchant] = useState("");
  const [amount, setAmount] = useState("");
  const [tax, setTax] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [rawText, setRawText] = useState("");
  const [activeDraft, setActiveDraft] = useState(false);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validation = validateReceiptFile(file);
    if (!validation.valid) {
      pushToast(validation.error || "Invalid receipt file.", "error");
      e.target.value = "";
      return;
    }

    setFileName(validation.sanitizedFileName);
    setMimeType(file.type || "image/jpeg");

    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.readAsDataURL(file);
    });
    setPreviewDataUrl(dataUrl);
    setActiveDraft(true);
    setMerchant(file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " "));
    setAmount("");
    setTax("");

    // Run free open-source Tesseract.js OCR on images
    if (file.type.startsWith("image/")) {
      setScanning(true);
      setOcrProgress(10);
      try {
        const Tesseract = await import("tesseract.js");
        const result = await Tesseract.recognize(file, "eng", {
          logger: (m) => {
            if (m.status === "recognizing text" && typeof m.progress === "number") {
              setOcrProgress(Math.round(20 + m.progress * 80));
            }
          },
        });
        const text = result.data.text || "";
        setRawText(text);
        const parsed = parseReceiptOcrText(text);
        if (parsed.merchant) setMerchant(parsed.merchant);
        if (parsed.amountPaise > 0) setAmount(String(fromPaise(parsed.amountPaise)));
        if (parsed.taxPaise > 0) setTax(String(fromPaise(parsed.taxPaise)));
        if (parsed.date) setDate(parsed.date);
        pushToast("Receipt scanned — please verify extracted values", "success");
      } catch {
        pushToast("Offline OCR unavailable — enter receipt details manually", "info");
      } finally {
        setScanning(false);
        setOcrProgress(100);
      }
    } else {
      pushToast("PDF saved — enter bill details below to log as expense", "info");
    }
  };

  const handleSaveReceipt = async (convertToExpense: boolean) => {
    if (!previewDataUrl) return;
    const saved = await addReceipt({
      tripId: trip.id,
      fileName: fileName || "receipt.jpg",
      mimeType: mimeType || "image/jpeg",
      dataUrl: previewDataUrl,
      merchant: merchant.trim() || "Receipt",
      extractedAmountPaise: toPaise(amount || "0"),
      extractedTaxPaise: toPaise(tax || "0"),
      extractedDate: date,
      rawOcrText: rawText,
      verified: true,
    });
    setActiveDraft(false);
    setPreviewDataUrl(null);

    if (convertToExpense) {
      onCreateExpenseFromReceipt({
        title: merchant.trim() || "Scanned Receipt Expense",
        amount: amount || "",
        date,
        notes: `Receipt attached: ${saved.fileName}`,
        receiptId: saved.id,
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Upload Hero Zone */}
      <div className="glass-panel rounded-3xl p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold" style={{ color: "var(--text)" }}>
              Receipt Scanner & OCR
            </h2>
            <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>
              Upload JPG, PNG, or PDF bills. Powered by free client-side Tesseract.js OCR — zero paid APIs required.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={handleFileSelected}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => {
                if (fileRef.current) {
                  fileRef.current.setAttribute("capture", "environment");
                  fileRef.current.click();
                }
              }}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-white min-h-[44px]"
              style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
            >
              <Camera className="h-4 w-4" />
              <span>Take Photo</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (fileRef.current) {
                  fileRef.current.removeAttribute("capture");
                  fileRef.current.click();
                }
              }}
              className="glass-panel inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold min-h-[44px]"
              style={{ color: "var(--text)" }}
            >
              <Upload className="h-4 w-4 text-emerald-500" />
              <span>Upload Bill / PDF</span>
            </button>
          </div>
        </div>

        {/* Review & Verify Screen */}
        {activeDraft && previewDataUrl && (
          <div
            className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-5 rounded-2xl p-4 sm:p-5"
            style={{ background: "var(--surface-muted)", border: "1px solid var(--border)" }}
          >
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                Preview
              </div>
              {mimeType.startsWith("image/") ? (
                <img
                  src={previewDataUrl}
                  alt="Uploaded receipt preview"
                  className="max-h-72 w-full rounded-xl object-contain bg-black/5"
                />
              ) : (
                <div className="flex h-48 flex-col items-center justify-center rounded-xl bg-black/5 gap-2">
                  <FileText className="h-10 w-10 text-emerald-500" />
                  <span className="text-xs font-semibold">{fileName}</span>
                </div>
              )}
              {scanning && (
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Running Tesseract OCR… {ocrProgress}%</span>
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider" style={{ color: "var(--accent)" }}>
                <Sparkles className="h-3.5 w-3.5" />
                <span>Review & Verify Extracted Values</span>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                  Merchant
                </label>
                <input
                  type="text"
                  value={merchant}
                  onChange={(e) => setMerchant(e.target.value)}
                  className="w-full rounded-xl px-3 py-2 text-sm outline-none min-h-[42px]"
                  style={{ background: "var(--surface-solid)", border: "1px solid var(--border)", color: "var(--text)" }}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Total Amount ({trip.currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-xl px-3 py-2 text-sm font-bold tabular-nums outline-none min-h-[42px]"
                    style={{ background: "var(--surface-solid)", border: "1px solid var(--border)", color: "var(--text)" }}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                    Tax / GST
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={tax}
                    onChange={(e) => setTax(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-xl px-3 py-2 text-sm tabular-nums outline-none min-h-[42px]"
                    style={{ background: "var(--surface-solid)", border: "1px solid var(--border)", color: "var(--text)" }}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
                  Receipt Date
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-xl px-3 py-2 text-sm outline-none min-h-[42px]"
                  style={{ background: "var(--surface-solid)", border: "1px solid var(--border)", color: "var(--text)" }}
                />
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => handleSaveReceipt(true)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold text-white min-h-[42px]"
                  style={{ background: "linear-gradient(135deg, #0b5d44 0%, #0d6e51 55%, #0a4d3b 100%)", border: "1px solid rgba(212, 175, 106, 0.28)" }}
                >
                  <span>Verify & Create Expense</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveReceipt(false)}
                  className="glass-panel rounded-xl px-4 py-2.5 text-xs font-semibold min-h-[42px]"
                  style={{ color: "var(--text)" }}
                >
                  Save Receipt Only
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Stored Receipts Vault */}
      <div className="space-y-3">
        <h3 className="font-display text-base font-bold" style={{ color: "var(--text)" }}>
          Saved Receipts ({receipts.length})
        </h3>
        {receipts.length === 0 ? (
          <div className="glass-panel rounded-2xl p-8 text-center text-sm" style={{ color: "var(--text-muted)" }}>
            No receipts uploaded for this trip yet. Scan or upload a bill above to store it offline.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {receipts.map((r) => (
              <div key={r.id} className="glass-panel rounded-2xl overflow-hidden flex flex-col">
                <div className="h-40 bg-black/5 flex items-center justify-center overflow-hidden">
                  {r.mimeType.startsWith("image/") ? (
                    <img src={r.dataUrl} alt={r.fileName} className="h-full w-full object-cover" />
                  ) : (
                    <FileText className="h-10 w-10 text-emerald-500" />
                  )}
                </div>
                <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm truncate" style={{ color: "var(--text)" }}>
                        {r.merchant || r.fileName}
                      </span>
                      {r.verified && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />}
                    </div>
                    <div className="mt-1 text-xs tabular-nums font-semibold" style={{ color: "var(--accent)" }}>
                      {r.extractedAmountPaise ? formatMoney(r.extractedAmountPaise, trip.currency) : "Amount not set"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    <a
                      href={r.dataUrl}
                      download={r.fileName}
                      className="glass-panel inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold"
                      style={{ color: "var(--text)" }}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                    {!r.verified && (
                      <button
                        type="button"
                        onClick={() => verifyReceipt(r.id, {})}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Verify
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
