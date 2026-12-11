import { COVERS } from '../data/seed.js';
import { state, allListings, myShops, meCacheGet, meCacheSave } from '../core/store.js?v=2';
import { meData, loadMe, remoteListings, refresh, loadStats, loadReputation, loadSeries, seriesData, statsData, repData } from '../core/remote.js';
import { followAdd, followRemove, profileNote } from '../core/api.js?v=9';
import { icon, filled, esc, stars, compact, on, qs, usd, slug } from '../core/dom.js?v=3';
import { shareNatif, openSiteEditorV2 } from '../core/native.js';
import { go, back } from '../core/router.js';
import { toast, sheet } from '../ui/kit.js';

const BUBBLES = [
  { k: 'v', c: 'v', t: 'Vert', d: 'identité vérifiée, boutique active' },
  { k: 'w', c: 'w', t: 'Blanc', d: 'compte sain, jamais de litige' },
  { k: 'y', c: 'y', t: 'Orange', d: 'un litige clos, surveillé' },
  { k: 'r', c: 'r', t: 'Rouge', d: 'plusieurs litiges, plafond réduit' },
  { k: 'k', c: 'k', t: 'Noir', d: 'bloqué par UQ, plus d’achat possible' }
];

function hash(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function render(ctx) {
  return ctx.path.indexOf('/u/') === 0 ? publicProfile(ctx) : privateProfile();
}

/* Profil réel : /api/me (identité) + /api/profile/stats/{uq} (stats,
 * réputation, KYC, suivi) + /api/reputation/{uq} (5 couleurs). */
function myUq() {
  return (localStorage.getItem('uq_number') || '').trim();
}

function realProfile() {
  const d = meData();
  const m = d && d.me;
  const uq = (m && m.uq_number) || myUq();
  if (!uq) return null;
  const st = statsData(uq);
  const rep = repData(uq);
  /* Miroir local du profil : le serveur reste la source, l'appareil
   * garde une copie pour affichage instantane et hors-ligne. */
  const mc = st ? null : meCacheGet();
  if (st) meCacheSave({
    pseudo: st.pseudo, name: st.name, avatar_url: st.avatar_url,
    cover_url: st.cover_url, public_profile: st.public_profile, stats: st.stats,
    couleur_anneau: st.couleur_anneau,
  });
  const s = (st && st.stats) || (mc && mc.stats) || {};
  const stPub = (st && st.public_profile) || (mc && mc.public_profile) || {};
  const pseudo = (st && st.pseudo) || (mc && mc.pseudo) || (m && m.pseudo) || localStorage.getItem('uq_pseudo') || uq;
  const name = (st && st.name) || (mc && mc.name) || pseudo;
  const ville = (m && (m.ville_actuelle || m.ville_provenance)) || stPub.city || '';
  const repj = s.reputation || rep || {};
  const b = (d && d.balance && d.balance.borb) || 0;
  return {
    pseudo: pseudo ? 'uq@' + String(pseudo).replace(/^uq@/i, '') : 'membre',
    handle: pseudo,
    name,
    id: uq,
    kyc: s.kyc_verifie ? 2 : 1,
    note: Number(s.note_moyenne) || 0,
    nbAvis: s.nb_avis || 0,
    bio: (m && m.description) || stPub.description || '',
    cityPro: ville, cityNow: ville || 'UQ', birthday: '', love: '',
    cover: hash(String(uq)) % COVERS.length,
    avatar: (st && st.avatar_url) || (m && m.photo_url) || (mc && mc.avatar_url) || '🧑🏽',
    avatarUrl: (st && st.avatar_url) || (m && m.photo_url) || (mc && mc.avatar_url),
    borb: b,
    ventes: s.ventes || 0,
    anciennete: s.anciennete_jours || 0,
    stats: {
      reseau: s.total_reseaux || 0,
      /* Compteurs RÉELS des annonces (item_interactions) — le backend
       * les expose dans stats.items ; les anciennes tables publications
       * restent en repli. */
      vues: (s.items && s.items.vues) ?? s.total_vues_recues ?? 0,
      likes: (s.items && s.items.likes) ?? s.total_likes_recus ?? 0,
      commentaires: (s.items && s.items.commentaires) ?? s.total_commentaires_recus ?? 0,
      partages: (s.items && s.items.partages) || 0,
      annonces: s.total_publications || 0
    },
    trust: {
      v: repj.vert || 0, w: repj.blanc || 0, y: repj.orange || 0,
      r: repj.rouge || 0, k: repj.noir || 0
    },
    couleurAnneau: (st && st.couleur_anneau) || (mc && mc.couleur_anneau),
    coverUrl: (st && st.cover_url) || (mc && mc.cover_url),
    statsBrutes: st
  };
}

/* Courbe SVG « aire » — mêmes données réelles que l'Analytics
 * (/api/borb/balance/series). Rien n'est dessiné sans points réels. */
function seriesPoints(d) {
  const src = d && (d.series || d.points || d.data || d.items || d);
  if (!Array.isArray(src)) return [];
  return src.map((p) => ({
    label: String(p.date || p.jour || p.t || p.label || ''),
    v: Number(p.solde_points ?? p.cumul_flux ?? p.flux_net ?? p.value ?? p.v ?? p.solde ?? p.balance ?? 0) || 0
  })).filter((p) => p.label || p.v !== 0);
}

function areaChart(points) {
  const W = 320, H = 110, P = 8;
  const vals = points.map((p) => p.v);
  const min = Math.min(...vals, 0), max = Math.max(...vals, 1);
  const span = max - min || 1;
  const n = points.length;
  const x = (i) => P + (i * (W - 2 * P)) / Math.max(1, n - 1);
  const y = (v) => H - P - ((v - min) / span) * (H - 2 * P);
  const line = points.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' ');
  const area = line + ' L' + x(n - 1).toFixed(1) + ' ' + (H - P) + ' L' + x(0).toFixed(1) + ' ' + (H - P) + ' Z';
  const last = points[n - 1];
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:110px;display:block" preserveAspectRatio="none">' +
    '<defs><linearGradient id="pfgrad" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#a855f7" stop-opacity=".45"/>' +
    '<stop offset="1" stop-color="#a855f7" stop-opacity="0"/></linearGradient></defs>' +
    '<path d="' + area + '" fill="url(#pfgrad)"/>' +
    '<path d="' + line + '" fill="none" stroke="#a855f7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<circle cx="' + x(n - 1).toFixed(1) + '" cy="' + y(last.v).toFixed(1) + '" r="3.4" fill="#a855f7"/>' +
    '</svg>';
}

