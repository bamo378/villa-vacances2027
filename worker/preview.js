// Lit un lien (titre, photo, description, prix, lieu) et calcule le trajet depuis la villa.
const UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

async function fetchWithTimeout(url, opts = {}, ms = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

function decode(s) {
  if (!s) return s;
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
}

function meta(html, names) {
  for (const n of names) {
    const re1 = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${n}["'][^>]*content=["']([^"']*)["']`, "i");
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name|itemprop)=["']${n}["']`, "i");
    const m = html.match(re1) || html.match(re2);
    if (m && m[1]) return decode(m[1]);
  }
  return null;
}

function walk(node, fn) {
  if (!node || typeof node !== "object") return;
  fn(node);
  for (const v of Object.values(node)) {
    if (Array.isArray(v)) v.forEach((x) => walk(x, fn));
    else if (typeof v === "object") walk(v, fn);
  }
}

function parseJsonLd(html) {
  const out = {};
  const blocks = [...html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)];
  for (const b of blocks) {
    let data;
    try {
      data = JSON.parse(b[1].trim());
    } catch {
      continue;
    }
    walk(data, (n) => {
      if (!out.lat && n.geo && n.geo.latitude && n.geo.longitude) {
        out.lat = Number(n.geo.latitude);
        out.lon = Number(n.geo.longitude);
      }
      if (!out.lat && n.latitude && n.longitude && !isNaN(Number(n.latitude))) {
        out.lat = Number(n.latitude);
        out.lon = Number(n.longitude);
      }
      if (!out.address && n.address) {
        const a = n.address;
        if (typeof a === "string") out.address = a;
        else out.address = [a.streetAddress, a.postalCode, a.addressLocality].filter(Boolean).join(", ");
      }
      if (!out.phone && typeof n.telephone === "string") out.phone = n.telephone;
      if (!out.hours && n.openingHours) out.hours = Array.isArray(n.openingHours) ? n.openingHours.join("; ") : String(n.openingHours);
      if (!out.price && n.offers) {
        const o = Array.isArray(n.offers) ? n.offers[0] : n.offers;
        const p = o && (o.price || o.lowPrice);
        if (p) {
          out.price = String(p);
          out.currency = o.priceCurrency || "";
        }
      }
      if (!out.name && n.name && typeof n.name === "string" && n["@type"] && n["@type"] !== "WebSite" && n["@type"] !== "Organization")
        out.name = n.name;
      if (!out.image && n.image) {
        const im = Array.isArray(n.image) ? n.image[0] : n.image;
        out.image = typeof im === "string" ? im : im && im.url;
      }
    });
  }
  return out;
}

async function geocode(q) {
  if (!q) return null;
  const u =
    "https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=fr,mc,it&accept-language=fr" +
    "&viewbox=6.2,44.3,7.8,43.3&q=" + encodeURIComponent(q);
  try {
    const r = await fetchWithTimeout(u, { headers: { "User-Agent": "vacances-mougins-2027/1.0 (site familial)" } }, 6000);
    const d = await r.json();
    if (d && d[0]) return { lat: Number(d[0].lat), lon: Number(d[0].lon), place: d[0].display_name.split(",").slice(0, 3).join(",") };
  } catch {}
  return null;
}

async function route(vlat, vlon, lat, lon) {
  const path = `${vlon},${vlat};${lon},${lat}?overview=false`;
  for (const base of ["https://router.project-osrm.org/route/v1/driving/", "https://routing.openstreetmap.de/routed-car/route/v1/driving/"]) {
    try {
      const r = await fetchWithTimeout(base + path, { headers: { "User-Agent": "vacances-mougins-2027/1.0 (site familial)" } }, 6000);
      const d = await r.json();
      if (d.routes && d.routes[0]) return { driveMin: Math.round(d.routes[0].duration / 60), driveKm: Math.round(d.routes[0].distance / 100) / 10 };
    } catch {}
  }
  return {};
}

