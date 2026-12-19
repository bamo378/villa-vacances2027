/* Mougins 2027 — app des familles */
(() => {
"use strict";

// ---------- Constantes ----------
const DAYS = ["2027-08-07","2027-08-08","2027-08-09","2027-08-10","2027-08-11","2027-08-12","2027-08-13","2027-08-14"];
const PARTS = [
  { id: "matin", label: "Matin", icon: "🌅", start: "09:00", end: "12:30" },
  { id: "aprem", label: "Après-midi", icon: "☀️", start: "14:00", end: "18:30" },
  { id: "soir", label: "Soir", icon: "🌙", start: "19:30", end: "23:00" },
];
const ACT_CATS = ["Plage", "Aquatique", "Excursion", "Culture", "Nature", "Sport", "Gourmand", "Soirée", "Autre"];
const RESTO_CATS = ["Provençal", "Poisson", "Pizza", "Italien", "Resto plage", "Brasserie", "Burger", "Asiatique", "Gastronomique", "Resto"];
const CATS = { Plage: "🏖️", Aquatique: "💦", Excursion: "⛵", Culture: "🏛️", Nature: "🌳", Sport: "🚴", Gourmand: "🍽️", Soirée: "🎉", Loisirs: "🎢", Autre: "✨",
  Provençal: "🫒", Poisson: "🐟", Pizza: "🍕", Italien: "🍝", "Resto plage": "🏝️", Brasserie: "🍺", Burger: "🍔", Asiatique: "🍜", Gastronomique: "⭐", Resto: "🍽️" };
const PRICE_LEVELS = ["€", "€€", "€€€", "€€€€"];
const EXP_CATS = { Courses: "🛒", Restaurant: "🍽️", Activité: "🎟️", Essence: "⛽", Villa: "🏡", Autre: "💳" };
const EMOJIS = ["🐬","🦩","🐢","🦊","🐝","🦁","🐙","🌵","🍉","🌻","🚀","⚓","🐻","🐼","🐨","🦄","🐸","🦒","🐳","🦜","🐞","🦋","🍕","🍦","🍋","🍓","🌈","⭐","🔥","⚽","🥋","🎸","🏄","🚲","⛵","🏰","👑","🎲","🌴","🏖️","☀️","🌊"];
const COLORS = ["#f97316","#0ea5e9","#10b981","#a855f7","#ef4444","#eab308","#14b8a6","#ec4899"];
const DEFAULT_VILLA = { lat: 43.601945, lon: 7.027502, address: "La Californian, Mougins (près du Golf Cannes-Mougins)" };
const START = new Date("2027-08-07T17:30:00+02:00");
const END = new Date("2027-08-14T10:00:00+02:00");

// ---------- Stockage local ----------
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

// ---------- État ----------
const S = {
  code: (ls.get("vac_code") || "").replace(/\s+/g, "").toLowerCase(),
  me: ls.get("vac_family") || "",
  mePerson: ls.get("vac_person") || "",
  tab: "home",
  sub: null,
  data: null,
  actFilter: "all",
  weather: null,
  lastJSON: "",
};

// ---------- Utilitaires ----------
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const fmtMoney = (n, cur = "EUR") => (cur === "CHF" ? "CHF " : "") + (Math.round(n * 100) / 100).toLocaleString("fr-CH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + (cur === "EUR" ? " €" : "");
const dayLabel = (d, long) => new Date(d + "T12:00:00").toLocaleDateString("fr-CH", long ? { weekday: "long", day: "numeric", month: "long" } : { weekday: "short", day: "numeric" });
const mapsUrl = (q) => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
const dirUrl = (lat, lon) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;
const vibrate = () => { try { navigator.vibrate && navigator.vibrate(12); } catch {} };

function toast(msg) {
  const t = $("#toast");
  t.innerHTML = `<div class="rounded-2xl bg-slate-900/95 px-4 py-3 text-sm font-semibold text-white shadow-2xl sheet-enter">${esc(msg)}</div>`;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.innerHTML = ""), 2200);
}

// ---------- API ----------
function whoName() {
  try { const f = (S.data?.families || []).find((x) => x.id === S.me); const m = f && (f.members || []).find((x) => x.id === S.mePerson); return m ? `${m.name} (${f.name})` : f ? f.name : ""; } catch { return ""; }
}
async function api(method, body, qs = "", path = "/api/data") {
  const r = await fetch(path + qs, {
    method,
    headers: { "content-type": "application/json", "x-group-code": S.code, "x-who": encodeURIComponent(whoName()), ...(ls.get("vac_admin") ? { "x-admin-code": ls.get("vac_admin") } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) { S.code = ""; ls.del("vac_code"); render(); throw new Error("code"); }
  if (r.status === 403) throw new Error("403");
  if (!r.ok) throw new Error("http " + r.status);
  return r.json();
}

// ---------- Taux EUR → CHF du jour ----------
S.fx = (() => { try { return JSON.parse(localStorage.getItem("vac_fx") || "null"); } catch { return null; } })();
async function loadFx() {
  if (S.fx && Date.now() - (S.fx.got || 0) < 3 * 3600000 && new Date(S.fx.got).toDateString() === new Date().toDateString()) return; // nouveau taux chaque jour
  try { const r = await api("GET", null, "", "/api/fx"); if (r && r.rate) { S.fx = { ...r, got: Date.now() }; try { localStorage.setItem("vac_fx", JSON.stringify(S.fx)); } catch {} renderView(); } } catch {}
}
const toChf = (n, cur) => (cur === "CHF" ? n : S.fx && S.fx.rate ? n * S.fx.rate : null);
const chfNote = (n, cur, cls = "") => { if (cur === "CHF") return ""; const c = toChf(n, cur); return c == null ? "" : `<span class="block text-[11px] font-semibold text-slate-400 ${cls}">≈ ${fmtMoney(c, "CHF")}</span>`; };
const fxLine = () => S.fx && S.fx.rate ? `1 € = ${S.fx.rate.toFixed(4)} CHF · taux du ${S.fx.date ? new Date(S.fx.date + "T12:00").toLocaleDateString("fr-CH") : "jour"}` : "";
async function load(force) {
  if (!S.code) return;
  loadFx();
  try {
    let d = await api("GET", null, force || !S.data ? "" : `?v=${S.ver ?? ""}`);
    const same = !!d.same;
    if (same) { S.offline = false; const ch = await simSync(); if (!ch || !S.baseJSON) return; d = JSON.parse(S.baseJSON); }
    else {
    if (d.offline && !S.offline) toast("📴 Hors-ligne : dernières données enregistrées");
    S.offline = !!d.offline; delete d.offline;
    S.ver = d.v; delete d.v; normalize(d); S.baseJSON = JSON.stringify(d);
    }
    { const live = !!((d.settings || []).find((x) => x.id === "main") || {}).appLive; if (!live && !isAdminMode() && !SIM.on) { SIM.on = true; SIM.forced = true; SIM.data = SIM.data || {}; SIM.real = { me: S.me, person: S.mePerson }; simSave(); } }
    if (!same) await simSync();
    demoSeed(d); simApply(d);
    const j = JSON.stringify(d);
    if (!force && j === S.lastJSON) return;
    S.lastJSON = j;
    const first = !S.data;
    S.data = d;
    geoStart(); syncTrial();
    if (first) setTimeout(pingSeen, 2000);
    if (first && navigator.serviceWorker) navigator.serviceWorker.addEventListener("message", (ev) => { if (ev.data && ev.data.open === "/#club") openClub(false); });
    if (first && location.hash === "#club") { history.replaceState(null, "", location.pathname); setTimeout(() => openClub(false), 800); }
    if (first && ls.get("vac_admin")) adminVerify();
    if (first && pushSupported() && Notification.permission === "granted") enableNotifs(true); // réabonne en silence (aussi si le stockage a été perdu)
    if (first) setTimeout(notifAsk, 2500);
    if (first) setTimeout(notifCheck, 6000);
    if (first) (async () => { try { const r = await (await caches.open("cfg")).match("/__pushok"); if (r || ls.get("vac_push_ok")) { S.pushOk = true; if (r) ls.set("vac_push_ok", await r.text()); renderView(); } } catch {} })();
    if (first || !$("#view")) return render();
    const active = document.activeElement;
    const typing = active && /INPUT|TEXTAREA|SELECT/.test(active.tagName) && !$("#modal").contains(active);
    if (!typing) renderView();
  } catch (e) {
    if (e.message !== "code") console.warn(e);
    if (!S.data && S.code) { S.code = ""; ls.del("vac_code"); render(); }
  }
}

async function save(col, item, silent) {
  item.id = item.id || uid();
  const list = S.data[col];
  const i = list.findIndex((x) => x.id === item.id);
  if (i >= 0) list[i] = item; else list.push(item);
  if (SIM.on && !SIM_REAL.includes(col)) { simStore(col, item.id, item); renderView(); if (!silent) toast("🧪 Essai : visible seulement par ta famille"); return item; }
  renderView();
  try { await api("PUT", { col, item }); if (!silent) toast("Enregistré ✓"); }
  catch (e) { if (e.message === "403") { toast("🔐 Réservé à l'admin"); load(true); } else toast(S.offline ? "📴 Hors-ligne : pas enregistré" : "⚠️ Pas de réseau, réessaie"); }
  return item;
}

async function remove(col, id) {
  S.data[col] = S.data[col].filter((x) => x.id !== id);
  if (SIM.on && !SIM_REAL.includes(col)) { simStore(col, id, null); return renderView(); }
  renderView();
  try { await api("DELETE", null, `?col=${col}&id=${encodeURIComponent(id)}&by=${encodeURIComponent(S.me)}`); }
  catch (e) { if (e.message === "403") { toast("🔐 Réservé à l'admin"); load(true); } else toast("⚠️ Pas de réseau"); }
}

// =====================================================================
// ---------- 🧪 Mode simulation (admin) : tout reste sur ce téléphone, les notifications n'arrivent qu'à toi ----------
const SIM = (() => { try { const x = JSON.parse(localStorage.getItem("vac_sim") || "null"); return x || { on: false, data: {}, as: null, real: null }; } catch { return { on: false, data: {}, as: null, real: null }; } })();
const SIM_REAL = ["families", "famitems", "locs"]; // familles, membres et espace famille : toujours réels
const simSave = () => { try { localStorage.setItem("vac_sim", JSON.stringify(SIM)); } catch {} };
// La version d'essai est partagée entre les membres d'une même famille (via le serveur), jamais avec les autres familles
const simFam = () => (SIM.real && SIM.real.me) || S.me;
function simStore(col, id, item) {
  (SIM.data[col] ||= {})[id] = item; simSave();
  const fam = simFam(); if (fam) api("PUT", { col, id, item }, "", `/api/sim?fam=${encodeURIComponent(fam)}`).catch(() => {});
}
async function simSync() {
  const fam = simFam(); if (!SIM.on || !fam) return false;
  try {
    if (SIM.syncFam !== fam) { SIM.syncFam = fam; SIM.syncAt = 0; }
    const r = await api("GET", null, "", `/api/sim?fam=${encodeURIComponent(fam)}&since=${SIM.syncAt || 0}`);
    let ch = false;
    if (r.reset && r.reset > (SIM.resetAt || 0)) { const first = !SIM.resetAt && !SIM.syncAt; SIM.resetAt = r.reset; if (!first) { SIM.data = {}; SIM.seeded = false; SIM.seeded2 = false; ch = true; } }
    for (const x of r.items || []) { (SIM.data[x.col] ||= {})[x.id] = x.data; ch = true; }
    SIM.syncAt = r.now; simSave(); return ch;
  } catch { return false; }
}
// Version d'essai : quelques dépenses d'exemple (partagées dans la famille) pour voir comment marchent les comptes
function demoSeed(d) {
  if (!SIM.on || SIM.seeded2) return;
  const all0 = (d.families || []).filter((f) => (f.members || []).length); if (all0.length < 2) return;
  // Les exemples sont payés surtout par les AUTRES familles : la sienne doit un peu d'argent (on voit comment rembourser)
  const mine = simFam(), others = all0.filter((f) => f.id !== mine), me = all0.find((f) => f.id === mine) || all0[0];
  const O = (i) => (others.length ? others[i % others.length] : me).id, M = me.id, all = all0.map((f) => f.id), now = Date.now();
  const ex = [
    ["Courses Carrefour Mougins", 186.4, "EUR", "Courses", O(0), all, "personnes", "2027-08-07"],
    ["Pizzeria du port, Cannes", 214, "EUR", "Restaurant", O(1), all, "familles", "2027-08-08"],
    ["Billets Marineland", 268, "EUR", "Activité", O(0), [O(0), M], "personnes", "2027-08-09"],
    ["Essence aller (covoiturage)", 92.3, "CHF", "Essence", O(2), [M, O(2)], "familles", "2027-08-07"],
    ["Glaces et apéro au marché", 46.5, "EUR", "Courses", M, all, "familles", "2027-08-10"],
    ["Caution ménage de la villa", 300, "CHF", "Villa", O(1), all, "familles", "2027-08-07"],
  ];
  const E = SIM.data.expenses || {};
  for (let i = 0; i < 6; i++) if (E["demo-" + i]) simStore("expenses", "demo-" + i, null); // anciens exemples remplacés
  ex.forEach(([label, amount, currency, category, by, split, mode, date], i) => E["demo2-" + i] !== undefined ? null : simStore("expenses", "demo2-" + i, { id: "demo2-" + i, demo: true, label, amount, currency, category, paidBy: by, split: [...new Set(split)], mode, date, createdAt: now - i * 1000 }));
  SIM.seeded2 = true; simSave();
}
function simApply(d) { if (!SIM.on) return; Object.entries(SIM.data).forEach(([col, m]) => { if (!d[col]) return; Object.entries(m).forEach(([id, it]) => { const i = d[col].findIndex((x) => x.id === id); if (it === null) { if (i >= 0) d[col].splice(i, 1); } else if (i >= 0) d[col][i] = it; else d[col].push(it); }); }); }
function simStart() {
  SIM.on = true; SIM.data = {}; SIM.seeded = false; SIM.seeded2 = false; SIM.real = { me: S.me, person: S.mePerson }; SIM.as = null; SIM.log = []; simSave();
  toast("🧪 Mode essai activé : partagé seulement avec ta famille"); render();
}
async function simReset() { const fam = simFam(); SIM.resetAt = Date.now(); if (fam) { try { const r = await api("DELETE", null, "", `/api/sim?fam=${encodeURIComponent(fam)}`); if (r && r.at) SIM.resetAt = r.at; } catch {} } SIM.data = {}; SIM.seeded = false; SIM.seeded2 = false; SIM.log = []; simSave(); closeSheet(); toast("↺ Essais effacés"); load(true); }
function simStop() {
  if (SIM.real) { S.me = SIM.real.me; S.mePerson = SIM.real.person; ls.set("vac_family", S.me); ls.set("vac_person", S.mePerson); }
  SIM.on = false; SIM.data = {}; SIM.seeded = false; SIM.seeded2 = false; SIM.as = null; SIM.log = []; simSave();
  toast("🚀 Mode essai terminé, tout est effacé"); load(true);
}
if (SIM.on && SIM.as) { S.me = SIM.asFam || S.me; S.mePerson = SIM.as; }
// Voir l'appli comme un autre membre
function simAs(pid) {
  const p = people().find((x) => x.id === pid); if (!p) return;
  SIM.as = pid; SIM.asFam = p.fam; S.me = p.fam; S.mePerson = pid; simSave(); closeSheet(); render(); toast(`👀 Tu vois l'appli comme ${p.name}`);
}
function simBackToMe() { if (!SIM.real) return; SIM.as = null; SIM.asFam = null; S.me = SIM.real.me; S.mePerson = SIM.real.person; simSave(); render(); toast("👤 Retour à toi"); }
// Une « notification » simulée : affichée à l'écran comme sur un téléphone + vraie notification test sur TON téléphone
async function simNotify(title, body) {
  (SIM.log ||= []).unshift({ title, body, at: Date.now(), from: whoName2(S.mePerson || S.me) }); SIM.log = SIM.log.slice(0, 20); simSave();
  const n = document.createElement("div");
  n.style.top = "calc(env(safe-area-inset-top) + 10px)";
  n.className = "fixed inset-x-3 z-[9999] rounded-2xl bg-white/95 p-3 shadow-2xl ring-1 ring-black/5 backdrop-blur transition-all duration-500";
  n.style.transform = "translateY(-140%)";
  n.innerHTML = `<div class="flex items-center gap-2 text-[11px] font-bold uppercase text-slate-400"><img src="/icon-192.png" class="h-5 w-5 rounded-md"> Mougins 2027 · maintenant <span class="ml-auto rounded-full bg-amber-100 px-2 text-amber-700">🧪 simulé</span></div><div class="mt-1 font-black">${esc(title)}</div><div class="text-sm text-slate-600">${esc(body)}</div><div class="mt-1 text-[11px] text-slate-400">En vrai, les autres familles recevraient cette notification</div>`;
  document.body.appendChild(n); requestAnimationFrame(() => (n.style.transform = "translateY(0)"));
  setTimeout(() => { n.style.transform = "translateY(-140%)"; setTimeout(() => n.remove(), 600); }, 5000);
  try { const ep = await myEndpoint(); if (ep) api("POST", { test: true, endpoint: ep, title: "🧪 " + title, body }, "", "/api/push/notify").catch(() => {}); } catch {}
}
function simBar() {
  if (!SIM.on) return "";
  const n = Object.values(SIM.data).reduce((k, m) => k + Object.keys(m).filter((id) => !id.startsWith("demo")).length, 0);
  return `<div class="sticky z-40 -mx-4 mb-3 bg-amber-400 px-4 py-2 text-amber-950 shadow" style="top:env(safe-area-inset-top)">
    <div class="flex items-center gap-2 text-sm"><span class="text-lg">🧪</span><div class="min-w-0 flex-1 leading-tight"><b>${forcedTrial() ? "Version d'essai" : "Mode essai"}</b>${SIM.as ? ` · tu es <b>${esc(person(SIM.as)?.name || "?")}</b>` : ""}<div class="truncate text-[11px]">${n} changement${n > 1 ? "s" : ""} simulé${n > 1 ? "s" : ""}, visible par ta famille seulement</div></div>
      <button onclick="APP.simPanel()" class="press rounded-xl bg-white/70 px-3 py-1.5 text-xs font-black">Options</button></div></div>`;
}
function simPanel() {
  const log = SIM.log || [];
  sheet(`<h2 class="text-xl font-black">🧪 Mode essai</h2>
    <p class="mt-1 text-sm text-slate-500">Propose, vote, lance une tournée… comme en vrai. Les changements sont partagés <b>seulement avec ta famille</b> (pas avec les autres familles), et chaque notification qui partirait en vrai s'affiche à l'écran et arrive <b>seulement sur ton téléphone</b> (avec 🧪).</p>
    ${isAdminMode() || SIM.as ? `<div class="mt-4 text-sm font-black">👀 Voir l'appli comme… <span class="text-xs font-semibold text-slate-400">(admin)</span></div>
    <div class="mt-2 flex flex-wrap gap-1.5">${people().filter((p) => p.type !== "enfant").map((p) => `<button onclick="APP.simAs('${p.id}')" class="press rounded-full px-3 py-2 text-sm font-bold ${(SIM.as || SIM.real?.person) === p.id ? "bg-amber-400 text-amber-950" : "bg-slate-100"}">${fi(fam(p.fam))} ${esc(p.name)}</button>`).join("")}</div>
    ${SIM.as ? `<button onclick="APP.simBackToMe();APP.closeSheet()" class="press mt-2 w-full rounded-2xl bg-slate-100 py-3 text-sm font-bold">👤 Revenir à moi</button>` : ""}` : ""}
    <div class="mt-5 text-sm font-black">🔔 Notifications simulées (${log.length})</div>
    <div class="mt-2 space-y-1.5">${log.map((x) => `<div class="rounded-xl bg-slate-50 p-2.5 text-sm"><div class="font-bold">${esc(x.title)}</div><div class="text-slate-600">${esc(x.body)}</div><div class="text-[11px] text-slate-400">envoyée par ${esc(x.from)} · ${geoAgo(x.at)}</div></div>`).join("") || `<p class="text-sm text-slate-400">Aucune pour l'instant. Propose une activité pour essayer !</p>`}</div>
    <div class="mt-5 rounded-2xl bg-sky-50 p-3 text-xs text-sky-900">💡 Scénario conseillé : 1) propose une activité, 2) « Voir l'appli comme » un autre membre, 3) va dans <b>Voter</b>, 4) reviens à toi et regarde le classement.</div>
    ${forcedTrial() ? `<div class="mt-4 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">🧪 C'est la <b>version d'essai</b>. Baptiste lancera bientôt la version officielle : tes essais seront alors effacés.</div><button onclick="APP.simReset()" class="press mt-2 w-full rounded-2xl bg-slate-100 py-3 text-sm font-bold">↺ Effacer les essais de la famille et recommencer</button>`
      : `<button onclick="APP.simStop();APP.closeSheet()" class="press mt-4 w-full rounded-2xl bg-slate-900 py-4 font-black text-white">🚀 Passer en vrai (effacer mes essais)</button>`}`);
}
// Avant le lancement officiel (réglage « appLive » de l'admin), tout le monde est en mode essai, sauf l'admin qui choisit
const isLive = () => !!(S.data && settings().appLive);
const forcedTrial = () => !isLive() && !isAdminMode();
function syncTrial() {
  if (!S.data) return;
  if (forcedTrial() && !SIM.on) { SIM.on = true; SIM.data = SIM.data || {}; SIM.real = { me: S.me, person: S.mePerson }; SIM.as = null; SIM.log = SIM.log || []; SIM.forced = true; simSave(); }
  if (isLive() && SIM.forced && !isAdminMode()) { SIM.on = false; SIM.data = {}; SIM.forced = false; SIM.log = []; simSave(); setTimeout(() => sheet(`<div class="text-center"><div class="text-6xl">🚀</div><h2 class="mt-2 text-2xl font-black">C'est parti pour de vrai !</h2><p class="mt-2 text-slate-600">L'appli est maintenant <b>en ligne pour tout le monde</b>. Tes essais ont été effacés : tout ce que tu fais maintenant est partagé avec le groupe.</p></div><button onclick="APP.closeSheet()" class="press mt-5 w-full rounded-2xl bg-orange-500 py-4 text-lg font-black text-white">Super !</button>`), 500); load(true); }
}
async function setLive(on) {
  if (!isAdminMode()) return;
  if (!confirm(on ? "Lancer la version live pour TOUT le monde ? Les essais de chacun seront effacés." : "Remettre tout le monde en mode essai ?")) return;
  const st = await freshSettings(); st.appLive = on; const wasSim = SIM.on; SIM.on = false; await save("settings", st); SIM.on = wasSim; simSave();
  toast(on ? "🚀 Version live lancée pour tout le monde" : "🧪 Tout le monde est repassé en mode essai"); renderView();
}
function introPopup() {
  if (ls.get("vac_intro") || $("#modal").innerHTML) return;
  ls.set("vac_intro", "1");
  if (forcedTrial()) return sheet(`<div class="text-center"><div class="text-6xl">🧪</div><h2 class="mt-2 text-2xl font-black">Bienvenue ${esc(person(S.mePerson)?.name || "")} !</h2>
    <p class="mt-2 text-[15px] text-slate-600">L'appli est en <b>version d'essai</b> : découvre tout librement ! Propose une activité, vote, lance une tournée, ajoute une dépense… Tes essais sont <b>partagés seulement avec ta famille</b>, les autres familles ne les voient pas.</p>
    <p class="mt-2 text-sm text-slate-500">Ta famille et ses membres sont, eux, bien enregistrés. Quand Baptiste lancera la version officielle, tes essais seront effacés et tout deviendra réel.</p>
    <p class="mt-2 text-sm text-slate-500">💡 Les notifications que les autres recevraient arrivent sur ton téléphone avec 🧪 : active-les pour voir !</p></div>
    <button onclick="APP.closeSheet()" class="press mt-5 w-full rounded-2xl bg-amber-400 py-4 text-lg font-black text-amber-950">🧪 C'est parti, je découvre</button>`);
  sheet(`<div class="text-center"><div class="text-6xl">👋</div><h2 class="mt-2 text-2xl font-black">Bienvenue ${esc(person(S.mePerson)?.name || "")} !</h2>
    <p class="mt-2 text-[15px] text-slate-600">Avant de te lancer, tu peux <b>découvrir l'appli en mode essai</b> : propose une activité, vote, lance une tournée, ajoute une dépense… <b>Rien n'est partagé</b> avec les autres et tout s'efface à la fin.</p>
    <p class="mt-2 text-sm text-slate-500">Ta famille et ses membres restent, eux, toujours enregistrés pour de vrai.</p></div>
    <div class="mt-5 grid gap-2"><button onclick="APP.closeSheet();APP.simStart()" class="press rounded-2xl bg-amber-400 py-4 text-lg font-black text-amber-950">🧪 Découvrir en mode essai</button>
    <button onclick="APP.closeSheet()" class="press rounded-2xl bg-slate-900 py-4 text-lg font-black text-white">🚀 Commencer pour de vrai</button></div>
    <p class="mt-3 text-center text-xs text-slate-400">Tu pourras passer d'un mode à l'autre à tout moment depuis l'accueil.</p>`);
}
const simCard = () => (!SIM.on && isAdminMode() ? `<button onclick="APP.simStart()" class="press flex w-full items-center gap-3 rounded-3xl bg-amber-50 p-4 text-left ring-1 ring-amber-200"><span class="text-3xl">🧪</span><span class="flex-1"><span class="block font-black">Mode essai</span><span class="text-sm text-slate-500">Découvre et teste tout sans rien partager avec les autres</span></span><span class="text-2xl text-amber-500">›</span></button>` : "");
// =====================================================================
const ALL_COLS = ["families", "activities", "votes", "rsvp", "comments", "expenses", "shopping", "settings", "photos", "meals", "chores", "trips", "payments", "polls", "pollvotes", "points", "challenges", "messages", "bets", "betanswers", "famitems", "rounds", "roundorders", "locs", "reports", "spont", "spontjoin", "settles", "menus", "dinnerin"];
// Trajet estimé depuis la villa quand le calcul d'itinéraire n'a pas abouti (vol d'oiseau × 1,35)
function estTravel(lat, lon) {
  const v = (S.data && S.data.settings && settings().villa) || { lat: 43.597, lon: 7.011 };
  const R = 6371, r = Math.PI / 180, x = Math.sin((lat - v.lat) * r / 2) ** 2 + Math.cos(v.lat * r) * Math.cos(lat * r) * Math.sin((lon - v.lon) * r / 2) ** 2;
  const km = 2 * R * Math.asin(Math.sqrt(x)) * 1.35;
  return { driveKm: Math.round(km * 10) / 10, driveMin: Math.max(3, Math.round(km < 15 ? (km / 35) * 60 + 3 : (km / 60) * 60 + 8)), driveEst: true };
}
const withTravel = (a) => { if (a && a.lat != null && a.driveMin == null) Object.assign(a, estTravel(Number(a.lat), Number(a.lon))); return a; };
const normalize = (d) => { ALL_COLS.forEach((c) => { if (!Array.isArray(d[c])) d[c] = []; }); d.activities.forEach(withTravel); return d; };
// Relit les réglages sur le serveur juste avant de les modifier (évite d'écraser les changements d'une autre famille)
async function freshSettings() {
  try {
    const d = await api("GET");
    S.ver = d.v; delete d.v; normalize(d); S.data = d; S.lastJSON = JSON.stringify(d);
  } catch {}
  return settings();
}
const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const safeUrl = (u) => (/^https?:\/\//i.test(String(u || "").trim()) ? String(u).trim() : "");

// ---------- Données dérivées ----------
function settings() {
  const s = (S.data?.settings || []).find((x) => x.id === "main") || {};
  return { ...s, id: "main", villa: { ...DEFAULT_VILLA, ...(s.villa || {}) }, cover: s.cover || null };
}
// Icône d'une famille : son logo (image) s'il y en a un, sinon son emoji
const fi = (f, big) => (f && f.logo ? `<img src="${photoUrl(f.logo, "thumb")}" alt="" class="inline-block ${big ? "h-full w-full" : "h-[1.25em] w-[1.25em]"} rounded-full object-cover align-[-0.25em]">` : (f && f.emoji) || "🙂");
const fams = () => [...(S.data?.families || [])].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
const fam = (id) => fams().find((f) => f.id === id) || { id, name: "?", emoji: "❔", color: "#94a3b8", adults: 0, kids: 0 };
const ageAt = (birth, at = "2027-08-07") => { if (!birth) return null; const b = new Date(birth + "T12:00"), d = new Date(at + "T12:00"); let a = d.getFullYear() - b.getFullYear(); if (d.getMonth() < b.getMonth() || (d.getMonth() === b.getMonth() && d.getDate() < b.getDate())) a--; return a; };
const famCounts = (f) => { const m = f.members || []; if (m.length) { const k = m.filter((x) => x.type === "enfant").length; return { adults: m.length - k, kids: k }; } return { adults: Number(f.adults) || 0, kids: Number(f.kids) || 0 }; };
const famSize = (f) => { const c = famCounts(f); return c.adults + c.kids; };
const plural = (n, w) => `${n} ${w}${n > 1 ? "s" : ""}`;
function birthdaysInHoliday() {
  const out = [];
  fams().forEach((f) => (f.members || []).forEach((m) => { if (!m.birth) return; const md = m.birth.slice(5); const day = DAYS.find((d) => d.slice(5) === md); if (day) out.push({ m, f, day, age: ageAt(m.birth, day) }); }));
  return out;
}
const myFam = () => fam(S.me);
const famChip = (id, small) => { const f = fam(id); return `<span class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 ${small ? "text-[11px]" : "text-xs"} font-bold" style="background:${f.color}22;color:${f.color}">${fi(f)} ${esc(f.name)}</span>`; };

function votesOf(aid) {
  const v = S.data.votes.filter((x) => x.activityId === aid);
  return { up: v.filter((x) => x.value > 0).length, down: v.filter((x) => x.value < 0).length, mine: (v.find((x) => x.familyId === S.me) || {}).value || 0, list: v };
}
function rsvpOf(aid) {
  const r = S.data.rsvp.filter((x) => x.activityId === aid && x.count > 0);
  return { fams: r.length, people: r.reduce((a, x) => a + Number(x.count || 0), 0), mine: r.find((x) => x.familyId === S.me), list: r };
}
const score = (a) => { const v = votesOf(a.id); return v.up - v.down; };
const kindOf = (a) => a.kind || "activity";
const isPublic = (a) => a.visibility !== "private";
const pubActs = () => S.data.activities.filter(isPublic);
const curKind = () => S.kind || "activity";
const kindActs = () => pubActs().filter((a) => kindOf(a) === curKind());
const myList = () => S.data.activities.filter((a) => a.by === S.me && kindOf(a) === curKind()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
const isResto = (a) => kindOf(a) === "resto";
const sortedActs = () => [...pubActs()].sort((a, b) => score(b) - score(a) || (b.createdAt || 0) - (a.createdAt || 0));

// ---------- Rendu principal ----------
// Le manifeste porte le code + la famille : l'icône installée s'ouvre déjà connectée (iPhone garde un stockage séparé de Safari)
function syncManifest() {
  const l = document.querySelector('link[rel="manifest"]'); if (!l || !S.code) return;
  const me = (SIM.on && SIM.real && SIM.real.me) || S.me, pe = (SIM.on && SIM.real && SIM.real.me) ? SIM.real.person : S.mePerson;
  const q = new URLSearchParams({ c: S.code }); if (me) q.set("f", me); if (pe && pe !== "skip") q.set("p", pe);
  const h = "/m.webmanifest?" + q; if (l.getAttribute("href") !== h) l.setAttribute("href", h);
}
function render() {
  try { syncManifest(); } catch {}
  // Compte la connexion dès qu'on sait qui utilise l'appli (aussi juste après la création d'une famille)
  try { if (S.data && S.mePerson && S.mePerson !== "skip" && !SIM.as && S.pingedFor !== meWho() && person(meWho())) { S.pingedFor = meWho(); setTimeout(pingSeen, 800); } } catch {}
  const app = $("#app");
  if (!S.code) return renderLogin(app);
  if (!S.data) { app.innerHTML = `<div class="grid min-h-screen place-items-center text-slate-400"><div class="text-center"><div class="text-5xl animate-bounce">🏖️</div><div class="mt-3 font-semibold">Chargement…</div></div></div>`; load(true); return; }
  if (S.onb) return renderOnboarding(app);
  if (!S.me || !fams().some((f) => f.id === S.me)) return renderPickFamily(app);
  if (S.pickPerson || !S.mePerson || S.mePerson === "skip" || !(myFam().members || []).some((m) => m.id === S.mePerson)) return renderPickPerson(app);
  if (!ls.get("vac_intro")) setTimeout(introPopup, 600);
  app.innerHTML = `
    <main id="view" class="mx-auto max-w-xl px-4 pb-28 safe-t"></main>
    <nav class="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur safe-b">
      <div class="mx-auto grid max-w-xl ${isKid() ? "grid-cols-6" : "grid-cols-7"}">
        ${navBtn("home", "🏠", "Accueil")}${navBtn("acts", "🎯", "Activités")}${navBtn("restos", "🍽️", "Restos")}${navBtn("beach", "🏖️", "Plages")}${navBtn("plan", "📅", "Planning")}${isKid() ? "" : navBtn("money", "💶", "Dépenses")}${navBtn("more", "☰", "Plus")}
      </div>
    </nav>
    <button id="askFab" onclick="APP.ask()" aria-label="Poser une question" class="press fixed right-4 z-40 flex items-center gap-2 rounded-full bg-gradient-to-br from-violet-600 to-fuchsia-500 p-1 pr-1 text-white shadow-xl shadow-violet-600/30" style="bottom:calc(74px + env(safe-area-inset-bottom))">
      ${ls.get("vac_ask_seen") ? "" : `<span class="pl-3 text-sm font-black">Une question ?</span>`}<span class="grid h-12 w-12 place-items-center rounded-full bg-white/15 text-2xl">💬</span></button>`;
  renderView();
}
const navActive = (id) => id === "restos" ? S.tab === "acts" && curKind() === "resto" : id === "acts" ? S.tab === "acts" && curKind() !== "resto" : S.tab === id;
const navBtn = (id, icon, label) => `<button data-tab="${id}" onclick="APP.go('${id}')" class="press flex flex-col items-center gap-0.5 pt-2 pb-1 text-[10px] font-semibold ${navActive(id) ? "text-orange-600" : "text-slate-500"}"><span class="text-[22px] leading-none">${icon}</span>${label}</button>`;

// Enfants : pas de finances, pas de votes, pas d'apéro
const isKid = () => person(meWho())?.type === "enfant";
const kidNo = (what) => { if (!isKid()) return false; toast(`🧒 ${what} : réservé aux adultes`); return true; };
function renderView() {
  const v = $("#view");
  if (!v || !S.data) return;
  document.querySelectorAll("nav [data-tab]").forEach((b) => { const on = navActive(b.dataset.tab); b.classList.toggle("text-orange-600", on); b.classList.toggle("text-slate-500", !on); });
  if (isKid() && S.tab === "money") S.tab = "home";
  const views = { home: viewHome, acts: viewActs, beach: viewBeaches, plan: viewPlan, money: viewMoney, more: viewMore };
  v.innerHTML = simBar() + views[S.tab]();
  { const fab = $("#askFab"); if (fab) fab.style.display = (S.tab === "acts" && S.actTab === "map") || (S.tab === "beach" && S.bMap) || (S.tab === "more" && S.sub === "geo") ? "none" : ""; }
  if (S.tab === "home") loadWeather();
  if (S.tab === "plan" && !S.weather) fetchWeather().then(() => { if (S.tab === "plan" && S.weather) renderView(); });
  if (S.tab === "more" && S.sub === "geo") initGeoMap();
  if (S.tab === "beach" && S.bMap) initBeachMap();
  if (S.tab === "more" && S.sub === "admin" && isAdminMode()) clubAdminBlock();
  if (S.tab === "acts") { attachDeck(); if (S.actTab === "map") initMap(); }
  if (!listingPhotos().length) fetchListingPhotos();
}

function header(title, sub, right = "") {
  return `<header class="sticky top-0 z-30 -mx-4 mb-4 flex items-center justify-between gap-3 bg-slate-100/90 px-4 pb-3 pt-4 backdrop-blur">
    <div><h1 class="text-2xl font-black tracking-tight">${title}</h1>${sub ? `<p class="text-sm text-slate-500">${sub}</p>` : ""}</div>${right}</header>`;
}
const card = (inner, cls = "") => `<section class="rounded-3xl bg-white p-4 shadow-sm ${cls}">${inner}</section>`;
const btn = (label, onclick, cls = "bg-slate-900 text-white") => `<button onclick="${onclick}" class="press rounded-2xl px-4 py-3 text-sm font-bold ${cls}">${label}</button>`;

// ---------- Connexion ----------
function renderLogin(app) {
  app.innerHTML = `
  <div class="min-h-screen bg-gradient-to-b from-orange-200 via-sky-100 to-slate-100 px-6 safe-t">
    <div class="mx-auto max-w-sm pt-20 text-center">
      <div class="text-7xl">🏡</div>
      <h1 class="mt-4 text-3xl font-black">Mougins 2027</h1>
      <p class="mt-2 text-slate-600">L'appli des familles pour la villa, du 7 au 14 août.</p>
      <form onsubmit="APP.login(event)" class="mt-10 space-y-3">
        <input id="code" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="Code du groupe" class="w-full rounded-2xl border-0 bg-white px-5 py-4 text-center text-lg font-bold shadow-lg outline-none focus:ring-4 focus:ring-orange-300" />
        <button class="press w-full rounded-2xl bg-slate-900 py-4 text-lg font-bold text-white shadow-xl">Entrer</button>
        <p id="loginErr" class="text-sm font-semibold text-rose-600"></p>
      </form>
    </div>
  </div>`;
}
async function login(e) {
  e.preventDefault();
  const code = $("#code").value.replace(/\s+/g, "").toLowerCase();
  if (!code) return;
  const err = (m) => { const el = $("#loginErr"); if (el) el.textContent = m; };
  err("⏳ Connexion…");
  let r;
  try { r = await fetch("/api/data", { headers: { "x-group-code": code }, cache: "no-store" }); }
  catch { return err("Pas de connexion internet, réessaie 📶"); }
  if (r.status === 401) return err("Code incorrect 🙈 (le code est : mougins + l'année, sans espace)");
  if (!r.ok) return err("Le serveur ne répond pas, réessaie dans un instant");
  const d = await r.json();
  S.code = code; S.ver = d.v; delete d.v; normalize(d); S.data = d; S.lastJSON = JSON.stringify(d);
  ls.set("vac_code", code); storeCodeForSW(); render();
}

function renderPickFamily(app) {
  const fs = fams();
  app.innerHTML = `<div class="min-h-screen bg-gradient-to-b from-orange-100 to-slate-100"><div class="mx-auto max-w-sm px-6 pt-16 safe-t">
    <div class="text-center text-6xl">👋</div>
    <h1 class="mt-3 text-center text-3xl font-black">${fs.length ? "Quelle est ta famille ?" : "Bienvenue !"}</h1>
    <p class="mt-2 text-center text-slate-500">${fs.length ? "Choisis ta famille, ou crée-la si elle n'est pas encore là." : "Commence par créer ta famille et ses membres."}</p>
    ${fs.length ? `<div class="mt-8 grid grid-cols-2 gap-3">${fs.map((f) => `<button onclick="APP.pick('${f.id}')" class="press rounded-3xl bg-white p-5 text-center shadow-md" style="border-bottom:4px solid ${f.color}"><div class="text-4xl">${fi(f)}</div><div class="mt-2 font-bold leading-tight">${esc(f.name)}</div><div class="text-xs text-slate-400">${plural(famSize(f), "personne")}</div></button>`).join("")}</div>` : ""}
    <button onclick="APP.startOnboarding()" class="press mt-6 w-full rounded-2xl bg-orange-500 py-4 text-lg font-bold text-white shadow-lg shadow-orange-500/30">＋ Créer ma famille</button>
  </div></div>`;
}

// ---------- Accueil ----------
function viewHome() {
  const now = new Date();
  const villa = settings().villa;
  const countdown = countdownHTML();

  const notVoted = pubActs().filter((a) => !votesOf(a.id).mine).length;
  const top = sortedActs().slice(0, 3);
  const today = localDate();
  const todayActs = DAYS.includes(today) ? S.data.activities.filter((a) => a.date === today) : [];

  return `
  ${(() => { const c = coverUrl(); return c ? `<div class="-mx-4 mb-4 overflow-hidden rounded-b-[36px] bg-cover bg-center text-white shadow-lg" style="background-image:url('${esc(c)}')"><div class="bg-gradient-to-b from-black/50 via-black/10 to-black/70 px-5 pb-6 pt-6">` : `<div class="-mx-4 mb-4 rounded-b-[36px] bg-gradient-to-br from-orange-500 via-rose-500 to-sky-600 text-white shadow-lg"><div class="px-5 pb-6 pt-6">`; })()}
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-white/80"><span onpointerdown="APP.clubDown(event)" onpointerup="APP.clubUp(event)" onpointerleave="APP.clubUp(event)" onpointercancel="APP.clubUp(event)" oncontextmenu="return false" class="inline-block select-none text-base" style="-webkit-touch-callout:none;-webkit-user-select:none;touch-action:none">🏡</span>La Californian · Mougins</div>
      <button onclick="APP.pickPersonScreen()" class="press rounded-full bg-white/20 px-3 py-1 text-sm font-bold backdrop-blur">${fi(myFam())} ${esc(person(S.mePerson)?.name || myFam().name)}</button>
    </div>
    <div class="mt-5">${countdown}</div>
    <div class="mt-4 flex gap-2 overflow-x-auto no-scrollbar text-sm">
      <span class="shrink-0 rounded-full bg-white/20 backdrop-blur px-3 py-1.5 font-semibold">📅 7 → 14 août 2027</span>
      <span class="shrink-0 rounded-full bg-white/20 backdrop-blur px-3 py-1.5 font-semibold">🔑 dès 17h30</span>
      <span class="shrink-0 rounded-full bg-white/20 backdrop-blur px-3 py-1.5 font-semibold">👨‍👩‍👧‍👦 ${fams().length} familles</span>
    </div>
    ${coverUrl() ? `<div class="h-24"></div>` : ""}
  </div></div>
  <div class="space-y-4">
    ${notVoted && !isKid() ? `<button onclick="APP.actTab('vote')" class="press flex w-full items-center gap-3 rounded-3xl bg-amber-100 p-4 text-left shadow-sm"><span class="text-3xl">🗳️</span><span class="flex-1"><span class="block font-black">${notVoted} activité${notVoted > 1 ? "s" : ""} à voter</span><span class="text-sm text-amber-800">Donne ton avis pour ta famille</span></span><span class="text-xl">›</span></button>` : ""}
    ${simCard()}
    ${outingCard()}
    ${menuHomeCard()}
    ${spontCard()}
    ${tourneeCard()}
    ${installCard()}
    ${lastMsgCard()}
    ${new Date() < END ? famSpaceCard() : ""}
    ${betsTodo() ? `<button onclick="APP.go('more','bets')" class="press flex w-full items-center gap-3 rounded-3xl bg-violet-100 p-4 text-left shadow-sm"><span class="text-3xl">🔮</span><span class="flex-1"><span class="block font-black">${betsTodo()} pronostic${betsTodo() > 1 ? "s" : ""} à faire</span><span class="text-sm text-violet-800">On vérifie à la fin des vacances !</span></span><span class="text-xl">›</span></button>` : ""}
    ${notifTestCard()}
    ${notifCard()}
    ${fams().length < 4 && new Date() < START ? inviteCard() : ""}
    ${birthdaysInHoliday().map((b) => `<div class="flex items-center gap-3 rounded-3xl bg-pink-100 p-4 shadow-sm"><span class="text-3xl">🎂</span><div><div class="font-black">${esc(b.m.name)} fête ses ${b.age} ans</div><div class="text-sm text-pink-800">${dayLabel(b.day, true)} · ${fi(b.f)} ${esc(b.f.name)}</div></div></div>`).join("")}
    ${(() => { const ch = myChoresToday(); return ch.length ? card(`<div class="mb-1 flex items-center justify-between"><div class="font-black">🧹 Vos tâches aujourd'hui</div><button onclick="APP.go('more','chores')" class="text-sm font-bold text-orange-600">Tout</button></div>${ch.map((c) => `<button onclick="APP.toggleChore('${c.day}','${c.id}')" class="press flex w-full items-center gap-3 py-2 text-left"><span class="grid h-8 w-8 place-items-center rounded-lg border-2 ${c.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300"}">${c.done ? "✓" : c.icon}</span><span class="${c.done ? "text-slate-400 line-through" : "font-semibold"}">${c.label}</span></button>`).join("")}`) : ""; })()}
    ${(() => { const p = [...S.data.polls].sort((a, b) => b.createdAt - a.createdAt).find((x) => !S.data.pollvotes.some((v) => v.pollId === x.id && v.fam === S.me)); return p ? pollCard(p, true) : ""; })()}
    ${(() => { if (new Date() > START || isKid()) return ""; const rest = shareOf(S.me) - paidBy(S.me); return rest > 0.5 && S.data.payments.length ? `<button onclick="APP.go('more','pay')" class="press flex w-full items-center gap-3 rounded-3xl bg-white p-4 text-left shadow-sm"><span class="text-3xl">💳</span><span class="flex-1"><span class="block font-black">Villa : reste ${fmtMoney(rest, villaCost().cur)}</span><span class="text-sm text-slate-500">Ta part de la location</span></span><span class="text-slate-300">›</span></button>` : ""; })()}
    ${todayActs.length ? card(`<div class="mb-2 font-black">Aujourd'hui</div>${todayActs.map(actRow).join("")}`) : ""}
    <div class="grid grid-cols-2 gap-3">
      <button onclick="APP.openPropose()" class="press rounded-3xl bg-slate-900 p-4 text-left text-white shadow-md"><div class="text-3xl">➕</div><div class="mt-2 font-black leading-tight">Proposer une activité</div></button>
      <button onclick="APP.openExpense()" class="press rounded-3xl bg-white p-4 text-left shadow-md"><div class="text-3xl">💶</div><div class="mt-2 font-black leading-tight">Ajouter une dépense</div></button>
    </div>
    ${card(`<div class="flex items-center justify-between"><div class="font-black">Météo à Mougins</div><span class="text-xs text-slate-400">Open-Meteo</span></div><div id="weather" class="mt-3 text-sm text-slate-400">Chargement…</div>`)}
    ${card(`<div class="mb-2 flex items-center justify-between"><div class="font-black">🏆 Top des votes</div><button onclick="APP.go('acts')" class="text-sm font-bold text-orange-600">Tout voir</button></div>
      ${top.length ? top.map(actRow).join("") : `<p class="text-sm text-slate-500">Aucune activité pour l'instant. Lance-toi !</p>`}`)}
    ${card(`<div class="flex items-center gap-3"><div class="text-3xl">🏡</div><div class="flex-1"><div class="font-black">La villa</div><div class="text-sm text-slate-500">Infos, règles, itinéraire</div></div>${btn("Voir", "APP.go('more','villa')", "bg-slate-100 text-slate-900")}</div>
      <a href="${dirUrl(villa.lat, villa.lon)}" target="_blank" class="press mt-3 block rounded-2xl bg-sky-50 py-3 text-center text-sm font-bold text-sky-700">🧭 Itinéraire vers la villa</a>`)}
  </div>`;
}

function actRow(a) {
  const v = votesOf(a.id);
  return `<button onclick="APP.openAct('${a.id}')" class="press flex w-full items-center gap-3 border-t border-slate-100 py-3 text-left first:border-0">
    ${a.image ? `<img src="${esc(a.image)}" referrerpolicy="no-referrer" class="h-12 w-12 shrink-0 rounded-xl object-cover" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-slate-100 text-2xl',textContent:'${CATS[a.category] || "✨"}'}))">` : `<span class="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-slate-100 text-2xl">${CATS[a.category] || "✨"}</span>`}
    <span class="min-w-0 flex-1"><span class="block truncate font-bold">${esc(a.title)}</span><span class="text-xs text-slate-500">${a.driveMin ? `🚗 ${a.driveMin} min · ` : ""}${a.date ? `📅 ${dayLabel(a.date)} ${partOf(a.part).icon}` : "Pas encore planifiée"}</span></span>
    <span class="shrink-0 rounded-full bg-emerald-50 px-2 py-1 text-xs font-black text-emerald-700">👍 ${v.up}</span></button>`;
}
const partOf = (id) => PARTS.find((p) => p.id === id) || PARTS[0];

// ---------- Photos ----------
const photoUrl = (id, size) => `/api/photo?id=${encodeURIComponent(id)}${size === "thumb" ? "&size=thumb" : ""}&c=${encodeURIComponent(S.code)}`;
const photosOf = (album) => (S.data.photos || []).filter((p) => p.album === album).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
const listingPhotos = () => settings().villa.listingPhotos || [];
function coverUrl() { const c = settings().cover && (S.data.photos || []).some((p) => p.id === settings().cover) ? settings().cover : null; return c ? photoUrl(c) : "/villa-hero.jpg"; }
let listingTried = false;
async function fetchListingPhotos(force) {
  if (listingTried && !force) return; listingTried = true;
  try {
    const d = await api("GET", null, `?url=${encodeURIComponent(window.VILLA_INFO.link)}&noimg=1`, "/api/preview");
    const imgs = [...new Set([d.image, ...(d.images || [])].filter(Boolean))];
    if (!imgs.length) { if (force) toast("Abritel n'a pas renvoyé de photos, réessaie plus tard"); return; }
    const s = await freshSettings();
    s.villa = { ...s.villa, listingPhotos: imgs.slice(0, 40), ...(d.lat && !s.villa.manual ? { lat: d.lat, lon: d.lon } : {}) };
    await save("settings", s, true);
    if (force) toast(`${imgs.length} photos récupérées 📸`);
  } catch { if (force) toast("Impossible de joindre l'annonce"); }
}
function viewUrl(i) {
  const list = listingPhotos(); if (!list.length) return;
  i = (i + list.length) % list.length;
  $("#modal").innerHTML = `<div id="viewer" class="fixed inset-0 z-50 flex flex-col bg-black text-white">
    <div class="flex items-center justify-between px-4 pb-2 pt-4 safe-t"><span class="text-sm font-semibold text-white/70">${i + 1} / ${list.length} · photos de l'annonce</span>
      <button onclick="APP.closeViewer()" class="grid h-10 w-10 place-items-center rounded-full bg-white/15 text-lg">✕</button></div>
    <div class="relative flex flex-1 items-center justify-center overflow-hidden">
      <img src="${esc(list[i])}" referrerpolicy="no-referrer" class="max-h-full max-w-full object-contain">
      ${list.length > 1 ? `<button onclick="APP.viewUrl(${i - 1})" class="absolute left-2 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-2xl">‹</button><button onclick="APP.viewUrl(${i + 1})" class="absolute right-2 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-2xl">›</button>` : ""}
    </div>
    <a href="${window.VILLA_INFO.link}" target="_blank" class="p-4 text-center text-xs text-white/60 safe-b">Photos : annonce Abritel ↗</a></div>`;
  document.body.style.overflow = "hidden";
  const v = $("#viewer"); let x0 = null;
  v.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  v.addEventListener("touchend", (e) => { if (x0 == null || list.length < 2) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) viewUrl(i + (dx < 0 ? 1 : -1)); x0 = null; });
}
function coverId() {
  const c = settings().cover;
  if (c && (S.data.photos || []).some((p) => p.id === c)) return c;
  const v = photosOf("villa");
  return v.length ? v[0].id : null;
}
function resizeImage(file, max, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("image")); };
    img.src = url;
  });
}
async function uploadPhotos(input, album) {
  const files = [...(input.files || [])].filter((f) => /^image\//.test(f.type) || /\.(heic|jpe?g|png|webp)$/i.test(f.name));
  input.value = "";
  if (!files.length) return;
  let ok = 0;
  for (let i = 0; i < files.length; i++) {
    toast(`📤 Envoi ${i + 1}/${files.length}…`);
    try {
      const full = await resizeImage(files[i], 1600, 0.82);
      const thumb = await resizeImage(files[i], 420, 0.72);
      const meta = { id: uid(), album, by: S.me, createdAt: Date.now(), caption: "" };
      await api("POST", { meta, full, thumb }, "", "/api/photo");
      (S.data.photos = S.data.photos || []).push(meta); ok++;
      renderView();
    } catch { toast("⚠️ Une photo n'a pas pu être envoyée"); }
  }
  if (ok) toast(`${ok} photo${ok > 1 ? "s" : ""} ajoutée${ok > 1 ? "s" : ""} 📸`);
}
function gallery(album, emptyText) {
  const list = photosOf(album);
  return `<div class="grid grid-cols-3 gap-1.5">
    ${list.map((p) => `<button onclick="APP.viewPhoto('${p.id}','${album}')" class="press relative aspect-square overflow-hidden rounded-xl bg-slate-200"><img src="${photoUrl(p.id, "thumb")}" loading="lazy" class="h-full w-full object-cover">${settings().cover === p.id ? `<span class="absolute left-1 top-1 rounded-full bg-white/90 px-1.5 text-xs">⭐</span>` : ""}</button>`).join("")}
    <label class="press grid aspect-square cursor-pointer place-items-center rounded-xl border-2 border-dashed border-slate-300 bg-white text-center text-xs font-bold text-slate-500"><span><span class="block text-3xl">📷</span>Ajouter</span>
      <input type="file" accept="image/*" multiple class="hidden" onchange="APP.uploadPhotos(this,'${album}')"></label>
  </div>${list.length ? "" : `<p class="mt-2 text-sm text-slate-400">${emptyText}</p>`}`;
}
function viewPhoto(id, album) {
  const list = photosOf(album);
  const i = list.findIndex((p) => p.id === id);
  if (i < 0) return closeViewer();
  const p = list[i];
  const prev = list[(i - 1 + list.length) % list.length], next = list[(i + 1) % list.length];
  $("#modal").innerHTML = `<div id="viewer" class="fixed inset-0 z-50 flex flex-col bg-black text-white">
    <div class="flex items-center justify-between px-4 pb-2 pt-4 safe-t"><span class="text-sm font-semibold text-white/70">${i + 1} / ${list.length} · ${fi(fam(p.by))} ${esc(fam(p.by).name)}</span>
      <button onclick="APP.closeViewer()" class="grid h-10 w-10 place-items-center rounded-full bg-white/15 text-lg">✕</button></div>
    <div class="relative flex flex-1 items-center justify-center overflow-hidden">
      <img src="${photoUrl(p.id)}" class="max-h-full max-w-full object-contain">
      ${list.length > 1 ? `<button onclick="APP.viewPhoto('${prev.id}','${album}')" class="absolute left-2 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-2xl">‹</button><button onclick="APP.viewPhoto('${next.id}','${album}')" class="absolute right-2 grid h-11 w-11 place-items-center rounded-full bg-white/15 text-2xl">›</button>` : ""}
    </div>
    <div class="grid grid-cols-2 gap-2 p-4 safe-b">
      ${album === "villa" ? `<button onclick="APP.setCover('${p.id}')" class="press rounded-2xl bg-white/15 py-3 text-sm font-bold">${settings().cover === p.id ? "⭐ Photo d'accueil" : "☆ Mettre en accueil"}</button>` : `<a href="${photoUrl(p.id)}" download="photo-mougins.jpg" class="press rounded-2xl bg-white/15 py-3 text-center text-sm font-bold">⬇️ Enregistrer</a>`}
      <button onclick="APP.delPhoto('${p.id}','${album}')" class="press rounded-2xl bg-rose-500/80 py-3 text-sm font-bold">🗑️ Supprimer</button>
    </div></div>`;
  document.body.style.overflow = "hidden";
  const v = $("#viewer"); let x0 = null;
  v.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  v.addEventListener("touchend", (e) => { if (x0 == null || list.length < 2) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) viewPhoto((dx < 0 ? next : prev).id, album); x0 = null; });
}
function closeViewer() { closeSheet(); }
async function setCover(id) { const s = await freshSettings(); s.cover = id; await save("settings", s, true); toast("Photo d'accueil choisie ⭐"); viewPhoto(id, "villa"); }
async function delPhoto(id, album) {
  if (!confirm("Supprimer cette photo ?")) return;
  S.data.photos = (S.data.photos || []).filter((p) => p.id !== id);
  closeSheet(); renderView();
  try { await api("DELETE", null, `?id=${encodeURIComponent(id)}`, "/api/photo"); } catch { toast("⚠️ Pas de réseau"); }
}

async function loadWeather() {
  const el = $("#weather");
  if (!el) return;
  const v = settings().villa;
  await fetchWeather();
  if (!S.weather) { el.textContent = "Météo indisponible"; return; }
  const d = S.weather.daily;
  if (!d) { el.textContent = "Météo indisponible"; return; }
  const ico = (c) => c === 0 ? "☀️" : c <= 2 ? "🌤️" : c === 3 ? "☁️" : c <= 48 ? "🌫️" : c <= 67 ? "🌧️" : c <= 77 ? "🌨️" : c <= 82 ? "🌦️" : "⛈️";
  const dir = (deg) => ["N", "NE", "E", "SE", "S", "SO", "O", "NO"][Math.round(((deg || 0) % 360) / 45) % 8];
  const arrow = (deg) => `<span class="inline-block" style="transform:rotate(${(deg || 0) + 180}deg)">↑</span>`;
  // température de la mer par jour (valeur de 14h)
  const seaDay = {};
  const mh = S.marine && S.marine.hourly;
  if (mh && mh.time) mh.time.forEach((t, i) => { if (t.endsWith("T14:00") && mh.sea_surface_temperature[i] != null) seaDay[t.slice(0, 10)] = mh.sea_surface_temperature[i]; });
  const cur = S.weather.current || {}, mc = (S.marine && S.marine.current) || {};
  const el2 = $("#weather"); if (!el2) return;
  el2.innerHTML = `${heatAlert()}
    <div class="mb-3 grid grid-cols-3 gap-2 text-center">
      <div class="rounded-2xl bg-orange-50 p-2"><div class="text-[11px] font-bold text-orange-700">☀️ Air</div><div class="text-lg font-black">${cur.temperature_2m != null ? Math.round(cur.temperature_2m) + "°" : "–"}</div></div>
      <div class="rounded-2xl bg-sky-50 p-2"><div class="text-[11px] font-bold text-sky-700">🌊 Mer</div><div class="text-lg font-black">${mc.sea_surface_temperature != null ? Math.round(mc.sea_surface_temperature) + "°" : "–"}</div>${mc.wave_height != null ? `<div class="text-[10px] text-sky-700">vagues ${mc.wave_height.toFixed(1)} m</div>` : ""}</div>
      <div class="rounded-2xl bg-slate-100 p-2"><div class="text-[11px] font-bold text-slate-600">💨 Vent</div><div class="text-lg font-black">${cur.wind_speed_10m != null ? Math.round(cur.wind_speed_10m) : "–"}<span class="text-xs font-bold"> km/h</span></div><div class="text-[10px] text-slate-500">${cur.wind_direction_10m != null ? `${arrow(cur.wind_direction_10m)} ${dir(cur.wind_direction_10m)}` : ""}</div></div>
    </div>
    <div class="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1">${d.time.map((t, i) => `
    <div class="w-[72px] shrink-0 rounded-2xl bg-slate-50 p-2 text-center"><div class="text-[11px] font-bold text-slate-500">${i === 0 ? "Auj." : new Date(t + "T12:00").toLocaleDateString("fr-CH", { weekday: "short" })}</div>
    <div class="my-1 text-2xl">${ico(d.weather_code[i])}</div><div class="text-sm font-black text-slate-900">${Math.round(d.temperature_2m_max[i])}° <span class="text-xs font-semibold text-slate-400">${Math.round(d.temperature_2m_min[i])}°</span></div>
    ${seaDay[t] != null ? `<div class="mt-0.5 text-[11px] font-bold text-sky-600">🌊 ${Math.round(seaDay[t])}°</div>` : ""}
    <div class="text-[11px] font-semibold ${d.wind_speed_10m_max[i] >= 30 ? "text-rose-600" : "text-slate-500"}">💨 ${Math.round(d.wind_speed_10m_max[i])} ${arrow(d.wind_direction_10m_dominant[i])}</div>
    ${d.precipitation_probability_max[i] > 20 ? `<div class="text-[10px] font-bold text-sky-600">💧${d.precipitation_probability_max[i]}%</div>` : ""}</div>`).join("")}</div>
    <p class="mt-2 text-[11px] text-slate-400">Vent max en km/h · mer mesurée dans la baie de Cannes${new Date() < START ? " · prévisions actuelles, celles de votre semaine apparaîtront pendant les vacances" : ""}.</p>`;
}

// ---------- Activités ----------
// Trois façons de voir : ☰ Liste, 🗺️ Carte, 🃏 Fiches (+ Ma liste perso et Idées)
const viewSwitch = (cur, fn, badgeCards) => `<div class="mb-3 grid grid-cols-3 gap-1 rounded-2xl bg-slate-200/70 p-1">${[["list", "☰ Liste"], ["map", "🗺️ Carte"], ["cards", "🃏 Fiches"]].map(([id, l]) => `<button onclick="APP.${fn}('${id}')" class="press relative rounded-xl py-2.5 text-[13px] font-bold ${cur === id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}">${l}${id === "cards" && badgeCards ? `<span class="ml-1 rounded-full bg-orange-500 px-1.5 text-[10px] text-white">${badgeCards}</span>` : ""}</button>`).join("")}</div>`;
function viewActs() {
  const R = curKind() === "resto";
  const toVote = voteDeck();
  const legacy = { top: "list", vote: "cards" };
  if (S.actTab === "mine" || S.actTab === "ideas") { S.src = S.actTab; S.actTab = "list"; }
  let t = legacy[S.actTab] || S.actTab || "list"; S.actTab = t;
  const src = S.src || "pub";
  if (src !== "pub" && t === "cards") t = "list";
  const nIdeas = remainingIdeas().length;
  const nMine = myList().filter((a) => !isPublic(a)).length;
  const body = t === "map" ? viewMap() : src === "ideas" ? viewIdeas() : src === "mine" ? viewMine() : t === "cards" ? filterBar(curKind(), toVote, fApply(curKind(), toVote).length) + viewDeck(fApply(curKind(), toVote)) : viewRanking(toVote);
  const sub = src === "ideas" && t !== "map" ? "Repérés autour de Mougins · touche pour proposer" : src === "mine" && t !== "map" ? "Ta liste perso · partage ce que tu veux" : t === "cards" ? "Glisse la fiche ou touche ❤️ / 👎" : t === "list" ? (toVote.length ? `${toVote.length} à voter · les préférées en haut` : "Les préférées du groupe") : t === "map" ? "Touche un point pour voir le détail" : t === "mine" ? "Ta liste perso · partage ce que tu veux" : "Repérés autour de Mougins";
  const chip = (id, label, n) => `<button onclick="APP.actTab('${t === id ? "list" : id}')" class="press flex flex-1 items-center justify-center gap-1.5 rounded-2xl py-2.5 text-sm font-bold ${t === id ? "bg-slate-900 text-white" : "bg-white text-slate-700 shadow-sm"}">${t === id ? "✕ " : ""}${label}${n && t !== id ? `<span class="rounded-full bg-orange-500 px-1.5 text-[11px] text-white">${n}</span>` : ""}</button>`;
  return `${header(R ? "Restos" : "Activités", sub, `<button onclick="APP.openPropose()" class="press flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-orange-500 px-4 py-2.5 text-sm font-black text-white shadow-lg shadow-orange-500/30">＋ ${t === "mine" ? "Ajouter" : "Proposer"}</button>`)}
  <div class="-mt-2 mb-2 grid grid-cols-3 gap-1.5">${[["pub", "🌍 Groupe", 0], ["mine", "🔒 Ma liste", nMine], ["ideas", "💡 Idées", nIdeas]].map(([id, l, n]) => `<button onclick="APP.actSrc('${id}')" class="press flex items-center justify-center gap-1 rounded-2xl py-2.5 text-sm font-bold ${src === id ? "bg-slate-900 text-white shadow" : "bg-white text-slate-700 shadow-sm"}">${l}${n && src !== id ? `<span class="rounded-full bg-orange-500 px-1.5 text-[10px] text-white">${n}</span>` : ""}</button>`).join("")}</div>
  <div>${src === "pub" ? viewSwitch(t, "actTab", toVote.length) : `<div class="mb-3 grid grid-cols-2 gap-1 rounded-2xl bg-slate-200/70 p-1">${[["list", "☰ Liste"], ["map", "🗺️ Carte"]].map(([id, l]) => `<button onclick="APP.actTab('${id}')" class="press rounded-xl py-2.5 text-sm font-bold ${t === id ? "bg-white shadow" : "text-slate-500"}">${l}</button>`).join("")}</div>`}</div>
  ${body}`;
}
const voteDeck = () => isKid() ? [] : kindActs().filter((a) => !votesOf(a.id).mine && !(S.skipped || []).includes(a.id)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
const ideasList = () => (curKind() === "resto" ? window.RESTO_IDEAS : window.IDEAS) || [];
const remainingIdeas = () => { const t = new Set(S.data.activities.map((a) => a.title.toLowerCase())); return ideasList().map((x, i) => ({ ...x, i })).filter((x) => !t.has(x.title.toLowerCase())); };
function viewMine() {
  const all = myList(), list = fApply(curKind(), all), R = curKind() === "resto"; ensurePhotos(list);
  return `${all.length ? filterBar(curKind(), all, list.length) : ""}<div class="mb-3 rounded-2xl bg-white p-3 text-sm text-slate-600 shadow-sm">🔒 <b>Perso</b> = visible seulement par ${esc(myFam().name)}. 🌍 <b>Commune</b> = tout le groupe la voit et vote.</div>
  <div class="space-y-2">${list.map((a) => `<div class="flex items-center gap-3 rounded-2xl bg-white p-2.5 shadow-sm">
    <button onclick="APP.openAct('${a.id}')" class="flex min-w-0 flex-1 items-center gap-3 text-left">
      <div class="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br ${catBg[a.category] || catBg.Autre}">${a.image ? `<img src="${esc(a.image)}" referrerpolicy="no-referrer" class="h-full w-full object-cover" onerror="this.remove()">` : `<div class="grid h-full place-items-center text-2xl">${CATS[a.category] || "✨"}</div>`}</div>
      <div class="min-w-0 flex-1"><div class="truncate font-bold">${esc(a.title)}</div><div class="mt-1">${quickInfo(a)}</div></div></button>
    <button onclick="APP.toggleShare('${a.id}')" class="press shrink-0 rounded-xl px-2.5 py-2 text-xs font-black ${isPublic(a) ? "bg-emerald-50 text-emerald-700" : "bg-orange-500 text-white"}">${isPublic(a) ? "🌍 Dans la commune" : "→ 🌍 Commune"}</button></div>`).join("") || card(`<div class="py-6 text-center"><div class="text-4xl">${R ? "🍽️" : "📝"}</div><p class="mt-2 font-bold">Votre liste est vide</p><p class="text-sm text-slate-500">Ajoutez vos envies en privé, puis partagez celles que vous voulez proposer au groupe.</p><div class="mt-4">${btn("＋ Ajouter", "APP.openPropose()")}</div></div>`)}</div>`;
}
function toggleShare(id) {
  const a = S.data.activities.find((x) => x.id === id); if (!a || a.by !== S.me) return;
  if (isPublic(a)) return doShare(id);
  askWhen("🌍 Mettre dans la liste commune", esc(a.title), a.kind || "activity", (w) => doShare(id, w), { id, date: a.date, moment: a.date ? momentOf(a)[0] : "", time: a.time });
}
async function doShare(id, w) {
  const a = S.data.activities.find((x) => x.id === id); if (!a || a.by !== S.me) return;
  const pub = !isPublic(a);
  const upd = { ...a, visibility: pub ? "public" : "private" };
  if (pub && w) Object.assign(upd, w);
  closeSheet();
  await save("activities", upd, true);
  if (pub) { toast("🌍 Ajouté à la liste commune"); notify(`${isResto(a) ? "🍽️" : "🎯"} ${myFam().name} propose ${isResto(a) ? "un resto" : "une activité"}`, `${a.title}${upd.date ? ` · ${whenLabel(upd)}` : ""} — viens voter !`); if (!votesOf(a.id).mine) save("votes", { id: `${a.id}__${S.me}`, activityId: a.id, familyId: S.me, value: 1 }, true); }
  else toast("🔒 Remis dans votre liste perso");
  if ($("#modal").innerHTML) openAct(id);
}
const catBg = { Plage: "from-sky-400 to-cyan-300", Aquatique: "from-cyan-500 to-blue-400", Excursion: "from-indigo-500 to-sky-400", Culture: "from-amber-500 to-orange-400", Nature: "from-emerald-500 to-lime-400", Sport: "from-rose-500 to-orange-400", Gourmand: "from-orange-500 to-yellow-400", Soirée: "from-violet-600 to-fuchsia-500", Loisirs: "from-pink-500 to-amber-400", Autre: "from-slate-600 to-slate-400", Provençal: "from-lime-500 to-amber-400", Poisson: "from-sky-500 to-indigo-400", Pizza: "from-red-500 to-amber-400", Italien: "from-green-600 to-red-400", "Resto plage": "from-cyan-400 to-amber-300", Brasserie: "from-amber-600 to-yellow-400", Burger: "from-orange-600 to-amber-400", Asiatique: "from-rose-600 to-red-400", Gastronomique: "from-slate-800 to-amber-500", Resto: "from-orange-400 to-rose-400" };
const chips = (a) => [a.driveMin ? `🚗 ${a.driveMin} min` : "", a.price ? `💶 ${esc(String(a.price).slice(0, 28))}` : "", a.kids ? "👶 enfants" : ""].filter(Boolean);

// Voter : en cartes (comme Tinder) ou en liste
S.voteList = (() => { try { return !!localStorage.getItem("vac_votelist"); } catch { return false; } })();
const voteModeSwitch = () => `<div class="mb-3 grid grid-cols-2 gap-1 rounded-2xl bg-slate-200/70 p-1">${[[false, "🃏 Cartes"], [true, "☰ Liste"]].map(([v, l]) => `<button onclick="APP.voteMode(${v})" class="press rounded-xl py-2 text-sm font-bold ${!!S.voteList === v ? "bg-white shadow-sm" : "text-slate-500"}">${l}</button>`).join("")}</div>`;
function viewVoteList(toVote) {
  const done = sortedActs().filter((a) => kindOf(a) === curKind() && votesOf(a.id).mine && !toVote.includes(a));
  ensurePhotos(toVote);
  const row = (a) => { const v = votesOf(a.id); return `<div class="flex items-center gap-3 rounded-2xl bg-white p-2.5 shadow-sm">
      <button onclick="APP.openAct('${a.id}')" class="press flex min-w-0 flex-1 items-center gap-3 text-left">${thumb(a, "h-14 w-14")}</div><span class="min-w-0 flex-1"><span class="block truncate font-bold">${esc(a.title)}</span>${a.date ? `<span class="block text-xs font-bold text-emerald-700">📅 ${esc(whenLabel(a))}</span>` : ""}<span class="mt-1 block">${quickInfo(a)}</span></span></button>
      <div class="flex shrink-0 flex-col gap-1.5"><button onclick="APP.listVote('${a.id}',1)" class="press grid h-10 w-10 place-items-center rounded-xl text-lg ${v.mine > 0 ? "bg-emerald-500 text-white" : "bg-emerald-50"}">👍</button><button onclick="APP.listVote('${a.id}',-1)" class="press grid h-10 w-10 place-items-center rounded-xl text-lg ${v.mine < 0 ? "bg-rose-500 text-white" : "bg-rose-50"}">👎</button></div></div>`; };
  if (isKid()) toVote = [];
  return `${toVote.length ? `<div class="mb-2 px-1 text-xs font-black uppercase tracking-wider text-slate-400">À voter (${toVote.length})</div><div class="space-y-2">${toVote.map(row).join("")}</div>` : `<div class="rounded-3xl bg-white p-6 text-center shadow-sm"><div class="text-5xl">🎉</div><div class="mt-2 font-black">Tu as tout voté !</div></div>`}
    ${done.length ? `<div class="mb-2 mt-5 px-1 text-xs font-black uppercase tracking-wider text-slate-400">Déjà votés · tu peux changer d'avis</div><div class="space-y-2">${done.map(row).join("")}</div>` : ""}`;
}
function listVote(id, v) { vote(id, v); }
function viewDeck(list) {
  if (!list.length) {
    const skipped = (S.skipped || []).length;
    return `<div class="rounded-3xl bg-white p-8 text-center shadow-sm"><div class="text-6xl">🎉</div><div class="mt-3 text-xl font-black">Tu as tout voté !</div>
      <p class="mt-1 text-slate-500">${S.data.activities.length ? "Regarde ce que le groupe préfère." : "Aucune activité proposée pour l'instant."}</p>
      <div class="mt-5 grid gap-2">${S.data.activities.length ? btn("🏆 Voir le classement", "APP.actTab('top')") : ""}${btn("💡 Voir les idées autour de Mougins", "APP.actTab('ideas')", "bg-orange-50 text-orange-700")}
      ${skipped ? `<button onclick="APP.unskip()" class="py-2 text-sm font-bold text-slate-500">Revoir les ${skipped} passée${skipped > 1 ? "s" : ""}</button>` : ""}</div></div>`;
  }
  const a = list[0], next = list[1]; ensurePhotos(list.slice(0, 3));
  const img = (x, cls) => x.image ? `<img src="${esc(x.image)}" referrerpolicy="no-referrer" class="${cls} object-cover" onerror="this.remove()">` : "";
  return `<div class="relative mx-auto" style="height:min(62vh,520px)">
    ${next ? `<div class="absolute inset-x-3 top-3 bottom-0 overflow-hidden rounded-[28px] bg-gradient-to-br ${catBg[next.category] || catBg.Autre} opacity-60">${img(next, "h-full w-full")}</div>` : ""}
    <div id="deckCard" data-id="${a.id}" class="absolute inset-0 overflow-hidden rounded-[28px] bg-gradient-to-br ${catBg[a.category] || catBg.Autre} shadow-2xl transition-transform duration-200" style="touch-action:pan-y">
      ${img(a, "absolute inset-0 h-full w-full")}
      ${a.image ? "" : `<div class="absolute inset-0 grid place-items-center text-[120px] opacity-90">${CATS[a.category] || "✨"}</div>`}
      <div id="stampYes" class="absolute left-5 top-6 rotate-[-12deg] rounded-xl border-4 border-emerald-400 px-3 py-1 text-3xl font-black text-emerald-400 opacity-0">J'ADORE</div>
      <div id="stampNo" class="absolute right-5 top-6 rotate-[12deg] rounded-xl border-4 border-rose-400 px-3 py-1 text-3xl font-black text-rose-400 opacity-0">BOF</div>
      <button onclick="APP.openAct('${a.id}')" class="absolute inset-x-0 bottom-0 block bg-gradient-to-t from-black/85 via-black/50 to-transparent p-5 pt-20 text-left text-white">
        <div class="text-xs font-bold uppercase tracking-wider text-white/70">${CATS[a.category] || "✨"} ${esc(a.category || "Autre")} · ${fi(fam(a.by))} ${esc(fam(a.by).name)}</div>
        <div class="mt-1 text-2xl font-black leading-tight">${esc(a.title)}</div>
        <div class="mt-2">${quickInfo(a, true)}</div>
        ${a.description ? `<div class="mt-2 line-clamp-2 text-sm text-white/80">${esc(a.description)}</div>` : ""}
        <div class="mt-2 text-xs font-bold text-white/70">Touche pour les détails ›</div>
      </button>
    </div>
  </div>
  <div class="mt-5 flex items-center justify-center gap-5">
    <button onclick="APP.deckVote(-1)" class="press grid h-16 w-16 place-items-center rounded-full bg-white text-3xl shadow-lg" aria-label="Bof">👎</button>
    <button onclick="APP.deckSkip()" class="press grid h-12 w-12 place-items-center rounded-full bg-white text-lg font-black text-slate-400 shadow" aria-label="Plus tard">↷</button>
    <button onclick="APP.deckVote(1)" class="press grid h-16 w-16 place-items-center rounded-full bg-emerald-500 text-3xl shadow-lg shadow-emerald-500/30" aria-label="J'adore">❤️</button>
  </div>
  <p class="mt-3 text-center text-xs font-semibold text-slate-400">${list.length} à voter · ↷ = plus tard</p>`;
}
function attachDeck() {
  const el = $("#deckCard"); if (!el) return;
  let x0 = null, dx = 0;
  const yes = $("#stampYes"), no = $("#stampNo");
  el.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; dx = 0; el.style.transition = "none"; }, { passive: true });
  el.addEventListener("touchmove", (e) => {
    if (x0 == null) return; dx = e.touches[0].clientX - x0;
    el.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`;
    yes.style.opacity = Math.max(0, Math.min(1, dx / 90)); no.style.opacity = Math.max(0, Math.min(1, -dx / 90));
  }, { passive: true });
  el.addEventListener("touchend", () => {
    if (x0 == null) return; el.style.transition = "";
    if (Math.abs(dx) > 90) deckVote(dx > 0 ? 1 : -1);
    else { el.style.transform = ""; yes.style.opacity = 0; no.style.opacity = 0; }
    x0 = null;
  });
}
function deckVote(v) {
  const el = $("#deckCard"); if (!el) return;
  const id = el.dataset.id;
  el.style.transform = `translateX(${v > 0 ? 130 : -130}%) rotate(${v > 0 ? 20 : -20}deg)`;
  const st = $(v > 0 ? "#stampYes" : "#stampNo"); if (st) st.style.opacity = 1;
  vibrate();
  setTimeout(() => { save("votes", { id: `${id}__${S.me}`, activityId: id, familyId: S.me, value: v }, true); toast(v > 0 ? "❤️ Ajouté à tes envies" : "👎 Noté"); }, 180);
}
function deckSkip() { const el = $("#deckCard"); if (!el) return; (S.skipped ||= []).push(el.dataset.id); renderView(); }
function unskip() { S.skipped = []; renderView(); }

const INDOOR = ["Culture", "Gourmand", "Soirée"];
const isFree = (a) => shortPrice(a.price) === "Gratuit";
const isIndoor = (a) => a.indoor != null ? !!a.indoor : INDOOR.includes(a.category);
const FILTERS = {
  activity: [["all", "Toutes"], ["rain", "🌧️ S'il pleut", isIndoor], ["free", "🆓 Gratuit", isFree], ["kids", "👶 Enfants", (a) => a.kids], ["near", "🚗 < 30 min", (a) => a.driveMin != null && a.driveMin <= 30], ["todo", "📅 À planifier", (a) => !a.date]],
  resto: [["all", "Tous"], ["kids", "👶 Menu enfant", (a) => a.kids], ["groups", "👥 Grands groupes", (a) => a.groups], ["near", "🚗 < 20 min", (a) => a.driveMin != null && a.driveMin <= 20], ["cheap", "💶 € / €€", (a) => ["€", "€€"].includes(a.priceLevel)], ["view", "🌅 Terrasse", (a) => a.terrace]],
};

// ---------- Filtres cumulables : OU à l'intérieur d'un groupe, ET entre les groupes ----------
const priceN = (a) => { if (a.priceNum != null) return a.priceNum; if (isFree(a)) return 0; const m = String(a.price || "").match(/(\d+[.,]?\d*)\s*€/); return m ? parseFloat(m[1].replace(",", ".")) : null; };
const durK = (a) => { const d = String(a.duration || ""); return /soir/i.test(d) ? "eve" : /½|demi/i.test(d) ? "half" : /journ/i.test(d) ? "day" : d ? "short" : ""; };
const driveOf = (a) => (a.atVilla ? 0 : a.driveMin != null ? a.driveMin : a.lat ? withTravel({ ...a }).driveMin : null);
const lte = (v, n) => v != null && v <= n;
const catGroup = (cats) => ({ id: "type", t: "🏷️ Type", o: cats.map((c) => [c, `${CATS[c] || "✨"} ${c}`, (a) => a.category === c]) });
const FG = {
  activity: () => [
    { id: "who", t: "👥 Pour qui", o: [["kids", "👶 Avec les enfants", (a) => a.kids], ["small", "🍼 Tout-petits OK", (a) => a.kids && !(a.minAge > 5) && !a.minHeight], ["teens", "🧑 Ados", (a) => a.kids || lte(a.minAge, 16)], ["adults", "🥂 Entre adultes", (a) => a.adults || a.category === "Soirée"]] },
    { id: "budget", t: "💶 Budget par personne", o: [["free", "🆓 Gratuit", (a) => priceN(a) === 0], ["b25", "Jusqu'à 25 €", (a) => lte(priceN(a), 25)], ["b60", "Jusqu'à 60 €", (a) => lte(priceN(a), 60)]] },
    { id: "trajet", t: "🚗 Trajet depuis la villa", o: [["t15", "🏡 < 15 min", (a) => lte(driveOf(a), 15)], ["t30", "🚗 < 30 min", (a) => lte(driveOf(a), 30)], ["t60", "🛣️ < 1 h", (a) => lte(driveOf(a), 60)]] },
    { id: "duree", t: "⏱️ Durée", o: [["short", "⏱️ 1–2 h", (a) => durK(a) === "short"], ["half", "🌗 ½ journée", (a) => durK(a) === "half"], ["day", "☀️ Journée", (a) => durK(a) === "day"], ["eve", "🌙 Soirée", (a) => durK(a) === "eve"]] },
    { id: "meteo", t: "🌦️ Météo", o: [["rain", "🌧️ S'il pleut", isIndoor], ["heat", "🥵 Quand il fait très chaud", (a) => ["Aquatique", "Plage"].includes(a.category) || isIndoor(a)]] },
    catGroup(["Aquatique", "Excursion", "Culture", "Nature", "Sport", "Loisirs", "Gourmand", "Soirée", "Plage", "Autre"]),
    { id: "plan", t: "📅 Planning", o: [["todo", "📅 Pas encore planifié", (a) => !a.date], ["done", "✅ Déjà planifié", (a) => !!a.date]] },
  ],
  resto: () => [
    { id: "who", t: "👥 Pour qui", o: [["kids", "👶 Menu enfant", (a) => a.kids], ["groups", "👥 Grands groupes", (a) => a.groups], ["adults", "🥂 Ambiance adultes", (a) => a.adults]] },
    { id: "budget", t: "💶 Budget", o: [["cheap", "€ / €€", (a) => ["€", "€€"].includes(a.priceLevel)], ["mid", "€€€", (a) => a.priceLevel === "€€€"], ["lux", "€€€€", (a) => a.priceLevel === "€€€€"]] },
    { id: "trajet", t: "🚗 Trajet", o: [["t15", "🏡 < 15 min", (a) => lte(driveOf(a), 15)], ["t30", "🚗 < 30 min", (a) => lte(driveOf(a), 30)]] },
    { id: "plus", t: "✨ Plus", o: [["terrace", "🌅 Terrasse / vue", (a) => a.terrace], ["book", "📞 On peut réserver", (a) => !!a.booking]] },
    catGroup(["Provençal", "Poisson", "Pizza", "Italien", "Resto plage", "Brasserie", "Burger", "Asiatique", "Gastronomique", "Resto"]),
    { id: "plan", t: "📅 Planning", o: [["todo", "📅 Pas encore prévu", (a) => !a.date], ["done", "✅ Déjà prévu", (a) => !!a.date]] },
  ],
  beach: () => [
    { id: "who", t: "👥 Pour qui", o: [["kids", "👶 Petits enfants", (b) => b.kids && b.pente]] },
    { id: "plage", t: "🏖️ La plage", o: [["sand", "🏖️ Sable", (b) => b.sol === "sable"], ["peb", "🪨 Galets", (b) => b.sol !== "sable"], ["mns", "🛟 Surveillée", (b) => b.mns], ["shade", "🌳 Ombre", (b) => b.ombre], ["snack", "🥪 Snack", (b) => b.snack], ["wc", "🚻 WC / douches", (b) => b.wc || b.douches], ["pub", "🆓 Sans plage privée", (b) => !b.prive]] },
    { id: "acces", t: "🚗 Accès", o: [["park", "🅿️ Parking facile", (b) => /gratuit|grand/i.test(b.parking || "")], ["t20", "🚗 < 20 min", (b) => !b.boat && beachTravel(b).driveMin <= 20], ["t45", "🚗 < 45 min", (b) => !b.boat && beachTravel(b).driveMin <= 45], ["boat", "⛴️ En bateau", (b) => b.boat]] },
    { id: "ambi", t: "🌊 Ambiance", o: [["calm", "🙂 Peu de monde", (b) => b.foule === 1], ["sea", "🌊 Mer calme maintenant", (b) => ((S.beachCond || {})[b.id]?.wave ?? 9) < 0.5]] },
  ],
};
const FQUICK = { activity: ["who:kids", "budget:free", "trajet:t30", "meteo:rain", "who:adults", "duree:short"], resto: ["who:kids", "who:groups", "budget:cheap", "trajet:t15", "plus:terrace"], beach: ["who:kids", "plage:mns", "plage:sand", "acces:park", "ambi:calm"] };
const fState = (k) => ((S.flt ||= {})[k] ||= {});
const fOn = (k, g, id) => !!fState(k)[g]?.has(id);
const fCount = (k) => Object.values(fState(k)).reduce((n, x) => n + x.size, 0);
function fApply(k, list) {
  const st = fState(k), act = FG[k]().map((g) => (st[g.id] && st[g.id].size ? g.o.filter((o) => st[g.id].has(o[0])) : null)).filter(Boolean);
  return act.length ? list.filter((a) => act.every((os) => os.some((o) => o[2](a)))) : list;
}
function fToggle(k, g, id, inSheet) {
  const st = fState(k), x = (st[g] ||= new Set()); x.has(id) ? x.delete(id) : x.add(id); vibrate();
  if (k === "beach") S.bF = null;
  const sc = inSheet && $("#modal .overflow-y-auto") ? $("#modal .overflow-y-auto").scrollTop : 0;
  renderView(); if (inSheet) { filterSheet(k); const m = $("#modal .overflow-y-auto"); if (m) m.scrollTop = sc; }
}
function fClear(k, inSheet) { S.flt[k] = {}; renderView(); if (inSheet) filterSheet(k); }
// Barre de filtres : raccourcis + bouton « Filtres » (tous les critères) + filtres actifs
function filterBar(k, base, n) {
  S.fBase = S.fBase || {}; S.fBase[k] = base;
  const c = fCount(k), gs = FG[k](), lab = (g, id) => (gs.find((x) => x.id === g)?.o.find((o) => o[0] === id) || [])[1];
  const quick = FQUICK[k].map((q) => q.split(":")), extra = Object.entries(fState(k)).flatMap(([g, set]) => [...set].filter((id) => !FQUICK[k].includes(g + ":" + id)).map((id) => [g, id]));
  const chip = ([g, id], on) => `<button onclick="APP.fT('${k}','${g}','${id}')" class="press shrink-0 rounded-full px-3 py-2 text-[13px] font-bold ${on ? "bg-orange-500 text-white shadow" : "bg-white text-slate-700 shadow-sm"}">${on ? "✓ " : ""}${lab(g, id) || id}</button>`;
  return `<div class="-mx-4 mb-2 flex items-center gap-2 overflow-x-auto px-4 pb-1 no-scrollbar">
    <button onclick="APP.filterSheet('${k}')" class="press flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-black shadow ${c ? "bg-slate-900 text-white" : "bg-white text-slate-800"}">⚙️ Filtres${c ? ` <span class="grid h-5 min-w-5 place-items-center rounded-full bg-orange-500 px-1 text-[11px]">${c}</span>` : ""}</button>
    ${extra.map((x) => chip(x, true)).join("")}${quick.map((x) => chip(x, fOn(k, x[0], x[1]))).join("")}
    ${c ? `<button onclick="APP.fClear('${k}')" class="press shrink-0 rounded-full px-3 py-2 text-[13px] font-bold text-rose-600">✕ Effacer</button>` : ""}</div>
  ${c ? `<div class="mb-3 text-xs font-bold text-slate-500">${n} résultat${n > 1 ? "s" : ""} avec ${c} filtre${c > 1 ? "s" : ""}${n ? "" : " · essaie d'en retirer un"}</div>` : ""}`;
}
function filterSheet(k) {
  const base = (S.fBase || {})[k] || [], gs = FG[k](), res = fApply(k, base).length, c = fCount(k);
  sheet(`<h2 class="text-2xl font-black">Filtres${c ? ` <span class="align-middle text-sm font-bold text-orange-600">· ${c} actif${c > 1 ? "s" : ""}</span>` : ""}</h2>${c ? `<button onclick="APP.fClear('${k}',1)" class="mt-1 rounded-full bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-600">✕ Tout effacer</button>` : ""}
    <p class="text-sm text-slate-500">Combine autant de filtres que tu veux. Dans un même groupe, il suffit qu'un des choix corresponde.</p>
    <div class="mt-3 space-y-4 pb-24">${gs.map((g) => { const opts = g.o.map((o) => [o, base.filter(o[2]).length]).filter(([o, n]) => n || fOn(k, g.id, o[0])); if (!opts.length) return "";
      return `<div><div class="mb-1.5 text-xs font-black uppercase tracking-wide text-slate-500">${g.t}</div><div class="flex flex-wrap gap-1.5">${opts.map(([o, n]) => { const on = fOn(k, g.id, o[0]); return `<button onclick="APP.fT('${k}','${g.id}','${o[0]}',1)" class="press rounded-full px-3 py-2 text-[13px] font-bold ${on ? "bg-orange-500 text-white shadow" : "bg-slate-100 text-slate-700"}">${on ? "✓ " : ""}${o[1]} <span class="${on ? "text-white/80" : "text-slate-400"}">${n}</span></button>`; }).join("")}</div></div>`; }).join("")}</div>
    <div class="sticky bottom-0 -mx-5 -mb-5 bg-white/95 px-5 pb-5 pt-3 backdrop-blur"><button onclick="APP.closeSheet()" class="press w-full rounded-2xl ${res ? "bg-slate-900" : "bg-slate-400"} py-4 text-lg font-black text-white">${res ? `Voir ${res} résultat${res > 1 ? "s" : ""}` : "Aucun résultat"}</button></div>`);
}

// (ancien système de filtres, gardé pour compatibilité)
const actF = () => (S.actF ||= new Set());
const applyFilter = (list) => { const fs = FILTERS[curKind()].filter((x) => x[2] && actF().has(x[0])); return fs.length ? list.filter((a) => fs.every((f) => f[2](a))) : list; };
const chipRow = (defs, set, fn) => `<div class="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 no-scrollbar">${defs.map(([id, label]) => { const on = id === "all" ? !set.size : set.has(id); return `<button onclick="APP.${fn}('${id}')" class="press shrink-0 rounded-full px-3.5 py-2 text-xs font-bold ${on ? "bg-slate-900 text-white" : "bg-white text-slate-600 shadow-sm"}">${on && id !== "all" ? "✓ " : ""}${label}</button>`; }).join("")}</div>`;
const toggleIn = (set, id) => { if (id === "all") set.clear(); else set.has(id) ? set.delete(id) : set.add(id); };
const filterChips = () => chipRow(FILTERS[curKind()], actF(), "filter");
const thumb = (a, cls = "h-16 w-16") => `<div class="relative ${cls} shrink-0 overflow-hidden rounded-xl bg-gradient-to-br ${catBg[a.category] || catBg.Autre}">${a.image ? `<img src="${esc(a.image)}" referrerpolicy="no-referrer" loading="lazy" decoding="async" class="h-full w-full object-cover" onerror="this.remove()">` : `<div class="grid h-full place-items-center text-3xl">${CATS[a.category] || "✨"}</div>`}`;
function heartBtn(a) {
  const v = votesOf(a.id);
  return `<button onclick="event.stopPropagation();APP.quickHeart('${a.id}')" class="press flex shrink-0 flex-col items-center rounded-2xl px-2 py-1.5 ${v.mine > 0 ? "bg-rose-50" : "bg-slate-50"}" aria-label="J'aime"><span class="text-2xl leading-none ${v.mine > 0 ? "" : "opacity-30 grayscale"}">❤️</span><span class="text-[11px] font-black ${v.mine > 0 ? "text-rose-600" : "text-slate-400"}">${v.up}</span></button>`;
}
function quickHeart(id) { const v = votesOf(id); vibrate(); vote(id, 1); toast(v.mine > 0 ? "Vote retiré" : "❤️ Tu aimes !"); }
function viewRanking(toVote) {
  const nv = new Set((toVote || []).map((a) => a.id));
  if (!kindActs().length) return card(`<div class="py-6 text-center"><div class="text-5xl">${curKind() === "resto" ? "🍽️" : "🏖️"}</div><p class="mt-2 font-bold">Rien dans la liste commune</p><p class="text-sm text-slate-500">Propose une idée ou pioche dans les idées autour de Mougins.</p><div class="mt-4 grid gap-2">${btn("＋ Proposer", "APP.openPropose()", "bg-orange-500 text-white")}${btn("💡 Voir les idées", "APP.actTab('ideas')", "bg-orange-50 text-orange-700")}</div></div>`);
  const all = sortedActs().filter((a) => kindOf(a) === curKind()), list = fApply(curKind(), all);
  ensurePhotos(list);
  return `${filterBar(curKind(), all, list.length)}
  <div class="space-y-2">${list.map((a, i) => {
    const v = votesOf(a.id);
    const lovers = v.list.filter((x) => x.value > 0).map((x) => fi(fam(x.familyId)));
    return `<div onclick="APP.openAct('${a.id}')" class="press flex w-full cursor-pointer items-center gap-3 rounded-2xl bg-white p-2.5 text-left shadow-sm">
      ${thumb(a)}<span class="absolute left-1 top-1 grid h-5 min-w-5 place-items-center rounded-full ${i < 3 ? "bg-amber-400 text-slate-900" : "bg-black/60 text-white"} px-1 text-[11px] font-black">${i + 1}</span></div>
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-1.5"><span class="truncate font-bold">${esc(a.title)}</span>${nv.has(a.id) ? `<span class="shrink-0 rounded-full bg-orange-500 px-1.5 py-0.5 text-[10px] font-black text-white">À voter</span>` : ""}</div>
        ${a.date ? `<div class="text-xs font-bold text-emerald-700">📅 ${esc(whenLabel(a))}</div>` : ""}
        <div class="mt-1">${quickInfo(a)}</div>
        <div class="mt-1 flex items-center gap-1 text-xs">${lovers.length ? `<span class="tracking-tight">${lovers.join("")}</span><span class="text-slate-400">aime${lovers.length > 1 ? "nt" : ""}</span>` : `<span class="text-slate-400">Pas encore de vote</span>`}</div>
      </div>
      ${heartBtn(a)}
    </div>`;
  }).join("") || `<p class="py-6 text-center text-sm text-slate-500">Rien avec ce filtre.</p>`}</div>`;
}

// Vraies photos : récupérées automatiquement pour ce qui n'en a pas (une seule fois)
const imgCache = (() => { try { return JSON.parse(localStorage.getItem("vac_imgs") || "{}"); } catch { return {}; } })();
let photoQueue = [], photoBusy = 0;
let routeFixing = false;
async function fixRoutes() {
  if (routeFixing) return; routeFixing = true;
  const v = settings().villa;
  for (const a of S.data.activities.filter((x) => x.driveEst && x.lat != null && !x.routeTried).slice(0, 5)) {
    try {
      const d = await api("GET", null, `?route=${a.lat},${a.lon}&vlat=${v.lat}&vlon=${v.lon}`, "/api/preview");
      const cur = S.data.activities.find((x) => x.id === a.id); if (!cur) continue;
      const { driveEst, ...clean } = cur;
      await save("activities", d.driveMin ? { ...clean, driveMin: d.driveMin, driveKm: d.driveKm } : { ...clean, driveMin: null, driveKm: null, routeTried: true }, true);
    } catch {}
  }
  routeFixing = false;
}
function ensurePhotos(list) {
  setTimeout(fixRoutes, 1500);
  list.filter((a) => ((!a.image && !a.imgTried) || (a.lat == null && !a.geoTried)) && !photoQueue.includes(a)).slice(0, 8).forEach((a) => photoQueue.push(a));
  pumpPhotos();
}
async function pumpPhotos() {
  while (photoBusy < 2 && photoQueue.length) {
    const a = photoQueue.shift(); photoBusy++;
    (async () => {
      try {
        const cur = S.data.activities.find((x) => x.id === a.id); if (!cur || (cur.image && cur.lat != null)) return;
        const d = await api("GET", null, `?name=${encodeURIComponent(a.title.replace(/\s*\(.*\)/, "") + (a.place ? " " + a.place.split(",").slice(-1)[0] : ""))}&ai=0`, "/api/preview");
        const fresh = S.data.activities.find((x) => x.id === a.id); if (!fresh) return;
        const geo = fresh.lat == null && d.lat != null ? { lat: d.lat, lon: d.lon, place: fresh.place || d.place || "", driveMin: d.driveMin ?? null, driveKm: d.driveKm ?? null, driveEst: undefined } : {};
        await save("activities", { ...fresh, ...geo, geoTried: true, image: fresh.image || d.image || "", imgTried: true, ...(fresh.phone || !d.phone ? {} : { phone: d.phone }), ...(fresh.hours || !d.hours ? {} : { hours: d.hours }) }, true);
      } catch {} finally { photoBusy--; pumpPhotos(); }
    })();
  }
}
let ideaBusy = false;
async function ideaPhotos() {
  if (ideaBusy) return; ideaBusy = true;
  const todo = ideasList().filter((x) => imgCache[x.title] === undefined);
  await Promise.all([0, 1, 2].map(async (w) => { for (let i = w; i < todo.length; i += 3) { const x = todo[i];
    try { let d = await api("GET", null, `?name=${encodeURIComponent(x.title.replace(/\s*\(.*\)/, ""))}&ai=0`, "/api/preview");
      if (!d.image && x.photoQ) d = await api("GET", null, `?name=${encodeURIComponent(x.photoQ.replace(/ Côte d’Azur$/, ""))}&ai=0`, "/api/preview");
      imgCache[x.title] = d.image || ""; } catch { imgCache[x.title] = ""; }
    try { localStorage.setItem("vac_imgs", JSON.stringify(imgCache)); } catch {}
    document.querySelectorAll(`[data-idea="${CSS.escape(x.title)}"]`).forEach((el) => { if (imgCache[x.title]) el.innerHTML = `<img src="${esc(imgCache[x.title])}" referrerpolicy="no-referrer" class="h-full w-full object-cover" onerror="this.remove()">`; });
  } }));
  ideaBusy = false;
}

function viewIdeas() {
  const allI = remainingIdeas().map((x) => withTravel({ ...x })), ideas = fApply(curKind(), allI);
  setTimeout(ideaPhotos, 300);
  if (!allI.length) return card(`<div class="py-6 text-center"><div class="text-5xl">✅</div><p class="mt-2 font-bold">Toutes les idées ont été proposées</p></div>`);
  const R = curKind() === "resto";
  return `${filterBar(curKind(), allI, ideas.length)}<div class="grid grid-cols-2 gap-3">${ideas.map((x) => `<div class="flex flex-col overflow-hidden rounded-3xl bg-white shadow-sm">
    <button onclick="APP.openIdea(${x.i})" class="press block text-left"><div data-idea="${esc(x.title)}" class="grid h-28 place-items-center overflow-hidden bg-gradient-to-br ${catBg[x.category] || catBg.Autre} text-5xl">${imgCache[x.title] ? `<img src="${esc(imgCache[x.title])}" referrerpolicy="no-referrer" loading="lazy" class="h-full w-full object-cover" onerror="this.remove()">` : CATS[x.category]}</div>
    <div class="p-3 pb-1"><div class="font-bold leading-tight">${esc(x.title)}</div><div class="mt-1.5">${quickInfo(withTravel({ ...x, visibility: "public" }))}</div></div></button>
    <div class="mt-auto grid grid-cols-2 gap-1 p-3 pt-2"><button onclick="APP.proposeIdea(${x.i},true)" class="press rounded-xl bg-slate-100 py-2 text-xs font-bold">🔒 Perso</button><button onclick="APP.proposeIdea(${x.i})" class="press rounded-xl bg-orange-500 py-2 text-xs font-bold text-white">🌍 Commune</button></div></div>`).join("")}</div>
  ${R ? `<p class="mt-3 px-2 text-xs text-slate-400">👥 = accepte les grands groupes. Infos des offices de tourisme : réservez à l'avance pour ~30 personnes.</p>` : ""}`;
}
// Infos pratiques (sélection décembre 2026) : alerte, points forts, durée, âge, réservation, conseils, liens
function practical(x) {
  if (!x) return "";
  const lines = [x.durationTxt && `⏱️ ${esc(x.durationTxt)}`, x.driveTxt && `🚦 ${esc(x.driveTxt)} de route selon le trafic`, x.minAge && `👶 Dès ${x.minAge} ans`, x.minHeight && `📏 Taille min. ${x.minHeight} cm`,
    x.adults && `🥂 Plutôt pour les adultes`, x.booking && `📞 Réservation : ${esc(x.booking)}`, x.contact && `☎️ ${esc(x.contact)}`].filter(Boolean);
  const btn = (u, l) => (safeUrl(u) ? `<a href="${esc(safeUrl(u))}" target="_blank" rel="noopener" class="press rounded-2xl bg-white py-2.5 text-center text-sm font-bold text-slate-700 shadow-sm ring-1 ring-slate-100">${l}</a>` : "");
  const links = [btn(x.ticket, "🎟️ Billetterie"), btn(x.maps, "🗺️ Google Maps")].filter(Boolean);
  if (!lines.length && !x.tips && !x.alert && !(x.highlights || []).length && !links.length) return "";
  return `${x.alert ? `<div class="mt-3 rounded-2xl bg-amber-50 p-3 text-sm font-bold text-amber-800">⚠️ ${esc(x.alert)}</div>` : ""}
    ${(x.highlights || []).length ? `<div class="mt-3 flex flex-wrap gap-1.5">${x.highlights.map((h) => `<span class="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-800">${esc(h)}</span>`).join("")}</div>` : ""}
    ${lines.length ? `<div class="mt-3 space-y-1 rounded-2xl bg-slate-50 p-3 text-sm text-slate-700">${lines.map((l) => `<div>${l}</div>`).join("")}</div>` : ""}
    ${x.tips && x.tips !== x.alert ? `<div class="mt-2 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-900"><b>💡 Bon à savoir</b><br>${esc(x.tips)}</div>` : ""}
    ${(x.steps || []).length ? `<div class="mt-2 rounded-2xl bg-white p-3 text-sm ring-1 ring-slate-100"><b>🚶 Itinéraire conseillé</b><ol class="mt-1 list-decimal space-y-0.5 pl-5 text-slate-700">${x.steps.map((t) => `<li>${esc(t)}</li>`).join("")}</ol></div>` : ""}
    ${links.length ? `<div class="mt-2 grid ${links.length > 1 ? "grid-cols-2" : "grid-cols-1"} gap-2">${links.join("")}</div>` : ""}
    ${x.src ? `<p class="mt-2 text-[11px] text-slate-400">Infos relevées en décembre 2026 : prix, horaires et accès 2027 à reconfirmer.</p>` : ""}`;
}
function openIdea(i) {
  const x = ideasList()[i];
  sheet(`<div class="-mx-5 -mt-5 mb-4 grid h-44 place-items-center overflow-hidden rounded-t-[28px] bg-gradient-to-br ${catBg[x.category] || catBg.Autre} text-7xl">${imgCache[x.title] ? `<img src="${esc(imgCache[x.title])}" referrerpolicy="no-referrer" class="h-full w-full object-cover" onerror="this.remove()">` : CATS[x.category]}</div>
    <div class="text-xs font-bold text-slate-500">${esc(x.category)}${x.kids ? " · 👶 enfants" : ""}</div><h2 class="text-2xl font-black leading-tight">${esc(x.title)}</h2>
    <div class="mt-2 space-y-1 text-sm text-slate-600"><div>📍 ${esc(x.place)}</div>${x.lat ? `<div>🚗 ~${withTravel({ ...x }).driveMin} min · ${withTravel({ ...x }).driveKm} km depuis la villa</div>` : ""}${x.price ? `<div>💶 ${esc(x.price)}</div>` : ""}${x.priceLevel ? `<div>💶 ${x.priceLevel}</div>` : ""}${x.groups ? `<div>👥 Accepte les grands groupes</div>` : ""}</div>
    <p class="mt-3 text-[15px] text-slate-700">${esc(x.description)}</p>
    ${practical(x)}
    ${x.url ? `<a href="${esc(x.url)}" target="_blank" class="mt-3 block text-sm font-bold text-sky-700">🔗 Site officiel ↗</a>` : ""}
    <div class="mt-5 grid grid-cols-2 gap-2"><button onclick="APP.closeSheet();APP.proposeIdea(${i},true)" class="press rounded-2xl bg-slate-100 py-4 font-bold">🔒 Liste perso</button><button onclick="APP.closeSheet();APP.proposeIdea(${i})" class="press rounded-2xl bg-orange-500 py-4 font-bold text-white">🌍 Liste commune</button></div>`);
}


async function vote(aid, value) {
  if (kidNo("Voter")) return;
  vibrate();
  const id = `${aid}__${S.me}`;
  const cur = S.data.votes.find((x) => x.id === id);
  if (cur && cur.value === value) return remove("votes", id);
  save("votes", { id, activityId: aid, familyId: S.me, value }, true);
}

// --- Proposer ---
function guessCat(t, kind) {
  t = (t || "").toLowerCase();
  if ((kind || curKind()) === "resto") {
    const rr = [["Pizza", /pizz/], ["Resto plage", /plage|beach|pieds dans/], ["Poisson", /poisson|fruits de mer|bouillabaisse|sushi|seafood|fish/], ["Italien", /itali|pasta|trattoria/], ["Burger", /burger/], ["Asiatique", /asia|thaï|thai|japon|sushi|chinois|wok|vietnam/], ["Gastronomique", /gastronom|étoil|michelin/], ["Provençal", /proven|niçois|terroir/], ["Brasserie", /brasserie|bistro|café/]];
    for (const [c, re] of rr) if (re.test(t)) return c;
    return "Resto";
  }
  const rules = [["Aquatique", /aqua|toboggan|water ?park|piscine|splash/], ["Plage", /plage|beach|crique|baignade/], ["Excursion", /bateau|île|ile |croisi|excursion|ferry|monaco|verdon|journée/], ["Culture", /musée|museum|château|parfum|fragonard|vieille ville|village|église|expo/], ["Nature", /parc|randonn|forêt|lac|jardin|nature|balade/], ["Sport", /kayak|vélo|vtt|golf|accrobranche|luge|paddle|tennis|escalade|karting/], ["Gourmand", /restaurant|marché|glace|dégustation|vin|pizza|brunch|resto/], ["Soirée", /soirée|bar|concert|feu d'artifice|cinéma|pétanque|apéro/]];
  for (const [c, re] of rules) if (re.test(t)) return c;
  return "Autre";
}
function openPropose(prefill) {
  const p = prefill || {};
  const edit = !!p.id;
  const kind = p.kind || curKind(), R = kind === "resto";
  const cat = p.category || (R ? "Resto" : "Autre");
  const vis = p.visibility || (S.actTab === "mine" ? "private" : "public");
  sheet(`
    <h2 class="text-2xl font-black">${edit ? "Modifier" : R ? "Nouveau resto" : "Nouvelle activité"}</h2>
    <form id="pform" onsubmit="APP.submitAct(event)" class="mt-4 space-y-4">
      <input type="hidden" name="id" value="${esc(p.id || "")}"><input type="hidden" name="image" value="${esc(p.image || "")}">
      <input type="hidden" name="lat" value="${esc(p.lat ?? "")}"><input type="hidden" name="lon" value="${esc(p.lon ?? "")}">
      <input type="hidden" name="driveMin" value="${esc(p.driveMin ?? "")}"><input type="hidden" name="driveKm" value="${esc(p.driveKm ?? "")}">
      <input type="hidden" name="category" value="${esc(cat)}"><input type="hidden" name="kind" value="${kind}"><input type="hidden" name="visibility" value="${vis}">
      <div class="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1" id="pvis">${[["private", "🔒 Liste perso"], ["public", "🌍 Liste commune"]].map(([v, l]) => `<button type="button" data-v="${v}" onclick="APP.pickVis('${v}')" class="press rounded-xl py-2.5 text-sm font-bold ${v === vis ? "bg-white shadow-sm" : "text-slate-500"}">${l}</button>`).join("")}</div>
      <div id="pwhen" class="${vis === "public" ? "" : "hidden"}">${whenPicker(p.date || "", p.date ? momentOf(p)[0] : "", p.time || "")}</div>
      <div id="pstep1" class="${edit ? "hidden" : ""}">
        <div class="rounded-3xl bg-orange-50 p-4">
          <div class="font-bold">🔎 Tape le nom ou colle un lien</div>
          <p class="text-sm text-slate-500">Photo, adresse, trajet${R ? ", téléphone et horaires" : " et infos"} se remplissent tout seuls.</p>
          <input name="url" id="purl" type="text" autocomplete="off" autocapitalize="sentences" enterkeyhint="search" value="${esc(p.url || "")}" placeholder="${R ? "Ex : La Petite Maison Nice" : "Ex : Aquasplash Antibes"}" onkeydown="if(event.key==='Enter'){event.preventDefault();APP.searchAny()}" class="mt-3 w-full rounded-2xl bg-white px-4 py-4 text-base outline-none ring-2 ring-orange-200 focus:ring-orange-400">
          <div class="mt-2 grid grid-cols-2 gap-2"><button type="button" onclick="APP.searchAny()" class="press rounded-2xl bg-orange-500 py-3 font-bold text-white">🔎 Chercher</button><button type="button" onclick="APP.pasteLink()" class="press rounded-2xl bg-white py-3 font-bold text-orange-700 ring-1 ring-orange-200">📋 Coller un lien</button></div>
          <p id="pstatus" class="mt-2 text-center text-xs font-semibold text-slate-400"></p>
        </div>
        <button type="button" onclick="APP.showDetails(true)" class="mt-3 w-full py-2 text-sm font-bold text-slate-500">Pas de lien ? Écrire à la main ›</button>
      </div>
      <div id="pdetails" class="${edit ? "" : "hidden"} space-y-4">
        <div id="pimg" class="${p.image ? "" : "hidden"} relative -mx-1 overflow-hidden rounded-2xl">${p.image ? `<img src="${esc(p.image)}" referrerpolicy="no-referrer" class="h-40 w-full object-cover" onerror="this.parentElement.classList.add('hidden')">` : ""}</div>
        ${field("title", "Nom *", p.title, R ? "Ex : La Petite Plage" : "Ex : Journée aux îles de Lérins", true)}
        <div><div class="mb-2 text-sm font-bold text-slate-600">Type</div>
          <div class="-mx-5 flex gap-2 overflow-x-auto px-5 no-scrollbar" id="pcats">${(R ? RESTO_CATS : ACT_CATS).map((c) => [c, CATS[c]]).map(([c, i]) => `<button type="button" data-c="${c}" onclick="APP.pickCat('${c}')" class="press shrink-0 rounded-full px-3 py-2 text-sm font-bold ${c === cat ? "bg-slate-900 text-white" : "bg-slate-100"}">${i} ${c}</button>`).join("")}</div></div>
        <label class="block"><span class="text-sm font-bold text-slate-600">📍 Où ?</span>
          <div class="mt-1 flex gap-2"><input name="place" value="${esc(p.place || "")}" placeholder="Ville ou adresse" onchange="APP.calcRoute()" class="min-w-0 flex-1 rounded-2xl bg-slate-100 px-4 py-3 outline-none focus:ring-2 focus:ring-orange-300">
          <button type="button" onclick="APP.calcRoute()" class="press shrink-0 rounded-2xl bg-slate-900 px-4 text-sm font-bold text-white">🚗</button></div>
          <span id="proute" class="mt-1 block text-xs font-semibold text-emerald-700">${p.driveMin ? `🚗 ${p.driveMin} min · ${p.driveKm} km depuis la villa` : ""}</span></label>
        ${R ? `<div><div class="mb-2 text-sm font-bold text-slate-600">💶 Gamme de prix</div><input type="hidden" name="priceLevel" value="${esc(p.priceLevel || "")}">
          <div class="grid grid-cols-4 gap-2" id="plvl">${PRICE_LEVELS.map((l) => `<button type="button" data-l="${l}" onclick="APP.pickLvl('${l}')" class="press rounded-xl py-2.5 text-sm font-black ${p.priceLevel === l ? "bg-slate-900 text-white" : "bg-slate-100"}">${l}</button>`).join("")}</div></div>
        <div class="grid grid-cols-1 gap-2">${[["groups", "👥 Accepte les grands groupes", p.groups], ["booking", "📞 Réserver à l'avance", p.booking], ["terrace", "🌅 Terrasse / vue", p.terrace]].map(([n, l, v]) => `<label class="flex items-center justify-between rounded-2xl bg-slate-100 px-4 py-3"><span class="text-sm font-semibold">${l}</span><input type="checkbox" name="${n}" ${v ? "checked" : ""} class="h-6 w-6 accent-orange-500"></label>`).join("")}</div>` : ""}
        ${R ? `<div class="grid grid-cols-2 gap-3">${field("phone", "📞 Téléphone", p.phone, "04 93 …")}${field("closed", "🚫 Fermé le", p.closed || "", "Ex : lundi")}</div><input type="hidden" name="hours" value="${esc(p.hours || "")}">`
          : `<div class="grid grid-cols-2 gap-3"><label class="block"><span class="text-sm font-bold text-slate-600">👶 Âge minimum</span><input name="minAge" type="number" inputmode="numeric" min="0" max="18" value="${esc(p.minAge || "")}" placeholder="Tous âges" class="mt-1 w-full rounded-2xl bg-slate-100 px-4 py-3 outline-none"></label>
          <label class="block"><span class="text-sm font-bold text-slate-600">🌧️ S'il pleut</span><span class="mt-1 flex h-[48px] items-center justify-between rounded-2xl bg-slate-100 px-4"><span class="text-sm">À l'intérieur</span><input type="checkbox" name="indoor" ${(p.indoor ?? INDOOR.includes(cat)) ? "checked" : ""} class="h-6 w-6 accent-orange-500"></span></label></div><input type="hidden" name="phone" value="${esc(p.phone || "")}">`}
        <div class="${R ? "hidden" : ""}"><div class="mb-2 text-sm font-bold text-slate-600">⏱️ Durée</div><input type="hidden" name="duration" value="${esc(p.duration || "")}">
          <div class="flex flex-wrap gap-2" id="pdur">${DURATIONS.map((d) => `<button type="button" data-d="${d}" onclick="APP.pickDur('${d}')" class="press rounded-full px-3 py-2 text-sm font-bold ${p.duration === d ? "bg-slate-900 text-white" : "bg-slate-100"}">${d}</button>`).join("")}</div></div>
        <div class="grid grid-cols-2 gap-3">${field("price", R ? "💶 Prix moyen" : "💶 Prix", p.price, R ? "Ex : 35 €/pers" : "Ex : 20 €/pers")}
          <label class="block"><span class="text-sm font-bold text-slate-600">👶 Enfants</span><span class="mt-1 flex h-[48px] items-center justify-between rounded-2xl bg-slate-100 px-4"><span class="text-sm">${R ? "Menu enfant" : "Adapté"}</span><input type="checkbox" name="kids" ${p.kids || !edit ? "checked" : ""} class="h-6 w-6 accent-orange-500"></span></label></div>
        <label class="block"><span class="text-sm font-bold text-slate-600">Pourquoi c'est sympa ?</span>
          <textarea name="description" rows="3" class="mt-1 w-full rounded-2xl bg-slate-100 px-4 py-3 outline-none focus:ring-2 focus:ring-orange-300" placeholder="Infos utiles, horaires, conseils…">${esc(p.description || "")}</textarea></label>
        ${edit ? `<input type="hidden" name="url_edit" value="1">${field("url2", "🔗 Lien", p.url, "https://…")}` : ""}
        <button class="press w-full rounded-2xl bg-orange-500 py-4 text-lg font-black text-white shadow-lg shadow-orange-500/30" id="psubmit">${edit ? "Enregistrer" : vis === "private" ? "🔒 Ajouter à ma liste perso" : "🌍 Ajouter à la liste commune"}</button>
      </div>
    </form>`);
  const u = $("#purl");
  if (u) { u.addEventListener("paste", () => setTimeout(fetchPreview, 50)); u.addEventListener("input", () => { clearTimeout(u._t); if (/^https?:\/\//i.test(u.value.trim())) u._t = setTimeout(fetchPreview, 600); }); if (!edit) setTimeout(() => u.focus(), 250); }
}
// Choix du moment, OBLIGATOIRE pour la liste commune : jour + moment (matin, midi, après-midi, soir) + heure
const MOMENTS = [["matin", "🌅 Matin", "matin", "09:30"], ["midi", "🍽️ Midi", "aprem", "12:30"], ["aprem", "☀️ Après-midi", "aprem", "14:00"], ["soir", "🌙 Soir", "soir", "19:30"]];
const momentOf = (a) => (a.moment ? MOMENTS.find((m) => m[0] === a.moment) : MOMENTS.find((m) => m[0] === (a.part === "aprem" ? "aprem" : a.part))) || MOMENTS[2];
const whenLabel = (a) => (a.date ? `${dayLabel(a.date)} ${momentOf(a)[1].split(" ").slice(1).join(" ").toLowerCase()}${a.time ? " " + String(a.time).replace(":", "h") : ""}` : "");
function whenPicker(day, mom, time) {
  return `<div class="rounded-2xl bg-orange-50 p-3 ring-1 ring-orange-200"><div class="mb-2 text-sm font-black">📅 Quand ? <span class="font-semibold text-rose-600">obligatoire</span></div>
    <input type="hidden" name="wday" value="${day}"><input type="hidden" name="wmom" value="${mom}">
    <div class="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-1 no-scrollbar">${DAYS.map((d) => `<button type="button" data-wd="${d}" onclick="APP.pickWhen('wday','${d}')" class="press shrink-0 rounded-full px-3 py-2 text-xs font-bold ${d === day ? "bg-slate-900 text-white" : "bg-white"}">${dayLabel(d)}</button>`).join("")}</div>
    <div class="mt-2 grid grid-cols-4 gap-1.5">${MOMENTS.map(([id, l]) => `<button type="button" data-wm="${id}" onclick="APP.pickWhen('wmom','${id}')" class="press rounded-xl px-1 py-2 text-[11px] font-bold ${id === mom ? "bg-orange-500 text-white" : "bg-white"}">${l}</button>`).join("")}</div>
    <label class="mt-2 flex items-center justify-between rounded-xl bg-white px-3 py-2"><span class="text-sm font-bold">🕐 Heure</span><input type="time" name="wtime" value="${time || ""}" step="900" class="bg-transparent text-right text-base font-black outline-none"></label>
    <div id="wclash" class="mt-2 text-xs font-bold text-amber-700">${clashTxt(day, mom)}</div></div>`;
}
function clashTxt(day, mom, exceptId) { if (!day || !mom) return ""; const part = (MOMENTS.find((m) => m[0] === mom) || [])[2]; const o = pubActs().filter((a) => a.date === day && a.part === part && a.id !== exceptId); return o.length ? `🔀 Déjà prévu sur ce créneau : ${o.map((a) => esc(a.title)).join(", ")}. Chacun pourra choisir où il va.` : ""; }
function pickWhen(k, v) {
  const f = document.querySelector("#modal form"); if (!f) return;
  const prevDefault = (MOMENTS.find((m) => m[0] === f.wmom.value) || [])[3];
  f[k].value = v;
  if (k === "wday" && !f.wmom.value) f.wmom.value = f.kind && f.kind.value === "resto" ? "soir" : "aprem";
  const def = (MOMENTS.find((m) => m[0] === f.wmom.value) || [])[3];
  if (def && (!f.wtime.value || f.wtime.value === prevDefault)) f.wtime.value = def;
  f.querySelectorAll("[data-wd]").forEach((b) => { const on = b.dataset.wd === f.wday.value; b.classList.toggle("bg-slate-900", on); b.classList.toggle("text-white", on); b.classList.toggle("bg-white", !on); });
  f.querySelectorAll("[data-wm]").forEach((b) => { const on = b.dataset.wm === f.wmom.value; b.classList.toggle("bg-orange-500", on); b.classList.toggle("text-white", on); b.classList.toggle("bg-white", !on); });
  const c = f.querySelector("#wclash"); if (c) c.innerHTML = clashTxt(f.wday.value, f.wmom.value, f.id && f.id.value);
}
// Lit le moment choisi ; affiche une erreur si incomplet
function getWhen(f) {
  const day = f.wday && f.wday.value, mom = f.wmom && f.wmom.value, time = f.wtime && f.wtime.value;
  if (!day || !mom || !time) { toast(!day ? "📅 Choisis le jour" : !mom ? "📅 Choisis le moment" : "🕐 Indique l'heure"); f.querySelector("[name=wday]")?.closest("div")?.scrollIntoView({ behavior: "smooth", block: "center" }); return null; }
  const m = MOMENTS.find((x) => x[0] === mom);
  return { date: day, part: m[2], moment: mom, time };
}
// Petite fenêtre « Quand ? » réutilisable (partage, idées, plages)
function askWhen(title, sub, kind, cb, pre, btnLabel) {
  S._whenCb = cb;
  sheet(`<h2 class="text-xl font-black">${title}</h2><p class="text-sm text-slate-500">${sub}</p>
    <form onsubmit="event.preventDefault();APP.whenOk(this)" class="mt-4 space-y-4"><input type="hidden" name="kind" value="${kind}"><input type="hidden" name="id" value="${(pre && pre.id) || ""}">
      ${whenPicker((pre && pre.date) || "", (pre && pre.moment) || "", (pre && pre.time) || "")}
      <button class="press w-full rounded-2xl bg-orange-500 py-4 text-lg font-black text-white">${btnLabel || "🌍 Proposer au groupe"}</button></form>`);
}
function whenOk(f) { const w = getWhen(f); if (!w) return; const cb = S._whenCb; S._whenCb = null; closeSheet(); cb && cb(w); }
function pickVis(v) {
  const f = $("#pform"); if (!f) return; f.visibility.value = v;
  const w = $("#pwhen"); if (w) w.classList.toggle("hidden", v !== "public");
  document.querySelectorAll("#pvis [data-v]").forEach((b) => { const on = b.dataset.v === v; b.classList.toggle("bg-white", on); b.classList.toggle("shadow-sm", on); b.classList.toggle("text-slate-500", !on); });
  const sb = $("#psubmit"); if (sb && !f.id.value) sb.textContent = v === "private" ? "🔒 Ajouter à ma liste perso" : "🌍 Ajouter à la liste commune";
}
function pickLvl(l) {
  const f = $("#pform"); if (!f) return; f.priceLevel.value = f.priceLevel.value === l ? "" : l;
  document.querySelectorAll("#plvl [data-l]").forEach((b) => { const on = b.dataset.l === f.priceLevel.value; b.classList.toggle("bg-slate-900", on); b.classList.toggle("text-white", on); b.classList.toggle("bg-slate-100", !on); });
}
function pickDur(d) {
  const f = $("#pform"); if (!f) return; f.duration.value = f.duration.value === d ? "" : d;
  document.querySelectorAll("#pdur [data-d]").forEach((b) => { const on = b.dataset.d === f.duration.value; b.classList.toggle("bg-slate-900", on); b.classList.toggle("text-white", on); b.classList.toggle("bg-slate-100", !on); });
}
function showDetails(focus) {
  $("#pdetails")?.classList.remove("hidden");
  if (focus) { $("#pstep1")?.classList.add("hidden"); setTimeout(() => $("#pform").title.focus(), 50); }
}
function pickCat(c) {
  const f = $("#pform"); if (!f) return; f.category.value = c;
  document.querySelectorAll("#pcats [data-c]").forEach((b) => { const on = b.dataset.c === c; b.classList.toggle("bg-slate-900", on); b.classList.toggle("text-white", on); b.classList.toggle("bg-slate-100", !on); });
}
async function pasteLink() {
  const u = $("#purl");
  try { const t = await navigator.clipboard.readText(); if (t) { u.value = t.trim(); fetchPreview(); return; } } catch {}
  u.focus(); toast("Appuie longuement dans le champ puis « Coller »");
}
function field(name, label, val, ph, req) {
  return `<label class="block"><span class="text-sm font-bold text-slate-600">${label}</span><input name="${name}" value="${esc(val || "")}" placeholder="${esc(ph || "")}" ${req ? "required" : ""} class="mt-1 w-full rounded-2xl bg-slate-100 px-4 py-3 outline-none focus:ring-2 focus:ring-orange-300"></label>`;
}
async function fetchPreview() {
  const f = $("#pform"); if (!f) return;
  const url = f.url.value.trim();
  if (!/^https?:\/\//i.test(url) || fetchPreview._last === url) return;
  fetchPreview._last = url;
  const st = $("#pstatus"); st.textContent = "⏳ L'IA lit la page : photo, prix, horaires, trajet… (quelques secondes)"; st.className = "mt-2 text-center text-xs font-semibold text-orange-600";
  const v = settings().villa;
  try {
    const d = await api("GET", null, `?url=${encodeURIComponent(url)}&vlat=${v.lat}&vlon=${v.lon}&kind=${f.kind ? f.kind.value : ""}`, "/api/preview");
    if (d.title && !f.title.value) f.title.value = d.title.replace(/\s*[|–-]\s*(Airbnb|Booking\.com|Tripadvisor|GetYourGuide).*$/i, "");
    if (d.description && !f.description.value) f.description.value = d.description;
    if (d.price && !f.price.value) f.price.value = d.price + (d.currency ? " " + d.currency : "");
    if (d.place && !f.place.value) f.place.value = d.place;
    fillFrom(d);
    if (["Autre", "Resto"].includes(f.category.value)) pickCat(guessCat((f.title.value || "") + " " + (d.description || "") + " " + url));
    showDetails(false);
    setRoute(d);
    const got = [d.title && "titre", d.image && "photo", d.description && "description", d.price && "prix", d.duration && "durée", typeof d.kids === "boolean" && "enfants", d.hours && "horaires", d.phone && "téléphone", d.driveMin && "trajet"].filter(Boolean);
    st.textContent = got.length ? `✅ ${d.ai ? "🤖 " : ""}Trouvé : ${got.join(", ")}.${d.driveMin ? "" : " Ajoute le lieu pour le trajet."}` : "Le site bloque la lecture automatique : complète à la main 🙏";
    st.className = "mt-2 text-center text-xs font-semibold " + (got.length ? "text-emerald-600" : "text-slate-500"); if (!got.length) showDetails(false);
  } catch { st.textContent = "Impossible de lire ce lien, complète à la main."; st.className = "mt-2 text-center text-xs text-slate-500"; showDetails(false); }
}
function searchAny() {
  const f = $("#pform"); if (!f) return; const q = f.url.value.trim();
  if (!q) return toast("Tape un nom ou colle un lien");
  if (/^https?:\/\//i.test(q)) return fetchPreview();
  fetchByName(q);
}
async function fetchByName(q) {
  const f = $("#pform"); if (!f) return;
  const st = $("#pstatus"); st.textContent = "⏳ Je cherche photo, adresse et trajet…"; st.className = "mt-2 text-center text-xs font-semibold text-orange-600";
  const v = settings().villa;
  try {
    const d = await api("GET", null, `?name=${encodeURIComponent(q)}&vlat=${v.lat}&vlon=${v.lon}&kind=${f.kind ? f.kind.value : ""}`, "/api/preview");
    f.url.value = d.url || "";
    if (!f.title.value) f.title.value = q.charAt(0).toUpperCase() + q.slice(1);
    fillFrom(d);
    if (["Autre", "Resto"].includes(f.category.value)) pickCat(guessCat(q + " " + (d.description || "") + " " + (d.cuisine || "")));
    showDetails(false); setRoute(d);
    const got = [d.image && "photo", d.place && "adresse", d.driveMin && "trajet", d.price && "prix", typeof d.kids === "boolean" && "enfants", d.phone && "téléphone", d.hours && "horaires", d.description && "description"].filter(Boolean);
    st.textContent = got.length ? `✅ Trouvé : ${got.join(", ")}. Vérifie et complète si besoin.` : "Rien trouvé automatiquement : complète à la main 🙏";
    st.className = "mt-2 text-center text-xs font-semibold " + (got.length ? "text-emerald-600" : "text-slate-500");
  } catch { st.textContent = "Recherche impossible, complète à la main."; showDetails(false); }
}
function fillFrom(d) {
  const f = $("#pform"); if (!f) return;
  if (d.description && !f.description.value) f.description.value = d.description;
  if (d.place && !f.place.value) f.place.value = d.place;
  if (d.phone && !f.phone.value) f.phone.value = d.phone;
  if (d.hours && f.hours && !f.hours.value) f.hours.value = d.hours;
  if (d.title && f.title && !f.title.value) f.title.value = d.title;
  if (d.price && f.price && !f.price.value) f.price.value = d.price;
  if (d.closed && f.closed && !f.closed.value) f.closed.value = d.closed;
  if (typeof d.kids === "boolean" && f.kids) f.kids.checked = d.kids;
  if (d.minAge && f.minAge && !f.minAge.value) f.minAge.value = d.minAge;
  for (const k of ["booking", "terrace"]) if (typeof d[k] === "boolean" && f[k]) f[k].checked = d[k];
  if (d.duration && f.duration && !f.duration.value) { const du = { "1-2 h": "1–2 h", "Demi-journée": "½ journée" }[d.duration] || d.duration; if (DURATIONS.includes(du)) pickDur(du); }
  if (d.priceLevel && f.priceLevel && !f.priceLevel.value && PRICE_LEVELS.includes(d.priceLevel)) pickLvl(d.priceLevel);
  if (d.category && f.category && ["Autre", "Resto"].includes(f.category.value) && CATS[d.category]) pickCat(d.category);
  if (d.image) { f.image.value = d.image; const pi = $("#pimg"); pi.classList.remove("hidden"); pi.innerHTML = `<img src="${esc(d.image)}" referrerpolicy="no-referrer" class="h-40 w-full object-cover" onerror="this.parentElement.classList.add('hidden')">`; }
}
function setRoute(d) {
  const f = $("#pform"); if (!f) return;
  if (d.lat != null) { f.lat.value = d.lat; f.lon.value = d.lon; }
  if (d.driveMin != null) { f.driveMin.value = d.driveMin; f.driveKm.value = d.driveKm; $("#proute").textContent = `🚗 ${d.driveMin} min · ${d.driveKm} km depuis la villa`; }
}
async function calcRoute() {
  const f = $("#pform"); const q = f.place.value.trim(); if (!q) return toast("Indique un lieu");
  $("#proute").textContent = "⏳ Calcul du trajet…";
  const v = settings().villa;
  try {
    const d = await api("GET", null, `?q=${encodeURIComponent(q)}&noimg=1&vlat=${v.lat}&vlon=${v.lon}`, "/api/preview");
    if (d.driveMin != null) setRoute(d); else $("#proute").textContent = "Lieu introuvable, essaie avec la ville.";
  } catch { $("#proute").textContent = "Erreur de calcul"; }
}
async function submitAct(e) {
  e.preventDefault();
  const f = e.target, g = (n) => f[n].value.trim();
  const old = S.data.activities.find((a) => a.id === g("id")) || {};
  const item = {
    ...old, id: g("id") || uid(), title: g("title"), url: safeUrl(f.url2 ? g("url2") : /^https?:/i.test(g("url")) ? g("url") : ""), image: g("image"), place: g("place"), category: ["Autre", "Resto"].includes(g("category")) ? guessCat(g("title") + " " + g("description"), g("kind")) : g("category"),
    price: g("price"), duration: g("duration"), kids: f.kids.checked, description: g("description"),
    kind: g("kind") || "activity", visibility: g("visibility") || "public",
    ...(g("kind") === "resto" ? { priceLevel: g("priceLevel"), groups: f.groups.checked, booking: f.booking.checked, terrace: f.terrace.checked, closed: g("closed"), hours: g("hours") } : { minAge: g("minAge") ? Number(g("minAge")) : null, indoor: f.indoor.checked }),
    phone: g("phone"),
    lat: g("lat") ? Number(g("lat")) : null, lon: g("lon") ? Number(g("lon")) : null,
    driveMin: g("driveMin") ? Number(g("driveMin")) : null, driveKm: g("driveKm") ? Number(g("driveKm")) : null,
    by: old.by || S.me, createdAt: old.createdAt || Date.now(),
  };
  if (isPublic(item) && f.wday) { const w = getWhen(f); if (!w) return; Object.assign(item, w); }
  closeSheet();
  await save("activities", item);
  const becamePublic = isPublic(item) && (!old.id || !isPublic(old));
  if (becamePublic) { notify(`${isResto(item) ? "🍽️" : "🎯"} ${myFam().name} propose ${isResto(item) ? "un resto" : "une activité"}`, `${item.title}${item.date ? ` · ${whenLabel(item)}` : ""} — viens voter !`); if (!votesOf(item.id).mine) save("votes", { id: `${item.id}__${S.me}`, activityId: item.id, familyId: S.me, value: 1 }, true); }
  if (!old.id) { S.tab = "acts"; S.kind = item.kind; S.actTab = isPublic(item) ? "top" : "mine"; S.actF = new Set(); renderView(); }
}
async function proposeIdea(i, priv, w) {
  const idea = ideasList()[i];
  if (!priv && !w) return askWhen("🌍 Proposer au groupe", esc(idea.title), idea.kind || curKind(), (ww) => proposeIdea(i, false, ww));
  const v = settings().villa;
  const item = { ...idea, kind: idea.kind || curKind(), visibility: priv ? "private" : "public", id: uid(), by: S.me, createdAt: Date.now(), ...(w || {}) };
  toast("⏳ Recherche photo et trajet…");
  try {
    const d = await api("GET", null, `?lat=${idea.lat}&lon=${idea.lon}&vlat=${v.lat}&vlon=${v.lon}&title=${encodeURIComponent(idea.title.replace(/\s*\(.*\)/, ""))}${idea.url ? `&url=${encodeURIComponent(idea.url)}` : ""}`, "/api/preview");
    item.driveMin = d.driveMin ?? null; item.driveKm = d.driveKm ?? null; if (d.image) item.image = d.image;
    if (!item.image && imgCache[idea.title]) item.image = imgCache[idea.title];
  } catch {}
  await save("activities", item, true);
  if (priv) { toast("🔒 Ajouté à votre liste perso"); return; }
  save("votes", { id: `${item.id}__${S.me}`, activityId: item.id, familyId: S.me, value: 1 }, true);
  notify(`${isResto(item) ? "🍽️" : "🎯"} ${myFam().name} propose ${isResto(item) ? "un resto" : "une activité"}`, `${item.title} · ${whenLabel(item)} — viens voter !`);
  toast("Proposé au groupe 🚀");
}

// --- Détail ---
function openAct(id) {
  const a = S.data.activities.find((x) => x.id === id); if (!a) return;
  const v = votesOf(id), r = rsvpOf(id);
  const coms = S.data.comments.filter((c) => c.activityId === id).sort((x, y) => x.at - y.at);
  const voters = (val) => v.list.filter((x) => x.value === val).map((x) => fam(x.familyId).emoji).join(" ") || "–";
  sheet(`
    ${a.image ? `<img src="${esc(a.image)}" referrerpolicy="no-referrer" class="-mx-5 -mt-5 mb-4 h-48 w-[calc(100%+2.5rem)] max-w-none rounded-t-[28px] object-cover" onerror="this.remove()">` : ""}
    <div class="text-xs font-bold text-slate-500">${CATS[a.category] || "✨"} ${esc(a.category || "")} ${a.kids ? "· 👶 enfants" : ""}</div>
    <h2 class="text-2xl font-black leading-tight">${esc(a.title)}</h2>
    <div class="mt-1 text-sm text-slate-500">${a.place ? `📍 ${esc(a.place)} · ` : ""}par ${famChip(a.by, true)}</div>
    ${a.by === S.me ? `<button onclick="APP.toggleShare('${a.id}')" class="press mt-3 flex w-full items-center justify-between rounded-2xl ${isPublic(a) ? "bg-emerald-50 text-emerald-800" : "bg-orange-50 text-orange-800"} px-4 py-3 text-sm font-bold"><span>${isPublic(a) ? "🌍 Dans la liste commune" : "🔒 Dans votre liste perso"}</span><span class="underline">${isPublic(a) ? "Remettre en perso" : "Mettre dans la commune"}</span></button>` : ""}
    ${infoTiles(a)}
    ${costBlock(a)}
    ${a.description ? `<p class="mt-3 whitespace-pre-line text-[15px] text-slate-700">${esc(a.description)}</p>` : ""}
    ${practical(a)}
    <div class="mt-4 grid grid-cols-2 gap-2">
      ${safeUrl(a.url) ? `<a href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener" class="press rounded-2xl bg-slate-900 py-3 text-center text-sm font-bold text-white">🔗 Ouvrir le lien</a>` : `<a href="https://www.google.com/search?q=${encodeURIComponent(a.title + " " + (a.place || ""))}" target="_blank" class="press rounded-2xl bg-slate-900 py-3 text-center text-sm font-bold text-white">🔎 Rechercher</a>`}
      ${!a.lat && a.place ? `<a href="${mapsUrl(a.place)}" target="_blank" class="press rounded-2xl bg-sky-50 py-3 text-center text-sm font-bold text-sky-700">🗺️ Carte</a>` : ""}
    </div>
    ${a.lat ? goButtons(a.lat, a.lon) + parkingBlock("act:" + a.id, a.lat, a.lon, "") : ""}
    <div class="mt-4 rounded-2xl bg-slate-50 p-3">
      <div class="grid grid-cols-2 gap-2">
        <button onclick="APP.vote('${id}',1);APP.openAct('${id}')" class="press rounded-2xl py-3 font-black ${v.mine > 0 ? "bg-emerald-500 text-white" : "bg-white text-emerald-700"}">👍 ${v.up}</button>
        <button onclick="APP.vote('${id}',-1);APP.openAct('${id}')" class="press rounded-2xl py-3 font-black ${v.mine < 0 ? "bg-rose-500 text-white" : "bg-white text-rose-600"}">👎 ${v.down}</button>
      </div>
      <div class="mt-2 flex justify-between px-1 text-sm"><span>${voters(1)}</span><span>${voters(-1)}</span></div>
    </div>
    ${isResto(a) ? restoOuting(a) : ""}
    <div class="mt-3 rounded-2xl bg-slate-50 p-3 ${isResto(a) ? "hidden" : ""}">
      <div class="flex items-center justify-between"><div class="font-bold">${a.date ? `📅 ${dayLabel(a.date, true)} · ${momentOf(a)[1].split(" ").slice(1).join(" ")}${a.time ? " · " + esc(String(a.time).replace(":", "h")) : ""}` : "📅 Pas encore planifiée"}</div>
      <button onclick="APP.openSchedule('${id}')" class="press rounded-xl bg-white px-3 py-2 text-sm font-bold shadow-sm">${a.date ? "Modifier" : "Planifier"}</button></div>
      ${a.date ? rsvpBlock(a) : ""}
    </div>
    <div class="mt-4"><div class="mb-2 font-black">💬 Commentaires</div>
      <div class="space-y-2">${coms.map((c) => `<div class="rounded-2xl bg-slate-50 p-3 text-sm"><div class="mb-1 flex items-center justify-between">${famChip(c.familyId, true)}${c.familyId === S.me ? `<button onclick="APP.delCom('${c.id}','${id}')" class="text-xs text-slate-400">supprimer</button>` : ""}</div>${esc(c.text)}</div>`).join("") || `<p class="text-sm text-slate-400">Pas encore de commentaire.</p>`}</div>
      <form onsubmit="APP.addCom(event,'${id}')" class="mt-2 flex gap-2"><input name="t" placeholder="Ton avis, une question…" class="min-w-0 flex-1 rounded-2xl bg-slate-100 px-4 py-3 outline-none"><button class="press rounded-2xl bg-orange-500 px-4 font-bold text-white">➤</button></form>
    </div>
    <button onclick="APP.expenseFromAct('${id}')" class="press mt-5 w-full rounded-2xl bg-amber-50 py-3 text-sm font-bold text-amber-800">💶 Ajouter aux dépenses</button>
    <div class="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-4">
      <button onclick="APP.editAct('${id}')" class="press rounded-2xl bg-slate-100 py-3 text-sm font-bold">✏️ Modifier</button>
      <button onclick="APP.delAct('${id}')" class="press rounded-2xl bg-rose-50 py-3 text-sm font-bold text-rose-600">🗑️ Supprimer</button>
    </div>`);
  if (a.lat) loadParkings("act:" + a.id, a.lat, a.lon);
}
// ---------- 🍽️ Resto : « On y va ? » ----------
const outingWhen = (a) => `${a.date === localDate() ? "aujourd'hui" : dayLabel(a.date, true)} ${a.part === "soir" ? "soir" : "midi"}`;
function restoOuting(a) {
  const tel = a.phone ? a.phone.replace(/[^\d+]/g, "") : "";
  if (!a.date) return `<button onclick="APP.planOuting('${a.id}')" class="press mt-3 w-full rounded-2xl bg-gradient-to-r from-orange-500 to-rose-500 py-4 text-lg font-black text-white shadow-lg shadow-orange-500/30">🍽️ On y va ? Proposer au groupe</button>
    ${tel ? `<a href="tel:${tel}" class="press mt-2 block rounded-2xl bg-white py-3 text-center text-sm font-bold text-slate-800 ring-1 ring-slate-200">📞 Appeler ${esc(a.phone)}</a>` : ""}`;
  const r = rsvpOf(a.id), no = S.data.rsvp.filter((x) => x.activityId === a.id && x.no);
  const kids = kidsIn(r.list);
  const waiting = fams().filter((f) => !r.list.some((x) => x.familyId === f.id) && !no.some((x) => x.familyId === f.id));
  return `<div class="mt-3 rounded-3xl bg-orange-50 p-4">
    <div class="flex items-center justify-between"><div><div class="text-xs font-bold uppercase tracking-wide text-orange-700">🍽️ On y va</div><div class="text-lg font-black first-letter:uppercase">${outingWhen(a)}${a.time ? ` · ${esc(a.time)}` : ""}</div></div>
      <button onclick="APP.planOuting('${a.id}')" class="press rounded-xl bg-white px-3 py-2 text-xs font-bold shadow-sm">Modifier</button></div>
    <div class="mt-3 grid grid-cols-2 gap-2">
      <button onclick="APP.rsvpAll('${a.id}')" class="press rounded-2xl py-3 font-black ${r.mine ? "bg-emerald-500 text-white" : "bg-white text-slate-800 shadow-sm"}">${r.mine ? "✅ On vient" : "🙋 On vient"}</button>
      <button onclick="APP.rsvpNo('${a.id}')" class="press rounded-2xl py-3 font-black ${no.some((x) => x.familyId === S.me) ? "bg-slate-700 text-white" : "bg-white text-slate-500 shadow-sm"}">🙅 Pas nous</button></div>
    ${r.mine ? whoPicker(a.id, "Qui vient chez vous ?") : ""}
    <div class="mt-3 rounded-2xl bg-white p-3"><div class="flex items-baseline justify-between"><span class="font-black">👥 ${r.people} personne${r.people > 1 ? "s" : ""}</span><span class="text-xs text-slate-500">${r.fams} famille${r.fams > 1 ? "s" : ""}${kids ? ` · dont ${kids} enfant${kids > 1 ? "s" : ""}` : ""}</span></div>
      <div class="mt-1 space-y-0.5 text-xs text-slate-500">${r.list.map((x) => `<div>${fi(fam(x.familyId))} <b>${esc(fam(x.familyId).name)}</b> : ${esc(rsvpNames(x))}</div>`).join("") || "Personne pour l'instant"}</div>
      ${no.length ? `<div class="mt-1 text-xs text-slate-400">🙅 ${no.map((x) => esc(fam(x.familyId).name)).join(", ")}</div>` : ""}
      ${waiting.length ? `<div class="mt-1 text-xs text-amber-700">⏳ En attente : ${waiting.map((f) => esc(f.name)).join(", ")}</div>` : ""}</div>
    ${r.people ? `<div class="mt-3 grid ${tel ? "grid-cols-2" : "grid-cols-1"} gap-2">${tel ? `<a href="tel:${tel}" class="press rounded-2xl bg-slate-900 py-3 text-center text-sm font-bold text-white">📞 Réserver</a>` : ""}<button onclick="APP.copyBooking('${a.id}')" class="press rounded-2xl bg-white py-3 text-sm font-bold text-slate-800 shadow-sm">💬 Message de résa</button></div>
      ${tel ? "" : `<a href="https://www.google.com/search?q=${encodeURIComponent(a.title + " " + (a.place || "") + " téléphone")}" target="_blank" class="mt-2 block text-center text-xs font-bold text-sky-700">🔎 Trouver le numéro</a>`}` : ""}
    ${closedDays(a) && a.date && closedDays(a).includes(DAY_FR[(new Date(a.date + "T12:00").getDay() + 6) % 7]) ? `<div class="mt-2 rounded-xl bg-rose-100 p-2 text-center text-xs font-bold text-rose-700">⚠️ Attention : fermé le ${DAY_FR[(new Date(a.date + "T12:00").getDay() + 6) % 7]} !</div>` : ""}
  </div>`;
}
const kidsIn = (list) => list.reduce((n, x) => { if (x.people) return n + x.people.filter((id) => person(id)?.type === "enfant").length; const c = famCounts(fam(x.familyId)); return n + (Number(x.count) === c.adults + c.kids ? c.kids : 0); }, 0);
function planOuting(id) {
  const a = S.data.activities.find((x) => x.id === id); const t = localDate();
  const d = a.date || (DAYS.includes(t) ? t : DAYS[1]), p = a.part === "aprem" ? "midi" : "soir";
  sheet(`<h2 class="text-xl font-black">🍽️ On y va quand ?</h2><p class="text-sm text-slate-500">${esc(a.title)}</p>
    <form onsubmit="APP.saveOuting(event,'${id}')" class="mt-4 space-y-4">
      <div class="grid grid-cols-4 gap-2">${DAYS.map((x) => `<label class="cursor-pointer"><input type="radio" name="day" value="${x}" ${x === d ? "checked" : ""} class="peer hidden"><span class="block rounded-2xl bg-slate-100 py-3 text-center text-sm font-bold peer-checked:bg-slate-900 peer-checked:text-white">${dayLabel(x)}</span></label>`).join("")}</div>
      <div class="grid grid-cols-2 gap-2">${[["midi", "☀️ Midi"], ["soir", "🌙 Soir"]].map(([v, l]) => `<label class="cursor-pointer"><input type="radio" name="part" value="${v}" ${v === p ? "checked" : ""} class="peer hidden"><span class="block rounded-2xl bg-slate-100 py-3 text-center font-bold peer-checked:bg-orange-500 peer-checked:text-white">${l}</span></label>`).join("")}</div>
      ${field("time", "Heure", a.time || "", "Ex : 19h30")}
      <button class="press w-full rounded-2xl bg-orange-500 py-4 text-lg font-black text-white">🔔 Proposer au groupe</button>
      ${a.date ? `<button type="button" onclick="APP.unschedule('${id}')" class="w-full py-2 text-sm font-bold text-rose-600">Annuler la sortie</button>` : ""}</form>`);
}
async function saveOuting(e, id) {
  e.preventDefault(); const f = e.target, a = S.data.activities.find((x) => x.id === id);
  const part = f.part.value === "midi" ? "aprem" : "soir", moment = f.part.value === "midi" ? "midi" : "soir", time = f.time.value.trim() || (part === "soir" ? "19:30" : "12:30");
  const isNew = !a.date;
  closeSheet();
  await save("activities", { ...a, date: f.day.value, part, moment, time, visibility: "public" }, true);
  if (!rsvpOf(id).mine) { const pp = defaultPeople(); await save("rsvp", { id: `${id}__${S.me}`, activityId: id, familyId: S.me, count: pp ? pp.length : famSize(myFam()) || 1, ...(pp ? { people: pp } : {}) }, true); }
  const n = S.data.activities.find((x) => x.id === id);
  notify(`🍽️ ${isNew ? "On va au resto ?" : "Resto modifié"} · ${a.title}`, `${myFam().name} propose ${outingWhen(n)} à ${time}. Tu viens ? Réponds dans l'appli`);
  toast("🔔 Proposé au groupe"); openAct(id);
}
function rsvpNo(aid) {
  vibrate(); const id = `${aid}__${S.me}`; const cur = S.data.rsvp.find((x) => x.id === id);
  if (cur && cur.no) remove("rsvp", id).then(() => openAct(aid));
  else save("rsvp", { id, activityId: aid, familyId: S.me, count: 0, no: true }, true).then(() => openAct(aid));
}
async function copyBooking(id) {
  const a = S.data.activities.find((x) => x.id === id), r = rsvpOf(id);
  const kids = kidsIn(r.list);
  const d = new Date(a.date + "T12:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  const me = person(meWho())?.name || myFam().name;
  const txt = `Bonjour, je souhaiterais réserver une table pour ${r.people} personnes${kids ? ` (dont ${kids} enfant${kids > 1 ? "s" : ""})` : ""} le ${d} ${a.part === "soir" ? "soir" : "midi"}, vers ${a.time || (a.part === "soir" ? "19h30" : "12h30")}. Au nom de ${me}. Merci beaucoup !`;
  try { if (navigator.share) { await navigator.share({ text: txt }); return; } } catch { return; }
  try { await navigator.clipboard.writeText(txt); toast("📋 Message copié"); } catch { prompt("Copie ce message :", txt); }
}
const outingsToday = () => S.data.activities.filter((a) => isResto(a) && a.date === localDate());
const outingCard = () => outingsToday().map((a) => { const r = rsvpOf(a.id); return `<button onclick="APP.openAct('${a.id}')" class="press flex w-full items-center gap-3 rounded-3xl bg-gradient-to-r from-orange-500 to-rose-500 p-4 text-left text-white shadow-md"><span class="text-3xl">🍽️</span><span class="min-w-0 flex-1"><span class="block text-xs font-bold uppercase text-white/80">Resto ${a.part === "soir" ? "ce soir" : "ce midi"}${a.time ? " · " + esc(a.time) : ""}</span><span class="block truncate text-lg font-black">${esc(a.title)}</span><span class="text-sm text-white/90">👥 ${r.people} pers. · ${r.mine ? "✅ vous venez" : "👉 Tu viens ?"}</span></span><span class="text-2xl">›</span></button>`; }).join("");

// Qui de ma famille participe ? (sélection personne par personne)
const myMembers = () => myFam().members || [];
const rsvpNames = (x) => (x.people && x.people.length ? x.people.map((id) => (person(id) || {}).name).filter(Boolean).join(", ") : `${x.count} pers.`);
function whoPicker(aid, label) {
  const r = rsvpOf(aid), mine = r.mine, sel = new Set(mine?.people || (mine ? myMembers().map((m) => m.id) : []));
  const ms = myMembers();
  if (!ms.length) return `<div class="mt-2 flex items-center justify-center gap-2"><button onclick="APP.rsvp('${aid}',${mine ? 0 : 1})" class="press flex-1 rounded-2xl py-3 text-sm font-black ${mine ? "bg-emerald-500 text-white" : "bg-white shadow-sm"}">${mine ? "✅ " : "🙋 "}${label}</button>${mine ? `<button onclick="APP.rsvp('${aid}',${Math.max(1, mine.count - 1)})" class="press h-11 w-11 rounded-xl bg-white font-black shadow-sm">−</button><b>${mine.count}</b><button onclick="APP.rsvp('${aid}',${mine.count + 1})" class="press h-11 w-11 rounded-xl bg-white font-black shadow-sm">+</button>` : ""}</div>`;
  const all = ms.every((m) => sel.has(m.id));
  return `<div class="mt-2"><div class="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-500"><span>${label} : touche les prénoms</span><button onclick="APP.rsvpAll('${aid}')" class="press rounded-full ${all ? "bg-slate-200" : "bg-emerald-500 text-white"} px-2.5 py-1 font-black">${all ? "Personne" : "👨‍👩‍👧‍👦 Toute la famille"}</button></div>
    <div class="flex flex-wrap gap-1.5">${ms.map((m) => `<button onclick="APP.rsvpToggle('${aid}','${m.id}')" class="press rounded-full px-3 py-2 text-sm font-bold ${sel.has(m.id) ? "bg-emerald-500 text-white shadow" : "bg-white text-slate-600 shadow-sm"}">${sel.has(m.id) ? "✓ " : ""}${m.type === "enfant" ? "🧒" : "🧑"} ${esc(m.name)}</button>`).join("")}</div></div>`;
}
// Activités au même créneau : on ne peut être qu'à un seul endroit
const slotMates = (a) => (a && a.date && a.part ? pubActs().filter((x) => x.id !== a.id && x.date === a.date && x.part === a.part) : []);
const goers = (aid) => rsvpOf(aid).list.flatMap((x) => (x.people && x.people.length ? x.people.map((id) => ({ id, name: (person(id) || {}).name, fam: x.familyId })) : [{ id: x.familyId, name: `${fam(x.familyId).name} (${x.count})`, fam: x.familyId }])).filter((g) => g.name);
async function freeFromMates(aid, ids) {
  const a = S.data.activities.find((x) => x.id === aid); const moved = [];
  for (const m of slotMates(a)) {
    const r = S.data.rsvp.find((x) => x.id === `${m.id}__${S.me}`); if (!r || r.no) continue;
    const cur = r.people && r.people.length ? r.people : myMembers().map((x) => x.id);
    const left = cur.filter((x) => !ids.includes(x));
    if (left.length === cur.length) continue;
    moved.push(m.title);
    if (left.length) await save("rsvp", { ...r, people: left, count: left.length }, true); else await remove("rsvp", r.id);
  }
  if (moved.length) toast(`🔀 Retiré de : ${moved.join(", ")} (même créneau)`);
}
async function setRsvpPeople(aid, ids) {
  vibrate(); const id = `${aid}__${S.me}`;
  if (ids.length) await freeFromMates(aid, ids);
  if (!ids.length) await remove("rsvp", id); else await save("rsvp", { id, activityId: aid, familyId: S.me, count: ids.length, people: ids }, true);
  if ($("#modal").innerHTML) openAct(aid);
}
function rsvpToggle(aid, pid) {
  const mine = rsvpOf(aid).mine; const sel = new Set(mine?.people || (mine ? myMembers().map((m) => m.id) : []));
  sel.has(pid) ? sel.delete(pid) : sel.add(pid);
  setRsvpPeople(aid, myMembers().map((m) => m.id).filter((x) => sel.has(x)));
}
function rsvpAll(aid) { const mine = rsvpOf(aid).mine; const all = mine && myMembers().every((m) => (mine.people || myMembers().map((x) => x.id)).includes(m.id)); setRsvpPeople(aid, all ? [] : myMembers().map((m) => m.id)); }
const defaultPeople = () => { const ms = myMembers(); return ms.length ? ms.map((m) => m.id) : null; };
function rsvpBlock(a) {
  const r = rsvpOf(a.id), mates = slotMates(a);
  return `<div class="mt-3 border-t border-slate-200 pt-3">
    ${mates.length ? `<button onclick="APP.slotSheet('${a.date}','${a.part}')" class="press mb-3 block w-full rounded-2xl bg-amber-50 p-3 text-left ring-1 ring-amber-200"><div class="text-sm font-black text-amber-900">🔀 ${mates.length + 1} choix sur ce créneau</div>
      ${mates.map((m) => `<div class="mt-1 text-xs text-amber-900">• ${esc(m.title)} · ${goers(m.id).length} inscrit${goers(m.id).length > 1 ? "s" : ""}</div>`).join("")}<div class="mt-1 text-xs font-bold text-amber-700">Touche pour voir qui va où →</div></button>` : ""}
    <div class="text-sm font-bold text-slate-700">✋ ${r.people ? `${r.people} participant${r.people > 1 ? "s" : ""}` : "Personne inscrit pour l'instant"}</div>
    ${r.list.map((x) => `<div class="text-xs text-slate-500">${fi(fam(x.familyId))} ${esc(fam(x.familyId).name)} : ${esc(rsvpNames(x))}</div>`).join("")}
    ${whoPicker(a.id, "Qui participe chez vous ?")}</div>`;
}
async function rsvp(aid, count) {
  vibrate();
  const id = `${aid}__${S.me}`;
  if (!count) await remove("rsvp", id); else await save("rsvp", { id, activityId: aid, familyId: S.me, count }, true);
  if ($("#modal").innerHTML) openAct(aid);
}
function addCom(e, aid) {
  e.preventDefault(); const t = e.target.t.value.trim(); if (!t) return;
  save("comments", { id: uid(), activityId: aid, familyId: S.me, text: t, at: Date.now() }, true).then(() => openAct(aid));
}
function delCom(cid, aid) { remove("comments", cid).then(() => openAct(aid)); }
function editAct(id) { openPropose(S.data.activities.find((a) => a.id === id)); }
async function delAct(id) {
  if (!confirm("Supprimer cette activité ?")) return;
  closeSheet();
  await remove("activities", id);
  S.data.votes.filter((v) => v.activityId === id).forEach((v) => remove("votes", v.id));
  S.data.rsvp.filter((v) => v.activityId === id).forEach((v) => remove("rsvp", v.id));
}

// --- Planifier ---
function openSchedule(id, presetDay, presetPart) {
  const a = S.data.activities.find((x) => x.id === id);
  const mom = presetPart ? (presetPart === "aprem" ? "aprem" : presetPart) : a.date ? momentOf(a)[0] : "";
  askWhen("📅 Planifier", esc(a.title), a.kind || "activity", (w) => { const was = whenLabel(a); save("activities", { ...a, ...w }).then(() => { if (isPublic(a) && was && was !== whenLabel({ ...a, ...w })) notify(`📅 Changement d'horaire`, `${a.title} : ${whenLabel({ ...a, ...w })}`); }); }, { id, date: presetDay || a.date, moment: mom, time: a.time }, "✅ Valider");
}
function unschedule(id) { const a = S.data.activities.find((x) => x.id === id); closeSheet(); save("activities", { ...a, date: null, part: null, time: "" }); }

// ---------- Programme ----------
function viewPlan() {
  const acts = pubActs();
  const today = localDate();
  const mode = S.planMode || "grid";
  const seg = (id, l) => `<button onclick="APP.planMode('${id}')" class="press flex-1 rounded-xl py-2 text-sm font-bold ${mode === id ? "bg-white shadow-sm" : "text-slate-500"}">${l}</button>`;
  const top = `${header("Programme", "Samedi 7 → samedi 14 août 2027", `<button onclick="APP.exportIcs()" class="press rounded-2xl bg-white px-3 py-2 text-sm font-bold shadow-sm">📲 Agenda</button>`)}
  <div class="-mt-2 mb-4 flex gap-1 rounded-2xl bg-slate-200/70 p-1">${seg("grid", "🗓️ Planning")}${seg("list", "📋 Jour par jour")}</div>`;
  if (mode === "grid") return top + planGrid(acts, today);
  return top + planList(acts, today);
}
function planGrid(acts, today) {
  const slotOk = (i, p) => !((i === 0 && p !== "soir") || (i === DAYS.length - 1 && p !== "matin"));
  const unplanned = sortedActs().filter((a) => !a.date && votesOf(a.id).up > 0).slice(0, 8);
  return `<div class="-mx-4 overflow-x-auto px-4 pb-2 no-scrollbar">
    <div class="grid gap-1.5" style="grid-template-columns:44px repeat(${DAYS.length},112px)">
      <div></div>${DAYS.map((d) => { const w = dayWeather(d); return `<div class="rounded-xl py-1.5 text-center text-xs font-black capitalize ${d === today ? "bg-orange-500 text-white" : "bg-white text-slate-700"}">${dayLabel(d)}${w ? `<div class="text-[11px] font-bold ${d === today ? "text-white/90" : "text-slate-500"}">${w.icon} ${w.max}°${w.wind >= 30 ? " 💨" : ""}</div>` : ""}</div>`; }).join("")}
      ${PARTS.map((p) => `<div class="grid place-items-center rounded-xl bg-white text-xl" title="${p.label}">${p.icon}</div>${DAYS.map((d, i) => {
        if (!slotOk(i, p.id)) return `<div class="grid min-h-[96px] place-items-center rounded-xl bg-slate-200/60 p-1 text-center text-[11px] font-semibold text-slate-400">${i === 0 ? "🚗 Route" : "🧳 Retour"}</div>`;
        const list = acts.filter((a) => a.date === d && a.part === p.id);
        if (!list.length) return `<button onclick="APP.pickForSlot('${d}','${p.id}')" class="press grid min-h-[96px] place-items-center rounded-xl border-2 border-dashed border-slate-300 text-2xl text-slate-300">＋</button>`;
        return `<div class="min-h-[96px] space-y-1">${list.map((a) => { const r = rsvpOf(a.id); return `<button onclick="APP.openAct('${a.id}')" class="press relative block h-[96px] w-full overflow-hidden rounded-xl bg-gradient-to-br ${catBg[a.category] || catBg.Autre} text-left text-white">
          ${a.image ? `<img src="${esc(a.image)}" referrerpolicy="no-referrer" loading="lazy" class="absolute inset-0 h-full w-full object-cover" onerror="this.remove()">` : `<span class="absolute right-1 top-1 text-2xl">${CATS[a.category] || "✨"}</span>`}
          <span class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-1.5 pt-6"><span class="line-clamp-2 text-[12px] font-bold leading-tight">${esc(a.title)}</span><span class="text-[10px] text-white/80">${a.time ? esc(a.time) + " · " : ""}✋ ${r.people}${r.mine ? " ✅" : ""}</span></span></button>`; }).join("")}
          <button onclick="APP.pickForSlot('${d}','${p.id}')" class="w-full text-center text-[11px] font-bold text-slate-400">＋</button></div>`;
      }).join("")}`).join("")}
      ${["midi", "soir"].map((sl) => `<div class="grid place-items-center rounded-xl bg-white text-xl" title="Repas ${sl}">${MSLOTS[sl].i}</div>${DAYS.map((d) => { if (!dinDays(sl).includes(d)) return `<div class="rounded-xl bg-slate-200/60"></div>`; const w = menuWin(d, sl), n = menusOf(d, sl).length, c = dinCount(d, sl).total;
        return `<button onclick="APP.menuDay('${d}','${sl}')" class="press min-h-[64px] rounded-xl p-1.5 text-left ${w ? (w.type === "picnic" ? "bg-gradient-to-br from-lime-500 to-emerald-500 text-white" : "bg-gradient-to-br from-orange-500 to-rose-500 text-white") : n ? "bg-orange-50 text-orange-800" : "border-2 border-dashed border-slate-300 text-slate-400"}"><span class="line-clamp-2 text-[12px] font-black leading-tight">${w ? (w.type === "picnic" ? "🧺 " : "") + esc(w.title) : n ? `🗳️ ${n} à voter` : `＋ ${MSLOTS[sl].l}`}</span><span class="mt-0.5 block text-[10px] ${w ? "text-white/80" : ""}">👥 ${c}</span></button>`; }).join("")}`).join("")}
    </div></div>
  <p class="mt-1 text-center text-xs text-slate-400">← Fais glisser pour voir toute la semaine →</p>
  ${unplanned.length ? `<div class="mt-5"><div class="mb-2 font-black">❤️ Les plus aimées, pas encore placées</div><div class="-mx-4 flex gap-2 overflow-x-auto px-4 no-scrollbar">${unplanned.map((a) => `<button onclick="APP.openSchedule('${a.id}')" class="press w-36 shrink-0 overflow-hidden rounded-2xl bg-white text-left shadow-sm">
    <div class="relative h-20 bg-gradient-to-br ${catBg[a.category] || catBg.Autre}">${a.image ? `<img src="${esc(a.image)}" referrerpolicy="no-referrer" class="h-full w-full object-cover" onerror="this.remove()">` : `<span class="grid h-full place-items-center text-3xl">${CATS[a.category] || "✨"}</span>`}</div>
    <div class="p-2"><div class="truncate text-sm font-bold">${esc(a.title)}</div><div class="text-xs font-bold text-orange-600">❤️ ${votesOf(a.id).up} · 📅 Placer</div></div></button>`).join("")}</div></div>` : ""}`;
}
function planList(acts, today) {
  return `
  <div class="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 no-scrollbar">${DAYS.map((d) => `<a href="#day-${d}" class="press shrink-0 rounded-2xl px-3 py-2 text-center text-xs font-bold shadow-sm ${d === today ? "bg-orange-500 text-white" : "bg-white"}">${dayLabel(d)}</a>`).join("")}</div>
  <div class="space-y-4">${DAYS.map((d, i) => {
    const special = i === 0 ? `<div class="mb-2 rounded-2xl bg-sky-50 px-3 py-2 text-sm font-semibold text-sky-800">🔑 Arrivée à la villa dès 17h30</div>` : i === DAYS.length - 1 ? `<div class="mb-2 rounded-2xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">🧳 Départ avant 10h00</div>` : "";
    const parts = (i === 0 ? PARTS.slice(2) : i === DAYS.length - 1 ? PARTS.slice(0, 1) : PARTS);
    return `<section id="day-${d}" class="scroll-mt-20 rounded-3xl bg-white p-4 shadow-sm">
      <h2 class="mb-3 text-lg font-black capitalize">${dayLabel(d, true)}</h2>${special}
      ${parts.map((p) => {
        const list = acts.filter((a) => a.date === d && a.part === p.id).sort((x, y) => (x.time || "").localeCompare(y.time || ""));
        return `<div class="mb-2 rounded-2xl bg-slate-50 p-3">
          <div class="flex items-center justify-between"><div class="text-sm font-black text-slate-500">${p.icon} ${p.label}</div>
          <button onclick="APP.pickForSlot('${d}','${p.id}')" class="press rounded-xl bg-white px-3 py-1.5 text-xs font-bold shadow-sm">＋ Ajouter</button></div>
          ${list.length > 1 ? `<button onclick="APP.slotSheet('${d}','${p.id}')" class="press mt-2 flex w-full items-center justify-between rounded-2xl bg-amber-400 px-3 py-2.5 text-left text-sm font-black text-amber-950"><span>🔀 ${list.length} choix : où allez-vous ?</span><span>Choisir ›</span></button>
            <div class="mt-2 grid gap-2">${list.map((a) => { const g = goers(a.id); return `<button onclick="APP.openAct('${a.id}')" class="press rounded-2xl bg-white p-3 text-left shadow-sm"><div class="flex items-center gap-2"><span class="text-xl">${CATS[a.category] || "✨"}</span><span class="min-w-0 flex-1 truncate font-bold">${esc(a.title)}</span><span class="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-black">${g.length}</span></div>
              <div class="mt-1.5 flex flex-wrap gap-1">${g.map((x) => `<span class="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">${fi(fam(x.fam))} ${esc(x.name)}</span>`).join("") || `<span class="text-[11px] text-slate-400">Personne pour l'instant</span>`}</div></button>`; }).join("")}</div>` : ""}
          ${(list.length > 1 ? [] : list).map((a) => { const r = rsvpOf(a.id); return `<button onclick="APP.openAct('${a.id}')" class="press mt-2 flex w-full items-center gap-3 rounded-2xl bg-white p-3 text-left shadow-sm">
            <span class="text-2xl">${CATS[a.category] || "✨"}</span><span class="min-w-0 flex-1"><span class="block truncate font-bold">${esc(a.title)}</span>
            <span class="text-xs text-slate-500">${a.time ? esc(a.time) + " · " : ""}${a.driveMin ? `🚗 ${a.driveMin} min · ` : ""}✋ ${r.people} pers.</span></span>
            ${r.mine ? `<span class="text-lg">✅</span>` : `<span class="text-xs font-bold text-orange-600">Je viens ?</span>`}</button>`; }).join("")}
        </div>`;
      }).join("")}
      ${["midi", "soir"].filter((sl) => dinDays(sl).includes(d)).map((sl) => { const w = menuWin(d, sl), n = menusOf(d, sl).length; return `<button onclick="APP.menuDay('${d}','${sl}')" class="press mt-1 flex w-full items-center gap-3 rounded-2xl ${w && w.type === "picnic" ? "bg-lime-50" : "bg-orange-50"} p-3 text-left"><span class="text-2xl">${w && w.type === "picnic" ? "🧺" : MSLOTS[sl].i}</span><span class="min-w-0 flex-1"><span class="block text-xs font-black text-orange-700">Repas de ${sl} · 👥 ${dinCount(d, sl).total}</span><span class="block truncate font-bold">${w ? esc(w.title) : n ? `🗳️ ${n} menu${n > 1 ? "s" : ""} à voter` : "Pas encore de menu ＋"}</span></span><span class="text-orange-300">›</span></button>`; }).join("")}
    </section>`;
  }).join("")}</div>`;
}
function slotSheet(day, part) {
  const list = pubActs().filter((a) => a.date === day && a.part === part);
  const ms = myMembers(), where = (pid) => list.find((a) => goers(a.id).some((g) => g.id === pid));
  sheet(`<h2 class="text-xl font-black">🔀 Qui va où ?</h2><p class="text-sm text-slate-500 first-letter:uppercase">${dayLabel(day, true)} · ${partOf(part).icon} ${partOf(part).label}</p>
    <div class="mt-4 space-y-2">${list.map((a) => { const g = goers(a.id); return `<div class="rounded-2xl bg-slate-50 p-3"><div class="flex items-center gap-2"><span class="text-xl">${CATS[a.category] || "✨"}</span><button onclick="APP.closeSheet();APP.openAct('${a.id}')" class="min-w-0 flex-1 truncate text-left font-black">${esc(a.title)}</button><span class="text-xs font-bold text-slate-500">${a.driveMin ? `🚗 ${a.driveMin} min · ` : ""}${g.length} pers.</span></div>
      <div class="mt-1.5 flex flex-wrap gap-1">${g.map((x) => `<span class="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold shadow-sm">${fi(fam(x.fam))} ${esc(x.name)}</span>`).join("") || `<span class="text-[11px] text-slate-400">Personne pour l'instant</span>`}</div></div>`; }).join("")}</div>
    ${ms.length ? `<div class="mt-5 text-sm font-black">👨‍👩‍👧 Pour ta famille : touche où va chacun</div>
    <div class="mt-2 space-y-2">${ms.map((m) => { const w = where(m.id); return `<div class="rounded-2xl bg-white p-2.5 ring-1 ring-slate-100"><div class="mb-1.5 text-sm font-bold">${m.type === "enfant" ? "🧒" : "🧑"} ${esc(m.name)}</div>
      <div class="flex flex-wrap gap-1.5">${list.map((a) => `<button onclick="APP.slotGo('${day}','${part}','${m.id}','${a.id}')" class="press rounded-full px-3 py-1.5 text-xs font-bold ${w && w.id === a.id ? "bg-emerald-500 text-white" : "bg-slate-100"}">${w && w.id === a.id ? "✓ " : ""}${esc(a.title.length > 22 ? a.title.slice(0, 21) + "…" : a.title)}</button>`).join("")}<button onclick="APP.slotGo('${day}','${part}','${m.id}','')" class="press rounded-full px-3 py-1.5 text-xs font-bold ${!w ? "bg-slate-700 text-white" : "bg-slate-100"}">Aucun</button></div></div>`; }).join("")}</div>
    <button onclick="APP.slotAll('${day}','${part}')" class="mt-2 w-full py-2 text-xs font-bold text-slate-500">Mettre toute la famille au même endroit…</button>` : ""}`);
}
async function slotGo(day, part, pid, aid) {
  vibrate();
  const list = pubActs().filter((a) => a.date === day && a.part === part);
  for (const a of list) {
    const id = `${a.id}__${S.me}`, r = S.data.rsvp.find((x) => x.id === id);
    const cur = r && !r.no ? (r.people && r.people.length ? r.people : myMembers().map((x) => x.id)) : [];
    let next = cur.filter((x) => x !== pid); if (a.id === aid) next = [...next, pid];
    next = myMembers().map((x) => x.id).filter((x) => next.includes(x));
    if (next.length === cur.length && next.every((x) => cur.includes(x))) continue;
    if (next.length) await save("rsvp", { id, activityId: a.id, familyId: S.me, count: next.length, people: next }, true); else if (r) await remove("rsvp", id);
  }
  slotSheet(day, part);
}
function slotAll(day, part) {
  const list = pubActs().filter((a) => a.date === day && a.part === part);
  sheet(`<h2 class="text-xl font-black">Toute la famille va à…</h2><div class="mt-3 space-y-2">${list.map((a) => `<button onclick="APP.slotFam('${day}','${part}','${a.id}')" class="press w-full rounded-2xl bg-slate-50 p-3 text-left font-bold">${CATS[a.category] || "✨"} ${esc(a.title)}</button>`).join("")}</div>`);
}
async function slotFam(day, part, aid) { await setRsvpPeople(aid, myMembers().map((x) => x.id)); slotSheet(day, part); }
function pickForSlot(day, part) {
  const list = sortedActs().filter((a) => !(a.date === day && a.part === part));
  sheet(`<h2 class="text-xl font-black">Ajouter au ${dayLabel(day, true)}</h2><p class="text-sm text-slate-500">${partOf(part).icon} ${partOf(part).label} · triées par votes</p>
    <div class="mt-3">${list.map((a) => `<button onclick="APP.openSchedule('${a.id}','${day}','${part}')" class="press flex w-full items-center gap-3 border-b border-slate-100 py-3 text-left">
      <span class="text-2xl">${CATS[a.category] || "✨"}</span><span class="min-w-0 flex-1"><span class="block truncate font-bold">${esc(a.title)}</span><span class="text-xs text-slate-500">👍 ${votesOf(a.id).up} ${a.date ? `· déjà le ${dayLabel(a.date)}` : ""}</span></span><span>›</span></button>`).join("") || `<p class="py-4 text-slate-500">Aucune activité proposée.</p>`}</div>
    <button onclick="APP.closeSheet();APP.openPropose()" class="press mt-4 w-full rounded-2xl bg-orange-500 py-3 font-bold text-white">➕ Nouvelle activité</button>`);
}
function exportIcs() {
  const acts = S.data.activities.filter((a) => a.date);
  if (!acts.length && !DAYS.some((d) => menuWin(d, "soir") || menuWin(d, "midi"))) return toast("Rien de planifié pour l'instant");
  const dt = (d, t) => d.replace(/-/g, "") + "T" + t.replace(":", "") + "00";
  const escI = (s) => String(s || "").replace(/[\\;,]/g, (c) => "\\" + c).replace(/\n/g, "\\n");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Mougins2027//FR", "CALSCALE:GREGORIAN"];
  acts.forEach((a) => {
    const p = partOf(a.part);
    lines.push("BEGIN:VEVENT", "UID:" + a.id + "@mougins2027", "DTSTAMP:" + new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z",
      "DTSTART;TZID=Europe/Paris:" + dt(a.date, p.start), "DTEND;TZID=Europe/Paris:" + dt(a.date, p.end),
      "SUMMARY:" + escI(a.title), "LOCATION:" + escI(a.place), "DESCRIPTION:" + escI((a.time ? a.time + " – " : "") + (a.url || "")), "END:VEVENT");
  });
  ["midi", "soir"].forEach((sl) => dinDays(sl).forEach((d) => { const w = menuWin(d, sl); if (!w) return;
    lines.push("BEGIN:VEVENT", "UID:menu-" + w.id + "@mougins2027", "DTSTAMP:" + new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z", "DTSTART;TZID=Europe/Paris:" + dt(d, sl === "midi" ? "12:30" : "19:30"), "DTEND;TZID=Europe/Paris:" + dt(d, sl === "midi" ? "13:30" : "21:30"), "SUMMARY:" + escI((w.type === "picnic" ? "🧺 " : MSLOTS[sl].i + " ") + w.title), "LOCATION:" + escI(w.type === "picnic" ? "Pique-nique" : "La Californian, Mougins"), "END:VEVENT"); }));
  lines.push("END:VCALENDAR");
  const blob = new Blob([lines.join("\r\n")], { type: "text/calendar" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob); link.download = "vacances-mougins-2027.ics"; link.click();
  toast("Fichier agenda créé 📲");
}

// ---------- Dépenses ----------
// Dépense liée à une activité : répartie selon les personnes inscrites (en direct), sinon selon la photo prise à l'enregistrement
function expInscrits(e) {
  const out = {};
  if (e.activityId && S.data.activities.some((a) => a.id === e.activityId)) rsvpOf(e.activityId).list.forEach((x) => { if (Number(x.count) > 0) out[x.familyId] = Number(x.count); });
  return Object.keys(out).length ? out : e.weights || {};
}
function balances() {
  const byCur = {};
  for (const e of S.data.expenses) {
    const cur = e.currency || "EUR";
    const b = (byCur[cur] ||= { total: 0, bal: {} });
    const amt = Number(e.amount) || 0;
    b.total += amt;
    let parts = (e.split && e.split.length ? e.split : fams().map((f) => f.id));
    const ins = e.mode === "inscrits" ? expInscrits(e) : null;
    if (ins && Object.keys(ins).length) parts = Object.keys(ins);
    const weights = parts.map((id) => (ins && ins[id] ? ins[id] : e.mode === "personnes" ? famSize(fam(id)) || 1 : 1));
    const wsum = weights.reduce((x, y) => x + y, 0) || 1;
    b.bal[e.paidBy] = (b.bal[e.paidBy] || 0) + amt;
    parts.forEach((id, i) => { b.bal[id] = (b.bal[id] || 0) - (amt * weights[i]) / wsum; });
  }
  // Remboursements (preuve Twint) validés : celui qui paie remonte, celui qui reçoit descend
  for (const p of S.data.settles || []) {
    if (!settleOk(p)) continue;
    const cur = p.cur || "CHF", b = (byCur[cur] ||= { total: 0, bal: {} }), a = Number(p.amountCur ?? p.amount) || 0;
    b.bal[p.from] = (b.bal[p.from] || 0) + a; b.bal[p.to] = (b.bal[p.to] || 0) - a;
  }
  for (const cur in byCur) byCur[cur].transfers = settle(byCur[cur].bal);
  return byCur;
}
function settle(bal) {
  {
    const b = { bal };
    const deb = [], cre = [];
    Object.entries(b.bal).forEach(([id, v]) => { if (v < -0.01) deb.push([id, -v]); else if (v > 0.01) cre.push([id, v]); });
    deb.sort((x, y) => y[1] - x[1]); cre.sort((x, y) => y[1] - x[1]);
    b.transfers = [];
    let i = 0, j = 0;
    while (i < deb.length && j < cre.length) {
      const m = Math.min(deb[i][1], cre[j][1]);
      b.transfers.push({ from: deb[i][0], to: cre[j][0], amount: m });
      deb[i][1] -= m; cre[j][1] -= m;
      if (deb[i][1] < 0.01) i++; if (cre[j][1] < 0.01) j++;
    }
    return b.transfers;
  }
}
// ---------- 🧾 Tickets de caisse : scan, lecture automatique, archivage ----------
const MAX_STORE = 1_400_000; // limite par image stockée
function loadImg(file) {
  return new Promise((res, rej) => { const u = URL.createObjectURL(file); const img = new Image(); img.onload = () => res(img); img.onerror = () => rej(new Error("image")); img.src = u; });
}
// Découpe une portion (sy, sh) de l'image source, à la largeur outW
function slice(img, sy, sh, outW) {
  const W = img.naturalWidth, r = outW / W, c = document.createElement("canvas");
  c.width = Math.round(outW); c.height = Math.max(1, Math.round(sh * r));
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, sy, W, sh, 0, 0, c.width, c.height);
  return c;
}
// JPEG sous une taille max : baisse la qualité, puis la résolution si besoin
function jpegUnder(c, max) {
  for (const q of [0.82, 0.72, 0.62, 0.52, 0.42]) { const d = c.toDataURL("image/jpeg", q); if (d.length <= max) return d; }
  const s = document.createElement("canvas"); s.width = Math.round(c.width * 0.75); s.height = Math.round(c.height * 0.75);
  s.getContext("2d").drawImage(c, 0, 0, s.width, s.height); return jpegUnder(s, max);
}
// Archive : largeur ≤ 1000 px, morceaux de ≤ 3000 px de haut (un long ticket = plusieurs morceaux empilés)
function storeParts(img) {
  const W = img.naturalWidth, H = img.naturalHeight, outW = Math.min(1000, W), r = outW / W, srcH = Math.floor(3000 / r), out = [];
  for (let y = 0; y < H; y += srcH) out.push(jpegUnder(slice(img, y, Math.min(srcH, H - y), outW), MAX_STORE));
  return out;
}
// Lecture IA : un ticket très allongé est découpé en tuiles lisibles qui se chevauchent (12 %)
function aiTiles(img) {
  const W = img.naturalWidth, H = img.naturalHeight, outW = Math.min(1100, W);
  if (H <= W * 2.2) { const r = Math.min(1, 1600 / Math.max(W, H)); return [jpegUnder(slice(img, 0, H, W * r), 1_200_000)]; }
  const tileH = Math.round(W * 1.6), step = Math.round(tileH * 0.88), out = [];
  for (let y = 0; y < H; y += step) { out.push(jpegUnder(slice(img, y, Math.min(tileH, H - y), outW), 1_200_000)); if (y + tileH >= H) break; }
  return out;
}
const RX = { state: null };
function receiptBox() {
  const st = RX.state;
  const cam = (label, cls) => `<label class="press cursor-pointer rounded-2xl ${cls} py-3 text-center text-sm font-black">${label}<input type="file" accept="image/*" capture="environment" class="hidden" onchange="APP.rxAdd(this)"></label>`;
  if (!st) return `<div id="rxbox" class="rounded-3xl bg-gradient-to-br from-slate-900 to-slate-700 p-4 text-white"><div class="flex items-center gap-3"><span class="text-3xl">🧾</span><div class="flex-1"><div class="font-black">Scanner le ticket</div><div class="text-xs text-white/70">Montant, magasin et date se remplissent tout seuls. Le ticket est gardé.</div></div></div>
      <div class="mt-3 grid grid-cols-2 gap-2">${cam("📷 Photo", "bg-orange-500")}<label class="press cursor-pointer rounded-2xl bg-white/15 py-3 text-center text-sm font-black">🖼️ Galerie<input type="file" accept="image/*" multiple class="hidden" onchange="APP.rxAdd(this)"></label></div>
      <p class="mt-2 text-[11px] text-white/60">Ticket long ? Prends-le en plusieurs photos de haut en bas, puis touche « Analyser ».</p></div>`;
  const n = st.previews.length;
  const strip = `<div class="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 no-scrollbar">${st.previews.map((p, i) => `<div class="relative shrink-0"><img src="${p}" class="h-20 w-14 rounded-lg object-cover object-top ring-2 ring-white/20"><span class="absolute left-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-orange-500 text-[10px] font-black">${i + 1}</span>${!st.busy && st.phase === "collect" && i === n - 1 ? `<button type="button" onclick="APP.rxUndo()" class="absolute -right-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full bg-white text-xs font-black text-slate-900 shadow">✕</button>` : ""}</div>`).join("")}
    ${!st.busy ? `<label class="grid h-20 w-14 shrink-0 cursor-pointer place-items-center rounded-lg border-2 border-dashed border-white/30 text-2xl">＋<input type="file" accept="image/*" capture="environment" class="hidden" onchange="APP.rxAdd(this)"></label>` : ""}</div>`;
  if (st.phase === "collect" && !st.busy) return `<div id="rxbox" class="rounded-3xl bg-gradient-to-br from-slate-900 to-slate-700 p-4 text-white"><div class="mb-2 flex items-center justify-between"><div class="font-black">🧾 ${n} photo${n > 1 ? "s" : ""} du ticket</div><span class="text-[11px] text-white/60">de haut en bas</span></div>${strip}
      <div class="mt-3 grid grid-cols-2 gap-2">${cam("📷 Photo suivante", "bg-white/15")}<button type="button" onclick="APP.rxAnalyze()" class="press rounded-2xl bg-orange-500 py-3 text-sm font-black">✅ Analyser</button></div>
      <p class="mt-2 text-[11px] text-white/60">Fais chevaucher un peu chaque photo avec la précédente. Quand tout le ticket est pris, touche « Analyser ».</p></div>`;
  return `<div id="rxbox" class="rounded-3xl bg-gradient-to-br from-slate-900 to-slate-700 p-4 text-white">
    <div class="mb-2 flex items-center gap-2"><div class="min-w-0 flex-1"><div class="font-black">${st.busy ? (st.phase === "prep" ? "⏳ Préparation…" : "⏳ Lecture du ticket…") : st.error ? "⚠️ Lecture incomplète" : "✅ Ticket lu"}</div><div class="truncate text-xs text-white/70">${esc(st.msg || "")}</div></div></div>
    ${strip}
    ${st.busy && st.phase === "read" ? `<div class="mt-3 h-2 overflow-hidden rounded-full bg-white/15"><div class="h-full rounded-full bg-orange-500 transition-all" style="width:${Math.round((st.done / Math.max(1, st.total)) * 100)}%"></div></div>` : ""}
    ${!st.busy && st.res && st.res.items.length ? `<details class="mt-3 rounded-2xl bg-white/10 p-3 text-sm"><summary class="cursor-pointer font-bold">🧾 ${st.res.items.length} article${st.res.items.length > 1 ? "s" : ""} lus${st.check ? ` · ${st.check}` : ""}</summary><div class="mt-2 max-h-48 space-y-1 overflow-y-auto">${st.res.items.map((x) => `<div class="flex justify-between gap-2 text-xs"><span class="truncate">${x.qty && x.qty !== 1 ? x.qty + " × " : ""}${esc(x.name)}</span><span class="font-bold">${x.price.toFixed(2)}</span></div>`).join("")}</div></details>` : ""}
    ${st.busy ? "" : `<div class="mt-3 grid grid-cols-2 gap-2">${cam("➕ Ajouter la suite", "bg-white/15 !py-2.5 !text-xs")}<button type="button" onclick="APP.rxReset()" class="press rounded-2xl bg-white/15 py-2.5 text-xs font-black">↺ Recommencer</button></div>`}
  </div>`;
}
const rxRender = () => { const b = $("#rxbox"); if (b) b.outerHTML = receiptBox(); };
function rxReset() { RX.state = null; rxRender(); }
// Ajoute des photos à la pile (sans analyser) : on enchaîne les photos, puis « Analyser »
async function rxAdd(input) {
  const files = [...(input.files || [])]; input.value = ""; if (!files.length) return;
  if (!RX.state) RX.state = { photos: [], previews: [], res: null, total: 0, done: 0, phase: "collect" };
  const st = RX.state; const wasRead = st.phase === "done" || st.phase === "error";
  st.busy = true; st.phase = "prep"; st.msg = "Préparation de la photo…"; rxRender();
  try {
    for (const f of files) {
      const img = await loadImg(f);
      st.photos.push({ parts: storeParts(img), tiles: aiTiles(img), results: null });
      st.previews.push(jpegUnder(slice(img, 0, Math.min(img.naturalHeight, img.naturalWidth * 1.4), 120), 60000));
      URL.revokeObjectURL(img.src);
    }
  } catch { toast("Photo illisible, réessaie"); }
  st.busy = false; vibrate();
  if (wasRead) return rxAnalyze(); // suite ajoutée après une analyse : on relit seulement la nouvelle partie
  st.phase = "collect"; rxRender();
}
function rxUndo() { const st = RX.state; if (!st) return; st.photos.pop(); st.previews.pop(); if (!st.photos.length) RX.state = null; rxRender(); }
async function rxAnalyze() {
  const st = RX.state; if (!st || !st.photos.length) return;
  const jobs = []; st.photos.forEach((ph, pi) => { if (!ph.results) { ph.results = new Array(ph.tiles.length); ph.tiles.forEach((t, ti) => jobs.push({ ph, ti, t })); } });
  const all = st.photos.reduce((n, ph) => n + ph.tiles.length, 0);
  st.busy = true; st.phase = "read"; st.error = false; st.total = jobs.length; st.done = 0; st.msg = `Lecture de ${st.photos.length} photo${st.photos.length > 1 ? "s" : ""}…`; rxRender();
  let next = 0, idx = 0; const order = new Map(); st.photos.forEach((ph) => ph.tiles.forEach((_, ti) => order.set(ph.tiles[ti], ++idx)));
  await Promise.all([0, 1, 2].map(async () => { while (next < jobs.length) { const j = jobs[next++]; try { j.ph.results[j.ti] = await api("POST", { image: j.t, part: order.get(j.t), parts: all }, "", "/api/receipt"); } catch { j.ph.results[j.ti] = null; } st.done++; st.msg = `Lecture partie ${st.done}/${st.total}…`; rxRender(); } }));
  st.res = mergeReceipt(st.photos.flatMap((ph) => ph.results).filter(Boolean));
  st.parts = st.photos.flatMap((ph) => ph.parts);
  st.busy = false;
  const r = st.res, f = $("form[onsubmit*=submitExpense]");
  if (!r || (!r.total && !r.items.length)) { st.phase = "error"; st.error = true; st.msg = "Montant illisible : saisis-le à la main. Le ticket sera quand même gardé."; return rxRender(); }
  st.phase = "done";
  const sum = Math.round(r.items.reduce((n, x) => n + x.price, 0) * 100) / 100;
  const amount = r.total ?? sum;
  st.check = r.total && r.items.length ? (Math.abs(sum - r.total) < 0.05 ? "✓ total vérifié" : `⚠️ articles = ${sum.toFixed(2)}`) : "";
  st.msg = [r.merchant, amount != null ? `${amount.toFixed(2)} ${r.currency === "CHF" ? "CHF" : "€"}` : "", r.date ? new Date(r.date + "T12:00").toLocaleDateString("fr-CH") : ""].filter(Boolean).join(" · ");
  if (f) {
    if (amount != null) f.amount.value = amount.toFixed(2);
    if (r.merchant && !f.label.value) f.label.value = r.merchant;
    if (r.date) f.date.value = r.date;
    if (r.currency) f.currency.value = r.currency;
    const cat = guessExpCat((r.merchant || "") + " " + r.items.map((x) => x.name).join(" "));
    const radio = cat && f.querySelector(`[name=category][value="${cat}"]`); if (radio) radio.checked = true;
  }
  vibrate(); rxRender();
}
// Fusion des parties : en-tête de la 1re, total de la dernière qui en a un, articles sans doublons au chevauchement
function mergeReceipt(list) {
  if (!list.length) return null;
  const out = { merchant: null, date: null, currency: null, total: null, items: [] };
  list.forEach((r) => {
    out.merchant ||= r.merchant; out.date ||= r.date; out.currency ||= r.currency;
    if (r.total != null) out.total = r.total;
    (r.items || []).forEach((x) => { const recent = out.items.slice(-4); if (!recent.some((y) => y.name.toLowerCase() === x.name.toLowerCase() && y.price === x.price)) out.items.push(x); });
  });
  return out;
}
function guessExpCat(t) {
  const s = t.toLowerCase(), has = (c) => EXP_CATS[c] != null;
  if (/carrefour|leclerc|intermarch|auchan|casino|monoprix|lidl|aldi|super ?u|spar|franprix|coop|migros|march[ée]|boulang|boucher/.test(s) && has("Courses")) return "Courses";
  if (/restaurant|brasserie|pizz|caf[ée]|bar |snack|trattoria|bistro|menu|plat/.test(s)) return Object.keys(EXP_CATS).find((c) => /resto/i.test(c)) || null;
  if (/total ?energies|esso|shell|bp |carburant|gazole|sp95|sp98|p[ée]age|parking/.test(s)) return Object.keys(EXP_CATS).find((c) => /transport|essence|voiture/i.test(c)) || null;
  return null;
}
// Envoi des images du ticket (archivées, hors album souvenirs)
async function uploadReceipt(expId) {
  const st = RX.state; if (!st || !st.parts.length) return [];
  const ids = [];
  for (let i = 0; i < st.parts.length; i++) {
    const meta = { id: uid(), album: "receipt", expenseId: expId, part: i, by: S.me, createdAt: Date.now() };
    try { await api("POST", { meta, full: st.parts[i], thumb: i === 0 ? st.previews[0] : st.previews[0] }, "", "/api/photo"); ids.push(meta.id); (S.data.photos = S.data.photos || []).push(meta); }
    catch { toast("⚠️ Une partie du ticket n'a pas pu être gardée"); }
  }
  return ids;
}
// Visionneuse : toutes les parties empilées, zoom au toucher, téléchargement
function openReceipt(expId) {
  const e = S.data.expenses.find((x) => x.id === expId); if (!e) return;
  const ids = e.receipts || [];
  sheet(`<div class="flex items-center justify-between"><div><h2 class="text-xl font-black">🧾 ${esc(e.label || "Ticket")}</h2><p class="text-sm text-slate-500">${fmtMoney(Number(e.amount), e.currency)} · ${e.date ? new Date(e.date + "T12:00").toLocaleDateString("fr-CH", { day: "numeric", month: "long" }) : ""} · ${esc(fam(e.paidBy).name)}</p></div></div>
    <div id="rxview" class="-mx-5 mt-3 overflow-auto bg-slate-100" style="max-height:62vh"><div id="rxzoom" class="mx-auto transition-all" style="width:100%">${ids.map((id) => `<img src="${photoUrl(id)}" class="block w-full" loading="lazy" alt="">`).join("")}</div></div>
    <div class="mt-3 grid grid-cols-3 gap-2"><button onclick="APP.rxZoom(-1)" class="press rounded-2xl bg-slate-100 py-3 font-black">－</button><button onclick="APP.rxZoom(1)" class="press rounded-2xl bg-slate-100 py-3 font-black">＋ Zoom</button><a href="${photoUrl(ids[0])}" download="ticket-${esc(e.date || "")}.jpg" class="press rounded-2xl bg-slate-900 py-3 text-center text-sm font-bold text-white">⬇️</a></div>
    ${(e.receiptItems || []).length ? `<details class="mt-3 rounded-2xl bg-slate-50 p-3 text-sm"><summary class="cursor-pointer font-bold">${e.receiptItems.length} articles lus</summary><div class="mt-2 space-y-1">${e.receiptItems.map((x) => `<div class="flex justify-between gap-2 text-xs"><span>${x.qty && x.qty !== 1 ? x.qty + " × " : ""}${esc(x.name)}</span><b>${Number(x.price).toFixed(2)}</b></div>`).join("")}</div></details>` : ""}
    <button onclick="APP.closeSheet();APP.openExpense('${e.id}')" class="mt-3 w-full py-2 text-sm font-bold text-slate-500">✏️ Modifier la dépense</button>`);
}
function rxZoom(d) { const z = $("#rxzoom"); if (!z) return; const w = Math.min(400, Math.max(100, (parseInt(z.style.width) || 100) + d * 50)); z.style.width = w + "%"; }
function viewReceipts() {
  const list = S.data.expenses.filter((e) => (e.receipts || []).length).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const q = (S.rxq || "").toLowerCase();
  const shown = q ? list.filter((e) => (e.label + " " + (e.receiptItems || []).map((x) => x.name).join(" ")).toLowerCase().includes(q)) : list;
  return `${header(`<button onclick="APP.go('money')" class="mr-1 text-orange-600">‹</button> Tickets`, `${list.length} ticket${list.length > 1 ? "s" : ""} gardé${list.length > 1 ? "s" : ""}`)}
  ${list.length > 3 ? `<input value="${esc(S.rxq || "")}" oninput="APP.rxSearch(this.value)" placeholder="🔎 Chercher un magasin, un article…" class="mb-3 w-full rounded-2xl bg-white px-4 py-3 shadow-sm outline-none">` : ""}
  <div class="grid grid-cols-2 gap-3">${shown.map((e) => `<button onclick="APP.openReceipt('${e.id}')" class="press overflow-hidden rounded-2xl bg-white text-left shadow-sm"><div class="h-36 overflow-hidden bg-slate-100"><img src="${photoUrl(e.receipts[0], "thumb")}" loading="lazy" class="w-full object-cover object-top"></div>
    <div class="p-2.5"><div class="truncate text-sm font-black">${esc(e.label)}</div><div class="flex justify-between text-xs text-slate-500"><span>${e.date ? new Date(e.date + "T12:00").toLocaleDateString("fr-CH", { day: "numeric", month: "short" }) : ""}${e.receipts.length > 1 ? ` · ${e.receipts.length} parties` : ""}</span><b class="text-slate-800">${fmtMoney(Number(e.amount), e.currency)}</b></div></div></button>`).join("") || `<p class="col-span-2 py-8 text-center text-sm text-slate-400">${q ? "Aucun ticket trouvé" : "Aucun ticket gardé pour l'instant. Scanne un ticket en ajoutant une dépense."}</p>`}</div>`;
}


// ---------- Remboursements avec preuve de paiement (Twint) ----------
const settleOk = (p) => p.status === "ok" || p.status === "confirmed";
const canSeeProof = (p) => isAdminMode() || p.from === S.me || p.to === S.me || p.by === meWho();
const SETTLE_ST = { ok: ["✅", "Validé par l'IA", "bg-emerald-100 text-emerald-700"], confirmed: ["✅", "Confirmé", "bg-emerald-100 text-emerald-700"], check: ["⏳", "À vérifier", "bg-amber-100 text-amber-800"] };
const normName = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z ]/g, " ").trim();
// Trouve la famille du destinataire lu par l'IA (prénom ou nom de famille)
function famByName(name) {
  const n = normName(name); if (!n) return null; const words = n.split(/\s+/).filter((w) => w.length > 2);
  for (const f of fams()) {
    const names = [f.name, ...(f.members || []).map((m) => m.name)].map(normName);
    if (names.some((x) => x && (n.includes(x) || words.some((w) => x.split(/\s+/).includes(w))))) return f.id;
  }
  return null;
}
function settleCheck(st) {
  const ai = st.ai; if (!ai) return { status: "check", why: "Pas de lecture automatique" };
  const amt = Number(st.amount) || 0, why = [];
  if (!ai.paid) why.push("la capture ne montre pas un paiement envoyé");
  if (!ai.amount || Math.abs(ai.amount - amt) > Math.max(0.05, amt * 0.01)) why.push(`montant lu : ${ai.amount ? fmtMoney(ai.amount, ai.currency || "CHF") : "illisible"}`);
  if (ai.recipient && famByName(ai.recipient) && famByName(ai.recipient) !== st.to) why.push(`destinataire lu : ${ai.recipient}`);
  return why.length ? { status: "check", why: why.join(" · ") } : { status: "ok", why: "" };
}
function openSettle(pre) {
  if (kidNo("Les dépenses")) return;
  const p = pre || {};
  S.st = { to: p.to || (fams().find((f) => f.id !== S.me) || {}).id, cur: p.cur || "CHF", amount: p.amount ? Math.round(p.amount * 100) / 100 : "", phase: "photo", img: null, thumb: null, ai: null };
  settleSheet();
}
function settleSheet() {
  const st = S.st, eur = st.cur === "EUR";
  const famSel = fams().filter((f) => f.id !== S.me).map((f) => `<option value="${f.id}" ${f.id === st.to ? "selected" : ""}>${esc(f.emoji || "")} ${esc(f.name)}</option>`).join("");
  const ai = st.ai, chk = st.img && st.phase === "done" ? settleCheck(st) : null;
  sheet(`<h2 class="text-2xl font-black">📲 J'ai remboursé</h2><p class="text-sm text-slate-500">Ajoute la capture d'écran du paiement Twint : l'IA la vérifie et les comptes s'équilibrent.</p>
    <div class="mt-4">${st.img ? `<div class="relative mx-auto w-40 overflow-hidden rounded-2xl shadow-md"><img src="${st.thumb}" class="w-full">${st.phase === "read" ? `<div class="absolute inset-0 grid place-items-center bg-white/70 text-sm font-black">🔎 Lecture…</div>` : ""}</div>
        <label class="mt-2 block cursor-pointer text-center text-sm font-bold text-sky-600">Changer la capture<input type="file" accept="image/*" class="hidden" onchange="APP.settlePhoto(this)"></label>`
      : `<label class="press flex cursor-pointer flex-col items-center gap-1 rounded-3xl border-2 border-dashed border-slate-300 bg-slate-50 py-8 text-center"><span class="text-5xl">📸</span><span class="font-black">Ajouter la capture Twint</span><span class="text-xs text-slate-500">Capture d'écran de l'écran « Paiement envoyé »</span><input type="file" accept="image/*" class="hidden" onchange="APP.settlePhoto(this)"></label>`}</div>
    ${ai ? `<div class="mt-3 rounded-2xl bg-slate-50 p-3 text-sm"><div class="font-black">🤖 L'IA a lu</div>
      <div class="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-slate-600"><span>Montant</span><b>${ai.amount ? fmtMoney(ai.amount, ai.currency || "CHF") : "?"}</b><span>Destinataire</span><b>${esc(ai.recipient || "?")}</b><span>Date</span><b>${ai.date ? new Date(ai.date + "T12:00").toLocaleDateString("fr-CH") : "?"}</b><span>Paiement envoyé</span><b>${ai.paid ? "oui ✓" : "non ✗"}</b></div></div>` : st.err ? `<p class="mt-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-800">${esc(st.err)}</p>` : ""}
    <form onsubmit="APP.settleSave(event)" class="mt-4 space-y-3">
      <label class="block"><span class="mb-1 block text-sm font-bold text-slate-600">Payé à</span><select name="to" onchange="APP.settleSet('to',this.value)" class="w-full rounded-2xl bg-slate-100 px-4 py-3 font-bold">${famSel}</select></label>
      <label class="block"><span class="mb-1 block text-sm font-bold text-slate-600">Montant envoyé (CHF)</span><input name="amount" inputmode="decimal" value="${st.amount}" oninput="APP.settleSet('amount',this.value,1)" required class="w-full rounded-2xl bg-slate-100 px-4 py-3 text-2xl font-black"></label>
      <div class="grid grid-cols-2 gap-2">${[["CHF", "Dette en CHF"], ["EUR", "Dette en euros"]].map(([c, l]) => `<button type="button" onclick="APP.settleSet('cur','${c}')" class="press rounded-2xl py-2.5 text-sm font-bold ${st.cur === c ? "bg-slate-900 text-white" : "bg-slate-100"}">${l}</button>`).join("")}</div>
      ${eur ? `<p class="text-xs text-slate-500">💱 Converti au taux du jour : ${st.amount && S.fx?.rate ? `${fmtMoney(Number(st.amount), "CHF")} = <b>${fmtMoney(Number(st.amount) / S.fx.rate, "EUR")}</b> de dette en moins` : "taux indisponible"}</p>` : ""}
      ${chk ? `<div class="rounded-2xl ${chk.status === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"} p-3 text-sm font-bold">${chk.status === "ok" ? "✅ Tout correspond : les comptes seront équilibrés tout de suite." : `⏳ À vérifier (${esc(chk.why)}). Tu peux corriger ci-dessus, sinon l'admin ou le destinataire confirmera.`}</div>` : ""}
      <button ${st.phase === "read" || st.phase === "up" ? "disabled" : ""} class="press w-full rounded-2xl bg-emerald-600 py-4 text-lg font-black text-white disabled:opacity-50">${st.phase === "up" ? "Envoi…" : "Enregistrer le remboursement"}</button></form>
    <p class="mt-2 text-center text-[11px] text-slate-400">🔒 La capture n'est visible que par toi, le destinataire et l'admin.</p>`);
}
function settleSet(k, v, quiet) { const f = $("#modal form"); if (f && !quiet) { S.st.amount = f.amount.value; S.st.to = f.to.value; } S.st[k] = v; if (k === "to") S.st.toLocked = true; if (!quiet) settleSheet(); }
async function settlePhoto(input) {
  const file = input.files && input.files[0]; input.value = ""; if (!file) return;
  const st = S.st; st.phase = "read"; st.ai = null; st.err = "";
  try {
    const img = await loadImg(file), w = Math.min(900, img.naturalWidth), h = Math.round(img.naturalHeight * (w / img.naturalWidth));
    const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(img, 0, 0, w, h);
    st.img = jpegUnder(c, 900000);
    const t = document.createElement("canvas"); t.width = 240; t.height = Math.round(h * (240 / w)); t.getContext("2d").drawImage(c, 0, 0, t.width, t.height); st.thumb = jpegUnder(t, 80000);
  } catch { st.phase = "photo"; toast("⚠️ Image impossible à lire"); return settleSheet(); }
  settleSheet();
  try {
    const ai = await api("POST", { image: st.img }, "", "/api/proof"); st.ai = ai;
    if (ai.amount && !Number(st.amount)) st.amount = ai.amount;
    const f = ai.recipient && famByName(ai.recipient); if (f && f !== S.me && !S.st.toLocked) st.to = f;
  } catch { st.err = "🤖 Lecture automatique impossible pour l'instant : enregistre quand même, l'admin ou le destinataire confirmera."; }
  st.phase = "done"; if (S.st === st) settleSheet();
}
async function settleSave(e) {
  e.preventDefault(); const st = S.st, f = e.target;
  st.to = f.to.value; st.amount = parseFloat(String(f.amount.value).replace(",", ".")) || 0;
  if (!st.amount) return toast("Indique le montant");
  if (!st.img) return toast("📸 Ajoute la capture du paiement");
  st.phase = "up"; settleSheet();
  const meta = { id: uid(), album: "proof", by: S.me, createdAt: Date.now() };
  try { await api("POST", { meta, full: st.img, thumb: st.thumb }, "", "/api/photo"); (S.data.photos = S.data.photos || []).push(meta); }
  catch { st.phase = "done"; settleSheet(); return toast("⚠️ Envoi de la capture impossible, réessaie"); }
  const chk = settleCheck(st), rate = S.fx?.rate;
  const item = { id: uid(), from: S.me, to: st.to, by: meWho(), amount: st.amount, cur: st.cur, amountCur: st.cur === "EUR" && rate ? Math.round((st.amount / rate) * 100) / 100 : st.amount, rate: st.cur === "EUR" ? rate : null,
    proof: meta.id, ai: st.ai, status: chk.status, why: chk.why, date: localDate(), createdAt: Date.now() };
  if (st.cur === "EUR" && !rate) item.status = "check";
  closeSheet(); await save("settles", item, true);
  toast(item.status === "ok" ? "✅ Remboursement validé, comptes équilibrés" : "⏳ Enregistré : en attente de vérification");
  if (!SIM.on) api("POST", { title: "💸 Remboursement reçu", body: `${fam(S.me).name} t'a envoyé ${fmtMoney(item.amount, "CHF")} par Twint${item.status === "ok" ? "" : " : touche pour confirmer"}`, fam: S.me, toFam: item.to }, "", "/api/push/notify").catch(() => {});
}
function settleList() {
  const list = [...(S.data.settles || [])].sort((a, b) => b.createdAt - a.createdAt);
  if (!list.length) return "";
  return card(`<div class="mb-1 font-black">📲 Remboursements</div>${list.map((p) => { const [ic, lb, cl] = SETTLE_ST[p.status] || SETTLE_ST.check; return `<button onclick="APP.viewSettle('${p.id}')" class="press flex w-full items-center gap-3 border-t border-slate-100 py-3 text-left first:border-0">
    ${canSeeProof(p) && p.proof ? `<img src="${photoUrl(p.proof, "thumb")}" class="h-12 w-9 shrink-0 rounded-lg object-cover shadow-sm">` : `<span class="grid h-12 w-9 shrink-0 place-items-center rounded-lg bg-slate-100">🔒</span>`}
    <span class="min-w-0 flex-1"><span class="block truncate text-sm font-bold">${fi(fam(p.from))} ${esc(fam(p.from).name)} → ${fi(fam(p.to))} ${esc(fam(p.to).name)}</span><span class="mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${cl}">${ic} ${lb}</span></span>
    <span class="text-right font-black">${fmtMoney(p.amount, "CHF")}${p.cur === "EUR" ? `<span class="block text-[11px] font-semibold text-slate-400">= ${fmtMoney(p.amountCur, "EUR")}</span>` : ""}</span></button>`; }).join("")}`);
}
function viewSettle(id) {
  const p = (S.data.settles || []).find((x) => x.id === id); if (!p) return;
  const [ic, lb, cl] = SETTLE_ST[p.status] || SETTLE_ST.check, see = canSeeProof(p), mine = p.from === S.me || isAdminMode(), canOk = p.status === "check" && (isAdminMode() || p.to === S.me);
  sheet(`<h2 class="text-xl font-black">📲 Remboursement</h2>
    <div class="mt-1 text-sm">${famChip(p.from)} → ${famChip(p.to)}</div>
    <div class="mt-3 flex items-end justify-between"><div class="text-3xl font-black">${fmtMoney(p.amount, "CHF")}</div><span class="rounded-full px-2.5 py-1 text-xs font-bold ${cl}">${ic} ${lb}</span></div>
    ${p.cur === "EUR" ? `<p class="text-xs text-slate-500">Dette en euros : ${fmtMoney(p.amountCur, "EUR")} remboursés (1 € = ${(p.rate || 0).toFixed(4)} CHF)</p>` : ""}
    ${p.why ? `<p class="mt-2 rounded-xl bg-amber-50 p-2 text-xs text-amber-800">${esc(p.why)}</p>` : ""}
    ${p.ai ? `<p class="mt-2 text-xs text-slate-500">🤖 Lu : ${p.ai.amount ? fmtMoney(p.ai.amount, p.ai.currency || "CHF") : "?"} · à ${esc(p.ai.recipient || "?")}${p.ai.date ? " · " + new Date(p.ai.date + "T12:00").toLocaleDateString("fr-CH") : ""}</p>` : ""}
    ${see && p.proof ? `<a href="${photoUrl(p.proof)}" target="_blank" class="mt-3 block w-full overflow-hidden rounded-2xl bg-slate-100"><img src="${photoUrl(p.proof)}" class="mx-auto max-h-[50vh]"></a>` : `<p class="mt-3 rounded-2xl bg-slate-50 p-4 text-center text-sm text-slate-500">🔒 Capture visible seulement par les deux familles et l'admin</p>`}
    ${mine ? `<label class="mt-4 block"><span class="mb-1 block text-sm font-bold text-slate-600">Destinataire</span><select onchange="APP.settleTo('${p.id}',this.value)" class="w-full rounded-2xl bg-slate-100 px-4 py-3 font-bold">${fams().filter((f) => f.id !== p.from).map((f) => `<option value="${f.id}" ${f.id === p.to ? "selected" : ""}>${esc(f.emoji || "")} ${esc(f.name)}</option>`).join("")}</select></label>` : ""}
    <div class="mt-4 grid gap-2">${canOk ? `<button onclick="APP.settleConfirm('${p.id}')" class="press rounded-2xl bg-emerald-600 py-3 font-black text-white">✅ ${p.to === S.me ? "J'ai bien reçu" : "Valider"}</button>` : ""}
      ${mine ? `<button onclick="APP.settleDel('${p.id}')" class="press rounded-2xl bg-rose-50 py-3 text-sm font-bold text-rose-600">Supprimer</button>` : ""}</div>`);
}
async function settleTo(id, to) {
  const p = (S.data.settles || []).find((x) => x.id === id); if (!p) return;
  const n = { ...p, to }; if (n.status === "ok" && p.ai?.recipient && famByName(p.ai.recipient) && famByName(p.ai.recipient) !== to) { n.status = "check"; n.why = `destinataire lu : ${p.ai.recipient}`; }
  await save("settles", n, true); toast("Destinataire modifié"); viewSettle(id);
}
async function settleConfirm(id) { const p = (S.data.settles || []).find((x) => x.id === id); if (!p) return; await save("settles", { ...p, status: "confirmed", why: "", okBy: meWho() }, true); toast("✅ Confirmé, comptes équilibrés"); viewSettle(id); }
async function settleDel(id) { if (!confirm("Supprimer ce remboursement ?")) return; closeSheet(); await remove("settles", id); }

// Tout ramené en CHF au taux du jour (seulement s'il y a des dépenses en euros)
function chfAll(b) {
  if (!b.EUR || !b.CHF || !S.fx || !S.fx.rate) return null; // le bilan global n'a de sens que si on a des euros ET des francs
  const bal = {}; let total = 0;
  for (const [cur, x] of Object.entries(b)) { total += toChf(x.total, cur); for (const [id, v] of Object.entries(x.bal)) bal[id] = (bal[id] || 0) + toChf(v, cur); }
  return { total, bal, transfers: settle(bal) };
}
function viewMoney() {
  if (S.sub === "receipts") return viewReceipts();
  const b = balances(), all = chfAll(b);
  const exps = [...S.data.expenses].sort((x, y) => (y.date || "").localeCompare(x.date || "") || (y.createdAt || 0) - (x.createdAt || 0));
  return `${header("Dépenses", "Qui a payé quoi, qui doit combien", `<button onclick="APP.openExpense()" class="press grid h-12 w-12 place-items-center rounded-2xl bg-orange-500 text-2xl font-black text-white shadow-lg">＋</button>`)}
  <div class="space-y-4">
    ${(() => { const n = S.data.expenses.filter((e) => (e.receipts || []).length).length; return `<div class="grid grid-cols-2 gap-2"><button onclick="APP.openExpense()" class="press flex items-center justify-center gap-2 rounded-2xl bg-slate-900 py-4 text-sm font-black text-white shadow-sm">📷 Scanner un ticket</button><button onclick="APP.go('money','receipts')" class="press flex items-center justify-center gap-2 rounded-2xl bg-white py-4 text-sm font-black shadow-sm">🧾 Tickets${n ? ` <span class="rounded-full bg-orange-500 px-1.5 text-[11px] text-white">${n}</span>` : ""}</button>
      <button onclick="APP.openSettle()" class="press col-span-2 flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 py-4 text-sm font-black text-white shadow-sm">📲 J'ai remboursé quelqu'un (preuve Twint)</button></div>`; })()}
    ${all ? `<div class="rounded-3xl bg-gradient-to-br from-rose-600 to-red-700 p-4 text-white shadow-md">
      <div class="flex items-end justify-between"><div><div class="text-xs font-bold uppercase tracking-wider text-white/70">🇨🇭 Bilan global en francs suisses</div><div class="text-3xl font-black">${fmtMoney(all.total, "CHF")}</div></div></div>
      <div class="mt-3 space-y-1.5">${fams().map((f) => { const v = all.bal[f.id] || 0; return `<div class="flex items-center justify-between"><span class="font-bold">${fi(f)} ${esc(f.name)}</span><span class="font-black">${v > 0 ? "+" : ""}${fmtMoney(v, "CHF")}</span></div>`; }).join("")}</div>
      ${all.transfers.length ? `<div class="mt-3 rounded-2xl bg-white/15 p-3"><div class="mb-1 text-sm font-black">💸 Pour tout équilibrer en CHF</div>${all.transfers.map((t) => `<div class="flex items-center gap-2 py-0.5 text-sm"><span class="min-w-0 flex-1 truncate">${fi(fam(t.from))} ${esc(fam(t.from).name)} → ${fi(fam(t.to))} ${esc(fam(t.to).name)}</span><span class="shrink-0 font-black">${fmtMoney(t.amount, "CHF")}</span></div>`).join("")}</div>` : ""}
      <div class="mt-2 text-[11px] text-white/70">💱 ${fxLine()} · euros et francs additionnés</div></div>` : ""}
    ${Object.keys(b).length ? Object.entries(b).map(([cur, x]) => card(`
      <div class="flex items-end justify-between"><div><div class="text-xs font-bold uppercase tracking-wider text-slate-400">Total ${cur}</div><div class="text-3xl font-black">${fmtMoney(x.total, cur)}</div>${chfNote(x.total, cur, "text-sm")}</div>${cur === "EUR" && fxLine() ? `<div class="text-right text-[10px] text-slate-400">💱 ${fxLine().replace(" · ", "<br>")}</div>` : ""}</div>
      <div class="mt-4 space-y-2">${fams().map((f) => { const v = x.bal[f.id] || 0; return `<div class="flex items-center justify-between"><span>${famChip(f.id)}</span><span class="text-right font-black ${v > 0.01 ? "text-emerald-600" : v < -0.01 ? "text-rose-600" : "text-slate-400"}">${v > 0 ? "+" : ""}${fmtMoney(v, cur)}${Math.abs(v) > 0.01 ? chfNote(v, cur) : ""}</span></div>`; }).join("")}</div>
      ${x.transfers.length ? `<div class="mt-4 rounded-2xl bg-slate-50 p-3"><div class="mb-2 text-sm font-black">💸 Pour équilibrer</div>${x.transfers.map((t) => `<div class="flex items-center justify-between py-1 text-sm">${famChip(t.from, true)}<span class="text-slate-400">→</span>${famChip(t.to, true)}<span class="text-right font-black">${fmtMoney(t.amount, cur)}${chfNote(t.amount, cur)}</span></div>${t.from === S.me ? `<button onclick="APP.openSettle({to:'${t.to}',cur:'${cur}',amount:${(toChf(t.amount, cur) || t.amount).toFixed(2)}})" class="press mb-1 w-full rounded-xl bg-emerald-600 py-2 text-xs font-black text-white">📲 J'ai payé par Twint : ajouter la preuve</button>` : ""}`).join("")}</div>` : `<div class="mt-4 rounded-2xl bg-emerald-50 p-3 text-center text-sm font-bold text-emerald-700">Tout est équilibré ✨</div>`}
    `)).join("") : card(`<div class="py-6 text-center"><div class="text-5xl">💶</div><p class="mt-3 font-bold">Aucune dépense</p><p class="text-sm text-slate-500">Ajoute les courses, restos, activités… le calcul se fait tout seul.</p></div>`)}
    ${settleList()}
    ${exps.length ? card(`<div class="mb-1 font-black">Historique</div>${exps.map((e) => `<button onclick="APP.openExpense('${e.id}')" class="press flex w-full items-center gap-3 border-t border-slate-100 py-3 text-left first:border-0">
      <span class="text-2xl">${EXP_CATS[e.category] || "💳"}</span><span class="min-w-0 flex-1"><span class="block truncate font-bold">${(e.receipts || []).length ? "🧾 " : ""}${esc(e.label)}</span><span class="text-xs text-slate-500">${e.demo ? `<span class="mr-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">exemple</span>` : ""}${fi(fam(e.paidBy))} ${esc(fam(e.paidBy).name)} · ${e.date ? new Date(e.date + "T12:00").toLocaleDateString("fr-CH", { day: "numeric", month: "short" }) : ""} · ${(e.split || []).length === fams().length || !(e.split || []).length ? "tous" : (e.split || []).map((id) => fi(fam(id))).join("")}${e.mode === "personnes" ? " · /pers." : ""}${e.mode === "inscrits" ? ` · 🎯 ${esc((S.data.activities.find((a) => a.id === e.activityId) || {}).title || "inscrits")}` : ""}</span></span>
      <span class="text-right font-black">${fmtMoney(Number(e.amount), e.currency)}${chfNote(Number(e.amount), e.currency || "EUR")}</span></button>`).join("")}`) : ""}
  </div>`;
}
function openExpense(id, pre) {
  if (kidNo("Les dépenses")) return;
  const e = S.data.expenses.find((x) => x.id === id) || { paidBy: S.me, split: fams().map((f) => f.id), currency: "EUR", mode: "familles", category: "Courses", date: localDate(), ...(pre || {}) };
  RX.state = null;
  sheet(`<h2 class="text-xl font-black">${id ? "Modifier la dépense" : "Nouvelle dépense"}</h2>
  <form onsubmit="APP.submitExpense(event)" class="mt-4 space-y-3">
    ${(e.receipts || []).length ? `<button type="button" onclick="APP.openReceipt('${e.id}')" class="press flex w-full items-center gap-3 rounded-2xl bg-slate-100 p-2 text-left"><img src="${photoUrl(e.receipts[0], "thumb")}" class="h-14 w-11 rounded-lg object-cover object-top"><span class="flex-1 text-sm font-bold">🧾 Voir le ticket${e.receipts.length > 1 ? ` (${e.receipts.length} parties)` : ""}</span><span class="pr-2 text-slate-400">›</span></button>` : receiptBox()}
    <input type="hidden" name="id" value="${esc(e.id || "")}">
    <div class="flex gap-2"><input name="amount" required inputmode="decimal" value="${e.amount ?? ""}" placeholder="0.00" class="min-w-0 flex-1 rounded-2xl bg-slate-100 px-4 py-4 text-3xl font-black outline-none focus:ring-2 focus:ring-orange-300">
      <select name="currency" class="rounded-2xl bg-slate-100 px-3 font-bold">${["EUR", "CHF"].map((c) => `<option ${c === e.currency ? "selected" : ""}>${c}</option>`).join("")}</select></div>
    ${field("label", "Pour quoi ? *", e.label, "Ex : Courses Carrefour", true)}
    <div class="-mx-1 flex gap-2 overflow-x-auto px-1 no-scrollbar">${Object.entries(EXP_CATS).map(([c, i]) => `<label class="shrink-0 cursor-pointer"><input type="radio" name="category" value="${c}" ${c === e.category ? "checked" : ""} class="peer hidden"><span class="block rounded-full bg-slate-100 px-3 py-2 text-sm font-bold peer-checked:bg-slate-900 peer-checked:text-white">${i} ${c}</span></label>`).join("")}</div>
    <label class="block"><span class="text-sm font-bold text-slate-600">🎯 Activité, resto ou plage concerné <span class="font-normal text-slate-400">(facultatif)</span></span>
      <select name="activityId" onchange="APP.expPickAct(this.value)" class="mt-1 w-full rounded-2xl bg-slate-100 px-4 py-3 font-semibold"><option value="">— Dépense générale (pas liée) —</option>${pubActs().slice().sort((a, b) => (a.date || "9").localeCompare(b.date || "9")).map((a) => `<option value="${a.id}" ${a.id === e.activityId ? "selected" : ""}>${isResto(a) ? "🍽️" : a.beachId ? "🏖️" : "🎯"} ${esc(a.title.replace(/^🏖️ /, ""))}${a.date ? ` · ${dayLabel(a.date)}` : ""} (${rsvpOf(a.id).people} inscrit${rsvpOf(a.id).people > 1 ? "s" : ""})</option>`).join("")}</select></label>
    <label class="block"><span class="text-sm font-bold text-slate-600">Payé par</span>
      <select name="paidBy" class="mt-1 w-full rounded-2xl bg-slate-100 px-4 py-3 font-semibold">${fams().map((f) => `<option value="${f.id}" ${f.id === e.paidBy ? "selected" : ""}>${f.emoji} ${esc(f.name)}</option>`).join("")}</select></label>
    <div><div class="mb-2 flex items-center justify-between"><span class="text-sm font-bold text-slate-600">Partagé entre</span><button type="button" onclick="document.querySelectorAll('[name=split]').forEach(c=>c.checked=true)" class="text-xs font-bold text-orange-600">Tout le monde</button></div>
      <div class="grid grid-cols-2 gap-2">${fams().map((f) => `<label class="cursor-pointer"><input type="checkbox" name="split" value="${f.id}" ${(e.split || []).includes(f.id) ? "checked" : ""} class="peer hidden"><span class="block rounded-2xl border-2 border-transparent bg-slate-100 px-3 py-3 text-sm font-bold peer-checked:border-orange-400 peer-checked:bg-orange-50">${fi(f)} ${esc(f.name)}</span></label>`).join("")}</div></div>
    <div class="grid grid-cols-3 gap-2">${[["familles", "Par famille"], ["personnes", "Par personne"], ["inscrits", "Les inscrits"]].map(([m, l]) => `<label class="cursor-pointer"><input type="radio" name="mode" value="${m}" ${m === e.mode ? "checked" : ""} onchange="APP.expActInfo()" class="peer hidden"><span class="block rounded-2xl bg-slate-100 px-1 py-3 text-center text-xs font-bold peer-checked:bg-slate-900 peer-checked:text-white">${l}</span></label>`).join("")}</div>
    <div id="expActInfo" class="text-xs text-slate-500">${expActInfoTxt(e.activityId, e.mode)}</div>
    <label class="block"><span class="text-sm font-bold text-slate-600">Date</span><input type="date" name="date" value="${e.date || ""}" class="mt-1 w-full rounded-2xl bg-slate-100 px-4 py-3"></label>
    <button class="press w-full rounded-2xl bg-slate-900 py-4 text-lg font-bold text-white">Enregistrer</button>
    ${id ? `<button type="button" onclick="if(confirm('Supprimer ?')){APP.closeSheet();APP.remove('expenses','${id}')}" class="w-full py-2 text-sm font-bold text-rose-600">Supprimer la dépense</button>` : ""}
  </form>`);

}
function expActInfoTxt(aid, mode) {
  if (!aid) return mode === "inscrits" ? "⚠️ Choisis l'activité concernée pour répartir selon les inscrits." : "";
  const r = rsvpOf(aid);
  if (!r.list.length) return "⚠️ Personne n'est encore inscrit à cette activité : la dépense sera répartie dès que les gens s'inscrivent.";
  return `👥 Répartie entre les inscrits : ${r.list.map((x) => `${fi(fam(x.familyId))} ${esc(fam(x.familyId).name)} (${x.count})`).join(", ")}. Si d'autres s'inscrivent plus tard, la répartition se met à jour.`;
}
function expPickAct(aid) {
  const f = document.querySelector("form[onsubmit*=submitExpense]"); if (!f) return;
  const a = S.data.activities.find((x) => x.id === aid);
  if (a) {
    const fams2 = rsvpOf(aid).list.map((x) => x.familyId);
    f.querySelectorAll("[name=split]").forEach((c) => (c.checked = fams2.length ? fams2.includes(c.value) : true));
    const m = f.querySelector("[name=mode][value=inscrits]"); if (m) m.checked = true;
    if (!f.label.value) f.label.value = a.title.replace(/^🏖️ /, "");
    const cat = f.querySelector(`[name=category][value="${isResto(a) ? Object.keys(EXP_CATS).find((c) => /resto/i.test(c)) : "Activité"}"]`); if (cat) cat.checked = true;
  }
  expActInfo();
}
function expActInfo() { const f = document.querySelector("form[onsubmit*=submitExpense]"); if (!f) return; const el = document.getElementById("expActInfo"); if (el) el.innerHTML = expActInfoTxt(f.activityId.value, (f.querySelector("[name=mode]:checked") || {}).value); }
function submitExpense(ev) {
  ev.preventDefault(); const f = ev.target;
  const amount = parseFloat(String(f.amount.value).replace(",", ".").replace(/[^\d.]/g, ""));
  if (!amount) return toast("Montant invalide");
  let split = [...f.querySelectorAll("[name=split]:checked")].map((c) => c.value);
  const mode = (f.querySelector("[name=mode]:checked") || {}).value || "familles", activityId = f.activityId.value || null;
  if (mode === "inscrits" && !activityId) return toast("Choisis l'activité concernée");
  let weights = null;
  if (mode === "inscrits") { weights = {}; rsvpOf(activityId).list.forEach((x) => { if (Number(x.count) > 0) weights[x.familyId] = Number(x.count); }); if (Object.keys(weights).length) split = Object.keys(weights); }
  if (!split.length) return toast("Choisis au moins une famille");
  const old = S.data.expenses.find((x) => x.id === f.id.value) || {};
  if (RX.state && RX.state.busy) return toast("⏳ Attends la fin de la lecture du ticket");
  const st = RX.state; RX.state = null;
  if (st && !st.parts) st.parts = (st.photos || []).flatMap((ph) => ph.parts);
  closeSheet();
  const item = { ...old, id: f.id.value || uid(), amount, currency: f.currency.value, label: f.label.value.trim(), category: f.category.value,
    paidBy: f.paidBy.value, split, mode, activityId, weights, date: f.date.value, createdAt: old.createdAt || Date.now(), by: old.by || S.me };
  if (st && st.res) { item.receiptItems = st.res.items; item.merchant = st.res.merchant; }
  save("expenses", item).then(async () => {
    if (!st || !st.parts.length) return;
    RX.state = st; toast("🧾 Enregistrement du ticket…");
    const ids = await uploadReceipt(item.id); RX.state = null;
    if (ids.length) { const cur = S.data.expenses.find((x) => x.id === item.id) || item; await save("expenses", { ...cur, receipts: [...(cur.receipts || []), ...ids] }, true); toast("🧾 Ticket gardé"); }
  });
}

// ---------- Plus ----------
function viewMore() {
  const subs = { shop: viewShop, villa: viewVilla, sos: viewSos, beach: viewBeach, fams: viewFams, album: viewAlbum, meals: viewMeals, chores: viewChores, trips: viewTrips, pay: viewPayments, polls: viewPolls, defis: viewDefis, msgs: viewMessages, trash: viewTrash, bets: viewBets, famspace: viewFamSpace, geo: viewGeo, suivi: viewSuivi, admin: viewAdmin };
  if (S.sub && subs[S.sub]) return subs[S.sub]();
  const open = S.data.shopping.filter((x) => !x.done).length;
  const item = (sub, icon, title, desc) => `<button onclick="APP.go('more','${sub}')" class="press flex w-full items-center gap-4 rounded-3xl bg-white p-4 text-left shadow-sm"><span class="text-3xl">${icon}</span><span class="flex-1"><span class="block font-black">${title}</span><span class="text-sm text-slate-500">${desc}</span></span><span class="text-xl text-slate-300">›</span></button>`;
  const nMsg = S.data.messages.length;
  return `${header("Plus", "")}
  <div class="space-y-3">
    <button onclick="APP.ask('help')" class="press flex w-full items-center gap-4 rounded-3xl bg-gradient-to-br from-violet-600 to-fuchsia-500 p-4 text-left text-white shadow-md"><span class="text-3xl">💬</span><span class="min-w-0 flex-1"><span class="block font-black">Aide & questions</span><span class="text-sm text-white/85">Comment faire ? Qui fait quoi ? Combien je dois ?</span></span><span class="text-white/70">›</span></button>
    ${famSpaceCard()}
    ${isAdminMode() ? item("suivi", "📋", "Suivi des familles", "Qui est inscrit, installé, notifié · relances") : ""}
    ${inviteCard()}
    ${item("msgs", "💬", "Messages", nMsg ? `${nMsg} message${nMsg > 1 ? "s" : ""}` : "Les infos rapides du groupe")}
    <div class="px-1 pt-1 text-xs font-black uppercase tracking-wider text-slate-400">Sur place</div>
    ${item("geo", "📍", "Où sont-ils ?", geoList().length ? `${geoList().length} position${geoList().length > 1 ? "s" : ""} partagée${geoList().length > 1 ? "s" : ""}` : "Localisation (si chacun l'active)")}
    ${item("shop", "🛒", "Listes de courses", open ? `${open} article${open > 1 ? "s" : ""} à acheter · une liste par jour` : "Une liste par jour")}
    ${item("meals", "🍝", "Repas midi et soir", "Menus, pique-niques, votes, courses")}
    ${item("chores", "🧹", "Tâches en tournus", "Petit-déj, vaisselle, poubelles, piscine")}
    ${item("polls", "📊", "Sondages", S.data.polls.length ? `${S.data.polls.length} sondage${S.data.polls.length > 1 ? "s" : ""}` : "Une question rapide au groupe")}
    ${item("defis", "🏆", "Défis entre familles", "Classement et points")}
    ${item("bets", "🔮", "Pronostics", betsTodo() ? `${betsTodo()} à faire` : "On parie, on vérifie à la fin")}
    <div class="px-1 pt-3 text-xs font-black uppercase tracking-wider text-slate-400">Avant le départ</div>
    ${item("trips", "🚗", "Trajets aller", "Départs, covoiturage")}
    ${isKid() ? "" : item("pay", "💳", "Paiement de la villa", "Qui a payé sa part")}
    <div class="px-1 pt-3 text-xs font-black uppercase tracking-wider text-slate-400">Infos</div>
    ${item("villa", "🏡", "La villa", "Photos, équipements, règles")}
    ${item("album", "📸", "Album souvenirs", `${photosOf("souvenirs").length} photo${photosOf("souvenirs").length > 1 ? "s" : ""} partagée${photosOf("souvenirs").length > 1 ? "s" : ""}`)}
    ${item("beach", "🧺", "Marchés", "Marchés provençaux autour")}
    ${item("sos", "🚑", "Urgences", "Hôpitaux, numéros utiles")}
    ${item("fams", "👨‍👩‍👧‍👦", "Les familles", "Noms, nombre de personnes")}
    <a href="/comparatif.html" class="press flex w-full items-center gap-4 rounded-3xl bg-white p-4 shadow-sm"><span class="text-3xl">🗂️</span><span class="flex-1"><span class="block font-black">Ancien comparatif des villas</span><span class="text-sm text-slate-500">Les 16 villas étudiées</span></span><span class="text-xl text-slate-300">›</span></a>
    <div class="px-1 pt-3 text-xs font-black uppercase tracking-wider text-slate-400">Réglages</div>
    <button onclick="${notifsOn() ? "APP.disableNotifs()" : "APP.enableNotifs()"}" class="press flex w-full items-center gap-4 rounded-3xl bg-white p-4 text-left shadow-sm"><span class="text-3xl">🔔</span><span class="flex-1"><span class="block font-black">Notifications</span><span class="text-sm text-slate-500">${notifsOn() ? "Activées · toucher pour désactiver" : "Désactivées · toucher pour activer"}</span></span><span class="rounded-full ${notifsOn() ? "bg-emerald-500" : "bg-slate-300"} px-2 py-0.5 text-xs font-bold text-white">${notifsOn() ? "ON" : "OFF"}</span></button>
    ${pushSupported() && (notifsOn() || Notification.permission === "granted") ? `<div class="grid grid-cols-2 gap-2"><button onclick="APP.testNotif()" class="press rounded-2xl bg-white py-3 text-sm font-bold text-sky-700 shadow-sm">📨 Tester</button><button onclick="APP.notifHelp()" class="press rounded-2xl bg-white py-3 text-sm font-bold text-slate-600 shadow-sm">🔕 Problème ?</button></div>` : pushSupported() && Notification.permission === "denied" ? `<button onclick="APP.notifHelp('denied')" class="press w-full rounded-2xl bg-rose-50 py-3 text-sm font-bold text-rose-700">🔕 Notifications bloquées : comment débloquer</button>` : ""}
    ${item("trash", "🗑️", "Corbeille", "Restaurer un élément supprimé")}
    <button onclick="APP.adminSheet()" class="press flex w-full items-center gap-4 rounded-3xl bg-white p-4 text-left shadow-sm"><span class="text-3xl">🔐</span><span class="flex-1"><span class="block font-black">${isAdminMode() ? "Page administrateur" : "Mode admin"}</span><span class="text-sm text-slate-500">${isAdminMode() ? "Suivi, relances, alertes" : "Réservé à l'organisateur"}</span></span><span class="text-xl text-slate-300">›</span></button>
    <div class="pt-2">${btn(`${fi(myFam())} Changer de famille`, "APP.switchFam()", "w-full bg-slate-200 text-slate-800")}</div>
    <button onclick="APP.installTip()" class="w-full py-3 text-sm font-bold text-orange-600">📱 Installer l'appli sur l'écran d'accueil</button>
  </div>`;
}
const back = (title, sub) => header(`<button onclick="APP.go('more')" class="mr-1 text-orange-600">‹</button> ${title}`, sub);

// ---------- Courses (style Bring!) ----------
const normTxt = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/s\b/g, "").trim();
let CAT_LIST = null;
function catList() {
  if (CAT_LIST) return CAT_LIST;
  CAT_LIST = [];
  Object.entries(window.SHOP_CATALOG || {}).forEach(([cat, arr]) => arr.forEach((x) => { const i = x.indexOf(" "); const name = x.slice(i + 1); CAT_LIST.push({ emoji: x.slice(0, i), name, cat, key: normTxt(name) }); }));
  return CAT_LIST;
}
function findCat(name) {
  const k = normTxt(name);
  return catList().find((c) => c.key === k) || catList().find((c) => k.startsWith(c.key) || c.key.startsWith(k)) || catList().find((c) => k.includes(c.key) && c.key.length > 3) || { emoji: "🛒", cat: "Autres" };
}
const CAT_ORDER = () => [...Object.keys(window.SHOP_CATALOG || {}), "Autres"];
function shopTile(x, bought) {
  const c = findCat(x.text);
  return `<button data-sid="${x.id}" onclick="APP.tileTap('${x.id}')" ontouchstart="APP.lpStart(event,'${x.id}')" ontouchend="APP.lpEnd()" ontouchmove="APP.lpEnd()" oncontextmenu="event.preventDefault();APP.editShop('${x.id}')"
    class="press relative flex aspect-square flex-col items-center justify-center rounded-2xl p-1 text-center ${bought ? "bg-slate-200 text-slate-500" : "bg-orange-500 text-white shadow-md shadow-orange-500/20"}">
    <span class="text-[34px] leading-none ${bought ? "opacity-60 grayscale" : ""}">${x.emoji || c.emoji}</span>
    <span class="mt-1 line-clamp-2 text-[12px] font-bold leading-tight">${esc(x.text)}</span>
    ${x.spec ? `<span class="text-[11px] font-semibold ${bought ? "text-slate-400" : "text-white/80"}">${esc(x.spec)}</span>` : ""}
  </button>`;
}
// Une liste de courses par jour (+ « quand on veut » pour ce qui n'a pas de date)
const shopDays = () => DAYS.slice(0, -1);
const shopIn = (x, d) => (d === "" ? true : d === "none" ? !x.date : x.date === d);
const shopDayLbl = (d) => (d === "none" ? "🛒 Quand on veut" : d ? dayLabel(d, true) : "Toutes les listes");
function shopGrid(items) {
  const groups = {}; items.forEach((x) => { const c = x.cat || findCat(x.text).cat; (groups[c] ||= []).push(x); });
  return CAT_ORDER().filter((c) => groups[c]).map((c) => `<div class="mb-3"><div class="mb-1.5 px-1 text-[11px] font-black uppercase tracking-wider text-slate-400">${esc(c)}</div>
    <div class="grid grid-cols-3 gap-2">${groups[c].sort((a, b) => a.createdAt - b.createdAt).map((x) => shopTile(x, false)).join("")}</div></div>`).join("");
}
function viewShop() {
  const day = S.shopDay ?? (shopDays().includes(localDate()) ? localDate() : "");
  const all = S.data.shopping.filter((x) => !x.done), todo = all.filter((x) => shopIn(x, day));
  const bought = S.data.shopping.filter((x) => x.done && shopIn(x, day)).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 18);
  const groups = {};
  todo.forEach((x) => { const c = x.cat || findCat(x.text).cat; (groups[c] ||= []).push(x); });
  const tab = (d, l) => { const n = all.filter((x) => shopIn(x, d)).length, on = d === day; return `<button ${on ? "data-shopon" : ""} onclick="APP.shopDay('${d}')" class="press shrink-0 rounded-2xl px-3 py-1.5 text-center ${on ? "bg-slate-900 text-white shadow" : "bg-white shadow-sm"}"><div class="text-xs font-black ${/^\d/.test(d) ? "capitalize" : ""}">${l}</div><div class="text-[10px] ${on ? "text-white/70" : n ? "font-bold text-orange-600" : "text-slate-400"}">${n ? `${n} article${n > 1 ? "s" : ""}` : "vide"}</div></button>`; };
  const quick = ["Pastèque", "Baguettes", "Eau plate", "Glaces", "Crème solaire", "Café", "Tomates", "Charbon de bois", "Bière", "Chips", "Lait", "Œufs"];
  setTimeout(() => { const t = document.querySelector("[data-shopon]"); t && t.scrollIntoView({ inline: "center", block: "nearest" }); }, 50);
  return `${back("Courses", `${shopDayLbl(day)} · ${todo.length ? `${todo.length} article${todo.length > 1 ? "s" : ""}` : "rien à acheter"}`)}
  <div class="sticky top-[72px] z-20 -mx-4 bg-slate-100/95 px-4 pb-3 backdrop-blur">
    <div class="-mx-4 mb-2 flex gap-1.5 overflow-x-auto px-4 no-scrollbar">${tab("", "📋 Tout")}${tab("none", "🛒 Quand on veut")}${shopDays().map((d) => tab(d, dayLabel(d))).join("")}</div>
    <form onsubmit="APP.shopSubmit(event)"><input id="shopIn" autocomplete="off" autocorrect="off" enterkeyhint="done" oninput="APP.shopType(this.value)" placeholder="🔍 Ajouter ${day && day !== "none" ? `pour ${esc(dayLabel(day))}` : day === "none" ? "(sans date)" : "à la liste"}…" class="w-full rounded-2xl bg-white px-4 py-4 text-[16px] shadow-sm outline-none focus:ring-2 focus:ring-orange-300"></form>
    <div id="shopSug"></div>
  </div>
  ${todo.length ? (day === "" ? ["none", ...shopDays()].filter((d) => todo.some((x) => shopIn(x, d))).map((d) => `<div class="mb-4 rounded-3xl bg-white/60 p-3"><button onclick="APP.shopDay('${d}')" class="mb-2 flex w-full items-center justify-between px-1"><span class="font-black ${d === "none" ? "" : "capitalize"}">${d === "none" ? "🛒 Quand on veut" : "📅 " + dayLabel(d, true)}</span><span class="text-xs font-bold text-orange-600">Ouvrir ›</span></button>${shopGrid(todo.filter((x) => shopIn(x, d)))}</div>`).join("") : shopGrid(todo))
    : `<div class="mb-4 rounded-3xl bg-white p-5 text-center shadow-sm"><div class="text-4xl">🛒</div><div class="mt-1 font-bold">Rien à acheter</div><div class="text-sm text-slate-500">Tape un article ci-dessus ou touche une idée :</div>
      <div class="mt-3 grid grid-cols-4 gap-2">${quick.map((n) => { const c = findCat(n); return `<button onclick="APP.addShopItem('${esc(n).replace(/'/g, "\\'")}')" class="press flex aspect-square flex-col items-center justify-center rounded-2xl bg-slate-100 p-1"><span class="text-2xl">${c.emoji}</span><span class="mt-0.5 line-clamp-2 text-[10px] font-bold leading-tight">${esc(n)}</span></button>`; }).join("")}</div></div>`}
  ${bought.length ? `<div class="mt-2"><div class="mb-2 flex items-center justify-between px-1"><span class="text-xs font-black uppercase tracking-wider text-slate-400">Achetés récemment</span><button onclick="APP.clearShop()" class="text-xs font-bold text-slate-400">Vider</button></div>
    <div class="grid grid-cols-4 gap-2">${bought.map((x) => shopTile(x, true)).join("")}</div></div>` : ""}
  <p class="mt-4 px-2 text-center text-xs text-slate-400">Touche un article quand il est dans le caddie · appui long pour la quantité</p>`;
}
function parseQty(v) { const m = String(v).trim().match(/^(\d+[.,]?\d*\s*(?:x|kg|g|l|cl|ml|pcs?|paquets?|bouteilles?|boîtes?)?)\s+(.+)$/i); return m ? { spec: m[1].trim(), name: m[2].trim() } : { spec: "", name: String(v).trim() }; }
function shopType(v) {
  const box = $("#shopSug"); if (!box) return;
  const { spec, name } = parseQty(v);
  if (!name) { box.innerHTML = ""; return; }
  const q = normTxt(name);
  const inList = new Set(S.data.shopping.filter((x) => !x.done).map((x) => normTxt(x.text)));
  const res = catList().filter((c) => c.key.includes(q)).sort((a, b) => (b.key.startsWith(q) - a.key.startsWith(q)) || a.name.length - b.name.length).slice(0, 11);
  const exact = res.some((c) => c.key === q);
  const tiles = [...res, ...(exact ? [] : [{ emoji: findCat(name).emoji, name: name.charAt(0).toUpperCase() + name.slice(1), custom: true }])];
  box.innerHTML = `<div class="mt-2 grid grid-cols-4 gap-2">${tiles.map((c) => { const has = inList.has(normTxt(c.name)); return `<button type="button" onclick="APP.addShopItem('${esc(c.name).replace(/'/g, "\\'")}','${esc(spec)}')" class="press relative flex aspect-square flex-col items-center justify-center rounded-2xl p-1 text-center ${has ? "bg-orange-500 text-white" : c.custom ? "border-2 border-dashed border-orange-300 bg-white" : "bg-white shadow-sm"}">
    <span class="text-2xl">${c.emoji}</span><span class="mt-0.5 line-clamp-2 text-[11px] font-bold leading-tight">${esc(c.name)}</span>${spec ? `<span class="text-[10px] ${has ? "text-white/80" : "text-slate-400"}">${esc(spec)}</span>` : ""}${has ? `<span class="absolute right-1 top-1 text-[10px]">✓</span>` : ""}</button>`; }).join("")}</div>`;
}
function shopSubmit(e) { e.preventDefault(); const v = $("#shopIn").value; const { spec, name } = parseQty(v); if (!name) return; const q = normTxt(name); const hit = catList().find((c) => c.key === q) || catList().find((c) => c.key.startsWith(q)); addShopItem(hit ? hit.name : name.charAt(0).toUpperCase() + name.slice(1), spec); }
function addShopItem(name, spec) {
  vibrate();
  const c = findCat(name), k = normTxt(name), sd = S.shopDay ?? (shopDays().includes(localDate()) ? localDate() : ""), date = sd && sd !== "none" ? sd : "";
  const ex = S.data.shopping.find((x) => normTxt(x.text) === k && (x.date || "") === date);
  if (ex && !ex.done) { if (spec) save("shopping", { ...ex, spec }, true); toast(`${c.emoji} ${name} est déjà dans la liste`); }
  else if (ex) save("shopping", { ...ex, done: false, spec: spec || ex.spec || "", by: S.me }, true);
  else save("shopping", { id: uid(), text: name, emoji: c.emoji, cat: c.cat, spec: spec || "", date, done: false, by: S.me, createdAt: Date.now() }, true);
  const inp = $("#shopIn"); if (inp) { inp.value = ""; inp.focus(); } const box = $("#shopSug"); if (box) box.innerHTML = "";
}
let lpT = null, lpFired = false;
function lpStart(e, id) { lpFired = false; clearTimeout(lpT); lpT = setTimeout(() => { lpFired = true; vibrate(); editShop(id); }, 480); }
function lpEnd() { clearTimeout(lpT); }
function tileTap(id) { if (lpFired) { lpFired = false; return; } toggleShop(id); }
function editShop(id) {
  const x = S.data.shopping.find((s) => s.id === id); if (!x) return;
  const c = findCat(x.text);
  sheet(`<div class="text-center"><div class="text-5xl">${x.emoji || c.emoji}</div><h2 class="mt-1 text-xl font-black">${esc(x.text)}</h2><p class="text-xs text-slate-400">Ajouté par ${fi(fam(x.by))} ${esc(fam(x.by).name)}</p></div>
  <form onsubmit="APP.saveShopSpec(event,'${id}')" class="mt-4 space-y-3">
    ${field("spec", "Quantité / précision", x.spec, "Ex : 2, 1 kg, bio, grosse…")}
    <div class="flex flex-wrap gap-2">${["2", "3", "4", "6", "1 kg", "2 L", "grand", "bio"].map((v) => `<button type="button" onclick="this.form.spec.value='${v}'" class="rounded-full bg-slate-100 px-3 py-1.5 text-sm font-bold">${v}</button>`).join("")}</div>
    <div><div class="mb-1.5 text-sm font-bold text-slate-600">📅 Pour quel jour ?</div><div class="flex flex-wrap gap-1.5">${[["", "🛒 Quand on veut"], ...shopDays().map((d) => [d, dayLabel(d)])].map(([d, l]) => `<label class="cursor-pointer"><input type="radio" name="date" value="${d}" ${(x.date || "") === d ? "checked" : ""} class="peer hidden"><span class="block rounded-full bg-slate-100 px-3 py-1.5 text-sm font-bold capitalize peer-checked:bg-slate-900 peer-checked:text-white">${l}</span></label>`).join("")}</div></div>
    <button class="press w-full rounded-2xl bg-slate-900 py-4 font-bold text-white">Enregistrer</button>
    <button type="button" onclick="APP.closeSheet();APP.remove('shopping','${id}')" class="w-full py-2 text-sm font-bold text-rose-600">Retirer de la liste</button></form>`);
}
function saveShopSpec(e, id) { e.preventDefault(); const x = S.data.shopping.find((s) => s.id === id); closeSheet(); save("shopping", { ...x, spec: e.target.spec.value.trim(), date: (e.target.querySelector("[name=date]:checked") || {}).value || "" }, true); }
function toggleShop(id) { vibrate(); const x = S.data.shopping.find((s) => s.id === id); if (!x) return; save("shopping", { ...x, done: !x.done }, true); if (!x.done) toast(`✓ ${x.text}`); }
function clearShop() { S.data.shopping.filter((x) => x.done).forEach((x) => remove("shopping", x.id)); }

function viewAlbum() {
  return `${back("Album souvenirs", "Les photos de tout le monde")}${card(gallery("souvenirs", "Partagez vos plus belles photos des vacances ☀️"))}`;
}
function viewVilla() {
  const V = window.VILLA_INFO, v = settings().villa;
  const cov = coverId(), lp = listingPhotos(), cu = coverUrl();
  return `${back("La villa", V.name + " · " + V.town)}
  <div class="space-y-4">
    ${cu ? `<button onclick="${settings().cover ? `APP.viewPhoto('${settings().cover}','villa')` : lp.length ? "APP.viewUrl(0)" : ""}" class="press -mx-4 block w-[calc(100%+2rem)]"><img src="${esc(cu)}" referrerpolicy="no-referrer" class="h-64 w-full object-cover sm:rounded-3xl"></button>` : ""}
    ${card(`<div class="mb-3 flex items-center justify-between"><div class="font-black">🏡 Photos de l'annonce</div><span class="text-xs text-slate-400">${lp.length} photo${lp.length > 1 ? "s" : ""}</span></div>
      ${lp.length ? `<div class="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 no-scrollbar">${lp.map((u, i) => `<button onclick="APP.viewUrl(${i})" class="press h-40 w-60 shrink-0 snap-start overflow-hidden rounded-2xl bg-slate-200"><img src="${esc(u)}" loading="lazy" referrerpolicy="no-referrer" class="h-full w-full object-cover" onerror="this.parentElement.remove()"></button>`).join("")}</div>
      <a href="${V.link}" target="_blank" class="mt-2 block text-xs text-slate-400">Source : annonce Abritel ↗</a>` : `<button onclick="APP.fetchListingPhotos(true)" class="press w-full rounded-2xl bg-sky-50 py-3 text-sm font-bold text-sky-700">📥 Récupérer les photos de l'annonce</button>`}`)}
    ${card(`<div class="mb-3 flex items-center justify-between"><div class="font-black">📸 Nos photos</div><span class="text-xs text-slate-400">${photosOf("villa").length} photo${photosOf("villa").length > 1 ? "s" : ""}</span></div>${gallery("villa", "Ajoute vos propres photos. Touche une photo puis ⭐ pour la mettre en page d'accueil.")}`)}
    ${card(`<div class="grid grid-cols-2 gap-2 text-sm"><div class="rounded-2xl bg-sky-50 p-3"><div class="text-slate-500">Arrivée</div><div class="font-black">Sam. 7 août · 17h30</div></div><div class="rounded-2xl bg-amber-50 p-3"><div class="text-slate-500">Départ</div><div class="font-black">Sam. 14 août · 10h</div></div></div>
      <div class="mt-3 text-sm text-slate-600">📍 ${esc(v.address)}</div>
      <div class="mt-3 grid grid-cols-2 gap-2"><a href="${dirUrl(v.lat, v.lon)}" target="_blank" class="press rounded-2xl bg-slate-900 py-3 text-center text-sm font-bold text-white">🧭 Itinéraire</a><a href="${V.link}" target="_blank" class="press rounded-2xl bg-slate-100 py-3 text-center text-sm font-bold">🔗 Annonce</a></div>
      <button onclick="APP.editVilla()" class="mt-2 w-full py-2 text-xs font-bold text-orange-600">✏️ Compléter l'adresse exacte</button>`)}
    ${card(`<div class="mb-2 font-black">Équipements</div><ul class="space-y-2 text-[15px]">${V.facts.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>`)}
    ${card(`<div class="mb-2 font-black">⚠️ Règles de la maison</div><ul class="list-disc space-y-1 pl-5 text-[15px] text-slate-700">${V.rules.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>`)}
    <p class="px-2 text-xs text-slate-400">Infos reprises de l'annonce Abritel, à confirmer avec la propriétaire.</p>
  </div>`;
}
function editVilla() {
  const v = settings().villa;
  sheet(`<h2 class="text-xl font-black">Adresse de la villa</h2><p class="text-sm text-slate-500">Sert à l'itinéraire, la météo et les temps de trajet.</p>
    <form onsubmit="APP.saveVilla(event)" class="mt-4 space-y-3">${field("address", "Adresse", v.address)}
    <p class="text-xs text-slate-500">Les coordonnées se calculent toutes seules depuis l'adresse.</p>
    <button class="press w-full rounded-2xl bg-slate-900 py-4 font-bold text-white">Enregistrer</button></form>`);
}
async function saveVilla(e) {
  e.preventDefault(); const address = e.target.address.value.trim();
  closeSheet(); toast("⏳ Recherche de l'adresse…");
  const s = await freshSettings();
  let lat = s.villa.lat, lon = s.villa.lon;
  try { const d = await api("GET", null, `?q=${encodeURIComponent(address)}&noimg=1`, "/api/preview"); if (d.lat) { lat = d.lat; lon = d.lon; } else toast("Adresse non trouvée, position inchangée"); } catch {}
  S.weather = null;
  save("settings", { ...s, villa: { ...s.villa, address, lat, lon, manual: true } });
}

function viewSos() {
  return `${back("Urgences", "En cas de doute : 15 ou 112")}
  <div class="space-y-3">${window.EMERGENCY.map((x) => `<div class="rounded-3xl bg-white p-4 shadow-sm"><div class="flex items-center gap-3">
    <div class="min-w-0 flex-1"><div class="font-black">${esc(x.label)}</div>${x.note ? `<div class="text-sm text-slate-500">${esc(x.note)}</div>` : ""}</div>
    ${x.phone ? `<a href="tel:${x.phone}" class="press shrink-0 rounded-2xl bg-rose-500 px-4 py-3 font-black text-white">📞 ${x.phone.length > 5 ? x.phone.replace(/(\d{2})(?=\d)/g, "$1 ") : x.phone}</a>` : ""}</div>
    ${x.maps ? `<a href="${mapsUrl(x.maps)}" target="_blank" class="mt-2 block rounded-2xl bg-slate-50 py-2 text-center text-sm font-bold text-sky-700">🗺️ Y aller</a>` : ""}</div>`).join("")}
    <a href="https://www.google.com/maps/search/pharmacie/@${settings().villa.lat},${settings().villa.lon},14z" target="_blank" class="press block rounded-3xl bg-emerald-500 p-4 text-center font-black text-white">💊 Pharmacies autour de la villa</a>
  </div>`;
}
function viewBeach() {
  const row = (x) => `<a href="${mapsUrl(x.maps)}" target="_blank" class="press block border-t border-slate-100 py-3 first:border-0"><div class="flex items-center justify-between"><div class="font-bold">${esc(x.name)}</div><span class="text-sky-600">🗺️</span></div><div class="text-sm text-slate-500">${esc(x.note)}</div></a>`;
  return `${back("Plages & marchés", "Les plages sont à ~15–35 min en voiture")}
  <div class="space-y-4"><button onclick="APP.go('beach')" class="press flex w-full items-center gap-3 rounded-3xl bg-gradient-to-r from-sky-500 to-cyan-400 p-4 text-left text-white shadow-sm"><span class="text-3xl">🏖️</span><span class="flex-1"><span class="block font-black">${BL().length} plages classées</span><span class="text-sm text-white/85">Distance, conditions du jour, parkings</span></span><span class="text-2xl">›</span></button>${card(`<div class="mb-1 font-black">🧺 Marchés</div>${window.MARKETS.map(row).join("")}`)}
  <p class="px-2 text-xs text-slate-400">Horaires repérés en 2026, à revérifier sur place.</p></div>`;
}
function viewFams() {
  const fs = fams();
  const total = fs.reduce((a, f) => a + famSize(f), 0);
  const kids = fs.reduce((a, f) => a + famCounts(f).kids, 0);
  return `${back("Les familles", `${plural(fs.length, "famille")} · ${total} personnes dont ${kids} enfants`)}
  <div class="space-y-3">${fs.map((f) => { const c = famCounts(f), m = f.members || []; return `<button onclick="APP.editFam('${f.id}')" class="press block w-full rounded-3xl bg-white p-4 text-left shadow-sm" style="border-left:6px solid ${f.color}">
    <div class="flex items-center gap-4"><span class="text-3xl">${fi(f)}</span><span class="flex-1"><span class="block font-black">${esc(f.name)} ${f.id === S.me ? `<span class="text-xs text-orange-600">(vous)</span>` : ""}</span><span class="text-sm text-slate-500">${plural(c.adults, "adulte")} · ${plural(c.kids, "enfant")}</span></span><span class="text-slate-300">✏️</span></div>
    ${m.length ? `<div class="mt-3 flex flex-wrap gap-1.5">${m.map((x) => { const a = ageAt(x.birth); return `<span class="rounded-full ${x.type === "enfant" ? "bg-pink-50 text-pink-700" : "bg-slate-100 text-slate-700"} px-2.5 py-1 text-xs font-bold">${x.type === "enfant" ? "🧒" : "🧑"} ${esc(x.name)}${a != null ? ` · ${a} ans` : ""}${x.id === S.mePerson ? " ⭐" : ""}</span>`; }).join("")}</div>` : `<div class="mt-2 text-xs font-semibold text-orange-600">＋ Ajoute les membres de la famille</div>`}
  </button>`; }).join("")}
    <button onclick="APP.startOnboarding()" class="press w-full rounded-3xl border-2 border-dashed border-slate-300 py-4 font-bold text-slate-500">＋ Créer une autre famille</button>
    <p class="px-2 text-xs text-slate-400">⭐ = toi. Les âges sont calculés au 7 août 2027. Les membres servent aux tâches, aux inscriptions et au partage « par personne ».</p></div>`;
}
function editFam(id) {
  const f = fam(id), m = f.members || [];
  sheet(`<h2 class="text-xl font-black">${fi(f)} ${esc(f.name)}</h2>
  <form onsubmit="APP.saveFam(event,'${id}')" class="mt-4 space-y-4">${field("name", "Nom de la famille", f.name, "Ex : Famille Morand", true)}
    ${logoPicker(f, id)}
    <button class="press w-full rounded-2xl bg-slate-900 py-3 font-bold text-white">Enregistrer</button></form>
  <div class="mt-6"><div class="mb-2 font-black">👨‍👩‍👧‍👦 Membres (${m.length})</div>
    <div class="space-y-2">${m.map((x) => { const a = ageAt(x.birth); return `<div class="flex items-center gap-3 rounded-2xl bg-slate-50 p-3"><span class="text-2xl">${x.type === "enfant" ? "🧒" : "🧑"}</span>
      <div class="min-w-0 flex-1"><div class="font-bold">${esc(x.name)}${x.id === S.mePerson ? ` <span class="text-xs text-orange-600">⭐ toi</span>` : ""}</div><div class="text-xs text-slate-500">${x.type === "enfant" ? "Enfant" : "Adulte"}${x.birth ? ` · ${new Date(x.birth + "T12:00").toLocaleDateString("fr-CH")} · ${a} ans en août 2027` : ""}</div></div>
      ${x.id !== S.mePerson && x.type === "adulte" ? `<button onclick="APP.shareInvite('${id}','${x.id}')" class="rounded-full bg-orange-100 px-2.5 py-1 text-xs font-bold text-orange-700">📨 Inviter</button>` : ""}
      <button onclick="APP.editMember('${id}','${x.id}')" class="px-2 text-slate-400">✏️</button><button onclick="APP.delMember('${id}','${x.id}')" class="px-2 text-slate-400">✕</button></div>`; }).join("") || `<p class="text-sm text-slate-400">Aucun membre pour l'instant.</p>`}</div>
    ${m.length ? `<button onclick="APP.shareInvite('${id}')" class="press mt-2 w-full rounded-2xl bg-orange-50 py-3 text-sm font-bold text-orange-700">📨 Inviter quelqu'un de ${esc(f.name)}</button>` : ""}
    <button onclick="APP.editMember('${id}')" class="press mt-3 w-full rounded-2xl bg-orange-500 py-3 font-bold text-white">＋ Ajouter un membre</button>
    ${isAdminMode() ? `<button onclick="APP.delFamily('${id}')" class="mt-4 w-full rounded-2xl bg-rose-50 py-3 text-sm font-bold text-rose-600">🔐 Supprimer cette famille</button>` : ""}
    ${id === S.me && m.length ? `<button onclick="APP.closeSheet();APP.pickPersonScreen()" class="mt-2 w-full py-2 text-sm font-bold text-slate-500">Ce n'est pas moi ⭐ → choisir qui je suis</button>` : ""}</div>`);
}
function memberForm(x, action) {
  return `<form onsubmit="${action}" class="space-y-4">
    ${field("mname", "Prénom *", x.name, "Ex : Léa", true)}
    <div class="grid grid-cols-2 gap-2">${[["adulte", "🧑 Adulte"], ["enfant", "🧒 Enfant"]].map(([t, l]) => `<label class="cursor-pointer"><input type="radio" name="type" value="${t}" ${t === (x.type || "adulte") ? "checked" : ""} class="peer hidden"><span class="block rounded-2xl bg-slate-100 py-3 text-center font-bold peer-checked:bg-slate-900 peer-checked:text-white">${l}</span></label>`).join("")}</div>
    <label class="block"><span class="text-sm font-bold text-slate-600">Date de naissance <span class="font-normal text-slate-400">(facultatif)</span></span><input type="date" name="birth" value="${x.birth || ""}" max="2027-08-14" class="mt-1 w-full rounded-2xl bg-slate-100 px-4 py-3"></label>
    <button class="press w-full rounded-2xl bg-slate-900 py-4 font-bold text-white">${x.id ? "Enregistrer" : "＋ Ajouter"}</button></form>`;
}
function readMember(f, id) {
  const birth = f.birth.value; let type = f.type.value; const age = ageAt(birth);
  if (age != null) type = age < 18 ? "enfant" : "adulte";
  return { id: id || uid(), name: f.mname.value.trim(), type, birth };
}
function editMember(fid, mid) {
  const f = fam(fid), x = (f.members || []).find((m) => m.id === mid) || { type: "adulte" };
  sheet(`<h2 class="text-xl font-black">${mid ? "Modifier" : "Nouveau membre"}</h2><p class="mb-4 text-sm text-slate-500">${fi(f)} ${esc(f.name)}</p>${memberForm(x, `APP.saveMember(event,'${fid}','${mid || ""}')`)}`);
  if (!mid) setTimeout(() => document.querySelector("[name=mname]")?.focus(), 250);
}
async function saveMember(e, fid, mid) {
  e.preventDefault(); const member = readMember(e.target, mid);
  await freshSettings(); const f = { ...fam(fid) }; const ms = [...(f.members || [])];
  const i = ms.findIndex((m) => m.id === member.id); if (i >= 0) ms[i] = member; else ms.push(member);
  await save("families", { ...f, members: ms }, true); toast("Membre enregistré ✓"); editFam(fid);
}
async function delMember(fid, mid) {
  if (!confirm("Retirer ce membre ?")) return;
  await freshSettings(); const f = fam(fid);
  await save("families", { ...f, members: (f.members || []).filter((m) => m.id !== mid) }, true); editFam(fid);
}
// Logo de la famille : une image (photo, dessin…) ou un emoji au choix
function logoPicker(f, id) {
  return `<div><div class="mb-2 text-sm font-bold text-slate-600">Logo de la famille</div>
    <div class="flex items-center gap-3 rounded-2xl bg-slate-50 p-3"><div class="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full bg-white text-4xl shadow-sm">${fi(f, true)}</div>
      <div class="grid flex-1 gap-1.5"><label class="press cursor-pointer rounded-xl bg-slate-900 py-2.5 text-center text-sm font-bold text-white">📷 ${f.logo ? "Changer l'image" : "Mettre une image"}<input type="file" accept="image/*" class="hidden" onchange="APP.famLogo('${id}', this)"></label>
      ${f.logo ? `<button type="button" onclick="APP.famLogoDel('${id}')" class="rounded-xl bg-white py-2 text-xs font-bold text-rose-600 shadow-sm">Retirer l'image (garder l'emoji)</button>` : `<span class="text-center text-[11px] text-slate-500">ou choisis un emoji ci-dessous</span>`}</div></div>
    <div class="mt-2 grid grid-cols-7 gap-1.5">${EMOJIS.map((e) => `<label class="cursor-pointer"><input type="radio" name="emoji" value="${e}" ${e === f.emoji ? "checked" : ""} class="peer hidden"><span class="block rounded-xl bg-slate-100 py-1.5 text-center text-xl peer-checked:bg-orange-200 peer-checked:ring-2 peer-checked:ring-orange-400">${e}</span></label>`).join("")}</div>
    <input name="emojiCustom" maxlength="4" placeholder="Autre emoji : tape-le ici 😎" class="mt-2 w-full rounded-xl bg-slate-100 px-3 py-2 text-sm outline-none"></div>`;
}
async function famLogo(id, input) {
  const file = input.files && input.files[0]; input.value = ""; if (!file) return;
  toast("⏳ Préparation du logo…");
  try {
    const img = await loadImg(file), side = Math.min(img.naturalWidth, img.naturalHeight);
    const sq = (n) => { const c = document.createElement("canvas"); c.width = c.height = n; c.getContext("2d").drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, n, n); return c; };
    const meta = { id: uid(), album: "logo", fam: id, by: S.me, createdAt: Date.now() };
    await api("POST", { meta, full: jpegUnder(sq(512), 400000), thumb: jpegUnder(sq(160), 60000) }, "", "/api/photo");
    (S.data.photos = S.data.photos || []).push(meta);
    await save("families", { ...fam(id), logo: meta.id }, true);
    toast("✅ Logo enregistré"); editFam(id);
  } catch { toast("⚠️ Image impossible à utiliser, essaie une autre"); }
}
async function famLogoDel(id) { const f = { ...fam(id) }; delete f.logo; await save("families", f, true); editFam(id); }
async function saveFam(e, id) {
  e.preventDefault(); const f = e.target; const name = f.name.value.trim(), emoji = (f.emojiCustom && f.emojiCustom.value.trim()) || (f.querySelector("[name=emoji]:checked") || {}).value || fam(id).emoji;
  await freshSettings(); await save("families", { ...fam(id), name, emoji }); editFam(id);
}

// ---------- Onboarding ----------
function startOnboarding() {
  closeSheet();
  const n = fams().length;
  const used = new Set(fams().map((f) => f.emoji));
  S.onb = { step: 1, fam: { id: "f" + uid(), name: "", emoji: EMOJIS.find((e) => !used.has(e)) || EMOJIS[n % EMOJIS.length], color: COLORS[n % COLORS.length], members: [], createdAt: Date.now() }, me: null };
  render();
}
function renderOnboarding(app) {
  const o = S.onb, f = o.fam;
  const dots = `<div class="flex justify-center gap-1.5">${[1, 2, 3, 4].map((i) => `<span class="h-1.5 rounded-full ${i <= o.step ? "w-8 bg-orange-500" : "w-4 bg-slate-300"}"></span>`).join("")}</div>`;
  let body = "";
  if (o.step === 1) body = `
    <h1 class="mt-6 text-3xl font-black">Votre famille 🏡</h1><p class="mt-1 text-slate-500">Comment s'appelle votre famille dans l'appli ?</p>
    <form onsubmit="APP.onbNext(event)" class="mt-6 space-y-5">
      <input name="name" required value="${esc(f.name)}" placeholder="Ex : Famille Dupont" autocomplete="off" class="w-full rounded-2xl bg-white px-5 py-4 text-lg font-bold shadow-sm outline-none focus:ring-4 focus:ring-orange-200">
      <div><div class="mb-2 text-sm font-bold text-slate-600">Votre emoji</div><div class="grid grid-cols-7 gap-1.5">${EMOJIS.map((e) => `<label class="cursor-pointer"><input type="radio" name="emoji" value="${e}" ${e === f.emoji ? "checked" : ""} class="peer hidden"><span class="block rounded-xl bg-white py-1.5 text-center text-xl shadow-sm peer-checked:bg-orange-200 peer-checked:ring-2 peer-checked:ring-orange-400">${e}</span></label>`).join("")}</div>
        <p class="mt-1.5 text-xs text-slate-500">📷 Vous pourrez aussi mettre une image comme logo ensuite (Plus → Les familles).</p></div>
      <div><div class="mb-2 text-sm font-bold text-slate-600">Votre couleur</div><div class="flex flex-wrap gap-3">${COLORS.map((c) => `<label class="cursor-pointer"><input type="radio" name="color" value="${c}" ${c === f.color ? "checked" : ""} class="peer hidden"><span class="block h-10 w-10 rounded-full ring-offset-2 peer-checked:ring-4" style="background:${c};--tw-ring-color:${c}"></span></label>`).join("")}</div></div>
      <button class="press w-full rounded-2xl bg-slate-900 py-4 text-lg font-bold text-white">Continuer →</button>
    </form>`;
  if (o.step === 2) body = `
    <h1 class="mt-6 text-3xl font-black">${fi(f)} Qui vient ?</h1><p class="mt-1 text-slate-500">Ajoutez chaque membre de ${esc(f.name)}. Vous pourrez corriger plus tard.</p>
    <div class="mt-5 space-y-2">${f.members.map((x) => { const a = ageAt(x.birth); return `<div class="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm"><span class="text-2xl">${x.type === "enfant" ? "🧒" : "🧑"}</span>
      <div class="min-w-0 flex-1"><div class="font-bold">${esc(x.name)}</div><div class="text-xs text-slate-500">${x.type === "enfant" ? "Enfant" : "Adulte"}${a != null ? ` · ${a} ans` : ""}</div></div>
      <button onclick="APP.onbMe('${x.id}')" class="rounded-full px-2.5 py-1 text-xs font-bold ${o.me === x.id ? "bg-orange-500 text-white" : "bg-slate-100 text-slate-500"}">${o.me === x.id ? "⭐ C'est moi" : "C'est moi ?"}</button>
      <button onclick="APP.onbDel('${x.id}')" class="px-1 text-slate-300">✕</button></div>`; }).join("")}</div>
    <div class="mt-4 rounded-3xl bg-white p-4 shadow-sm"><div class="mb-3 font-black">${f.members.length ? "＋ Un autre membre" : "＋ Premier membre"}</div>${memberForm({ type: f.members.some((m) => m.type === "adulte") ? "enfant" : "adulte" }, "APP.onbAdd(event)")}</div>
    <div class="mt-4 grid grid-cols-3 gap-2"><button onclick="APP.onbBack()" class="press rounded-2xl bg-slate-200 py-4 font-bold">←</button>
      <button onclick="APP.onbFinish()" ${f.members.length ? "" : "disabled"} class="press col-span-2 rounded-2xl py-4 text-lg font-bold ${f.members.length ? "bg-orange-500 text-white" : "bg-slate-200 text-slate-400"}">Terminer ✓</button></div>`;
  if (o.step === 3) body = `
    <h1 class="mt-6 text-3xl font-black">📱 Dernière étape, importante !</h1><p class="mt-1 text-slate-500">Installe l'appli sur ton écran d'accueil.</p>
    <div class="mt-5">${installWhy()}</div><div class="mt-5 rounded-3xl bg-white p-4 shadow-sm"><div id="installGuide">${installSteps()}</div></div>
    <button onclick="APP.onbStep(4)" class="press mt-6 w-full rounded-2xl bg-slate-900 py-4 text-lg font-bold text-white">${isStandalone() ? "C'est déjà fait ✓" : "OK, je le fais ✓"}</button>`;
  if (o.step === 4) { const c = famCounts(f); body = `
    <div class="mt-10 text-center"><div class="text-7xl">${fi(f)}</div><h1 class="mt-4 text-3xl font-black">Bienvenue ${esc(f.name)} !</h1>
    <p class="mt-2 text-slate-500">${plural(c.adults, "adulte")} · ${plural(c.kids, "enfant")} enregistrés.</p>
    <div class="mt-6 space-y-2 text-left text-[15px]">${["🎯 Proposez et votez pour les activités", "📅 Construisez le planning de la semaine", "💶 Partagez les dépenses sans prise de tête", "🛒 Faites la liste de courses ensemble"].map((t) => `<div class="rounded-2xl bg-white p-3 shadow-sm">${t}</div>`).join("")}</div>
    <p class="mt-4 text-sm text-slate-500">Les autres membres peuvent se connecter avec leur propre téléphone : invite-les 👇 (tu peux compléter ta famille à tout moment dans Plus → Les familles).</p>
    ${f.members.filter((m) => m.type === "adulte" && m.id !== o.me).map((m) => `<button onclick="APP.shareInvite('${f.id}','${m.id}')" class="press mt-3 w-full rounded-2xl bg-orange-100 py-3 font-bold text-orange-700">📨 Inviter ${esc(m.name)} sur l'appli</button>`).join("")}
    <button onclick="APP.onbDone()" class="press mt-6 w-full rounded-2xl bg-slate-900 py-4 text-lg font-bold text-white">C'est parti ☀️</button></div>`; }
  app.innerHTML = `<div class="min-h-screen bg-gradient-to-b from-orange-100 to-slate-100"><div class="mx-auto max-w-md px-5 pb-16 pt-6 safe-t">
    <div class="flex items-center justify-between"><button onclick="APP.onbCancel()" class="text-sm font-bold text-slate-400">${o.step >= 3 ? "" : "Annuler"}</button>${dots}<span class="w-12"></span></div>${body}</div></div>`;
  if (o.step === 1) setTimeout(() => { const i = document.querySelector("[name=name]"); if (i && !i.value) i.focus(); }, 100);
}
function onbNext(e) { e.preventDefault(); const f = e.target; Object.assign(S.onb.fam, { name: f.name.value.trim(), emoji: f.emoji.value, color: f.color.value }); S.onb.step = 2; render(); }
function onbAdd(e) { e.preventDefault(); const m = readMember(e.target); S.onb.fam.members.push(m); if (!S.onb.me && m.type === "adulte") S.onb.me = m.id; render(); setTimeout(() => document.querySelector("[name=mname]")?.focus(), 50); }
function onbDel(id) { S.onb.fam.members = S.onb.fam.members.filter((m) => m.id !== id); if (S.onb.me === id) S.onb.me = null; render(); }
function onbMe(id) { S.onb.me = id; render(); }
function onbBack() { S.onb.step = 1; render(); }
function onbCancel() { S.onb = null; render(); }
async function onbFinish() {
  const o = S.onb; if (!o.fam.members.length) return;
  await save("families", { ...o.fam }, true);
  S.me = o.fam.id; ls.set("vac_family", S.me);
  if (o.me) { S.mePerson = o.me; ls.set("vac_person", o.me); }
  o.step = isStandalone() ? 4 : 3; render();
}
function onbStep(n) { S.onb.step = n; render(); }
function onbDone() { S.onb = null; S.tab = "home"; render(); }
function pickPersonScreen() { S.pickPerson = true; render(); }
function renderPickPerson(app) {
  const f = myFam(), ms = f.members || [];
  app.innerHTML = `<div class="min-h-screen bg-gradient-to-b from-orange-100 to-slate-100"><div class="mx-auto max-w-sm px-6 pb-16 pt-14 safe-t"><div class="text-center text-5xl">${fi(f)}</div>
    <h1 class="mt-3 text-center text-3xl font-black">Et toi, qui es-tu ?</h1><p class="mt-2 text-center text-slate-500">${esc(f.name)} · pour que tout le monde sache qui fait quoi (votes, tâches, messages).</p>
    ${ms.length ? `<div class="mt-8 space-y-2">${ms.map((m) => `<button onclick="APP.pickPerson('${m.id}')" class="press flex w-full items-center gap-3 rounded-2xl bg-white p-4 text-left shadow-sm"><span class="text-2xl">${m.type === "enfant" ? "🧒" : "🧑"}</span><span class="flex-1 font-bold">${esc(m.name)}</span>${m.id === S.mePerson ? "⭐" : "›"}</button>`).join("")}</div>` : ""}
    <div class="mt-6 rounded-3xl bg-white p-4 shadow-sm"><div class="mb-3 font-black">${ms.length ? "Je ne suis pas dans la liste" : "Ajoute-toi dans la famille"}</div>${memberForm({ type: "adulte" }, "APP.addSelf(event)")}</div>
    <button onclick="APP.switchFam()" class="mt-4 w-full py-2 text-sm font-bold text-slate-400">← Ce n'est pas ma famille</button></div></div>`;
}
function pickPerson(id) { S.mePerson = id; ls.set("vac_person", id); S.pickPerson = false; setTimeout(pingSeen, 500); if (notifsOn()) enableNotifs(true); render(); }
async function addSelf(e) {
  e.preventDefault(); const m = readMember(e.target);
  await freshSettings(); const f = myFam();
  await save("families", { ...f, members: [...(f.members || []), m] }, true);
  pickPerson(m.id); toast(`Bienvenue ${m.name} ! 👋`);
  setTimeout(() => { if (!(f.members || []).length) return; }, 0);
}


// =====================================================================
// ---------- Infos rapides activités ----------
const DURATIONS = ["1–2 h", "½ journée", "Journée", "Soirée"];
const shortPrice = (p) => { if (!p) return ""; const t = String(p); if (/gratuit|free/i.test(t) && !/\d+[.,]?\d*\s*(€|eur|chf)/i.test(t)) return "Gratuit"; const m = t.match(/(\d+[.,]?\d*)\s*(€|eur|chf|fr)/i) || t.match(/(€|chf)\s*(\d+[.,]?\d*)/i); if (m) { const n = /\d/.test(m[1]) ? m[1] : m[2]; const c = /chf|fr/i.test(m[0]) ? "CHF" : "€"; return c === "CHF" ? `CHF ${n}` : `${n} €`; } if (!/\d/.test(t)) return "Voir site"; return t.length > 14 ? t.slice(0, 13) + "…" : t; };
const priceTxt = (a) => { const sp = shortPrice(a.price); if (!sp || sp === "Voir site") return ""; if (sp === "Gratuit") return "🆓 Gratuit"; return `💶 ${/pers|adulte|p\.p|pp/i.test(a.price) || !/total/i.test(a.price) ? "~" + sp + "/pers" : sp}`; };
const kidsTxt = (a) => a.minAge ? `👶 dès ${a.minAge} ans` : a.kids ? (isResto(a) ? "👶 menu enfant" : "👶 enfants OK") : "";
// Jours de fermeture (format OSM « Mo-Sa 12:00-14:00 » ou texte libre)
const DAY_FR = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"], DAY_OSM = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
function closedDays(a) {
  if (a.closed) return a.closed;
  const h = a.hours; if (!h || /24\/7/.test(h)) return "";
  const open = new Set();
  for (const rule of h.split(";")) {
    const r = rule.trim(); if (!r || /\boff\b|closed/i.test(r)) continue;
    const m = r.match(/^((?:[A-Z][a-z](?:-[A-Z][a-z])?,?)+)\s/); if (!m) { if (/^\d/.test(r)) DAY_OSM.forEach((_, i) => open.add(i)); continue; }
    m[1].split(",").forEach((part) => { const [x, y] = part.split("-"); const i = DAY_OSM.indexOf(x), j = y ? DAY_OSM.indexOf(y) : i; if (i < 0) return; for (let k = i; ; k = (k + 1) % 7) { open.add(k); if (k === j) break; } });
  }
  if (!open.size) return "";
  const c = DAY_OSM.map((_, i) => i).filter((i) => !open.has(i)).map((i) => DAY_FR[i]);
  return c.length ? c.join(", ") : "";
}
function quickInfo(a, dark) {
  const cd = isResto(a) ? closedDays(a) : "";
  const it = [
    a.driveMin ? `🚗 ${a.driveMin} min` : "",
    isResto(a) ? (a.priceLevel ? `💶 ${a.priceLevel}` : priceTxt(a)) : priceTxt(a),
    !isResto(a) && a.duration ? `⏱️ ${a.duration}` : "",
    kidsTxt(a),
    isResto(a) && a.groups ? "👥 groupes" : "",
    cd ? `🚫 fermé ${cd.split(",")[0]}${cd.includes(",") ? "…" : ""}` : "",
    !isPublic(a) ? "🔒 perso" : "",
  ].filter(Boolean);
  const cls = dark ? "bg-white/20 text-white backdrop-blur" : "bg-slate-100 text-slate-700";
  return `<span class="flex flex-wrap gap-1">${it.map((t) => `<span class="inline-flex items-center rounded-full ${cls} px-2 py-0.5 text-[11px] font-bold">${esc(t)}</span>`).join("")}</span>`;
}
function infoTiles(a) {
  const tile = (icon, label, val, sub) => `<div class="rounded-2xl bg-slate-50 p-3"><div class="text-[11px] font-bold uppercase tracking-wide text-slate-400">${icon} ${label}</div><div class="mt-0.5 font-black leading-tight">${val}</div>${sub ? `<div class="text-xs text-slate-500">${sub}</div>` : ""}</div>`;
  return `<div class="mt-3 grid grid-cols-2 gap-2">
    ${tile("🚗", "Trajet", a.driveMin ? `${a.driveEst ? "~" : ""}${a.driveMin} min` : "—", a.driveKm ? `${a.driveKm} km depuis la villa` : "Ajoute le lieu")}
    ${tile("💶", "Prix", esc((isResto(a) && a.priceLevel) || shortPrice(a.price) || "—"), a.price && shortPrice(a.price) !== a.price ? esc(String(a.price).slice(0, 60)) : "")}
    ${isResto(a) ? tile("👥", "Groupe", a.groups ? "Grands groupes OK" : "À vérifier", a.booking ? "📞 Réserver à l'avance" : "") : tile("⏱️", "Durée", esc(a.duration || "—"), "")}
    ${tile("👶", "Enfants", a.minAge ? `Dès ${a.minAge} ans` : isResto(a) ? (a.kids ? "Menu enfant" : "À vérifier") : a.kids ? "Adapté" : "Plutôt adultes", !isResto(a) && isIndoor(a) ? "🏠 Possible s'il pleut" : "")}
  </div>
  ${isResto(a) && (closedDays(a) || a.hours) ? `<div class="mt-2 rounded-2xl ${closedDays(a) ? "bg-rose-50 text-rose-800" : "bg-slate-50 text-slate-600"} p-3 text-sm">${closedDays(a) ? `🚫 <b>Fermé le ${esc(closedDays(a))}</b>` : ""}${a.hours ? `<div class="mt-0.5 text-xs opacity-80">🕐 ${esc(a.hours)}</div>` : ""}</div>` : ""}`;
}

// ---------- Carte ----------
let leafletP = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve();
  if (leafletP) return leafletP;
  leafletP = new Promise((res, rej) => {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"; document.head.appendChild(css);
    const js = document.createElement("script"); js.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"; js.onload = res; js.onerror = rej; document.head.appendChild(js);
  });
  return leafletP;
}
// Fond de carte moderne (CARTO Voyager), léger et lisible
const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/";
const mapStyle = () => { try { return localStorage.getItem("vac_mapstyle") || "plan"; } catch { return "plan"; } };
function baseLayer(map, withCtl) {
  // Esri sans clé : Plan (World Street Map) ou Satellite (World Imagery + noms des lieux) ; secours OpenStreetMap
  const layers = {
    plan: [L.tileLayer(ESRI + "World_Street_Map/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "© Esri, HERE, Garmin, © OpenStreetMap" })],
    sat: [L.tileLayer(ESRI + "World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "© Esri, Maxar, Earthstar Geographics" }),
      L.tileLayer(ESRI + "Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19 }),
      L.tileLayer(ESRI + "Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, opacity: 0.7 })],
  };
  let cur = mapStyle() === "sat" ? "sat" : "plan", errs = 0;
  const show = (k) => { Object.values(layers).flat().forEach((l) => map.hasLayer(l) && map.removeLayer(l)); layers[k].forEach((l) => l.addTo(map)); cur = k; try { localStorage.setItem("vac_mapstyle", k); } catch {} const lab = k === "sat" ? "🗺️<span>Plan</span>" : "🛰️<span>Satellite</span>"; if (btn) btn.innerHTML = lab; const ext = document.getElementById("mapStyleBtn"); if (ext) ext.innerHTML = lab; };
  map._toggleStyle = () => show(cur === "sat" ? "plan" : "sat");
  layers.plan[0].on("tileerror", () => { if (++errs === 4) { layers.plan = [L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap" })]; if (cur === "plan") show("plan"); } });
  let btn = null;
  const Ctl = L.Control.extend({ onAdd() { btn = L.DomUtil.create("button", ""); btn.className = "press flex flex-col items-center rounded-xl bg-white px-2 py-1.5 text-lg leading-none shadow-lg [&>span]:mt-0.5 [&>span]:text-[9px] [&>span]:font-black"; L.DomEvent.disableClickPropagation(btn); btn.onclick = () => show(cur === "sat" ? "plan" : "sat"); return btn; } });
  if (withCtl) new Ctl({ position: "topright" }).addTo(map);
  show(cur);
  L.control.zoom({ position: "topright" }).addTo(map);
}
const villaPin = () => (`<div style="transform:translate(-50%,-100%)" class="flex flex-col items-center"><div class="grid h-11 w-11 place-items-center rounded-2xl bg-slate-900 text-2xl shadow-xl ring-4 ring-white">🏡</div><div class="-mt-1 h-3 w-3 rotate-45 bg-slate-900"></div></div>`);
const photoPin = (a, on) => (isPerso(a) ? `<div style="transform:translate(-50%,-100%)" class="relative"><span class="absolute -right-1 -top-1 z-10 grid h-5 w-5 place-items-center rounded-full bg-slate-900 text-[10px] text-white shadow">🔒</span>` + photoPinInner(a, on) + `</div>` : photoPinInner(a, on));
const photoPinInner = (a, on) => (`<div style="transform:translate(-50%,-100%)" class="flex flex-col items-center transition-transform ${on ? "scale-125" : ""}"><div class="h-12 w-12 overflow-hidden rounded-full bg-gradient-to-br ${catBg[a.category] || catBg.Autre} shadow-xl ring-[3px] ${on ? "ring-orange-500" : "ring-white"}">${a.image ? `<img src="${esc(a.image)}" referrerpolicy="no-referrer" class="h-full w-full object-cover" onerror="this.remove()">` : ""}<div class="grid h-full w-full place-items-center text-2xl" style="margin-top:${a.image ? "-100%" : "0"}">${a.image ? "" : CATS[a.category] || "✨"}</div></div>${votesOf(a.id).up ? `<div class="-mt-2 rounded-full bg-rose-500 px-1.5 text-[10px] font-black text-white shadow">❤️ ${votesOf(a.id).up}</div>` : `<div class="-mt-1 h-2.5 w-2.5 rotate-45 ${on ? "bg-orange-500" : "bg-white"}"></div>`}</div>`);
// Filtres de la carte, cumulables : type (activités / restos), source (proposés par tous / ma liste perso) et critères
const MAPF = [["activity", "🎯 Activités", "k"], ["resto", "🍽️ Restos", "k"],
  ["kids", "👶 Enfants", "a", (a) => a.kids], ["near", "🚗 < 30 min", "a", (a) => a.driveMin != null && a.driveMin <= 30], ["free", "🆓 Gratuit", "a", isFree], ["rain", "🌧️ S'il pleut", "a", (a) => !isResto(a) && isIndoor(a)]];
const mapF = () => ((S.mapFk ||= {})[curKind()] ||= new Set([curKind()]));
const isPerso = (a) => a.by === S.me && !isPublic(a);
// Idées du guide transformées en points de carte
const ideaPoints = () => remainingIdeas().filter((x) => x.lat && x.lon).map((x) => ({ ...x, id: "idea-" + x.i, isIdea: true, kind: curKind() === "resto" ? "resto" : "activity", image: imgCache[x.title] || x.image }));
const mapBase = () => {
  const src = S.src || "pub", day = S.mapDay;
  if (src === "ideas") return ideaPoints().map((x) => withTravel({ ...x }));
  const kinds = MAPF.filter((x) => x[2] === "k" && mapF().has(x[0])).map((x) => x[0]);
  return S.data.activities.filter((a) => a.lat && (src === "mine" ? isPerso(a) : isPublic(a)) && (!day || (day === "none" ? !a.date : a.date === day)) && (!kinds.length || kinds.includes(kindOf(a)))).sort((a, b) => score(b) - score(a));
};
const mapList = () => fApply(curKind(), mapBase());
function viewMap() {
  S.fBase = S.fBase || {}; S.fBase[curKind()] = mapBase();
  const list = mapList(), f = mapF(), missing = S.data.activities.filter((a) => !a.lat && (isPublic(a) || isPerso(a))).length;
  const seg = ([id, l]) => `<button onclick="APP.mapKind('${id}')" class="press shrink-0 rounded-full px-3 py-1.5 text-xs font-black shadow ${f.has(id) ? "bg-slate-900 text-white" : "bg-white/95 text-slate-700"}">${f.has(id) ? "✓ " : ""}${l}</button>`;
  return `<div class="relative -mx-4 overflow-hidden bg-slate-200" style="height:calc(100dvh - 235px);min-height:380px">
    <div id="map" class="absolute inset-0"></div>
    <div class="absolute inset-x-0 top-3 z-[500] flex gap-1.5 overflow-x-auto px-3 pr-16 no-scrollbar"><button onclick="APP.filterSheet('${curKind()}')" class="press flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-black shadow ${fCount(curKind()) ? "bg-orange-500 text-white" : "bg-white/95 text-slate-800"}">⚙️ Filtres${fCount(curKind()) ? ` · ${fCount(curKind())}` : ""}</button>${(S.src || "pub") !== "ideas" ? MAPF.filter((x) => x[2] === "k").map(seg).join("") : ""}${fCount(curKind()) ? `<button onclick="APP.fClear('${curKind()}')" class="press shrink-0 rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-rose-600 shadow">✕</button>` : ""}</div>
    ${(S.src || "pub") !== "ideas" ? `<div class="absolute inset-x-0 top-[46px] z-[500] flex gap-1.5 overflow-x-auto px-3 pr-16 no-scrollbar">${[["", "📅 Tous les jours"], ...DAYS.map((d) => [d, new Date(d + "T12:00").toLocaleDateString("fr-CH", { weekday: "short", day: "numeric" })]), ["none", "Pas encore planifié"]].map(([d, l]) => `<button onclick="APP.mapDay('${d}')" class="press shrink-0 rounded-full px-3 py-1.5 text-xs font-black shadow ${(S.mapDay || "") === d ? "bg-orange-500 text-white" : "bg-white/95 text-slate-700"}">${l}</button>`).join("")}</div>` : ""}
    <div class="absolute left-3 ${(S.src || "pub") !== "ideas" ? "top-[88px]" : "top-12"} z-[500] rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white">${{ pub: "🌍 Groupe", mine: "🔒 Ma liste", ideas: "💡 Idées" }[S.src || "pub"]} · ${list.length} lieu${list.length > 1 ? "x" : ""}</div>
    <div class="absolute right-3 top-[92px] z-[500] grid gap-2"><button onclick="APP.mapVilla()" class="press grid h-10 w-10 place-items-center rounded-xl bg-white text-lg shadow-lg" aria-label="Villa">🏡</button><button onclick="APP.mapMe()" class="press grid h-10 w-10 place-items-center rounded-xl bg-white text-lg shadow-lg" aria-label="Ma position">📍</button><button id="mapStyleBtn" onclick="APP.mapStyle()" class="press flex w-10 flex-col items-center rounded-xl bg-white py-1.5 text-lg leading-none shadow-lg [&>span]:mt-0.5 [&>span]:text-[8px] [&>span]:font-black">${mapStyle() === "sat" ? "🗺️<span>Plan</span>" : "🛰️<span>Satellite</span>"}</button></div>
    <div id="mapCards" class="absolute inset-x-0 bottom-3 z-[500] flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 no-scrollbar">${list.map((a) => `<div data-id="${a.id}" onclick="${a.isIdea ? `APP.openIdea(${a.i})` : `APP.openAct('${a.id}')`}" class="press flex w-[78%] max-w-[320px] shrink-0 snap-center items-center gap-3 rounded-2xl bg-white p-2.5 shadow-xl">
      ${thumb(a, "h-16 w-16")}</div><div class="min-w-0 flex-1"><div class="truncate font-black">${esc(a.title)}</div><div class="mt-1">${a.date ? `<span class="mr-1 rounded-full bg-orange-100 px-1.5 py-0.5 text-[10px] font-bold text-orange-700">📅 ${new Date(a.date + "T12:00").toLocaleDateString("fr-CH", { weekday: "short", day: "numeric" })}</span>` : ""}${quickInfo(a)}</div></div>${a.isIdea ? `<span class="shrink-0 rounded-xl bg-orange-500 px-2.5 py-2 text-xs font-black text-white">＋</span>` : heartBtn(a)}</div>`).join("") || `<div class="mx-auto rounded-2xl bg-white/95 px-4 py-3 text-sm font-bold shadow-xl">${S.mapDay ? "Rien de prévu ce jour-là" : "Aucun lieu sur la carte pour l'instant"}</div>`}</div>
  </div>
  ${missing ? `<p class="mt-2 text-center text-xs text-slate-400">${missing} sans adresse, ajoute le lieu pour les voir ici</p>` : ""}`;
}
// ---------- Cartes : Google Maps si disponible (plafonné côté serveur), sinon carte gratuite ----------
const GM = { state: null, p: null };
async function gmAllow() {
  // chaque nouvelle carte Google est comptée par le serveur (300/jour max) ; au-delà, carte gratuite
  try {
    const r = await api("GET", null, "", "/api/maps"); if (!r.key) return false;
    if (GM.state === "ok") return true; if (GM.state === "off") return false;
    GM.p ||= new Promise((res) => {
      window.__gmcb = () => res(true); window.gm_authFailure = () => { GM.state = "off"; Object.keys(MAPCACHE).forEach((k) => delete MAPCACHE[k]); renderView(); };
      const sc = document.createElement("script"); sc.async = true; sc.onerror = () => res(false);
      sc.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(r.key)}&v=weekly&loading=async&language=fr&region=FR&callback=__gmcb`;
      document.head.appendChild(sc); setTimeout(() => res(false), 10000);
    }).then(async (ok) => { if (ok) { try { await google.maps.importLibrary("marker"); } catch { ok = false; } } GM.state = ok ? "ok" : "off"; return ok; });
    return await GM.p;
  } catch { return false; }
}
const MAPCACHE = {};
let CUR_MAP = null, MAP = null;
// Crée (ou réutilise) une carte dans el ; renvoie une petite API commune Google / Leaflet
async function makeMap(el, kind, lat, lon, zoom) {
  const c = MAPCACHE[kind];
  if (c && GM.state === "ok") { el.appendChild(c.div); c.api.clear(); c.api.view(lat, lon, zoom); CUR_MAP = c.api; return c.api; }
  if (await gmAllow()) {
    const div = document.createElement("div"); div.style.cssText = "position:absolute;inset:0"; el.appendChild(div);
    const map = new google.maps.Map(div, { center: { lat, lng: lon }, zoom, mapId: "DEMO_MAP_ID", disableDefaultUI: true, zoomControl: false, gestureHandling: "greedy", clickableIcons: false, mapTypeId: mapStyle() === "sat" ? "hybrid" : "roadmap" });
    let markers = [];
    const fix = (h) => h.replace("transform:translate(-50%,-100%)", "").replace("transform:translate(-50%,-50%)", "transform:translate(0,50%)");
    const api = {
      google: true,
      add(la, lo, html, onClick, z) { const ct = document.createElement("div"); ct.innerHTML = fix(html); const mk = new google.maps.marker.AdvancedMarkerElement({ map, position: { lat: la, lng: lo }, content: ct, zIndex: z || 0 }); if (onClick) mk.addListener("click", onClick); markers.push(mk); return { set(h) { ct.innerHTML = fix(h); }, z(v) { mk.zIndex = v; }, ll: [la, lo], move(a2, b2) { mk.position = { lat: a2, lng: b2 }; } }; },
      clear() { markers.forEach((m) => (m.map = null)); markers = []; },
      fit(pts, pad) { if (pts.length < 2) return; const b = new google.maps.LatLngBounds(); pts.forEach((x) => b.extend({ lat: x[0], lng: x[1] })); map.fitBounds(b, pad || 50); google.maps.event.addListenerOnce(map, "idle", () => { if (map.getZoom() > 14) map.setZoom(14); }); },
      fly(la, lo, z) { map.panTo({ lat: la, lng: lo }); if (z) map.setZoom(z); },
      pan(la, lo) { map.panTo({ lat: la, lng: lo }); },
      view(la, lo, z) { map.setCenter({ lat: la, lng: lo }); map.setZoom(z); },
      style() { const sat = map.getMapTypeId() !== "hybrid"; map.setMapTypeId(sat ? "hybrid" : "roadmap"); try { localStorage.setItem("vac_mapstyle", sat ? "sat" : "plan"); } catch {} styleLabels(); },
    };
    MAPCACHE[kind] = { div, api }; CUR_MAP = api; return api;
  }
  await loadLeaflet();
  const map = L.map(el, { zoomControl: false, tap: true }).setView([lat, lon], zoom);
  baseLayer(map);
  const icon = (html) => L.divIcon({ className: "", iconSize: [0, 0], html });
  let markers = [];
  const api = {
    google: false,
    add(la, lo, html, onClick, z) { const mk = L.marker([la, lo], { icon: icon(html), zIndexOffset: z || 0 }).addTo(map); if (onClick) mk.on("click", onClick); markers.push(mk); return { set(h) { mk.setIcon(icon(h)); }, z(v) { mk.setZIndexOffset(v); }, ll: [la, lo], move(a2, b2) { mk.setLatLng([a2, b2]); } }; },
    clear() { markers.forEach((m) => map.removeLayer(m)); markers = []; },
    fit(pts, pad) { if (pts.length > 1) map.fitBounds(pts, { padding: [pad || 40, pad || 40], maxZoom: 14 }); },
    fly(la, lo, z) { map.flyTo([la, lo], z || map.getZoom()); },
    pan(la, lo) { map.panTo([la, lo], { animate: true }); },
    view(la, lo, z) { map.setView([la, lo], z); },
    style() { map._toggleStyle(); styleLabels(); },
  };
  CUR_MAP = api; return api;
}
const styleLabels = () => { const lab = mapStyle() === "sat" ? "🗺️<span>Plan</span>" : "🛰️<span>Satellite</span>"; document.querySelectorAll(".mapStyleBtn,#mapStyleBtn").forEach((b) => (b.innerHTML = lab)); };
const styleBtn = () => `<button onclick="APP.mapStyle()" class="mapStyleBtn press flex w-10 flex-col items-center rounded-xl bg-white py-1.5 text-lg leading-none shadow-lg [&>span]:mt-0.5 [&>span]:text-[8px] [&>span]:font-black">${mapStyle() === "sat" ? "🗺️<span>Plan</span>" : "🛰️<span>Satellite</span>"}</button>`;
const mapFail = (el) => { el.innerHTML = `<p class="p-6 text-center text-sm text-slate-500">Carte indisponible (réseau).</p>`; };
async function initMap() {
  const el = $("#map"); if (!el || el._done) return; el._done = true;
  const v = settings().villa, list = mapList();
  let map; try { map = await makeMap(el, "acts", v.lat, v.lon, 11); } catch { return mapFail(el); }
  MAP = map;
  map.add(v.lat, v.lon, villaPin(), null, 1000);
  const markers = {}, pts = [[v.lat, v.lon]];
  const focus = (id, scroll) => {
    Object.entries(markers).forEach(([k, m]) => { m.set(photoPin(m._a, k === id)); m.z(k === id ? 900 : 0); });
    const m = markers[id]; if (m) map.pan(m.ll[0], m.ll[1]);
    if (scroll) { const c = document.querySelector(`#mapCards [data-id="${id}"]`); c && c.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" }); }
  };
  list.forEach((a) => { const m = map.add(a.lat, a.lon, photoPin(a, false), () => focus(a.id, true)); m._a = a; markers[a.id] = m; pts.push([a.lat, a.lon]); });
  map.fit(pts, 60);
  const cards = $("#mapCards");
  if (cards) { let t; cards.addEventListener("scroll", () => { clearTimeout(t); t = setTimeout(() => { const mid = cards.scrollLeft + cards.clientWidth / 2; let best = null, bd = 1e9; cards.querySelectorAll("[data-id]").forEach((c) => { const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid); if (d < bd) { bd = d; best = c.dataset.id; } }); if (best) focus(best, false); }, 120); }, { passive: true }); }
}
function mapVilla() { const v = settings().villa; MAP && MAP.fly(v.lat, v.lon, 14); }
function mapMe() {
  if (!navigator.geolocation) return toast("Localisation indisponible");
  navigator.geolocation.getCurrentPosition((p) => {
    if (!MAP) return; const ll = [p.coords.latitude, p.coords.longitude];
    if (MAP._me) MAP._me.move(ll[0], ll[1]); else MAP._me = MAP.add(ll[0], ll[1], `<div style="transform:translate(-50%,-50%)" class="h-5 w-5 rounded-full bg-sky-500 ring-4 ring-white shadow-lg"></div>`, null, 2000);
    MAP.fly(ll[0], ll[1], 13);
  }, () => toast("Autorise la localisation dans les réglages"), { enableHighAccuracy: true, timeout: 15000 });
}


// ---------- Menus du soir : propositions, votes, présences, liste de courses (IA) ----------
// Deux repas par jour : midi (pas le jour d'arrivée) et soir (pas le jour du départ)
const MSLOTS = { midi: { l: "Midi", i: "🥗", ce: "ce midi", t: "12:30" }, soir: { l: "Soir", i: "🍝", ce: "ce soir", t: "19:30" } };
const dinDays = (slot = "soir") => (slot === "midi" ? DAYS.slice(1, -1) : DAYS.slice(0, -1));
const MENU_IDEAS = { soir: ["🔥 Barbecue", "🍝 Pâtes", "🍕 Pizzas maison", "🥗 Grandes salades", "🐟 Poisson grillé", "🌮 Tacos", "🥘 Paella", "🍔 Burgers maison", "🍗 Poulet rôti", "🧀 Planche apéro dînatoire"],
  midi: ["🥪 Sandwichs", "🧺 Pique-nique plage", "🥗 Salade composée", "🌯 Wraps", "🍉 Melon-jambon", "🍝 Salade de pâtes", "🥙 Pan bagnat", "🍕 Pizza froide / fougasse", "🍳 Omelettes", "🌭 Hot-dogs"] };
const MTYPES = [["table", "🍽️ À table (villa)"], ["picnic", "🧺 Pique-nique / sandwichs à emporter"]];
const slotOf = (m) => m.slot || "soir";
const dinId = (d, pid, slot) => (slot === "midi" ? `${d}__midi__${pid}` : `${d}__${pid}`);
const dinIn = (d, pid, slot = "soir") => (S.data.dinnerin.find((x) => x.id === dinId(d, pid, slot)) || {}).in !== false; // présent par défaut
function dinCount(d, slot = "soir") { const ps = people().filter((p) => dinIn(d, p.id, slot)); const kids = ps.filter((p) => p.type === "enfant").length; return { total: ps.length, adults: ps.length - kids, kids, list: ps }; }
const mScore = (m) => { const v = votesOf(m.id); return v.up - v.down; };
const menusOf = (d, slot = "soir") => S.data.menus.filter((m) => m.date === d && slotOf(m) === slot).sort((a, b) => (b.chosen ? 1 : 0) - (a.chosen ? 1 : 0) || mScore(b) - mScore(a) || (a.createdAt || 0) - (b.createdAt || 0));
const menuWin = (d, slot = "soir") => { const l = menusOf(d, slot); return l.find((m) => m.chosen) || (l[0] && mScore(l[0]) > 0 ? l[0] : null); };
const cookTxt = (c) => (c === "tous" ? "👨‍🍳 Tous ensemble" : c ? `${fi(fam(c))} ${esc(fam(c).name)}` : "");
const menuSlot = () => S.menuSlot || (new Date().getHours() < 14 && dinDays("midi").includes(localDate()) ? "midi" : "soir");
function menuDay() { const t = localDate(), ds = dinDays(menuSlot()); return S.menuDay && ds.includes(S.menuDay) ? S.menuDay : ds.includes(t) ? t : ds[0]; }
function viewMeals() {
  const sl = menuSlot(), L = MSLOTS[sl], d = menuDay(), c = dinCount(d, sl), list = menusOf(d, sl), win = menuWin(d, sl), mine = [person(meWho()), ...people().filter((p) => p.fam === S.me && p.id !== meWho())].filter(Boolean);
  return `${back("Repas", "Propose, vote, dis si tu es là")}
  <div class="-mt-2 mb-3 grid grid-cols-2 gap-1 rounded-2xl bg-slate-200/70 p-1">${Object.entries(MSLOTS).map(([k, v]) => `<button onclick="APP.menuSlot('${k}')" class="press rounded-xl py-2.5 text-sm font-black ${sl === k ? "bg-white shadow" : "text-slate-500"}">${v.i} ${v.l}</button>`).join("")}</div>
  <div class="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar">${dinDays(sl).map((x) => { const w = menuWin(x, sl), n = menusOf(x, sl).length; return `<button onclick="APP.menuDay('${x}')" class="press shrink-0 rounded-2xl px-3 py-2 text-center shadow-sm ${x === d ? "bg-slate-900 text-white" : "bg-white"}"><div class="text-xs font-black capitalize">${dayLabel(x)}</div><div class="text-[11px] ${x === d ? "text-white/70" : "text-slate-400"}">${w ? "✅ " + esc(w.title.slice(0, 12)) : n ? `🗳️ ${n} menu${n > 1 ? "s" : ""}` : "—"}</div></button>`; }).join("")}</div>
  <div class="rounded-3xl bg-gradient-to-br from-orange-500 to-rose-500 p-4 text-white shadow-md">
    <div class="text-xs font-bold uppercase tracking-wide text-white/80">${dayLabel(d, true)} · ${L.l.toLowerCase()}</div>
    <div class="mt-1 text-2xl font-black">${win ? `${win.type === "picnic" ? "🧺" : "🍽️"} ${esc(win.title)}` : list.length ? "🗳️ Votez pour le menu !" : "Pas encore de menu"}</div>${win && win.type === "picnic" ? `<div class="text-sm font-bold text-white/90">Pique-nique à emporter</div>` : ""}
    <div class="mt-1 text-sm text-white/90">👥 ${c.total} présent${c.total > 1 ? "s" : ""} · ${c.adults} adulte${c.adults > 1 ? "s" : ""}${c.kids ? ` · ${c.kids} enfant${c.kids > 1 ? "s" : ""}` : ""}</div>
  </div>
  <div class="mt-3 rounded-3xl bg-white p-4 shadow-sm"><div class="mb-2 font-black">🙋 Qui mange avec nous ${L.ce} ?</div>
    <div class="grid gap-1.5">${mine.map((p) => { const on = dinIn(d, p.id, sl); return `<button onclick="APP.dinToggle('${d}','${p.id}','${sl}')" class="press flex items-center justify-between rounded-2xl ${on ? "bg-emerald-50" : "bg-rose-50"} px-3 py-2.5"><span class="font-bold">${p.type === "enfant" ? "🧒" : "🧑"} ${esc(p.name)}${p.id === meWho() ? " (moi)" : ""}</span><span class="rounded-full px-3 py-1 text-sm font-black ${on ? "bg-emerald-500 text-white" : "bg-rose-500 text-white"}">${on ? "✅ Présent" : "❌ Absent"}</span></button>`; }).join("")}</div>
    ${c.total < people().length ? `<p class="mt-2 text-xs text-slate-500">Absents : ${people().filter((p) => !dinIn(d, p.id, sl)).map((p) => esc(p.name)).join(", ")}</p>` : `<p class="mt-2 text-xs text-slate-500">Tout le monde est compté présent par défaut.</p>`}</div>
  <div class="mt-4 flex items-center justify-between"><div class="font-black">🍝 Menus proposés</div><button onclick="APP.proposeMenu('${d}','${sl}')" class="press rounded-full bg-orange-500 px-4 py-2 text-sm font-black text-white shadow">＋ Proposer</button></div>
  <div class="mt-2 space-y-2">${list.map((m) => menuCard(m, win)).join("") || card(`<div class="py-5 text-center"><div class="text-4xl">🍽️</div><p class="mt-2 font-bold">Personne n'a encore proposé de menu</p><p class="text-sm text-slate-500">Lance une idée, les autres votent.</p></div>`)}</div>`;
}
function menuCard(m, win) {
  const v = votesOf(m.id), n = (m.items || []).length;
  return `<div class="rounded-3xl bg-white p-3 shadow-sm ${win && win.id === m.id ? "ring-2 ring-emerald-400" : ""}">
    <button onclick="APP.openMenu('${m.id}')" class="block w-full text-left"><div class="flex items-start gap-2"><span class="min-w-0 flex-1"><span class="block text-lg font-black leading-tight">${esc(m.title)}</span>
      ${m.type === "picnic" ? `<span class="mt-1 inline-block rounded-full bg-lime-100 px-2 py-0.5 text-[11px] font-black text-lime-800">🧺 Pique-nique à emporter</span>` : ""}
      ${m.desc ? `<span class="mt-0.5 block text-sm text-slate-500">${esc(m.desc)}</span>` : ""}<span class="mt-1 block text-xs text-slate-500">${m.cook ? "Aux fourneaux : " + cookTxt(m.cook) + " · " : ""}proposé par ${esc(fam(m.by).name)}</span></span>
      ${win && win.id === m.id ? `<span class="shrink-0 rounded-full bg-emerald-100 px-2 py-1 text-[11px] font-black text-emerald-700">${m.chosen ? "✅ Retenu" : "🏆 En tête"}</span>` : ""}</div></button>
    <div class="mt-2 flex items-center gap-2"><button onclick="APP.vote('${m.id}',1)" class="press rounded-2xl px-3 py-2 font-black ${v.mine > 0 ? "bg-emerald-500 text-white" : "bg-emerald-50 text-emerald-700"}">👍 ${v.up}</button><button onclick="APP.vote('${m.id}',-1)" class="press rounded-2xl px-3 py-2 font-black ${v.mine < 0 ? "bg-rose-500 text-white" : "bg-rose-50 text-rose-600"}">👎 ${v.down}</button>
      <button onclick="APP.openMenu('${m.id}')" class="press ml-auto rounded-2xl bg-slate-100 px-3 py-2 text-sm font-bold">🛒 ${n ? `${n} article${n > 1 ? "s" : ""}${m.sent ? " ✓" : ""}` : "Courses"}</button></div></div>`;
}
function proposeMenu(d, sl) {
  sl = sl || menuSlot(); S.menuSlot = sl; S.menuDay = d || menuDay();
  const cooks = [[S.me, `${fi(myFam())} Nous`], ["tous", "👨‍🍳 Tous ensemble"], ...fams().filter((f) => f.id !== S.me).map((f) => [f.id, `${fi(f)} ${f.name}`])];
  sheet(`<h2 class="text-2xl font-black">🍝 Proposer un menu</h2><p class="text-sm text-slate-500">Les autres votent, le menu gagnant va dans le planning.</p>
  <form onsubmit="APP.saveMenu(event)" class="mt-4 space-y-3">
    <div class="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1">${Object.entries(MSLOTS).map(([k, v]) => `<button type="button" onclick="APP.closeSheet();APP.proposeMenu(null,'${k}')" class="rounded-xl py-2 text-sm font-black ${sl === k ? "bg-white shadow" : "text-slate-500"}">${v.i} ${v.l}</button>`).join("")}</div>
    <div><div class="mb-1.5 text-sm font-bold text-slate-600">Quel jour ?</div><div class="-mx-5 flex gap-1.5 overflow-x-auto px-5 no-scrollbar">${dinDays(sl).map((x) => `<label class="shrink-0 cursor-pointer"><input type="radio" name="date" value="${x}" ${x === S.menuDay ? "checked" : ""} class="peer hidden"><span class="block rounded-full bg-slate-100 px-3 py-2 text-sm font-bold capitalize peer-checked:bg-slate-900 peer-checked:text-white">${dayLabel(x)}</span></label>`).join("")}</div></div>
    <input name="title" required maxlength="80" placeholder="Le menu (ex : Barbecue merguez-brochettes)" class="w-full rounded-2xl bg-slate-100 px-4 py-3 text-lg font-bold outline-none">
    <div><div class="mb-1.5 text-sm font-bold text-slate-600">Où mange-t-on ?</div><div class="grid gap-1.5">${MTYPES.map(([k, l]) => `<label class="cursor-pointer"><input type="radio" name="type" value="${k}" ${k === (sl === "midi" && S.menuType !== "table" ? S.menuType || "table" : "table") ? "checked" : ""} class="peer hidden"><span class="block rounded-2xl bg-slate-100 px-3 py-2.5 text-sm font-bold peer-checked:bg-lime-500 peer-checked:text-white">${l}</span></label>`).join("")}</div></div>
    <div class="flex flex-wrap gap-1.5">${MENU_IDEAS[sl].map((t) => `<button type="button" onclick="this.form.title.value='${t.replace(/'/g, "\\'")}'" class="press rounded-full bg-orange-50 px-3 py-1.5 text-xs font-bold text-orange-700">${t}</button>`).join("")}</div>
    <textarea name="desc" rows="2" maxlength="300" placeholder="Détails (facultatif) : entrée, dessert, végétarien…" class="w-full rounded-2xl bg-slate-100 px-4 py-3 outline-none"></textarea>
    <div><div class="mb-1.5 text-sm font-bold text-slate-600">Qui cuisine ?</div><div class="flex flex-wrap gap-1.5">${cooks.map(([id, l], i) => `<label class="cursor-pointer"><input type="radio" name="cook" value="${id}" ${i === 0 ? "checked" : ""} class="peer hidden"><span class="block rounded-full bg-slate-100 px-3 py-2 text-sm font-bold peer-checked:bg-slate-900 peer-checked:text-white">${l}</span></label>`).join("")}</div></div>
    <button class="press w-full rounded-2xl bg-orange-500 py-4 text-lg font-black text-white shadow-lg shadow-orange-500/30">📣 Proposer et faire voter</button></form>`);
}
async function saveMenu(e) {
  e.preventDefault(); const f = e.target, d = (f.querySelector("[name=date]:checked") || {}).value || menuDay();
  const sl = menuSlot(), type = (f.querySelector("[name=type]:checked") || {}).value || "table";
  const m = { id: uid(), date: d, slot: sl, type, title: f.title.value.trim().replace(/^\p{Extended_Pictographic}\s*/u, "") || f.title.value.trim(), desc: f.desc.value.trim(), cook: (f.querySelector("[name=cook]:checked") || {}).value || S.me, by: S.me, who: meWho(), items: [], createdAt: Date.now() };
  closeSheet(); S.menuDay = d; await save("menus", m, true);
  if (!isKid()) save("votes", { id: `${m.id}__${S.me}`, activityId: m.id, familyId: S.me, value: 1 }, true);
  notify(`${type === "picnic" ? "🧺" : MSLOTS[sl].i} ${myFam().name} propose un ${type === "picnic" ? "pique-nique" : "menu"}`, `${m.title} pour ${dayLabel(d, true)} ${sl} — viens voter !`);
  toast("🍝 Menu proposé ! Prépare la liste de courses"); openMenu(m.id);
}
function dinToggle(d, pid, sl = "soir") { vibrate(); const p = person(pid); save("dinnerin", { id: dinId(d, pid, sl), date: d, slot: sl, person: pid, fam: p ? p.fam : S.me, in: !dinIn(d, pid, sl) }, true); }
function openMenu(id) {
  const m = S.data.menus.find((x) => x.id === id); if (!m) return;
  const sl = slotOf(m), c = dinCount(m.date, sl), v = votesOf(id), items = m.items || [], canEdit = !isKid();
  const g = menuGuests(m), ppl = g.a + g.k, por = portions(g), base = m.adults != null ? portions({ a: m.adults, k: m.kids || 0 }) : m.people || 0;
  const step = (k, n, l) => `<div class="flex items-center gap-1.5"><button onclick="APP.menuPpl('${id}','${k}',-1)" class="press grid h-9 w-9 place-items-center rounded-xl bg-white text-lg font-black shadow-sm">−</button><span class="min-w-[2rem] text-center text-xl font-black">${n}</span><button onclick="APP.menuPpl('${id}','${k}',1)" class="press grid h-9 w-9 place-items-center rounded-xl bg-white text-lg font-black shadow-sm">＋</button><span class="text-sm font-bold text-slate-600">${l}</span></div>`;
  sheet(`<div class="text-xs font-bold uppercase tracking-wide text-orange-600">${dayLabel(m.date, true)} · ${sl}${m.type === "picnic" ? " · 🧺 pique-nique" : ""}</div><h2 class="text-2xl font-black leading-tight">${esc(m.title)}</h2>
    ${m.desc ? `<p class="mt-1 text-sm text-slate-600">${esc(m.desc)}</p>` : ""}<p class="mt-1 text-xs text-slate-500">${m.cook ? "Aux fourneaux : " + cookTxt(m.cook) + " · " : ""}proposé par ${esc(fam(m.by).name)}</p>
    <div class="mt-3 grid grid-cols-2 gap-2"><button onclick="APP.vote('${id}',1);APP.openMenu('${id}')" class="press rounded-2xl py-3 font-black ${v.mine > 0 ? "bg-emerald-500 text-white" : "bg-emerald-50 text-emerald-700"}">👍 ${v.up}</button><button onclick="APP.vote('${id}',-1);APP.openMenu('${id}')" class="press rounded-2xl py-3 font-black ${v.mine < 0 ? "bg-rose-500 text-white" : "bg-rose-50 text-rose-600"}">👎 ${v.down}</button></div>
    ${(m.by === S.me || isAdminMode()) ? `<button onclick="APP.menuChoose('${id}')" class="press mt-2 w-full rounded-2xl ${m.chosen ? "bg-emerald-100 text-emerald-800" : "bg-slate-900 text-white"} py-3 text-sm font-black">${m.chosen ? `✅ Menu retenu pour ${MSLOTS[sl].ce} (toucher pour annuler)` : `✅ Valider ce menu pour ${MSLOTS[sl].ce}`}</button>` : ""}
    <div class="mt-4 rounded-3xl bg-slate-50 p-3">
      <div class="flex items-center justify-between"><div class="font-black">🛒 Liste de courses</div><div class="text-xs text-slate-500">👥 ${c.total} présents ${MSLOTS[sl].ce}</div></div>
      <div class="mt-2 grid gap-1.5">${step("a", g.a, `adulte${g.a > 1 ? "s" : ""}`)}${step("k", g.k, `enfant${g.k > 1 ? "s" : ""} <span class="text-[11px] font-normal text-slate-400">(½ portion)</span>`)}</div>
      ${g.a !== c.adults || g.k !== c.kids ? `<button onclick="APP.menuPpl('${id}','reset',0)" class="mt-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-sky-700 shadow-sm">↺ Reprendre les présents : ${c.adults} adultes · ${c.kids} enfants</button>` : ""}
      ${canEdit ? `<button onclick="APP.menuAI('${id}')" id="menuAiBtn" class="press mt-3 w-full rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-500 py-3 font-black text-white shadow">🤖 ${items.length ? "Refaire la liste avec l'IA" : "Pré-remplir avec l'IA"} : ${g.a} adulte${g.a > 1 ? "s" : ""} + ${g.k} enfant${g.k > 1 ? "s" : ""}</button>` : ""}
      ${items.length && base && Math.abs(base - por) > 0.01 && canEdit ? `<button onclick="APP.menuScale('${id}')" class="press mt-2 w-full rounded-2xl bg-sky-100 py-2.5 text-sm font-black text-sky-800">↺ Adapter les quantités à ${g.a} adultes + ${g.k} enfants</button>` : ""}
      ${items.length && m.adults != null ? `<p class="mt-2 text-[11px] text-slate-500">Liste calculée pour ${m.adults} adulte${m.adults > 1 ? "s" : ""} + ${m.kids || 0} enfant${(m.kids || 0) > 1 ? "s" : ""}.</p>` : ""}
      ${m.tip ? `<p class="mt-2 rounded-xl bg-white p-2 text-xs text-slate-600">💡 ${esc(m.tip)}</p>` : ""}
      <div class="mt-3 space-y-1.5">${items.map((x, i) => `<div class="flex items-center gap-1.5 rounded-2xl bg-white p-1.5 shadow-sm">
        <input ${canEdit ? "" : "disabled"} value="${esc(x.n)}" onchange="APP.menuItem('${id}',${i},'n',this.value)" class="min-w-0 flex-1 rounded-xl px-2 py-1.5 text-sm font-bold outline-none focus:bg-slate-50">
        <input ${canEdit ? "" : "disabled"} value="${x.q || ""}" inputmode="decimal" onchange="APP.menuItem('${id}',${i},'q',this.value)" class="w-14 rounded-xl bg-slate-50 px-1.5 py-1.5 text-right text-sm font-black outline-none">
        <input ${canEdit ? "" : "disabled"} value="${esc(x.u || "")}" onchange="APP.menuItem('${id}',${i},'u',this.value)" class="w-16 rounded-xl bg-slate-50 px-1.5 py-1.5 text-xs outline-none">
        ${canEdit ? `<button onclick="APP.menuItem('${id}',${i},'del')" class="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-slate-400">✕</button>` : ""}</div>`).join("") || `<p class="rounded-2xl bg-white p-3 text-center text-sm text-slate-500">Liste vide : utilise l'IA ou ajoute des articles.</p>`}</div>
      ${canEdit ? `<form onsubmit="event.preventDefault();APP.menuItem('${id}',-1,'add',this.n.value);this.reset()" class="mt-2 flex gap-1.5"><input name="n" placeholder="＋ Ajouter un article" class="min-w-0 flex-1 rounded-2xl bg-white px-3 py-2.5 text-sm outline-none shadow-sm"><button class="rounded-2xl bg-slate-900 px-4 text-sm font-bold text-white">OK</button></form>` : ""}
      ${items.length && canEdit ? `<button onclick="APP.menuSend('${id}')" class="press mt-3 w-full rounded-2xl ${m.sent ? "bg-emerald-100 text-emerald-800" : "bg-emerald-600 text-white"} py-3.5 font-black">${m.sent ? "✓ Déjà dans les courses (renvoyer ?)" : `🛒 Mettre les ${items.length} articles dans la liste du ${esc(dayLabel(m.date))}`}</button>` : ""}
      ${m.sent ? `<button onclick="APP.closeSheet();APP.shopDay('${m.date}')" class="press mt-2 w-full rounded-2xl bg-white py-2.5 text-sm font-bold text-slate-700 shadow-sm">📋 Voir la liste de courses du ${esc(dayLabel(m.date))}</button>` : ""}
    </div>
    ${(m.by === S.me || isAdminMode()) ? `<button onclick="APP.menuDel('${id}')" class="mt-3 w-full py-2 text-sm font-bold text-rose-600">Supprimer ce menu</button>` : ""}`);
}
const menuGet = (id) => S.data.menus.find((x) => x.id === id);
// Convives du menu : adultes et enfants comptés à part (un enfant = une demi-portion)
const portions = (g) => g.a + g.k * 0.5;
function menuGuests(m) {
  if (S.menuPpl && S.menuPpl.id === m.id) return { a: S.menuPpl.a, k: S.menuPpl.k };
  if (m.adults != null) return { a: m.adults, k: m.kids || 0 };
  const c = dinCount(m.date, slotOf(m)); return { a: c.adults, k: c.kids };
}
function menuPpl(id, k, dlt) {
  const m = menuGet(id), c = dinCount(m.date, slotOf(m)), g = menuGuests(m);
  if (k === "reset") S.menuPpl = { id, a: c.adults, k: c.kids };
  else { g[k] = Math.max(k === "a" ? (g.k ? 0 : 1) : 0, g[k] + dlt); if (g.a + g.k < 1) g.a = 1; S.menuPpl = { id, ...g }; }
  openMenu(id);
}
async function menuAI(id) {
  const m = menuGet(id), g = menuGuests(m), adults = g.a, kids = g.k, n = adults + kids;
  const b = $("#menuAiBtn"); if (b) { b.disabled = true; b.textContent = "🤖 L'IA prépare la liste…"; }
  try {
    const r = await api("POST", { title: m.title, desc: m.desc, adults, kids, slot: slotOf(m), type: m.type || "table" }, "", "/api/menu-list");
    await save("menus", { ...menuGet(id), items: r.items, tip: r.tip || "", people: n, adults, kids, sent: false }, true); S.menuPpl = null;
    toast(`🤖 ${r.items.length} articles pour ${adults} adultes + ${kids} enfants (modifiables)`);
  } catch (e) { toast("⚠️ L'IA n'a pas répondu, réessaie dans un instant"); }
  openMenu(id);
}
function menuScale(id) {
  const m = menuGet(id), g = menuGuests(m), base = m.adults != null ? portions({ a: m.adults, k: m.kids || 0 }) : m.people || portions(g), f = portions(g) / (base || 1), nice = (q) => (q >= 10 ? Math.round(q) : Math.round(q * 2) / 2) || q;
  save("menus", { ...m, people: g.a + g.k, adults: g.a, kids: g.k, items: (m.items || []).map((x) => ({ ...x, q: x.q ? nice(x.q * f) : x.q })), sent: false }, true); S.menuPpl = null;
  toast(`↺ Quantités adaptées : ${g.a} adultes + ${g.k} enfants`); openMenu(id);
}
function menuItem(id, i, k, val) {
  const m = menuGet(id), items = [...(m.items || [])];
  if (k === "del") items.splice(i, 1);
  else if (k === "add") { if (!String(val).trim()) return; items.push({ n: String(val).trim(), q: "", u: "" }); }
  else items[i] = { ...items[i], [k]: k === "q" ? Number(String(val).replace(",", ".")) || "" : String(val).trim() };
  const g = menuGuests(m); save("menus", { ...m, items, sent: false, adults: m.adults ?? g.a, kids: m.kids ?? g.k, people: m.people || g.a + g.k }, true);
  if (k === "del" || k === "add") openMenu(id);
}
function menuSend(id) {
  const m = menuGet(id), when = `${dayLabel(m.date)} ${slotOf(m)}`;
  (m.items || []).forEach((x) => { const cat = findCat(x.n), text = x.n.charAt(0).toUpperCase() + x.n.slice(1), spec = `${x.q ? x.q + " " + (x.u || "") + " · " : ""}${m.title} (${slotOf(m)})`.trim();
    const ex = S.data.shopping.find((y) => !y.done && y.date === m.date && normTxt(y.text) === normTxt(text));
    if (ex) save("shopping", { ...ex, spec: ex.spec && !ex.spec.includes(m.title) ? ex.spec + " + " + spec : spec }, true);
    else save("shopping", { id: uid(), text, emoji: cat.emoji, cat: cat.cat, spec, date: m.date, done: false, by: S.me, createdAt: Date.now() }, true); });
  save("menus", { ...m, sent: true }, true); toast(`🛒 ${(m.items || []).length} articles dans la liste du ${when}`); openMenu(id);
}
function menuChoose(id) { const m = menuGet(id), on = !m.chosen; S.data.menus.filter((x) => x.date === m.date && slotOf(x) === slotOf(m) && x.chosen && x.id !== id).forEach((x) => save("menus", { ...x, chosen: false }, true)); save("menus", { ...m, chosen: on }, true); if (on) notify(`${m.type === "picnic" ? "🧺" : "🍽️"} Menu de ${dayLabel(m.date, true)} ${slotOf(m)}`, `${m.title} est retenu !`); openMenu(id); }
async function menuDel(id) { if (!confirm("Supprimer ce menu ?")) return; closeSheet(); await remove("menus", id); }
// Carte « menu du soir » sur l'accueil
function menuHomeCard() {
  const t = localDate(), me = meWho();
  if (DAYS.slice(0, -1).includes(t)) {
    const sl = new Date().getHours() < 14 && dinDays("midi").includes(t) ? "midi" : "soir", rows = ["midi", "soir"].filter((x) => dinDays(x).includes(t));
    const on = dinIn(t, me, sl);
    return `<div class="rounded-3xl bg-white p-4 shadow-sm"><button onclick="APP.menuSlot('${sl}', true)" class="block w-full text-left"><div class="mb-1 text-xs font-bold uppercase text-orange-600">🍽️ Repas d'aujourd'hui</div>
      ${rows.map((x) => { const w = menuWin(t, x), n = menusOf(t, x).length; return `<div class="flex items-center gap-2 py-1"><span class="w-14 text-sm font-black text-slate-500">${MSLOTS[x].i} ${MSLOTS[x].l}</span><span class="min-w-0 flex-1 truncate font-bold">${w ? (w.type === "picnic" ? "🧺 " : "") + esc(w.title) : n ? `🗳️ ${n} à voter` : `<span class="text-slate-400">pas encore de menu</span>`}</span><span class="text-xs text-slate-500">👥 ${dinCount(t, x).total}</span></div>`; }).join("")}</button>
      ${person(me) ? `<button onclick="APP.dinToggle('${t}','${me}','${sl}')" class="press mt-2 w-full rounded-2xl ${on ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-600"} py-2.5 text-sm font-black">${on ? `✅ Je mange avec vous ${MSLOTS[sl].ce}` : `❌ Absent ${MSLOTS[sl].ce} (toucher si présent)`}</button>` : ""}</div>`;
  }
  const n = S.data.menus.length, toV = isKid() ? 0 : S.data.menus.filter((m) => !votesOf(m.id).mine).length;
  return `<button onclick="APP.go('more','meals')" class="press flex w-full items-center gap-3 rounded-3xl bg-white p-4 text-left shadow-sm"><span class="text-3xl">🍝</span><span class="min-w-0 flex-1"><span class="block font-black">Repas : midi et soir</span><span class="text-sm text-slate-500">${n ? `${n} menu${n > 1 ? "s" : ""} proposé${n > 1 ? "s" : ""}${toV ? ` · <b class="text-orange-600">${toV} à voter</b>` : ""}` : "Propose ce qu'on mange (ou un pique-nique), les autres votent"}</span></span><span class="text-slate-300">›</span></button>`;
}

// ---------- Repas (ancienne version) ----------
const MEAL_SLOTS = [{ id: "midi", label: "Midi", icon: "🥗" }, { id: "soir", label: "Soir", icon: "🍝" }];
const mealDays = () => DAYS.slice(0, -1);
const mealSlotOk = (i, s) => !(i === 0 && s === "midi");
const mealOf = (d, s) => S.data.meals.find((m) => m.id === `${d}__${s}`);
function cookLabel(c) { if (!c) return null; if (c === "resto") return "🍽️ Restaurant"; if (c === "chacun") return "🧺 Chacun pour soi"; if (c === "tous") return "👨‍🍳 Tous ensemble"; const f = fam(c); return `${fi(f)} ${esc(f.name)}`; }
function viewMealsOld() {
  const empty = mealDays().reduce((n, d, i) => n + MEAL_SLOTS.filter((s) => mealSlotOk(i, s.id) && !mealOf(d, s.id)?.cook).length, 0);
  return `${back("Repas", "Qui cuisine, et quoi ?")}
  ${empty ? `<button onclick="APP.autoMeals()" class="press mb-4 w-full rounded-2xl bg-orange-50 py-3 text-sm font-bold text-orange-700">🎲 Répartir les soirs automatiquement entre les familles</button>` : ""}
  <div class="space-y-3">${mealDays().map((d, i) => card(`<div class="mb-2 font-black capitalize">${dayLabel(d, true)}</div>
    ${MEAL_SLOTS.filter((s) => mealSlotOk(i, s.id)).map((s) => { const m = mealOf(d, s.id); return `<button onclick="APP.editMeal('${d}','${s.id}')" class="press mb-1.5 flex w-full items-center gap-3 rounded-2xl bg-slate-50 p-3 text-left">
      <span class="text-2xl">${s.icon}</span><span class="min-w-0 flex-1"><span class="block text-xs font-bold text-slate-400">${s.label}</span>
      <span class="block truncate font-bold ${m?.cook ? "" : "text-orange-600"}">${m?.cook ? cookLabel(m.cook) : "Qui cuisine ? ＋"}</span>${m?.menu ? `<span class="block truncate text-sm text-slate-500">${esc(m.menu)}</span>` : ""}</span><span class="text-slate-300">›</span></button>`; }).join("")}`)).join("")}</div>`;
}
function editMeal(d, slot) {
  const m = mealOf(d, slot) || {};
  const opts = [...fams().map((f) => [f.id, `${fi(f)} ${f.name}`]), ["tous", "👨‍🍳 Tous"], ["resto", "🍽️ Resto"], ["chacun", "🧺 Chacun"]];
  sheet(`<h2 class="text-xl font-black capitalize">${dayLabel(d, true)} · ${MEAL_SLOTS.find((s) => s.id === slot).label}</h2>
  <form onsubmit="APP.saveMeal(event,'${d}','${slot}')" class="mt-4 space-y-4">
    <div><div class="mb-2 text-sm font-bold text-slate-600">Qui cuisine ?</div><div class="flex flex-wrap gap-2">${opts.map(([id, l]) => `<label class="cursor-pointer"><input type="radio" name="cook" value="${id}" ${m.cook === id ? "checked" : ""} class="peer hidden"><span class="block rounded-full bg-slate-100 px-3 py-2 text-sm font-bold peer-checked:bg-slate-900 peer-checked:text-white">${esc(l)}</span></label>`).join("")}</div></div>
    ${field("menu", "🍽️ Au menu", m.menu, "Ex : Barbecue, salade grecque")}
    <label class="block"><span class="text-sm font-bold text-slate-600">🛒 Ingrédients à acheter</span><textarea name="ing" rows="2" placeholder="Un par ligne ou séparés par des virgules : ils iront dans la liste de courses" class="mt-1 w-full rounded-2xl bg-slate-100 px-4 py-3"></textarea></label>
    <button class="press w-full rounded-2xl bg-slate-900 py-4 font-bold text-white">Enregistrer</button>
    ${m.id ? `<button type="button" onclick="APP.closeSheet();APP.remove('meals','${m.id}')" class="w-full py-2 text-sm font-bold text-rose-600">Vider ce repas</button>` : ""}
  </form>`);
}
function saveMeal(e, d, slot) {
  e.preventDefault(); const f = e.target;
  const cook = (f.querySelector("[name=cook]:checked") || {}).value || "";
  const menu = f.menu.value.trim();
  const ing = f.ing.value.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);
  closeSheet();
  save("meals", { id: `${d}__${slot}`, date: d, slot, cook, menu, by: S.me });
  ing.forEach((t) => { const c = findCat(t); save("shopping", { id: uid(), text: t.charAt(0).toUpperCase() + t.slice(1), emoji: c.emoji, cat: c.cat, spec: menu ? `pour : ${menu}` : "", done: false, by: S.me, createdAt: Date.now() }, true); });
  if (ing.length) toast(`${ing.length} ingrédient${ing.length > 1 ? "s" : ""} ajouté${ing.length > 1 ? "s" : ""} aux courses 🛒`);
}
function autoMeals() {
  const fs = fams(); let k = 0;
  mealDays().forEach((d, i) => { if (!mealSlotOk(i, "soir")) return; const m = mealOf(d, "soir"); if (m?.cook) { k++; return; } save("meals", { ...(m || {}), id: `${d}__soir`, date: d, slot: "soir", cook: fs[k % fs.length].id, menu: m?.menu || "", by: S.me }, true); k++; });
  toast("Soirs répartis 🎲 (modifiables)");
}

// ---------- Tâches : chacun s'annonce, on peut être plusieurs sur une tâche ----------
const CHORES = [
  { id: "petitdej-prep", label: "Préparer le petit-déjeuner", icon: "🥐" },
  { id: "petitdej-range", label: "Ranger le petit-déjeuner", icon: "☕" },
  { id: "vaisselle-midi", label: "Vaisselle de midi", icon: "🍽️" },
  { id: "vaisselle-soir", label: "Vaisselle du soir", icon: "🧽" },
  { id: "table", label: "Mettre & débarrasser la table", icon: "🍴" },
  { id: "poubelles", label: "Poubelles & tri", icon: "🗑️" },
  { id: "piscine", label: "Terrasse & piscine rangées", icon: "🏊" },
];
const choreDays = () => DAYS.slice(1, -1);
const people = () => fams().flatMap((f) => (f.members || []).map((m) => ({ ...m, fam: f.id })));
const person = (pid) => people().find((p) => p.id === pid);
const choreEligible = () => people().filter((p) => { const a = ageAt(p.birth); return a == null ? true : a >= 6; });
const choreRec = (d, c) => S.data.chores.find((x) => x.id === `${d}__${c}`);
const chorePeople = (d, c) => {
  const pre = `${d}__${c}__`, o = choreRec(d, c), legacy = o ? o.people || (o.person ? [o.person] : []) : [];
  const own = S.data.chores.filter((x) => x.id.startsWith(pre) && x.pid).sort((a, b) => (a.at || 0) - (b.at || 0)).map((x) => x.pid);
  return [...new Set([...legacy.filter((p) => !(o.out || []).includes(p)), ...own])].filter((pid) => person(pid));
};
const choreWho = (d, c) => chorePeople(d, c)[0] || null;
const choreDone = (d, c) => !!choreRec(d, c)?.done;
const meP = () => (S.mePerson && S.mePerson !== "skip" && person(S.mePerson) ? S.mePerson : null);
const isMine = (pid) => (meP() ? pid === meP() : person(pid)?.fam === S.me);
const choreMine = (d, c) => chorePeople(d, c).some(isMine);
const personChip = (pid, rm) => { const p = person(pid); if (!p) return ""; const f = fam(p.fam), me = pid === meP();
  return `<span class="inline-flex items-center gap-1 rounded-full py-1 pl-2 ${rm ? "pr-1" : "pr-2.5"} text-[12px] font-bold ${me ? "bg-orange-500 text-white" : ""}" ${me ? "" : `style="background:${f.color}22;color:${f.color}"`}>${fi(f)} ${esc(p.name)}${me ? " (moi)" : ""}${rm ? `<button onclick="event.stopPropagation();APP.choreToggle(${rm})" class="ml-0.5 grid h-5 w-5 place-items-center rounded-full ${me ? "bg-white/25" : "bg-black/10"} text-[11px]">✕</button>` : ""}</span>`; };
function choreSet(d, c, extra) { const id = `${d}__${c}`, o = choreRec(d, c) || { id }; save("chores", { ...o, ...extra }, true); }
// Ajouter / retirer quelqu'un (moi par défaut)
function choreToggle(d, c, pid) {
  pid = pid || meP(); if (!pid) return choreSheet(d, c);
  vibrate(); const cur = chorePeople(d, c), on = cur.includes(pid), p = person(pid), rid = `${d}__${c}__${pid}`, o = choreRec(d, c);
  if (on) {
    if (S.data.chores.some((x) => x.id === rid)) remove("chores", rid);
    if (o && (o.people || []).concat(o.person || []).includes(pid)) choreSet(d, c, { out: [...new Set([...(o.out || []), pid])] }); // ancien format
    if (cur.length === 1 && o && o.done) choreSet(d, c, { done: false });
  } else {
    save("chores", { id: rid, d, c, pid, fam: p.fam, by: meWho(), at: Date.now() }, true);
    if (o && (o.out || []).includes(pid)) choreSet(d, c, { out: o.out.filter((x) => x !== pid) });
  }
  toast(on ? `${p.name} retiré${p.type === "enfant" ? "" : ""} de la tâche` : pid === meP() ? "🙋 C'est noté, merci !" : `➕ ${p.name} ajouté${p.type === "enfant" ? "" : ""}`);
  if ($("#modal").innerHTML && S.choreOpen && S.choreOpen[0] === d && S.choreOpen[1] === c) choreSheet(d, c, true);
}
function toggleChore(d, c) { vibrate(); if (!chorePeople(d, c).length) return toast("Inscris d'abord quelqu'un sur cette tâche"); const o = choreRec(d, c) || {}; choreSet(d, c, { done: !o.done, doneBy: meWho() }); if (!o.done) toast("✅ Bravo, merci !"); }
const chorePerDay = (d) => { const t = CHORES.length, miss = CHORES.filter((c) => !chorePeople(d, c.id).length).length, nobody = CHORES.filter((c) => !chorePeople(d, c.id).length).length, dn = CHORES.filter((c) => choreDone(d, c.id)).length; return { t, free: miss, nobody, done: dn }; };
function viewChores() {
  const today = localDate();
  if (!people().length) return `${back("Tâches", "Chacun donne un coup de main")}${card(`<div class="py-6 text-center"><div class="text-4xl">👨‍👩‍👧‍👦</div><p class="mt-2 font-bold">Ajoutez d'abord les membres des familles</p><div class="mt-4">${btn("Les familles", "APP.go('more','fams')")}</div></div>`)}`;
  const day = S.choreDay || (choreDays().includes(today) ? today : choreDays()[0]), mode = S.choreMode || "day";
  const myAll = choreDays().flatMap((d) => CHORES.filter((c) => choreMine(d, c.id)).map((c) => ({ d, c })));
  const missAll = choreDays().reduce((n, d) => n + chorePerDay(d).free, 0);
  const seg = (id, l) => `<button onclick="APP.choreMode('${id}')" class="press rounded-xl py-2.5 text-sm font-black ${mode === id ? "bg-white shadow" : "text-slate-500"}">${l}</button>`;
  const head = `${back("Tâches", missAll ? `${missAll} tâche${missAll > 1 ? "s" : ""} sans personne cette semaine` : "Chaque tâche a son équipe 🙌")}
  <div class="-mt-2 mb-3 grid grid-cols-2 gap-1 rounded-2xl bg-slate-200/70 p-1">${seg("day", "📋 Par jour")}${seg("mine", `🙋 ${meP() ? "Mes tâches" : "Ma famille"} · ${myAll.length}`)}</div>`;
  if (mode === "mine") {
    const byDay = choreDays().map((d) => [d, myAll.filter((x) => x.d === d)]).filter(([, l]) => l.length);
    return `${head}
    ${byDay.length ? byDay.map(([d, l]) => `<div class="mb-3"><div class="mb-1.5 flex items-center justify-between px-1"><div class="font-black capitalize">${dayLabel(d, true)}${d === today ? ` <span class="rounded-full bg-orange-500 px-2 py-0.5 text-[10px] text-white">aujourd'hui</span>` : ""}</div><div class="text-xs font-bold text-slate-400">${l.filter((x) => choreDone(d, x.c.id)).length}/${l.length} faite${l.length > 1 ? "s" : ""}</div></div>
      <div class="space-y-2">${l.map(({ c }) => choreCard(d, c)).join("")}</div></div>`).join("")
      : card(`<div class="py-6 text-center"><div class="text-5xl">🙋</div><p class="mt-2 font-bold">Tu n'es inscrit sur aucune tâche</p><p class="text-sm text-slate-500">Choisis un jour et touche « 🙋 Je m'annonce ».</p></div>`)}
    ${missAll ? `<button onclick="APP.choreMode('day')" class="press mt-1 w-full rounded-2xl bg-orange-500 py-3.5 font-black text-white shadow">🙋 Voir les tâches sans personne</button>` : ""}`;
  }
  const st = chorePerDay(day), pct = Math.round((st.done / st.t) * 100);
  const counts = {}; choreDays().forEach((d) => CHORES.forEach((c) => chorePeople(d, c.id).forEach((p) => { counts[p] = (counts[p] || 0) + 1; })));
  const el = choreEligible(), mx = Math.max(1, ...el.map((p) => counts[p.id] || 0)), minC = Math.min(...el.map((p) => counts[p.id] || 0));
  setTimeout(() => { const t = document.querySelector("[data-choreon]"); t && t.scrollIntoView({ inline: "center", block: "nearest" }); }, 50);
  return `${head}
  <div class="-mx-4 mb-3 flex gap-2 overflow-x-auto px-4 pb-1 no-scrollbar">${choreDays().map((d) => { const x = chorePerDay(d), on = d === day; return `<button ${on ? "data-choreon" : ""} onclick="APP.choreDay('${d}')" class="press shrink-0 rounded-2xl px-3 py-2 text-center ${on ? "bg-slate-900 text-white shadow" : "bg-white shadow-sm"}"><div class="text-xs font-black capitalize">${dayLabel(d)}${d === today ? " •" : ""}</div><div class="text-[10px] font-bold ${on ? "text-white/70" : x.free ? "text-orange-600" : "text-emerald-600"}">${x.done === x.t ? "✓ tout fait" : x.free ? `${x.free} sans personne` : "✓ couvert"}</div></button>`; }).join("")}</div>
  <div class="mb-3 rounded-3xl bg-white p-4 shadow-sm">
    <div class="flex items-baseline justify-between"><div class="text-lg font-black capitalize">${dayLabel(day, true)}</div><div class="text-xs font-bold text-slate-500">${st.done}/${st.t} faites</div></div>
    <div class="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div class="h-2 rounded-full bg-emerald-500 transition-all" style="width:${pct}%"></div></div>
    <div class="mt-2 text-sm font-bold ${st.free ? "text-orange-700" : "text-emerald-700"}">${st.free ? `🙋 ${st.free} tâche${st.free > 1 ? "s" : ""} sans personne` : "🙌 Toutes les tâches ont leur équipe"}</div>
  </div>
  <div class="space-y-2">${CHORES.map((c) => choreCard(day, c)).join("")}</div>
  <div class="mt-4 rounded-3xl bg-white p-4 shadow-sm"><div class="mb-2 font-black">⚖️ Qui en fait combien cette semaine</div>
    <div class="space-y-1.5">${el.map((p) => [p, counts[p.id] || 0]).sort((a, b) => b[1] - a[1]).map(([p, n]) => `<div class="flex items-center gap-2 text-sm"><span class="w-28 shrink-0 truncate font-bold">${fi(fam(p.fam))} ${esc(p.name)}</span><span class="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100"><span class="block h-2.5 rounded-full ${n === minC ? "bg-orange-400" : "bg-sky-500"}" style="width:${Math.max(3, (n / mx) * 100)}%"></span></span><span class="w-6 text-right font-black">${n}</span></div>`).join("")}</div>
    <p class="mt-2 text-xs text-slate-500">En orange : ceux qui en ont le moins pour l'instant.</p></div>`;
}
function choreCard(d, c) {
  const ps = chorePeople(d, c.id), done = choreDone(d, c.id), mine = ps.includes(meP()) || (!meP() && choreMine(d, c.id)), miss = !ps.length;
  return `<div class="rounded-3xl bg-white p-3 shadow-sm ${done ? "opacity-70" : miss ? "ring-2 ring-orange-200" : ""}">
    <div class="flex items-center gap-3">
      <button onclick="APP.toggleChore('${d}','${c.id}')" class="press grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-2xl ${done ? "bg-emerald-500 text-white" : "bg-slate-100"}" aria-label="Fait">${done ? "✓" : c.icon}</button>
      <button onclick="APP.choreSheet('${d}','${c.id}')" class="min-w-0 flex-1 text-left"><div class="font-black leading-tight ${done ? "text-slate-400 line-through" : ""}">${c.label}</div>
        <div class="text-xs font-bold ${done ? "text-emerald-600" : miss ? "text-orange-600" : "text-emerald-600"}">${done ? "✓ Fait" : miss ? "Personne pour l'instant" : `✓ ${ps.length} inscrit${ps.length > 1 ? "s" : ""}`}</div></button>
      ${ps.length ? `<div class="flex shrink-0 -space-x-2">${ps.slice(0, 4).map((pid) => { const f = fam(person(pid).fam); return `<span class="grid h-8 w-8 place-items-center rounded-full border-2 border-white text-sm" style="background:${f.color}33">${fi(f)}</span>`; }).join("")}${ps.length > 4 ? `<span class="grid h-8 w-8 place-items-center rounded-full border-2 border-white bg-slate-200 text-[11px] font-black">+${ps.length - 4}</span>` : ""}</div>` : ""}
    </div>
    ${ps.length ? `<div class="mt-2 flex flex-wrap gap-1.5">${ps.map((pid) => personChip(pid, (isMine(pid) || person(pid)?.fam === S.me || isAdminMode()) ? `'${d}','${c.id}','${pid}'` : "")).join("")}</div>` : ""}
    <div class="mt-2 grid grid-cols-2 gap-2">
      ${meP() ? (mine && ps.includes(meP()) ? `<button onclick="APP.choreToggle('${d}','${c.id}')" class="press rounded-2xl bg-emerald-50 py-2.5 text-sm font-black text-emerald-700">✓ Inscrit · me retirer</button>` : `<button onclick="APP.choreToggle('${d}','${c.id}')" class="press rounded-2xl bg-orange-500 py-2.5 text-sm font-black text-white shadow">🙋 Je m'annonce</button>`) : `<button onclick="APP.choreSheet('${d}','${c.id}')" class="press rounded-2xl bg-orange-500 py-2.5 text-sm font-black text-white">🙋 Inscrire quelqu'un</button>`}
      <button onclick="APP.choreSheet('${d}','${c.id}')" class="press rounded-2xl bg-slate-100 py-2.5 text-sm font-bold text-slate-700">＋ Ajouter</button>
    </div></div>`;
}
function choreFam(d, c) {
  const cur = chorePeople(d, c), mine = people().filter((p) => p.fam === S.me && !cur.includes(p.id) && (ageAt(p.birth) == null || ageAt(p.birth) >= 6));
  if (!mine.length) return toast("Toute ta famille est déjà inscrite");
  mine.forEach((p) => save("chores", { id: `${d}__${c}__${p.id}`, d, c, pid: p.id, fam: p.fam, by: meWho(), at: Date.now() }, true));
  vibrate(); toast(`👨‍👩‍👧 ${mine.length} personne${mine.length > 1 ? "s" : ""} de ta famille ajoutée${mine.length > 1 ? "s" : ""}`);
  if ($("#modal").innerHTML && S.choreOpen) choreSheet(d, c, true);
}
function choreSheet(d, c, keep) {
  const sc = keep && $("#modal .overflow-y-auto") ? $("#modal .overflow-y-auto").scrollTop : 0;
  S.choreOpen = [d, c];
  const ch = CHORES.find((x) => x.id === c), ps = chorePeople(d, c), done = choreDone(d, c), me = meP();
  const myFamFirst = [...fams().filter((f) => f.id === S.me), ...fams().filter((f) => f.id !== S.me)].filter((f) => (f.members || []).length);
  sheet(`<div class="text-center"><div class="text-5xl">${ch.icon}</div><h2 class="mt-1 text-xl font-black">${ch.label}</h2><p class="text-sm text-slate-500"><span class="capitalize">${dayLabel(d, true)}</span> · autant de monde que vous voulez</p></div>
    <div class="mt-3 rounded-2xl bg-slate-50 p-3"><div class="mb-1.5 text-xs font-black uppercase tracking-wide text-slate-500">Inscrits (${ps.length})</div>
      ${ps.length ? `<div class="flex flex-wrap gap-1.5">${ps.map((pid) => personChip(pid, `'${d}','${c}','${pid}'`)).join("")}</div>` : `<p class="text-sm text-slate-400">Personne pour l'instant</p>`}</div>
    <div class="mt-3 grid ${me ? "grid-cols-2" : "grid-cols-1"} gap-2">${me ? `<button onclick="APP.choreToggle('${d}','${c}')" class="press rounded-2xl ${ps.includes(me) ? "bg-emerald-50 text-emerald-700" : "bg-orange-500 text-white"} py-3.5 text-sm font-black">${ps.includes(me) ? "✓ Inscrit · me retirer" : "🙋 Je m'annonce"}</button>` : ""}
      <button onclick="APP.choreFam('${d}','${c}')" class="press rounded-2xl bg-sky-100 py-3.5 text-sm font-black text-sky-800">👨‍👩‍👧 Toute ma famille</button></div>
    <div class="mt-4 text-xs font-black uppercase tracking-wider text-slate-400">Touche pour ajouter ou retirer</div>
    ${myFamFirst.map((f) => `<div class="mt-2 mb-1 text-[11px] font-bold text-slate-500">${fi(f)} ${esc(f.name)}</div><div class="flex flex-wrap gap-1.5">${f.members.map((m) => { const on = ps.includes(m.id); return `<button onclick="APP.choreToggle('${d}','${c}','${m.id}')" class="press rounded-full px-3 py-2 text-sm font-bold ${on ? "bg-slate-900 text-white" : "bg-slate-100"}">${on ? "✓ " : ""}${m.type === "enfant" ? "🧒" : "🧑"} ${esc(m.name)}</button>`; }).join("")}</div>`).join("")}
    ${ps.length ? `<button onclick="APP.closeSheet();APP.toggleChore('${d}','${c}')" class="press mt-4 w-full rounded-2xl ${done ? "bg-slate-100" : "bg-emerald-500 text-white"} py-3.5 font-black">${done ? "↺ Pas encore fait" : "✅ C'est fait"}</button>` : ""}
    <button onclick="APP.closeSheet()" class="mt-2 w-full rounded-2xl bg-slate-900 py-3.5 font-black text-white">Terminé</button>`);
  if (keep) { const m = $("#modal .overflow-y-auto"); if (m) { m.classList.remove("sheet-enter"); m.scrollTop = sc; } }
}
function myChoresToday() { const t = localDate(); if (!choreDays().includes(t)) return []; return CHORES.filter((c) => choreMine(t, c.id)).map((c) => ({ ...c, done: choreDone(t, c.id), day: t, who: choreWho(t, c.id) })); }

// ---------- Trajet aller ----------
function viewTrips() {
  const v = settings().villa;
  return `${back("Trajets", "Qui part quand, et d'où")}
  <a href="${dirUrl(v.lat, v.lon)}" target="_blank" class="press mb-4 block rounded-2xl bg-slate-900 py-3 text-center text-sm font-bold text-white">🧭 Itinéraire vers la villa</a>
  <div class="space-y-3">${fams().map((f) => { const t = S.data.trips.find((x) => x.id === f.id) || {}; return `<button onclick="APP.editTrip('${f.id}')" class="press block w-full rounded-3xl bg-white p-4 text-left shadow-sm" style="border-left:6px solid ${f.color}">
    <div class="flex items-center justify-between"><div class="font-black">${fi(f)} ${esc(f.name)}</div><span class="text-slate-300">✏️</span></div>
    ${t.departAt ? `<div class="mt-2 grid grid-cols-2 gap-2 text-sm">
      <div class="rounded-xl bg-slate-50 p-2"><div class="text-[11px] font-bold text-slate-400">DÉPART</div><div class="font-bold">${new Date(t.departAt).toLocaleString("fr-CH", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div><div class="truncate text-xs text-slate-500">${esc(t.from || "")}</div></div>
      <div class="rounded-xl bg-slate-50 p-2"><div class="text-[11px] font-bold text-slate-400">ARRIVÉE PRÉVUE</div><div class="font-bold">${esc(t.eta || "—")}</div><div class="text-xs text-slate-500">${t.seats ? `🪑 ${t.seats} place${t.seats > 1 ? "s" : ""} libre${t.seats > 1 ? "s" : ""}` : "Voiture pleine"}</div></div></div>
      ${t.notes ? `<div class="mt-2 text-sm text-slate-600">${esc(t.notes)}</div>` : ""}` : `<div class="mt-1 text-sm font-semibold text-orange-600">Ajouter le départ ＋</div>`}</button>`; }).join("")}</div>`;
}
function editTrip(fid) {
  const t = S.data.trips.find((x) => x.id === fid) || {};
  sheet(`<h2 class="text-xl font-black">${fi(fam(fid))} Trajet ${esc(fam(fid).name)}</h2>
  <form onsubmit="APP.saveTrip(event,'${fid}')" class="mt-4 space-y-3">
    <label class="block"><span class="text-sm font-bold text-slate-600">Départ</span><input type="datetime-local" name="departAt" value="${esc(t.departAt || "2027-08-07T07:00")}" class="mt-1 w-full rounded-2xl bg-slate-100 px-4 py-3"></label>
    ${field("from", "Depuis", t.from, "Ex : Lausanne")}
    ${field("eta", "Arrivée prévue", t.eta, "Ex : 17h30")}
    <label class="block"><span class="text-sm font-bold text-slate-600">Places libres dans la voiture</span><input type="number" inputmode="numeric" min="0" name="seats" value="${Number(t.seats) || 0}" class="mt-1 w-full rounded-2xl bg-slate-100 px-4 py-3"></label>
    ${field("notes", "Infos", t.notes, "Ex : pause à Chamonix, on peut prendre des bagages")}
    <button class="press w-full rounded-2xl bg-slate-900 py-4 font-bold text-white">Enregistrer</button></form>`);
}
function saveTrip(e, fid) { e.preventDefault(); const f = e.target; closeSheet(); save("trips", { id: fid, departAt: f.departAt.value, from: f.from.value.trim(), eta: f.eta.value.trim(), seats: Number(f.seats.value) || 0, notes: f.notes.value.trim() }); }

// ---------- Acomptes villa ----------
function villaCost() { const s = settings(); return { total: Number(s.villaPrice) || 18873, cur: s.villaCur || "CHF", mode: s.villaSplit || "familles" }; }
function shareOf(fid) {
  const { total, mode } = villaCost(), fs = fams();
  if (mode === "personnes") { const tot = fs.reduce((n, f) => n + (famSize(f) || 1), 0) || 1; return total * (famSize(fam(fid)) || 1) / tot; }
  return total / fs.length;
}
const paidBy = (fid) => S.data.payments.filter((p) => p.fam === fid).reduce((n, p) => n + Number(p.amount || 0), 0);
function viewPayments() {
  const { total, cur, mode } = villaCost();
  const paid = S.data.payments.reduce((n, p) => n + Number(p.amount || 0), 0);
  return `${back("Paiement villa", "Qui a payé sa part")}
  ${card(`<div class="flex items-end justify-between"><div><div class="text-xs font-bold uppercase tracking-wider text-slate-400">Payé</div><div class="text-3xl font-black">${fmtMoney(paid, cur)}${chfNote(paid, cur, "text-sm")}</div><div class="text-sm text-slate-500">sur ${fmtMoney(total, cur)}</div></div>
    <button onclick="APP.editVillaPrice()" class="rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold">⚙️ Prix</button></div>
    <div class="mt-3 h-3 overflow-hidden rounded-full bg-slate-100"><div class="h-full rounded-full bg-emerald-500" style="width:${Math.min(100, (paid / total) * 100)}%"></div></div>
    <div class="mt-1 text-xs text-slate-400">Partage ${mode === "personnes" ? "au nombre de personnes" : "égal entre familles"}</div>`)}
  <div class="mt-3 space-y-2">${fams().map((f) => { const due = shareOf(f.id), p = paidBy(f.id), rest = due - p; return `<div class="rounded-2xl bg-white p-3 shadow-sm">
    <div class="flex items-center justify-between">${famChip(f.id)}<span class="text-sm font-black ${rest <= 0.5 ? "text-emerald-600" : "text-slate-700"}">${rest <= 0.5 ? "✅ Payé" : `reste ${fmtMoney(rest, cur)}`}</span></div>
    <div class="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div class="h-full rounded-full ${rest <= 0.5 ? "bg-emerald-500" : "bg-orange-400"}" style="width:${Math.min(100, (p / due) * 100)}%"></div></div>
    <div class="mt-1 text-xs text-slate-400">${fmtMoney(p, cur)} / ${fmtMoney(due, cur)}</div></div>`; }).join("")}</div>
  <button onclick="APP.addPayment()" class="press mt-4 w-full rounded-2xl bg-orange-500 py-4 font-bold text-white">＋ Noter un paiement</button>
  ${S.data.payments.length ? card(`<div class="mb-1 font-black">Historique</div>${[...S.data.payments].sort((a, b) => (b.date || "").localeCompare(a.date || "")).map((p) => `<div class="flex items-center gap-2 border-t border-slate-100 py-2 text-sm first:border-0"><span class="flex-1">${famChip(p.fam, true)} <span class="text-slate-500">${esc(p.note || "")}</span></span><span class="font-bold">${fmtMoney(Number(p.amount), cur)}</span><button onclick="if(confirm('Supprimer ?'))APP.remove('payments','${p.id}')" class="px-1 text-slate-300">✕</button></div>`).join("")}`, "mt-4") : ""}`;
}
function addPayment() {
  const { cur } = villaCost();
  sheet(`<h2 class="text-xl font-black">Noter un paiement</h2><form onsubmit="APP.savePayment(event)" class="mt-4 space-y-3">
    <label class="block"><span class="text-sm font-bold text-slate-600">Famille</span><select name="fam" class="mt-1 w-full rounded-2xl bg-slate-100 px-4 py-3 font-semibold">${fams().map((f) => `<option value="${f.id}" ${f.id === S.me ? "selected" : ""}>${f.emoji} ${esc(f.name)}</option>`).join("")}</select></label>
    <label class="block"><span class="text-sm font-bold text-slate-600">Montant (${cur})</span><input name="amount" required inputmode="decimal" class="mt-1 w-full rounded-2xl bg-slate-100 px-4 py-3 text-2xl font-black"></label>
    ${field("note", "Note", "", "Ex : acompte 30 %, virement à Baptiste")}
    <button class="press w-full rounded-2xl bg-slate-900 py-4 font-bold text-white">Enregistrer</button></form>`);
}
function savePayment(e) { e.preventDefault(); const f = e.target; const amount = parseFloat(String(f.amount.value).replace(",", ".").replace(/[^\d.]/g, "")); if (!amount) return toast("Montant invalide"); closeSheet(); save("payments", { id: uid(), fam: f.fam.value, amount, note: f.note.value.trim(), date: localDate(), by: S.me }); }
function editVillaPrice() {
  const { total, cur, mode } = villaCost();
  sheet(`<h2 class="text-xl font-black">Prix de la villa</h2><form onsubmit="APP.saveVillaPrice(event)" class="mt-4 space-y-3">
    <div class="flex gap-2"><input name="total" inputmode="decimal" value="${total}" class="min-w-0 flex-1 rounded-2xl bg-slate-100 px-4 py-3 text-2xl font-black"><select name="cur" class="rounded-2xl bg-slate-100 px-3 font-bold">${["CHF", "EUR"].map((c) => `<option ${c === cur ? "selected" : ""}>${c}</option>`).join("")}</select></div>
    <div class="grid grid-cols-2 gap-2">${[["familles", "Égal / famille"], ["personnes", "Par personne"]].map(([m, l]) => `<label class="cursor-pointer"><input type="radio" name="mode" value="${m}" ${m === mode ? "checked" : ""} class="peer hidden"><span class="block rounded-2xl bg-slate-100 py-3 text-center text-sm font-bold peer-checked:bg-slate-900 peer-checked:text-white">${l}</span></label>`).join("")}</div>
    <button class="press w-full rounded-2xl bg-slate-900 py-4 font-bold text-white">Enregistrer</button></form>`);
}
async function saveVillaPrice(e) { e.preventDefault(); const f = e.target; const total = parseFloat(String(f.total.value).replace(/[^\d.]/g, "")) || 0, cur = f.cur.value, mode = f.mode.value; closeSheet(); const s = await freshSettings(); s.villaPrice = total; s.villaCur = cur; s.villaSplit = mode; save("settings", s); }

// ---------- Sondages ----------
function pollCard(p, compact) {
  const votes = S.data.pollvotes.filter((v) => v.pollId === p.id);
  const mine = votes.find((v) => v.fam === S.me);
  const tot = votes.length || 1;
  return `<div class="rounded-3xl bg-white p-4 shadow-sm">
    <div class="flex items-start justify-between gap-2"><div class="font-black leading-tight">📊 ${esc(p.question)}</div>${compact ? "" : `<button onclick="if(confirm('Supprimer ce sondage ?'))APP.delPoll('${p.id}')" class="text-slate-300">✕</button>`}</div>
    <div class="mt-3 space-y-2">${p.options.map((o, i) => { const vs = votes.filter((v) => v.choice === i); const pct = Math.round((vs.length / tot) * 100); return `<button onclick="APP.votePoll('${p.id}',${i})" class="press relative block w-full overflow-hidden rounded-2xl border-2 ${mine?.choice === i ? "border-orange-400" : "border-transparent"} bg-slate-100 px-3 py-2.5 text-left">
      <span class="absolute inset-y-0 left-0 bg-orange-200/70" style="width:${votes.length ? pct : 0}%"></span>
      <span class="relative flex items-center justify-between gap-2 text-sm font-bold"><span>${esc(o)}</span><span class="shrink-0 text-xs">${vs.map((v) => fi(fam(v.fam))).join("")} ${votes.length ? pct + "%" : ""}</span></span></button>`; }).join("")}</div>
    <div class="mt-2 text-xs text-slate-400">${votes.length}/${fams().length} familles ont répondu · par ${fi(fam(p.by))}</div></div>`;
}
function viewPolls() {
  const list = [...S.data.polls].sort((a, b) => b.createdAt - a.createdAt);
  return `${back("Sondages", "Une question rapide au groupe")}
  <button onclick="APP.newPoll()" class="press mb-4 w-full rounded-2xl bg-orange-500 py-4 font-bold text-white">＋ Nouveau sondage</button>
  <div class="space-y-3">${list.map((p) => pollCard(p)).join("") || card(`<p class="py-4 text-center text-slate-500">Aucun sondage. Exemple : « Pizza ou barbecue ce soir ? »</p>`)}</div>`;
}
function newPoll() {
  sheet(`<h2 class="text-xl font-black">Nouveau sondage</h2><form onsubmit="APP.savePoll(event)" class="mt-4 space-y-3">
    ${field("q", "Question *", "", "Ex : Pizza ou barbecue ce soir ?", true)}
    <label class="block"><span class="text-sm font-bold text-slate-600">Réponses (une par ligne)</span><textarea name="opts" rows="4" required class="mt-1 w-full rounded-2xl bg-slate-100 px-4 py-3">🍕 Pizza\n🔥 Barbecue</textarea></label>
    <button class="press w-full rounded-2xl bg-slate-900 py-4 font-bold text-white">Lancer le sondage</button></form>`);
}
function savePoll(e) { e.preventDefault(); const f = e.target; const options = f.opts.value.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 8); if (options.length < 2) return toast("Il faut au moins 2 réponses"); closeSheet(); const question = f.q.value.trim(); save("polls", { id: uid(), question, options, by: S.me, createdAt: Date.now() }); notify(`📊 Nouveau sondage de ${myFam().name}`, question); }
function votePoll(pid, i) { if (kidNo("Voter")) return; vibrate(); const id = `${pid}__${S.me}`; const cur = S.data.pollvotes.find((v) => v.id === id); if (cur && cur.choice === i) return remove("pollvotes", id); save("pollvotes", { id, pollId: pid, fam: S.me, choice: i }, true); }
function delPoll(pid) { remove("polls", pid); S.data.pollvotes.filter((v) => v.pollId === pid).forEach((v) => remove("pollvotes", v.id)); }

// ---------- Défis ----------
const DEFI_IDEAS = ["🤽 Plus beau plongeon", "🎯 Tournoi de pétanque", "🏖️ Plus beau château de sable", "🏓 Tournoi de ping-pong", "🎾 Tournoi de tennis", "🧠 Quiz du soir", "🍹 Meilleur cocktail sans alcool", "📸 Photo du jour", "🍳 Meilleur repas cuisiné", "🎤 Karaoké"];
function famPoints(fid) { return S.data.points.filter((p) => p.fam === fid).reduce((n, p) => n + Number(p.pts || 0), 0); }
function viewDefis() {
  const ranking = fams().map((f) => ({ f, pts: famPoints(f.id) })).sort((a, b) => b.pts - a.pts);
  const medals = ["🥇", "🥈", "🥉"];
  const used = new Set(S.data.challenges.map((c) => c.title));
  return `${back("Défis", "Le classement des familles")}
  ${card(ranking.map((r, i) => `<div class="flex items-center gap-3 border-t border-slate-100 py-2.5 first:border-0"><span class="w-8 text-center text-2xl">${r.pts > 0 && medals[i] ? medals[i] : `<span class="text-sm font-black text-slate-400">${i + 1}</span>`}</span><span class="flex-1">${famChip(r.f.id)}</span><span class="text-lg font-black">${r.pts} pts</span></div>`).join(""))}
  <div class="mb-2 mt-5 flex items-center justify-between"><div class="font-black">🏆 Les défis</div><button onclick="APP.newDefi()" class="rounded-full bg-orange-500 px-3 py-1.5 text-xs font-bold text-white">＋ Défi</button></div>
  <div class="space-y-2">${S.data.challenges.map((c) => { const ps = S.data.points.filter((p) => p.challengeId === c.id); return `<div class="rounded-2xl bg-white p-3 shadow-sm"><div class="flex items-center justify-between gap-2"><div class="font-bold">${esc(c.title)}</div><button onclick="APP.givePoints('${c.id}')" class="press shrink-0 rounded-xl bg-amber-100 px-3 py-2 text-xs font-black text-amber-800">＋ Points</button></div>
    ${ps.length ? `<div class="mt-1 flex flex-wrap gap-1">${ps.map((p) => `<span class="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold">${fi(fam(p.fam))} +${p.pts}</span>`).join("")}</div>` : `<div class="text-xs text-slate-400">Pas encore de points</div>`}</div>`; }).join("") || `<p class="text-sm text-slate-500">Aucun défi pour l'instant. Pioche une idée :</p>`}</div>
  <div class="mt-3 flex flex-wrap gap-2">${DEFI_IDEAS.filter((d) => !used.has(d)).map((d) => `<button onclick="APP.addDefi('${esc(d).replace(/'/g, "\\'")}')" class="press rounded-full bg-white px-3 py-2 text-xs font-bold shadow-sm">${esc(d)}</button>`).join("")}</div>`;
}
function newDefi() { sheet(`<h2 class="text-xl font-black">Nouveau défi</h2><form onsubmit="event.preventDefault();APP.addDefi(this.t.value.trim());APP.closeSheet()" class="mt-4 space-y-3">${field("t", "Nom du défi", "", "Ex : 🏊 Course de natation", true)}<button class="press w-full rounded-2xl bg-slate-900 py-4 font-bold text-white">Créer</button></form>`); }
function addDefi(title) { if (!title) return; save("challenges", { id: uid(), title, by: S.me, createdAt: Date.now() }); }
function givePoints(cid) {
  const c = S.data.challenges.find((x) => x.id === cid);
  sheet(`<h2 class="text-xl font-black">${esc(c.title)}</h2><p class="text-sm text-slate-500">Qui gagne des points ?</p>
  <form onsubmit="APP.savePoints(event,'${cid}')" class="mt-4 space-y-4">
    <div class="grid grid-cols-2 gap-2">${fams().map((f) => `<label class="cursor-pointer"><input type="radio" name="fam" value="${f.id}" class="peer hidden" required><span class="block rounded-2xl bg-slate-100 p-3 text-sm font-bold peer-checked:bg-slate-900 peer-checked:text-white">${fi(f)} ${esc(f.name)}</span></label>`).join("")}</div>
    <div class="grid grid-cols-3 gap-2">${[[5, "🥇 5"], [3, "🥈 3"], [1, "🥉 1"]].map(([v, l], i) => `<label class="cursor-pointer"><input type="radio" name="pts" value="${v}" ${i === 0 ? "checked" : ""} class="peer hidden"><span class="block rounded-2xl bg-slate-100 py-3 text-center font-black peer-checked:bg-amber-400">${l} pts</span></label>`).join("")}</div>
    <button class="press w-full rounded-2xl bg-slate-900 py-4 font-bold text-white">Donner les points</button></form>`);
}
function savePoints(e, cid) { e.preventDefault(); const f = e.target; const fid = (f.querySelector("[name=fam]:checked") || {}).value; if (!fid) return; closeSheet(); save("points", { id: uid(), challengeId: cid, fam: fid, pts: Number(f.querySelector("[name=pts]:checked").value), by: S.me, at: Date.now() }); toast("Points donnés 🏆"); }
// =====================================================================

// ---------- 1. Invitation ----------
const inviteLink = (fid, pid) => `${location.origin}/?c=${encodeURIComponent(S.code)}${fid ? `&f=${encodeURIComponent(fid)}` : ""}${pid ? `&p=${encodeURIComponent(pid)}` : ""}`;
// ---------- 📋 Suivi admin + relances ----------
// Une connexion de plus quand l'appli revient au premier plan après une pause
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { S.lastBeat = Date.now(); if (Date.now() - (S.lastPing || 0) > 10 * 60000) pingSeen(); } else beat(); });
// Mise à jour automatique : une appli installée qui revient au premier plan ne se recharge pas toute seule (iPhone)
async function checkUpdate() {
  try {
    const cur = ((document.querySelector('script[src*="app.js"]') || {}).src || "").match(/v=(\d+)/)?.[1]; if (!cur) return;
    const html = await (await fetch("/", { cache: "no-store" })).text(), nv = html.match(/app\.js\?v=(\d+)/)?.[1];
    if (nv && nv !== cur && !$("#modal").innerHTML) { beat(); setTimeout(() => location.reload(), 300); }
  } catch {}
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkUpdate(); });
setInterval(() => { if (document.visibilityState === "visible") checkUpdate(); }, 10 * 60000);
// Temps passé dans l'appli : un battement par minute tant qu'elle est à l'écran
function beat() {
  const now = Date.now(), secs = S.lastBeat ? Math.min(90, (now - S.lastBeat) / 1000) : 0; S.lastBeat = now;
  if (secs >= 3 && S.pingedFor) pingSeen(secs);
}
setInterval(() => { if (document.visibilityState === "visible") beat(); }, 60000);
function pingSeen(secs) {
  const who = meWho(); if (!who || who === S.me || !person(who)) return;
  S.lastPing = Date.now(); S.pingedFor = who; if (!S.lastBeat) S.lastBeat = Date.now();
  const os = isIOS() ? "iPhone" : /SamsungBrowser/i.test(navigator.userAgent) ? "Samsung" : /android/i.test(navigator.userAgent) ? "Android" : "Ordinateur";
  api("POST", { person: who, fam: S.me, standalone: isStandalone(), os, notif: window.Notification ? Notification.permission : "na", secs: typeof secs === "number" ? secs : 0 }, "", "/api/seen")
    .then((r) => { if (r && r.retest && !S.retestShown) { S.retestShown = true; S.retest = true; S.pushOk = false; if (S.tab === "home") renderView(); ls.del("vac_push_ok"); ls.del("vac_notif_check"); setTimeout(() => notifCheck(0, true), 1500); } }).catch(() => {});
}
async function loadStatus() {
  try { S.status = await api("GET", null, "", "/api/admin/status"); } catch { S.status = { error: true }; }
  if (S.sub === "suivi" || S.sub === "admin") renderView();
}
function personStatus(p) {
  const st = S.status || {}, seen = (st.seen || []).find((x) => x.person === p.id), sub = (st.subs || []).some((x) => x.person === p.id);
  return { seen, installed: !!(seen && seen.standalone) || sub, notif: sub, os: seen && seen.os, at: seen && seen.at };
}
function famTodo(f) {
  const out = [], mem = f.members || [];
  if (!mem.length) out.push("ajouter les membres de la famille");
  const noBirth = mem.filter((m) => m.type === "enfant" && !m.birth).map((m) => m.name);
  if (noBirth.length) out.push(`date de naissance de ${noBirth.join(", ")}`);
  mem.filter((m) => m.type !== "enfant").forEach((m) => { const s = personStatus(m); if (!s.seen) out.push(`${m.name} : ouvrir l'appli et choisir son prénom`); else if (!s.installed) out.push(`${m.name} : installer l'appli sur l'écran d'accueil`); else if (!s.notif) out.push(`${m.name} : activer les notifications 🔔`); });
  return out;
}
function viewSuivi(embedded) {
  if (!isAdminMode()) return `${back("Suivi des familles", "")}${card(`<p class="py-4 text-center text-sm">🔐 Réservé à l'admin.</p>`)}`;
  if (!S.status) { loadStatus(); return `${embedded ? "" : back("Suivi des familles", "Chargement…")}<p class="py-10 text-center text-slate-400">⏳ Chargement du suivi…</p>`; }
  const fs = fams(), adults = fs.flatMap((f) => (f.members || []).filter((m) => m.type !== "enfant"));
  const ok = (n) => adults.filter((m) => personStatus(m)[n]).length;
  const late = fs.filter((f) => famTodo(f).length);
  const pill = (on, l) => `<span class="rounded-full px-2 py-0.5 text-[11px] font-bold ${on ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}">${on ? "✓" : "✗"} ${l}</span>`;
  return `${embedded ? `<div class="mb-2 mt-5 px-1 text-xs font-black uppercase tracking-wider text-slate-400">📋 Suivi des familles · ${fs.length} familles · ${adults.length} adultes</div>` : back("Suivi des familles", `${fs.length} famille${fs.length > 1 ? "s" : ""} · ${adults.length} adultes`)}
  <div class="mb-3 grid grid-cols-3 gap-2 text-center">${[["👋", "Connectés", ok("seen")], ["📱", "Appli installée", ok("installed")], ["🔔", "Notifications", ok("notif")]].map(([i, l, n]) => `<div class="rounded-2xl bg-white p-3 shadow-sm"><div class="text-xl">${i}</div><div class="text-xl font-black ${n === adults.length ? "text-emerald-600" : "text-orange-600"}">${n}/${adults.length}</div><div class="text-[11px] font-bold text-slate-500">${l}</div></div>`).join("")}</div>
  ${late.length ? `<button onclick="APP.remindAll()" class="press mb-3 w-full rounded-2xl bg-orange-500 py-4 font-black text-white shadow-lg shadow-orange-500/30">📩 Relancer les ${late.length} famille${late.length > 1 ? "s" : ""} en retard</button>` : `<div class="mb-3 rounded-2xl bg-emerald-50 p-3 text-center font-bold text-emerald-700">🎉 Tout le monde est à jour !</div>`}
  <div class="space-y-3">${fs.map((f) => { const todo = famTodo(f); return card(`<div class="flex items-center justify-between"><div class="font-black">${fi(f)} ${esc(f.name)}</div>${todo.length ? `<button onclick="APP.remindFam('${f.id}')" class="press rounded-xl bg-orange-50 px-3 py-2 text-xs font-black text-orange-700">📩 Relancer</button>` : `<span class="text-sm font-bold text-emerald-600">✅ OK</span>`}</div>
    ${(f.members || []).map((m) => { const st = personStatus(m); return `<div class="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2"><span class="mr-1 font-bold">${m.type === "enfant" ? "🧒" : "🧑"} ${esc(m.name)}</span>${m.type === "enfant" ? pill(!!m.birth, "date de naissance") : `${pill(!!st.seen, "connecté")}${pill(st.installed, "installée")}${pill(st.notif, "notifs")}`}${st.at ? `<span class="ml-auto text-[11px] text-slate-400">${st.os || ""} · ${geoAgo(st.at)}</span>` : ""}</div>`; }).join("") || `<p class="mt-2 text-sm text-rose-600">Aucun membre ajouté</p>`}
    ${todo.length ? `<div class="mt-2 rounded-xl bg-amber-50 p-2 text-xs text-amber-900">À faire : ${todo.map(esc).join(" · ")}</div>` : ""}`); }).join("")}</div>
  <button onclick="APP.refreshStatus()" class="mt-3 w-full py-2 text-sm font-bold text-slate-500">🔄 Actualiser</button>
  <p class="mt-1 px-2 text-center text-[11px] text-slate-400">« Connecté » = a ouvert l'appli depuis cette mise à jour. Les enfants n'ont pas besoin de l'appli.</p>`;
}
// Statistiques de connexion (admin) : nombre de connexions + temps passé, par jour et par personne
const dur = (sec) => { sec = Math.round(sec || 0); if (sec < 60) return sec ? `${sec} s` : "0"; const m = Math.round(sec / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };
function connSet(k, v) { S.cs = { range: "7", metric: "time", ...(S.cs || {}), [k]: v }; if (k === "day") S.cs.range = "day"; if (k === "range") S.cs.day = null; renderView(); }
function connStats() {
  const st = S.status;
  if (!st) return `<div class="mt-3 rounded-3xl bg-white p-4 text-center text-sm text-slate-400 shadow-sm">📈 Chargement des connexions…</div>`;
  if (st.error) return `<div class="mt-3 rounded-3xl bg-rose-50 p-4 text-sm text-rose-800 shadow-sm"><b>📈 Connexions indisponibles</b><br>Ton code admin enregistré sur ce téléphone n'est plus valable. <button onclick="localStorage.removeItem('vac_admin');APP.adminSheet && APP.adminSheet()" class="mt-2 w-full rounded-xl bg-rose-600 py-2.5 font-bold text-white">🔐 Entrer à nouveau le code admin</button></div>`;
  const cs = S.cs || { range: "7", metric: "time" }, v = st.visits || [];
  const d = (i) => new Date(Date.now() - i * 86400000).toLocaleDateString("sv-SE"), today = d(0);
  const days = Array.from({ length: 14 }, (_, i) => d(13 - i));
  const inRange = (day) => cs.range === "day" ? day === cs.day : cs.range === "1" ? day === today : cs.range === "7" ? day >= d(6) : cs.range === "30" ? day >= d(29) : true;
  const val = (x) => (cs.metric === "time" ? x.secs || 0 : x.n || 0), fmt = (n) => (cs.metric === "time" ? dur(n) : `${n}`);
  const per = {}; v.filter((x) => inRange(x.day)).forEach((x) => { const p = (per[x.person] ||= { n: 0, secs: 0 }); p.n += x.n || 0; p.secs += x.secs || 0; });
  const totN = Object.values(per).reduce((k, p) => k + p.n, 0), totS = Object.values(per).reduce((k, p) => k + p.secs, 0);
  const byDay = days.map((dd) => v.filter((x) => x.day === dd).reduce((k, x) => k + val(x), 0)), max = Math.max(1, ...byDay);
  const rows = people().filter((m) => m.type !== "enfant").map((m) => ({ m, p: per[m.id] || { n: 0, secs: 0 }, at: personStatus(m).at })).sort((a, b) => (cs.metric === "time" ? b.p.secs - a.p.secs : b.p.n - a.p.n) || (b.at || 0) - (a.at || 0));
  const top = Math.max(1, ...rows.map((r) => (cs.metric === "time" ? r.p.secs : r.p.n)));
  const ago = (t) => { if (!t) return "jamais venu"; const m = Math.round((Date.now() - t) / 60000); return m < 2 ? "en ligne" : m < 60 ? `il y a ${m} min` : m < 1440 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`; };
  const label = cs.range === "day" ? new Date(cs.day + "T12:00").toLocaleDateString("fr-CH", { weekday: "long", day: "numeric", month: "long" }) : { 1: "Aujourd'hui", 7: "7 derniers jours", 30: "30 derniers jours", all: "Depuis le début" }[cs.range];
  const seg = (k, opts, cur) => `<div class="flex gap-1 rounded-xl bg-slate-100 p-1">${opts.map(([id, l]) => `<button onclick="APP.connSet('${k}','${id}')" class="press flex-1 rounded-lg py-1.5 text-[11px] font-bold ${cur === id ? "bg-white shadow" : "text-slate-500"}">${l}</button>`).join("")}</div>`;
  const open = cs.person;
  return `<div class="mt-3 rounded-3xl bg-white p-4 shadow-sm">
    <div class="flex items-center justify-between"><div class="font-black">📈 Connexions</div>${seg("metric", [["time", "⏱️ Temps"], ["n", "🔢 Nombre"]], cs.metric)}</div>
    <div class="mt-2">${seg("range", [["1", "Auj."], ["7", "7 j"], ["30", "30 j"], ["all", "Tout"]], cs.range)}</div>
    <div class="mt-3 flex h-20 items-end gap-1">${byDay.map((n, i) => `<button onclick="APP.connSet('day','${days[i]}')" class="flex flex-1 flex-col items-center justify-end gap-0.5"><span class="text-[8px] font-bold text-slate-500">${n ? (cs.metric === "time" ? Math.round(n / 60) : n) : ""}</span><span class="w-full rounded-t ${cs.day === days[i] ? "bg-orange-500" : inRange(days[i]) ? "bg-sky-500" : "bg-sky-200"}" style="height:${Math.max(2, (n / max) * 52)}px"></span><span class="text-[8px] ${days[i] === today ? "font-black text-slate-700" : "text-slate-400"}">${days[i].slice(8)}</span></button>`).join("")}</div>
    <p class="text-center text-[10px] text-slate-400">${cs.metric === "time" ? "minutes par jour" : "connexions par jour"} · touche un jour pour le détail</p>
    <div class="mt-3 rounded-2xl bg-slate-50 p-3"><div class="text-xs font-black uppercase tracking-wide text-slate-500">${label}</div>
      <div class="mt-1 grid grid-cols-3 text-center"><div><div class="text-xl font-black">${totN}</div><div class="text-[10px] text-slate-500">connexions</div></div><div><div class="text-xl font-black">${dur(totS)}</div><div class="text-[10px] text-slate-500">temps total</div></div><div><div class="text-xl font-black">${Object.values(per).filter((p) => p.n || p.secs).length}</div><div class="text-[10px] text-slate-500">personnes</div></div></div></div>
    <div class="mt-2 divide-y divide-slate-100">${rows.map(({ m, p, at }) => { const x = cs.metric === "time" ? p.secs : p.n, mine = v.filter((y) => y.person === m.id); const pd = days.map((dd) => mine.filter((y) => y.day === dd).reduce((k, y) => k + val(y), 0)), pm = Math.max(1, ...pd);
      return `<button onclick="APP.connSet('person','${open === m.id ? "" : m.id}')" class="block w-full py-2 text-left"><div class="flex items-center gap-2 text-sm"><span class="w-6 text-center">${fi(fam(m.fam))}</span><span class="min-w-0 flex-1"><span class="block truncate font-bold">${esc(m.name)}</span><span class="text-[11px] ${ago(at) === "en ligne" ? "font-bold text-emerald-600" : "text-slate-400"}">${ago(at) === "en ligne" ? "🟢 " : ""}${ago(at)}</span></span>
        <span class="w-24 text-right"><span class="block font-black">${cs.metric === "time" ? dur(p.secs) : `${p.n} <span class="text-xs font-bold text-slate-400">fois</span>`}</span><span class="text-[11px] text-slate-400">${cs.metric === "time" ? `${p.n} connexion${p.n > 1 ? "s" : ""}` : dur(p.secs)}</span></span></div>
        <div class="ml-8 mt-1 h-1.5 rounded-full bg-slate-100"><div class="h-1.5 rounded-full bg-sky-500" style="width:${(x / top) * 100}%"></div></div>
        ${open === m.id ? `<div class="ml-8 mt-2 flex h-12 items-end gap-0.5">${pd.map((n, i) => `<div class="flex flex-1 flex-col items-center justify-end"><div class="w-full rounded-t ${days[i] === today ? "bg-orange-400" : "bg-violet-400"}" style="height:${Math.max(1, (n / pm) * 36)}px"></div><div class="text-[7px] text-slate-400">${days[i].slice(8)}</div></div>`).join("")}</div><div class="ml-8 text-[10px] text-slate-400">14 derniers jours de ${esc(m.name)} · ${cs.metric === "time" ? "temps" : "connexions"}</div>` : ""}</button>`; }).join("")}</div>
    <p class="mt-2 text-[11px] text-slate-400">Temps = appli ouverte à l'écran (mesuré chaque minute). 1 connexion = ouverture après 30 min de pause. Touche une personne pour voir ses jours.</p>
    <button onclick="APP.refreshStatus()" class="mt-1 w-full py-1 text-xs font-bold text-slate-500">🔄 Actualiser</button></div>`;
}
function viewAdmin() {
  if (!isAdminMode()) { setTimeout(adminSheet, 50); return `${back("🔐 Administration", "Code requis")}${card(`<p class="py-6 text-center text-sm text-slate-500">Entre le code admin pour ouvrir cette page.</p><div class="text-center">${btn("🔐 Entrer le code", "APP.adminSheet()")}</div>`)}`; }
  const acts = S.data.activities, pub = acts.filter(isPublic);
  const spent = S.data.expenses.reduce((n, e) => n + Number(e.amount || 0), 0);
  const ppl = fams().reduce((n, f) => n + famSize(f), 0);
  const link = (sub, icon, label, sub2) => `<button onclick="APP.go('more','${sub}')" class="press flex items-center gap-3 rounded-2xl bg-white p-3 text-left shadow-sm"><span class="text-2xl">${icon}</span><span class="min-w-0 flex-1"><span class="block text-sm font-black">${label}</span><span class="block truncate text-xs text-slate-500">${sub2}</span></span></button>`;
  return `${back("🔐 Administration", "Tout ce qui se passe dans l'appli")}
  <div class="mb-3 rounded-3xl ${isLive() ? "bg-emerald-600" : "bg-amber-400"} p-4 ${isLive() ? "text-white" : "text-amber-950"}">
    <div class="text-xs font-black uppercase tracking-widest opacity-80">Version de l'appli pour les autres</div>
    <div class="mt-1 text-2xl font-black">${isLive() ? "🚀 Version live" : "🧪 Version d'essai"}</div>
    <p class="mt-1 text-sm opacity-90">${isLive() ? "Tout ce que les gens font est réel et partagé." : "Chaque famille teste de son côté (les essais sont partagés seulement à l'intérieur de la famille). Les familles et leurs membres sont déjà réels."}</p>
    <button onclick="APP.setLive(${!isLive()})" class="press mt-3 w-full rounded-2xl ${isLive() ? "bg-white/20" : "bg-slate-900 text-white"} py-3 font-black">${isLive() ? "↩︎ Remettre tout le monde en essai" : "🚀 Lancer la version live pour tous"}</button>
    <p class="mt-2 text-xs opacity-80">Toi (admin), tu choisis ton mode avec la carte « Mode essai » de l'accueil.</p></div>
  <div id="clubAdmin" class="mb-3"></div>
  <div class="grid grid-cols-2 gap-2">
    ${[["👨‍👩‍👧‍👦", "Familles", fams().length, `${ppl} personnes`], ["🎯", "Activités", pub.filter((a) => !isResto(a)).length, "dans la liste commune"], ["🍽️", "Restos", pub.filter(isResto).length, "dans la liste commune"], ["💶", "Dépenses", fmtMoney(spent), `${S.data.expenses.length} saisies`]].map(([i, l, n, sub]) => `<div class="rounded-2xl bg-white p-3 shadow-sm"><div class="text-xs font-bold text-slate-500">${i} ${l}</div><div class="text-2xl font-black">${n}</div><div class="text-[11px] text-slate-400">${sub}</div></div>`).join("")}
  </div>
  <div class="mt-3 rounded-2xl ${notifsOn() ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"} p-3 text-sm"><b>🔔 Tes alertes admin :</b> ${notifsOn() ? "actives sur ce téléphone. Tu es prévenu à chaque inscription, proposition, dépense, message…" : "pas actives sur ce téléphone."}
    <div class="mt-2 grid grid-cols-2 gap-2"><button onclick="APP.enableNotifs()" class="press rounded-xl bg-white py-2 text-xs font-bold shadow-sm">${notifsOn() ? "🔄 Réactiver" : "🔔 Activer"}</button><button onclick="APP.testNotif()" class="press rounded-xl bg-white py-2 text-xs font-bold shadow-sm">📨 Tester</button></div></div>
  <div class="mt-3 grid grid-cols-2 gap-2">
    ${link("pay", "💳", "Paiement villa", "Qui a payé sa part")}${link("fams", "👨‍👩‍👧‍👦", "Familles", "Modifier, supprimer")}
    ${link("msgs", "💬", "Messages", `${S.data.messages.length} message${S.data.messages.length > 1 ? "s" : ""}`)}${link("trash", "🗑️", "Corbeille", "Restaurer un élément")}
  </div>
  <button onclick="APP.copyAdminLink()" class="press mt-2 w-full rounded-2xl bg-white py-3 text-sm font-bold text-slate-700 shadow-sm">🔗 Copier le lien direct vers cette page</button>
  ${connStats()}

  ${viewSuivi(true)}
  <button onclick="localStorage.removeItem('vac_admin');APP.go('more')" class="press mt-6 w-full rounded-2xl bg-slate-200 py-3 text-sm font-bold">Quitter le mode admin</button>`;
}
async function copyAdminLink() {
  const url = `${location.origin}/?c=${encodeURIComponent(S.code)}&admin=1`;
  try { await navigator.clipboard.writeText(url); toast("🔗 Lien admin copié (garde-le pour toi)"); } catch { prompt("Lien admin :", url); }
}

async function sendText(text) {
  const url = inviteLink();
  try { if (navigator.share) { await navigator.share({ text, url }); return; } } catch { return; }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); toast("📋 Message copié, colle-le dans WhatsApp"); } catch { prompt("Copie ce message :", `${text}\n${url}`); }
}
function remindFam(fid) {
  const f = fam(fid), todo = famTodo(f);
  sendText(`Coucou ${f.name} ! ☀️ Petit rappel pour l'appli des vacances à Mougins, il manque encore :\n${todo.map((t) => "• " + t).join("\n")}\n\nC'est important pour recevoir les notifications (votes, restos, programme). Le guide illustré est dans l'appli : « Comment faire ? » 👇\nCode d'accès : ${S.code}`);
}
function remindAll() {
  const late = fams().filter((f) => famTodo(f).length);
  sendText(`☀️ Petit point sur l'appli des vacances à Mougins ! Il manque encore :\n${late.map((f) => `\n${f.emoji || "•"} ${f.name}\n${famTodo(f).map((t) => "  • " + t).join("\n")}`).join("\n")}\n\nInstallez-la sur l'écran d'accueil et activez les notifications, sinon vous raterez tout 😉 Guide illustré dans l'appli (« Comment faire ? ») 👇\nCode d'accès : ${S.code}`);
}

async function shareInvite(fid, pid) {
  const p = pid ? person(pid) : null, f = fid ? fam(fid) : null;
  const url = inviteLink(fid, pid);
  const install = `\n\n📱 IMPORTANT : installe-la sur ton téléphone, sinon tu ne recevras aucune notification (nouveaux votes, messages, programme du lendemain) :\n• iPhone : ouvre le lien dans Safari → Partager ⬆️ (iOS 26 : ⋯ puis Partager) → « Sur l'écran d'accueil » → Ajouter\n• Samsung : Samsung Internet → menu ☰ → « Ajouter page à » → « Écran d'accueil »\n• Autre Android : Chrome → menu ⋮ → « Ajouter à l'écran d'accueil » → Installer\nPuis ouvre-la depuis l'icône Mougins 2027 et active les notifications 🔔 (le guide illustré est dans l'appli : « Comment faire ? »)`;
  const text = p
    ? `Salut ${p.name} ! ☀️ Voici l'appli de nos vacances à Mougins (7–14 août 2027) : activités, restos, planning, courses… Ouvre le lien, tu es déjà inscrit(e) dans ${f.name} 👇\nCode d'accès si besoin : ${S.code}${install}`
    : f
    ? `☀️ Voici l'appli de nos vacances à Mougins (7–14 août 2027) ! Ouvre le lien, choisis ton prénom dans ${f.name} (ou ajoute-toi) 👇\nCode d'accès : ${S.code}${install}`
    : `☀️ Vacances à Mougins (7–14 août 2027) : voici notre appli pour tout organiser ! 👇\n\n1️⃣ Ouvre le lien et crée ta famille\n2️⃣ Ajoute TOUS les membres de ta famille (prénom, adulte/enfant, date de naissance) : ça sert aux tâches, aux inscriptions et au partage des frais\n3️⃣ Invite ton/ta conjoint(e) depuis l'appli (Plus → Les familles → 📨)\n\nCode d'accès : ${S.code}${install}`;
  try { if (navigator.share) { await navigator.share({ title: "Mougins 2027", text, url }); return; } } catch { return; }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); toast("Lien copié 📋 colle-le dans WhatsApp"); }
  catch { sheet(`<h2 class="text-xl font-black">Lien d'invitation</h2><p class="mt-2 break-all rounded-2xl bg-slate-100 p-3 text-sm">${esc(url)}</p>`); }
}
const inviteCard = () => `<button onclick="APP.shareInvite()" class="press flex w-full items-center gap-4 rounded-3xl bg-gradient-to-r from-orange-500 to-rose-500 p-4 text-left text-white shadow-md"><span class="text-3xl">📨</span><span class="flex-1"><span class="block font-black">Inviter une famille</span><span class="text-sm text-white/80">Envoie le lien sur WhatsApp, sans code à taper</span></span><span class="text-xl">›</span></button>`;

// ---------- 2. Coût estimé ----------
function priceNum(p) {
  if (!p) return null; const t = String(p);
  if (/gratuit|free/i.test(t)) return 0;
  const m = t.replace(",", ".").match(/(\d+(?:\.\d+)?)/); return m ? Number(m[1]) : null;
}
const priceCur = (p) => (/chf|fr\b/i.test(String(p || "")) ? "CHF" : "EUR");
function costBlock(a) {
  const n = priceNum(a.price); if (n == null) return "";
  if (n === 0) return `<div class="mt-2 rounded-2xl bg-emerald-50 p-3 text-sm font-bold text-emerald-700">🎉 Gratuit</div>`;
  const r = rsvpOf(a.id), cur = priceCur(a.price);
  const mine = r.mine ? r.mine.count : famSize(myFam()) || 1;
  return `<div class="mt-2 grid grid-cols-2 gap-2">
    <div class="rounded-2xl bg-amber-50 p-3"><div class="text-[11px] font-bold uppercase tracking-wide text-amber-700">💶 Ta famille</div><div class="font-black">≈ ${fmtMoney(n * mine, cur)}${chfNote(n * mine, cur)}</div><div class="text-xs text-amber-700">${mine} pers. × ${fmtMoney(n, cur)}</div></div>
    <div class="rounded-2xl bg-amber-50 p-3"><div class="text-[11px] font-bold uppercase tracking-wide text-amber-700">👥 Tout le groupe</div><div class="font-black">${r.people ? `≈ ${fmtMoney(n * r.people, cur)}${chfNote(n * r.people, cur)}` : "—"}</div><div class="text-xs text-amber-700">${r.people ? `${r.people} inscrits` : "personne d'inscrit"}</div></div>
  </div><p class="mt-1 text-[11px] text-slate-400">Estimation au prix adulte, à vérifier (tarifs enfants souvent plus bas).</p>`;
}

// ---------- 3. Météo partagée (accueil + planning) ----------
let weatherP = null;
function fetchWeather() {
  if (S.weather) return Promise.resolve();
  if (weatherP) return weatherP;
  const v = settings().villa;
  weatherP = Promise.all([
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${v.lat}&longitude=${v.lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,uv_index_max,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant&current=temperature_2m,wind_speed_10m,wind_direction_10m&wind_speed_unit=kmh&timezone=Europe%2FParis&forecast_days=16`).then((x) => x.json()),
    fetch(`https://marine-api.open-meteo.com/v1/marine?latitude=43.53&longitude=7.03&hourly=sea_surface_temperature&current=sea_surface_temperature,wave_height&timezone=Europe%2FParis&forecast_days=8`).then((x) => x.json()).catch(() => null),
  ]).then(([r, m]) => { S.weather = r; S.marine = m; }).catch(() => { weatherP = null; });
  return weatherP;
}
const wIcon = (c) => c === 0 ? "☀️" : c <= 2 ? "🌤️" : c === 3 ? "☁️" : c <= 48 ? "🌫️" : c <= 67 ? "🌧️" : c <= 77 ? "🌨️" : c <= 82 ? "🌦️" : "⛈️";
function dayWeather(d) {
  const w = S.weather && S.weather.daily; if (!w || !w.time) return null;
  const i = w.time.indexOf(d); if (i < 0) return null;
  return { icon: wIcon(w.weather_code[i]), max: Math.round(w.temperature_2m_max[i]), wind: Math.round(w.wind_speed_10m_max[i]) };
}

// ---------- 4. Dépense depuis une activité ----------
function expenseFromAct(id) {
  const a = S.data.activities.find((x) => x.id === id); if (!a) return;
  const r = rsvpOf(a.id), n = priceNum(a.price);
  const split = r.list.length ? r.list.map((x) => x.familyId) : fams().map((f) => f.id);
  closeSheet();
  openExpense(null, { label: a.title.replace(/^🏖️ /, ""), category: isResto(a) ? Object.keys(EXP_CATS).find((c) => /resto/i.test(c)) || "Activité" : "Activité", split, mode: "inscrits", activityId: a.id, currency: priceCur(a.price), amount: n && r.people ? Math.round(n * r.people * 100) / 100 : "" });
}

// ---------- 5. Notifications ----------
const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
function u8(b64) { const p = "=".repeat((4 - (b64.length % 4)) % 4); const s = atob((b64 + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(s, (c) => c.charCodeAt(0)); }
async function storeCodeForSW() { try { const c = await caches.open("cfg"); await c.put("/__code", new Response(S.code)); } catch {} }
async function enableNotifs(silent) {
  if (silent === true && Notification.permission !== "granted") return;
  if (isIOS() && !isStandalone()) { installTip(); return; }
  if (!pushSupported()) return toast("Ton navigateur ne gère pas les notifications");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return toast("Notifications refusées (réglages du téléphone)");
  try {
    const reg = await navigator.serviceWorker.ready;
    const { key } = await api("GET", null, "", "/api/push/key");
    const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(key) }));
    await storeCodeForSW();
    await api("POST", { sub: sub.toJSON(), fam: S.me, person: S.mePerson, admin: isAdminMode() }, "", "/api/push/subscribe");
    ls.set("vac_push", "1"); if (!silent) { toast(isAdminMode() ? "🔔 Notifications activées (+ alertes admin)" : "🔔 Notifications activées"); setTimeout(() => notifSetup(true), 600); } renderView();
  } catch (e) { console.warn(e); toast("Impossible d'activer les notifications"); }
}
// Demande d'activer les notifications d'office, dès que possible (le téléphone exige un « oui » de la personne)
function notifAsk(tries = 0) {
  try {
    if (!S.data || !pushSupported() || Notification.permission !== "default") return;
    if (isIOS() && !isStandalone()) return; // sur iPhone il faut d'abord installer l'appli (carte « Installe l'appli »)
    if (!S.mePerson || S.pickPerson || S.onb) return setTimeout(() => notifAsk(tries), 4000);
    if (Date.now() - Number(ls.get("vac_notif_ask") || 0) < 6 * 3600000) return;
    if ($("#modal").innerHTML) { if (tries < 30) setTimeout(() => notifAsk(tries + 1), 4000); return; }
    ls.set("vac_notif_ask", String(Date.now()));
    sheet(`<div class="text-center"><div class="text-6xl">🔔</div><h2 class="mt-2 text-2xl font-black">Active les notifications</h2>
      <p class="mt-2 text-[15px] text-slate-600">Sans elles, tu rates les votes, les apéros, les activités spontanées et le programme du lendemain.</p>
      <button onclick="APP.closeSheet();APP.enableNotifs()" class="press mt-5 w-full rounded-2xl bg-emerald-600 py-4 text-lg font-black text-white shadow-lg shadow-emerald-600/30">🔔 Activer</button>
      <p class="mt-2 text-xs text-slate-500">Ton téléphone va te demander : touche <b>Autoriser</b>.</p>
      <button onclick="APP.closeSheet()" class="mt-3 w-full py-2 text-sm font-bold text-slate-400">Plus tard</button></div>`);
  } catch {}
}
// Test complet : vérifie l'autorisation, l'abonnement (le refait si besoin), envoie, et attend la réception
async function testNotif() {
  if (!pushSupported()) return notifHelp("support");
  if (Notification.permission === "denied") return notifHelp("denied");
  if (Notification.permission !== "granted") return enableNotifs();
  let ep = await myEndpoint();
  if (!ep) { await enableNotifs(true); ep = await myEndpoint(); }
  if (!ep) return notifHelp("nosub");
  try {
    let r = await api("POST", { test: true, endpoint: ep }, "", "/api/push/notify");
    if (r.known === false) { await enableNotifs(true); r = await api("POST", { test: true, endpoint: ep }, "", "/api/push/notify"); }
    if (!r.ok) return notifHelp("server", r.status);
    sheet(`<div class="py-4 text-center"><div class="text-5xl">📨</div><h2 class="mt-2 text-xl font-black">Notification envoyée…</h2><p class="mt-1 text-sm text-slate-500">Elle doit arriver dans les 20 secondes. Tu peux quitter l'appli pour la voir arriver.</p><div class="mx-auto mt-4 h-1.5 w-40 overflow-hidden rounded-full bg-slate-100"><div class="h-1.5 w-1/3 animate-pulse rounded-full bg-sky-500"></div></div>
      <button onclick="APP.closeSheet();APP.notifHelp('late')" class="mt-5 text-sm font-bold text-sky-700">Je ne la reçois pas</button></div>`);
    clearTimeout(S.notifTest); S.notifTest = setTimeout(() => { S.notifTest = null; if (document.visibilityState === "visible") notifHelp("late"); }, 25000);
  } catch { notifHelp("server"); }
}
// À l'ouverture : si ce téléphone n'a encore jamais reçu de notification (ou les a bloquées), on lui dit quoi faire
async function notifCheck(tries = 0, force) {
  try {
    if (!force && !ls.get("vac_push_ok")) { try { const r = await (await caches.open("cfg")).match("/__pushok"); if (r) ls.set("vac_push_ok", await r.text()); } catch {} }
    if (!S.data || !pushSupported() || !S.mePerson || S.mePerson === "skip" || ls.get("vac_push_ok")) return;
    if (isIOS() && !isStandalone()) return;
    const perm = Notification.permission; if (perm === "default") return; // la demande d'activation s'en occupe
    if (Date.now() - Number(ls.get("vac_notif_check") || 0) < 12 * 3600000) return;
    if ($("#modal").innerHTML) { if (tries < 30) setTimeout(() => notifCheck(tries + 1, force), 5000); return; }
    ls.set("vac_notif_check", String(Date.now()));
    if (perm === "denied") return notifHelp("denied");
    const ff = /Firefox/i.test(navigator.userAgent) && /Android/i.test(navigator.userAgent);
    sheet(`<div class="text-center"><div class="text-5xl">🔔</div><h2 class="mt-2 text-xl font-black">Une petite action pour tes notifications</h2>
      <p class="mt-1 text-[15px] text-slate-600">Ton téléphone n'a encore reçu aucune notification de l'appli. On vérifie ensemble en 10 secondes ?</p></div>
      ${ff ? `<div class="mt-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">🦊 Tu utilises <b>Firefox</b> : les notifications y sont moins fiables sur Android. Si le test échoue, installe l'appli avec <b>Chrome</b>.</div>` : ""}
      <button onclick="APP.closeSheet();APP.testNotif()" class="press mt-5 w-full rounded-2xl bg-orange-500 py-4 text-lg font-black text-white shadow">📨 Faire le test</button>
      <button onclick="APP.closeSheet();APP.notifSetup()" class="mt-2 w-full rounded-2xl bg-slate-100 py-3 text-sm font-bold text-slate-700">⚙️ Voir les réglages à faire</button>
      <button onclick="APP.closeSheet()" class="mt-1 w-full py-2 text-sm font-bold text-slate-400">Plus tard</button>`);
  } catch {}
}
// Juste après l'activation : régler le téléphone pour que les notifications sonnent et restent affichées (pas en silencieux)
function notifSetup(fresh) {
  const ua = navigator.userAgent, and = /Android/i.test(ua), ios = isIOS(), br = /SamsungBrowser/i.test(ua) ? "Samsung Internet" : /Firefox/i.test(ua) ? "Firefox" : "Chrome";
  const step = (n, t) => `<li class="flex gap-3"><span class="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-orange-500 text-sm font-black text-white">${n}</span><div class="pt-0.5 text-[15px]">${t}</div></li>`;
  const steps = ios ? [
    `Ouvre <b>Réglages</b> → <b>Notifications</b> → <b>Mougins 2027</b>.`,
    `Active <b>Sons</b> et <b>Pastilles</b>, coche les 3 affichages (écran verrouillé, centre de notifications, bannières).`,
    `<b>Style des bannières</b> : choisis <b>Persistant</b> (elles restent à l'écran jusqu'à ce que tu les touches).`,
    `<b>Distribution</b> : choisis <b>Immédiate</b>, pas « Résumé programmé ».`,
  ] : and ? [
    `Touche <b>📨 M'envoyer un test</b> ci-dessous, puis fais un <b>appui long</b> sur la notification qui arrive → <b>⚙️ Réglages</b>.`,
    `Choisis <b>Par défaut / Alerte</b> (avec son), <b>pas « Silencieux »</b>, et active <b>Afficher en fenêtre contextuelle</b> (pop-up) et <b>Écran de verrouillage</b>.`,
    `Paramètres → <b>Applications</b> → <b>${br}</b> → <b>Batterie</b> → <b>Sans restriction</b>, pour qu'elles arrivent aussi écran éteint.`,
  ] : [`Dans les réglages de ton navigateur, autorise les notifications de ce site avec le son.`];
  sheet(`<div class="text-center"><div class="text-5xl">🔔</div><h2 class="mt-2 text-xl font-black">${fresh ? "Activées ! Dernier réglage" : "Pour que les notifications sonnent"}</h2><p class="mt-1 text-sm text-slate-500">30 secondes pour qu'elles arrivent <b>avec le son</b> et <b>restent affichées</b>, pas en silencieux.</p></div>
    <ol class="mt-4 space-y-3">${steps.map((t, i) => step(i + 1, t)).join("")}</ol>
    <button onclick="APP.closeSheet();APP.testNotif()" class="press mt-5 w-full rounded-2xl bg-orange-500 py-4 font-black text-white shadow">📨 M'envoyer un test</button>
    <button onclick="APP.closeSheet()" class="mt-2 w-full py-2 text-sm font-bold text-slate-400">C'est fait</button>`);
}
// Répare : désabonne et réabonne ce téléphone (corrige la plupart des blocages, surtout sur Android)
async function notifRepair() {
  toast("🔄 Réparation en cours…");
  try { const reg = await navigator.serviceWorker.ready; await reg.update().catch(() => {}); const sub = await reg.pushManager.getSubscription(); if (sub) { await api("POST", { endpoint: sub.endpoint }, "", "/api/push/unsubscribe").catch(() => {}); await sub.unsubscribe().catch(() => {}); } } catch {}
  ls.del("vac_push"); await enableNotifs(true);
  if (await myEndpoint()) { closeSheet(); testNotif(); } else notifHelp("nosub");
}
// Aide « je ne reçois pas les notifications », adaptée au téléphone et au navigateur
function notifHelp(why, code) {
  const ua = navigator.userAgent, and = /Android/i.test(ua), ios = isIOS();
  const br = /SamsungBrowser/i.test(ua) ? "Samsung Internet" : /Firefox|FxiOS/i.test(ua) ? "Firefox" : /EdgA/i.test(ua) ? "Edge" : /OPR|Opera/i.test(ua) ? "Opera" : "Chrome";
  const head = { denied: "Les notifications sont bloquées sur ce téléphone", support: "Ce navigateur ne gère pas les notifications", nosub: "Le téléphone n'a pas accepté l'abonnement", server: "L'envoi n'a pas marché", late: "La notification n'est pas arrivée ?" }[why] || "Les notifications ne marchent pas ?";
  const step = (n, t) => `<li class="flex gap-3"><span class="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-sky-600 text-sm font-black text-white">${n}</span><div class="pt-0.5 text-[15px]">${t}</div></li>`;
  const steps = ios ? [
    `L'appli doit être <b>installée sur l'écran d'accueil</b> et ouverte depuis son icône (pas depuis Safari).`,
    `Réglages de l'iPhone → <b>Notifications</b> → <b>Mougins 2027</b> → active <b>Autoriser les notifications</b>.`,
    `Vérifie que le mode <b>Concentration / Ne pas déranger</b> n'est pas activé.`,
  ] : and ? [
    why === "denied" ? `Dans l'appli ${br} : touche le <b>🔒 cadenas</b> (ou ⋮ → <b>ⓘ Infos</b>) à côté de l'adresse → <b>Autorisations</b> → <b>Notifications</b> → <b>Autoriser</b>. Si l'appli est installée : appui long sur l'icône <b>Mougins 2027</b> → <b>ⓘ Infos</b> → <b>Notifications</b> → active.` : `Paramètres du téléphone → <b>Applications</b> → <b>${br}</b> → <b>Notifications</b> : tout doit être <b>activé</b> (aussi « Sites » / « Mougins 2027 »).`,
    `Toujours dans <b>Applications → ${br}</b> → <b>Batterie</b> : choisis <b>Sans restriction</b> (Samsung : « Non optimisée », Xiaomi : « Aucune restriction »). Sinon Android coupe ${br} quand l'écran est éteint.`,
    `Désactive le mode <b>Ne pas déranger</b> et l'<b>économie d'énergie</b> pour essayer.`,
    br === "Firefox" ? `Avec Firefox, ça marche mais c'est moins fiable : si rien n'arrive, installe plutôt l'appli avec <b>Chrome</b> (guide « Comment faire ? » → onglet 🤖 Android).` : `Puis touche <b>🔄 Réparer</b> ci-dessous : l'appli refait l'abonnement et renvoie un test.`,
  ] : [`Autorise les notifications pour ce site dans les réglages du navigateur, puis touche <b>🔄 Réparer</b>.`];
  sheet(`<div class="text-center"><div class="text-5xl">🔕</div><h2 class="mt-2 text-xl font-black">${head}</h2>${code ? `<p class="text-xs text-slate-400">code ${code}</p>` : ""}</div>
    <ol class="mt-4 space-y-3">${steps.map((t, i) => step(i + 1, t)).join("")}</ol>
    <button onclick="APP.notifSetup()" class="press mt-4 w-full rounded-2xl bg-orange-50 py-3 text-sm font-black text-orange-700">🔈 Elle arrive mais sans son / disparaît ?</button>
    ${why !== "support" ? `<button onclick="APP.notifRepair()" class="press mt-5 w-full rounded-2xl bg-sky-600 py-4 font-black text-white shadow">🔄 Réparer et renvoyer un test</button>` : ""}
    <p class="mt-3 text-center text-xs text-slate-400">${and ? `Téléphone Android · ${br}` : ios ? "iPhone" : br}${isStandalone() ? " · appli installée" : " · dans le navigateur"}</p>`);
}
async function disableNotifs() {
  try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (sub) { await api("POST", { endpoint: sub.endpoint }, "", "/api/push/unsubscribe"); await sub.unsubscribe(); } } catch {}
  ls.del("vac_push"); toast("Notifications désactivées"); renderView();
}
const notifsOn = () => ls.get("vac_push") === "1" && pushSupported() && Notification.permission === "granted";
function notify(title, body) { if (SIM.on) return simNotify(title, body); api("POST", { title, body, fam: S.me }, "", "/api/push/notify").catch(() => {}); }
const notifTestCard = () => {
  try {
    if (!pushSupported() || (isIOS() && !isStandalone()) || Notification.permission === "default") return "";
    if (S.pushOk && !S.retest) return "";
    const denied = Notification.permission === "denied";
    return `<div class="rounded-3xl bg-gradient-to-br from-sky-600 to-indigo-600 p-4 text-white shadow-md"><div class="flex items-center gap-3"><span class="text-4xl">${denied ? "🔕" : "🔔"}</span><span class="flex-1"><span class="block text-lg font-black">${denied ? "Notifications bloquées" : "Vérifie tes notifications"}</span><span class="text-sm text-white/85">${denied ? "Tu ne reçois rien de l'appli. On débloque en 1 minute ?" : "Ton téléphone n'a encore reçu aucune notification. Fais le test (10 s)."}</span></span></div>
      <div class="mt-3 grid ${denied ? "grid-cols-1" : "grid-cols-2"} gap-2">${denied ? `<button onclick="APP.notifHelp('denied')" class="press rounded-2xl bg-white py-3 font-black text-indigo-700">🔓 Débloquer</button>` : `<button onclick="APP.testNotif()" class="press rounded-2xl bg-white py-3 font-black text-indigo-700">📨 Tester</button><button onclick="APP.notifHelp()" class="press rounded-2xl bg-white/15 py-3 text-sm font-bold">🔕 Problème ?</button>`}</div></div>`;
  } catch { return ""; }
};
const notifCard = () => notifsOn() || ls.get("vac_push_dismiss") || (isIOS() && !isStandalone()) ? "" : `<div class="flex items-center gap-3 rounded-3xl bg-sky-50 p-4 shadow-sm"><span class="text-3xl">🔔</span><span class="flex-1"><span class="block font-black">Recevoir les notifications</span><span class="text-sm text-sky-800">Nouveaux sondages, messages, programme du lendemain</span></span>
  <span class="flex flex-col gap-1"><button onclick="APP.enableNotifs()" class="press rounded-xl bg-sky-600 px-3 py-2 text-xs font-bold text-white">Activer</button><button onclick="localStorage.setItem('vac_push_dismiss','1');APP.go('home')" class="text-[11px] font-bold text-sky-700">Plus tard</button></span></div>`;

// ---------- 7. Messages ----------
function viewMessages() {
  const list = [...S.data.messages].sort((a, b) => a.at - b.at).slice(-150);
  setTimeout(() => { const el = $("#msgEnd"); if (el) el.scrollIntoView(); }, 30);
  let lastDay = "";
  return `${back("Messages", "Les infos rapides du groupe")}
  <div class="space-y-2 pb-36">${list.map((m) => { const mine = m.fam === S.me; const p = person(m.person); const day = new Date(m.at).toLocaleDateString("fr-CH", { weekday: "long", day: "numeric", month: "long" }); const sep = day !== lastDay ? `<div class="py-2 text-center text-[11px] font-bold capitalize text-slate-400">${day}</div>` : ""; lastDay = day; return `${sep}<div class="flex ${mine ? "justify-end" : ""}"><div class="max-w-[80%] rounded-2xl px-3 py-2 shadow-sm ${mine ? "rounded-br-md bg-orange-500 text-white" : "rounded-bl-md bg-white"}">
    ${mine ? "" : `<div class="text-[11px] font-bold" style="color:${fam(m.fam).color}">${fi(fam(m.fam))} ${esc(p ? p.name : fam(m.fam).name)}</div>`}
    <div class="whitespace-pre-line text-[15px]">${m.important ? "📢 " : ""}${esc(m.text)}</div>
    <div class="mt-0.5 flex items-center justify-end gap-2 text-[10px] ${mine ? "text-white/70" : "text-slate-400"}">${new Date(m.at).toLocaleTimeString("fr-CH", { hour: "2-digit", minute: "2-digit" })}${mine ? `<button onclick="APP.delMsg('${m.id}')">✕</button>` : ""}</div></div></div>`; }).join("") || card(`<p class="py-4 text-center text-slate-500">Pas encore de message. Lance la discussion 👋</p>`)}<div id="msgEnd"></div></div>
  <form onsubmit="APP.sendMsg(event)" class="fixed inset-x-0 bottom-[68px] z-30 border-t border-slate-200 bg-white/95 px-3 py-2 backdrop-blur safe-b">
    <div class="mx-auto flex max-w-xl items-end gap-2"><label class="flex shrink-0 cursor-pointer flex-col items-center text-[10px] font-bold text-slate-500"><input type="checkbox" name="imp" class="peer hidden"><span class="grid h-11 w-11 place-items-center rounded-full bg-slate-100 text-lg peer-checked:bg-amber-300">📢</span>notifier</label>
    <textarea name="t" rows="1" placeholder="Écris un message…" oninput="this.style.height='auto';this.style.height=Math.min(this.scrollHeight,120)+'px'" class="min-w-0 flex-1 resize-none rounded-2xl bg-slate-100 px-4 py-3 outline-none"></textarea>
    <button class="press grid h-11 w-11 shrink-0 place-items-center rounded-full bg-orange-500 text-lg text-white">➤</button></div></form>`;
}
function sendMsg(e) {
  e.preventDefault(); const f = e.target; const text = f.t.value.trim(); if (!text) return;
  const important = f.imp.checked;
  save("messages", { id: uid(), text, fam: S.me, person: S.mePerson && S.mePerson !== "skip" ? S.mePerson : "", at: Date.now(), important }, true);
  if (important) { const p = person(S.mePerson); notify(`📢 ${p ? p.name : myFam().name}`, text); }
  setTimeout(() => { const t = document.querySelector("textarea[name=t]"); if (t) t.focus(); }, 30);
}
function delMsg(id) { if (confirm("Supprimer ce message ?")) remove("messages", id); }
function lastMsgCard() {
  const m = [...S.data.messages].sort((a, b) => b.at - a.at)[0];
  if (!m || Date.now() - m.at > 3 * 86400000) return "";
  const p = person(m.person);
  return `<button onclick="APP.go('more','msgs')" class="press flex w-full items-center gap-3 rounded-3xl bg-white p-4 text-left shadow-sm"><span class="text-3xl">💬</span><span class="min-w-0 flex-1"><span class="block text-xs font-bold" style="color:${fam(m.fam).color}">${fi(fam(m.fam))} ${esc(p ? p.name : fam(m.fam).name)}</span><span class="block truncate font-semibold">${m.important ? "📢 " : ""}${esc(m.text)}</span></span><span class="text-slate-300">›</span></button>`;
}

// ---------- 8. Corbeille & admin ----------
const isAdminMode = () => !!ls.get("vac_admin");
async function viewTrashLoad() {
  try { S.trash = await api("GET", null, "", "/api/trash"); } catch { S.trash = []; }
  if (S.tab === "more" && S.sub === "trash") renderView();
}
const COL_LABEL = { activities: "🎯 Activité", expenses: "💶 Dépense", shopping: "🛒 Course", comments: "💬 Commentaire", messages: "💬 Message", polls: "📊 Sondage", photos: "📸 Photo", meals: "🍝 Repas", payments: "💳 Paiement", families: "👨‍👩‍👧‍👦 Famille", challenges: "🏆 Défi", points: "🏆 Points", trips: "🚗 Trajet", chores: "🧹 Tâche" };
function trashTitle(t) { const x = t.item || {}; return x.title || x.label || x.text || x.question || x.name || x.menu || (x.amount ? fmtMoney(Number(x.amount), x.currency || "CHF") : "") || "élément"; }
function viewTrash() {
  if (!S.trash) { viewTrashLoad(); return `${back("Corbeille", "")}<p class="py-8 text-center text-slate-400">Chargement…</p>`; }
  return `${back("Corbeille", "Restaure ce qui a été supprimé par erreur")}
  <div class="space-y-2">${S.trash.map((t) => `<div class="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm"><div class="min-w-0 flex-1"><div class="text-[11px] font-bold text-slate-400">${COL_LABEL[t.col] || t.col} · ${new Date(t.deleted).toLocaleString("fr-CH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}${t.by ? ` · ${fi(fam(t.by))}` : ""}</div><div class="truncate font-bold">${esc(trashTitle(t))}</div></div>
    <button onclick="APP.restore('${t.col}','${t.id}')" class="press shrink-0 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-white">↩︎ Restaurer</button></div>`).join("") || card(`<p class="py-4 text-center text-slate-500">La corbeille est vide ✨</p>`)}</div>`;
}
async function restore(col, id) {
  try { await api("POST", { col, id }, "", "/api/trash"); S.trash = S.trash.filter((t) => !(t.col === col && t.id === id)); toast("Restauré ↩︎"); await load(true); renderView(); } catch { toast("⚠️ Impossible de restaurer"); }
}
function adminSheet() {
  if (isAdminMode() && S.sub !== "admin") { closeSheet(); return go("more", "admin"); }
  if (isAdminMode()) {
    sheet(`<h2 class="text-xl font-black">🔐 Mode admin actif</h2><p class="mt-2 text-sm text-slate-500">Tu peux modifier le prix de la villa, supprimer une famille ou un paiement.</p>
      <div class="mt-4 rounded-2xl bg-sky-50 p-3 text-sm text-sky-900"><b>🔔 Alertes organisateur</b><br>Tu reçois une notification quand une famille s'inscrit, ajoute des membres, propose une activité/un resto, ajoute une dépense, une photo, un message…</div>
      <button onclick="APP.enableNotifs()" class="press mt-2 w-full rounded-2xl bg-sky-600 py-3 font-bold text-white">${notifsOn() ? "🔔 Alertes actives · réactiver" : "🔔 Activer les alertes"}</button>
      <button onclick="APP.closeSheet();APP.go('more','suivi')" class="press mt-2 w-full rounded-2xl bg-orange-500 py-3 font-bold text-white">📋 Suivi des familles & relances</button>
      <button onclick="localStorage.removeItem('vac_admin');APP.closeSheet();APP.go('more')" class="press mt-4 w-full rounded-2xl bg-slate-200 py-3 font-bold">Quitter le mode admin</button>`);
    return;
  }
  sheet(`<h2 class="text-xl font-black">🔐 Mode admin</h2><p class="mt-1 text-sm text-slate-500">Réservé à l'organisateur : prix de la villa, suppression d'une famille ou d'un paiement.</p>
    <form onsubmit="APP.adminLogin(event)" class="mt-4 space-y-3"><input name="pin" inputmode="numeric" autocomplete="off" placeholder="Code admin" class="w-full rounded-2xl bg-slate-100 px-4 py-4 text-center text-2xl font-black tracking-widest">
    <button class="press w-full rounded-2xl bg-slate-900 py-4 font-bold text-white">Valider</button></form>`);
}
// Le mode admin (suivi des familles, connexions…) n'est gardé que si le serveur confirme le code admin
async function adminVerify() {
  try { const r = await api("GET", null, "", "/api/admin/check"); if (r && r.admin === false) throw new Error("403"); }
  catch (e) { if (String(e.message) === "403" || String(e.message) === "http 401" || e.message === "admin") { ls.del("vac_admin"); if (["suivi", "admin"].includes(S.sub)) go("more"); else render(); } }
}
async function adminLogin(e) {
  e.preventDefault(); const pin = e.target.pin.value.trim();
  ls.set("vac_admin", pin);
  try { const r = await api("GET", null, "", "/api/admin/check"); if (r.admin) { closeSheet(); toast("🔐 Mode admin activé"); if (notifsOn()) enableNotifs(true); go("more", "admin"); return; } } catch {}
  ls.del("vac_admin"); toast("Code admin incorrect");
}
async function delFamily(id) {
  if (!isAdminMode()) return toast("🔐 Réservé à l'admin");
  if (!confirm(`Supprimer ${fam(id).name} ? (restaurable depuis la corbeille)`)) return;
  closeSheet(); await remove("families", id);
}
// =====================================================================

// =====================================================================
// ---------- Compte à rebours animé ----------
const CD_MSGS = [
  "La piscine de 17 m vous attend déjà 🏊", "Pensez à la crème solaire… dans quelques mois 🧴", "Quelqu'un a proposé une activité ? Allez voter ! 🗳️",
  "Les pastèques mûrissent pour vous 🍉", "Le tennis en terre battue s'impatiente 🎾", "Mougins compte les jours aussi ☀️",
  "Qui fera le meilleur plongeon ? 🤽", "La plancha chauffe dans les starting-blocks 🔥", "Avez-vous fait vos pronostics ? 🔮",
  "Les îles de Lérins, c'est à 20 minutes ⛵", "Une glace à l'italienne à Antibes ? 🍦", "Le ping-pong attend son champion 🏓",
  "La Méditerranée est à ~25° en août 🌊", "Préparez vos meilleures blagues pour l'apéro 🍹", "Les cigales répètent leur concert 🦗",
  "Un hectare de terrain pour jouer ⛳", "Le marché Forville ouvre à 7h ! 🧺", "Qui sera le roi de la vaisselle ? 🧽",
  "Encore un peu de patience… 😎", "Le soleil a déjà réservé sa place 🌞", "Pensez à ajouter vos membres de famille 👨‍👩‍👧‍👦",
  "Monaco n'est qu'à 50 minutes 🏎️", "Une partie de pétanque sur la place ? 🎯", "Les tongs sont-elles prêtes ? 🩴",
  "Proposez votre resto préféré 🍽️", "Le pool house a sa propre cuisine 🍳", "Vous avez le droit de rêver de la piscine 💭",
];
const pad2 = (n) => String(n).padStart(2, "0");
function countdownHTML() {
  const now = new Date();
  if (now < START) {
    const ms = START - now, d = Math.floor(ms / 86400000);
    const dayIdx = Math.floor(now.getTime() / 86400000);
    const msg = d === 0 ? "C'est AUJOURD'HUI ! 🎉🚗" : d === 1 ? "Demain on part ! Les valises sont prêtes ? 🧳" : d <= 7 ? `Plus que ${d} dodos ! 😴` : CD_MSGS[dayIdx % CD_MSGS.length];
    const total = START - new Date("2026-11-29T00:00:00+01:00"), pct = Math.max(2, Math.min(100, 100 - (ms / total) * 100));
    return `<div class="flex items-end gap-3"><div class="cd-pop text-6xl font-black leading-none">J-${d}</div>
        <div id="cdClock" class="mb-1 font-mono text-lg font-bold tabular-nums text-white/90">${cdClock()}</div></div>
      <div class="mt-2 text-white/90 cd-fade">${msg}</div>
      <div class="mt-3 h-2 overflow-hidden rounded-full bg-white/25"><div class="cd-bar h-full rounded-full bg-white" style="width:${pct}%"></div></div>
      <div class="mt-1 flex justify-between text-[10px] font-bold text-white/70"><span>Aujourd'hui</span><span>🏡 7 août, 17h30</span></div>`;
  }
  if (now < END) { const d = Math.floor((now - new Date("2027-08-07T00:00:00+02:00")) / 86400000) + 1; return `<div class="cd-pop text-6xl font-black">Jour ${d}</div><div class="text-white/90">${["Bienvenue à la villa ! 🏡", "Première journée complète ☀️", "Le rythme est pris 😎", "Mi-parcours, on profite ! 🌊", "Encore plein de souvenirs à faire 📸", "Avant-dernier jour, on en profite à fond 🎉", "Dernière soirée ensemble 💛", "Bon retour ! 🚗"][d - 1] || "Profitez ! ☀️"}</div>`; }
  return `<div class="text-3xl font-black">C'était génial 💛</div><div class="text-white/90">Vivement la prochaine !</div>`;
}
function cdClock() { const ms = Math.max(0, START - new Date()); const h = Math.floor(ms / 3600000) % 24, m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60; return `${pad2(h)}:${pad2(m)}:${pad2(s)}`; }
setInterval(() => { const el = document.getElementById("cdClock"); if (el) el.textContent = cdClock(); }, 1000);

// ---------- Pronostics ----------
const BET_IDEAS = [
  { q: "🏊 Qui tombera (ou sera poussé) dans la piscine le premier ?", type: "person" },
  { q: "🍉 Combien de pastèques allons-nous manger ?", type: "number" },
  { q: "😴 Qui se lèvera le plus tard ?", type: "person" },
  { q: "🍦 Combien de glaces au total ?", type: "number" },
  { q: "🦞 Combien de coups de soleil dans le groupe ?", type: "number" },
  { q: "🏆 Quelle famille gagnera les défis ?", type: "family" },
  { q: "🔑 Qui perdra quelque chose en premier ?", type: "person" },
  { q: "🌊 Température max de la mer (°C) ?", type: "number" },
  { q: "🎾 Qui gagnera le tournoi de tennis ?", type: "person" },
  { q: "🍕 Combien de pizzas commandées ?", type: "number" },
];
const BET_TYPES = { person: "👤 Une personne", number: "🔢 Un nombre", family: "👨‍👩‍👧 Une famille" };
const betWho = () => (S.mePerson && S.mePerson !== "skip" ? S.mePerson : S.me);
const whoLabel = (w) => { const p = person(w); if (p) return `${fi(fam(p.fam))} ${esc(p.name)}`; const f = fams().find((x) => x.id === w); return f ? `${fi(f)} ${esc(f.name)}` : "?"; };
const betAnswers = (bid) => S.data.betanswers.filter((a) => a.betId === bid);
const myBet = (bid) => S.data.betanswers.find((a) => a.betId === bid && a.who === betWho());
function betWinners(b) {
  if (b.result == null || b.result === "") return [];
  const ans = betAnswers(b.id);
  if (b.type === "number") {
    const r = Number(b.result); if (!ans.length || isNaN(r)) return [];
    const best = Math.min(...ans.map((a) => Math.abs(Number(a.value) - r)));
    return ans.filter((a) => Math.abs(Number(a.value) - r) === best).map((a) => a.who);
  }
  return ans.filter((a) => a.value === b.result).map((a) => a.who);
}
const valLabel = (b, v) => (b.type === "number" ? `<b>${esc(v)}</b>` : whoLabel(v));
function betScores() { const sc = {}; S.data.bets.forEach((b) => betWinners(b).forEach((w) => { sc[w] = (sc[w] || 0) + 1; })); return sc; }
const betsTodo = () => S.data.bets.filter((b) => (b.result == null || b.result === "") && !myBet(b.id)).length;
function viewBets() {
  const open = S.data.bets.filter((b) => b.result == null || b.result === "").sort((a, b) => a.createdAt - b.createdAt);
  const done = S.data.bets.filter((b) => b.result != null && b.result !== "");
  const sc = betScores(), ranking = Object.entries(sc).sort((a, b) => b[1] - a[1]);
  const used = new Set(S.data.bets.map((b) => b.question));
  return `${back("Pronostics", "On parie maintenant, on vérifie à la fin 🔮")}
  <button onclick="APP.newBet()" class="press mb-4 w-full rounded-2xl bg-violet-600 py-4 font-bold text-white shadow-lg shadow-violet-600/30">＋ Nouveau pronostic</button>
  ${ranking.length ? card(`<div class="mb-2 font-black">🏆 Les meilleurs devins</div>${ranking.map(([w, n], i) => `<div class="flex items-center justify-between py-1"><span>${["🥇", "🥈", "🥉"][i] || "•"} ${whoLabel(w)}</span><span class="font-black">${n} ✓</span></div>`).join("")}`, "mb-4") : ""}
  <div class="space-y-3">${open.map((b) => betCard(b)).join("")}</div>
  ${!open.length && !done.length ? card(`<p class="py-2 text-center text-slate-500">Aucun pronostic. Pioche une idée 👇</p>`) : ""}
  ${BET_IDEAS.filter((x) => !used.has(x.q)).length ? `<div class="mb-2 mt-5 text-xs font-black uppercase tracking-wider text-slate-400">💡 Idées en un clic</div><div class="flex flex-wrap gap-2">${BET_IDEAS.map((x, i) => used.has(x.q) ? "" : `<button onclick="APP.addBetIdea(${i})" class="press rounded-full bg-white px-3 py-2 text-left text-xs font-bold shadow-sm">${esc(x.q)}</button>`).join("")}</div>` : ""}
  ${done.length ? `<div class="mb-2 mt-6 text-xs font-black uppercase tracking-wider text-slate-400">✅ Résultats</div><div class="space-y-3">${done.map((b) => betCard(b)).join("")}</div>` : ""}`;
}
function betCard(b) {
  const ans = betAnswers(b.id), mine = myBet(b.id), revealed = b.result != null && b.result !== "";
  const winners = betWinners(b);
  return `<div class="rounded-3xl bg-white p-4 shadow-sm ${revealed ? "" : "border-l-4 border-violet-500"}">
    <div class="flex items-start justify-between gap-2"><div class="font-black leading-tight">${esc(b.question)}</div><span class="shrink-0 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700">${ans.length} prono${ans.length > 1 ? "s" : ""}</span></div>
    ${revealed ? `<div class="mt-2 rounded-2xl bg-emerald-50 p-3 text-sm"><div class="font-bold text-emerald-800">Réponse : ${valLabel(b, b.result)}</div>
        <div class="mt-1 text-emerald-700">${winners.length ? `🏆 ${winners.map(whoLabel).join(", ")}` : "Personne n'a trouvé 😅"}</div></div>
      <div class="mt-2 flex flex-wrap gap-1">${ans.map((a) => `<span class="rounded-full ${winners.includes(a.who) ? "bg-amber-100" : "bg-slate-100"} px-2 py-0.5 text-xs">${whoLabel(a.who)} → ${b.type === "number" ? esc(a.value) : whoLabel(a.value)}</span>`).join("")}</div>`
    : `<div class="mt-2 text-sm ${mine ? "text-emerald-700" : "text-violet-700"} font-semibold">${mine ? `✓ Ton prono : ${valLabel(b, mine.value)} <span class="text-xs text-slate-400">(caché aux autres)</span>` : "Tu n'as pas encore parié"}</div>
      <div class="mt-3 grid grid-cols-2 gap-2"><button onclick="APP.answerBet('${b.id}')" class="press rounded-2xl bg-violet-600 py-2.5 text-sm font-bold text-white">${mine ? "Changer" : "🔮 Parier"}</button>
      <button onclick="APP.revealBet('${b.id}')" class="press rounded-2xl bg-slate-100 py-2.5 text-sm font-bold">✅ Résultat</button></div>`}
  </div>`;
}
function newBet() {
  sheet(`<h2 class="text-xl font-black">🔮 Nouveau pronostic</h2><form onsubmit="APP.saveBet(event)" class="mt-4 space-y-4">
    ${field("q", "La question *", "", "Ex : Qui chantera le premier au karaoké ?", true)}
    <div><div class="mb-2 text-sm font-bold text-slate-600">On répond par…</div><div class="grid grid-cols-3 gap-2">${Object.entries(BET_TYPES).map(([k, l], i) => `<label class="cursor-pointer"><input type="radio" name="type" value="${k}" ${i === 0 ? "checked" : ""} class="peer hidden"><span class="block rounded-2xl bg-slate-100 py-3 text-center text-xs font-bold peer-checked:bg-violet-600 peer-checked:text-white">${l}</span></label>`).join("")}</div></div>
    <button class="press w-full rounded-2xl bg-slate-900 py-4 font-bold text-white">Créer</button></form>`);
}
function saveBet(e) { e.preventDefault(); const f = e.target; closeSheet(); addBet(f.q.value.trim(), f.type.value); }
function addBet(question, type) { if (!question) return; save("bets", { id: uid(), question, type, by: S.me, createdAt: Date.now(), result: null }, true); toast("🔮 Pronostic créé"); notify("🔮 Nouveau pronostic", question); }
function addBetIdea(i) { const x = BET_IDEAS[i]; addBet(x.q, x.type); }
function choicesFor(type) {
  if (type === "family") return fams().map((f) => [f.id, `${fi(f)} ${f.name}`]);
  return fams().flatMap((f) => (f.members || []).map((m) => [m.id, `${fi(f)} ${m.name}`]));
}
function answerBet(bid) {
  const b = S.data.bets.find((x) => x.id === bid); const mine = myBet(bid);
  const body = b.type === "number"
    ? `<input name="v" type="number" inputmode="decimal" step="any" required value="${esc(mine?.value ?? "")}" class="w-full rounded-2xl bg-slate-100 px-4 py-4 text-center text-3xl font-black">`
    : `<div class="grid grid-cols-2 gap-2">${choicesFor(b.type).map(([id, l]) => `<label class="cursor-pointer"><input type="radio" name="v" value="${id}" ${mine?.value === id ? "checked" : ""} class="peer hidden" required><span class="block rounded-2xl bg-slate-100 p-3 text-sm font-bold peer-checked:bg-violet-600 peer-checked:text-white">${esc(l)}</span></label>`).join("") || `<p class="col-span-2 text-sm text-slate-500">Ajoutez d'abord les membres des familles.</p>`}</div>`;
  sheet(`<h2 class="text-xl font-black leading-tight">${esc(b.question)}</h2><p class="text-sm text-slate-500">Ton pronostic reste caché jusqu'au résultat 🤫</p>
    <form onsubmit="APP.saveAnswer(event,'${bid}')" class="mt-4 space-y-4">${body}<button class="press w-full rounded-2xl bg-violet-600 py-4 font-bold text-white">🔮 Valider</button></form>`);
}
function saveAnswer(e, bid) {
  e.preventDefault(); const f = e.target; const v = f.querySelector("[name=v]:checked")?.value ?? f.v.value;
  if (v === "" || v == null) return; closeSheet();
  save("betanswers", { id: `${bid}__${betWho()}`, betId: bid, who: betWho(), value: String(v), at: Date.now() }, true); toast("🔮 Pari enregistré");
}
function revealBet(bid) {
  const b = S.data.bets.find((x) => x.id === bid);
  const body = b.type === "number"
    ? `<input name="r" type="number" inputmode="decimal" step="any" required class="w-full rounded-2xl bg-slate-100 px-4 py-4 text-center text-3xl font-black">`
    : `<div class="grid grid-cols-2 gap-2">${choicesFor(b.type).map(([id, l]) => `<label class="cursor-pointer"><input type="radio" name="r" value="${id}" class="peer hidden" required><span class="block rounded-2xl bg-slate-100 p-3 text-sm font-bold peer-checked:bg-emerald-600 peer-checked:text-white">${esc(l)}</span></label>`).join("")}</div>`;
  sheet(`<h2 class="text-xl font-black leading-tight">✅ Résultat</h2><p class="text-sm text-slate-500">${esc(b.question)}</p>
    <form onsubmit="APP.saveResult(event,'${bid}')" class="mt-4 space-y-4">${body}<p class="text-xs text-slate-400">À faire à la fin des vacances : tous les pronostics seront dévoilés.</p>
    <button class="press w-full rounded-2xl bg-emerald-600 py-4 font-bold text-white">Dévoiler les pronostics 🎉</button>
    <button type="button" onclick="if(confirm('Supprimer ce pronostic ?')){APP.closeSheet();APP.remove('bets','${bid}')}" class="w-full py-2 text-sm font-bold text-rose-600">Supprimer le pronostic</button></form>`);
}
function saveResult(e, bid) {
  e.preventDefault(); const f = e.target; const r = f.querySelector("[name=r]:checked")?.value ?? f.r.value; if (r === "" || r == null) return;
  const b = S.data.bets.find((x) => x.id === bid); closeSheet();
  save("bets", { ...b, result: String(r), revealedAt: Date.now() }, true);
  const w = betWinners({ ...b, result: String(r) });
  toast(w.length ? `🏆 Bravo ${w.map((x) => (person(x) || fam(x)).name).join(", ")} !` : "Personne n'avait trouvé 😅");
  notify("🔮 Résultat du pronostic", `${b.question} → ${b.type === "number" ? r : (person(r) || fam(r)).name}`);
}
// =====================================================================

// =====================================================================
// ---------- Espace famille (privé) ----------
const PACK_TEMPLATE = {
  "🪪 Papiers": ["Cartes d'identité / passeports", "Carte d'assurance maladie européenne", "Permis de conduire", "Carte grise + assurance voiture", "Confirmation de réservation villa", "Cartes bancaires + un peu d'euros"],
  "👕 Vêtements": ["T-shirts", "Shorts", "Sous-vêtements", "Pyjamas", "Pull léger pour le soir", "Tenue pour le resto", "Tongs / sandales", "Baskets"],
  "🏖️ Plage & piscine": ["Maillots de bain", "Serviettes de plage", "Crème solaire", "Après-soleil", "Lunettes de soleil", "Chapeaux / casquettes", "Brassards / bouées enfants", "Masques & tubas", "Sac de plage"],
  "🧴 Toilette": ["Brosses à dents + dentifrice", "Gel douche / shampoing", "Déodorant", "Rasoir", "Brosse à cheveux"],
  "💊 Santé": ["Trousse à pharmacie", "Médicaments habituels", "Anti-moustiques", "Pansements", "Paracétamol"],
  "🔌 Électronique": ["Chargeurs de téléphone", "Batterie externe", "Écouteurs", "Enceinte bluetooth", "Rallonge multiprise"],
  "🎲 Jeux & loisirs": ["Jeux de société", "Jeu de cartes", "Livres", "Raquettes de ping-pong", "Ballon"],
  "🧒 Enfants": ["Doudous", "Tablette + jeux", "Gourdes", "Chapeau anti-UV"],
};
const famItems = (list) => S.data.famitems.filter((x) => x.fam === S.me && x.list === list);
function viewFamSpace() {
  const tab = S.famTab || "valise";
  const f = myFam();
  const seg = (id, l, n) => `<button onclick="APP.famTab('${id}')" class="press flex-1 rounded-xl py-2.5 text-sm font-bold ${tab === id ? "bg-white shadow-sm" : "text-slate-500"}">${l}${n ? ` <span class="text-xs text-slate-400">${n}</span>` : ""}</button>`;
  const v = famItems("valise"), a = famItems("achats");
  return `${back(`${fi(f)} Espace ${esc(f.name)}`, "")}
  <div class="-mt-3 mb-4 flex items-start gap-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900"><span class="text-lg">🔒</span><span><b>Page personnelle de ${esc(f.name)}.</b> Les autres familles ne la voient pas dans l'appli. Tous les membres de votre famille peuvent la compléter.</span></div>
  <div class="mb-4 flex gap-1 rounded-2xl bg-slate-200/70 p-1">${seg("valise", "🧳 Valises", `${v.filter((x) => x.done).length}/${v.length}`)}${seg("achats", "🛍️ Achats", a.filter((x) => !x.done).length ? `${a.filter((x) => !x.done).length}` : "")}</div>
  ${tab === "valise" ? famPacking(v) : famShopping(a)}`;
}
function famPacking(items) {
  const done = items.filter((x) => x.done).length, pct = items.length ? Math.round((done / items.length) * 100) : 0;
  const cats = [...Object.keys(PACK_TEMPLATE), "📦 Autres"];
  const groups = {}; items.forEach((x) => (groups[x.cat || "📦 Autres"] ||= []).push(x));
  const members = myFam().members || [];
  return `${items.length ? card(`<div class="flex items-center justify-between"><div class="font-black">${pct === 100 ? "🎉 Valises prêtes !" : "Préparation"}</div><div class="text-sm font-black text-orange-600">${done}/${items.length}</div></div><div class="mt-2 h-3 overflow-hidden rounded-full bg-slate-100"><div class="h-full rounded-full bg-gradient-to-r from-orange-400 to-emerald-500" style="width:${pct}%"></div></div>`, "mb-4") : ""}
  <form onsubmit="APP.addFamItem(event,'valise')" class="mb-1 flex gap-2"><input name="t" placeholder="Ajouter à la valise…" autocomplete="off" autocorrect="off" oninput="APP.famType('valise',this.value)" class="min-w-0 flex-1 rounded-2xl bg-white px-4 py-3.5 shadow-sm outline-none focus:ring-2 focus:ring-orange-300">

    <button class="press rounded-2xl bg-orange-500 px-4 text-xl font-black text-white">＋</button></form>
  <div id="famSug" class="mb-4"></div>
  ${!items.length ? card(`<div class="py-4 text-center"><div class="text-5xl">🧳</div><p class="mt-2 font-bold">Liste de valise vide</p><p class="text-sm text-slate-500">Partez d'une liste type (papiers, plage, santé…) puis adaptez-la.</p><div class="mt-4">${btn("✨ Remplir avec la liste type", "APP.fillPacking()", "bg-orange-500 text-white")}</div></div>`) : ""}
  ${cats.filter((c) => groups[c]).map((c) => card(`<div class="mb-1 flex items-center justify-between"><div class="font-black">${c}</div><span class="text-xs font-bold text-slate-400">${groups[c].filter((x) => x.done).length}/${groups[c].length}</span></div>
    ${groups[c].sort((a, b) => a.done - b.done || a.createdAt - b.createdAt).map((x) => `<div class="flex items-center gap-3 border-t border-slate-100 py-2 first:border-0">
      <button onclick="APP.toggleFamItem('${x.id}')" class="press grid h-8 w-8 shrink-0 place-items-center rounded-lg border-2 ${x.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300"}">${x.done ? "✓" : ""}</button>
      <span class="flex-1 ${x.done ? "text-slate-400 line-through" : "font-semibold"}">${esc(x.text)}</span>
      ${members.length ? `<button onclick="APP.assignFamItem('${x.id}')" class="shrink-0 rounded-full ${x.who ? "bg-orange-50 text-orange-700" : "bg-slate-100 text-slate-400"} px-2 py-0.5 text-[11px] font-bold">${x.who && person(x.who) ? esc(person(x.who).name) : "qui ?"}</button>` : ""}
      <button onclick="APP.remove('famitems','${x.id}')" class="px-1 text-slate-300">✕</button></div>`).join("")}`, "mb-3")).join("")}
  ${items.length && done ? `<button onclick="APP.resetPacking()" class="w-full py-2 text-xs font-bold text-slate-400">Tout décocher (pour le retour 🔁)</button>` : ""}`;
}
function famShopping(items) {
  const todo = items.filter((x) => !x.done), done = items.filter((x) => x.done);
  const spent = done.reduce((n, x) => n + (Number(x.price) || 0), 0);
  return `<form onsubmit="APP.addFamItem(event,'achats')" class="mb-1 flex gap-2"><input name="t" placeholder="À acheter avant le départ…" autocomplete="off" autocorrect="off" oninput="APP.famType('achats',this.value)" class="min-w-0 flex-1 rounded-2xl bg-white px-4 py-3.5 shadow-sm outline-none focus:ring-2 focus:ring-orange-300"><button class="press rounded-2xl bg-orange-500 px-4 text-xl font-black text-white">＋</button></form>
  <div id="famSug" class="mb-4"></div>
  ${card(`<div class="mb-1 font-black">🛍️ À acheter</div>${todo.map((x) => `<div class="flex items-center gap-3 border-t border-slate-100 py-2.5 first:border-0">
      <button onclick="APP.buyFamItem('${x.id}')" class="press grid h-8 w-8 shrink-0 place-items-center rounded-lg border-2 border-slate-300"></button>
      <span class="flex-1 font-semibold">${esc(x.text)}</span><button onclick="APP.remove('famitems','${x.id}')" class="px-1 text-slate-300">✕</button></div>`).join("") || `<p class="py-2 text-sm text-slate-400">Rien à acheter 👍 (ex : nouveaux maillots, crème solaire, gourdes…)</p>`}`, "mb-3")}
  ${done.length ? card(`<div class="mb-1 flex items-center justify-between"><div class="font-black">✅ Achats effectués</div>${spent ? `<div class="text-sm font-black">${fmtMoney(spent, "CHF")}</div>` : ""}</div>${done.sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).map((x) => `<div class="flex items-center gap-3 border-t border-slate-100 py-2 first:border-0">
      <button onclick="APP.toggleFamItem('${x.id}')" class="press grid h-8 w-8 shrink-0 place-items-center rounded-lg border-2 border-emerald-500 bg-emerald-500 text-white">✓</button>
      <span class="flex-1 text-slate-500">${esc(x.text)}${x.who && person(x.who) ? ` <span class="text-xs">· ${esc(person(x.who).name)}</span>` : ""}</span>${x.price ? `<span class="text-sm font-bold">${fmtMoney(Number(x.price), "CHF")}</span>` : ""}</div>`).join("")}`) : ""}`;
}
let PACK_FLAT = null;
function famSource(list) {
  if (!PACK_FLAT) { PACK_FLAT = []; Object.entries(PACK_TEMPLATE).forEach(([cat, arr]) => arr.forEach((name) => PACK_FLAT.push({ name, cat, emoji: cat.split(" ")[0], key: normTxt(name) }))); }
  const shop = catList().map((c) => ({ name: c.name, cat: "📦 Autres", emoji: c.emoji, key: c.key }));
  return list === "valise" ? [...PACK_FLAT, ...shop] : [...shop, ...PACK_FLAT.map((x) => ({ ...x, cat: "" }))];
}
function famRank(list, q) {
  const seen = new Set();
  const src = famSource(list).map((x, i) => ({ ...x, i }));
  const wordStart = (k) => k.split(/[^a-z0-9]+/).some((w) => w.startsWith(q));
  return src.filter((x) => x.key.includes(q) && !seen.has(x.key) && seen.add(x.key))
    .sort((a, b) => (b.key.startsWith(q) - a.key.startsWith(q)) || (wordStart(b.key) - wordStart(a.key)) || (list === "valise" ? a.i - b.i : a.name.length - b.name.length));
}
function famCatFor(name) { const k = normTxt(name); const hit = famSource("valise").find((x) => x.key === k || x.key.startsWith(k) || k.startsWith(x.key)); return hit && hit.cat ? hit.cat : "📦 Autres"; }
function famType(list, v) {
  const box = $("#famSug"); if (!box) return;
  const q = normTxt(v); if (!q) { box.innerHTML = ""; return; }
  const have = new Set(famItems(list).map((x) => normTxt(x.text)));
  const res = famRank(list, q).slice(0, 8);
  const exact = res.some((x) => x.key === q);
  const tiles = [...res, ...(exact ? [] : [{ name: v.trim().charAt(0).toUpperCase() + v.trim().slice(1), emoji: "➕", cat: list === "valise" ? famCatFor(v) : "", custom: true }])];
  box.innerHTML = `<div class="flex flex-wrap gap-2">${tiles.map((x) => { const has = have.has(normTxt(x.name)); return `<button type="button" onclick="APP.famPick('${list}','${esc(x.name).replace(/'/g, "\\'")}','${esc(x.cat || "")}')" class="press rounded-full px-3 py-2 text-sm font-bold ${has ? "bg-emerald-100 text-emerald-700" : x.custom ? "border-2 border-dashed border-orange-300 bg-white" : "bg-white shadow-sm"}">${x.emoji} ${esc(x.name)}${has ? " ✓" : ""}</button>`; }).join("")}</div>`;
}
function famPick(list, name, cat) {
  vibrate();
  const k = normTxt(name);
  if (famItems(list).some((x) => normTxt(x.text) === k && !x.done)) { toast("Déjà dans la liste ✓"); }
  else save("famitems", { id: uid(), fam: S.me, list, text: name, cat: list === "valise" ? cat || famCatFor(name) : "", done: false, by: betWho(), createdAt: Date.now() }, true);
  setTimeout(() => { const i = document.querySelector("form [name=t]"); if (i) { i.value = ""; i.focus(); } const b = $("#famSug"); if (b) b.innerHTML = ""; }, 20);
}
function addFamItem(e, list) {
  e.preventDefault(); const f = e.target; const text = f.t.value.trim(); if (!text) return;
  text.split(/[\n,;]+/).map((t) => t.trim()).filter(Boolean).forEach((t) => { const q = normTxt(t); const hit = q.length >= 3 ? famRank(list, q)[0] : null; famPick(list, hit ? hit.name : t.charAt(0).toUpperCase() + t.slice(1), hit ? hit.cat : ""); });
}
function fillPacking() {
  const kids = famCounts(myFam()).kids > 0; let n = 0;
  Object.entries(PACK_TEMPLATE).forEach(([cat, arr]) => { if (cat.includes("Enfants") && !kids) return; arr.forEach((t) => { if (!kids && /enfant/i.test(t)) return; save("famitems", { id: uid(), fam: S.me, list: "valise", text: t, cat, done: false, by: betWho(), createdAt: Date.now() + n++ }, true); }); });
  toast(`🧳 ${n} éléments ajoutés`);
}
function toggleFamItem(id) { vibrate(); const x = S.data.famitems.find((i) => i.id === id); if (x) save("famitems", { ...x, done: !x.done, doneAt: Date.now() }, true); }
function buyFamItem(id) {
  const x = S.data.famitems.find((i) => i.id === id);
  sheet(`<h2 class="text-xl font-black">✅ ${esc(x.text)}</h2><p class="text-sm text-slate-500">Acheté ! Combien ça a coûté ? (facultatif)</p>
    <form onsubmit="APP.saveBuy(event,'${id}')" class="mt-4 space-y-3"><input name="p" inputmode="decimal" placeholder="Prix en CHF" class="w-full rounded-2xl bg-slate-100 px-4 py-4 text-center text-2xl font-black">
    <button class="press w-full rounded-2xl bg-emerald-600 py-4 font-bold text-white">C'est acheté ✓</button></form>`);
}
function saveBuy(e, id) { e.preventDefault(); const x = S.data.famitems.find((i) => i.id === id); const price = parseFloat(String(e.target.p.value).replace(",", ".")) || 0; closeSheet(); save("famitems", { ...x, done: true, price, who: betWho(), doneAt: Date.now() }, true); toast("✅ Achat noté"); }
function assignFamItem(id) {
  const x = S.data.famitems.find((i) => i.id === id);
  sheet(`<h2 class="text-xl font-black">Qui s'en occupe ?</h2><p class="text-sm text-slate-500">${esc(x.text)}</p>
    <div class="mt-4 grid grid-cols-2 gap-2">${(myFam().members || []).map((m) => `<button onclick="APP.setFamWho('${id}','${m.id}')" class="press rounded-2xl bg-slate-100 p-3 text-left font-bold ${x.who === m.id ? "ring-2 ring-orange-400" : ""}">${m.type === "enfant" ? "🧒" : "🧑"} ${esc(m.name)}</button>`).join("")}
    <button onclick="APP.setFamWho('${id}','')" class="press rounded-2xl bg-slate-50 p-3 text-left text-sm font-bold text-slate-400">Personne</button></div>`);
}
function setFamWho(id, who) { const x = S.data.famitems.find((i) => i.id === id); closeSheet(); save("famitems", { ...x, who }, true); }
function resetPacking() { if (!confirm("Tout décocher pour refaire les valises au retour ?")) return; famItems("valise").filter((x) => x.done).forEach((x) => save("famitems", { ...x, done: false }, true)); }
function famSpaceCard() {
  const v = famItems("valise"), a = famItems("achats").filter((x) => !x.done);
  const f = myFam();
  return `<button onclick="APP.go('more','famspace')" class="press flex w-full items-center gap-4 rounded-3xl bg-white p-4 text-left shadow-sm" style="border-left:6px solid ${f.color}"><span class="text-3xl">${fi(f)}</span><span class="flex-1"><span class="block font-black">Espace ${esc(f.name)} 🔒</span><span class="text-sm text-slate-500">🧳 ${v.length ? `${v.filter((x) => x.done).length}/${v.length} prêts` : "Valises à préparer"}${a.length ? ` · 🛍️ ${a.length} à acheter` : ""}</span></span><span class="text-xl text-slate-300">›</span></button>`;
}
// =====================================================================

// =====================================================================
// ---------- 📍 Où sont-ils ? (géolocalisation volontaire) ----------
const geoOn = () => { try { return localStorage.getItem("geoShare") === "1"; } catch { return false; } };
let geoWatch = null, geoLast = null;
function geoAgo(t) { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "à l'instant" : m < 60 ? `il y a ${m} min` : `il y a ${Math.round(m / 60)} h`; }
function geoKm(a, b, c, d) { const R = 6371, r = Math.PI / 180, x = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); }
function geoSend(pos) {
  const { latitude: lat, longitude: lon, accuracy } = pos.coords;
  if (geoLast && Date.now() - geoLast.at < 120000 && geoKm(lat, lon, geoLast.lat, geoLast.lon) < 0.1) return;
  geoLast = { lat, lon, at: Date.now() };
  const who = meWho();
  const item = { id: who, who, fam: S.me, lat, lon, acc: Math.round(accuracy || 0), at: Date.now() };
  const i = S.data.locs.findIndex((x) => x.id === who); if (i >= 0) S.data.locs[i] = item; else S.data.locs.push(item);
  api("PUT", { col: "locs", item }).catch(() => {});
}
function geoStart() {
  if (!navigator.geolocation || geoWatch != null || !geoOn()) return;
  geoWatch = navigator.geolocation.watchPosition(geoSend, (e) => { if (e.code === 1) { try { localStorage.removeItem("geoShare"); } catch {} geoStop(); toast("📍 Localisation refusée : autorise-la dans les réglages du téléphone"); renderView(); } }, { enableHighAccuracy: true, maximumAge: 60000, timeout: 30000 });
}
function geoStop() { if (geoWatch != null) navigator.geolocation.clearWatch(geoWatch); geoWatch = null; geoLast = null; }
function geoToggle() {
  if (geoOn()) {
    try { localStorage.removeItem("geoShare"); } catch {}
    geoStop(); save("locs", { id: meWho(), who: meWho(), fam: S.me, at: 0 }, true); toast("📍 Position masquée"); renderView(); return;
  }
  if (!navigator.geolocation) return toast("Localisation non disponible sur ce téléphone");
  if (!S.mePerson || S.mePerson === "skip") return toast("Identifie-toi d'abord (en haut à droite)");
  try { localStorage.setItem("geoShare", "1"); } catch {}
  navigator.geolocation.getCurrentPosition((p) => { geoLast = null; geoSend(p); toast("📍 Position partagée avec le groupe"); geoStart(); renderView(); },
    () => { try { localStorage.removeItem("geoShare"); } catch {} toast("📍 Localisation refusée : autorise-la dans les réglages du téléphone"); renderView(); }, { enableHighAccuracy: true, timeout: 30000 });
}
function geoRefresh() { navigator.geolocation?.getCurrentPosition((p) => { geoLast = null; geoSend(p); toast("📍 Position mise à jour"); }, () => toast("Impossible d'obtenir la position"), { enableHighAccuracy: true, timeout: 30000 }); }
const geoList = () => S.data.locs.filter((l) => Date.now() - l.at < 12 * 3600000 && person(l.who)).sort((a, b) => b.at - a.at);
function viewGeo() {
  const on = geoOn(), v = settings().villa, list = geoList();
  return `${back("Où sont-ils ?", `${list.length} personne${list.length > 1 ? "s" : ""} visible${list.length > 1 ? "s" : ""}`)}
  ${card(`<div class="flex items-center gap-3"><span class="text-3xl">📍</span><div class="flex-1"><div class="font-black">Partager ma position</div><div class="text-xs text-slate-500">${on ? "Activé : le groupe voit où tu es" : "Désactivé : personne ne voit où tu es"}</div></div>
    <button onclick="APP.geoToggle()" class="press relative h-8 w-14 shrink-0 rounded-full ${on ? "bg-emerald-500" : "bg-slate-300"}"><span class="absolute top-1 ${on ? "left-7" : "left-1"} h-6 w-6 rounded-full bg-white shadow transition-all"></span></button></div>
    ${on ? `<button onclick="APP.geoRefresh()" class="press mt-3 w-full rounded-2xl bg-slate-100 py-3 text-sm font-bold">🔄 Mettre à jour ma position</button>` : ""}
    <p class="mt-3 rounded-2xl bg-sky-50 p-3 text-xs text-sky-900">ℹ️ Chacun choisit d'activer ou non. La position se met à jour <b>quand l'appli est ouverte</b> (pas en arrière-plan) et disparaît après 12 h. Tu peux la masquer à tout moment.</p>`)}
  <div class="relative mt-3 h-[45vh] overflow-hidden rounded-3xl bg-slate-200 shadow-sm"><div id="geomap" class="absolute inset-0"></div><div class="absolute bottom-3 right-3 z-[500]">${styleBtn()}</div></div>
  ${list.length ? card(list.map((l) => { const p = person(l.who), f = fam(l.fam) || {}, km = v.lat ? geoKm(v.lat, v.lon, l.lat, l.lon) : null;
    return `<div class="flex items-center gap-3 border-t border-slate-100 py-2.5 first:border-0"><span class="text-2xl">${fi(f)}</span><div class="flex-1"><div class="font-bold">${esc(p.name)}</div><div class="text-xs text-slate-500">${km != null ? (km < 0.2 ? "🏡 À la villa" : `${km < 10 ? km.toFixed(1) : Math.round(km)} km de la villa`) : ""} · ${geoAgo(l.at)}</div></div><a href="https://maps.apple.com/?daddr=${l.lat},${l.lon}" target="_blank" class="press rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold">🧭 Y aller</a></div>`; }).join(""), "mt-3")
  : `<p class="mt-3 text-center text-sm text-slate-400">Personne ne partage sa position pour l'instant.</p>`}`;
}
async function initGeoMap() {
  const el = $("#geomap"); if (!el || el._done) return; el._done = true;
  const v = settings().villa;
  let map; try { map = await makeMap(el, "geo", v.lat, v.lon, 12); } catch { return mapFail(el); }
  const pin = (html, cls) => `<div style="transform:translate(-50%,-100%)" class="whitespace-nowrap rounded-full ${cls} px-2 py-1 text-xs font-bold shadow-lg">${html}</div>`;
  map.add(v.lat, v.lon, pin("🏡 Villa", "bg-slate-900 text-white"), null, 1000);
  const pts = [[v.lat, v.lon]];
  geoList().forEach((l) => { const p = person(l.who), f = fam(l.fam) || {}; map.add(l.lat, l.lon, pin(`${fi(f)} ${esc(p.name)}`, l.who === meWho() ? "bg-orange-500 text-white" : "bg-white")); pts.push([l.lat, l.lon]); });
  map.fit(pts, 40);
}

// =====================================================================
// ---------- 🏖️ Plages : classement, distance, conditions du jour ----------
const BL = () => window.BEACH_LIST || [];
const beach = (id) => BL().find((b) => b.id === id);
const beachTravel = (b) => estTravel(b.lat, b.lon);
const FOULE = ["", "🙂 Calme", "😐 Moyen", "😅 Bondé"];
const jelly = (id) => S.data.reports.filter((r) => r.beachId === id && r.type === "meduses" && Date.now() - r.at < 12 * 3600000);
let beachCondP = null;
function beachConditions() {
  if (S.beachCond || beachCondP) return beachCondP;
  const L1 = BL(), lat = L1.map((b) => b.lat).join(","), lon = L1.map((b) => b.lon).join(",");
  beachCondP = Promise.all([
    fetch(`https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon}&current=wave_height,sea_surface_temperature&timezone=Europe%2FParis`).then((r) => r.json()).catch(() => null),
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=wind_speed_10m,wind_gusts_10m&wind_speed_unit=kmh&timezone=Europe%2FParis`).then((r) => r.json()).catch(() => null),
  ]).then(([m, w]) => {
    const arr = (x) => (Array.isArray(x) ? x : x ? [x] : []);
    const mm = arr(m), ww = arr(w), out = {};
    L1.forEach((b, i) => { const mc = (mm[i] || {}).current || {}, wc = (ww[i] || {}).current || {}; out[b.id] = { wave: mc.wave_height, sea: mc.sea_surface_temperature, wind: wc.wind_speed_10m, gust: wc.wind_gusts_10m }; });
    // indice de calme : vagues (m) × 30 + vent (km/h)
    let best = null, bv = 1e9; Object.entries(out).forEach(([id, c]) => { if (c.wave == null && c.wind == null) return; const v = (c.wave || 0) * 30 + (c.wind || 0) + (beach(id).boat ? 5 : 0); c.calm = v; if (v < bv) { bv = v; best = id; } });
    S.beachCond = out; S.calmest = best;
    if (S.tab === "beach") renderView();
  }).catch(() => { beachCondP = null; });
  return beachCondP;
}
const BFILTERS = [["all", "Toutes"], ["kids", "👶 Petits", (b) => b.kids && b.pente], ["mns", "🛟 Surveillée", (b) => b.mns], ["sand", "🏖️ Sable", (b) => b.sol === "sable"], ["park", "🅿️ Parking facile", (b) => /gratuit|grand/i.test(b.parking)], ["calm", "🙂 Peu de monde", (b) => b.foule === 1]];
function beachChips(b, c) {
  const t = beachTravel(b), j = jelly(b.id).length;
  return [b.boat ? "⛴️ bateau" : `🚗 ${t.driveMin} min`, b.sol === "sable" ? "🏖️ sable" : b.sol === "galets" ? "🪨 galets" : "🏖️ sable/galets", b.kids && b.pente ? "👶 petits" : "", b.mns ? "🛟" : "",
    c && c.wave != null ? `🌊 ${c.wave.toFixed(1)} m` : "", c && c.sea != null ? `🌡️ ${Math.round(c.sea)}°` : "", j ? "🪼 méduses" : ""].filter(Boolean);
}
function viewBeaches() {
  beachConditions();
  const sort = S.bSort || "best";
  let list = fApply("beach", BL());
  const sc = (b) => { const v = votesOf(b.id); return v.up - v.down; };
  if (sort === "best") list = list.sort((a, b) => sc(b) - sc(a) || a.foule - b.foule || beachTravel(a).driveMin - beachTravel(b).driveMin);
  if (sort === "near") list = list.sort((a, b) => (a.boat ? 99 : beachTravel(a).driveMin) - (b.boat ? 99 : beachTravel(b).driveMin));
  if (sort === "calm") list = list.sort((a, b) => ((S.beachCond || {})[a.id]?.calm ?? 999) - ((S.beachCond || {})[b.id]?.calm ?? 999));
  ensureBeachPhotos();
  const seg = (id, l) => `<button onclick="APP.bSort('${id}')" class="press flex-1 rounded-xl py-2.5 text-[13px] font-bold ${sort === id ? "bg-white shadow" : "text-slate-500"}">${l}</button>`;
  const calm = S.calmest && beach(S.calmest);
  const bv = S.bView || "list"; S.bMap = bv === "map";
  const toVoteB = BL().filter((b) => !votesOf(b.id).mine && !(S.bSkip || []).includes(b.id));
  if (bv === "cards") return `${header("Plages", `${BL().length} plages autour de Mougins`)}<div class="-mt-2">${viewSwitch(bv, "bView", toVoteB.length)}</div>${beachDeck(toVoteB)}`;
  return `${header("Plages", `${BL().length} plages autour de Mougins`)}
  <div class="-mt-2">${viewSwitch(bv, "bView", toVoteB.length)}</div>
  ${calm ? `<button onclick="APP.openBeach('${calm.id}')" class="press mb-3 flex w-full items-center gap-3 rounded-2xl bg-gradient-to-r from-sky-500 to-cyan-400 p-3 text-left text-white shadow-sm"><span class="text-3xl">🏆</span><span class="min-w-0 flex-1"><span class="block text-[11px] font-bold uppercase text-white/80">La plus calme en ce moment</span><span class="block truncate font-black">${esc(calm.name)}</span></span><span class="text-sm font-bold">${S.beachCond[calm.id].wave != null ? `🌊 ${S.beachCond[calm.id].wave.toFixed(1)} m` : ""} 💨 ${Math.round(S.beachCond[calm.id].wind || 0)}</span></button>` : ""}
  <div class="mb-3 flex gap-1 rounded-2xl bg-slate-200/70 p-1">${seg("best", "🏆 Meilleures")}${seg("near", "🚗 Plus proches")}${seg("calm", "🌊 Plus calmes")}</div>
  ${filterBar("beach", BL(), list.length)}
  ${S.bMap ? `<div class="relative -mx-4 overflow-hidden bg-slate-200" style="height:calc(100dvh - 330px);min-height:360px"><div id="bmap" class="absolute inset-0"></div><div class="absolute bottom-3 right-3 z-[500]">${styleBtn()}</div></div>` : `<div class="space-y-2">${list.map((b, i) => { const c = (S.beachCond || {})[b.id], v = votesOf(b.id); const lovers = v.list.filter((x) => x.value > 0).map((x) => fi(fam(x.familyId)));
    return `<div onclick="APP.openBeach('${b.id}')" class="press flex cursor-pointer items-center gap-3 rounded-2xl bg-white p-2.5 shadow-sm">
      <div class="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-sky-400 to-cyan-300" data-bimg="${b.id}">${imgCache["plage:" + b.id] ? `<img src="${esc(imgCache["plage:" + b.id])}" referrerpolicy="no-referrer" loading="lazy" class="h-full w-full object-cover" onerror="this.remove()">` : `<div class="grid h-full place-items-center text-3xl">🏖️</div>`}${sort === "best" ? `<span class="absolute left-1 top-1 grid h-5 min-w-5 place-items-center rounded-full ${i < 3 ? "bg-amber-400 text-slate-900" : "bg-black/60 text-white"} px-1 text-[11px] font-black">${i + 1}</span>` : ""}</div>
      <div class="min-w-0 flex-1"><div class="truncate font-bold">${esc(b.name)}</div><div class="truncate text-xs text-slate-500">${esc(b.town)} · ${FOULE[b.foule]}</div>
        <div class="mt-1 flex flex-wrap gap-1">${beachChips(b, c).map((t) => `<span class="rounded-full ${t.startsWith("🪼") ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-700"} px-2 py-0.5 text-[11px] font-bold">${t}</span>`).join("")}</div>
        ${lovers.length ? `<div class="mt-1 text-xs"><span>${lovers.join("")}</span> <span class="text-slate-400">aime${lovers.length > 1 ? "nt" : ""}</span></div>` : ""}</div>
      ${heartBtn({ id: b.id })}</div>`; }).join("") || `<p class="py-6 text-center text-sm text-slate-500">Aucune plage avec ce filtre.</p>`}</div>
  <p class="mt-3 px-2 text-center text-[11px] text-slate-400">Classement selon vos ❤️. Conditions en direct (Open-Meteo), infos repérées en 2026, à vérifier sur place.</p>`}`;
}
function beachDeck(list) {
  ensureBeachPhotos();
  if (!list.length) return `<div class="rounded-3xl bg-white p-8 text-center shadow-sm"><div class="text-6xl">🎉</div><div class="mt-3 text-xl font-black">Tu as vu toutes les plages !</div><div class="mt-5 grid gap-2">${btn("🏆 Voir le classement", "APP.bView('list')")}${(S.bSkip || []).length ? `<button onclick="APP.bUnskip()" class="py-2 text-sm font-bold text-slate-500">Revoir les plages passées</button>` : ""}</div></div>`;
  const b = list[0], c = (S.beachCond || {})[b.id], img = imgCache["plage:" + b.id];
  return `<div class="relative overflow-hidden rounded-[28px] bg-white shadow-xl">
    <button onclick="APP.openBeach('${b.id}')" class="block w-full text-left">
      <div class="relative h-72 bg-gradient-to-br from-sky-400 to-cyan-300">${img ? `<img src="${esc(img)}" referrerpolicy="no-referrer" class="h-full w-full object-cover" onerror="this.remove()">` : `<div class="grid h-full place-items-center text-8xl">🏖️</div>`}
        <div class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-4 pt-16 text-white"><div class="text-xs font-bold uppercase text-white/80">📍 ${esc(b.town)} · ${FOULE[b.foule]}</div><div class="text-2xl font-black leading-tight">${esc(b.name)}</div>
          <div class="mt-2 flex flex-wrap gap-1">${beachChips(b, c).map((t) => `<span class="rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-bold backdrop-blur">${t}</span>`).join("")}</div></div></div>
      <p class="p-4 text-[15px] text-slate-700">${esc(b.note)}<span class="mt-1 block text-sm font-bold text-sky-700">Touche pour tous les détails ›</span></p></button>
    <div class="grid grid-cols-3 gap-2 px-4 pb-4"><button onclick="APP.bDeck('${b.id}',-1)" class="press rounded-2xl bg-rose-50 py-4 text-2xl">👎</button><button onclick="APP.bDeck('${b.id}',0)" class="press rounded-2xl bg-slate-100 py-4 text-sm font-bold text-slate-500">Passer</button><button onclick="APP.bDeck('${b.id}',1)" class="press rounded-2xl bg-emerald-50 py-4 text-2xl">❤️</button></div>
    <div class="pb-3 text-center text-xs text-slate-400">${BL().length - list.length + 1} / ${BL().length}</div></div>`;
}
function bDeck(id, v) { if (v) vote(id, v); else { (S.bSkip ||= []).push(id); renderView(); } }
async function ensureBeachPhotos() {
  const todo = BL().filter((b) => imgCache["plage:" + b.id] === undefined).slice(0, 4);
  for (const b of todo) {
    imgCache["plage:" + b.id] = "";
    try { const d = await api("GET", null, `?name=${encodeURIComponent(b.name + " " + b.town.split(" (")[0])}&ai=0`, "/api/preview"); imgCache["plage:" + b.id] = d.image || ""; } catch {}
    try { localStorage.setItem("vac_imgs", JSON.stringify(imgCache)); } catch {}
    const el = document.querySelector(`[data-bimg="${b.id}"]`); if (el && imgCache["plage:" + b.id]) { const r = el.querySelector("span"); el.innerHTML = `<img src="${esc(imgCache["plage:" + b.id])}" referrerpolicy="no-referrer" class="h-full w-full object-cover" onerror="this.remove()">`; if (r) el.appendChild(r); }
  }
}
async function initBeachMap() {
  const el = $("#bmap"); if (!el || el._done) return; el._done = true;
  const v = settings().villa;
  let map; try { map = await makeMap(el, "beach", v.lat, v.lon, 11); } catch { return mapFail(el); }
  map.add(v.lat, v.lon, villaPin(), null, 1000);
  const pts = [[v.lat, v.lon]];
  fApply("beach", BL()).forEach((b) => { const up = votesOf(b.id).up; map.add(b.lat, b.lon, `<div style="transform:translate(-50%,-100%)" class="flex flex-col items-center"><div class="whitespace-nowrap rounded-full bg-white px-2 py-1 text-[11px] font-black shadow-lg ${S.calmest === b.id ? "ring-2 ring-sky-500" : ""}">🏖️ ${esc(b.name.replace(/^Plages? (de la |du |des |de )?/, ""))}${up ? ` ❤️${up}` : ""}</div><div class="-mt-1 h-2.5 w-2.5 rotate-45 bg-white"></div></div>`, () => openBeach(b.id)); pts.push([b.lat, b.lon]); });
  map.fit(pts, 30);
}
function openBeach(id) {
  const b = beach(id); if (!b) return;
  const c = (S.beachCond || {})[id] || {}, t = beachTravel(b), v = votesOf(id), j = jelly(id), img = imgCache["plage:" + id];
  const yn = (x) => (x ? "✅" : "—");
  const row = (i, l, val) => `<div class="flex items-center justify-between border-t border-slate-100 py-2 text-sm first:border-0"><span class="text-slate-500">${i} ${l}</span><span class="text-right font-bold">${val}</span></div>`;
  sheet(`${img ? `<img src="${esc(img)}" referrerpolicy="no-referrer" class="-mx-5 -mt-5 mb-4 h-48 w-[calc(100%+2.5rem)] max-w-none rounded-t-[28px] object-cover" onerror="this.remove()">` : `<div class="-mx-5 -mt-5 mb-4 grid h-28 place-items-center rounded-t-[28px] bg-gradient-to-br from-sky-400 to-cyan-300 text-6xl">🏖️</div>`}
    <div class="text-xs font-bold text-slate-500">📍 ${esc(b.town)}</div><h2 class="text-2xl font-black leading-tight">${esc(b.name)}</h2>
    <p class="mt-2 text-[15px] text-slate-700">${esc(b.note)}</p>
    ${practical({ ...b, maps: null, driveTxt: null })}${safeUrl(b.url) ? `<a href="${esc(safeUrl(b.url))}" target="_blank" rel="noopener" class="mt-2 block text-sm font-bold text-sky-700">🔗 Site officiel ↗</a>` : ""}
    ${S.calmest === id ? `<div class="mt-2 rounded-xl bg-sky-50 p-2 text-center text-sm font-bold text-sky-800">🏆 La plage la plus calme en ce moment</div>` : ""}
    ${j.length ? `<div class="mt-2 rounded-xl bg-rose-50 p-2 text-center text-sm font-bold text-rose-700">🪼 Méduses signalées ${geoAgo(j[0].at)} par ${esc(whoName2(j[0].by))}</div>` : ""}
    <div class="mt-3 grid grid-cols-4 gap-2 text-center">${[["🚗", b.boat ? "Bateau" : `${t.driveMin} min`, b.boat ? "depuis Cannes" : `${t.driveKm} km`], ["🌊", c.wave != null ? `${c.wave.toFixed(1)} m` : "–", "vagues"], ["🌡️", c.sea != null ? `${Math.round(c.sea)}°` : "–", "eau"], ["💨", c.wind != null ? `${Math.round(c.wind)}` : "–", "km/h"]].map(([i, a, s2]) => `<div class="rounded-2xl bg-slate-50 p-2"><div>${i}</div><div class="font-black">${a}</div><div class="text-[10px] text-slate-500">${s2}</div></div>`).join("")}</div>
    <div class="mt-3 rounded-2xl bg-white p-3 ring-1 ring-slate-100">
      ${row("🏖️", "Sol", b.sol === "sable" ? "Sable" : b.sol === "galets" ? "Galets" : "Sable et galets / rochers")}
      ${row("👶", "Pente douce (petits)", yn(b.pente))}${row("🛟", "Poste de secours en été", yn(b.mns))}
      ${row("🍦", "Snack / restaurant", yn(b.snack))}${row("🚻", "Toilettes", yn(b.wc))}${row("🚿", "Douches", yn(b.douches))}
      ${row("🌳", "Ombre naturelle", yn(b.ombre))}${row("⛱️", "Plages privées (transats)", yn(b.prive))}${row("👥", "Affluence en août", FOULE[b.foule])}
    </div>
    <div class="mt-3 grid grid-cols-2 gap-2"><button onclick="APP.vote('${id}',1);APP.openBeach('${id}')" class="press rounded-2xl py-3 font-black ${v.mine > 0 ? "bg-emerald-500 text-white" : "bg-slate-50 text-emerald-700"}">👍 ${v.up}</button><button onclick="APP.vote('${id}',-1);APP.openBeach('${id}')" class="press rounded-2xl py-3 font-black ${v.mine < 0 ? "bg-rose-500 text-white" : "bg-slate-50 text-rose-600"}">👎 ${v.down}</button></div>
    ${googleLinks(b.name + " " + b.town.split(" (")[0])}
    ${goButtons(b.lat, b.lon)}
    ${parkingBlock("beach:" + id, b.lat, b.lon, b.parking)}
    <div class="mt-3 grid grid-cols-2 gap-2"><button onclick="APP.reportJelly('${id}')" class="press rounded-2xl bg-rose-50 py-3 text-sm font-bold text-rose-700">🪼 Signaler des méduses</button><button onclick="APP.beachToPlan('${id}')" class="press rounded-2xl bg-orange-50 py-3 text-sm font-bold text-orange-700">📅 Proposer au groupe</button></div>`);
  loadParkings("beach:" + id, b.lat, b.lon);
}
function reportJelly(id) {
  if (jelly(id).some((r) => r.by === meWho())) return toast("Déjà signalé");
  save("reports", { id: uid(), beachId: id, type: "meduses", at: Date.now(), by: meWho() }, true).then(() => openBeach(id));
  notify(`🪼 Méduses à ${beach(id).name}`, `Signalé par ${whoName2(meWho())}, choisissez une autre plage aujourd'hui`);
  toast("🪼 Merci, le groupe est prévenu");
}
function beachToPlan(id, w) {
  const b = beach(id);
  if (!w) return askWhen("🏖️ Proposer cette plage", esc(b.name), "activity", (ww) => beachToPlan(id, ww), { moment: "matin", time: "10:00" });
  const a = { id: uid(), beachId: id, kind: "activity", title: `🏖️ ${b.name}`, category: "Nature", place: `${b.name}, ${b.town}`, lat: b.lat, lon: b.lon, kids: b.kids, price: "Gratuit", description: b.note, image: imgCache["plage:" + id] || "", by: S.me, visibility: "public", createdAt: Date.now(), ...w };
  save("activities", withTravel(a), true).then(() => {
    save("votes", { id: `${a.id}__${S.me}`, activityId: a.id, familyId: S.me, value: 1 }, true);
    notify(`🏖️ ${myFam().name} propose une plage`, `${b.name} · ${whenLabel(a)} — viens voter !`);
    toast("🏖️ Proposée au groupe"); openAct(a.id);
  });
}

// ---------- Liens Google : fiche, avis, photos ----------
const googleLinks = (q) => { const e = encodeURIComponent(q);
  return `<div class="mt-3 rounded-2xl bg-slate-50 p-3"><div class="mb-2 text-sm font-black">Sur Google</div><div class="grid grid-cols-3 gap-2 text-center text-xs font-bold">
    <a href="https://www.google.com/maps/search/?api=1&query=${e}" target="_blank" rel="noopener" class="press rounded-xl bg-white py-3 shadow-sm"><div class="text-xl">📍</div>Fiche Maps</a>
    <a href="https://www.google.com/search?q=${e}+avis" target="_blank" rel="noopener" class="press rounded-xl bg-white py-3 shadow-sm"><div class="text-xl">⭐</div>Avis</a>
    <a href="https://www.google.com/search?tbm=isch&q=${e}" target="_blank" rel="noopener" class="press rounded-xl bg-white py-3 shadow-sm"><div class="text-xl">📷</div>Photos</a></div>
    <p class="mt-2 text-[11px] text-slate-400">La fiche Maps montre aussi les avis et les photos des visiteurs.</p></div>`; };
// ---------- 🧭 Itinéraire avec trafic (Waze / Google Maps) ----------
const goButtons = (lat, lon) => `<div class="mt-3 grid grid-cols-2 gap-2"><a href="https://waze.com/ul?ll=${lat},${lon}&navigate=yes" target="_blank" class="press rounded-2xl bg-sky-500 py-3 text-center text-sm font-bold text-white">🚗 Waze (trafic)</a><a href="https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}&travelmode=driving" target="_blank" class="press rounded-2xl bg-sky-50 py-3 text-center text-sm font-bold text-sky-700">🧭 Google Maps</a></div>`;

// ---------- 🅿️ Parkings (OpenStreetMap + Google Maps + conseil du groupe) ----------
S.parks = {};
async function loadParkings(key, lat, lon) {
  if (S.parks[key]) return;
  S.parks[key] = "loading";
  try { S.parks[key] = (await api("GET", null, `?lat=${lat}&lon=${lon}`, "/api/parkings")).list || []; } catch { S.parks[key] = []; }
  const el = document.getElementById("pk-" + key.replace(/[^a-z0-9]/gi, "")); if (el) el.outerHTML = parkingBlock(key, lat, lon, el.dataset.base || "");
}
function parkingBlock(key, lat, lon, base) {
  const list = S.parks[key], tips = S.data.reports.filter((r) => r.type === "parktip" && r.place === key).sort((a, b) => b.at - a.at);
  return `<details id="pk-${key.replace(/[^a-z0-9]/gi, "")}" data-base="${esc(base || "")}" class="mt-3 rounded-2xl bg-slate-50 p-3" ${tips.length ? "open" : ""}><summary class="cursor-pointer font-bold">🅿️ Parkings ${Array.isArray(list) && list.length ? `<span class="text-sm font-semibold text-slate-500">· ${list.length} à moins de 700 m</span>` : ""}</summary>
    ${base ? `<p class="mt-2 text-sm text-slate-600">${esc(base)}</p>` : ""}
    ${list === "loading" || list === undefined ? `<p class="mt-2 text-xs text-slate-400">⏳ Recherche des parkings…</p>` : list.length ? `<div class="mt-2 space-y-1">${list.map((p) => `<a href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}&travelmode=driving" target="_blank" class="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-sm"><span class="min-w-0 truncate"><b>${esc(p.name || "Parking")}</b> <span class="text-xs text-slate-500">${p.fee === "no" ? "· gratuit" : p.fee === "yes" ? "· payant" : ""}${p.capacity ? ` · ${p.capacity} places` : ""}${p.covered ? " · couvert" : ""}</span></span><span class="shrink-0 text-xs font-bold text-slate-500">🚶 ${p.walk} min</span></a>`).join("")}</div>` : `<p class="mt-2 text-xs text-slate-400">Pas de parking référencé à proximité.</p>`}
    <a href="https://www.google.com/maps/search/parking/@${lat},${lon},16z" target="_blank" class="press mt-2 block rounded-xl bg-slate-900 py-2.5 text-center text-sm font-bold text-white">🅿️ Voir les parkings sur Google Maps</a>
    ${tips.length ? `<div class="mt-2 space-y-1">${tips.slice(0, 3).map((t) => `<div class="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">💡 ${esc(t.text)} <span class="opacity-60">· ${esc(whoName2(t.by))}</span></div>`).join("")}</div>` : ""}
    <button onclick="APP.parkTip('${key}')" class="mt-2 w-full py-1 text-xs font-bold text-orange-600">＋ Ajouter un conseil (« plein après 10h »…)</button></details>`;
}
function parkTip(key) {
  const t = prompt("Ton conseil parking pour le groupe :", ""); if (!t || !t.trim()) return;
  save("reports", { id: uid(), type: "parktip", place: key, text: t.trim().slice(0, 140), at: Date.now(), by: meWho() }, true).then(() => { const el = document.getElementById("pk-" + key.replace(/[^a-z0-9]/gi, "")); if (el) { const [lat, lon] = [el.querySelector("a[href*='/@']").href.match(/@([\d.]+),([\d.]+)/)]; el.outerHTML = parkingBlock(key, Number(lat[1]), Number(lat[2]), el.dataset.base); } toast("💡 Conseil ajouté"); });
}

// ---------- ☀️ UV et chaleur ----------
function heatAlert() {
  const d = S.weather && S.weather.daily; if (!d || !d.time) return "";
  const i = d.time.indexOf(localDate()); if (i < 0) return "";
  const uv = d.uv_index_max ? d.uv_index_max[i] : null, tmax = d.temperature_2m_max[i];
  const msg = [];
  if (uv != null && uv >= 6) msg.push(`UV ${Math.round(uv)} ${uv >= 8 ? "très fort" : "fort"} de 12h à 16h : crème, chapeau et t-shirt pour les enfants`);
  if (tmax >= 33) msg.push(`🔥 ${Math.round(tmax)}° prévus : buvez beaucoup, évitez le soleil aux heures chaudes`);
  return msg.length ? `<div class="mb-3 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 p-3 text-sm font-bold text-white">☀️ ${msg.join(" · ")}</div>` : "";
}
// =====================================================================

// =====================================================================
// ---------- 🦉 Le Club (easter egg) : appui long 3 s sur 🏡 dans l'accueil ----------
const CLUB_DRINKS = [["🍺", "Bière"], ["🥃", "Pastis"], ["🥃", "Whisky"], ["🍹", "Rhum"], ["🍋", "Limoncello"], ["🍷", "Rouge"], ["🥂", "Spritz"], ["🥤", "Soft"]];
const CLUB_WHERE = ["Au fond du jardin", "Au garage", "Au bar de la plage", "Au bord de la piscine", "Sur la terrasse"];
const CLUB = { data: null, timer: null };
function clubPressStart(e) {
  clearTimeout(CLUB.timer);
  const el = e.currentTarget; el.style.transition = "transform 3s"; el.style.transform = "scale(1.25)";
  CLUB.timer = setTimeout(() => { el.style.transform = ""; openClub(true); }, 3000);
}
function clubPressEnd(e) { clearTimeout(CLUB.timer); const el = e.currentTarget; el.style.transition = "transform .2s"; el.style.transform = ""; }
const clubMe = () => (S.mePerson && S.mePerson !== "skip" ? S.mePerson : "");
async function clubFetch() { CLUB.data = await api("GET", null, `?me=${encodeURIComponent(clubMe())}`, "/api/club"); return CLUB.data; }
async function clubPost(body) { try { const r = await api("POST", { ...body, me: clubMe(), endpoint: await myEndpoint() }, "", "/api/club"); return r; } catch { toast("Tournée terminée"); return null; } }
// Son de décapsulage (synthétisé, sans fichier)
function popSound() {
  try {
    const A = new (window.AudioContext || window.webkitAudioContext)(), t = A.currentTime;
    const o = A.createOscillator(), g = A.createGain(); o.type = "triangle"; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.09);
    g.gain.setValueAtTime(0.8, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12); o.connect(g).connect(A.destination); o.start(t); o.stop(t + 0.13);
    const n = A.createBuffer(1, A.sampleRate * 0.9, A.sampleRate), d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2) * 0.35;
    const src = A.createBufferSource(), f = A.createBiquadFilter(), g2 = A.createGain(); f.type = "highpass"; f.frequency.value = 3500; g2.gain.value = 0.5;
    src.buffer = n; src.connect(f).connect(g2).connect(A.destination); src.start(t + 0.08);
  } catch {}
}
async function openClub(fromPress) {
  if (!clubMe()) return;
  let d; try { d = await clubFetch(); } catch { return; }
  if (!d.member && !(d.rounds || []).length && !isAdminMode()) return; // aucun indice pour les non-membres
  if (fromPress) { popSound(); vibrate(); }
  renderClub();
}
const clubName = (id) => person(id)?.name || "?";
function renderClub() {
  const d = CLUB.data; if (!d) return;
  const me = clubMe(), r = (d.rounds || [])[0];
  const card = !d.member && !(d.rounds || []).length ? `<div class="rounded-2xl bg-white/10 p-3 text-center text-sm">Tu n'es pas encore membre. Touche ton prénom ci-dessous pour t'ajouter, puis ceux des autres.</div>` : d.card ? `<div class="relative overflow-hidden rounded-3xl bg-gradient-to-br from-amber-300 via-amber-500 to-amber-700 p-4 text-amber-950 shadow-xl">
      <div class="absolute -right-6 -top-6 text-8xl opacity-20">🦉</div>
      <div class="text-[10px] font-black uppercase tracking-[0.3em]">Carte de membre</div>
      <div class="mt-1 text-2xl font-black">${esc(clubName(me))}</div>
      <div class="mt-3 flex items-end justify-between"><div><div class="text-[10px] font-bold uppercase opacity-70">Membre depuis</div><div class="text-sm font-black">${new Date(d.card.since).toLocaleDateString("fr-CH", { day: "numeric", month: "long", year: "numeric" })}</div></div><div class="font-mono text-3xl font-black">N° ${String(d.card.n).padStart(3, "0")}</div></div></div>` : `<div class="rounded-2xl bg-white/10 p-3 text-center text-sm">🎟️ Tu es <b>invité</b> par ${esc(clubName(r?.by))}</div>`;
  let body;
  if (r) {
    const mine = r.orders[me], cnt = {};
    Object.entries(r.orders).forEach(([w, dr]) => (cnt[dr] ||= []).push(w));
    const emo = (dr) => (CLUB_DRINKS.find((x) => x[1] === dr) || ["🥃"])[0];
    body = `<div class="mt-4 rounded-3xl bg-white/10 p-4">
      <div class="flex items-center justify-between"><div><div class="text-xs font-bold uppercase tracking-widest text-amber-300">Tournée en cours</div><div class="text-lg font-black">par ${esc(clubName(r.by))}${r.invite ? ` · 🎟️ ${esc(clubName(r.invite))}` : ""}</div></div><div class="text-right text-xs text-white/60">${geoAgo(r.at)}</div></div>
      ${r.where ? `<div class="mt-2 rounded-xl bg-black/30 px-3 py-2 text-sm">📍 ${esc(r.where)}${r.note ? ` · ${esc(r.note)}` : ""}</div>` : ""}
      ${r.helpers.length ? `<div class="mt-2 text-sm text-amber-300">🙋 ${r.helpers.map((h) => esc(clubName(h))).join(", ")} vien${r.helpers.length > 1 ? "nent" : "t"} aider</div>` : ""}
      <div class="mt-3 text-sm font-bold text-white/70">Ta boisson${mine ? ` : <span class="text-amber-300">${emo(mine)} ${esc(mine)}</span>` : ""}</div>
      <div class="mt-2 grid grid-cols-4 gap-2">${CLUB_DRINKS.map(([e, dr]) => `<button onclick="APP.clubOrder('${r.id}','${dr}')" class="press flex flex-col items-center rounded-2xl py-2 text-[11px] font-bold ${mine === dr ? "bg-amber-400 text-amber-950" : "bg-white/10"}"><span class="text-2xl">${e}</span>${dr}</button>`).join("")}</div>
      <form onsubmit="event.preventDefault();APP.clubOrder('${r.id}',this.d.value.trim())" class="mt-2 flex gap-2"><input name="d" placeholder="Autre…" class="min-w-0 flex-1 rounded-xl bg-white/10 px-3 py-2.5 text-white placeholder-white/40 outline-none"><button class="press rounded-xl bg-white/20 px-4 font-bold">OK</button></form>
      <div class="mt-2 grid grid-cols-2 gap-2">${mine ? `<button onclick="APP.clubOrder('${r.id}','')" class="press rounded-xl bg-white/10 py-2.5 text-xs font-bold">🙅 Rien pour moi</button>` : "<span></span>"}${r.by !== me ? `<button onclick="APP.clubHelp('${r.id}')" class="press rounded-xl py-2.5 text-xs font-bold ${r.helpers.includes(me) ? "bg-emerald-500" : "bg-white/10"}">${r.helpers.includes(me) ? "✓ Je viens t'aider" : "🙋 Je viens t'aider"}</button>` : ""}</div>
      <div class="mt-4 rounded-2xl bg-black/30 p-3"><div class="mb-1 flex justify-between text-sm font-black"><span>📋 La commande</span><span class="text-amber-300">${Object.keys(r.orders).length}</span></div>
        ${Object.entries(cnt).map(([dr, ws]) => `<div class="flex items-center gap-2 border-t border-white/10 py-1.5 text-sm first:border-0"><span class="text-xl">${emo(dr)}</span><b>${ws.length} × ${esc(dr)}</b><span class="truncate text-xs text-white/60">${ws.map((w) => esc(clubName(w))).join(", ")}</span></div>`).join("") || `<p class="text-xs text-white/50">En attente…</p>`}</div>
      ${r.by === me ? `<button onclick="APP.clubClose('${r.id}')" class="press mt-3 w-full rounded-2xl bg-amber-400 py-3 font-black text-amber-950">✅ Servi ! Santé 🍻</button>` : ""}
      <p class="mt-2 text-center text-[11px] text-white/40">La tournée disparaît toute seule après 3 h.</p></div>`;
  } else if (d.member) {
    const others = people().filter((p) => p.id !== me && p.type !== "enfant" && (d.members || []).some((m) => m.id === p.id)); // seulement les membres du Club
    body = `<form onsubmit="APP.clubStart(event)" class="mt-4 space-y-4 rounded-3xl bg-white/10 p-4">
      <div class="text-lg font-black">🍻 Lancer une tournée secrète</div>
      <div><div class="mb-2 text-xs font-bold uppercase tracking-widest text-white/60">Où ?</div><div class="flex flex-wrap gap-2">${CLUB_WHERE.map((w, i) => `<label class="cursor-pointer"><input type="radio" name="where" value="${w}" ${i === 0 ? "checked" : ""} class="peer hidden"><span class="block rounded-full bg-white/10 px-3 py-2 text-sm font-bold peer-checked:bg-amber-400 peer-checked:text-amber-950">${w}</span></label>`).join("")}</div>
        <input name="note" placeholder="Précision (facultatif) : dans 10 min…" class="mt-2 w-full rounded-xl bg-white/10 px-3 py-2.5 text-white placeholder-white/40 outline-none"></div>
      <div><div class="mb-2 text-xs font-bold uppercase tracking-widest text-white/60">Qui prévenir ?</div>
        <select name="invite" class="w-full rounded-xl bg-white/10 px-3 py-3 font-bold text-white outline-none"><option value="" class="text-slate-900">🦉 Tout le Club</option>${others.map((p) => `<option value="${p.id}" class="text-slate-900">🎟️ Seulement ${esc(p.name)}</option>`).join("")}</select></div>
      <div><div class="mb-2 text-xs font-bold uppercase tracking-widest text-white/60">Ta boisson</div><div class="grid grid-cols-4 gap-2">${CLUB_DRINKS.map(([e, dr], i) => `<label class="cursor-pointer"><input type="radio" name="drink" value="${dr}" ${i === 0 ? "checked" : ""} class="peer hidden"><span class="flex flex-col items-center rounded-2xl bg-white/10 py-2 text-[11px] font-bold peer-checked:bg-amber-400 peer-checked:text-amber-950"><span class="text-2xl">${e}</span>${dr}</span></label>`).join("")}</div></div>
      <button class="press w-full rounded-2xl bg-amber-400 py-4 text-lg font-black text-amber-950">🦉 Envoyer le signal</button>
      <p class="text-center text-[11px] text-white/50">Notification discrète : « 🦉 Rappel : arroser les plantes 🌱 »</p></form>`;
  } else body = "";
  const sc = $("#clubRoot") && $("#modal .overflow-y-auto") ? $("#modal .overflow-y-auto").scrollTop : null;
  sheet(`<div id="clubRoot" class="-m-5 rounded-t-[28px] bg-gradient-to-b from-stone-900 via-stone-900 to-black p-5 pb-8 text-white">
    <div class="mb-4 text-center"><div class="owl-drink relative mx-auto" style="width:92px;height:66px"><span class="owl absolute left-1 top-0 text-5xl">🦉</span><span class="glass absolute text-2xl">🥃</span></div><div class="mt-1 text-2xl font-black tracking-[0.25em]">LE CLUB</div><div class="text-[11px] uppercase tracking-[0.3em] text-amber-300/70">Ce qui se dit au Club reste au Club</div></div>
    ${card}${body}
    ${isAdminMode() ? `<div class="mt-5 border-t border-white/10 pt-4"><div class="mb-2 text-xs font-black uppercase tracking-widest text-amber-300">👑 Admin : membres du Club</div><div id="clubAdmin"><p class="text-xs text-white/50">Chargement…</p></div></div>` : ""}</div>`);
  if (isAdminMode()) clubAdminBlock(true);
  if (sc != null) { const m = $("#modal .overflow-y-auto"); if (m) { m.classList.remove("sheet-enter"); m.scrollTop = sc; } }
}
async function clubStart(e) {
  e.preventDefault(); const f = e.target, g = (n) => (f.querySelector(`[name=${n}]:checked`) || f[n] || {}).value || "";
  const r = await clubPost({ action: "round", where: g("where"), note: f.note.value.trim(), invite: f.invite.value, drink: g("drink") });
  if (r) {
    popSound(); const st = r.sent || { reached: [], missing: [] }, nm = (l) => l.map(clubName).join(", ");
    toast(st.reached.length ? `🦉 Notif reçue par ${nm(st.reached)}${st.missing.length ? ` · ⚠️ pas de notif pour ${nm(st.missing)}` : ""}` : st.missing.length ? `⚠️ Personne n'a reçu la notif : ${nm(st.missing)} n'ont pas activé les notifications` : "🦉 Signal envoyé au Club");
    await clubFetch(); renderClub();
  }
}
// Le Club se met à jour tout seul pendant qu'il est ouvert (commandes des autres en direct)
setInterval(async () => {
  if (document.visibilityState !== "visible" || !$("#clubRoot") || !CLUB.data) return;
  const a = document.activeElement; if (a && $("#clubRoot").contains(a) && ["INPUT", "SELECT", "TEXTAREA"].includes(a.tagName)) return;
  const before = JSON.stringify(CLUB.data.rounds || []);
  try { await clubFetch(); } catch { return; }
  if (JSON.stringify(CLUB.data.rounds || []) !== before && $("#clubRoot")) renderClub();
}, 4000);
async function clubOrder(id, drink) { vibrate(); if (await clubPost({ action: "order", id, drink })) { await clubFetch(); renderClub(); } }
async function clubHelp(id) { vibrate(); if (await clubPost({ action: "help", id })) { await clubFetch(); renderClub(); } }
async function clubClose(id) { if (await clubPost({ action: "close", id })) { popSound(); toast("🍻 Santé !"); await clubFetch(); renderClub(); } }
// Admin : choisir les membres du Club
async function clubAdminBlock(inSheet) {
  const el = document.getElementById("clubAdmin"); if (!el) return;
  let m = {}; try { m = (await api("GET", null, "", "/api/club/admin")).members || {}; } catch { el.innerHTML = `<p class="rounded-2xl bg-rose-50 p-3 text-sm text-rose-700">🔐 Mode admin expiré : entre à nouveau le code admin.</p>`; return; }
  el.innerHTML = `<div class="${inSheet ? "" : "rounded-3xl bg-stone-900 p-4"} text-white"><div class="flex items-center justify-between"><div class="font-black">🦉 Le Club · touche un prénom pour l'ajouter ou le retirer</div><span class="shrink-0 text-xs text-white/50">${Object.keys(m).length} membre${Object.keys(m).length > 1 ? "s" : ""}</span></div>
    <p class="mt-1 text-xs text-white/60">Secret : appui long 3 s sur 🏡 dans l'accueil. Les non-membres ne voient rien.</p>
    <div class="mt-3 flex flex-wrap gap-1.5">${fams().flatMap((f) => (f.members || []).filter((x) => x.type !== "enfant").map((x) => `<button onclick="APP.clubToggle('${x.id}')" class="press rounded-full px-3 py-2 text-sm font-bold ${m[x.id] ? "bg-amber-400 text-amber-950" : "bg-white/10 text-white/70"}">${m[x.id] ? `N°${String(m[x.id].n).padStart(3, "0")} ` : ""}${esc(x.name)} <span class="opacity-60">${fi(f)}</span></button>`)).join("")}</div></div>`;
  CLUB.admin = m;
}
async function clubToggle(id) {
  const m = { ...(CLUB.admin || {}) }; if (m[id]) delete m[id]; else m[id] = 1;
  try { await api("POST", { members: Object.keys(m) }, "", "/api/club/admin"); } catch { return toast("Échec, vérifie le mode admin"); }
  if (document.querySelector("#modal #clubAdmin")) { await clubFetch(); renderClub(); } else clubAdminBlock();
}
// =====================================================================

// ---------- 🍹 Tournée ----------
const DRINKS = [["🍷", "Vin rouge"], ["🥂", "Vin blanc"], ["🌸", "Rosé"], ["🥃", "Pastis"], ["🍺", "Bière"], ["🍹", "Cocktail"], ["🥤", "Soft"], ["💧", "Eau"], ["☕", "Café"]];
const TOURNEE_LIVE = new Date("2027-08-05T00:00:00+02:00");
const tourneeDemo = () => new Date() < TOURNEE_LIVE;
const activeRound = () => S.data.rounds.filter((r) => r.status === "open" && Date.now() - r.createdAt < 4 * 3600000).sort((a, b) => b.createdAt - a.createdAt)[0];
const roundOrders = (rid) => S.data.roundorders.filter((o) => o.roundId === rid);
const meWho = () => (S.mePerson && S.mePerson !== "skip" ? S.mePerson : S.me);
const whoName2 = (w) => person(w)?.name || fam(w)?.name || "?";
const drinkEmoji = (d) => (DRINKS.find((x) => x[1] === d) || ["🥂"])[0];
async function myEndpoint() { try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); return sub ? sub.endpoint : null; } catch { return null; } }


// ---------- « Demande à l'appli » : assistant + aide ----------
const ASK_SUG = {
  home: ["Qu'est-ce qu'on fait demain ?", "Qui mange avec nous ce soir ?", "Il reste quoi à voter ?"],
  acts: ["Que faire s'il pleut ?", "Une idée sympa avec les enfants ?", "Comment proposer une activité ?"],
  restos: ["Un resto pour tout le groupe avec enfants ?", "Comment organiser une sortie resto ?"],
  beach: ["Quelle plage pour les petits ?", "Quelle plage aujourd'hui ?"],
  plan: ["Qu'est-ce qui est prévu cette semaine ?", "Quel jour est encore libre ?"],
  money: ["Combien on doit et à qui ?", "Comment scanner un ticket ?", "Comment rembourser par Twint ?"],
  more: ["Qui fait la vaisselle demain ?", "Comment ajouter un membre à ma famille ?", "Comment proposer un menu ?"],
};
const ASK_HELP = ["Comment installer l'appli sur mon téléphone ?", "Je ne reçois pas les notifications", "C'est quoi la version d'essai ?"];
function askCtx() {
  const L = [], t = localDate(), me = person(meWho()), pl = (a) => (a.part ? partOf(a.part).label : ""), V = window.VILLA_INFO || {};
  L.push(`Aujourd'hui : ${t} (${dayLabel(t, true)}). Séjour : du 2027-08-07 au 2027-08-14.`);
  L.push(`Qui demande : ${me ? `${me.name} (${me.type === "enfant" ? "enfant" : "adulte"})` : "?"}, ${myFam().name}${isAdminMode() ? ", admin" : ""}${SIM.on ? ". Il est en VERSION D'ESSAI (ses essais ne sont visibles que par sa famille)" : ""}.`);
  L.push(`Villa : ${V.name || "La Californian"}, ${V.town || "Mougins"}. ${V.checkin || ""} ; ${V.checkout || ""}. ${(V.facts || []).join(" ; ")}`);
  L.push("Familles : " + fams().map((f) => `${f.name} = ${(f.members || []).map((m) => m.name + (m.type === "enfant" ? " (enfant)" : "")).join(", ")}`).join(" | "));
  const acts = [...pubActs()].sort((a, b) => score(b) - score(a)).slice(0, 45);
  if (acts.length) { L.push("ACTIVITÉS ET RESTOS DE LA LISTE COMMUNE (classés par votes) :"); acts.forEach((a) => { const v = votesOf(a.id), g = goers(a.id).map((x) => x.name).filter(Boolean);
    L.push(`- [${isResto(a) ? "Resto" : "Activité"}${a.category ? " · " + a.category : ""}] ${a.title} | votes +${v.up}/-${v.down} | ${a.date ? `prévu ${a.date} ${pl(a)}${a.time ? " " + a.time : ""}` : "pas planifié"}${a.place ? " | " + a.place : ""}${a.driveMin != null ? ` | ${a.driveMin} min de route` : ""}${a.price ? " | " + String(a.price).slice(0, 60) : ""}${a.kids ? " | ok enfants" : ""}${isIndoor(a) ? " | à l'abri" : ""}${g.length ? " | inscrits : " + g.join(", ") : ""}`); }); }
  else L.push("Liste commune : vide pour l'instant.");
  const mine = myList().filter((a) => !isPublic(a)); if (mine.length) L.push("Liste perso de sa famille : " + mine.map((a) => a.title).join(", "));
  L.push("Idées disponibles (à proposer) : " + (window.IDEAS || []).map((x) => `${x.title} (${x.category}${x.kids ? ", enfants" : ""}${x.indoor ? ", à l'abri" : ""})`).slice(0, 36).join(" ; "));
  const menus = S.data.menus || []; if (menus.length) { L.push("REPAS PROPOSÉS :"); menus.forEach((m) => { const v = votesOf(m.id); L.push(`- ${m.date} ${slotOf(m)} : ${m.title}${m.type === "picnic" ? " (pique-nique)" : ""} | votes +${v.up}/-${v.down}${m.chosen ? " | RETENU" : ""}${m.cook ? " | cuisine : " + (m.cook === "tous" ? "tous" : fam(m.cook).name) : ""}`); }); }
  const rd = [t, new Date(Date.now() + 86400000).toLocaleDateString("sv-SE")].filter((d) => DAYS.includes(d));
  (rd.length ? rd : DAYS.slice(0, 2)).forEach((d) => { ["midi", "soir"].filter((sl) => dinDays(sl).includes(d)).forEach((sl) => { const c = dinCount(d, sl), abs = people().filter((p) => !dinIn(d, p.id, sl)).map((p) => p.name); L.push(`Repas ${d} ${sl} : ${c.adults} adultes + ${c.kids} enfants présents${abs.length ? " ; absents : " + abs.join(", ") : ""}.`); }); });
  const cd = (rd.length ? rd : choreDays().slice(0, 2)).filter((d) => choreDays().includes(d));
  cd.forEach((d) => L.push(`Tâches du ${d} : ` + CHORES.map((c) => `${c.label} → ${chorePeople(d, c.id).map((p) => person(p).name).join(", ") || "personne"}${choreDone(d, c.id) ? " (fait)" : ""}`).join(" ; ")));
  const myCh = choreDays().flatMap((d) => CHORES.filter((c) => chorePeople(d, c.id).includes(meWho())).map((c) => `${d} ${c.label}`)); if (myCh.length) L.push("Ses tâches : " + myCh.join(", "));
  if (!isKid()) { const b = balances(); Object.entries(b).forEach(([cur, x]) => { L.push(`DÉPENSES en ${cur} : total ${Math.round(x.total)} ${cur}. Soldes (positif = on lui doit) : ` + fams().map((f) => `${f.name} ${Math.round((x.bal[f.id] || 0) * 100) / 100}`).join(", ") + ". Pour équilibrer : " + (x.transfers.map((tr) => `${fam(tr.from).name} → ${fam(tr.to).name} ${tr.amount.toFixed(2)} ${cur}`).join(" ; ") || "rien à faire")); });
    const myT = Object.entries(b).flatMap(([cur, x]) => x.transfers.filter((tr) => tr.from === S.me || tr.to === S.me).map((tr) => tr.from === S.me ? `${myFam().name} DOIT ${tr.amount.toFixed(2)} ${cur} à ${fam(tr.to).name}` : `${fam(tr.from).name} doit ${tr.amount.toFixed(2)} ${cur} à ${myFam().name}`));
    L.push(`POUR SA FAMILLE (${myFam().name}) : ${myT.length ? myT.join(" ; ") : "rien à payer ni à recevoir"}.`);
    if (S.fx && S.fx.rate) L.push(`Taux : 1 EUR = ${S.fx.rate.toFixed(4)} CHF.`); }
  const shop = S.data.shopping.filter((x) => !x.done); if (shop.length) { const by = {}; shop.forEach((x) => (by[x.date || "quand on veut"] ||= []).push(x.text)); L.push("COURSES à acheter : " + Object.entries(by).map(([d, l]) => `${d} : ${l.slice(0, 15).join(", ")}`).join(" | ")); }
  const sp = (typeof spontLive === "function" ? spontLive() : []); if (sp.length) L.push("Activités spontanées en cours : " + sp.map((x) => `${x.title} (${spontWhen(x.when)})`).join(", "));
  const w = S.weather && S.weather.daily; if (w && w.time) L.push("Météo prévue : " + w.time.slice(0, 4).map((d, i) => `${d} ${Math.round(w.temperature_2m_max[i])}°C ${wIcon(w.weather_code[i])}`).join(", "));
  const bs = BL().map((b) => [b, votesOf(b.id).up]).sort((a, b) => b[1] - a[1]).slice(0, 8); L.push("Plages : " + bs.map(([b, n]) => `${b.name} (${b.town}${b.kids && b.pente ? ", petits" : ""}${b.mns ? ", surveillée" : ""}${n ? `, ${n} votes` : ""})`).join(" ; "));
  return L.join("\n");
}
const askSave = () => { try { localStorage.setItem("vac_chat", JSON.stringify((S.chat || []).slice(-20))); } catch {} };
function ask(mode) {
  if (!S.chat) { try { S.chat = JSON.parse(localStorage.getItem("vac_chat") || "[]"); } catch { S.chat = []; } }
  if (!ls.get("vac_ask_seen")) { ls.set("vac_ask_seen", "1"); const f = $("#askFab span.pl-3"); f && f.remove(); }
  S.askMode = mode || S.askMode || "";
  askRender();
}
function askMsg(m) {
  if (m.role === "user") return `<div class="flex justify-end"><div class="max-w-[85%] rounded-2xl rounded-br-md bg-slate-900 px-3.5 py-2 text-[15px] text-white">${esc(m.content)}</div></div>`;
  const acts = [], txt = String(m.content).replace(/\[\[\s*(?:[^\]|:]{1,20}:)?\s*([^\]|]{1,40}?)\s*\|\s*([^\]]{1,50}?)\s*\]\]/g, (_, t, l) => { const k = askTarget(t); if (k && !acts.some((x) => x[0] === k)) acts.push([k, l]); return ""; }).replace(/\n{3,}/g, "\n\n").trim();
  const html = esc(txt).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\n/g, "<br>");
  return `<div class="flex gap-2"><span class="mt-1 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-violet-600 to-fuchsia-500 text-sm">💬</span><div class="max-w-[85%]"><div class="rounded-2xl rounded-tl-md bg-slate-100 px-3.5 py-2 text-[15px] leading-snug text-slate-800 ${m.err ? "bg-rose-50 text-rose-700" : ""}">${html}</div>
    ${acts.length ? `<div class="mt-1.5 flex flex-wrap gap-1.5">${acts.map(([t, l]) => `<button onclick="APP.askGo('${t}')" class="press rounded-full bg-violet-100 px-3 py-1.5 text-xs font-black text-violet-800">${esc(l)} ›</button>`).join("")}</div>` : ""}</div></div>`;
}
function askRender() {
  const chat = S.chat || [], tab = S.tab === "acts" && curKind() === "resto" ? "restos" : S.tab, sug = S.askMode === "help" ? ASK_HELP : [...(ASK_SUG[tab] || ASK_SUG.home), ...ASK_HELP.slice(0, 1)];
  const chip = (q) => `<button onclick="APP.askSend(${JSON.stringify(q).replace(/"/g, "&quot;")})" class="press rounded-full bg-violet-50 px-3 py-2 text-left text-sm font-bold text-violet-800">${esc(q)}</button>`;
  sheet(`<div class="flex items-start justify-between gap-2"><div><h2 class="text-2xl font-black">💬 Demande à l'appli</h2><p class="text-sm text-slate-500">Une question sur le séjour ou sur l'appli ? Je réponds avec vos infos.</p></div></div>
    <div id="askList" class="mt-4 space-y-3">${chat.length ? chat.map(askMsg).join("") : `<div class="rounded-3xl bg-gradient-to-br from-violet-50 to-fuchsia-50 p-4"><div class="text-sm font-black text-violet-900">Essaie par exemple :</div><div class="mt-2 flex flex-col items-start gap-1.5">${sug.map(chip).join("")}</div>
      ${S.askMode !== "help" ? `<div class="mt-3 text-xs font-black uppercase tracking-wide text-violet-400">Aide sur l'appli</div><div class="mt-1.5 flex flex-col items-start gap-1.5">${ASK_HELP.slice(1).map(chip).join("")}</div>` : ""}</div>`}
      ${S.askBusy ? `<div class="flex gap-2"><span class="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-violet-600 to-fuchsia-500 text-sm">💬</span><div class="rounded-2xl rounded-tl-md bg-slate-100 px-4 py-3"><span class="inline-flex gap-1"><span class="h-2 w-2 animate-bounce rounded-full bg-slate-400"></span><span class="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:.15s]"></span><span class="h-2 w-2 animate-bounce rounded-full bg-slate-400 [animation-delay:.3s]"></span></span></div></div>` : ""}</div>
    ${chat.length && !S.askBusy ? `<div class="mt-3 flex gap-1.5 overflow-x-auto no-scrollbar">${sug.slice(0, 3).map((q) => `<button onclick="APP.askSend(${JSON.stringify(q).replace(/"/g, "&quot;")})" class="press shrink-0 rounded-full bg-violet-50 px-3 py-1.5 text-xs font-bold text-violet-800">${esc(q)}</button>`).join("")}</div>` : ""}
    <form onsubmit="event.preventDefault();APP.askSend(this.q.value)" class="sticky bottom-0 -mx-5 -mb-5 mt-3 flex gap-2 bg-white/95 px-5 pb-5 pt-3 backdrop-blur">
      <input name="q" id="askIn" autocomplete="off" enterkeyhint="send" maxlength="400" placeholder="Pose ta question…" class="min-w-0 flex-1 rounded-2xl bg-slate-100 px-4 py-3.5 text-[16px] outline-none focus:ring-2 focus:ring-violet-300" ${S.askBusy ? "disabled" : ""}>
      <button ${S.askBusy ? "disabled" : ""} class="press grid h-[52px] w-[52px] shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-600 to-fuchsia-500 text-xl text-white disabled:opacity-50" aria-label="Envoyer">➤</button></form>
    ${chat.length ? `<button onclick="APP.askClear()" class="mt-1 w-full py-1 text-xs font-bold text-slate-400">Nouvelle conversation</button>` : ""}`);
  const box = $("#modal .overflow-y-auto"); if (box) { box.classList.remove("sheet-enter"); box.scrollTop = box.scrollHeight; }
}
async function askSend(q) {
  q = String(q || "").trim(); if (!q || S.askBusy) return;
  (S.chat ||= []).push({ role: "user", content: q }); S.askBusy = true; askRender();
  try {
    const r = await api("POST", { q, ctx: askCtx(), history: S.chat.slice(-7, -1) }, "", "/api/ask");
    S.chat.push({ role: "assistant", content: r.answer });
  } catch (e) { S.chat.push({ role: "assistant", content: "Oups, je n'arrive pas à répondre pour l'instant. Réessaie dans un instant 🙏", err: true }); }
  S.askBusy = false; askSave(); if ($("#askList")) askRender(); else toast("💬 Réponse prête : touche la bulle");
  const i = $("#askIn"); i && i.focus();
}
// Cibles des raccourcis (tolérant : l'IA n'écrit pas toujours exactement le même format)
const ASK_TARGETS = { home: "home", accueil: "home", acts: "acts", activites: "acts", activités: "acts", restos: "restos", beach: "beach", plages: "beach", plan: "plan", planning: "plan", money: "money", depenses: "money", dépenses: "money", "money/receipts": "money/receipts", tickets: "money/receipts",
  "more/meals": "more/meals", meals: "more/meals", repas: "more/meals", "more/shop": "more/shop", shop: "more/shop", courses: "more/shop", "more/chores": "more/chores", chores: "more/chores", taches: "more/chores", tâches: "more/chores", "more/fams": "more/fams", fams: "more/fams", familles: "more/fams", "more/villa": "more/villa", villa: "more/villa", install: "install", installer: "install", propose: "propose", proposer: "propose" };
const askTarget = (t) => { t = String(t).toLowerCase().trim().replace(/^\/+|\/+$/g, ""); return ASK_TARGETS[t] || ASK_TARGETS[t.split("/").pop()] || null; };
function askGo(t) {
  closeSheet(); const [a, b] = t.split("/");
  if (t === "install") return installTip(); if (t === "propose") { go("acts"); return setTimeout(() => openPropose(), 50); }
  go(a, b || undefined);
}

// ---------- Activités spontanées (pétanque, tennis, courses…) ----------
const SPONT = [["apero","🥂","Apéro"],["autre","✨","Autre"],["petanque","🎯","Pétanque"],["tennis","🎾","Tennis"],["courses","🛒","Courses"],["piscine","🏊","Piscine"],["plage","🏖️","Plage"],["balade","🚶","Balade"],["velo","🚲","Vélo"],["footing","🏃","Footing"],["foot","⚽","Foot"],["glace","🍦","Glace"],["cafe","☕","Café"],["marche","🧺","Marché"],["jeux","🃏","Jeux"]];
const spontK = (k) => SPONT.find((x) => x[0] === k) || SPONT[1];
const spontJoins = (id) => (S.data.spontjoin || []).filter((j) => j.sid === id && j.in);
const spontLive = () => (S.data.spont || []).filter((x) => x.status === "open" && Date.now() < x.when + 2 * 3600000 && (x.scope !== "fam" || x.fam === S.me)).sort((a, b) => a.when - b.when);
function spontWhen(t) {
  const m = Math.round((t - Date.now()) / 60000), hh = new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (m <= 2 && m >= -120) return m > -5 ? "maintenant" : "en cours";
  if (m < 60) return `dans ${m} min`;
  const d = new Date(t).toDateString() === new Date().toDateString() ? "" : new Date(t).toLocaleDateString("fr-FR", { weekday: "long" }) + " ";
  return `${d}à ${hh}`;
}
function spontCard() {
  const live = spontLive();
  const launcher = `<div class="rounded-3xl bg-gradient-to-br from-emerald-400 to-teal-500 p-4 text-white shadow-md shadow-teal-500/20">
    <button onclick="APP.newSpont()" class="press flex w-full items-center gap-3 text-left"><span class="text-4xl">⚡</span><span class="flex-1"><span class="block text-lg font-black">Activité spontanée</span><span class="text-sm text-white/90">Un apéro, une pétanque, les courses… lance, les autres suivent !</span></span><span class="text-2xl">›</span></button>
    <div class="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">${SPONT.filter((x) => !isKid() || x[0] !== "apero").slice(0, 10).map(([k, e, n]) => `<button onclick="APP.newSpont('${k}')" class="press flex shrink-0 items-center gap-1.5 rounded-full bg-white/25 px-3 py-1.5 text-sm font-bold backdrop-blur">${e} ${n}</button>`).join("")}</div></div>`;
  return live.map(spontItem).join("") + launcher;
}
function spontItem(x) {
  const k = spontK(x.kind), js = spontJoins(x.id), mine = js.find((j) => j.who === meWho()), isBy = x.by === meWho();
  const full = x.max && js.length + 1 >= x.max, needs = (S.data.spontjoin || []).filter((j) => j.sid === x.id && j.need);
  const names = [whoName2(x.by), ...js.map((j) => whoName2(j.who))];
  return `<div class="rounded-3xl bg-white p-4 shadow-md ring-2 ring-emerald-300">
    <div class="flex items-center gap-3"><span class="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-emerald-100 text-3xl ${spontWhen(x.when) === "maintenant" ? "animate-bounce" : ""}">${x.emoji || k[1]}</span>
      <div class="min-w-0 flex-1"><div class="truncate text-lg font-black">${esc(x.title)}</div><div class="text-sm font-bold text-emerald-600">⏰ ${spontWhen(x.when)}${x.place ? ` · 📍 ${esc(x.place)}` : ""}</div>
      <div class="text-xs text-slate-500">${x.scope === "fam" ? "👨‍👩‍👧 En famille · " : ""}lancé par ${esc(whoName2(x.by))}</div></div></div>
    ${x.note ? `<div class="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">💬 ${esc(x.note)}</div>` : ""}
    <div class="mt-3 flex flex-wrap gap-1.5">${names.map((n, i) => `<span class="rounded-full ${i ? "bg-emerald-50 text-emerald-700" : "bg-emerald-500 text-white"} px-2.5 py-1 text-xs font-bold">${esc(n)}</span>`).join("")}${x.max ? `<span class="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-500">${names.length}/${x.max} places</span>` : ""}</div>
    ${x.kind === "courses" && needs.length ? `<div class="mt-3 rounded-xl bg-amber-50 p-3 text-sm"><div class="mb-1 font-black text-amber-800">🛒 À ramener</div>${needs.map((j) => `<div class="flex gap-2"><span class="font-bold">${esc(whoName2(j.who))} :</span><span class="flex-1">${esc(j.need)}</span></div>`).join("")}</div>` : ""}
    <div class="mt-3 flex gap-2">${isBy
      ? `<button onclick="APP.spontNudge('${x.id}')" class="press flex-1 rounded-2xl bg-emerald-500 py-2.5 text-sm font-black text-white">📣 Relancer</button><button onclick="APP.spontEnd('${x.id}')" class="press rounded-2xl bg-slate-100 px-4 py-2.5 text-sm font-bold text-slate-600">Terminer</button>`
      : `<button onclick="APP.spontJoin('${x.id}')" ${full && !mine ? "disabled" : ""} class="press flex-1 rounded-2xl ${mine ? "bg-emerald-100 text-emerald-700" : full ? "bg-slate-100 text-slate-400" : "bg-emerald-500 text-white"} py-2.5 text-sm font-black">${mine ? "✓ J'y vais (annuler)" : full ? "Complet 😕" : "🙋 Je viens !"}</button>
         ${x.kind === "courses" ? `<button onclick="APP.spontNeed('${x.id}')" class="press rounded-2xl bg-amber-100 px-3 py-2.5 text-sm font-bold text-amber-800">🛒 Ramène-moi…</button>` : ""}`}</div></div>`;
}
function newSpont(kind) {
  const k = kind || (isKid() ? "petanque" : "apero");
  S.spontF = { kind: k, inMin: 0, scope: "all", max: 0 };
  spontSheet();
}
function spontSheet() {
  const f = S.spontF, k = spontK(f.kind), chip = (on) => on ? "bg-emerald-500 text-white shadow" : "bg-slate-100 text-slate-700";
  sheet(`<div class="text-center text-6xl">${k[1]}</div><h2 class="mt-1 text-center text-2xl font-black">On se fait un truc ?</h2>
    <p class="text-center text-sm text-slate-500">Les autres reçoivent une notif et peuvent te rejoindre.</p>
    <div class="mt-4 grid grid-cols-5 gap-1.5">${SPONT.filter((x) => !isKid() || x[0] !== "apero").map(([id, e, n]) => `<button onclick="APP.spontSet('kind','${id}')" class="press rounded-2xl py-2 text-center ${chip(f.kind === id)}"><div class="text-2xl">${e}</div><div class="text-[10px] font-bold leading-tight">${n}</div></button>`).join("")}</div>
    <form onsubmit="APP.spontSend(event)" class="mt-4 space-y-3">
      <input id="spTitle" name="title" value="${esc(f.title || (f.kind === "autre" ? "" : k[2]))}" placeholder="Quoi ? (ex : partie de cartes)" required class="w-full rounded-2xl bg-slate-100 px-4 py-3 font-bold outline-none">
      <div><div class="mb-1.5 text-sm font-bold text-slate-600">⏰ Quand ?</div><div class="flex flex-wrap gap-1.5">${[[0, "Maintenant"], [15, "Dans 15 min"], [30, "Dans 30 min"], [60, "Dans 1 h"], [-1, "À une heure…"]].map(([m, l]) => `<button type="button" onclick="APP.spontSet('inMin',${m})" class="press rounded-full px-3 py-2 text-sm font-bold ${chip(f.inMin === m)}">${l}</button>`).join("")}</div>
        ${f.inMin === -1 ? `<input type="time" name="at" value="${f.at || ""}" required class="mt-2 w-full rounded-2xl bg-slate-100 px-4 py-3 font-bold">` : ""}</div>
      <input name="place" value="${esc(f.place || "")}" placeholder="📍 Où ? (facultatif : terrain, Carrefour…)" class="w-full rounded-2xl bg-slate-100 px-4 py-3 outline-none">
      <input name="note" value="${esc(f.note || "")}" placeholder="💬 Un mot ? (facultatif : prenez des raquettes…)" class="w-full rounded-2xl bg-slate-100 px-4 py-3 outline-none">
      ${f.kind === "courses" ? `<p class="rounded-2xl bg-amber-50 px-3 py-2 text-xs text-amber-800">🛒 Les autres pourront te demander de ramener quelque chose.</p>` : ""}
      <div><div class="mb-1.5 text-sm font-bold text-slate-600">👥 Places</div><div class="flex flex-wrap gap-1.5">${[[0, "Pas de limite"], [2, "2"], [4, "4"], [6, "6"], [8, "8"]].map(([m, l]) => `<button type="button" onclick="APP.spontSet('max',${m})" class="press rounded-full px-3 py-2 text-sm font-bold ${chip(f.max === m)}">${l}</button>`).join("")}</div></div>
      <div class="grid grid-cols-2 gap-2">${[["all", "🌍 Tout le monde"], ["fam", "👨‍👩‍👧 Ma famille"]].map(([v, l]) => `<button type="button" onclick="APP.spontSet('scope','${v}')" class="press rounded-2xl py-2.5 text-sm font-bold ${chip(f.scope === v)}">${l}</button>`).join("")}</div>
      <button class="press w-full rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 py-4 text-lg font-black text-white shadow-lg shadow-emerald-500/30">📣 C'est parti !</button></form>`);
}
function spontKeep() { const m = $("#modal form"); if (!m) return; const f = S.spontF; f.title = m.title.value; f.place = m.place.value; f.note = m.note.value; if (m.at) f.at = m.at.value; }
function spontSet(key, v) {
  spontKeep(); const f = S.spontF;
  if (key === "kind") { const old = spontK(f.kind)[2]; if (!f.title || f.title === old) f.title = v === "autre" ? "" : spontK(v)[2]; }
  f[key] = v; spontSheet();
}
async function spontSend(e) {
  e.preventDefault(); spontKeep(); const f = S.spontF, k = spontK(f.kind);
  let when = Date.now() + Math.max(0, f.inMin) * 60000;
  if (f.inMin === -1) { const [h, m] = (f.at || "").split(":").map(Number); const d = new Date(); d.setHours(h || 0, m || 0, 0, 0); if (d.getTime() < Date.now() - 30 * 60000) d.setDate(d.getDate() + 1); when = d.getTime(); }
  const x = { id: uid(), kind: f.kind, emoji: k[1], title: f.title.trim() || k[2], when, place: f.place.trim(), note: f.note.trim(), max: f.max || 0, scope: f.scope, by: meWho(), fam: S.me, status: "open", createdAt: Date.now() };
  closeSheet(); await save("spont", x, true); toast(`${k[1]} C'est lancé !`);
  notifyTournee(`${k[1]} ${x.title} ${spontWhen(when)} !`, `${whoName2(x.by)} lance : qui vient ?${x.place ? " 📍 " + x.place : ""}`, x.scope === "fam");
}
async function spontJoin(id) {
  const x = (S.data.spont || []).find((y) => y.id === id); if (!x) return;
  const jid = id + "_" + meWho(), j = (S.data.spontjoin || []).find((y) => y.id === jid) || { id: jid, sid: id, who: meWho(), fam: S.me };
  const on = !j.in; await save("spontjoin", { ...j, in: on, at: Date.now() }, true);
  toast(on ? "🙋 Tu es inscrit, à tout de suite !" : "Ok, désinscrit");
}
async function spontNeed(id) {
  const x = (S.data.spont || []).find((y) => y.id === id), jid = id + "_" + meWho();
  const j = (S.data.spontjoin || []).find((y) => y.id === jid) || { id: jid, sid: id, who: meWho(), fam: S.me };
  const t = prompt(`🛒 Que doit ramener ${whoName2(x.by)} ?`, j.need || ""); if (t === null) return;
  await save("spontjoin", { ...j, need: t.trim(), at: Date.now() }, true); toast(t.trim() ? "🛒 Demande ajoutée" : "Demande retirée");
}
function spontNudge(id) { const x = (S.data.spont || []).find((y) => y.id === id); if (!x) return; notifyTournee(`📣 ${x.emoji} ${x.title} ${spontWhen(x.when)}`, `Il reste de la place, rejoins ${whoName2(x.by)} !`, x.scope === "fam"); toast("📣 Relance envoyée"); }
async function spontEnd(id) { const x = (S.data.spont || []).find((y) => y.id === id); if (!x) return; await save("spont", { ...x, status: "done" }, true); toast("👍 Terminé"); }

async function notifyTournee(title, body, famOnly) { if (SIM.on) return simNotify(title, body); api("POST", { title, body, fam: S.me, tournee: true, famOnly: !!famOnly, endpoint: await myEndpoint() }, "", "/api/push/notify").catch(() => {}); }

function tourneeCard() {
  if (isKid()) return "";
  const r = activeRound();
  if (!r) return `<button onclick="APP.newRound()" class="press flex w-full items-center gap-4 rounded-3xl bg-gradient-to-r from-amber-400 to-orange-500 p-4 text-left text-white shadow-md shadow-orange-500/20"><span class="text-4xl">🍹</span><span class="flex-1"><span class="block text-lg font-black">Préparer une tournée</span><span class="text-sm text-white/85">Chacun choisit sa boisson depuis son téléphone</span></span><span class="text-2xl">›</span></button>`;
  const ords = roundOrders(r.id), mine = ords.find((o) => o.who === meWho());
  const drinks = ords.filter((o) => o.drink);
  return `<button onclick="APP.openRound('${r.id}')" class="press block w-full rounded-3xl bg-gradient-to-r from-amber-400 to-orange-500 p-4 text-left text-white shadow-md shadow-orange-500/20">
    <div class="flex items-center gap-3"><span class="text-4xl animate-bounce">🍹</span><span class="flex-1"><span class="block text-lg font-black">Tournée en cours !</span><span class="text-sm text-white/90">par ${esc(whoName2(r.by))}${r.helper ? ` · 🙋 ${esc(whoName2(r.helper))}` : ""}</span></span><span class="rounded-full bg-white/25 px-2.5 py-1 text-sm font-black">${drinks.length} 🥂</span></div>
    <div class="mt-3 rounded-2xl bg-white/20 px-3 py-2 text-sm font-bold backdrop-blur">${mine?.drink ? `✓ Ta boisson : ${drinkEmoji(mine.drink)} ${esc(mine.drink)}` : "👉 Touche pour choisir ta boisson"}</div></button>`;
}
function newRound() {
  if (kidNo("Les tournées")) return;
  const ps = people().filter((p) => p.id !== meWho());
  sheet(`<div class="text-center text-6xl">🍹</div><h2 class="mt-2 text-center text-2xl font-black">Préparer une tournée</h2>
    <p class="text-center text-sm text-slate-500">Les autres reçoivent une notification et choisissent leur boisson.</p>
    ${tourneeDemo() ? `<div class="mt-3 rounded-2xl bg-sky-50 p-3 text-xs text-sky-900">🧪 <b>Mode démo</b> jusqu'au 5 août 2027 : seule <b>ta famille</b> reçoit la notification. Tout le groupe la recevra 2 jours avant les vacances.</div>` : ""}
    <form onsubmit="APP.startRound(event)" class="mt-4 space-y-4">
      <div><div class="mb-2 text-sm font-bold text-slate-600">🔔 Qui prévenir ?</div><div class="grid grid-cols-2 gap-2">${[["all", "🌍 Tout le groupe"], ["fam", `🏠 ${esc(myFam().name)}`]].map(([v, l], i) => `<label class="cursor-pointer"><input type="radio" name="scope" value="${v}" ${i === 0 ? "checked" : ""} class="peer hidden"><span class="block truncate rounded-2xl bg-slate-100 px-2 py-3 text-center text-sm font-bold peer-checked:bg-slate-900 peer-checked:text-white">${l}</span></label>`).join("")}</div></div>
      ${field("note", "Où et quand ?", "", "Ex : Apéro sur la terrasse, 19h")}
      <div><div class="mb-2 text-sm font-bold text-slate-600">🙋 Inviter quelqu'un à m'aider (facultatif)</div>
        <div class="flex flex-wrap gap-2"><label class="cursor-pointer"><input type="radio" name="helper" value="" checked class="peer hidden"><span class="block rounded-full bg-slate-100 px-3 py-2 text-sm font-bold peer-checked:bg-slate-900 peer-checked:text-white">Personne</span></label>
        ${ps.map((p) => `<label class="cursor-pointer"><input type="radio" name="helper" value="${p.id}" class="peer hidden"><span class="block rounded-full bg-slate-100 px-3 py-2 text-sm font-bold peer-checked:bg-orange-500 peer-checked:text-white">${fi(fam(p.fam))} ${esc(p.name)}</span></label>`).join("")}</div></div>
      <button class="press w-full rounded-2xl bg-orange-500 py-4 text-lg font-black text-white shadow-lg shadow-orange-500/30">🔔 Lancer la tournée</button></form>`);
}
async function startRound(e) {
  e.preventDefault(); const f = e.target;
  const helper = (f.querySelector("[name=helper]:checked") || {}).value || "";
  const note = f.note.value.trim();
  const scope = (f.querySelector("[name=scope]:checked") || {}).value || "all";
  const r = { id: uid(), by: meWho(), fam: S.me, helper, note, scope, status: "open", createdAt: Date.now() };
  closeSheet();
  await save("rounds", r, true);
  const me = whoName2(r.by);
  notifyTournee(`🍹 ${me} prépare une tournée !`, `${note ? note + " · " : ""}Choisis ta boisson dans l'appli${helper ? ` · ${whoName2(helper)}, tu es invité(e) à l'aider 🙋` : ""}`, scope === "fam");
  toast(scope === "fam" || tourneeDemo() ? "🍹 Tournée lancée, ta famille est notifiée" : "🍹 Tournée lancée, tout le monde est notifié");
  openRound(r.id);
}
const roundFor = () => (S.roundFor && myMembers().some((m) => m.id === S.roundFor) ? S.roundFor : meWho());
function openRound(rid) {
  if (kidNo("Les tournées")) return;
  const r = S.data.rounds.find((x) => x.id === rid); if (!r) return;
  const ords = roundOrders(rid), forWho = roundFor(), mine = ords.find((o) => o.who === forWho);
  const isBoss = r.by === meWho() || r.helper === meWho();
  const counts = {}; ords.filter((o) => o.drink).forEach((o) => { (counts[o.drink] ||= []).push(o.who); });
  const helpers = [...new Set([r.helper, ...ords.filter((o) => o.helping).map((o) => o.who)].filter(Boolean))];
  const customs = [...new Set(S.data.roundorders.map((o) => o.drink).filter((d) => d && !DRINKS.some((x) => x[1] === d)))].slice(0, 6);
  const served = r.status === "served";
  sheet(`<div class="text-center text-5xl">🍹</div><h2 class="mt-1 text-center text-2xl font-black">${served ? "Tournée servie ✓" : "Tournée !"}</h2>
    <p class="text-center text-sm text-slate-500">par ${esc(whoName2(r.by))}${r.note ? ` · ${esc(r.note)}` : ""}</p>
    ${helpers.length ? `<p class="mt-1 text-center text-sm font-bold text-orange-600">🙋 Aide : ${helpers.map((h) => esc(whoName2(h))).join(", ")}</p>` : ""}
    ${served ? "" : `<div class="mt-4">${myMembers().length > 1 ? `<div class="mb-1.5 text-xs font-bold text-slate-500">Commander pour :</div><div class="-mx-5 mb-3 flex gap-1.5 overflow-x-auto px-5 no-scrollbar">${myMembers().map((m) => { const o = ords.find((x) => x.who === m.id); return `<button onclick="APP.roundFor('${rid}','${m.id}')" class="press shrink-0 rounded-full px-3 py-2 text-sm font-bold ${m.id === forWho ? "bg-orange-500 text-white shadow" : "bg-slate-100"}">${m.type === "enfant" ? "🧒" : "🧑"} ${esc(m.name)}${o?.drink ? ` ${drinkEmoji(o.drink)}` : ""}</button>`; }).join("")}</div>` : ""}
      <div class="mb-2 text-sm font-bold text-slate-600">${forWho === meWho() ? "Ta boisson" : `Boisson de ${esc(whoName2(forWho))}`} ${mine?.drink ? `: <span class="text-orange-600">${drinkEmoji(mine.drink)} ${esc(mine.drink)}</span>` : ""}</div>
      <div class="grid grid-cols-3 gap-2">${[...DRINKS, ...customs.map((c) => ["🥂", c])].map(([e, d]) => `<button onclick="APP.orderDrink('${rid}','${esc(d).replace(/'/g, "\\'")}')" class="press flex flex-col items-center rounded-2xl py-3 text-sm font-bold ${mine?.drink === d ? "bg-orange-500 text-white shadow-md" : "bg-slate-100"}"><span class="text-3xl">${e}</span>${esc(d)}</button>`).join("")}</div>
      <form onsubmit="event.preventDefault();APP.orderDrink('${rid}',this.d.value.trim())" class="mt-2 flex gap-2"><input name="d" placeholder="Autre boisson…" class="min-w-0 flex-1 rounded-2xl bg-slate-100 px-4 py-3"><button class="press rounded-2xl bg-slate-900 px-4 font-bold text-white">OK</button></form>
      <div class="mt-2 grid grid-cols-2 gap-2">
        ${mine?.drink ? `<button onclick="APP.orderDrink('${rid}','')" class="press rounded-2xl bg-slate-100 py-3 text-sm font-bold">🙅 Rien pour moi</button>` : `<span></span>`}
        ${r.by !== meWho() ? `<button onclick="APP.helpRound('${rid}')" class="press rounded-2xl py-3 text-sm font-bold ${mine?.helping ? "bg-emerald-500 text-white" : "bg-emerald-50 text-emerald-700"}">${mine?.helping ? "✓ Je viens t'aider" : "🙋 Je viens t'aider"}</button>` : ""}
      </div></div>`}
    <div class="mt-5 rounded-3xl bg-slate-50 p-4"><div class="mb-2 flex items-center justify-between"><div class="font-black">📋 La commande</div><span class="text-sm font-black text-orange-600">${ords.filter((o) => o.drink).length} boisson${ords.filter((o) => o.drink).length > 1 ? "s" : ""}</span></div>
      ${Object.entries(counts).sort((a, b) => b[1].length - a[1].length).map(([d, ws]) => `<div class="flex items-start gap-3 border-t border-slate-200 py-2 first:border-0"><span class="text-2xl">${drinkEmoji(d)}</span><div class="flex-1"><div class="font-bold">${ws.length} × ${esc(d)}</div><div class="text-xs text-slate-500">${ws.map((w) => esc(whoName2(w))).join(", ")}</div></div></div>`).join("") || `<p class="text-sm text-slate-400">En attente des réponses… ⏳</p>`}</div>
    ${isBoss && !served ? `<button onclick="APP.serveRound('${rid}')" class="press mt-4 w-full rounded-2xl bg-emerald-600 py-4 text-lg font-black text-white">✅ Servi ! Santé 🥂</button>` : ""}
    ${r.by === meWho() ? `<button onclick="if(confirm('Annuler la tournée ?')){APP.closeSheet();APP.remove('rounds','${rid}')}" class="mt-2 w-full py-2 text-sm font-bold text-rose-600">Annuler la tournée</button>` : ""}`);
}
function orderDrink(rid, drink) {
  vibrate(); const w = roundFor();
  const id = `${rid}__${w}`; const cur = S.data.roundorders.find((o) => o.id === id) || { id, roundId: rid, who: w };
  save("roundorders", { ...cur, drink: drink || "", at: Date.now() }, true).then(() => openRound(rid));
  if (drink) toast(`${drinkEmoji(drink)} ${drink} noté !`);
}
function helpRound(rid) {
  const id = `${rid}__${meWho()}`; const cur = S.data.roundorders.find((o) => o.id === id) || { id, roundId: rid, who: meWho() };
  const helping = !cur.helping;
  save("roundorders", { ...cur, helping }, true).then(() => openRound(rid));
  if (helping) { const r = S.data.rounds.find((x) => x.id === rid); notifyTournee(`🙋 ${whoName2(meWho())} vient aider pour la tournée`, `Tournée de ${whoName2(r.by)}`, r.scope === "fam"); toast("🙋 Merci !"); }
}
function serveRound(rid) {
  const r = S.data.rounds.find((x) => x.id === rid); closeSheet();
  save("rounds", { ...r, status: "served", servedAt: Date.now() }, true);
  toast("🥂 Santé !");
}
// =====================================================================

// ---------- Feuille (bottom sheet) ----------
function sheet(html) {
  $("#modal").innerHTML = `<div class="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50" onclick="if(event.target===this)APP.closeSheet()">
    <div class="sheet-enter relative max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-[28px] bg-white p-5 safe-b shadow-2xl">
      <div class="sticky -top-5 z-10 -mx-5 -mt-5 mb-1 flex justify-center bg-transparent pt-2"><div class="h-1.5 w-12 rounded-full bg-slate-300"></div></div>
      <button onclick="APP.closeSheet()" class="absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-full bg-slate-900/60 text-white">✕</button>
      ${html}<div class="h-4"></div></div></div>`;
  document.body.style.overflow = "hidden";
}
function closeSheet() { $("#modal").innerHTML = ""; document.body.style.overflow = ""; fetchPreview._last = null; }

// ---------- Navigation ----------
function go(tab, sub) {
  vibrate();
  if (tab === "restos" || tab === "acts") { const k = tab === "restos" ? "resto" : "activity"; if (curKind() !== k || S.tab !== "acts") { S.kind = k; S.actTab = null; S.actF = new Set(); } tab = "acts"; }
  if (sub === "trash") S.trash = null;
  if (sub === "suivi" || sub === "admin") S.status = null;
  
  S.tab = tab; S.sub = sub || null;
  renderView(); window.scrollTo({ top: 0 });
}
function switchFam() { S.me = ""; S.mePerson = ""; ls.del("vac_family"); ls.del("vac_person"); render(); }
function pick(id) { S.me = id; ls.set("vac_family", id); S.tab = "home"; if (!(fam(id).members || []).some((m) => m.id === S.mePerson)) { S.mePerson = ""; ls.del("vac_person"); } render(); }
// ---------- 📱 Guide d'installation illustré ----------
const isAndroid = () => /android/i.test(navigator.userAgent);
const isSamsung = () => /SamsungBrowser/i.test(navigator.userAgent);
let deferredInstall = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; });
async function nativeInstall() { if (!deferredInstall) return; deferredInstall.prompt(); const r = await deferredInstall.userChoice.catch(() => null); deferredInstall = null; if (r && r.outcome === "accepted") toast("📲 Installée ! Ouvre-la depuis ton écran d'accueil"); }
const ICON = `<img src="/icon-192.png" style="width:100%;height:100%;border-radius:22%;display:block" alt="">`;
const URLTXT = "villa-vacances2027…";
// Téléphone dessiné (style capture d'écran)
const phone = (inner) => `<div style="width:210px;height:360px" class="mx-auto flex flex-col overflow-hidden rounded-[30px] border-[7px] border-slate-900 bg-white text-[11px] leading-tight text-slate-800 shadow-xl">
  <div class="flex items-center justify-between bg-white px-4 pt-1.5 pb-1 text-[9px] font-bold"><span>9:41</span><span class="h-3 w-12 rounded-full bg-slate-900"></span><span>📶 🔋</span></div>${inner}</div>`;
const siteBody = (dim) => `<div class="relative flex-1 overflow-hidden ${dim ? "opacity-40" : ""}"><div class="h-20 bg-gradient-to-br from-sky-700 to-slate-900 p-2 text-white"><div class="text-[8px] font-bold opacity-70">LA CALIFORNIAN · MOUGINS</div><div class="text-xl font-black">J-250</div></div>
  <div class="space-y-1.5 p-2"><div class="h-7 rounded-lg bg-amber-100"></div><div class="h-7 rounded-lg bg-orange-400"></div><div class="h-7 rounded-lg bg-slate-100"></div><div class="h-7 rounded-lg bg-slate-100"></div></div></div>`;
const T = (x) => `<span class="tap">${x}</span>`;
const dialog = (title, txt, no, yes) => `<div class="relative flex-1 bg-slate-500/60">${siteBody(true)}<div class="absolute inset-x-3 top-1/3 rounded-2xl bg-white/95 text-center shadow-xl"><div class="p-3"><div class="font-black">${title}</div><div class="mt-1 text-[10px] text-slate-500">${txt}</div></div><div class="grid grid-cols-2 border-t border-slate-200 text-[12px]"><span class="border-r border-slate-200 py-2 text-sky-600">${no}</span><span class="py-2 font-bold text-sky-600">${T(yes)}</span></div></div></div>`;
const homeScreen = () => `<div class="flex-1 bg-gradient-to-b from-indigo-400 via-sky-400 to-emerald-300 p-3"><div class="grid grid-cols-4 gap-x-2 gap-y-3">
  ${["📞", "💬", "📷", "🗺️", "⏰", "🎵", "⚙️"].map((e) => `<div class="text-center"><div class="grid aspect-square place-items-center rounded-[22%] bg-white/80 text-lg">${e}</div></div>`).join("")}
  <div class="text-center"><div class="tap aspect-square">${ICON}</div><div class="mt-0.5 truncate text-[7px] font-bold text-white">Mougins 2027</div></div></div></div>`;
const notifStep = (os) => ({ img: phone(os === "ios" ? dialog("« Mougins 2027 » souhaite vous envoyer des notifications", "Alertes, sons et pastilles", "Refuser", "Autoriser") : dialog("Autoriser Mougins 2027 à vous envoyer des notifications ?", "", "Ne pas autoriser", "Autoriser")),
  txt: `Dans l'appli, touche <b>🔔 Activer les notifications</b>, puis <b>Autoriser</b>. C'est fini ! 🎉
    <div class="mt-1 text-xs text-slate-500">${os === "ios" ? "Refusé par erreur ? Réglages de l'iPhone → <b>Notifications</b> → <b>Mougins 2027</b> → active <b>Autoriser les notifications</b>. (Il faut iOS 16.4 ou plus récent.)<br>🔈 Pour qu'elles sonnent et restent affichées : <b>Sons</b> activé, bannières <b>Persistant</b>, distribution <b>Immédiate</b>." : "Refusé par erreur ? Appui long sur l'icône <b>Mougins 2027</b> → <b>ⓘ Infos</b> → <b>Notifications</b> → active-les."}</div>
    ${os === "ios" ? "" : `<div class="mt-2 rounded-xl bg-amber-50 p-2 text-xs text-amber-900"><b>⚠️ Important sur Android</b> : Paramètres → <b>Applications</b> → <b>Chrome</b> (ou Samsung Internet) → <b>Batterie</b> → <b>Sans restriction</b>. Sinon le téléphone coupe le navigateur et les notifications n'arrivent pas écran éteint.</div>`}
    <div class="mt-1 text-xs text-slate-500">Ensuite : Plus → <b>📨 Tester</b> pour vérifier que tout marche.</div>` });
const codeHint = () => `<div class="mt-1 text-xs text-slate-500">Tu es connecté automatiquement. Si l'appli demande le code, c'est <b>%%CODE%%</b>.</div>`;
const GUIDES = {
  ios: { label: "🍎 iPhone", steps: [
    { img: phone(`${siteBody()}<div class="flex items-center gap-1.5 bg-[#f4efe9] px-2 pb-3 pt-2"><span class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-stone-300/90 text-base text-white">‹</span><div class="flex min-w-0 flex-1 items-center gap-1.5 rounded-full bg-stone-300/90 px-2.5 py-1.5 text-white">${T(`<span class="text-[15px] font-bold leading-none">☰</span>`)}<span class="min-w-0 flex-1 truncate text-center text-[10px]">${URLTXT}</span><span class="text-[12px]">↻</span></div><span class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-stone-300/90 text-xs text-white">⧉</span></div>`),
      txt: `Ouvre le lien dans <b>Safari</b> 🧭. En bas de l'écran, touche les <b>3 traits ☰</b> à <b>gauche de l'adresse</b>.
      <div class="mt-1.5 space-y-1 rounded-xl bg-slate-50 p-2 text-xs text-slate-600">
        <div>📱 <b>iOS plus ancien</b> (pas de ☰) : touche directement <b>Partager ⬆️</b> au milieu de la barre du bas, puis va à l'étape 3.</div>
        <div>👆 La barre a disparu ? Touche le bas de l'écran pour la faire revenir.</div>
        <div>💬 Le lien s'est ouvert <b>dans WhatsApp, Messenger, Instagram ou Gmail</b> ? Touche <b>⋯</b> ou <b>🧭</b> → <b>Ouvrir dans Safari</b>.</div>
        <div>🌐 Tu utilises <b>Chrome sur iPhone</b> ? Ça marche aussi : bouton <b>⬆️</b> à droite de l'adresse.</div></div>` },
    { img: phone(`<div class="relative flex-1 bg-[#f4efe9]">${siteBody(true)}<div class="absolute inset-x-5 bottom-3 overflow-hidden rounded-[22px] bg-stone-500/90 py-1.5 text-[11px] text-white shadow-2xl backdrop-blur">
        ${[["◐", "Demander à Siri"], ["🔤", "Traduire"]].map(([i, t]) => `<div class="flex items-center gap-2.5 px-3 py-1.5"><span class="w-4 text-center">${i}</span>${t}</div>`).join("")}
        <div class="mx-3 my-1 h-px bg-white/25"></div>
        <div class="flex items-center gap-2.5 px-3 py-1.5 font-bold">${T(`<span class="flex items-center gap-2.5"><span class="w-4 text-center">⬆️</span>Partager</span>`)}</div>
        ${[["🔖", "Ajouter aux favoris"], ["📖", "Ajouter un signet à…"]].map(([i, t]) => `<div class="flex items-center gap-2.5 px-3 py-1.5"><span class="w-4 text-center">${i}</span>${t}</div>`).join("")}
        <div class="mx-3 my-1 h-px bg-white/25"></div>
        ${[["🔍", "Rechercher dans la page"], ["🔎", "Zoom de la page"]].map(([i, t]) => `<div class="flex items-center gap-2.5 px-3 py-1.5 opacity-80"><span class="w-4 text-center">${i}</span>${t}</div>`).join("")}</div></div>`),
      txt: `Un menu s'ouvre : touche <b>« Partager » ⬆️</b>.` },
    { img: phone(`<div class="relative flex-1 bg-slate-500/60">${siteBody(true)}<div class="absolute inset-x-0 bottom-0 rounded-t-2xl bg-slate-100 p-2"><div class="mx-auto mb-2 h-1 w-8 rounded-full bg-slate-300"></div><div class="mb-2 flex items-center gap-2 rounded-xl bg-white p-2"><span class="h-6 w-6">${ICON}</span><b>Mougins 2027</b></div>
      <div class="divide-y divide-slate-100 rounded-xl bg-white text-[11px]"><div class="flex justify-between p-2"><span>Copier</span><span>📋</span></div><div class="flex justify-between p-2"><span>Ajouter aux favoris</span><span>☆</span></div><div class="flex justify-between p-2 font-bold">${T("Sur l'écran d'accueil")}<span>⊞</span></div><div class="flex justify-between p-2 text-slate-400"><span>Imprimer</span><span>🖨️</span></div></div></div></div>`),
      txt: `Dans le menu qui s'ouvre, <b>fais défiler vers le bas</b> (pas les icônes du haut !) et touche <b>« Sur l'écran d'accueil »</b> ⊞.<div class="mt-1 text-xs text-slate-500">Pas dans la liste ? Touche <b>Plus</b> ou <b>Modifier les actions</b> tout en bas, puis ajoute-le.</div>` },
    { img: phone(`<div class="flex-1 bg-slate-100"><div class="flex items-center justify-between border-b border-slate-200 bg-white px-2 py-2 text-[10px]"><span class="text-sky-600">Annuler</span><b>Écran d'accueil</b><span class="font-bold text-sky-600">${T("Ajouter")}</span></div>
      <div class="m-2 flex items-center gap-2 rounded-xl bg-white p-2"><span class="h-10 w-10 shrink-0">${ICON}</span><div><b>Mougins 2027</b><div class="text-[9px] text-slate-400">${URLTXT}</div></div></div><div class="m-2 flex items-center justify-between rounded-xl bg-white p-2"><span>Ouvrir en tant qu'app web</span><span class="h-4 w-7 rounded-full bg-emerald-500"></span></div></div>`),
      txt: `Laisse <b>« Ouvrir en tant qu'app web »</b> activé (vert) et touche <b>Ajouter</b> en haut à droite.<div class="mt-1 text-xs text-slate-500">Pas d'interrupteur sur ton iPhone ? Normal sur les anciens iOS : touche simplement <b>Ajouter</b>.</div>` },
    { img: phone(homeScreen()), txt: `L'icône <b>Mougins 2027</b> apparaît sur ton écran d'accueil. <b>Ouvre l'appli depuis cette icône</b>, plus depuis Safari.${codeHint()}` },
    notifStep("ios")] },
  samsung: { label: "📱 Samsung", steps: [
    { img: phone(`${siteBody()}<div class="border-t border-slate-200 bg-white px-2 pt-1.5 pb-3"><div class="rounded-full bg-slate-100 py-1.5 text-center text-[10px]">🔒 ${URLTXT}</div><div class="mt-2 flex justify-between px-1 text-[14px]"><span>‹</span><span>›</span><span>🏠</span><span>⧉</span>${T("☰")}</div></div>`),
      txt: `Ouvre le lien dans <b>Samsung Internet</b> 🌐 (le navigateur violet). Touche le menu <b>☰</b> en bas à droite.
      <div class="mt-1.5 space-y-1 rounded-xl bg-slate-50 p-2 text-xs text-slate-600"><div>⚡ Tu vois une icône <b>⬇️ Installer</b> dans la barre d'adresse ? Touche-la et saute directement à l'étape 4.</div>
        <div>🌐 Tu ouvres plutôt les liens avec <b>Chrome</b> ? Va dans l'onglet <b>🤖 Android</b> ci-dessus.</div></div>` },
    { img: phone(`<div class="relative flex-1 bg-slate-500/60">${siteBody(true)}<div class="absolute inset-x-0 bottom-0 rounded-t-2xl bg-white p-3"><div class="grid grid-cols-4 gap-2 text-center text-[8px]">
      ${[["☆", "Ajouter aux favoris"], ["📑", "Favoris"], ["⬇️", "Télécharg."], ["🕘", "Historique"]].map(([e, t]) => `<div><div class="text-base">${e}</div>${t}</div>`).join("")}
      <div class="tap"><div class="text-base">➕</div><b>Ajouter la page à</b></div>${[["🔒", "Mode secret"], ["⚙️", "Paramètres"], ["🌙", "Mode sombre"]].map(([e, t]) => `<div><div class="text-base">${e}</div>${t}</div>`).join("")}</div></div></div>`),
      txt: `Touche <b>« ➕ Ajouter la page à »</b>.<div class="mt-1 text-xs text-slate-500">Pas visible ? Fais glisser le menu vers la gauche ou vers le haut pour voir les autres icônes.</div>` },
    { img: phone(`<div class="relative flex-1 bg-slate-500/60">${siteBody(true)}<div class="absolute inset-x-0 bottom-0 rounded-t-2xl bg-white p-3"><div class="mb-2 font-black">Ajouter la page à</div><div class="space-y-1 text-[11px]"><div class="p-2">☆ Favoris</div><div class="p-2">⚡ Accès rapide</div><div class="p-2 font-bold">${T("📱 Écran d'accueil")}</div></div></div></div>`),
      txt: `Choisis <b>« Écran d'accueil »</b>.` },
    { img: phone(dialog("Ajouter à l'écran d'accueil", "Mougins 2027", "Annuler", "Ajouter")), txt: `Touche <b>Ajouter</b> (parfois une 2e fois pour confirmer).` },
    { img: phone(homeScreen()), txt: `L'icône <b>Mougins 2027</b> est sur ton écran d'accueil (sinon regarde dans la liste de tes applis). <b>Ouvre l'appli depuis cette icône.</b>${codeHint()}` },
    notifStep("android")] },
  chrome: { label: "🤖 Android", steps: [
    { img: phone(`<div class="flex items-center gap-1.5 border-b border-slate-200 bg-white px-2 py-1.5"><span>🏠</span><span class="min-w-0 flex-1 truncate rounded-full bg-slate-100 px-2 py-1 text-[10px]">🔒 ${URLTXT}</span><span>⧉</span>${T("⋮")}</div>${siteBody()}`),
      txt: `Ouvre le lien dans <b>Chrome</b>. Touche le menu <b>⋮</b> (3 points) en haut à droite.<div class="mt-1.5 rounded-xl bg-slate-50 p-2 text-xs text-slate-600">Pour tous les Android : Pixel, Xiaomi, Oppo, Huawei, Motorola… et aussi Samsung avec Chrome.</div>` },
    { img: phone(`<div class="relative flex-1">${siteBody(true)}<div class="absolute right-1 top-1 w-40 rounded-xl bg-white py-1 text-[11px] shadow-2xl">${["Nouvel onglet", "Historique", "Téléchargements", "Favoris"].map((t) => `<div class="px-3 py-1.5">${t}</div>`).join("")}<div class="px-3 py-1.5 font-bold">${T("Ajouter à l'écran d'accueil")}</div><div class="px-3 py-1.5">Paramètres</div></div></div>`),
      txt: `Touche <b>« Installer l'application »</b> ou <b>« Ajouter à l'écran d'accueil »</b> (le nom change selon la version).` },
    { img: phone(dialog("Installer l'application ?", "Mougins 2027", "Annuler", "Installer")), txt: `Touche <b>Installer</b>.<div class="mt-1 text-xs text-slate-500">On te propose <b>« Installer »</b> ou <b>« Créer un raccourci »</b> ? Choisis <b>Installer</b>.</div>` },
    { img: phone(homeScreen()), txt: `L'icône <b>Mougins 2027</b> est sur ton écran d'accueil (sinon regarde dans la liste de tes applis). <b>Ouvre l'appli depuis cette icône.</b>
      <div class="mt-1 text-xs text-slate-500">Xiaomi / Huawei : rien n'apparaît ? Paramètres → Applis → <b>Chrome</b> → Autorisations → active <b>Raccourcis sur l'écran d'accueil</b>, puis recommence.</div>${codeHint()}` },
    notifStep("android")] },
  firefox: { label: "🦊 Firefox", steps: [
    { img: phone(`${siteBody()}<div class="flex items-center gap-1.5 border-t border-slate-200 bg-white px-2 py-1.5"><span class="min-w-0 flex-1 truncate rounded-full bg-slate-100 px-2 py-1 text-[10px]">🔒 ${URLTXT}</span><span>⧉</span>${T("⋮")}</div>`),
      txt: `Ouvre le lien dans <b>Firefox</b> 🦊. Touche le menu <b>⋮</b> (3 points) à côté de l'adresse, en haut ou en bas selon ta barre.
      <div class="mt-1.5 rounded-xl bg-slate-50 p-2 text-xs text-slate-600">🍎 <b>Firefox sur iPhone</b> : touche <b>☰</b> → <b>Partager</b> → <b>« Sur l'écran d'accueil »</b>, puis suis les étapes 4 à 6 de l'onglet <b>🍎 iPhone</b>.</div>` },
    { img: phone(`<div class="relative flex-1">${siteBody(true)}<div class="absolute bottom-1 right-1 w-44 rounded-xl bg-white py-1 text-[11px] shadow-2xl">${["Nouvel onglet", "Marque-pages", "Historique", "Rechercher dans la page"].map((t) => `<div class="px-3 py-1.5">${t}</div>`).join("")}<div class="px-3 py-1.5 font-bold">${T("Ajouter à l'écran d'accueil")}</div><div class="px-3 py-1.5">Paramètres</div></div></div>`),
      txt: `Touche <b>« Ajouter à l'écran d'accueil »</b> ou <b>« Installer »</b>.<div class="mt-1 text-xs text-slate-500">Pas dans la liste ? Regarde sous <b>« Plus d'outils »</b> ou <b>« Page »</b> dans le même menu.</div>` },
    { img: phone(dialog("Ajouter à l'écran d'accueil", "Mougins 2027", "Annuler", "Ajouter")), txt: `Touche <b>Ajouter</b>.<div class="mt-1 text-xs text-slate-500">Android redemande ? Touche <b>Ajouter</b> (ou <b>Ajouter automatiquement</b>) une 2e fois.</div>` },
    { img: phone(homeScreen()), txt: `L'icône <b>Mougins 2027</b> est sur ton écran d'accueil. <b>Ouvre l'appli depuis cette icône.</b>${codeHint()}` },
    notifStep("android")] },
};
const guideOS = () => S.guideOS || (isIOS() ? "ios" : /Firefox|FxiOS/.test(navigator.userAgent) ? "firefox" : isSamsung() ? "samsung" : isAndroid() ? "chrome" : "ios");
function installSteps() {
  const os = guideOS(), g = GUIDES[os];
  return `<div class="mb-4 grid grid-cols-4 gap-1 rounded-2xl bg-slate-100 p-1">${Object.entries(GUIDES).map(([k, v]) => `<button onclick="APP.guideOS('${k}')" class="press rounded-xl py-2 text-[13px] font-bold ${k === os ? "bg-white shadow" : "text-slate-500"}">${v.label}</button>`).join("")}</div>
    ${deferredInstall && os !== "ios" ? `<button onclick="APP.nativeInstall()" class="press mb-4 w-full rounded-2xl bg-emerald-600 py-4 text-lg font-black text-white">📲 Installer en 1 touche</button><p class="-mt-2 mb-4 text-center text-xs text-slate-500">Si le bouton ne marche pas, suis les étapes ci-dessous.</p>` : ""}
    <div class="space-y-6">${g.steps.map((s, i) => `<div><div class="mb-2 flex gap-3"><span class="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-orange-500 text-sm font-black text-white">${i + 1}</span><div class="pt-1 text-[15px]">${s.txt.replace("%%CODE%%", esc(S.code || ""))}</div></div>${s.img}</div>`).join("")}</div>
    <div class="mt-6 rounded-2xl bg-sky-50 p-3 text-sm text-sky-900">💻 <b>iPad</b> : pareil que l'iPhone, le bouton <b>Partager ⬆️</b> est en haut à droite. <b>Ordinateur</b> (Chrome/Edge) : icône <b>⊕ Installer</b> à droite de la barre d'adresse.</div>
    <div class="mt-3 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-900">✅ <b>Pour vérifier :</b> ouvre l'appli depuis l'icône → onglet <b>Plus</b> → <b>📨 M'envoyer une notification test</b>. Tu dois la recevoir en quelques secondes.</div>`;
}
function setGuideOS(k) { S.guideOS = k; const el = document.getElementById("installGuide"); if (el) el.innerHTML = installSteps(); else renderView(); }
const installWhy = () => `<div class="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900"><b>Pourquoi c'est indispensable ?</b>
  <ul class="mt-1 space-y-1"><li>🔔 <b>Sans ça, pas de notifications</b> sur iPhone : tu rateras les votes, les messages et le programme du lendemain.</li><li>⚡ Elle s'ouvre en 1 touche, en plein écran, comme une vraie appli.</li><li>📴 Elle marche même sans réseau (courses, planning).</li><li>🔑 Tu restes connecté, plus besoin du code.</li></ul></div>`;
function installTip() {
  sheet(`<h2 class="text-2xl font-black">📱 Installe l'appli</h2><p class="mb-3 text-sm text-slate-500">30 secondes, une seule fois.</p>${installWhy()}<div class="mt-4"><div id="installGuide">${installSteps()}</div></div>
    <button onclick="APP.closeSheet()" class="press mt-5 w-full rounded-2xl bg-slate-900 py-4 font-bold text-white">J'ai compris</button>`);
}
const installCard = () => isStandalone() || ls.get("vac_install_dismiss") ? "" : `<div class="rounded-3xl bg-slate-900 p-4 text-white shadow-md"><div class="flex items-center gap-3"><span class="text-3xl">📱</span><span class="flex-1"><span class="block font-black">Installe l'appli sur ton téléphone</span><span class="text-sm text-white/70">Indispensable pour recevoir les notifications</span></span></div>
  <div class="mt-3 grid grid-cols-3 gap-2"><button onclick="APP.installTip()" class="press col-span-2 rounded-xl bg-orange-500 py-2.5 text-sm font-bold">Comment faire ?</button><button onclick="localStorage.setItem('vac_install_dismiss','1');APP.go('home')" class="rounded-xl bg-white/10 py-2.5 text-xs font-bold">C'est fait</button></div></div>`;

// ---------- Démarrage ----------
window.APP = { notifSetup, notifHelp, notifRepair, ask, askSend, askGo, askClear: () => { S.chat = []; askSave(); askRender(); }, choreSheet, choreToggle, choreFam, choreMode: (m) => { S.choreMode = m; renderView(); }, shopDay: (d) => { S.shopDay = d; if (S.sub !== 'shop') go('more', 'shop'); else renderView(); }, proposeMenu, saveMenu, openMenu, dinToggle, menuPpl, menuAI, menuScale, menuItem, menuSend, menuChoose, menuDel, menuDay: (d, sl) => { S.menuDay = d; if (sl) S.menuSlot = sl; go('more', 'meals'); window.scrollTo({ top: 0 }); }, menuSlot: (sl, nav) => { S.menuSlot = sl; if (nav || S.sub !== 'meals') go('more', 'meals'); else renderView(); }, fT: fToggle, fClear, filterSheet, actSrc: (v) => { S.src = v; S.mapDay = ""; const m = $("#map"); renderView(); }, mapDay: (d) => { S.mapDay = d; renderView(); }, connSet, openSettle, settleSet, settlePhoto, settleSave, viewSettle, settleTo, settleConfirm, settleDel, newSpont, spontSet, spontSend, spontJoin, spontNeed, spontNudge, spontEnd, famLogo, famLogoDel, listVote, voteMode: (v) => { S.voteList = v; try { localStorage.setItem('vac_votelist', v ? '1' : ''); } catch {} renderView(); }, setLive, simReset, expPickAct, expActInfo, whenOk, slotAll, slotFam, pickWhen, doShare, slotSheet, slotGo, simStart, simStop, simAs, simBackToMe, simPanel, clubDown: clubPressStart, clubUp: clubPressEnd, clubStart, clubOrder, clubHelp, clubClose, clubToggle, openBeach, reportJelly, beachToPlan, parkTip, bSort: (k) => { S.bSort = k; renderView(); }, bFilter: (k) => { toggleIn((S.bF ||= new Set()), k); renderView(); }, bMap: () => { S.bView = S.bView === "map" ? "list" : "map"; renderView(); }, bView: (v) => { S.bView = v; renderView(); window.scrollTo({ top: 0 }); }, bDeck, bUnskip: () => { S.bSkip = []; renderView(); }, rxAdd, rxUndo, rxAnalyze, rxReset, openReceipt, rxZoom, rxSearch: (v) => { S.rxq = v; clearTimeout(S._rxt); S._rxt = setTimeout(() => { renderView(); const i = document.querySelector('input[oninput*=rxSearch]'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } }, 300); }, mapStyle: () => CUR_MAP && CUR_MAP.style(), roundFor: (rid, pid) => { S.roundFor = pid; openRound(rid); }, rsvpToggle, rsvpAll, copyAdminLink, remindFam, remindAll, refreshStatus: () => { S.status = null; renderView(); }, mapVilla, mapMe, mapKind: (k) => { const f = mapF(); f.has(k) ? f.delete(k) : f.add(k); renderView(); }, planOuting, saveOuting, rsvpNo, copyBooking, searchAny, quickHeart, guideOS: setGuideOS, nativeInstall, testNotif, geoToggle, geoRefresh, newRound, startRound, openRound, orderDrink, helpRound, serveRound, addSelf, onbStep, famType, famPick, installTip, famTab: (t) => { S.famTab = t; renderView(); }, addFamItem, fillPacking, toggleFamItem, buyFamItem, saveBuy, assignFamItem, setFamWho, resetPacking, newBet, saveBet, addBetIdea, answerBet, saveAnswer, revealBet, saveResult, setKind: (k) => { S.kind = k; S.actTab = null; S.actF = new Set(); renderView(); }, toggleShare, pickVis, pickLvl, shareInvite, expenseFromAct, enableNotifs, disableNotifs, sendMsg, delMsg, restore, adminSheet, adminLogin, delFamily, startOnboarding, onbNext, onbAdd, onbDel, onbMe, onbBack, onbCancel, onbFinish, onbDone, pickPersonScreen, pickPerson, shopType, shopSubmit, addShopItem, lpStart, lpEnd, tileTap, editShop, saveShopSpec, pickDur, editMeal, saveMeal, autoMeals, choreDay: (d) => { S.choreDay = d; renderView(); }, toggleChore, editTrip, saveTrip, addPayment, savePayment, editVillaPrice, saveVillaPrice, newPoll, savePoll, votePoll, delPoll, newDefi, addDefi, givePoints, savePoints, planMode: (m) => { S.planMode = m; renderView(); }, actTab: (t) => { S.tab = "acts"; S.actTab = t; renderView(); window.scrollTo({ top: 0 }); }, deckVote, deckSkip, unskip, openIdea, showDetails, pickCat, pasteLink, go, login, pick, switchFam, filter: (f) => { toggleIn(actF(), f); renderView(); }, vote, openPropose, fetchPreview, calcRoute, submitAct, proposeIdea,
  openAct, editAct, delAct, rsvp, addCom, delCom, openSchedule, unschedule, pickForSlot, exportIcs, openExpense, submitExpense,
  toggleShop, clearShop, editVilla, saveVilla, editFam, saveFam, editMember, saveMember, delMember, uploadPhotos, viewPhoto, closeViewer, setCover, delPhoto, viewUrl, fetchListingPhotos, closeSheet, remove, installTip };

// Lien d'invitation : ?c=code
(() => { try { const q = new URLSearchParams(location.search); const c = q.get("c"); if (c) { const code = c.replace(/\s+/g, "").toLowerCase(); if (code !== S.code) { S.code = code; ls.set("vac_code", code); } if (q.get("admin")) { S.tab = "more"; S.sub = "admin"; }
const f = q.get("f"), pp = q.get("p"); if (f && !(q.get("boot") && S.me)) { S.me = f; ls.set("vac_family", f); S.mePerson = pp || ""; if (pp) ls.set("vac_person", pp); else ls.del("vac_person"); } history.replaceState(null, "", location.pathname); } } catch {} })();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).then((r) => { if (S.code) storeCodeForSW(); r.update().catch(() => {}); }).catch(() => {});
if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", (ev) => { if (ev.data && ev.data.pushOk) { ls.set("vac_push_ok", String(Date.now())); S.pushOk = true; S.retest = false; if (S.tab === "home") renderView(); } if (ev.data && ev.data.pushOk && S.notifTest) { clearTimeout(S.notifTest); S.notifTest = null; closeSheet(); toast("✅ Notification bien reçue : tout fonctionne !"); } });
render();
setInterval(() => { if (document.visibilityState === "visible") load(); }, 15000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") load(); });
})();
