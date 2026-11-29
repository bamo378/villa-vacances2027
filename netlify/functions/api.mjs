import { getStore } from "@netlify/blobs";

const COLS = ["activities", "votes", "rsvp", "comments", "expenses", "shopping", "settings"];
const ID_RE = /^[A-Za-z0-9_-]{1,100}$/;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

const store = () => getStore({ name: "vacances2027", consistency: "strong" });

function authed(req) {
  const expected = (process.env.GROUP_CODE || "mougins2027").toLowerCase().trim();
  const given = (req.headers.get("x-group-code") || "").toLowerCase().trim();
  return given && given === expected;
}

export default async (req) => {
  if (!authed(req)) return json({ error: "Code de groupe incorrect" }, 401);
  const s = store();
  const url = new URL(req.url);

  try {
    if (req.method === "GET") {
      const { blobs } = await s.list();
      const entries = await Promise.all(
        blobs.map(async (b) => [b.key, await s.get(b.key, { type: "json" })])
      );
      const state = Object.fromEntries(COLS.map((c) => [c, []]));
      for (const [key, value] of entries) {
        const col = key.split("/")[0];
        if (state[col] && value) state[col].push(value);
      }
      return json(state);
    }

    if (req.method === "PUT" || req.method === "POST") {
      const body = await req.json();
      const { col, item } = body || {};
      if (!COLS.includes(col) || !item || !ID_RE.test(String(item.id || "")))
        return json({ error: "Requête invalide" }, 400);
      const raw = JSON.stringify(item);
      if (raw.length > 60000) return json({ error: "Élément trop grand" }, 413);
      item.updatedAt = Date.now();
      await s.setJSON(`${col}/${item.id}`, item);
      return json({ ok: true, item });
    }

    if (req.method === "DELETE") {
      const col = url.searchParams.get("col");
      const id = url.searchParams.get("id");
      if (!COLS.includes(col) || !ID_RE.test(String(id || "")))
        return json({ error: "Requête invalide" }, 400);
      await s.delete(`${col}/${id}`);
      return json({ ok: true });
    }

    return json({ error: "Méthode non gérée" }, 405);
  } catch (e) {
    console.error(e);
    return json({ error: "Erreur serveur" }, 500);
  }
};

export const config = { path: "/api/data" };
