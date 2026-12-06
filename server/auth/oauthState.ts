const DEFAULT_STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hmacSha256Base64Url(secret: string, payload: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await globalThis.crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return bytesToBase64Url(new Uint8Array(sig));
}

export async function createSignedOAuthState(
  secret: string,
  nowMs = Date.now(),
  ttlMs = DEFAULT_STATE_TTL_MS
): Promise<string> {
  if (!secret || !secret.trim()) {
    throw new Error("OAUTH_STATE_SECRET_REQUIRED");
  }
  const nonceBytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(nonceBytes);
  const nonce = bytesToBase64Url(nonceBytes);
  const expiresAt = Math.floor(nowMs + ttlMs);
  const body = `${nonce}.${expiresAt}`;
  const sig = await hmacSha256Base64Url(secret, body);
  return `${body}.${sig}`;
}

export async function verifySignedOAuthState(
  state: string,
  secret: string,
  nowMs = Date.now()
): Promise<boolean> {
  if (!state || !secret || !secret.trim()) return false;
  const parts = state.split(".");
  if (parts.length !== 3) return false;
  const [nonce, expRaw, sig] = parts;
  if (!nonce || !expRaw || !sig) return false;

  const expiresAt = Number(expRaw);
  if (!Number.isFinite(expiresAt) || expiresAt < nowMs) {
    return false;
  }

  const expected = await hmacSha256Base64Url(secret, `${nonce}.${expRaw}`);
  return timingSafeEqualString(sig, expected);
}
