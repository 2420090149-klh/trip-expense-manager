export const ALLOWED_RECEIPT_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export const MAX_RECEIPT_FILE_BYTES = 8 * 1024 * 1024; // 8 MB

export interface FileValidationResult {
  valid: boolean;
  error?: string;
  sanitizedFileName: string;
}

export function sanitizeFileName(name: string): string {
  const base = name.replace(/\\/g, "/").split("/").pop() || "receipt";
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_+/g, "_");
  return cleaned.slice(0, 80) || "receipt";
}

export function buildSecureStoragePath(tripId: string, receiptId: string, fileName: string): string {
  const safeTrip = tripId.replace(/[^a-zA-Z0-9_-]/g, "");
  const safeReceipt = receiptId.replace(/[^a-zA-Z0-9_-]/g, "");
  return `${safeTrip}/${safeReceipt}/${sanitizeFileName(fileName)}`;
}

export function validateReceiptFile(file: { name: string; type: string; size: number }): FileValidationResult {
  const sanitizedFileName = sanitizeFileName(file.name);
  if (!ALLOWED_RECEIPT_MIME_TYPES.includes(file.type as (typeof ALLOWED_RECEIPT_MIME_TYPES)[number])) {
    return {
      valid: false,
      sanitizedFileName,
      error: "Unsupported file type. Upload JPG, PNG, WebP, or PDF only.",
    };
  }
  if (file.size <= 0) {
    return {
      valid: false,
      sanitizedFileName,
      error: "File appears to be empty.",
    };
  }
  if (file.size > MAX_RECEIPT_FILE_BYTES) {
    return {
      valid: false,
      sanitizedFileName,
      error: `File exceeds the ${(MAX_RECEIPT_FILE_BYTES / (1024 * 1024)).toFixed(0)} MB limit.`,
    };
  }
  return { valid: true, sanitizedFileName };
}
