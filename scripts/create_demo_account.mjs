/* create_demo_account.mjs — crée un VRAI compte UQ « démo » via l'API
 * publique, en passant par toutes les portes serveur :
 *   1. /api/human/begin?type=scene  → puzzle scène
 *   2. /api/human/verify            → pass à usage unique
 *   3. /api/verify/challenge        → OTP (mode reportee → code_dev)
 *   4. /api/verify/confirm          → jeton_verifie
 *   5. /api/account/create          → uq_number, email, pseudo
 *
 * Usage : node scripts/create_demo_account.mjs
 * Sortie : JSON {uq_number, email, pseudo, password, telephone}
 */

const BASES = ['https://api.uqplatform.com', 'https://uq-platform-api.onrender.com'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(base, path, body) {
  const res = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, data };
}

async function api(path, body) {
  let last = null;
  for (const base of BASES) {
    try {
      const r = await call(base, path, body);
      if (r.status === 0 || r.status >= 500) { last = r; continue; }
      return r;
    } catch (e) { last = { status: 0, data: null }; }
  }
  return last;
}

const TEL = process.env.DEMO_TEL || '+243990000777';
const MDP = process.env.DEMO_PASS || 'Demo@2026!Uq';

async function main() {
  // --- 1. Preuve humaine (scene animee) ---
  const begin = await api('/api/human/begin?type=scene', {});
  if (!begin.ok || !begin.data?.jeton) throw new Error('human/begin: ' + JSON.stringify(begin.data));
  const { jeton: jetonH, objets, cible_idx } = begin.data;
  const choix = Array.isArray(objets) ? objets[cible_idx] : begin.data.choix_attendu;
  if (choix == null) throw new Error('Puzzle humain sans reponse exploitable: ' + JSON.stringify(begin.data));
  await sleep(1800); // anti « TropRapid »
  const hv = await api('/api/human/verify', { jeton: jetonH, choix });
  if (!hv.ok || !hv.data?.pass) throw new Error('human/verify: ' + JSON.stringify(hv.data));
  const pass = hv.data.pass;
  console.log('[1/5] preuve humaine OK');

  // --- 2. OTP telephone (mode reportee → code_dev expose) ---
  const ch = await api('/api/verify/challenge', { portee: 'telephone', valeur: TEL });
  if (!ch.ok || !ch.data?.jeton) throw new Error('verify/challenge: ' + JSON.stringify(ch.data));
  const code = ch.data.code_dev;
  if (!code) throw new Error('verify/challenge: pas de code_dev (mode reel ?): ' + JSON.stringify(ch.data));
  console.log('[2/5] OTP challenge OK (mode=' + ch.data.mode + ')');

  // --- 3. Confirm OTP → jeton_verifie ---
  const cf = await api('/api/verify/confirm', { jeton: ch.data.jeton, code });
  if (!cf.ok || !cf.data?.jeton_verifie) throw new Error('verify/confirm: ' + JSON.stringify(cf.data));
  console.log('[3/5] OTP confirme');

  // --- 4. Creation du compte ---
  const payload = {
    prenom: 'Compte',
    nom: 'Demo',
    date_naissance: '2000-01-15',
    lieu_naissance: 'Lubumbashi, Haut-Katanga, RD Congo',
    pays: 'CD',
    adresse: 'Lubumbashi, Haut-Katanga, RD Congo',
    telephone: TEL,
    password: MDP,
    nationalite: 'COD',
    pays_residence: 'COD',
    pays_naissance: 'COD',
    ne_etranger: false,
    region_naissance_id: 23,   // Haut-Katanga
    ville_naissance_id: 175,   // Lubumbashi
    consentement_conditions: true,
    sexe: 'A',
    statut_marital: 'celibataire',
    ville_provenance: 'Lubumbashi, Haut-Katanga',
    ville_actuelle: 'Lubumbashi, Haut-Katanga',
    verification_telephone: cf.data.jeton_verifie,
    preuve_humaine: pass,
  };
  const cr = await api('/api/account/create', payload);
  if (!cr.ok || !cr.data?.uq_number) {
    throw new Error('account/create ' + cr.status + ': ' + JSON.stringify(cr.data));
  }
  console.log('[4/5] compte cree: ' + cr.data.uq_number);

  console.log('\n=== COMPTE DEMO ===');
  console.log(JSON.stringify({
    uq_number: cr.data.uq_number,
    email: cr.data.uq_email || cr.data.email || '',
    pseudo: cr.data.pseudo || cr.data.uq_pseudo || '',
    password: MDP,
    telephone: TEL,
    raw: cr.data,
  }, null, 2));
}

main().catch((e) => { console.error('ECHEC:', e.message); process.exit(1); });
