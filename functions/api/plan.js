// 行程同步 API（Cloudflare Pages Function + KV「PLAN」）
// GET  /api/plan  → 取得雲端行程修改
// PUT  /api/plan  → 上傳修改（每個單位比時間，新的贏）
// 需要 header x-family-code（家庭密碼）。第一次上傳的密碼會被記住，之後只接受同一組。
const enc = new TextEncoder();
const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode("sanin-trip:" + s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

async function auth(ctx) {
  const code = (ctx.request.headers.get("x-family-code") || "").trim();
  if (code.length < 6) return { ok: false };
  const h = await sha(code);
  const cur = await ctx.env.PLAN.get("auth");
  if (!cur) return { ok: true, claim: h };
  return { ok: cur === h };
}

export async function onRequestGet(ctx) {
  if (!ctx.env.PLAN) return json({ error: "KV not bound" }, 500);
  const a = await auth(ctx);
  if (!a.ok) return json({ error: "bad code" }, 401);
  if (a.claim) return json({ units: {}, fresh: true });
  const d = await ctx.env.PLAN.get("plan", { type: "json" });
  return json(d || { units: {} });
}

export async function onRequestPut(ctx) {
  if (!ctx.env.PLAN) return json({ error: "KV not bound" }, 500);
  const a = await auth(ctx);
  if (!a.ok) return json({ error: "bad code" }, 401);
  const raw = await ctx.request.text();
  if (raw.length > 1500000) return json({ error: "too big" }, 413);
  let body;
  try { body = JSON.parse(raw); } catch (e) { return json({ error: "bad json" }, 400); }
  if (a.claim) await ctx.env.PLAN.put("auth", a.claim);
  const cur = (await ctx.env.PLAN.get("plan", { type: "json" })) || { units: {} };
  const units = { ...cur.units };
  Object.entries(body.units || {}).forEach(([k, u]) => {
    if (!/^[a-z]+(:[a-z0-9_-]+)?$/i.test(k) || !u || typeof u.t !== "number") return;
    if (k === "exp") { // 記帳：聯集合併，刪除墓碑優先
      const cur = (units.exp && units.exp.v) || { records: {}, deleted: {} };
      const inc = u.v || {};
      const deleted = { ...(cur.deleted || {}), ...(inc.deleted || {}) };
      const records = {};
      [cur.records || {}, inc.records || {}].forEach((src) => Object.entries(src).forEach(([rk, rv]) => { if (!deleted[rk]) records[rk] = rv; }));
      units.exp = { t: Math.max(u.t, (units.exp && units.exp.t) || 0), v: { records, deleted }, by: String(u.by || "").slice(0, 20) };
      return;
    }
    if (!units[k] || u.t > units[k].t) units[k] = { t: u.t, v: u.v === undefined ? null : u.v, by: String(u.by || "").slice(0, 20) };
  });
  const out = { units, at: Date.now() };
  await ctx.env.PLAN.put("plan", JSON.stringify(out));
  return json(out);
}
