// Lecture d'une preuve de paiement (capture d'écran Twint ou virement) avec Workers AI
const MISTRAL = "@cf/mistralai/mistral-small-3.1-24b-instruct";
const LLAMA = "@cf/meta/llama-3.2-11b-vision-instruct";

const PROMPT = `Tu lis une capture d'écran de preuve de paiement (application TWINT, ou virement bancaire / e-banking).
Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour :
{"paid": boolean, "app": "twint"|"banque"|"autre"|null, "amount": number|null, "currency": "CHF"|"EUR"|null, "recipient": string|null, "sender": string|null, "date": "YYYY-MM-DD"|null, "message": string|null}
Règles : "paid" = true seulement si l'écran montre un paiement ENVOYÉ et réussi (ex. « Paiement effectué », « Envoyé », « Argent envoyé », coche verte, transaction exécutée). false si c'est une demande d'argent, un paiement refusé/en attente, ou si ce n'est pas une preuve de paiement.
"amount" = montant envoyé (nombre avec point décimal, sans signe). "recipient" = nom de la personne qui RECOIT l'argent. "sender" = nom de celle qui envoie si visible. "message" = texte/motif du paiement si visible. Mets null pour ce qui n'est pas visible. N'invente rien.`;

function parseJSON(out) {
  if (out && typeof out === "object" && !Array.isArray(out)) return out.response && typeof out.response === "object" ? out.response : out;
  const m = String(out || "").replace(/```json|```/g, "").match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { try { return JSON.parse(m[0].replace(/,\s*([}\]])/g, "$1")); } catch { return null; } }
}
const num = (v) => { if (v == null || v === "") return null; const n = typeof v === "number" ? v : parseFloat(String(v).replace(/[\s']/g, "").replace(",", ".").replace(/[^\d.]/g, "")); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; };
const str = (v) => (v ? String(v).trim().slice(0, 60) : null);
function clean(d) {
  if (!d) return null;
  const cur = /chf|fr/i.test(String(d.currency || "")) ? "CHF" : /eur|€/i.test(String(d.currency || "")) ? "EUR" : null;
  return { paid: d.paid === true || d.paid === "true", app: str(d.app), amount: num(d.amount), currency: cur, recipient: str(d.recipient), sender: str(d.sender), date: /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || "")) ? d.date : null, message: str(d.message) };
}

export async function handleProof(req, env, json) {
  if (!env.AI) return json({ error: "Lecture automatique indisponible" }, 503);
  let body; try { body = await req.json(); } catch { return json({ error: "JSON invalide" }, 400); }
  const image = String(body?.image || "");
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(image) || image.length > 2_500_000) return json({ error: "Image invalide ou trop lourde" }, 400);
  let data = null;
  try {
    const r = await env.AI.run(MISTRAL, { messages: [{ role: "user", content: [{ type: "text", text: PROMPT }, { type: "image_url", image_url: { url: image } }] }], max_tokens: 400, temperature: 0 });
    data = clean(parseJSON(r && (r.response ?? r.result?.response ?? r)));
  } catch {}
  if (!data || !data.amount) {
    try {
      try { await env.AI.run(LLAMA, { prompt: "agree" }); } catch {}
      const r = await env.AI.run(LLAMA, { messages: [{ role: "user", content: PROMPT }], image, max_tokens: 400, temperature: 0 });
      const d2 = clean(parseJSON(r && (r.response ?? r)));
      if (d2 && (d2.amount || !data)) data = d2;
    } catch {}
  }
  if (!data) return json({ error: "Capture illisible" }, 422);
  return json(data);
}
