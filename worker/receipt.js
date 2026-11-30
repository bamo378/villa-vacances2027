// Lecture d'un ticket de caisse avec Workers AI (modèle de vision)
const MISTRAL = "@cf/mistralai/mistral-small-3.1-24b-instruct";
const LLAMA = "@cf/meta/llama-3.2-11b-vision-instruct";

const prompt = (part, parts) => `Tu lis la photo d'un ticket de caisse${parts > 1 ? ` (partie ${part}/${parts} d'un long ticket, de haut en bas)` : ""}.
Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour, au format :
{"merchant": string|null, "date": "YYYY-MM-DD"|null, "currency": "EUR"|"CHF"|null, "total": number|null, "items": [{"name": string, "qty": number|null, "price": number}]}
Règles : "merchant" = nom du magasin ou du restaurant (en haut du ticket). "total" = montant TOTAL payé (ligne TOTAL / À PAYER / NET À PAYER), seulement s'il est visible sur cette photo, sinon null. "items" = les lignes d'articles visibles avec leur prix final (nombres avec un point décimal). Ignore TVA, rendu monnaie, carte bancaire, fidélité. N'invente rien : mets null si illisible.`;

function parseJSON(out) {
  if (out && typeof out === "object" && !Array.isArray(out)) return out.response && typeof out.response === "object" ? out.response : out;
  const s = String(out || "").replace(/```json|```/g, "");
  const m = s.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch {
    try { return JSON.parse(m[0].replace(/,\s*([}\]])/g, "$1")); } catch { return null; }
  }
}
const num = (v) => { if (v == null || v === "") return null; const n = typeof v === "number" ? v : parseFloat(String(v).replace(/\s/g, "").replace(",", ".").replace(/[^\d.-]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) / 100 : null; };
function clean(d) {
  if (!d) return null;
  const items = Array.isArray(d.items) ? d.items.map((x) => ({ name: String(x.name || x.label || "").trim().slice(0, 60), qty: num(x.qty), price: num(x.price ?? x.amount) })).filter((x) => x.name && x.price != null) : [];
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || "")) ? d.date : null;
  const cur = /chf|fr/i.test(String(d.currency || "")) ? "CHF" : /eur|€/i.test(String(d.currency || "")) ? "EUR" : null;
  return { merchant: d.merchant ? String(d.merchant).trim().slice(0, 60) : null, date, currency: cur, total: num(d.total), items };
}

export async function handleReceipt(req, env, json) {
  if (!env.AI) return json({ error: "Lecture automatique indisponible (IA non configurée)" }, 503);
  let body; try { body = await req.json(); } catch { return json({ error: "JSON invalide" }, 400); }
  const { image, part = 1, parts = 1 } = body || {};
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(String(image || "")) || image.length > 2_500_000) return json({ error: "Image invalide ou trop lourde" }, 400);
  const p = prompt(part, parts);
  let raw = null, model = MISTRAL, err = "";
  try {
    const r = await env.AI.run(MISTRAL, { messages: [{ role: "user", content: [{ type: "text", text: p }, { type: "image_url", image_url: { url: image } }] }], max_tokens: 1800, temperature: 0 });
    raw = r && (r.response ?? r.result?.response ?? r);
  } catch (e) { err = String(e && e.message || e); }
  let data = clean(parseJSON(raw));
  if (!data || (!data.total && !data.items.length && !data.merchant)) {
    model = LLAMA;
    try {
      try { await env.AI.run(LLAMA, { prompt: "agree" }); } catch {}
      const r = await env.AI.run(LLAMA, { messages: [{ role: "user", content: p }], image, max_tokens: 1800, temperature: 0 });
      const d2 = clean(parseJSON(r && (r.response ?? r)));
      if (d2) data = d2;
    } catch (e) { err += " | " + String(e && e.message || e); }
  }
  if (!data) return json({ error: "Ticket illisible", detail: err.slice(0, 300) }, 422);
  return json({ ...data, model });
}
