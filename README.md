# Mougins 2027 · appli des familles

Site mobile pour organiser les vacances à la villa La Californian (Mougins, 7–14 août 2027) :
activités avec lecture automatique des liens et votes, programme jour par jour, dépenses partagées,
familles et membres, courses, infos villa, urgences.

- `public/` : le site (HTML + JS + CSS)
- `worker/` : API Cloudflare Worker (base D1 + lecture de liens / trajets)
- `wrangler.jsonc` : configuration Cloudflare (déploiement automatique à chaque push sur `main`)

CSS : `npm run build:css` après modification des classes Tailwind.
