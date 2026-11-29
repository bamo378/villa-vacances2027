// Worker Cloudflare : API des familles (D1) + lecture de liens. Le reste = fichiers de /public.
import { handlePreview } from "./preview.js";

const COLS = ["families", "activities", "votes", "rsvp", "comments", "expenses", "shopping", "settings", "photos", "meals", "chores", "trips", "payments", "polls", "pollvotes", "points", "challenges"];
const ID_RE = /^[A-Za-z0-9_-]{1,100}$/;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

let codeCache = { v: null, at: 0 };
async function authed(req, env) {
  if (!codeCache.v || Date.now() - codeCache.at > 60_000) {
    const row = await env.DB.prepare("SELECT v FROM config WHERE k = 'group_code'").first();
    codeCache = { v: row ? String(row.v).toLowerCase().trim() : null, at: Date.now() };
  }
  const given = (req.headers.get("x-group-code") || new URL(req.url).searchParams.get("c") || "").replace(/\s+/g, "").toLowerCase();
  return !!codeCache.v && given === codeCache.v;
}

async function handleData(req, env) {
  const url = new URL(req.url);
  if (req.method === "GET") {
    const ver = await env.DB.prepare("SELECT v FROM meta WHERE k = 'version'").first();
    const v = ver ? ver.v : 0;
    if (url.searchParams.get("v") === String(v)) return json({ same: true, v });
    const { results } = await env.DB.prepare("SELECT col, data FROM items").all();
    const state = Object.fromEntries(COLS.map((c) => [c, []]));
    for (const r of results) {
      if (!state[r.col]) continue;
      try { state[r.col].push(JSON.parse(r.data)); } catch {}
    }
    state.v = v;
    return json(state);
  }
  if (req.method === "PUT" || req.method === "POST") {
    let body;
    try { body = await req.json(); } catch { return json({ error: "JSON invalide" }, 400); }
    const { col, item } = body || {};
    if (!COLS.includes(col) || !item || !ID_RE.test(String(item.id || ""))) return json({ error: "Requête invalide" }, 400);
    item.updatedAt = Date.now();
    const raw = JSON.stringify(item);
    if (raw.length > 60000) return json({ error: "Élément trop grand" }, 413);
    await env.DB.batch([
      env.DB.prepare("INSERT OR REPLACE INTO items (col, id, data, updated) VALUES (?1, ?2, ?3, ?4)").bind(col, item.id, raw, item.updatedAt),
      env.DB.prepare("UPDATE meta SET v = v + 1 WHERE k = 'version'"),
    ]);
    return json({ ok: true, item });
  }
  if (req.method === "DELETE") {
    const col = url.searchParams.get("col");
    const id = url.searchParams.get("id");
    if (!COLS.includes(col) || !ID_RE.test(String(id || ""))) return json({ error: "Requête invalide" }, 400);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM items WHERE col = ?1 AND id = ?2").bind(col, id),
      env.DB.prepare("UPDATE meta SET v = v + 1 WHERE k = 'version'"),
    ]);
    return json({ ok: true });
  }
  return json({ error: "Méthode non gérée" }, 405);
}

async function handlePhoto(req, env) {
  const url = new URL(req.url);
  if (req.method === "GET") {
    const id = url.searchParams.get("id");
    if (!ID_RE.test(String(id || ""))) return json({ error: "Requête invalide" }, 400);
    const col = url.searchParams.get("size") === "thumb" ? "thumb" : "full";
    const row = await env.DB.prepare(`SELECT ${col} AS d FROM photos WHERE id = ?1`).bind(id).first();
    if (!row) return json({ error: "Introuvable" }, 404);
    const m = String(row.d).match(/^data:(image\/[a-z]+);base64,(.*)$/);
    if (!m) return json({ error: "Format" }, 500);
    const bin = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
    return new Response(bin, { headers: { "content-type": m[1], "cache-control": "private, max-age=31536000, immutable" } });
  }
  if (req.method === "POST") {
    let body;
    try { body = await req.json(); } catch { return json({ error: "JSON invalide" }, 400); }
    const { meta, full, thumb } = body || {};
    if (!meta || !ID_RE.test(String(meta.id || "")) || !/^data:image\//.test(full || "") || !/^data:image\//.test(thumb || ""))
      return json({ error: "Requête invalide" }, 400);
    if (full.length > 1_500_000 || thumb.length > 200_000) return json({ error: "Photo trop lourde" }, 413);
    meta.updatedAt = Date.now();
    await env.DB.batch([
      env.DB.prepare("INSERT OR REPLACE INTO photos (id, full, thumb, created) VALUES (?1, ?2, ?3, ?4)").bind(meta.id, full, thumb, meta.updatedAt),
      env.DB.prepare("INSERT OR REPLACE INTO items (col, id, data, updated) VALUES ('photos', ?1, ?2, ?3)").bind(meta.id, JSON.stringify(meta), meta.updatedAt),
      env.DB.prepare("UPDATE meta SET v = v + 1 WHERE k = 'version'"),
    ]);
    return json({ ok: true, item: meta });
  }
  if (req.method === "DELETE") {
    const id = url.searchParams.get("id");
    if (!ID_RE.test(String(id || ""))) return json({ error: "Requête invalide" }, 400);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM photos WHERE id = ?1").bind(id),
      env.DB.prepare("DELETE FROM items WHERE col = 'photos' AND id = ?1").bind(id),
      env.DB.prepare("UPDATE meta SET v = v + 1 WHERE k = 'version'"),
    ]);
    return json({ ok: true });
  }
  return json({ error: "Méthode non gérée" }, 405);
}

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (pathname.startsWith("/api/")) {
      try {
        if (!(await authed(req, env))) return json({ error: "Code de groupe incorrect" }, 401);
        if (pathname === "/api/data") return await handleData(req, env);
        if (pathname === "/api/photo") return await handlePhoto(req, env);
        if (pathname === "/api/preview") return await handlePreview(req, json);
        return json({ error: "Introuvable" }, 404);
      } catch (e) {
        console.error(e);
        return json({ error: "Erreur serveur" }, 500);
      }
    }
    return env.ASSETS.fetch(req);
  },
};
