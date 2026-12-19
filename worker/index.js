import { handleClub } from "./club.js";
import { handleReceipt } from "./receipt.js";
import { handleProof } from "./proof.js";
import { handleMenuList } from "./menu.js";
import { handleAsk } from "./ask.js";
// Worker Cloudflare : API des familles (D1) + lecture de liens. Le reste = fichiers de /public.
import { handlePreview } from "./preview.js";
import { handlePush, scheduled, broadcast } from "./push.js";

// Notifications pour l'organisateur (admin) : inscriptions et ajouts
function adminMessage(col, item, old, who) {
  const w = who || "Quelqu'un";
  if (col === "families") {
    if (!old) return { title: "👨‍👩‍👧 Nouvelle famille inscrite", body: `${item.name} (${(item.members || []).length} membre(s)) : ${(item.members || []).map((m) => m.name).join(", ")}` };
    const before = new Set((old.members || []).map((m) => m.id));
    const added = (item.members || []).filter((m) => !before.has(m.id));
    if (added.length) return { title: `➕ ${item.name}`, body: `${added.map((m) => m.name).join(", ")} ajouté(s) par ${w}` };
    return null;
  }
  if (old) return null;
  if (col === "activities" && item.visibility !== "private") return { title: item.kind === "resto" ? "🍽️ Nouveau resto proposé" : "🎯 Nouvelle activité proposée", body: `${w} : ${item.title}` };
  if (col === "expenses") return { title: "💶 Nouvelle dépense", body: `${w} : ${item.label} (${item.amount} ${item.currency || ""})` };
  if (col === "payments") return { title: "💳 Paiement villa noté", body: `${w} : ${item.amount}` };
  if (col === "messages") return { title: `💬 ${w}`, body: item.text };
  if (col === "polls") return { title: "📊 Nouveau sondage", body: `${w} : ${item.question}` };
  if (col === "bets") return { title: "🔮 Nouveau pronostic", body: `${w} : ${item.question}` };
  if (col === "trips") return { title: "🚗 Trajet renseigné", body: `${w} a ajouté son départ` };
  return null;
}

const COLS = ["families", "activities", "votes", "rsvp", "comments", "expenses", "shopping", "settings", "photos", "meals", "chores", "trips", "payments", "polls", "pollvotes", "points", "challenges", "messages", "bets", "betanswers", "famitems", "rounds", "roundorders", "locs", "reports", "spont", "spontjoin", "settles", "menus", "dinnerin"];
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

async function isAdmin(req, env) {
  const row = await env.DB.prepare("SELECT v FROM config WHERE k = 'admin_code'").first();
  const given = (req.headers.get("x-admin-code") || "").trim();
  return !!row && !!given && given === String(row.v);
}
const ADMIN_ONLY_DELETE = ["families", "payments"];

async function handleData(req, env, ctx) {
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
    if (col === "settings") {
      const cur = await env.DB.prepare("SELECT data FROM items WHERE col = 'settings' AND id = ?1").bind(item.id).first();
      const old = cur ? JSON.parse(cur.data) : {};
      const changed = ["villaPrice", "villaCur", "villaSplit", "appLive"].some((k) => (old[k] ?? null) !== (item[k] ?? null));
      if (changed && !(await isAdmin(req, env))) return json({ error: "Réservé à l'admin" }, 403);
    }
    item.updatedAt = Date.now();
    const raw = JSON.stringify(item);
    if (raw.length > 60000) return json({ error: "Élément trop grand" }, 413);
    const watched = ["families", "activities", "expenses", "payments", "messages", "polls", "bets", "trips"];
    if (watched.includes(col) && !(await isAdmin(req, env))) {
      const prev = await env.DB.prepare("SELECT data FROM items WHERE col = ?1 AND id = ?2").bind(col, item.id).first();
      let who = ""; try { who = decodeURIComponent(req.headers.get("x-who") || ""); } catch {}
      const msg = adminMessage(col, item, prev ? JSON.parse(prev.data) : null, who);
      if (msg) ctx.waitUntil(broadcast(env, msg, null, true));
    }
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
    if (ADMIN_ONLY_DELETE.includes(col) && !(await isAdmin(req, env))) return json({ error: "Réservé à l'admin" }, 403);
    await env.DB.batch([
      env.DB.prepare("INSERT OR REPLACE INTO trash (col, id, data, deleted, by) SELECT col, id, data, ?3, ?4 FROM items WHERE col = ?1 AND id = ?2").bind(col, id, Date.now(), url.searchParams.get("by") || null),
      env.DB.prepare("DELETE FROM items WHERE col = ?1 AND id = ?2").bind(col, id),
      env.DB.prepare("UPDATE meta SET v = v + 1 WHERE k = 'version'"),
    ]);
    return json({ ok: true });
  }
  return json({ error: "Méthode non gérée" }, 405);
}