function extractImages(html, base) {
  const out = [], seen = new Set();
  const add = (u) => {
    if (!u) return;
    u = decode(u).replace(/\\u002F/g, "/").replace(/\\\//g, "/");
    try { u = new URL(u, base).href; } catch { return; }
    if (!/^https:/.test(u) || /logo|icon|favicon|sprite|avatar|\.svg|\.gif|1x1|pixel|badge/i.test(u)) return;
    const key = u.split("?")[0];
    if (seen.has(key)) return;
    seen.add(key); out.push(u);
  };
  // Photos d'annonces Abritel / Vrbo / Airbnb / Booking
  for (const m of html.matchAll(/https?:(?:\\?\/){2}(?:media\.vrbo\.com|images\.trvl-media\.com|a0\.muscache\.com\/im\/pictures|cf\.bstatic\.com\/xdata\/images\/hotel)[^"'\s\\)<>]+/gi)) add(m[0]);
  if (out.length < 3) for (const m of html.matchAll(/<img[^>]+(?:data-src|src)=["']([^"']+\.(?:jpe?g|webp)(?:\?[^"']*)?)["']/gi)) add(m[1]);
  return out.slice(0, 40);
}

async function wikiImage(q) {
  if (!q) return null;
  for (const lang of ["fr", "en"]) {
    try {
      const u = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=1&gsrsearch=${encodeURIComponent(q)}&prop=pageimages&piprop=thumbnail&pithumbsize=900&origin=*`;
      const r = await fetchWithTimeout(u, { headers: { "User-Agent": "vacances-mougins-2027/1.0 (site familial)" } }, 5000);
      const d = await r.json();
      const pages = d && d.query && d.query.pages;
      if (pages) for (const k in pages) if (pages[k].thumbnail) return pages[k].thumbnail.source;
    } catch {}
  }
  return null;
}
const looksLikeLogo = (u) => !u || /logo|icon|favicon|\.svg|brand/i.test(u);

async function findPlace(name) {
  const u = "https://nominatim.openstreetmap.org/search?format=json&limit=1&extratags=1&addressdetails=1&countrycodes=fr,mc,it&accept-language=fr&viewbox=6.2,44.3,7.8,43.3&q=" + encodeURIComponent(name);
  try {
    const r = await fetchWithTimeout(u, { headers: { "User-Agent": "vacances-mougins-2027/1.0 (site familial)" } }, 6000);
    const d = await r.json(); const x = d && d[0]; if (!x) return null;
    const t = x.extratags || {}, a = x.address || {};
    return { lat: Number(x.lat), lon: Number(x.lon), place: [a.road && (a.house_number ? a.house_number + " " : "") + a.road, a.town || a.city || a.village].filter(Boolean).join(", ") || x.display_name.split(",").slice(0, 3).join(","),
      phone: t.phone || t["contact:phone"] || null, url: t.website || t["contact:website"] || null, hours: t.opening_hours || null, osmType: x.type, cls: x.class, cuisine: t.cuisine || null };
  } catch { return null; }
}
async function wikiSummary(q) {
  try {
    const u = `https://fr.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=1&gsrsearch=${encodeURIComponent(q)}&prop=pageimages|extracts&exintro=1&explaintext=1&exsentences=2&piprop=thumbnail&pithumbsize=900&origin=*`;
    const r = await fetchWithTimeout(u, { headers: { "User-Agent": "vacances-mougins-2027/1.0 (site familial)" } }, 5000);
    const d = await r.json(); const pages = d && d.query && d.query.pages;
    if (pages) for (const k in pages) return { title: pages[k].title, image: pages[k].thumbnail && pages[k].thumbnail.source, extract: pages[k].extract };
  } catch {}
  return null;
}

// Lecture intelligente de la page par l'IA de Cloudflare (Workers AI) : complète ce que les balises n'ont pas donné
function pageText(html) {
  return html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<(br|p|div|li|h\d|tr)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "'").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
}
async function aiExtract(env, text, url, kindHint) {
  if (!env || !env.AI || !text) return null;
  const prompt = `Voici le texte d'une page web (${url}) qui présente ${kindHint === "resto" ? "un restaurant" : "une activité, un lieu ou un restaurant"} près de Cannes / Mougins (France).
Extrais les infos utiles pour des familles en vacances. Réponds UNIQUEMENT avec un objet JSON valide :
{"title": string, "kind": "activity"|"resto", "description": string (2 phrases max, en français, donne envie), "place": string|null (adresse ou ville), "price": string|null (ex: "25 € adulte · 18 € enfant" ou "Gratuit"), "priceLevel": "€"|"€€"|"€€€"|"€€€€"|null (restaurants), "duration": "1–2 h"|"½ journée"|"Journée"|"Soirée"|null, "kids": boolean|null (adapté aux enfants), "minAge": number|null, "category": "Plage"|"Aquatique"|"Excursion"|"Culture"|"Nature"|"Sport"|"Gourmand"|"Soirée"|"Autre", "cuisine": string|null, "phone": string|null, "hours": string|null (horaires d'ouverture résumés), "closed": string|null (jours de fermeture), "booking": boolean|null (réservation conseillée), "terrace": boolean|null}
N'invente rien : mets null si l'info n'est pas dans le texte.

TEXTE :
${text.slice(0, 7000)}`;
  for (const model of ["@cf/meta/llama-3.3-70b-instruct-fp8-fast", "@cf/mistralai/mistral-small-3.1-24b-instruct"]) {
    try {
      const r = await env.AI.run(model, { messages: [{ role: "user", content: prompt }], max_tokens: 900, temperature: 0 });
      const out = r && (r.response ?? r.result?.response);
      if (out && typeof out === "object") return out;
      const m = String(out || "").replace(/```json|```/g, "").match(/\{[\s\S]*\}/);
      if (m) return JSON.parse(m[0]);
    } catch {}
  }
  return null;
}

export async function handlePreview(req, json, env) {
  const p = new URL(req.url).searchParams;
  const rt = p.get("route");
  if (rt) { const [la, lo] = rt.split(",").map(Number); return json(await route(Number(p.get("vlat") || 43.597), Number(p.get("vlon") || 7.011), la, lo)); }
  const name = p.get("name");
  if (name) {
    const vlat = Number(p.get("vlat") || 43.597), vlon = Number(p.get("vlon") || 7.011);
    const [pl, wk] = await Promise.all([findPlace(name), wikiSummary(name)]);
    const res = { title: name };
    if (pl) Object.assign(res, { lat: pl.lat, lon: pl.lon, place: pl.place, phone: pl.phone, url: pl.url, hours: pl.hours, cuisine: pl.cuisine, isResto: ["restaurant", "fast_food", "cafe", "bar", "pub"].includes(pl.osmType) });
    if (wk && wk.title && name.toLowerCase().split(/\s+/).some((w) => w.length > 3 && wk.title.toLowerCase().includes(w))) { if (wk.image) res.image = wk.image; if (wk.extract) res.description = wk.extract.slice(0, 300); }
    let siteText = "";
    if (pl && pl.url) {
      try { const r = await fetchWithTimeout(pl.url, { headers: { "User-Agent": UA, Accept: "text/html" }, redirect: "follow" }, 5000); const html = (await r.text()).slice(0, 800000); siteText = pageText(html); const im = meta(html, ["og:image", "twitter:image"]); if (!res.image && im && !looksLikeLogo(im)) res.image = new URL(im, pl.url).href; if (!res.description) res.description = meta(html, ["og:description", "description"]); } catch {}
    }
    // Quand on a le site officiel, l'IA le lit pour compléter (prix, horaires, enfants…) — sauf pour la recherche de photo en arrière-plan
    if (siteText && p.get("ai") !== "0") {
      const ai = await aiExtract(env, siteText, pl.url, p.get("kind"));
      if (ai) { res.ai = true; for (const k of ["price", "priceLevel", "duration", "category", "cuisine", "phone", "hours", "closed"]) if (ai[k] && !res[k]) res[k] = String(ai[k]).slice(0, 160); for (const k of ["kids", "booking", "terrace"]) if (typeof ai[k] === "boolean") res[k] = ai[k]; if (ai.minAge) res.minAge = Number(ai.minAge) || null; if (ai.description && (!res.description || res.description.length < 40)) res.description = String(ai.description).slice(0, 400); }
    }
    if (res.lat != null) Object.assign(res, await route(vlat, vlon, res.lat, res.lon));
    return json(res);
  }
  const link = p.get("url");
  const q = p.get("q");
  const vlat = Number(p.get("vlat") || 43.597);
  const vlon = Number(p.get("vlon") || 7.011);
  let lat = p.get("lat") ? Number(p.get("lat")) : null;
  let lon = p.get("lon") ? Number(p.get("lon")) : null;
  const res = {};

  if (link) {
    let target;
    try {
      target = new URL(link);
      if (!/^https?:$/.test(target.protocol)) throw new Error();
    } catch {
      return json({ error: "Lien invalide" }, 400);
    }
    res.site = target.hostname.replace(/^www\./, "");
    try {
      const r = await fetchWithTimeout(target.href, {
        headers: { "User-Agent": UA, "Accept-Language": "fr-FR,fr;q=0.9", Accept: "text/html" },
        redirect: "follow",
      });
      let html = await r.text();
      if (html.length > 2_000_000) html = html.slice(0, 2_000_000);
      const finalUrl = r.url || target.href;
      if (/google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/.test(finalUrl + target.href)) {
        const nm = (finalUrl.match(/\/maps\/place\/([^/@]+)/) || [])[1], at = finalUrl.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/), d3 = finalUrl.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
        if (nm) res.gmapsName = decodeURIComponent(nm.replace(/\+/g, " "));
        if (d3) { lat = Number(d3[1]); lon = Number(d3[2]); } else if (at) { lat = Number(at[1]); lon = Number(at[2]); }
      }
      res._text = pageText(html);
      const ld = parseJsonLd(html);
      const titleTag = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
      res.title = meta(html, ["og:title", "twitter:title"]) || ld.name || decode(titleTag) || null;
      res.description = meta(html, ["og:description", "twitter:description", "description"]);
      res.image = meta(html, ["og:image", "og:image:url", "twitter:image", "twitter:image:src"]) || ld.image || null;
      if (res.image) {
        try { res.image = new URL(res.image, target.href).href; } catch {}
      }
      res.siteName = meta(html, ["og:site_name"]) || null;
      res.price = meta(html, ["product:price:amount", "og:price:amount"]) || ld.price || null;
      res.currency = meta(html, ["product:price:currency", "og:price:currency"]) || ld.currency || null;
      const mlat = meta(html, ["place:location:latitude", "og:latitude", "latitude"]);
      const mlon = meta(html, ["place:location:longitude", "og:longitude", "longitude"]);
      if (lat == null && mlat && mlon) { lat = Number(mlat); lon = Number(mlon); }
      if (lat == null && ld.lat) { lat = ld.lat; lon = ld.lon; }
      if (ld.phone) res.phone = ld.phone;
      if (ld.hours) res.hours = ld.hours;
      res.place = ld.address || meta(html, ["og:locality", "og:street-address"]) || null;
      res.images = extractImages(html, target.href);
      if (looksLikeLogo(res.image) && res.images.length) res.image = res.images[0];
      if (res.description && res.description.length > 400) res.description = res.description.slice(0, 397) + "…";
    } catch {
      res.fetchFailed = true;
    }
    // Lien Google Maps : on repart du nom du lieu (OpenStreetMap + Wikipédia + site officiel)
    if (res.gmapsName) {
      res.title = res.gmapsName;
      try {
        const sub = await handlePreview(new Request(`https://x/api/preview?name=${encodeURIComponent(res.gmapsName)}&vlat=${vlat}&vlon=${vlon}`), (o) => o, env);
        for (const k of ["description", "image", "place", "phone", "hours", "url", "isResto", "cuisine"]) if (sub[k] && !res[k]) res[k] = sub[k];
        if (lat == null && sub.lat != null) { lat = sub.lat; lon = sub.lon; }
        if (sub.url) res.officialUrl = sub.url;
      } catch {}
    }
    // L'IA lit la page et complète les infos manquantes
    const ai = await aiExtract(env, res._text, target.href, p.get("kind"));
    if (ai) {
      res.ai = true;
      if (ai.title && (!res.title || /google maps/i.test(res.title))) res.title = String(ai.title).slice(0, 90);
      if (ai.description && (!res.description || res.description.length < 40)) res.description = String(ai.description).slice(0, 400);
      for (const k of ["place", "price", "priceLevel", "duration", "category", "cuisine", "phone", "hours", "closed"]) if (ai[k] && !res[k]) res[k] = String(ai[k]).slice(0, 160);
      for (const k of ["kids", "booking", "terrace"]) if (typeof ai[k] === "boolean") res[k] = ai[k];
      if (ai.minAge) res.minAge = Number(ai.minAge) || null;
      if (ai.kind === "resto") res.isResto = true;
    }
  }
  delete res._text;

  if ((lat == null || isNaN(lat)) && (q || res.place)) {
    const g = await geocode(q || res.place);
    if (g) { lat = g.lat; lon = g.lon; if (!res.place) res.place = g.place; }
  }
  if (q && !res.place) res.place = q;

  if (looksLikeLogo(res.image) && p.get("noimg") !== "1") {
    const w = await wikiImage(p.get("title") || res.title || q);
    if (w) { res.image = w; res.imageSource = "Wikipédia"; }
  }
  if (lat != null && !isNaN(lat)) {
    res.lat = lat;
    res.lon = lon;
    Object.assign(res, await route(vlat, vlon, lat, lon));
  }
  return json(res);
}
