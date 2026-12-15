// moderation.js — refus côté appareil des contenus interdits (ZANDO).
// Même liste et même normalisation que le serveur (deploy-api/.../moderation.rs).
// Contrôle de l'appareil SEULEMENT : contournable, d'où le refus serveur
// ajouté à la création et à la modification d'annonce.

const MOTS_INTERDITS = [
  // sexe / adulte
  'porno', 'porn', 'xxx', 'sex', 'sexe', 'erotique', 'escort', 'prostitu',
  'nu ', 'nude', 'onlyfans', 'hardcore',
  // arme (vente d'arme, pas l'outil de cuisine ni « alarme »)
  'arme a feu', 'arme blanche', 'arme a vendre', 'vente d arme', 'vend arme',
  'fusil', 'pistolet', 'pistole', 'revolver', 'kalash',
  'ak-47', 'ak47', 'munition', 'grenade', 'explosif', 'missile',
  // torture / violence / organes humains / sang
  'torture', 'tuer', 'assassin', 'meurtre', 'violence extreme',
  'organe', 'rein a vendre', 'donneur d organe', 'trafic d organe',
  'sang humain', 'poche de sang', 'vente de sang', 'sang',
  // drogue
  'drogue', 'cocaine', 'heroine', 'cannabis', 'marijuana', 'weed',
  'kif', 'haschich', 'opium', 'metamfetamine', 'crystal meth',
  // alcool
  'alcool', 'whisky', 'vodka', 'rhum', 'gin ', 'tequila', 'biere forte',
  'vin rouge', 'vin blanc', 'champagne', 'tchapalo',
];

function sansAccents(c) {
  const map = {
    'à':'a','á':'a','â':'a','ã':'a','ä':'a','å':'a','ā':'a',
    'ç':'c','ć':'c',
    'è':'e','é':'e','ê':'e','ë':'e','ē':'e',
    'ì':'i','í':'i','î':'i','ï':'i','ī':'i',
    'ñ':'n',
    'ò':'o','ó':'o','ô':'o','õ':'o','ö':'o','ø':'o','ō':'o',
    'ù':'u','ú':'u','û':'u','ü':'u','ū':'u',
    'ý':'y','ÿ':'y',
    'æ':'ae','œ':'oe',
  };
  return map[c] || null;
}

export function normalise(s) {
  let out = '';
  for (const c of String(s || '').toLowerCase()) {
    if (c >= '\u0300' && c <= '\u036f') continue;
    const a = sansAccents(c);
    if (a) out += a;
    else if (/[a-z0-9]/.test(c)) out += c;
    else out += ' ';
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function motInterditTrouve(textes) {
  const blob = ' ' + textes.map(t => normalise(t)).join(' ') + ' ';
  for (const mot of MOTS_INTERDITS) {
    const m = normalise(mot);
    if (!m) continue;
    if (blob.includes(' ' + m) || blob.includes(m + ' ')) return mot;
    if (m.length >= 5 && blob.includes(m)) return mot;
  }
  return null;
}

export function refusTexte(...textes) {
  const t = motInterditTrouve(textes);
  if (!t) return null;
  return `Contenu refusé (« ${t} ») · contre le règlement ZANDO : seules les ventes d'éléments légaux sont autorisées (sexe, armes, torture, drogue, alcool, organes humains et sang interdits)`;
}

export function refusFichier(fichier) {
  const nom = (fichier && (fichier.name || fichier)) || '';
  return refusTexte(nom);
}

export const MAX_MEDIA_BYTES = 12 * 1024 * 1024;
export function refusTaille(bytes) {
  if (bytes > MAX_MEDIA_BYTES) return `Fichier trop lourd (>${12} Mo)`;
  return null;
}
export function refusType(type) {
  const t = String(type || '').toLowerCase();
  if (t.startsWith('image/') || t.startsWith('video/') || t.startsWith('audio/')) return null;
  if (!t) return null;
  return `Type de fichier non autorisé (${type})`;
}