async function handleTrash(req, env) {
  const url = new URL(req.url);
  if (req.method === "GET") {
    const { results } = await env.DB.prepare("SELECT col, id, data, deleted, by FROM trash WHERE col NOT IN ('votes','rsvp','pollvotes') ORDER BY deleted DESC LIMIT 80").all();
    return json(results.map((r) => ({ col: r.col, id: r.id, deleted: r.deleted, by: r.by, item: JSON.parse(r.data) })));
  }
  if (req.method === "POST") {
    const { col, id } = await req.json();
    if (!COLS.includes(col) || !ID_RE.test(String(id || ""))) return json({ error: "Requête invalide" }, 400);
    await env.DB.batch([
      env.DB.prepare("INSERT OR REPLACE INTO items (col, id, data, updated) SELECT col, id, data, ?3 FROM trash WHERE col = ?1 AND id = ?2").bind(col, id, Date.now()),
      env.DB.prepare("DELETE FROM trash WHERE col = ?1 AND id = ?2").bind(col, id),
      env.DB.prepare("UPDATE meta SET v = v + 1 WHERE k = 'version'"),
    ]);
    return json({ ok: true });
  }
  return json({ error: "Méthode non gérée" }, 405);
}

async function handlePhoto(req, env, ctx) {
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
    if (meta.album !== "receipt" && meta.album !== "logo" && meta.album !== "proof" && !(await isAdmin(req, env))) { let who = ""; try { who = decodeURIComponent(req.headers.get("x-who") || ""); } catch {} ctx.waitUntil(broadcast(env, { title: "📸 Nouvelle photo", body: `${who || "Quelqu'un"} a ajouté une photo (${meta.album === "villa" ? "villa" : "album souvenirs"})` }, null, true)); }
    return json({ ok: true, item: meta });
  }
  if (req.method === "DELETE") {
    const id = url.searchParams.get("id");
    if (!ID_RE.test(String(id || ""))) return json({ error: "Requête invalide" }, 400);
    await env.DB.batch([
      env.DB.prepare("INSERT OR REPLACE INTO trash (col, id, data, deleted, by) SELECT col, id, data, ?2, NULL FROM items WHERE col = 'photos' AND id = ?1").bind(id, Date.now()),
      env.DB.prepare("DELETE FROM items WHERE col = 'photos' AND id = ?1").bind(id),
      env.DB.prepare("UPDATE meta SET v = v + 1 WHERE k = 'version'"),
    ]);
    return json({ ok: true });
  }
  return json({ error: "Méthode non gérée" }, 405);
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url), { pathname } = url;
    if (pathname === "/m.webmanifest") {
      // Manifeste personnalisé : l'icône installée s'ouvre avec le code et la famille
      const q = new URLSearchParams();
      for (const k of ["c", "f", "p"]) { const v = (url.searchParams.get(k) || "").replace(/[^\w-]/g, "").slice(0, 60); if (v) q.set(k, v); }
      q.set("boot", "1");
      const m = await (await env.ASSETS.fetch(new Request(new URL("/manifest.webmanifest", url)))).json();
      return new Response(JSON.stringify({ ...m, id: "/", start_url: "/?" + q }), { headers: { "content-type": "application/manifest+json", "cache-control": "no-store" } });
    }
    if (pathname.startsWith("/api/")) {
      try {
        // Le service worker lit la notification sans code de groupe : l'adresse d'abonnement (secrète) suffit
        if ((pathname === "/api/push/latest" || pathname === "/api/push/ack") && url.searchParams.get("endpoint")) return await handlePush(req, env, json, ctx, isAdmin);
        if (!(await authed(req, env))) return json({ error: "Code de groupe incorrect" }, 401);
        if (pathname === "/api/data") return await handleData(req, env, ctx);
        if (pathname === "/api/photo") return await handlePhoto(req, env, ctx);
        if (pathname === "/api/receipt" && req.method === "POST") return await handleReceipt(req, env, json);
        if (pathname === "/api/proof" && req.method === "POST") return await handleProof(req, env, json);
        if (pathname === "/api/menu-list" && req.method === "POST") return await handleMenuList(req, env, json);
        if (pathname === "/api/ask" && req.method === "POST") return await handleAsk(req, env, json);
        if (pathname === "/api/trash") return await handleTrash(req, env);
        if (pathname === "/api/admin/check") return json({ admin: await isAdmin(req, env) });
        if (pathname.startsWith("/api/push/")) return await handlePush(req, env, json, ctx, isAdmin);
        if (pathname === "/api/preview") return await handlePreview(req, json, env);
        if (pathname === "/api/club" || pathname === "/api/club/admin") return await handleClub(req, env, json, ctx, isAdmin);
        if (pathname === "/api/sim") {
          // Version d'essai partagée au sein d'une famille (jamais visible par les autres familles)
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS sim_items (fam TEXT, col TEXT, id TEXT, data TEXT, at INTEGER, PRIMARY KEY (fam, col, id))").run();
          const fam = String(url.searchParams.get("fam") || "").slice(0, 40);
          if (!/^[\w-]+$/.test(fam)) return json({ error: "Famille invalide" }, 400);
          const rk = "simreset_" + fam;
          if (req.method === "GET") {
            const since = Number(url.searchParams.get("since")) || 0, now = Date.now();
            const reset = Number((await env.DB.prepare("SELECT v FROM config WHERE k = ?1").bind(rk).first())?.v || 0);
            const rows = (await env.DB.prepare("SELECT col, id, data FROM sim_items WHERE fam = ?1 AND at > ?2").bind(fam, since).all()).results;
            return json({ now, reset, items: rows.map((r) => ({ col: r.col, id: r.id, data: r.data == null ? null : JSON.parse(r.data) })) });
          }
          if (req.method === "PUT") {
            const b = await req.json();
            if (!COLS.includes(b.col) || !ID_RE.test(String(b.id || ""))) return json({ error: "Requête invalide" }, 400);
            const data = b.item == null ? null : JSON.stringify(b.item);
            if (data && data.length > 100000) return json({ error: "Trop gros" }, 413);
            await env.DB.prepare("INSERT OR REPLACE INTO sim_items (fam, col, id, data, at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(fam, b.col, String(b.id), data, Date.now()).run();
            return json({ ok: true });
          }
          if (req.method === "DELETE") {
            const at = Date.now();
            await env.DB.prepare("DELETE FROM sim_items WHERE fam = ?1").bind(fam).run();
            await env.DB.prepare("INSERT OR REPLACE INTO config (k, v) VALUES (?1, ?2)").bind(rk, String(at)).run();
            return json({ ok: true, at });
          }
        }
        if (pathname === "/api/fx") return json((await refreshFx(env, false)) || { rate: null });
        if (pathname === "/api/maps") {
          // Clé Google Maps servie avec un plafond journalier (300 chargements de carte/jour) : au-delà, l'appli repasse sur la carte gratuite
          const key = (await env.DB.prepare("SELECT v FROM config WHERE k = 'gmaps_key'").first())?.v;
          if (!key) return json({ key: null });
          const day = new Date().toISOString().slice(0, 10), ck = "gmaps_n_" + day;
          const n = Number((await env.DB.prepare("SELECT v FROM config WHERE k = ?1").bind(ck).first())?.v || 0);
          if (n >= 300) return json({ key: null, capped: true });
          await env.DB.prepare("INSERT OR REPLACE INTO config (k, v) VALUES (?1, ?2)").bind(ck, String(n + 1)).run();
          return json({ key, n: n + 1 });
        }
        if (pathname === "/api/parkings") {
          const lat = Number(url.searchParams.get("lat")), lon = Number(url.searchParams.get("lon"));
          if (!Number.isFinite(lat) || !Number.isFinite(lon)) return json({ list: [] });
          const key = new Request(`https://cache.local/parkings/${lat.toFixed(4)},${lon.toFixed(4)}`);
          const hit = await caches.default.match(key); if (hit) return hit;
          let list = [];
          try {
            const q = `[out:json][timeout:12];nwr["amenity"="parking"]["access"!="private"](around:700,${lat},${lon});out center tags 30;`;
            const r = await fetch("https://overpass-api.de/api/interpreter", { method: "POST", body: "data=" + encodeURIComponent(q), headers: { "content-type": "application/x-www-form-urlencoded", "User-Agent": "vacances-mougins-2027/1.0" } });
            const d = await r.json();
            const R = 6371000, rad = Math.PI / 180;
            list = (d.elements || []).map((e) => { const la = e.lat ?? e.center?.lat, lo = e.lon ?? e.center?.lon; if (la == null) return null; const t = e.tags || {};
              const x = Math.sin((la - lat) * rad / 2) ** 2 + Math.cos(lat * rad) * Math.cos(la * rad) * Math.sin((lo - lon) * rad / 2) ** 2, dist = 2 * R * Math.asin(Math.sqrt(x));
              return { name: t.name || (t.parking === "underground" ? "Parking souterrain" : t.parking === "multi-storey" ? "Parking à étages" : ""), lat: la, lon: lo, fee: t.fee || null, capacity: Number(t.capacity) || null, covered: ["underground", "multi-storey"].includes(t.parking), dist, walk: Math.max(1, Math.round(dist / 75)) }; })
              .filter(Boolean).filter((p) => p.capacity == null || p.capacity >= 10 || p.name).sort((a2, b2) => (b2.name ? 1 : 0) - (a2.name ? 1 : 0) || a2.dist - b2.dist).slice(0, 4).sort((a2, b2) => a2.dist - b2.dist);
          } catch {}
          const res = json({ list }); if (list.length) { const c = new Response(res.clone().body, res); c.headers.set("cache-control", "public, max-age=604800"); ctx.waitUntil(caches.default.put(key, c)); }
          return res;
        }
        if (pathname === "/api/seen" && req.method === "POST") {
          const b = await req.json();
          if (!b.person) return json({ ok: false });
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS seen (person TEXT PRIMARY KEY, fam TEXT, standalone INTEGER, os TEXT, notif TEXT, at INTEGER)").run();
          // Compteur de connexions : une nouvelle connexion = appli ouverte après 30 min sans activité
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS visits (person TEXT, fam TEXT, day TEXT, n INTEGER, secs INTEGER DEFAULT 0, PRIMARY KEY (person, day))").run();
          const prev = await env.DB.prepare("SELECT at FROM seen WHERE person = ?1").bind(String(b.person)).first();
          const day0 = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
          // Temps passé : l'appli envoie un « battement » par minute tant qu'elle est ouverte à l'écran
          const secs = Math.max(0, Math.min(120, Math.round(Number(b.secs) || 0)));
          if (secs) await env.DB.prepare("INSERT INTO visits (person, fam, day, n, secs) VALUES (?1, ?2, ?3, 0, ?4) ON CONFLICT(person, day) DO UPDATE SET secs = COALESCE(secs, 0) + ?4").bind(String(b.person), String(b.fam || ""), day0, secs).run();
          const known = await env.DB.prepare("SELECT 1 FROM visits WHERE person = ?1 LIMIT 1").bind(String(b.person)).first();
          if (!prev || !known || Date.now() - (prev.at || 0) > 30 * 60000) {
            const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
            await env.DB.prepare("INSERT INTO visits (person, fam, day, n) VALUES (?1, ?2, ?3, 1) ON CONFLICT(person, day) DO UPDATE SET n = n + 1").bind(String(b.person), String(b.fam || ""), day).run();
          }
          await env.DB.prepare("INSERT OR REPLACE INTO seen (person, fam, standalone, os, notif, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)").bind(String(b.person), String(b.fam || ""), b.standalone ? 1 : 0, String(b.os || "").slice(0, 20), String(b.notif || "").slice(0, 20), Date.now()).run();
          // Demande au téléphone de refaire le test des notifications (posé par l'admin, retiré dès qu'une notification s'affiche)
          const rt = await env.DB.prepare("SELECT v FROM config WHERE k = 'notif_retest'").first();
          return json({ ok: true, retest: rt ? JSON.parse(rt.v).includes(String(b.person)) : false });
        }
        if (pathname === "/api/admin/status") {
          if (!(await isAdmin(req, env))) return json({ error: "Réservé à l'admin" }, 403);
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS seen (person TEXT PRIMARY KEY, fam TEXT, standalone INTEGER, os TEXT, notif TEXT, at INTEGER)").run();
          const seen = (await env.DB.prepare("SELECT person, fam, standalone, os, notif, at FROM seen").all()).results;
          const subs = (await env.DB.prepare("SELECT fam, person, admin, created, status, substr(endpoint, 9, 30) AS host FROM push_subs").all()).results;
          await env.DB.prepare("CREATE TABLE IF NOT EXISTS visits (person TEXT, fam TEXT, day TEXT, n INTEGER, secs INTEGER DEFAULT 0, PRIMARY KEY (person, day))").run();
          const visits = (await env.DB.prepare("SELECT person, fam, day, n, COALESCE(secs, 0) AS secs FROM visits").all()).results;
          return json({ seen, subs, visits });
        }
        return json({ error: "Introuvable" }, 404);
      } catch (e) {
        console.error(e);
        return json({ error: "Erreur serveur" }, 500);
      }
    }
    return env.ASSETS.fetch(req);
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(scheduled(env, event.cron));
    if (event.cron === "30 5 * * *") ctx.waitUntil(refreshFx(env, true)); // taux du jour, chaque matin
  },
};

