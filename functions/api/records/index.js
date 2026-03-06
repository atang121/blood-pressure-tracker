import { badRequest, jsonResponse, nowIso, normalizeUsername, requireAuth } from "../../_utils.js";

function clampInt(n, min, max) {
  const x = Number(n);
  if (!Number.isFinite(x)) return null;
  const i = Math.trunc(x);
  if (i < min || i > max) return null;
  return i;
}

function normalizeMedication(v) {
  return v === "yes" ? "yes" : "no";
}

export async function onRequestGet(context) {
  const auth = await requireAuth(context);
  if (!auth.ok) return auth.response;

  const { request, env } = context;
  const url = new URL(request.url);
  const limitParam = url.searchParams.get("limit");
  const limit = limitParam ? Math.min(Math.max(parseInt(limitParam, 10) || 0, 1), 1000) : 1000;

  const user = await env.BP_DB
    .prepare("SELECT display_name FROM users WHERE username_key = ?")
    .bind(auth.usernameKey)
    .first();

  const rows = await env.BP_DB
    .prepare(
      "SELECT id, datetime, systolic, diastolic, pulse, medication, hours_after AS hoursAfter, notes FROM records WHERE username_key = ? ORDER BY datetime DESC LIMIT ?"
    )
    .bind(auth.usernameKey, limit)
    .all();

  return jsonResponse({
    username: user?.display_name || auth.usernameKey,
    records: rows.results || [],
  });
}

export async function onRequestPost(context) {
  const auth = await requireAuth(context);
  if (!auth.ok) return auth.response;

  const { request, env } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    return badRequest("请求格式错误");
  }

  const datetime = String(body?.datetime || "").trim();
  if (!datetime) return badRequest("测量时间不能为空");

  const systolic = clampInt(body?.systolic, 60, 250);
  const diastolic = clampInt(body?.diastolic, 40, 150);
  const pulse = clampInt(body?.pulse, 40, 200);
  if (systolic == null || diastolic == null || pulse == null) {
    return badRequest("收缩压/舒张压/脉搏数值无效");
  }

  const medication = normalizeMedication(String(body?.medication || "no"));
  const hoursAfter = body?.hoursAfter == null || body?.hoursAfter === ""
    ? null
    : Number(body?.hoursAfter);
  const hoursAfterValue = Number.isFinite(hoursAfter) ? hoursAfter : null;

  const notes = body?.notes == null ? "" : String(body?.notes);

  // Allow import to preserve IDs; normal create generates UUID to avoid collisions across devices.
  let id = body?.id ? String(body.id) : "";
  if (id) {
    id = id.trim();
    if (id.length < 8 || id.length > 128) id = "";
  }
  if (!id) id = crypto.randomUUID();

  const createdAt = nowIso();
  const res = await env.BP_DB
    .prepare(
      "INSERT OR IGNORE INTO records (id, username_key, datetime, systolic, diastolic, pulse, medication, hours_after, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    )
    .bind(id, auth.usernameKey, datetime, systolic, diastolic, pulse, medication, hoursAfterValue, notes, createdAt)
    .run();

  if (res.meta && res.meta.changes === 0) {
    return jsonResponse({ ok: true, skipped: true, id }, { status: 200 });
  }

  return jsonResponse(
    {
      ok: true,
      record: {
        id,
        datetime,
        systolic,
        diastolic,
        pulse,
        medication,
        hoursAfter: hoursAfterValue,
        notes,
      },
    },
    { status: 201 }
  );
}

export async function onRequestDelete(context) {
  const auth = await requireAuth(context);
  if (!auth.ok) return auth.response;

  const { request, env } = context;
  const url = new URL(request.url);
  const all = url.searchParams.get("all") === "1" || url.searchParams.get("all") === "true";
  const from = url.searchParams.get("from"); // YYYY-MM-DD
  const to = url.searchParams.get("to");   // YYYY-MM-DD

  let res;
  if (all) {
    res = await env.BP_DB
      .prepare("DELETE FROM records WHERE username_key = ?")
      .bind(auth.usernameKey)
      .run();
  } else if (from && to) {
    const fromIso = from + "T00:00:00";
    const toIso = to + "T23:59:59.999";
    res = await env.BP_DB
      .prepare("DELETE FROM records WHERE username_key = ? AND datetime >= ? AND datetime <= ?")
      .bind(auth.usernameKey, fromIso, toIso)
      .run();
  } else if (from) {
    const fromIso = from + "T00:00:00";
    res = await env.BP_DB
      .prepare("DELETE FROM records WHERE username_key = ? AND datetime >= ?")
      .bind(auth.usernameKey, fromIso)
      .run();
  } else if (to) {
    const toIso = to + "T23:59:59.999";
    res = await env.BP_DB
      .prepare("DELETE FROM records WHERE username_key = ? AND datetime <= ?")
      .bind(auth.usernameKey, toIso)
      .run();
  } else {
    return badRequest("请提供 all=1 或 from/to 日期参数");
  }

  const deleted = res?.meta?.changes ?? 0;
  return jsonResponse({ ok: true, deleted });
}

