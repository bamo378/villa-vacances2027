// « Demande à l'appli » : assistant qui répond avec les données de l'appli + l'aide d'utilisation
const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

const HELP = `GUIDE DE L'APPLI (où trouver chaque chose) :
- Barre du bas : Accueil, Activités, Restos, Plages, Planning, Dépenses, Plus (les enfants n'ont pas Dépenses).
- Activités / Restos : en haut « Groupe » (liste commune, votes), « Ma liste » (perso), « Idées » (suggestions à proposer). Vues Liste / Carte / Fiches. Bouton orange « ＋ Proposer » (coller un lien ou un nom : l'appli remplit tout). Filtres : bouton « ⚙️ Filtres » + raccourcis (enfants, gratuit, < 30 min, s'il pleut…), cumulables. Voter : 👍/👎 ou cœur. Une proposition commune doit avoir un « Quand ? » (jour + matin/midi/après-midi/soir + heure).
- Plages : liste/carte/fiches, conditions mer en direct, filtres, parkings, liens Google, signaler des méduses.
- Planning : grille de la semaine (matin, après-midi, soir, repas midi et soir) ou « Jour par jour » ; « 📲 Agenda » exporte vers le calendrier du téléphone. S'inscrire à une activité : ouvrir l'activité → choisir qui vient.
- Dépenses : « 📷 Scanner un ticket » (photo, l'IA lit le ticket), « 🧾 Tickets », « 📲 J'ai remboursé quelqu'un » (capture Twint vérifiée par l'IA). Bilan par famille et « Pour équilibrer » (qui doit quoi à qui), conversion CHF au taux du jour. Une dépense peut être liée à une activité pour ne partager qu'entre les inscrits.
- Plus → Repas midi et soir : proposer un menu ou un pique-nique, voter, dire qui est présent, liste de courses calculée par l'IA (adultes / enfants), envoyée dans la liste du jour.
- Plus → Listes de courses : une liste par jour + « Quand on veut ».
- Plus → Tâches : s'annoncer (« 🙋 Je m'annonce »), ajouter d'autres personnes (« ＋ Ajouter »), autant de monde qu'on veut, cocher quand c'est fait.
- Plus → Les familles : modifier sa famille, ajouter un membre, logo/photo de famille.
- Accueil : compte à rebours, météo, tournée d'apéro (« Préparer une tournée »), « ⚡ Activité spontanée » (apéro, pétanque, courses…), repas du jour, « Où sont-ils ? » (géolocalisation volontaire).
- Installer l'appli sur le téléphone : Accueil → carte « Installe l'appli » → « Comment faire ? » (iPhone : Safari, bouton ☰ à gauche de l'adresse → Partager → Sur l'écran d'accueil ; Android : menu ⋮ → Installer). Puis activer les notifications 🔔 depuis l'appli installée.
- Version d'essai (bannière jaune) : les essais ne sont visibles que par sa propre famille ; « Options » pour tout effacer.
- Notifications refusées : iPhone → Réglages → Notifications → Mougins 2027 ; Android : appui long sur l'icône → Infos → Notifications.`;

const LINKS = `Tu peux ajouter à la fin au maximum 2 boutons de raccourci, chacun sur sa propre ligne, EXACTEMENT au format [[aller:CIBLE|Texte court]] (le mot « aller » est obligatoire), avec CIBLE parmi : home, acts, restos, beach, plan, money, money/receipts, more/meals, more/shop, more/chores, more/fams, more/villa, install, propose.
Exemple : [[aller:money|Voir le bilan]]
Quand on te demande combien on doit : donne le détail par famille (à qui, combien, dans quelle devise) à partir de la ligne « POUR SA FAMILLE ».`;

export async function handleAsk(req, env, json) {
  if (!env.AI) return json({ error: "Assistant indisponible" }, 503);
  let b; try { b = await req.json(); } catch { return json({ error: "JSON invalide" }, 400); }
  const q = String(b.q || "").slice(0, 500).trim();
  if (!q) return json({ error: "Question vide" }, 400);
  const ctx = String(b.ctx || "").slice(0, 14000);
  const hist = (Array.isArray(b.history) ? b.history : []).slice(-6).map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "").slice(0, 800) }));
  const system = `Tu es l'assistant de « Mougins 2027 », l'appli des vacances de plusieurs familles amies dans la villa La Californian à Mougins (7 → 14 août 2027).
Tu réponds en français simple, chaleureux et TRÈS court (2 à 5 phrases ou une petite liste), comme sur un téléphone. Tutoie.
Pour les questions sur le séjour (programme, votes, qui fait quoi, dépenses, repas, courses, présents…), utilise UNIQUEMENT les DONNÉES ci-dessous ; si l'info n'y est pas, dis-le simplement et indique où la trouver ou l'ajouter dans l'appli.
Pour les questions « comment faire », appuie-toi sur le GUIDE. Ne parle jamais de fonctions qui n'y sont pas, n'invente rien (ni prix, ni horaires, ni noms).
Pour des conseils généraux sur la région (idées, météo typique, conseils pratiques), tu peux répondre brièvement en précisant que c'est à vérifier.
Les montants : garde la devise indiquée. Ne révèle jamais de code d'accès.
${LINKS}

${HELP}

DONNÉES DE L'APPLI (vue de la personne qui pose la question) :
${ctx}`;
  let out;
  try { out = await env.AI.run(MODEL, { messages: [{ role: "system", content: system }, ...hist, { role: "user", content: q }], max_tokens: 600, temperature: 0.3 }); }
  catch { return json({ error: "L'assistant ne répond pas pour l'instant, réessaie dans un moment" }, 503); }
  const answer = String((out && (out.response ?? out.result?.response)) || "").trim();
  if (!answer) return json({ error: "Pas de réponse, reformule ta question" }, 422);
  return json({ answer });
}
