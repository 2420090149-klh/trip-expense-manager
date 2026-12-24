import { describe, it, expect } from "vitest";
import {
  buildSecureStoragePath,
  MAX_RECEIPT_FILE_BYTES,
  sanitizeFileName,
  validateReceiptFile,
} from "@/lib/security/file-validation";

describe("Receipt & File Upload Security", () => {
  it("accepts valid JPG, PNG, WebP, and PDF files within size limit", () => {
    expect(validateReceiptFile({ name: "bill.jpg", type: "image/jpeg", size: 1024 }).valid).toBe(true);
    expect(validateReceiptFile({ name: "bill.png", type: "image/png", size: 2048 }).valid).toBe(true);
    expect(validateReceiptFile({ name: "bill.webp", type: "image/webp", size: 512 }).valid).toBe(true);
    expect(validateReceiptFile({ name: "invoice.pdf", type: "application/pdf", size: 50000 }).valid).toBe(true);
  });

  it("rejects executable, SVG, HTML, empty, and oversized files", () => {
    expect(validateReceiptFile({ name: "xss.svg", type: "image/svg+xml", size: 100 }).valid).toBe(false);
    expect(validateReceiptFile({ name: "evil.html", type: "text/html", size: 100 }).valid).toBe(false);
    expect(validateReceiptFile({ name: "run.exe", type: "application/x-msdownload", size: 100 }).valid).toBe(false);
    expect(validateReceiptFile({ name: "empty.jpg", type: "image/jpeg", size: 0 }).valid).toBe(false);
    expect(
      validateReceiptFile({
        name: "huge.png",
        type: "image/png",
        size: MAX_RECEIPT_FILE_BYTES + 1,
      }).valid
    ).toBe(false);
  });

  it("sanitizes path traversal attempts in filenames and storage paths", () => {
    expect(sanitizeFileName("../../etc/passwd")).toBe("passwd");
    expect(sanitizeFileName("my bill (final)!.jpg")).toBe("my_bill_final_.jpg");
    const path = buildSecureStoragePath("trip-123", "rcpt-456", "../../../secret.png");
    expect(path).toBe("trip-123/rcpt-456/secret.png");
    expect(path.includes("..")).toBe(false);
  });
});
