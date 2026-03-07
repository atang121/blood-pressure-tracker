import {
  jsonResponse,
  badRequest,
  normalizeUsername,
  normalizeEmail,
  normalizePhone,
  isEmail,
  isPhone,
  nowIso,
  isoAfterDays,
  bytesFromBase64,
  pbkdf2HashBase64,
  timingSafeEqual,
  base64UrlFromBytes,
  sha256Base64,
  setSessionCookieHeaders,
} from "../../_utils.js";

function resolveAccountKey(account) {
  const s = String(account || "").trim();
  if (isEmail(s)) return { key: normalizeEmail(s), type: "email" };
  if (isPhone(s)) return { key: normalizePhone(s), type: "phone" };
  return { key: normalizeUsername(s), type: "username" };
}

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return badRequest("请求格式错误");
    }

    const account = String(body?.account ?? body?.username ?? body?.email ?? body?.phone ?? "").trim();
    const password = String(body?.password || "");
    if (!account || !password) return badRequest("请输入手机号/邮箱/用户名和密码");

    const { key: accountKey, type } = resolveAccountKey(account);
    if (!accountKey) return badRequest("请输入有效的手机号或邮箱");

    if (!env.BP_DB) {
      return jsonResponse({ error: "服务器配置错误：D1 未绑定" }, { status: 500 });
    }

    const iter = 100_000;
    let user = await env.BP_DB
      .prepare(
        "SELECT username_key, display_name, pw_salt_b64, pw_hash_b64, pw_iter, email, phone FROM users WHERE username_key = ? OR email = ? OR phone = ?"
      )
      .bind(accountKey, accountKey, accountKey)
      .first();

    if (user) {
      const saltBytes = bytesFromBase64(user.pw_salt_b64);
      const verifyIter = Math.min(user.pw_iter || iter, 100_000);
      const pwHash = await pbkdf2HashBase64(password, saltBytes, verifyIter);
      if (!timingSafeEqual(pwHash, user.pw_hash_b64)) {
        return jsonResponse({ error: "密码错误" }, { status: 401 });
      }
    } else {
      // 新用户注册：必须提供邮箱或手机号
      if (type === "username") {
        return badRequest("注册请使用手机号或邮箱");
      }
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const pwHash = await pbkdf2HashBase64(password, salt, iter);
      const pwSaltB64 = btoa(String.fromCharCode(...salt));
      const emailVal = type === "email" ? accountKey : null;
      const phoneVal = type === "phone" ? accountKey : null;
      const displayName = type === "email" ? accountKey : (type === "phone" ? accountKey.replace(/(\d{3})\d{4}(\d{4})/, "$1****$2") : accountKey);

      await env.BP_DB
        .prepare(
          "INSERT INTO users (username_key, display_name, pw_salt_b64, pw_hash_b64, pw_iter, email, phone, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        )
        .bind(accountKey, displayName, pwSaltB64, pwHash, iter, emailVal, phoneVal, nowIso())
        .run();
      user = { display_name: displayName, username_key: accountKey };
    }

    const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
    const token = base64UrlFromBytes(tokenBytes);
    const tokenHashB64 = await sha256Base64(new TextEncoder().encode(token));

    await env.BP_DB
      .prepare("INSERT INTO sessions (token_hash_b64, username_key, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .bind(tokenHashB64, user.username_key, isoAfterDays(30), nowIso())
      .run();

    const headers = new Headers();
    headers.append("Set-Cookie", setSessionCookieHeaders(token, request));

    const displayName = user.display_name || accountKey;
    return jsonResponse({ username: displayName }, { status: 200, headers });
  } catch (e) {
    const msg = e?.message || String(e);
    return jsonResponse({ error: `登录失败: ${msg}` }, { status: 500 });
  }
}