function chartCard(uq) {
  const pts = seriesPoints(seriesData(uq, '30j'));
  if (pts.length < 2) return '';
  const last = pts[pts.length - 1];
  return '<div class="card" style="padding:12px 8px 6px;margin-bottom:12px">' +
    '<div style="display:flex;align-items:center;padding:0 8px 4px">' +
      '<b style="font-size:12.5px">Évolution BORB</b>' +
      '<span class="tiny" style="margin-left:auto">30 derniers jours</span></div>' +
    areaChart(pts.slice(-31)) +
    '<div style="display:flex;justify-content:space-between;padding:0 10px 4px" class="tiny">' +
      '<span>' + esc(pts[0].label || 'début') + '</span>' +
      '<b style="color:#c9b6ff">' + last.v.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + '</b>' +
      '<span>aujourd’hui</span></div>' +
  '</div>';
}

/* Garde anti-boucle : render() tourne à chaque __uqRender — une promesse
 * .then(__uqRender) ici re-déclencherait un render à l'infini et gèlerait
 * l'app. Chaque source n'est demandée qu'UNE fois par compte. */
const _asked = new Set();
function askOnce(key, fn) {
  if (_asked.has(key)) return;
  _asked.add(key);
  void fn().then(() => window.__uqRender?.()).catch(() => {});
}

