import crypto from "crypto";

export interface VerifiedFirebaseToken {
  uid: string;
  email: string;
  name?: string;
  picture?: string;
  emailVerified: boolean;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

let certCache: CertCache | null = null;
const GOOGLE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }
  const res = await fetch(GOOGLE_CERTS_URL, { next: { revalidate: 3600 } });
  if (!res.ok) {
    throw new Error("Failed to fetch Google public certificates for token verification.");
  }
  const cacheControl = res.headers.get("cache-control") || "";
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const ttlMs = maxAgeMatch ? Math.min(Number(maxAgeMatch[1]) * 1000, 6 * 3600_000) : 3600_000;
  const certs = (await res.json()) as Record<string, string>;
  certCache = { certs, expiresAt: now + ttlMs };
  return certs;
}

function base64UrlDecode(segment: string): Buffer {
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + "=".repeat(padLen), "base64");
}

/**
 * Cryptographically verifies a Firebase ID Token server-side using RS256 and
 * Google's published X.509 certificates. Never trusts browser-supplied user IDs.
 */
export async function verifyFirebaseIdToken(
  idToken: string,
  expectedProjectId: string
): Promise<VerifiedFirebaseToken> {
  if (!idToken || typeof idToken !== "string") {
    throw new Error("Missing Firebase ID token.");
  }

  const parts = idToken.split(".");
  if (parts.length !== 3) {
    throw new Error("Malformed Firebase ID token.");
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString("utf8")) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString("utf8")) as {
    iss?: string;
    aud?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    name?: string;
    picture?: string;
    email_verified?: boolean;
  };

  if (header.alg !== "RS256" || !header.kid) {
    throw new Error("Invalid Firebase token algorithm or missing key ID.");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error("Firebase ID token has expired.");
  }
  if (!payload.iat || payload.iat > nowSec + 300) {
    throw new Error("Firebase ID token issued-at time is invalid.");
  }
  if (payload.aud !== expectedProjectId) {
    throw new Error("Firebase ID token audience does not match project.");
  }
  if (payload.iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    throw new Error("Firebase ID token issuer is invalid.");
  }
  if (!payload.sub || payload.sub.length > 128) {
    throw new Error("Firebase ID token subject (uid) is invalid.");
  }

  const certs = await fetchGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error("Unknown signing certificate for Firebase ID token.");
  }

  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signature = base64UrlDecode(signatureB64);
  if (!verifier.verify(certPem, signature)) {
    throw new Error("Firebase ID token signature verification failed.");
  }

  return {
    uid: payload.sub,
    email: payload.email || "",
    name: payload.name,
    picture: payload.picture,
    emailVerified: Boolean(payload.email_verified),
  };
}
