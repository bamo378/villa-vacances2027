// Infos recherchées (novembre 2026) — à revérifier avant d'y aller.
window.VILLA_INFO = {
  name: "La Californian",
  town: "Mougins (Alpes-Maritimes)",
  link: "https://www.abritel.fr/location-vacances/p2207767",
  dates: "Samedi 7 → samedi 14 août 2027",
  checkin: "Arrivée à partir de 17h30",
  checkout: "Départ avant 10h00",
  price: "CHF 18'873 la semaine",
  facts: [
    "🛏️ 10 chambres · jusqu'à 30 personnes · 9 salles de bain + 1 WC",
    "🏊 Piscine californienne de 17 m, éclairée le soir",
    "🏡 Pool house 85 m² avec cuisine, bar et douche",
    "🎾 Tennis privé en terre battue (éclairé) · ping-pong",
    "🔥 Barbecue, plancha, aire de jeux, douche extérieure",
    "🍳 Grande cuisine américaine avec îlot + arrière-cuisine",
    "❄️ Climatisation · WiFi fibre · TV",
    "🚗 Car-port 3 voitures, 10 places au total",
    "⛳ Terrain d'1 hectare, à côté du Golf Cannes-Mougins",
  ],
  rules: [
    "Fêtes et événements interdits",
    "Enfants sous surveillance permanente des parents (extérieurs pas tous adaptés)",
    "1 chien de moins de 10 kg maximum",
    "Fumeurs : uniquement dans certaines zones",
    "Caution dès 2'000 € (espèces ou carte, pas de chèque) + pièce d'identité",
    "Linge de lit fourni à l'arrivée",
  ],
};

window.EMERGENCY = [
  { label: "Urgence européenne", phone: "112", note: "Tous types d'urgences" },
  { label: "SAMU (urgence médicale)", phone: "15", note: "Aussi pour un conseil médical la nuit" },
  { label: "Pompiers", phone: "18", note: "" },
  { label: "Police", phone: "17", note: "" },
  { label: "Pharmacie de garde", phone: "3237", note: "Service payant, ou demander au SAMU" },
  { label: "Hôpital de Cannes Simone Veil", phone: "0493697000", note: "15 av. des Broussailles, Cannes · urgences 24h/24", maps: "Centre Hospitalier de Cannes Simone Veil" },
  { label: "Hôpital privé Arnault Tzanck", phone: "0497166800", note: "122 av. du Dr Maurice Donat, Mougins · le plus proche", maps: "Hôpital privé Arnault Tzanck Mougins" },
  { label: "Hôpital d'Antibes", phone: "", note: "107 av. de Nice, Antibes · urgences 24h/24", maps: "Centre hospitalier Antibes Juan-les-Pins" },
];

window.BEACHES = [
  { name: "Plages du Midi (Cannes)", note: "Grandes plages de sable, plus calmes que la Croisette. Top avec les enfants.", maps: "Plages du Midi Cannes" },
  { name: "Plage de la Salis (Antibes)", note: "Sable, eau calme et peu profonde, surveillée en saison.", maps: "Plage de la Salis Antibes" },
  { name: "Juan-les-Pins", note: "Plages publiques de sable, snacks et toilettes.", maps: "Plage Juan-les-Pins" },
  { name: "Plages du Soleil (Golfe-Juan)", note: "Sable, pente douce, bien pour les petits.", maps: "Plage du Soleil Golfe-Juan" },
  { name: "Plage de la Garoupe (Cap d'Antibes)", note: "Plus sauvage, départ du sentier du littoral.", maps: "Plage de la Garoupe" },
];

window.MARKETS = [
  { name: "Marché Forville (Cannes)", note: "Couvert, tous les matins 7h–13h en juillet-août. Poissons, primeurs.", maps: "Marché Forville Cannes" },
  { name: "Marché provençal d'Antibes", note: "Cours Masséna, tous les matins en juillet-août.", maps: "Marché provençal Antibes Cours Masséna" },
  { name: "Marché de Grasse", note: "Place aux Aires, tous les matins sauf lundi.", maps: "Place aux Aires Grasse" },
  { name: "Marché paysan de Mougins", note: "Cours des Arts, av. de Tournamy (annulé s'il pleut).", maps: "Cours des Arts Mougins" },
];

