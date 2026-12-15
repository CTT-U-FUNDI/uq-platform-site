/* Données de démonstration — aucune dépendance, tout est local. */

export const CATEGORIES = [
  { id: 'tech', name: 'Tech & Services', emoji: '📱' },
  { id: 'food', name: 'Gastronomie', emoji: '🍲' },
  { id: 'mode', name: 'Mode & Textile', emoji: '🧵' },
  { id: 'maison', name: 'Maison', emoji: '🪑' },
  { id: 'transport', name: 'Voyage & Transport', emoji: '🛵' },
  { id: 'sante', name: 'Santé & Beauté', emoji: '🌿' },
  { id: 'sport', name: 'Sport & Loisirs', emoji: '⚽' },
  { id: 'services', name: 'Cours & Métiers', emoji: '🎸' }
];

export const SUBS = {
  tech: ['Téléphones', 'Ordinateurs', 'Accessoires', 'Réparation'],
  food: ['Plats cuisinés', 'Poisson frais frit', 'Boissons', 'Pâtisserie'],
  mode: ['Pagne wax', 'Couture sur mesure', 'Chaussures', 'Sacs'],
  maison: ['Meubles', 'Électroménager', 'Décoration', 'Bricolage'],
  transport: ['Motos', 'Vélos', 'Pièces', 'Livraison'],
  sante: ['Soins visage', 'Massage', 'Pharmacie', 'Bien-être'],
  sport: ['Football', 'Musculation', 'Tenues', 'Coaching'],
  services: ['Guitare', 'Anglais', 'Informatique', 'Photo & vidéo']
};

export function subsOf(id) {
  return SUBS[id] || ['Général'];
}

export const ADMINS = [
  { n: 'Nadia K.', e: '👩🏽‍💼', lvl: 4, role: 'réseau & paiements' },
  { n: 'Eric M.', e: '🧑🏾‍💻', lvl: 4, role: 'infrastructure' },
  { n: 'Sarah T.', e: '👩🏾‍⚖️', lvl: 3, role: 'confiance & litiges' },
  { n: 'Joseph K.', e: '🧑🏾‍🎓', lvl: 3, role: 'contenus' },
  { n: 'Mama N.', e: '👩🏾‍🍳', lvl: 2, role: 'support vendeurs' }
];