function privateProfile() {
  const uq = myUq();
  void loadMe();
  void refresh();
  if (uq) {
    void loadStats(uq); void loadReputation(uq);
    askOnce('series:' + uq, () => loadSeries(uq, '30j'));
  }
  const rp = realProfile();
  /* Jamais de profil invente : tant que /api/me n'a pas repondu,
   * l'ecran affiche un chargement. Les donnees viennent du serveur. */
  if (!rp) {
    return '<div class="screen" style="padding-bottom:110px"><div class="empty">Chargement du profil…</div></div>';
  }
  const p = rp;
  const mine = [...allListings(), ...remoteListings()].filter((l) => l.mine || (rp && (l.seller === rp.handle || l.seller === rp.id)));
  const totalViews = mine.reduce((n, l) => n + (l.views || 0), 0);
  const trustTotal = Object.values(p.trust).reduce((a, b) => a + b, 0);
  const score = rp && rp.statsBrutes && rp.statsBrutes.score_confiance;
  const scorePct = score && score.pourcentage != null ? score.pourcentage : (trustTotal ? Math.min(100, Math.round(trustTotal / 5)) : 0);
  const bubbles = BUBBLES.map((b) =>
    '<span class="bub ' + b.c + (b.k === 'v' && p.trust.v > 0 ? ' pulse' : '') + '">' + b.t[0] + '</span>').join('');
  const avatarHtml = p.avatarUrl
    ? '<img src="' + esc(p.avatarUrl) + '" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%"/>'
    : p.avatar;
  const coverBg = p.coverUrl
    ? 'url("' + esc(p.coverUrl) + '") center/cover no-repeat,' + COVERS[p.cover]
    : COVERS[p.cover];
  return '<div class="screen" style="padding-bottom:110px">' +
    '<div class="cover" style="background:' + coverBg + '">' +
      '<div style="position:absolute;top:14px;right:12px;left:12px;display:flex;gap:8px;z-index:3">' +
        '<div style="flex:1"></div>' +
        '<button class="tbtn" data-notifs aria-label="Activité">' + icon('bell') + '</button>' +
        '<button class="tbtn" data-settings aria-label="Réglages">' + icon('settings') + '</button>' +
      '</div>' +
      '<button class="edit" data-edit>Modifier</button>' +
    '</div>' +

    '<div class="phead">' +
      '<div class="avatar">' + avatarHtml + '</div>' +
      '<div class="pname">' + esc(p.pseudo) + (rp && p.kyc >= 2 ? '<span class="verif" style="width:16px;height:16px;color:#4da3ff">' + filled('check') + '</span>' : '') + '</div>' +
      '<div class="pid">' + esc(p.id) + ' · ' + (rp ? (p.kyc >= 2 ? 'KYC vérifié' : 'KYC non vérifié') : '…') + ' · ' + esc(p.cityNow) + '</div>' +
      (p.note ? '<div style="display:flex;gap:8px;align-items:center;margin-top:6px">' +
        '<span style="color:#ffd166;font-size:13px">' + '★'.repeat(Math.round(p.note)) + '</span>' +
        '<span class="tiny">' + p.note.toFixed(1) + ' · ' + p.nbAvis + ' avis</span></div>' : '') +
      (p.bio ? '<p class="small" style="margin:8px 0 0;line-height:1.5">' + esc(p.bio) + '</p>' : '') +
      '<div class="statrow">' +
        '<button class="stat" data-network="followers" style="background:none;border:0;color:inherit;cursor:pointer"><b>' + compact(p.stats.reseau) + '</b><span>réseau</span></button>' +
        '<div class="stat"><b>' + compact(p.stats.vues) + '</b><span>vues</span></div>' +
        '<div class="stat"><b>' + compact(p.stats.likes) + '</b><span>j’aime</span></div>' +
        '<div class="stat"><b>' + (p.stats.annonces || mine.length) + '</b><span>' + ((p.stats.annonces || mine.length) > 1 ? 'annonces' : 'annonce') + '</span></div>' +
      '</div>' +
      '<div class="tiny" style="margin-top:6px;text-align:center">👁 ' + compact(p.stats.vues) + ' vues · ♥ ' + compact(p.stats.likes) + ' j’aime · 💬 ' + compact(p.stats.commentaires) + ' commentaires · ↗ ' + compact(p.stats.partages) + ' partages</div>' +
      '<div class="pactions">' +
        '<button class="btn" data-wallet>' + icon('wallet') + 'Mon coffre</button>' +
        '<button class="btn ghost" data-share>' + icon('share') + 'Partager</button>' +
      '</div>' +
    '</div>' +

    '<div class="trust" id="trust" style="margin-top:14px">' +
      '<button class="trustrow" data-trust style="width:100%">' + bubbles +
        '<span class="lbl">' + trustTotal + ' preuves</span>' +
        icon('chev', 'chev') +
      '</button>' +
      '<div class="trustdetail">' +
        '<div class="tbar"><i style="width:' + scorePct + '%"></i></div>' +
        '<div class="tline"><span>Score de confiance</span><b>' + scorePct + ' / 100</b></div>' +
        BUBBLES.map((b) => '<div class="tline"><span>' + b.t + '</span><b>' + (p.trust[b.k] || 0) + '</b></div>').join('') +
        '<p class="tiny" style="margin:8px 0 0;line-height:1.5">Réputation réelle UQ — chaque échange laisse une preuve.</p>' +
      '</div>' +
    '</div>' +

    (rp ? chartCard(uq) : '') +

    '<div class="grid4">' +
      '<button class="qa" data-wallet>' + icon('wallet') + '<span>Coffre</span></button>' +
      '<button class="qa" data-analytics>' + icon('chart') + '<span>Analytics</span></button>' +
      '<button class="qa" data-mail>' + icon('mail') + '<span>UQMail</span></button>' +
      '<button class="qa" data-shops>' + icon('bag') + '<span>Boutiques</span></button>' +
      '<button class="qa" data-settings>' + icon('settings') + '<span>Réglages</span></button>' +
    '</div>' +

    '<div class="card tight" style="margin-bottom:12px" id="shops">' +
      '<div style="padding:12px 14px 6px;display:flex;align-items:center"><b style="font-size:12.5px">Mes boutiques</b>' +
        '<span class="tiny" style="margin-left:auto">' + myShops().length + ' espace(s)</span></div>' +
      (myShops().length ? myShops().map((s) => '<button class="li" data-shop="' + s.slug + '">' +
        '<span style="width:34px;height:34px;border-radius:11px;display:grid;place-items:center;font-size:17px;background:linear-gradient(135deg,#241b3d,#141020);border:1px solid var(--line2)">' + (s.emoji || '🏪') + '</span>' +
        '<span class="txt"><b>' + esc(s.name) + '</b><span>' + esc(s.tagline || '') + '</span></span>' +
        '</button>').join('')
      : '<div class="empty">Aucune boutique — crée-la depuis le studio.</div>') +
      '<button class="li" data-newshop><span class="ico">' + icon('plus') + '</span>' +
        '<span class="txt"><b>Créer une boutique</b><span>mini-site UQ</span></span>' +
        '<span class="go" style="font-size:11px;color:#c9b6ff">Créer</span></button>' +
    '</div>' +

    '<div class="card tight" style="margin-bottom:12px">' +
      '<div style="padding:12px 14px 6px;display:flex;align-items:center"><b style="font-size:12.5px">Mes annonces</b>' +
        '<span class="tiny" style="margin-left:auto">' + totalViews + ' vues cumulées</span></div>' +
      (mine.length ? mine.map((l) => '<button class="li" data-open="' + l.id + '">' +
        '<span style="width:34px;height:34px;border-radius:11px;display:grid;place-items:center;font-size:17px;background:linear-gradient(135deg,' + ((l.gradient && l.gradient[0]) || '#333') + ',#141020);border:1px solid var(--line2)">' + (l.emoji || '📦') + '</span>' +
        '<span class="txt"><b>' + esc(l.title) + '</b><span>' + compact(l.views || 0) + ' vues · ' + compact(l.likes || 0) + ' j’aime</span></span>' +
        '<span class="val" style="color:var(--txt)">' + usd(l.price) + '</span></button>').join('')
        : '<div class="empty">Aucune annonce.</div>') +
      '<button class="li" data-studio><span class="ico">' + icon('plus') + '</span>' +
        '<span class="txt"><b>Publier une annonce</b><span>7 étapes guidées</span></span>' +
        '<span class="go" style="font-size:11px;color:#c9b6ff">Créer</span></button>' +
    '</div>' +

    '<div class="card tight">' +
      '<button class="li" data-settings><span class="ico">' + icon('settings') + '</span><span class="txt"><b>Paramètres</b><span>thème, code du coffre, données</span></span>' + icon('chev', 'chev') + '</button>' +
      '<button class="li" data-notifs><span class="ico">' + icon('bell') + '</span><span class="txt"><b>Activité</b><span>offres et séquestres</span></span>' + icon('chev', 'chev') + '</button>' +
      '<button class="li" data-explorer><span class="ico">' + icon('search') + '</span><span class="txt"><b>Explorer</b><span>toutes les annonces</span></span>' + icon('chev', 'chev') + '</button>' +
    '</div>' +
  '</div>';
}

