// Liste de courses d'un menu, calculée par l'IA pour un nombre de personnes
const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const CATS = ["Fruits et légumes", "Viande et poisson", "Crèmerie", "Épicerie", "Boulangerie", "Boissons", "Surgelés", "Autres"];

export async function handleMenuList(req, env, json) {
  if (!env.AI) return json({ error: "IA indisponible" }, 503);
  let b; try { b = await req.json(); } catch { return json({ error: "JSON invalide" }, 400); }
  const title = String(b.title || "").slice(0, 120).trim(), desc = String(b.desc || "").slice(0, 400);
  const adults = Math.max(0, Math.min(60, Number(b.adults) || 0)), kids = Math.max(0, Math.min(60, Number(b.kids) || 0));
  if (!title || adults + kids < 1) return json({ error: "Menu ou nombre de personnes manquant" }, 400);
  const slot = b.slot === "midi" ? "de midi" : "du soir", picnic = b.type === "picnic";
  const prompt = `Tu prépares la liste de courses d'un repas ${slot} en vacances (villa en Provence, en août, supermarché français).${picnic ? "\nC'est un PIQUE-NIQUE / des sandwichs à emporter (plage ou excursion) : privilégie ce qui se transporte et tient au frais, ajoute boissons, eau, fruits faciles, et le matériel jetable utile (sacs congélation, serviettes, gobelets) en catégorie Autres." : ""}
Menu : « ${title} »${desc ? `\nDétails : ${desc}` : ""}
Convives : ${adults} adulte(s) et ${kids} enfant(s) (un enfant mange environ la moitié d'un adulte).
Donne les QUANTITÉS TOTALES réalistes pour tout le groupe, avec les accompagnements, sauces, pain et le dessert simple si c'est l'usage. N'inclus pas le sel, le poivre ni l'huile de base.
Unités : g, kg, ml, l, pièce(s), paquet(s), botte(s), boîte(s), bouteille(s). Arrondis aux conditionnements du commerce.
Catégories possibles : ${CATS.join(", ")}.
Réponds UNIQUEMENT avec du JSON valide : {"items":[{"n":"nom de l'article","q":nombre,"u":"unité","c":"catégorie"}],"tip":"un conseil court"} (entre 6 et 25 articles).`;
  let out;
  try { out = await env.AI.run(MODEL, { messages: [{ role: "user", content: prompt }], max_tokens: 1500, temperature: 0.2 }); }
  catch { return json({ error: "IA indisponible pour l'instant" }, 503); }
  let txt = out && (out.response ?? out.result?.response ?? out);
  let d = null;
  if (txt && typeof txt === "object") d = txt;
  else { const m = String(txt || "").replace(/```json|```/g, "").match(/\{[\s\S]*\}/); if (m) { try { d = JSON.parse(m[0]); } catch { try { d = JSON.parse(m[0].replace(/,\s*([}\]])/g, "$1")); } catch {} } } }
  const items = (d && Array.isArray(d.items) ? d.items : []).map((x) => ({
    n: String(x.n || x.name || "").slice(0, 60).trim(), q: Math.round((Number(String(x.q ?? x.qty ?? "").replace(",", ".")) || 0) * 100) / 100,
    u: String(x.u || x.unit || "").slice(0, 20), c: CATS.includes(x.c) ? x.c : "Autres" })).filter((x) => x.n).slice(0, 30);
  if (!items.length) return json({ error: "L'IA n'a pas trouvé de liste, réessaie" }, 422);
  return json({ items, tip: d.tip ? String(d.tip).slice(0, 200) : "" });
}
