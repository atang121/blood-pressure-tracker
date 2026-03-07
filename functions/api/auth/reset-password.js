import {
  jsonResponse,
  badRequest,
  nowIso,
  isoAfterDays,
  pbkdf2HashBase64,
  base64UrlFromBytes,
  sha256Base64,
  setSessionCookieHeaders,
} from "../../_utils.js";

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return badRequest("请求格式错误");
    }

    const token = String(body?.token ?? "").trim();
    const newPassword = String(body?.password ?? body?.newPassword ?? "");

    if (!token || !newPassword) return badRequest("请提供重置令牌和新密码");
    if (newPassword.length < 6) return badRequest("密码至少 6 位");

    if (!env.BP_DB) {
      return jsonResponse({ error: "服务器配置错误：D1 未绑定" }, { status: 500 });
    }

    const tokenHashB64 = await sha256Base64(new TextEncoder().encode(token));
    const row = await env.BP_DB
      .prepare("SELECT username_key FROM reset_tokens WHERE token_hash_b64 = ? AND expires_at > ?")
      .bind(tokenHashB64, nowIso())
      .first();

    if (!row) {
      return jsonResponse({ error: "链接已失效或已使用，请重新申请重置" }, { status: 400 });
    }

    const iter = 100_000;
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const pwHash = await pbkdf2HashBase64(newPassword, salt, iter);
    const pwSaltB64 = btoa(String.fromCharCode(...salt));

    await env.BP_DB
      .prepare("UPDATE users SET pw_salt_b64 = ?, pw_hash_b64 = ?, pw_iter = ? WHERE username_key = ?")
      .bind(pwSaltB64, pwHash, iter, row.username_key)
      .run();

    await env.BP_DB
      .prepare("DELETE FROM reset_tokens WHERE token_hash_b64 = ?")
      .bind(tokenHashB64)
      .run();

    const user = await env.BP_DB
      .prepare("SELECT display_name FROM users WHERE username_key = ?")
      .bind(row.username_key)
      .first();

    const sessionToken = base64UrlFromBytes(crypto.getRandomValues(new Uint8Array(32)));
    const sessionHash = await sha256Base64(new TextEncoder().encode(sessionToken));
    await env.BP_DB
      .prepare("INSERT INTO sessions (token_hash_b64, username_key, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .bind(sessionHash, row.username_key, isoAfterDays(30), nowIso())
      .run();

    const headers = new Headers();
    headers.append("Set-Cookie", setSessionCookieHeaders(sessionToken, request));

    return jsonResponse(
      { ok: true, username: user?.display_name || row.username_key, message: "密码已重置，即将跳转" },
      { status: 200, headers }
    );
  } catch (e) {
    const msg = e?.message || String(e);
    return jsonResponse({ error: `重置失败: ${msg}` }, { status: 500 });
  }
}