/* Partage : feuille native Android (WhatsApp, SMS, copier) via le plugin
 * Capacitor Share ; repli presse-papiers. Une SEULE notification, jamais
 * le lien brut affiché en toast. */
/* Code court partageable : profil → « uqp<pseudo> » (jamais d'URL
 * locale/domaine — le code seul identifie le profil). */
async function shareProfile(pseudo) {
  const code = 'uqp' + slug(pseudo).replace(/-/g, '');
  const r = await shareNatif({
    titre: 'UQ — ' + (pseudo || 'profil'),
    texte: 'Profil UQ : ' + code,
    url: code
  });
  if (r === 'copied') toast('Code profil copié : ' + code);
  else if (r === false) toast('Partage impossible sur cet appareil');
}

function publicProfile(ctx) {
  const name = decodeURIComponent(ctx.params.get('handle') || '');
  void loadStats(name, true);
  void loadReputation(name, true);
  const st = statsData(name);
  const rep = repData(name);
  const s = (st && st.stats) || {};
  const repj = s.reputation || rep || {};
  const h = hash(name);
  /* Jamais de données inventées : tant que /api/profile/stats n'a pas
   * répondu, on affiche « — » plutôt qu'un faux chiffre. */
  const loaded = !!st;
  const note = loaded ? (Number(s.note_moyenne) || 0) : 0;
  const nbAvis = loaded ? (s.nb_avis || 0) : null;
  const items = [...allListings(), ...remoteListings()].filter((l) => l.seller === name);
  const trust = {
    v: repj.vert || 0, w: repj.blanc || 0, y: repj.orange || 0,
    r: repj.rouge || 0, k: repj.noir || 0
  };
  const following = !!(st && st.vous_suivez_deja);
  const demandeEnvoyee = !!(st && st.demande_envoyee_par_moi);
  const demandeRecue = !!(st && st.demande_envoyee_vers_moi);
  const city = (st && st.public_profile && st.public_profile.city) || (items[0] ? items[0].place : 'UQ');
  const displayName = (st && st.name) || ('uq@' + name);
  const avatarUrl = st && st.avatar_url;
  const coverUrl = st && st.cover_url;
  const trustTotal = Object.values(trust).reduce((a, b) => a + b, 0);
  const avatarHtml = avatarUrl
    ? '<img src="' + esc(avatarUrl) + '" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%"/>'
    : icon('user');
  const coverBg = coverUrl
    ? 'url("' + esc(coverUrl) + '") center/cover no-repeat,' + COVERS[h % COVERS.length]
    : COVERS[h % COVERS.length];
  return '<div class="screen" style="padding-bottom:110px">' +
    '<div class="cover" style="background:' + coverBg + '">' +
      '<div style="position:absolute;top:14px;left:12px;right:12px;display:flex;gap:8px;z-index:3">' +
        '<button class="tbtn" data-back aria-label="Retour">' + icon('back') + '</button><div style="flex:1"></div>' +
        '<button class="tbtn" data-share aria-label="Partager">' + icon('share') + '</button>' +
      '</div>' +
    '</div>' +
    '<div class="phead">' +
      '<div class="avatar">' + avatarHtml + '</div>' +
      '<div class="pname">' + esc(displayName) + (loaded && s.kyc_verifie ? '<span class="verif" style="width:16px;height:16px;color:#4da3ff">' + filled('check') + '</span>' : '') + '</div>' +
      '<div class="pid">' + esc(city) + ' · ' + (loaded && s.anciennete_jours ? Math.floor(s.anciennete_jours / 30) + ' mois' : (loaded ? 'membre UQ' : '…')) + ' · UQ</div>' +
      (loaded ? '<div style="display:flex;gap:10px;align-items:center;margin-top:8px;flex-wrap:wrap">' +
        (note ? stars(note) : '<span class="tiny">Pas encore noté</span>') +
        '<span class="tiny">' + (nbAvis || 0) + ' avis · ' + (s.ventes || 0) + ' ventes</span>' +
        '<button class="btn ghost" data-note style="padding:4px 10px;font-size:11px">Noter</button></div>' : '') +
      (loaded && (st.public_profile && st.public_profile.description) ? '<p class="small" style="margin:8px 0 0;line-height:1.5">' + esc(st.public_profile.description) + '</p>' : '') +
      '<div class="statrow">' +
        '<button class="stat" data-network="followers" style="background:none;border:0;color:inherit;cursor:pointer"><b>' + (loaded ? compact(s.total_reseaux || 0) : '—') + '</b><span>réseau</span></button>' +
        '<div class="stat"><b>' + (loaded ? compact(s.total_publications || 0) : '—') + '</b><span>annonces</span></div>' +
        '<div class="stat"><b>' + (note ? note.toFixed(1) : '—') + '</b><span>note</span></div>' +
      '</div>' +
      (loaded ? '<div class="tiny" style="margin-top:6px;text-align:center">👁 ' + compact((s.items && s.items.vues) || 0) + ' vues · ♥ ' + compact((s.items && s.items.likes) || 0) + ' j’aime · 💬 ' + compact((s.items && s.items.commentaires) || 0) + ' commentaires · ↗ ' + compact((s.items && s.items.partages) || 0) + ' partages</div>' : '') +
      '<div class="pactions">' +
        (demandeRecue
          ? '<button class="btn ghost" data-accept>Accepter la demande</button>' +
            '<button class="btn ghost" data-refuse>Refuser</button>'
          : '<button class="btn ' + (following || demandeEnvoyee ? 'ghost' : '') + '" data-follow>' +
            (following ? '✓ Dans mon réseau' : demandeEnvoyee ? 'Demande envoyée' : '+ Ajouter au réseau') + '</button>') +
        '<button class="btn ghost" data-msg>' + icon('chat') + 'Message</button>' +
      '</div>' +
    '</div>' +

    '<div class="trust" style="margin-top:14px">' +
      '<div class="trustrow">' + BUBBLES.map((b) => '<span class="bub ' + b.c + '">' + b.t[0] + '</span>').join('') +
        '<span class="lbl">' + trustTotal + ' preuves</span></div>' +
      '<div class="tline" style="padding-top:8px"><span>Vérifié par UQ</span><b>' + (s.kyc_verifie ? 'identité vérifiée' : 'compte UQ') + '</b></div>' +
    '</div>' +

    '<div class="card tight" style="margin-bottom:12px">' +
      '<div style="padding:12px 14px 6px"><b style="font-size:12.5px">Annonces de ' + esc(name) + '</b></div>' +
      (items.length ? items.map((l) => '<button class="li" data-open="' + l.id + '">' +
        '<span style="width:34px;height:34px;border-radius:11px;display:grid;place-items:center;font-size:17px;background:linear-gradient(135deg,' + ((l.gradient && l.gradient[0]) || '#333') + ',#141020)">' + (l.emoji || '📦') + '</span>' +
        '<span class="txt"><b>' + esc(l.title) + '</b><span>' + compact(l.views) + ' vues · ' + l.distance.toFixed(1).replace('.', ',') + ' km</span></span>' +
        '<span class="val" style="color:var(--txt)">' + usd(l.price) + '</span></button>').join('')
        : '<div class="empty">Pas d’annonce en ligne.</div>') +
    '</div>' +
  '</div>';
}

