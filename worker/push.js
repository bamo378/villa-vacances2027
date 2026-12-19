// Notifications Web Push sans contenu chiffré : le téléphone reçoit un "réveil",
// puis le service worker va chercher le dernier message sur /api/push/latest.
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64uStr = (s) => b64u(new TextEncoder().encode(s));

async function cfg(env, k) {
  const r = await env.DB.prepare("SELECT v FROM config WHERE k = ?1").bind(k).first();
  return r ? r.v : null;
}

async function vapidHeader(env, endpoint) {
  const jwk = JSON.parse(await cfg(env, "vapid_jwk"));
  const pub = await cfg(env, "vapid_pub");
  const key = await crypto.subtle.importKey("jwk", { ...jwk, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const aud = new URL(endpoint).origin;
  const head = b64uStr(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const body = b64uStr(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "mailto:vacances@example.com" }));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${head}.${body}`));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${pub}`;
}

let lastStatus = null;
export async function broadcast(env, msg, exceptFam, adminOnly, onlyFam, exceptEndpoint, onlyEndpoint) {
  msg = { title: String(msg.title || "Mougins 2027").slice(0, 80), body: String(msg.body || "").slice(0, 240), url: msg.url || "/", at: Date.now() };
  const raw = JSON.stringify(msg);
  if (!adminOnly && !onlyFam && !onlyEndpoint) await env.DB.prepare("INSERT OR REPLACE INTO config (k, v) VALUES ('last_notif', ?1)").bind(raw).run();
  const { results } = await env.DB.prepare(adminOnly ? "SELECT endpoint, fam FROM push_subs WHERE admin = 1" : "SELECT endpoint, fam FROM push_subs").all();
  let sent = 0; lastStatus = null;
  await Promise.all(results.filter((r) => (!exceptFam || r.fam !== exceptFam) && (!onlyFam || r.fam === onlyFam) && r.endpoint !== exceptEndpoint && (!onlyEndpoint || r.endpoint === onlyEndpoint)).map(async (r) => {
    try {
      await env.DB.prepare("UPDATE push_subs SET last = ?1 WHERE endpoint = ?2").bind(raw, r.endpoint).run();
      // Urgency high : sinon Android (mode économie/Doze) peut retarder la notification de plusieurs heures
      const res = await fetch(r.endpoint, { method: "POST", headers: { TTL: "43200", Urgency: "high", Authorization: await vapidHeader(env, r.endpoint), "Content-Length": "0" } });
      if (res.status === 404 || res.status === 410) await env.DB.prepare("DELETE FROM push_subs WHERE endpoint = ?1").bind(r.endpoint).run();
      else { if (res.ok) sent++; try { await env.DB.prepare("UPDATE push_subs SET status = ?1 WHERE endpoint = ?2").bind(`${res.status}@${Date.now()}`, r.endpoint).run(); } catch {} }
      if (onlyEndpoint) lastStatus = res.status;
    } catch { if (onlyEndpoint) lastStatus = 0; }
  }));
  return sent;
}

export async function handlePush(req, env, json, ctx, isAdmin) {
  const url = new URL(req.url);
  const p = url.pathname;
  if (p === "/api/push/key") return json({ key: await cfg(env, "vapid_pub") });
  if (p === "/api/push/ack") {
    const ep = url.searchParams.get("endpoint"), step = String(url.searchParams.get("step") || "").slice(0, 20), err = String(url.searchParams.get("err") || "").slice(0, 80);
    if (ep) await env.DB.prepare("UPDATE push_subs SET status = ?1 WHERE endpoint = ?2").bind(`${step}${err ? ":" + err : ""}@${Date.now()}`, ep).run();
    if (ep && step.startsWith("affiche")) { // test réussi : on n'embête plus la personne
      const row = await env.DB.prepare("SELECT person FROM push_subs WHERE endpoint = ?1").bind(ep).first(), rt = await env.DB.prepare("SELECT v FROM config WHERE k = 'notif_retest'").first();
      if (row && rt) await env.DB.prepare("UPDATE config SET v = ?1 WHERE k = 'notif_retest'").bind(JSON.stringify(JSON.parse(rt.v).filter((p) => p !== row.person))).run();
    }
    return json({ ok: true });
  }
  if (p === "/api/push/latest") {
    const ep = url.searchParams.get("endpoint");
    if (ep) { const r = await env.DB.prepare("SELECT last FROM push_subs WHERE endpoint = ?1").bind(ep).first(); if (r && r.last) return json(JSON.parse(r.last)); }
    const m = await cfg(env, "last_notif"); return json(m ? JSON.parse(m) : { title: "Mougins 2027", body: "Du nouveau dans l'appli !" });
  }
  if (p === "/api/push/subscribe" && req.method === "POST") {
    const { sub, fam, person, admin } = await req.json();
    if (!sub || !/^https:\/\//.test(sub.endpoint || "")) return json({ error: "Abonnement invalide" }, 400);
    let adm = admin && (await isAdmin(req, env)) ? 1 : 0;
    if (!adm) { const old = await env.DB.prepare("SELECT admin FROM push_subs WHERE endpoint = ?1 OR (person IS NOT NULL AND person = ?2)").bind(sub.endpoint, person || "").all(); if (old.results.some((r) => r.admin)) adm = 1; }
    await env.DB.prepare("INSERT INTO push_subs (endpoint, data, fam, person, created, admin) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(endpoint) DO UPDATE SET data = ?2, fam = ?3, person = ?4, admin = ?6").bind(sub.endpoint, JSON.stringify(sub), fam || null, person || null, Date.now(), adm).run();
    return json({ ok: true });
  }
  if (p === "/api/push/unsubscribe" && req.method === "POST") {
    const { endpoint } = await req.json();
    await env.DB.prepare("DELETE FROM push_subs WHERE endpoint = ?1").bind(String(endpoint || "")).run();
    return json({ ok: true });
  }
  if (p === "/api/push/notify" && req.method === "POST") {
    const { title, body, fam, tournee, endpoint, test, famOnly, toFam } = await req.json();
    if (toFam) { ctx.waitUntil(broadcast(env, { title, body }, null, false, String(toFam))); return json({ ok: true }); }
    if (test) {
      if (!endpoint) return json({ error: "Pas d'abonnement" }, 400);
      const known = await env.DB.prepare("SELECT 1 FROM push_subs WHERE endpoint = ?1").bind(String(endpoint)).first();
      if (!known) return json({ ok: false, known: false });
      await broadcast(env, title ? { title, body } : { title: "🔔 Test de notification", body: "Ça marche ! Tu recevras les alertes de l'appli Mougins 2027 🎉" }, null, false, null, null, endpoint);
      return json({ ok: lastStatus >= 200 && lastStatus < 300, known: true, status: lastStatus });
    }
    if (tournee) {
      // Mode démo : jusqu'à 2 jours avant les vacances, seule la famille de l'expéditeur est notifiée
      const paris = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Paris" }));
      const demo = paris < new Date(2027, 7, 5);
      ctx.waitUntil(broadcast(env, { title, body }, null, false, demo || famOnly ? fam : null, endpoint));
      return json({ ok: true, demo });
    }
    ctx.waitUntil(broadcast(env, { title, body }, fam));
    return json({ ok: true });
  }
  return json({ error: "Introuvable" }, 404);
}

// Rappels automatiques pendant le séjour (heure de Paris)
export async function scheduled(env, cron) {
  const now = new Date();
  const paris = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Paris" }));
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const day = ymd(paris), tomorrow = ymd(new Date(paris.getTime() + 86400000));
  if (day < "2027-08-06" || day > "2027-08-14") return;
  const { results } = await env.DB.prepare("SELECT data FROM items WHERE col = 'activities'").all();
  const acts = results.map((r) => { try { return JSON.parse(r.data); } catch { return null; } }).filter(Boolean);
  const order = { matin: 0, aprem: 1, soir: 2 };
  const fmt = (list) => list.sort((a, b) => (order[a.part] ?? 9) - (order[b.part] ?? 9)).map((a) => `${a.part === "matin" ? "🌅" : a.part === "soir" ? "🌙" : "☀️"} ${a.title}`).join(" · ");
  // Départs conseillés (toutes les heures) : 15 à 75 min avant l'heure de départ
  if (cron === "5 * * * *") {
    const START = { matin: "09:30", aprem: "14:00", soir: "19:30" };
    for (const a of acts.filter((x) => x.date === day && x.lat != null && x.visibility !== "private")) {
      const t = String(a.time || START[a.part] || "").replace("h", ":").match(/^(\d{1,2}):?(\d{2})?/); if (!t) continue;
      const startMin = Number(t[1]) * 60 + Number(t[2] || 0), drive = Number(a.driveMin) || 20;
      const depart = startMin - drive - 10, nowMin = paris.getHours() * 60 + paris.getMinutes(), until = depart - nowMin;
      if (until < 15 || until > 75) continue;
      const flag = `dep_${a.id}_${day}`;
      if (await env.DB.prepare("SELECT v FROM config WHERE k = ?1").bind(flag).first()) continue;
      await env.DB.prepare("INSERT OR REPLACE INTO config (k, v) VALUES (?1, '1')").bind(flag).run();
      const hh = `${Math.floor(depart / 60)}h${String(depart % 60).padStart(2, "0")}`;
      await broadcast(env, { title: `🚗 Départ conseillé vers ${hh}`, body: `${a.title} (${drive} min de route sans bouchons). Vérifie le trafic sur Waze avant de partir.` });
    }
    return;
  }
  if (paris.getHours() < 12) {
    const today = acts.filter((a) => a.date === day);
    let heat = "";
    try {
      const w = await (await fetch("https://api.open-meteo.com/v1/forecast?latitude=43.597&longitude=7.011&daily=uv_index_max,temperature_2m_max&timezone=Europe%2FParis&forecast_days=1")).json();
      const uv = w.daily.uv_index_max[0], tmax = w.daily.temperature_2m_max[0];
      if (uv >= 6) heat += ` ☀️ UV ${Math.round(uv)} ${uv >= 8 ? "très fort" : "fort"} de 12h à 16h : crème et chapeau pour les enfants.`;
      if (tmax >= 33) heat += ` 🔥 ${Math.round(tmax)}° prévus, buvez beaucoup.`;
    } catch {}
    await broadcast(env, { title: "☀️ Bonjour la villa !", body: (today.length ? `Aujourd'hui : ${fmt(today)}. ` : "") + "Pensez à vos tâches du jour 🧹" + heat });
  } else {
    const tm = acts.filter((a) => a.date === tomorrow);
    if (tm.length) await broadcast(env, { title: "📅 Demain au programme", body: `${fmt(tm)} — dites si vous venez !` });
  }
}
