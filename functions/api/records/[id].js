import { jsonResponse, requireAuth } from "../../_utils.js";

export async function onRequestDelete(context) {
  const auth = await requireAuth(context);
  if (!auth.ok) return auth.response;

  const { env, params } = context;
  const id = String(params?.id || "").trim();
  if (!id) return jsonResponse({ error: "id 无效" }, { status: 400 });

  await env.BP_DB
    .prepare("DELETE FROM records WHERE id = ? AND username_key = ?")
    .bind(id, auth.usernameKey)
    .run();

  return jsonResponse({ ok: true, id });
}

