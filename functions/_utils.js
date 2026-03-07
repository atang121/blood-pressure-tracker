function jsonResponse(data, init = {}) {
  const headers = new Headers(init.headers || {});
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(data), { ...init, headers });
}

function badRequest(message) {
  return jsonResponse({ error: message }, { status: 400 });
}

function unauthorized(message = "未登录") {
  return jsonResponse({ error: message }, { status: 401 });
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    out[key] = decodeURIComponent(val);
  }
  return out;
}

function base64FromBytes(bytes) {
  // Cloudflare Workers support btoa
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function bytesFromBase64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function base64UrlFromBytes(bytes) {
  return base64FromBytes(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}

async function sha256Base64(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return base64FromBytes(new Uint8Array(digest));
}

async function pbkdf2HashBase64(password, saltBytes, iterations) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBytes, iterations },
    keyMaterial,
    256
  );
  return base64FromBytes(new Uint8Array(bits));
}

function isHttps(request) {
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

function setSessionCookieHeaders(token, request) {
  const secure = isHttps(request) ? "; Secure" : "";
  return `bp_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax${secure}`;
}

function clearSessionCookieHeaders(request) {
  const secure = isHttps(request) ? "; Secure" : "";
  return `bp_session=; Path=/; HttpOnly; SameSite=Lax${secure}; Max-Age=0`;
}

function normalizeUsername(username) {
  return String(username || "").trim().toLowerCase();
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function normalizePhone(phone) {
  return String(phone || "").replace(/\D/g, "");
}

function isEmail(s) {
  return typeof s === "string" && s.includes("@") && s.length >= 5;
}

function isPhone(s) {
  const digits = normalizePhone(s);
  return digits.length >= 11;
}

function nowIso() {
  return new Date().toISOString();
}

function isoAfterDays(days) {
  return new Date(Date.now() + days * 86400_000).toISOString();
}

async function requireAuth(context) {
  const { request, env } = context;
  const cookies = parseCookies(request.headers.get("Cookie") || "");
  const token = cookies.bp_session;
  if (!token) return { ok: false, response: unauthorized("未登录") };

  const tokenHashB64 = await sha256Base64(new TextEncoder().encode(token));
  const row = await env.BP_DB
    .prepare("SELECT username_key, expires_at FROM sessions WHERE token_hash_b64 = ?")
    .bind(tokenHashB64)
    .first();

  if (!row) return { ok: false, response: unauthorized("登录已失效") };
  if (row.expires_at && row.expires_at <= nowIso()) {
    // best-effort cleanup
    context.waitUntil(
      env.BP_DB.prepare("DELETE FROM sessions WHERE token_hash_b64 = ?").bind(tokenHashB64).run()
    );
    return { ok: false, response: unauthorized("登录已过期") };
  }

  return { ok: true, usernameKey: row.username_key, tokenHashB64 };
}

export {
  jsonResponse,
  badRequest,
  unauthorized,
  parseCookies,
  bytesFromBase64,
  base64UrlFromBytes,
  timingSafeEqual,
  pbkdf2HashBase64,
  normalizeUsername,
  normalizeEmail,
  normalizePhone,
  isEmail,
  isPhone,
  nowIso,
  isoAfterDays,
  setSessionCookieHeaders,
  clearSessionCookieHeaders,
  sha256Base64,
  requireAuth,
};