export const SHOPS = [
  {
    slug: 'uqplays', name: 'UQZ Plays', emoji: '🎬', kind: 'plays',
    media: 'video', updated: 'il y a 42 min', admins: 5, level: 4, rating: 4.9, ratingCount: 1240,
    subtitle: 'Monétise tes contenus YouTube, TikTok, Facebook.',
    slogan: 'Ton contenu, ta chaîne, ton prix à la seconde.',
    gradient: ['#3b1d63', '#0b0a16'],
    bullets: [
      { e: '🎬', t: 'Ton contenu' }, { e: '🔗', t: 'Lien → code' },
      { e: '💰', t: 'Ton tarif' }, { e: '⚡', t: 'UQ Pay' }
    ],
    stats: [{ k: 'créateurs', v: '1 240' }, { k: 'vues', v: '84k' }, { k: 'reversés', v: '99,5 %' }, { k: 'délai', v: '24 h' }],
    guide: [
      'Colle le lien de ta vidéo YouTube, TikTok ou Facebook.',
      'UQ génère un code de propriété UQ-OWN-XXXX lié à ta chaîne.',
      'Colle ce code dans la description, depuis ton compte d’origine.',
      'UQ lit la description et vérifie que la chaîne est bien la tienne.',
      'Choisis ton tarif : seconde, minute, heure, jour ou mois.',
      'Ta vidéo entre dans le flux, UQ Pay reverse 70 % à chaque visionnage.'
    ],
    offers: [
      { e: '📱', t: 'iPhone 17 Air — test complet', p: '0,02 $/s' },
      { e: '🎸', t: 'Cours de guitare — extrait', p: '0,05 $/s' },
      { e: '🧵', t: 'Pagne wax — coulisses', p: '0,01 $/s' }
    ]
  },
  {
    slug: 'wifi', name: 'UQZ Connect', emoji: '📶', kind: 'wifi',
    media: 'photo', updated: 'il y a 2 h', admins: 3, level: 3, rating: 4.7, ratingCount: 640,
    subtitle: 'Connexion partagée, code envoyé après paiement séquestré.',
    slogan: 'Ta connexion devient un revenu.',
    gradient: ['#123f4a', '#0b0a16'],
    bullets: [
      { e: '📡', t: 'Mon routeur' }, { e: '🔑', t: 'Paramètres' },
      { e: '📶', t: 'Vendre ma 4G' }, { e: '💸', t: 'Payé en FC' }
    ],
    stats: [{ k: 'réseaux', v: '62' }, { k: 'pass vendus', v: '1,2k' }, { k: 'prix/j', v: '3 500 FC' }, { k: 'frais', v: '0 %' }],
    guide: [
      'Déclare ta marque et ton modèle de routeur.',
      'UQ génère les 8 paramètres WAN à recopier dans le routeur.',
      'Le réseau passe en ligne et apparaît dans « Mon réseau ».',
      'Vends un pass 1 jour, 7 jours ou 30 jours.',
      'Le code est envoyé par message après paiement séquestré.',
      'Le montant est crédité en FC sur ton coffre.'
    ],
    offers: [
      { e: '📶', t: 'Pass 1 jour', p: '3 500 FC' },
      { e: '📶', t: 'Pass 7 jours', p: '9 000 FC' },
      { e: '📶', t: 'Pass 30 jours', p: '28 000 FC' }
    ]
  },
  {
    slug: 'trading', name: 'UQZ Trading', emoji: '📈', kind: 'trading',
    media: 'video', updated: 'il y a 15 min', admins: 4, level: 4, rating: 5.0, ratingCount: 980,
    subtitle: 'Lot de 50 BORB au taux du carnet, remise sécurisée.',
    slogan: 'Acheter ou vendre du BORB, en P2P fiat.',
    gradient: ['#1d2a5e', '#0b0a16'],
    bullets: [
      { e: '📈', t: 'Marché spot' }, { e: '🔄', t: 'P2P fiat' },
      { e: '🔐', t: 'Code remise' }, { e: '🛡', t: 'Séquestre' }
    ],
    stats: [{ k: 'taux', v: '0,0846 $' }, { k: 'volume 24 h', v: '12,4k $' }, { k: 'frais', v: '0,60 %' }, { k: 'ordres', v: '156' }],
    guide: [
      'Choisis un ordre d’achat ou de vente dans le carnet.',
      'Paie en USD ou CDF : les fonds sont séquestrés par UQ.',
      'Le vendeur reçoit un code de remise à 4 chiffres.',
      'Tu valides le code, UQ libère les BORB et les fonds.',
      'En cas de litige, l’équipe confiance tranche sous 24 h.'
    ],
    offers: [
      { e: '🪙', t: 'Lot de 50 BORB', p: '4,23 $' },
      { e: '🪙', t: 'Lot de 500 BORB', p: '42,30 $' },
      { e: '🪙', t: 'Lot de 5 000 BORB', p: '423,00 $' }
    ]
  },
  {
    slug: 'mobilemoney', name: 'UQZ Mobile Money', emoji: '💸', kind: 'money',
    media: 'photo', updated: 'il y a 1 h', admins: 3, level: 4, rating: 4.6, ratingCount: 520,
    subtitle: 'Dépôt ou retrait en moins de deux minutes, frais fixes.',
    slogan: 'La monnaie mobile, sans quitter UQ.',
    gradient: ['#3d2a12', '#0b0a16'],
    bullets: [
      { e: '💸', t: 'Dépôt' }, { e: '🏧', t: 'Retrait' },
      { e: '⚡', t: '2 min' }, { e: '🧾', t: 'Reçu' }
    ],
    stats: [{ k: 'opérateurs', v: '4' }, { k: 'délai', v: '2 min' }, { k: 'frais', v: '0,8 %' }, { k: 'agents', v: '37' }],
    guide: [
      'Choisis Dépôt ou Retrait.',
      'Sélectionne ton opérateur et ton numéro.',
      'Confirme le montant : le séquestre protège l’opération.',
      'Un agent UQ valide depuis son terminal.',
      'Le reçu est ajouté à ton historique.'
    ],
    offers: [
      { e: '💸', t: 'Dépôt Mobile Money', p: 'dès 1 $' },
      { e: '🏧', t: 'Retrait Mobile Money', p: 'dès 2 $' }
    ]
  },
  {
    slug: 'pay', name: 'UQZ Pay', emoji: '⚡', kind: 'pay',
    media: 'video', updated: 'il y a 8 min', admins: 3, level: 4, rating: 5.0, ratingCount: 410,
    subtitle: 'Encaissement à la seconde, reversement 24 h, reçus auto.',
    slogan: 'Sois payé à la seconde, sans quitter le flux.',
    gradient: ['#2c1a54', '#0b0a16'],
    bullets: [
      { e: '⚡', t: 'Instantané' }, { e: '⏱️', t: 'À la seconde' },
      { e: '🧾', t: 'Reçus' }, { e: '🛡', t: 'Séquestre' }
    ],
    stats: [{ k: 'paiements', v: '3,4k' }, { k: 'reversement', v: '24 h' }, { k: 'frais', v: '0,5 %' }, { k: 'devises', v: 'USD / FC' }],
    guide: [
      'Le client paie depuis le chat ou le flux.',
      'UQ séquestre le montant et notifie le vendeur.',
      'La livraison confirmée libère les fonds.',
      'Le reçu est généré automatiquement pour les deux parties.',
      'Le reversement arrive sous 24 h sur le coffre.'
    ],
    offers: [
      { e: '⚡', t: 'Encaissement à la seconde', p: '0,5 %' },
      { e: '🛡', t: 'Paiement séquestré', p: 'gratuit' }
    ]
  }
];