window.IDEAS = [
  { title: "Île Sainte-Marguerite en bateau", duration: "Journée", category: "Excursion", kids: true, lat: 43.5513, lon: 7.0128, place: "Port de Cannes, quai Saint-Pierre",
    price: "≈ 18,50 € adulte · 12,50 € enfant 5-12 ans · gratuit < 5 ans", url: "https://www.riviera-lines.com",
    description: "Quelques minutes de bateau depuis Cannes : pinède, criques, fort royal. Pique-nique et baignade. Pas besoin de réserver le ferry." },
  { title: "Aquasplash Antibes", duration: "Journée", category: "Aquatique", kids: true, lat: 43.6155, lon: 7.1235, place: "306 av. Mozart, Antibes",
    price: "Voir tarifs sur le site", url: "https://www.aquasplash.fr",
    description: "Parc aquatique agrandi en 2026 (nouvelle tour de toboggans, piscine à vagues). Ouvert l'été 10h–19h." },
  { title: "Atelier parfum Fragonard à Grasse", duration: "½ journée", category: "Culture", kids: true, lat: 43.6577, lon: 6.9235, place: "Grasse",
    price: "Visite usine gratuite · atelier ≈ 31 € / adulte", url: "https://www.fragonard.com",
    description: "Visite de la parfumerie historique et atelier pour créer son parfum. Grasse est à ~15 min." },
  { title: "Musée International de la Parfumerie", duration: "1–2 h", category: "Culture", kids: false, lat: 43.6582, lon: 6.9228, place: "Grasse",
    price: "", url: "https://www.museesdegrasse.com",
    description: "Le musée du parfum au cœur de Grasse, à combiner avec le centre historique." },
  { title: "Parc de la Valmasque", duration: "½ journée", category: "Nature", kids: true, lat: 43.611, lon: 7.040, place: "Mougins / Valbonne",
    price: "Gratuit", url: "https://cotedazurfrance.fr/offres/parc-naturel-departemental-de-la-valmasque-mougins-fr-6296111/",
    description: "Collines boisées, étang de Fontmerle, aires de jeux, parcours d'orientation. Groupes limités à 20 personnes." },
  { title: "Vieil Antibes + marché provençal", duration: "½ journée", category: "Gourmand", kids: true, lat: 43.5805, lon: 7.1283, place: "Cours Masséna, Antibes",
    price: "Gratuit", url: "https://www.antibesjuanlespins.com",
    description: "Marché tous les matins en été, remparts, musée Picasso, port Vauban." },
  { title: "Monaco & Musée océanographique", duration: "Journée", category: "Excursion", kids: true, lat: 43.7308, lon: 7.4253, place: "Monaco",
    price: "Voir tarifs", url: "https://www.oceano.org",
    description: "Le Rocher, relève de la garde et le grand aquarium. Environ 50 min de route." },
  { title: "Gréolières-les-Neiges en été", duration: "Journée", category: "Sport", kids: true, lat: 43.805, lon: 6.893, place: "Gréolières-les-Neiges",
    price: "Sac de jeux famille ≈ 10 € · télésiège 3-4 €", url: "",
    description: "Plateau à 1400 m pour la fraîcheur : télésiège, luge 4 saisons, randonnées. ~1h de route." },
  { title: "Gorges du Verdon (kayak / pédalo)", duration: "Journée", category: "Excursion", kids: true, lat: 43.802, lon: 6.262, place: "Pont du Galetas, lac de Sainte-Croix",
    price: "Location pédalo/kayak sur place", url: "",
    description: "Grosse journée : pédalo ou kayak dans les gorges depuis le lac. Partir tôt." },
  { title: "Pétanque au village de Mougins", duration: "Soirée", category: "Soirée", kids: true, lat: 43.6000, lon: 6.9952, place: "Place des Patriotes, Mougins",
    price: "Gratuit", url: "https://cotedazurfrance.fr/decouvrir/votre-sejour/mougins/",
    description: "Apéro et pétanque sur la place, l'office de tourisme prête les boules en été." },
];