export function mount(root, ctx) {
  const isPublic = ctx.path.indexOf('/u/') === 0;
  if (!isPublic) {
    const uq = myUq();
    loadMe().then(() => window.__uqRender?.());
    refresh().then(() => window.__uqRender?.());
    if (uq) {
      loadStats(uq).then(() => window.__uqRender?.());
      loadReputation(uq).then(() => window.__uqRender?.());
    }
  } else {
    const name = decodeURIComponent(ctx.params.get('handle') || '');
    loadStats(name).then(() => window.__uqRender?.());
    loadReputation(name).then(() => window.__uqRender?.());
    refresh().then(() => window.__uqRender?.());
  }
  qs('[data-back]', root)?.addEventListener('click', () => back());
  /* Délégation obligatoire : data-wallet / data-settings / data-notifs
   * apparaissent plusieurs fois dans le HTML (bouton + grille + liste) —
   * qs() ne brancherait que le premier et les autres resteraient morts. */
  on(root, '[data-settings]', 'click', () => go('/settings'));
  on(root, '[data-notifs]', 'click', () => go('/notifications'));
  on(root, '[data-explorer]', 'click', () => go('/explorer'));
  on(root, '[data-analytics]', 'click', () => go('/analytics'));
  on(root, '[data-mail]', 'click', () => go('/mail'));
  on(root, '[data-wallet]', 'click', () => go('/wallet'));
  on(root, '[data-studio]', 'click', () => go('/studio'));
  on(root, '[data-newshop]', 'click', () => openSiteEditorV2());
  on(root, '[data-edit]', 'click', () => go('/profile-edit'));
  on(root, '[data-network]', 'click', (el) => {
    const h = isPublic ? decodeURIComponent(ctx.params.get('handle') || '') : myUq();
    go('/network/' + encodeURIComponent(h || '') + '?tab=' + (el.dataset.network || 'followers'));
  });
  on(root, '[data-share]', 'click', () => {
    const h = isPublic ? decodeURIComponent(ctx.params.get('handle') || '') : (statsData(myUq()) || {}).pseudo || myUq();
    void shareProfile(h);
  });
  qs('[data-monetise]', root)?.addEventListener('click', () => toast('Monétisation UQ Plays · bientôt disponible'));
  qs('[data-trust]', root)?.addEventListener('click', () => qs('#trust', root)?.classList.toggle('open'));
  qs('[data-shops]', root)?.addEventListener('click', () => go('/shops'));
  on(root, '[data-shop]', 'click', (el) => go('/b/' + el.dataset.shop));
  on(root, '[data-open]', 'click', (el) => go('/listing/' + el.dataset.open));
  on(root, '[data-me]', 'click', (el) => go('/me/' + el.dataset.me));

  if (isPublic) {
    const name = decodeURIComponent(ctx.params.get('handle') || '');
    /* Follow réel : /api/follow/{uq} — l'état initial vient de
     * vous_suivez_deja / demande_envoyee_* dans /api/profile/stats. */
    const st = statsData(name);
    const suivi = !!(st && st.vous_suivez_deja);
    const envoye = !!(st && st.demande_envoyee_par_moi);

    qs('[data-follow]', root)?.addEventListener('click', async (e) => {
      if (envoye) { toast('Demande déjà envoyée — en attente de réponse'); return; }
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        if (suivi) { await followRemove(name); } else { await followAdd(name); }
        await loadStats(name, true);
        window.__uqRender?.();
        toast(suivi ? 'Retiré de ton réseau' : 'Ajouté à ton réseau');
      } catch (err) {
        btn.disabled = false;
        toast(err && err.message ? err.message : 'Action impossible');
      }
    });
    /* Accepter une demande d'ami reçue = followAdd ; refuser = followRemove. */
    qs('[data-accept]', root)?.addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      try {
        await followAdd(name);
        await loadStats(name, true);
        window.__uqRender?.();
        toast('Demande acceptée');
      } catch (err) {
        e.currentTarget.disabled = false;
        toast(err && err.message ? err.message : 'Action impossible');
      }
    });
    qs('[data-refuse]', root)?.addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      try {
        await followRemove(name);
        await loadStats(name, true);
        window.__uqRender?.();
        toast('Demande refusée');
      } catch (err) {
        e.currentTarget.disabled = false;
        toast(err && err.message ? err.message : 'Action impossible');
      }
    });
    /* Noter le membre : feuille 5 étoiles → POST /api/profile/{uq}/note. */
    qs('[data-note]', root)?.addEventListener('click', () => {
      const starsHtml = [1, 2, 3, 4, 5].map((n) =>
        '<button class="tbtn" data-star="' + n + '" style="font-size:26px" aria-label="' + n + ' étoile' + (n > 1 ? 's' : '') + '">★</button>').join('');
      const { card } = sheet({
        title: 'Noter ' + name,
        lead: 'Ta note est publique et compte dans sa réputation.',
        body: '<div style="display:flex;gap:8px;justify-content:center">' + starsHtml + '</div>'
      });
      card.addEventListener('click', async (ev) => {
        const star = ev.target.closest('[data-star]');
        if (!star) return;
        const n = Number(star.dataset.star);
        try {
          await profileNote(name, n);
          await loadStats(name, true);
          window.__uqRender?.();
          toast('Note envoyée : ' + n + '/5');
        } catch (err) {
          toast(err && err.message ? err.message : 'Note impossible');
        }
      });
    });
    qs('[data-msg]', root)?.addEventListener('click', () =>
      go('/chat/' + encodeURIComponent(name)));
  }
}