export const LISTINGS = [
  {
    id: 'L-1001', emoji: '📱', title: 'iPhone 17 Air', price: 209.71, cat: 'tech', sub: 'Téléphones',
    seller: 'Francois', mine: true, place: 'Kalemie / Joseph-Kichanga', distance: 3.5, online: true,
    desc: 'iPhone vérifié, état impeccable, accessoires d’origine inclus. Remise en main propre à Kalemie, paiement protégé par le séquestre UQ.',
    gradient: ['#3b2a63', '#0b0a16'], rating: 4.8, likes: 1280, views: 2410
  },
  {
    id: 'L-1002', emoji: '🧵', title: 'Pagne wax — pièce unique', price: 32, cat: 'mode', sub: 'Pagne wax',
    seller: 'Amina', place: 'Kalemie / Katindo', distance: 0.8, online: false,
    desc: 'Tissu wax authentique, 6 yards, motifs géométriques. Couture possible sur mesure en 48 h.',
    gradient: ['#4a1d3a', '#0b0a16'], rating: 4.9, likes: 640, views: 1820
  },
  {
    id: 'L-1003', emoji: '🍲', title: 'Repas familial — 4 parts', price: 14.25, cat: 'food', sub: 'Plats cuisinés',
    seller: 'Mama Nzuzi', place: 'Kalemie / Nyemba', distance: 1.1, online: true,
    desc: 'Poulet braisé, riz parfumé, bananes plantains. Préparé à la commande, livraison en 40 min dans Kalemie.',
    gradient: ['#4a2a14', '#0b0a16'], rating: 4.7, likes: 410, views: 1320
  },
  {
    id: 'L-1004', emoji: '🎸', title: 'Cours de guitare (4 séances)', price: 45, cat: 'services', sub: 'Guitare',
    seller: 'Joseph', place: 'Kalemie / Lupembe', distance: 2.1, online: false,
    desc: 'Professeur diplômé, 4 séances d’une heure. Guitare fournie sur place. Débutants bienvenus.',
    gradient: ['#1d3a4a', '#0b0a16'], rating: 4.6, likes: 220, views: 760
  },
  {
    id: 'L-1005', emoji: '🌿', title: 'Soins visage & massage 60 min', price: 38, cat: 'sante', sub: 'Soins visage',
    seller: 'Sarah', place: 'Kalemie / Cite', distance: 2.7, online: false,
    desc: 'Institut à domicile. Gommage, soin hydratant et massage crânien. Produits naturels non testés sur animaux.',
    gradient: ['#163a2c', '#0b0a16'], rating: 4.8, likes: 350, views: 980
  },
  {
    id: 'L-1006', emoji: '⚽', title: 'Ballon + maillot officiel', price: 26.9, cat: 'sport', sub: 'Football',
    seller: 'Eric', place: 'Kalemie / Stadium', distance: 4.3, online: false,
    desc: 'Ballon taille 5 homologué et maillot réplique 2026. Tailles S à XL disponibles.',
    gradient: ['#1b3548', '#0b0a16'], rating: 4.5, likes: 190, views: 640
  },
  {
    id: 'L-1007', emoji: '🚲', title: 'Vélo VTT révisé 21 vitesses', price: 155, cat: 'transport', sub: 'Vélos',
    seller: 'Patrick', place: 'Kalemie / Musosa', distance: 6.1, online: false,
    desc: 'Cadre aluminium, freins à disque, pneus neufs. Parfait pour les pistes autour du lac Tanganyika.',
    gradient: ['#2a3a1d', '#0b0a16'], rating: 4.4, likes: 260, views: 890
  },
  {
    id: 'L-1008', emoji: '🛵', title: 'Moto électrique 2 places', price: 890, cat: 'transport', sub: 'Motos',
    seller: 'Bertin', place: 'Kalemie / Kiala', distance: 5.4, online: true,
    desc: 'Batterie 60 V, 70 km d’autonomie, chargeur rapide inclus. Révision complète effectuée ce mois-ci.',
    gradient: ['#3a2418', '#0b0a16'], rating: 4.9, likes: 720, views: 2140
  },
  {
    id: 'L-1009', emoji: '📺', title: 'TV 43 pouces 4K', price: 180, cat: 'maison', sub: 'Électroménager',
    seller: 'Destin', place: 'Kalemie / Kichanga', distance: 1.9, online: true,
    desc: 'Smart TV 4K, télécommande et pied d’origine. Facture disponible, garantie 6 mois.',
    gradient: ['#2b1d4a', '#0b0a16'], rating: 4.6, likes: 310, views: 1020
  },
  {
    id: 'L-1010', emoji: '🗣️', title: 'Cours d’anglais — niveau B1', price: 25, cat: 'services', sub: 'Anglais',
    seller: 'Grace', place: 'Kalemie / Cite', distance: 3.2, online: false,
    desc: 'Deux séances par semaine, support fourni, groupes de 4 maximum. Débutants acceptés.',
    gradient: ['#1d2f4a', '#0b0a16'], rating: 4.7, likes: 140, views: 520
  }
];

