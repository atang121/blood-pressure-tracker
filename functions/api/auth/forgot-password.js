import {
  jsonResponse,
  badRequest,
  normalizeEmail,
  normalizePhone,
  isEmail,
  isPhone,
  nowIso,
  isoAfterDays,
  base64UrlFromBytes,
  sha256Base64,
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

    const account = String(body?.email ?? body?.phone ?? body?.account ?? "").trim();
    if (!account) return badRequest("请输入邮箱或手机号");

    if (!env.BP_DB) {
      return jsonResponse({ error: "服务器配置错误：D1 未绑定" }, { status: 500 });
    }

    const accountKey = isEmail(account) ? normalizeEmail(account) : (isPhone(account) ? normalizePhone(account) : null);
    if (!accountKey) return badRequest("请输入有效的邮箱或手机号");

    const user = await env.BP_DB
      .prepare("SELECT username_key, display_name, email, phone FROM users WHERE username_key = ? OR email = ? OR phone = ?")
      .bind(accountKey, accountKey, accountKey)
      .first();

    if (!user) {
      return jsonResponse({ ok: true, message: "如该账号存在，将收到重置邮件" });
    }

    const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
    const token = base64UrlFromBytes(tokenBytes);
    const tokenHashB64 = await sha256Base64(new TextEncoder().encode(token));
    const expiresAt = isoAfterDays(1);

    await env.BP_DB
      .prepare("INSERT INTO reset_tokens (token_hash_b64, username_key, expires_at, created_at) VALUES (?, ?, ?, ?)")
      .bind(tokenHashB64, user.username_key, expiresAt, nowIso())
      .run();

    const baseUrl = new URL(request.url).origin;
    const resetUrl = `${baseUrl}/reset-password.html?token=${encodeURIComponent(token)}`;

    const emailTo = user.email || (isEmail(account) ? accountKey : null);
    if (emailTo && env.RESEND_API_KEY) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: "血压记录助手 <onboarding@resend.dev>",
          to: [emailTo],
          subject: "重置密码 - 血压记录助手",
          html: `
            <p>您好，</p>
            <p>您正在重置血压记录助手的密码。请点击下方链接完成重置（24 小时内有效）：</p>
            <p><a href="${resetUrl}">${resetUrl}</a></p>
            <p>如非本人操作，请忽略此邮件。</p>
          `,
        }),
      });
      if (!res.ok) {
        const err = await res.text();
        return jsonResponse({ error: "发送邮件失败，请稍后重试" }, { status: 500 });
      }
    } else if (emailTo) {
      return jsonResponse({ error: "邮件服务未配置，请联系管理员" }, { status: 503 });
    } else {
      return jsonResponse({ error: "该账号未绑定邮箱，无法通过邮箱重置。请使用注册时的邮箱登录。" }, { status: 400 });
    }

    return jsonResponse({ ok: true, message: "已向您的邮箱发送重置链接，请查收" });
  } catch (e) {
    const msg = e?.message || String(e);
    return jsonResponse({ error: `操作失败: ${msg}` }, { status: 500 });
  }
}
