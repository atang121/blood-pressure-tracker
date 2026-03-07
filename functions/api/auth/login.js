import {
  jsonResponse,
  badRequest,
  normalizeUsername,
  nowIso,
  isoAfterDays,
  bytesFromBase64,
  pbkdf2HashBase64,
  timingSafeEqual,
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

    const username = String(body?.username || "").trim();
    const password = String(body?.password || "");
    if (!username || !password) return badRequest("请输入用户名和密码");

    const usernameKey = normalizeUsername(username);
    if (!usernameKey) return badRequest("用户名无效");

    if (!env.BP_DB) {
      return jsonResponse({ error: "服务器配置错误：D1 未绑定" }, { status: 500 });
    }

    const iter = 100_000; // Cloudflare Workers 不支持超过 100000
    const user = await env.BP_DB
    .prepare("SELECT username_key, display_name, pw_salt_b64, pw_hash_b64, pw_iter FROM users WHERE username_key = ?")
    .bind(usernameKey)
    .first();

  if (user) {
    const saltBytes = bytesFromBase64(user.pw_salt_b64);
    const verifyIter = Math.min(user.pw_iter || iter, 100_000);
    const pwHash = await pbkdf2HashBase64(password, saltBytes, verifyIter);
    if (!timingSafeEqual(pwHash, user.pw_hash_b64)) {
      return jsonResponse({ error: "密码错误" }, { status: 401 });
    }
  } else {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const pwHash = await pbkdf2HashBase64(password, salt, iter);
    const pwSaltB64 = btoa(String.fromCharCode(...salt));

    await env.BP_DB
      .prepare(
        "INSERT INTO users (username_key, display_name, pw_salt_b64, pw_hash_b64, pw_iter, created_at) VALUES (?, ?, ?, ?, ?, ?)"
      )
      .bind(usernameKey, username, pwSaltB64, pwHash, iter, nowIso())
      .run();
  }

  // Create session
  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = base64UrlFromBytes(tokenBytes);
  const tokenHashB64 = await sha256Base64(new TextEncoder().encode(token));

  await env.BP_DB
    .prepare("INSERT INTO sessions (token_hash_b64, username_key, expires_at, created_at) VALUES (?, ?, ?, ?)")
    .bind(tokenHashB64, usernameKey, isoAfterDays(30), nowIso())
    .run();

  const headers = new Headers();
  headers.append("Set-Cookie", setSessionCookieHeaders(token, request));

    const displayName = user?.display_name || username;
    return jsonResponse({ username: displayName }, { status: 200, headers });
  } catch (e) {
    const msg = e?.message || String(e);
    return jsonResponse({ error: `登录失败: ${msg}` }, { status: 500 });
  }
}