export const VIDEOS = [
  { id: 'V-1', emoji: '📱', title: 'iPhone 17 Air — test complet', seller: 'Francois', mine: true, price: 0.02, seconds: 84, avg: 35, views: 2410, likes: 145, hours: 23.4, g: ['#2b1d4a', '#0b0a16'] },
  { id: 'V-2', emoji: '🎸', title: 'Cours de guitare — extrait', seller: 'Joseph', price: 0.05, seconds: 60, avg: 41, views: 980, likes: 62, hours: 11.2, g: ['#3f2a14', '#0b0a16'] },
  { id: 'V-3', emoji: '🧵', title: 'Pagne wax : coulisses de l’atelier', seller: 'Amina', price: 0.01, seconds: 64, avg: 28, views: 1520, likes: 88, hours: 12.4, g: ['#431d36', '#0b0a16'] },
  { id: 'V-4', emoji: '🎼', title: 'Les 3 accords de base', seller: 'Joseph', price: 0, seconds: 120, avg: 52, views: 3400, likes: 210, hours: 8.1, g: ['#1d3a4a', '#0b0a16'] }
];

export const ADS = [
  { id: 'ad-lecteur', shop: 'Lecteur UQ', emoji: '▶️', dur: '0:22', views: '12,4 k', g: ['#3b1d63', '#0b0a16'] }
];

export const THREADS = [
  {
    id: 't1', name: 'Mama Nzuzi', emoji: '🍲', time: '09:24', unread: 2,
    messages: [
      { me: false, txt: 'Bonjour, le repas familial est prêt dans 20 min.', time: '09:18' },
      { me: true, txt: 'Parfait, je prends. Livraison à Kichanga ?', time: '09:21' },
      { me: false, txt: 'Oui, 40 min. Paiement séquestré, tu confirmes à la remise.', time: '09:24' }
    ]
  },
  {
    id: 't2', name: 'Amina', emoji: '🧵', time: 'hier', unread: 0,
    messages: [
      { me: false, txt: 'Le pagne mesure 6 yards, couture possible en 48 h.', time: 'hier' },
      { me: true, txt: 'Je veux le modèle géométrique, taille 40.', time: 'hier' }
    ]
  },
  {
    id: 't3', name: 'UQZ Pay', emoji: '⚡', time: 'lun.', unread: 1,
    messages: [
      { me: false, txt: 'Paiement reçu : 14,25 $ séquestrés sur la commande L-1003.', time: 'lun.' }
    ]
  }
];

