import { jsonResponse, clearSessionCookieHeaders, parseCookies, sha256Base64, nowIso } from "../../_utils.js";

export async function onRequestPost(context) {
  const { request, env } = context;

  const cookies = parseCookies(request.headers.get("Cookie") || "");
  const token = cookies.bp_session;
  if (token) {
    const tokenHashB64 = await sha256Base64(new TextEncoder().encode(token));
    // best-effort cleanup
    await env.BP_DB.prepare("DELETE FROM sessions WHERE token_hash_b64 = ?").bind(tokenHashB64).run();
  }

  const headers = new Headers();
  headers.append("Set-Cookie", clearSessionCookieHeaders(request));
  return jsonResponse({ ok: true, at: nowIso() }, { status: 200, headers });
}

