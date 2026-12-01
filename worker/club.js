// Le Club : tournées secrètes, visibles seulement par les membres choisis par l'admin (et l'invité d'un soir)
import { broadcast } from "./push.js";

const TTL = 3 * 3600 * 1000;
const DISCREET = { title: "🦉", body: "Rappel : arroser les plantes 🌱" };

async function getClub(env) {
  const r = await env.DB.prepare("SELECT v FROM config WHERE k = 'club'").first();
  try { return r ? JSON.parse(r.v) : { members: {}, next: 1 }; } catch { return { members: {}, next: 1 }; }
}
const putClub = (env, c) => env.DB.prepare("INSERT OR REPLACE INTO config (k, v) VALUES ('club', ?1)").bind(JSON.stringify(c)).run();
async function table(env) { await env.DB.prepare("CREATE TABLE IF NOT EXISTS club_rounds (id TEXT PRIMARY KEY, data TEXT, created INTEGER)").run(); }
async function rounds(env) {
  await table(env);
  await env.DB.prepare("DELETE FROM club_rounds WHERE created < ?1").bind(Date.now() - TTL).run();
  const { results } = await env.DB.prepare("SELECT data FROM club_rounds ORDER BY created DESC").all();
  return results.map((r) => JSON.parse(r.data));
}
const saveRound = (env, r) => env.DB.prepare("INSERT OR REPLACE INTO club_rounds (id, data, created) VALUES (?1, ?2, ?3)").bind(r.id, JSON.stringify(r), r.at).run();

// Notification discrète, seulement aux personnes visées
async function notifyPeople(env, ids, exceptEndpoint) {
  if (!ids.length) return;
  const { results } = await env.DB.prepare("SELECT endpoint, person FROM push_subs").all();
  const subs = results.filter((r) => ids.includes(r.person) && r.endpoint !== exceptEndpoint);
  const ok = await Promise.all(subs.map((r) => broadcast(env, { ...DISCREET, url: "/#club" }, null, false, null, null, r.endpoint).then((n) => (n ? r.person : null))));
  const reached = [...new Set(ok.filter(Boolean))];
  return { reached, missing: ids.filter((id) => !reached.includes(id)) };
}

export async function handleClub(req, env, json, ctx, isAdmin) {
  const url = new URL(req.url);
  const club = await getClub(env);
  if (url.pathname === "/api/club/admin") {
    if (!(await isAdmin(req, env))) return json({ error: "Réservé à l'admin" }, 403);
    if (req.method === "POST") {
      const { members } = await req.json();
      // les enfants ne peuvent jamais être membres
      const kids = new Set();
      const { results } = await env.DB.prepare("SELECT data FROM items WHERE col = 'families'").all();
      results.forEach((r) => { try { (JSON.parse(r.data).members || []).forEach((m) => { if (m.type === "enfant") kids.add(m.id); }); } catch {} });
      const keep = {};
      (members || []).filter((id) => !kids.has(id)).forEach((id) => { keep[id] = club.members[id] || { n: club.next++, since: Date.now() }; });
      club.members = keep; await putClub(env, club);
    }
    return json({ members: club.members });
  }
  const me = req.method === "GET" ? url.searchParams.get("me") : null;
  if (req.method === "GET") {
    const all = await rounds(env), member = !!club.members[me];
    const visible = member ? all.filter((r) => !r.invite || r.invite === me || r.by === me) : all.filter((r) => r.invite === me);
    if (!member && !visible.length) return json({ member: false });
    return json({ member, card: club.members[me] || null, rounds: visible, members: Object.entries(club.members).map(([id, m]) => ({ id, n: m.n })) });
  }
  const b = await req.json();
  const who = String(b.me || "");
  const all = await rounds(env);
  const r = all.find((x) => x.id === b.id);
  const allowed = club.members[who] || (r && r.invite === who);
  if (!allowed && b.action !== "round") return json({ error: "Introuvable" }, 404);
  if (b.action === "round") {
    if (!club.members[who]) return json({ error: "Introuvable" }, 404);
    const { results: fr } = await env.DB.prepare("SELECT data FROM items WHERE col = 'families'").all();
    const kidIds = new Set(); fr.forEach((r) => { try { (JSON.parse(r.data).members || []).forEach((m) => { if (m.type === "enfant") kidIds.add(m.id); }); } catch {} });
    if (kidIds.has(String(b.invite || ""))) return json({ error: "Pas d'enfants au Club" }, 400);
    if (b.invite && !club.members[String(b.invite)]) return json({ error: "On ne peut inviter que les membres du Club" }, 400);
    const nr = { id: crypto.randomUUID().slice(0, 12), by: who, where: String(b.where || "").slice(0, 60), note: String(b.note || "").slice(0, 80), invite: String(b.invite || ""), orders: {}, helpers: [], at: Date.now() };
    if (b.drink) nr.orders[who] = String(b.drink).slice(0, 30);
    await saveRound(env, nr);
    const targets = nr.invite ? [nr.invite] : Object.keys(club.members).filter((id) => id !== who);
    const sent = await notifyPeople(env, targets, b.endpoint);
    return json({ ok: true, round: nr, sent });
  }
  if (!r) return json({ error: "Tournée terminée" }, 404);
  if (b.action === "order") {
    const first = !r.orders[who];
    if (b.drink) r.orders[who] = String(b.drink).slice(0, 30); else delete r.orders[who];
    await saveRound(env, r);
    if (b.drink && first && who !== r.by) ctx.waitUntil(notifyPeople(env, [r.by], b.endpoint)); // le lanceur est prévenu (discrètement)
  }
  if (b.action === "help") {
    const i = r.helpers.indexOf(who); if (i >= 0) r.helpers.splice(i, 1); else { r.helpers.push(who); ctx.waitUntil(notifyPeople(env, [r.by], b.endpoint)); }
    await saveRound(env, r);
  }
  if (b.action === "close" && r.by === who) await env.DB.prepare("DELETE FROM club_rounds WHERE id = ?1").bind(r.id).run();
  return json({ ok: true, round: r });
}