export const NOTIFS = [
  { id: 'n1', kind: 'match', title: 'Mama Nzuzi publie : Repas familial — 4 parts', meta: 'Correspond à ta recherche « poisson frais frit »', when: 'il y a 4 min', unread: true, route: '/listing/L-1003' },
  { id: 'n2', kind: 'seller', title: 'Un acheteur à 1,1 km cherche un plat de poisson frais frit', meta: 'Demande anonyme · ≤ 8 $ · 3 km', when: 'il y a 12 min', unread: true, route: '/studio' },
  { id: 'n3', kind: 'sys', title: 'Séquestre libéré : 14,25 $ sur la commande L-1003', meta: 'UQ Pay · reçu disponible', when: 'il y a 1 h', unread: false, route: '/wallet' },
  { id: 'n4', kind: 'match', title: 'Bertin publie : Moto électrique 2 places', meta: 'Correspond à ta recherche « moto »', when: 'hier', unread: false, route: '/listing/L-1008' },
  { id: 'n5', kind: 'sys', title: 'Ton code de propriété UQ-OWN expire dans 30 min', meta: 'UQ Plays · Monétiser mon contenu', when: 'hier', unread: false, route: '/b/uqplays' }
];

export const PAIRS = [
  { id: 'BORB/USD', label: 'BORB/USD', base: 0.0846, chg: 4.2, dec: 4, vol: '12,4k' },
  { id: 'BTC/USD', label: 'BTC/USD', base: 66128, chg: 1.8, dec: 0, vol: '84,1k' },
  { id: 'ETH/USD', label: 'ETH/USD', base: 3120.4, chg: -0.9, dec: 2, vol: '42,7k' },
  { id: 'USDT/CDF', label: 'USDT/CDF', base: 2800, chg: 0.1, dec: 0, vol: '31,2M' }
];

export const BOOK = {
  sell: [
    { p: 0.0846, q: 50, f: 'Amina' },
    { p: 0.0852, q: 120, f: 'Joseph' },
    { p: 0.0858, q: 310, f: 'Bertin' }
  ],
  buy: [
    { p: 0.0841, q: 80, f: 'Patrick' },
    { p: 0.0835, q: 240, f: 'Sarah' }
  ]
};

export const P2P = {
  USD: [
    { side: 'Achat', price: 0.0846, qty: 50, fiat: 4.23, who: 'Francois' },
    { side: 'Vente', price: 0.0852, qty: 120, fiat: 10.22, who: 'Amina' },
    { side: 'Achat', price: 0.0838, qty: 300, fiat: 25.14, who: 'Bertin' },
    { side: 'Vente', price: 0.0861, qty: 75, fiat: 6.46, who: 'Joseph' }
  ],
  CDF: [
    { side: 'Achat', price: 237, qty: 50, fiat: 11850, who: 'Mama Nzuzi' },
    { side: 'Vente', price: 241, qty: 120, fiat: 28920, who: 'Patrick' },
    { side: 'Achat', price: 232, qty: 300, fiat: 69600, who: 'Sarah' }
  ]
};

export const PROFILE = {
  pseudo: 'uq@Francois', handle: 'Francois', id: 'UQ-00000042', kyc: 2, note: 4.9,
  bio: 'Vendeur vérifié à Kalemie · tech, motos et contenus UQ Plays.',
  cityPro: 'Kalemie', cityNow: 'Kalemie / Kichanga', birthday: '12 mars', love: 'Célibataire',
  cover: 0, avatar: '🧑🏽',
  stats: { reseau: 1300, vues: 49000, likes: 4000, annonces: 1 },
  trust: { v: 38, w: 42, y: 1, r: 2, k: 3 }
};

export const COVERS = [
  'linear-gradient(150deg,#3b1d63,#12203f 60%,#0b0a16)',
  'linear-gradient(150deg,#0f3d3a,#0b1a2e 60%,#0b0a16)',
  'linear-gradient(150deg,#4a2a14,#2a1220 60%,#0b0a16)',
  'linear-gradient(150deg,#1d2a5e,#3b1d63 60%,#0b0a16)'
];