// Taux EUR → CHF du jour (BCE via Frankfurter, secours ExchangeRate-API) : rafraîchi chaque matin par le cron,
// et à la demande s'il date d'un autre jour ou de plus de 6 h
async function refreshFx(env, force) {
  const row = await env.DB.prepare("SELECT v FROM config WHERE k = 'fx'").first();
  let fx = row ? JSON.parse(row.v) : null;
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
  const stale = !fx || Date.now() - fx.at > 6 * 3600000 || new Date(fx.at).toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" }) !== today;
  if (!force && !stale) return fx;
  const tries = [["https://api.frankfurter.dev/v1/latest?base=EUR&symbols=CHF", (d) => [d.rates?.CHF, d.date]], ["https://open.er-api.com/v6/latest/EUR", (d) => [d.rates?.CHF, d.time_last_update_utc ? new Date(d.time_last_update_utc).toISOString().slice(0, 10) : null]]];
  for (const [u, pick] of tries) {
    try {
      const r = await fetch(u, { cf: { cacheTtl: 0 } }); if (!r.ok) continue;
      const [rate, date] = pick(await r.json());
      if (rate > 0.5 && rate < 2) { fx = { rate, date, src: u.includes("frankfurter") ? "BCE" : "ExchangeRate-API", at: Date.now() }; await env.DB.prepare("INSERT OR REPLACE INTO config (k, v) VALUES ('fx', ?1)").bind(JSON.stringify(fx)).run(); break; }
    } catch {}
  }
  return fx;
}
