import { profilePublic, followAdd, followRemove, chatV2Directory, chatV2Invite, networkRequest, chatReport, zandoShopItems, p2pOffers } from '../core/api.js?v=9';
import { profileGet, profileSave } from '../core/store.js?v=2';
import { icon, esc, qs, usd } from '../core/dom.js?v=3';
import { go, back } from '../core/router.js';
import { toast, askPin } from '../ui/kit.js';

/* ==================== PROFIL PUBLIC (/u/{handle}) ====================
 * Affiche le vrai profil public backend : /api/profile/stats/{uq}
 * (pseudo, nom, avatar, cover, champs publics, stats, score, KYC).
 * Le handle peut etre un numero UQ ou un pseudo public. */

let cache = {};

function fmt(n) {
  const v = Number(n || 0);
  if (v >= 1000) return (v / 1000).toFixed(1).replace('.0', '') + 'k';
  return String(v);
}

/* Pastilles de reputation SERREES (petites bulles) + a droite :
 * icone confiance (score) et (i) → menu contextuel (signaler, UQ...).
 * Tap sur les bulles = detail ; tap sur (i) = menu d'actions. */
const REP_COLORS = { vert: '#22c55e', blanc: '#e5e7eb', orange: '#f97316', rouge: '#ef4444', noir: '#111827' };
const REP_NOMS = { vert: 'Vert', blanc: 'Blanc', orange: 'Orange', rouge: 'Rouge', noir: 'Noir' };
const REP_DESC = {
  vert: 'Bonnes actions récentes',
  blanc: 'Mémoire — ne s’efface jamais',
  orange: 'En cours de vérification',
  rouge: 'Problème confirmé',
  noir: 'Histoire permanente',
};
function repHtml(rep, score, peer, counters) {
  if (!rep) return '';
  const items = Object.keys(REP_COLORS)
    .map((k) => ({ k, n: Number(rep[k] || 0) }));
  /* Points minuscules + compteurs au-dessus ; tout tient sur UNE
   * ligne : couleurs, puis bouclier confiance et (i) colles a droite. */
  const bulles = items.map((x) =>
    '<span class="repb" data-rep style="position:relative;display:inline-flex;flex-direction:column;' +
    'align-items:center;gap:1px;padding:2px 3px;cursor:pointer;' + (x.n ? '' : 'opacity:.45') + '" ' +
    'title="' + REP_NOMS[x.k] + ' — ' + REP_DESC[x.k] + ' : ' + x.n + '">' +
    '<span style="font-size:8px;line-height:1;color:#fff;font-weight:700">' + (x.n ? fmt(x.n) : '') + '</span>' +
    '<span style="width:7px;height:7px;border-radius:50%;background:' + REP_COLORS[x.k] + ';display:block"></span>' +
    '</span>').join('');
  /* Compteurs publics juste en dessous (style TikTok) : likes,
   * vues et reseau — les chiffres vivants du profil. */
  const cnt = counters || {};
  const compteur = (icone, val, label) =>
    '<span style="display:inline-flex;flex-direction:column;align-items:center;gap:1px;min-width:44px">' +
    '<b style="font-size:13px;color:#fff;line-height:1">' + esc(String(val)) + '</b>' +
    '<span class="tiny" style="font-size:9px;opacity:.6;display:inline-flex;align-items:center;gap:2px">' +
    icone + esc(label) + '</span></span>';
  const compteurs = (cnt.likes != null || cnt.vues != null || cnt.lien != null)
    ? '<div style="display:flex;justify-content:center;gap:18px;margin-top:6px">' +
      (cnt.likes != null ? compteur(icon('heart', 'ic13'), fmt(cnt.likes), 'J’aime') : '') +
      (cnt.vues != null ? compteur(icon('eye', 'ic13'), fmt(cnt.vues), 'Vues') : '') +
      (cnt.lien != null ? compteur(icon('users', 'ic13'), fmt(cnt.lien), 'Réseau') : '') +
      '</div>'
    : '';
  const conf = (score != null && score !== '')
    ? '<span data-rep role="button" title="Réputation & confiance — toucher pour le détail" ' +
      'style="display:inline-flex;align-items:center;gap:2px;padding:2px 6px;border-radius:999px;' +
      'background:rgba(124,58,237,.18);color:#c4b5fd;font-size:9px;cursor:pointer">' +
      icon('shield', 'ic13') + esc(score) + '</span>'
    : '';
  const infobtn =
    '<button class="iconbtn" data-infomenu="' + esc(peer || '') + '" aria-label="Informations et actions" ' +
    'title="Infos & signalement" style="width:20px;height:20px;flex:0 0 20px;font-size:10px;font-weight:700;' +
    'padding:0;color:var(--dim);border:1px solid var(--line2);border-radius:50%">i</button>';
  return '<div style="margin-top:8px">' +
    '<div style="display:flex;align-items:flex-end;justify-content:center;gap:6px;flex-wrap:wrap">' +
    bulles + conf + infobtn + '</div>' +
    compteurs +
    '</div>';
}
/* Menu contextuel (i) : actions sur le profil — signalement, UQ, reseau. */
const REP_MOTIFS = [
  ['spam', 'Spam'], ['frauduleux', 'Frauduleux'], ['illegal', 'Illégal'], ['hors_sujet', 'Hors sujet'],
];
function infoMenuHtml(peer, d) {
  const uq = peer || '';
  return '<div id="infomenu" style="position:fixed;inset:0;z-index:320;background:rgba(0,0,0,.5)">' +
    '<div style="position:absolute;top:14%;left:50%;transform:translateX(-50%);width:280px;' +
    'background:#14141c;border:1px solid var(--line2);border-radius:16px;padding:8px;box-shadow:0 16px 48px rgba(0,0,0,.6)">' +
    '<div class="tiny" style="padding:8px 10px 6px;opacity:.6">' + esc(d.pseudo || uq) + '</div>' +
    '<button class="menuitem" data-imenu="uq" style="width:100%;text-align:left;padding:10px 12px;border:0;background:none;color:#fff;font-size:13px;cursor:pointer;border-radius:10px">' +
      'Copier le numéro UQ</button>' +
    '<button class="menuitem" data-imenu="reseau" style="width:100%;text-align:left;padding:10px 12px;border:0;background:none;color:#fff;font-size:13px;cursor:pointer;border-radius:10px">' +
      'Ajouter au réseau (1 USD)</button>' +
    '<div style="border-top:1px solid var(--line2);margin:6px 4px"></div>' +
    '<button class="menuitem" data-imenu="signaler" style="width:100%;text-align:left;padding:10px 12px;border:0;background:none;color:#f87171;font-size:13px;cursor:pointer;border-radius:10px">' +
      '⚑ Signaler ce membre</button>' +
    '<button class="menuitem" data-imenu="close" style="width:100%;text-align:left;padding:10px 12px;border:0;background:none;color:var(--dim);font-size:13px;cursor:pointer;border-radius:10px;margin-top:4px">Fermer</button>' +
    '</div></div>';
}
/* Formulaire de signalement : motif + raisons OBLIGATOIRES. La copie
 * part vers la personne signalee (contestation possible) et vers la
 * moderation UQ — le backend distribue. */
const REP_MOTIFS_DETAIL = [
  ['spam', 'Spam', 'Publications, messages ou demandes répétés sans rapport avec les services UQ'],
  ['frauduleux', 'Frauduleux', 'Arnaque, fausse identité, paiement ou bien non reçu via UQ'],
  ['illegal', 'Illégal', 'Contenu ou activité contraire à la loi via les services UQ'],
  ['hors_sujet', 'Hors sujet', 'Abus des services UQ sans rapport avec la plateforme'],
];
/* Boutiques publiques du membre : P2P mobile-money (offres escrow)
 * et Zando (articles en vente). Overlay dedie — les donnees sont
 * publiques, la navigation vers l'annonce passe par /listing/. */
function boutiqueHtml(titre, inner) {
  return '<div id="boutique" style="position:fixed;inset:0;z-index:340;background:rgba(0,0,0,.6);' +
    'display:grid;place-items:center;padding:16px">' +
    '<div style="width:100%;max-width:440px;max-height:85vh;overflow:auto;background:#14141c;' +
    'border:1px solid var(--line2);border-radius:18px;padding:16px">' +
    '<div style="display:flex;align-items:center;margin-bottom:12px">' +
    '<b style="color:#fff;font-size:15px">' + esc(titre) + '</b>' +
    '<button class="iconbtn" id="boutclose" style="margin-left:auto;width:28px;height:28px">' +
    icon('close', 'ic16') + '</button></div>' + inner + '</div></div>';
}
async function openBoutique(kind, uq, pseudo) {
  document.getElementById('boutique')?.remove();
  const ov = document.createElement('div');
  ov.innerHTML = boutiqueHtml(kind === 'p2p' ? 'Boutique P2P — ' + (pseudo || uq) : 'Boutique Zando — ' + (pseudo || uq),
    '<div class="empty">Chargement…</div>');
  document.body.appendChild(ov.firstElementChild);
  const box = document.getElementById('boutique');
  box.querySelector('#boutclose').addEventListener('click', () => box.remove());
  box.addEventListener('click', (ev) => { if (ev.target === box) box.remove(); });
  const body = box.querySelector('div > div:last-child') || box;
  try {
    if (kind === 'p2p') {
      const d = await p2pOffers({});
      const offres = ((d && (d.offres || d.offers || d.items)) || [])
        .filter((o) => String(o.uq || '').toUpperCase() === String(uq).toUpperCase());
      body.innerHTML = offres.length
        ? offres.map((o) =>
          '<div style="display:flex;align-items:center;gap:10px;padding:10px;border:1px solid var(--line2);' +
          'border-radius:12px;margin-bottom:8px;background:rgba(255,255,255,.03)">' +
          '<span style="width:38px;height:38px;border-radius:50%;display:grid;place-items:center;flex:0 0 38px;' +
          (o.side === 'sell' ? 'background:rgba(34,197,94,.15);color:#4ade80' : 'background:rgba(59,130,246,.15);color:#60a5fa') + '">' +
          icon('p2p', 'ic18') + '</span>' +
          '<div style="flex:1;min-width:0"><b style="font-size:13px;color:#fff">' +
          (o.side === 'sell' ? 'Vend' : 'Achète') + ' ' + esc(o.currency || '') + '</b>' +
          '<div class="tiny">' + esc(o.operator || o.city || '') + ' · min ' + esc(String(o.min_amount_devise ?? o.min_amount ?? '—')) +
          ' · max ' + esc(String(o.max_amount_devise ?? o.max_amount ?? '—')) + '</div></div>' +
          '<b style="color:#fff;font-size:13px">' + esc(String(o.rate ?? '')) + '</b></div>').join('')
        : '<div class="empty">Aucune offre P2P ouverte pour le moment.</div>';
    } else {
      const d = await zandoShopItems(uq);
      const items = (d && d.items) || [];
      body.innerHTML = items.length
        ? '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' + items.map((it) =>
          '<button data-bitem="' + esc(it.id) + '" style="text-align:left;border:1px solid var(--line2);' +
          'border-radius:12px;background:rgba(255,255,255,.03);padding:10px;cursor:pointer;color:#fff">' +
          '<div style="font-size:12px;font-weight:700;min-height:32px">' + esc(it.title || it.name || 'Article') + '</div>' +
          '<div class="tiny" style="color:#c4b5fd">' + esc(usd(it.price)) + '</div></button>').join('') + '</div>'
        : '<div class="empty">Aucun article en vente pour le moment.</div>';
      body.querySelectorAll('[data-bitem]').forEach((b) => b.addEventListener('click', () => {
        box.remove();
        go('/listing/' + encodeURIComponent(b.dataset.bitem));
      }));
    }
  } catch (e) {
    body.innerHTML = '<div class="empty">' + esc(e && e.message ? e.message : 'Boutique indisponible') + '</div>';
  }
}
function openReportForm(uq, d) {
  document.getElementById('reportform')?.remove();
  const ov = document.createElement('div');
  ov.innerHTML =
    '<div id="reportform" style="position:fixed;inset:0;z-index:330;background:rgba(0,0,0,.6);display:grid;place-items:center;padding:16px">' +
    '<div style="width:100%;max-width:420px;max-height:88vh;overflow:auto;background:#14141c;' +
    'border:1px solid var(--line2);border-radius:18px;padding:18px">' +
    '<b style="color:#fff;font-size:15px">Signaler ' + esc(d.pseudo || d.name || uq) + '</b>' +
    '<div class="tiny" style="margin:4px 0 12px;opacity:.6">Votre signalement est transmis à la personne concernée ' +
    '(qui peut contester) et à la modération UQ.</div>' +
    '<div class="tiny" style="margin-bottom:6px;opacity:.7">MOTIF</div>' +
    REP_MOTIFS_DETAIL.map((m, i) =>
      '<label style="display:flex;gap:10px;align-items:flex-start;padding:9px 10px;margin-bottom:6px;' +
      'border:1px solid var(--line2);border-radius:12px;cursor:pointer;background:rgba(255,255,255,.03)">' +
      '<input type="radio" name="rptmotif" value="' + m[0] + '"' + (i === 0 ? ' checked' : '') +
      ' style="margin-top:3px">' +
      '<span><b style="font-size:13px;color:#fff">' + esc(m[1]) + '</b><br>' +
      '<span class="tiny" style="opacity:.65">' + esc(m[2]) + '</span></span></label>').join('') +
    '<div class="tiny" style="margin:12px 0 6px;opacity:.7">RAISONS DU SIGNALEMENT <span style="color:#f87171">*</span></div>' +
    '<textarea id="rptdesc" rows="4" maxlength="1000" placeholder="Expliquez les faits : dates, messages, transactions UQ concernées… (10 caractères minimum)" ' +
    'style="width:100%;box-sizing:border-box;background:rgba(255,255,255,.05);border:1px solid var(--line2);' +
    'border-radius:12px;color:#fff;padding:10px;font-size:13px;resize:vertical"></textarea>' +
    '<div class="tiny" id="rptchar" style="text-align:right;opacity:.5;margin-top:2px">0 / 10 min</div>' +
    '<div style="display:flex;gap:10px;margin-top:14px">' +
    '<button class="btn ghost" id="rptcancel" style="flex:1">Annuler</button>' +
    '<button class="btn" id="rptsend" style="flex:2">Envoyer le signalement</button>' +
    '</div></div></div>';
  document.body.appendChild(ov.firstElementChild);
  const form = document.getElementById('reportform');
  const desc = form.querySelector('#rptdesc');
  const char = form.querySelector('#rptchar');
  const send = form.querySelector('#rptsend');
  desc.addEventListener('input', () => {
    const n = desc.value.trim().length;
    char.textContent = n + ' / 10 min';
    char.style.color = n >= 10 ? '#4ade80' : '';
  });
  form.querySelector('#rptcancel').addEventListener('click', () => form.remove());
  form.addEventListener('click', (ev) => { if (ev.target === form) form.remove(); });
  send.addEventListener('click', async () => {
    const motif = (form.querySelector('input[name="rptmotif"]:checked') || {}).value || '';
    const texte = desc.value.trim();
    if (!motif) { toast('Choisissez un motif'); return; }
    if (texte.length < 10) { toast('Décrivez les raisons (10 caractères minimum)'); desc.focus(); return; }
    send.disabled = true;
    try {
      await chatReport({ cible_uq: uq, motif, description: texte });
      toast('Signalement envoyé — la personne et la modération UQ sont informées');
      form.remove();
    } catch (err) {
      toast(err && err.message ? err.message : 'Signalement impossible');
      send.disabled = false;
    }
  });
}
function repOverlay(rep, score, note, avis) {
  const rows = Object.keys(REP_COLORS).map((k) => {
    const n = Number((rep || {})[k] || 0);
    const total = Object.keys(REP_COLORS).reduce((s, c) => s + Number((rep || {})[c] || 0), 0) || 1;
    const pct = Math.round((n / total) * 100);
    return '<div style="display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid var(--line2)">' +
      '<span style="width:12px;height:12px;border-radius:50%;background:' + REP_COLORS[k] + ';flex:0 0 12px"></span>' +
      '<div style="flex:1;min-width:0"><b style="font-size:13px;color:#fff">' + REP_NOMS[k].toUpperCase() + '</b>' +
      '<span class="tiny" style="display:block;opacity:.6">' + esc(REP_DESC[k]) + '</span></div>' +
      '<b style="font-size:14px;color:#fff">' + fmt(n) + '</b>' +
      '<span class="tiny" style="width:70px;text-align:right;opacity:.6">' + pct + '%</span>' +
    '</div>';
  }).join('');
  return '<div id="repoverlay" style="position:fixed;inset:0;z-index:300;background:rgba(0,0,0,.6);' +
    'display:flex;align-items:center;justify-content:center;padding:20px">' +
    '<div style="width:100%;max-width:420px;max-height:85vh;overflow-y:auto;background:#14141c;' +
    'border:1px solid var(--line2);border-radius:18px;padding:18px">' +
    '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">' +
    '<b style="font-size:16px;color:#fff">Réputation</b>' +
    (score != null ? '<span class="tiny" style="padding:4px 10px;border-radius:999px;background:rgba(124,58,237,.2);color:#c4b5fd">Confiance ' + esc(score) + '/100</span>' : '') +
    '</div>' + rows +
    (note ? '<div class="tiny" style="margin-top:10px;text-align:center;opacity:.7">Note moyenne ' + esc(note) +
      (avis ? ' (' + fmt(avis) + ' avis)' : '') + '</div>' : '') +
    '</div></div>';
}

function field(label, value) {
  if (!value) return '';
  return '<div style="display:flex;gap:10px;padding:9px 0;border-bottom:1px solid var(--line2)">' +
    '<span class="tiny" style="width:110px;flex:0 0 110px;opacity:.6">' + esc(label) + '</span>' +
    '<b style="font-size:13px;color:#fff;font-weight:500">' + esc(value) + '</b></div>';
}

export function render(ctx) {
  const handle = ctx.params.get('handle') || '';
  return '<div class="screen">' +
    '<div class="shead tg-shead" style="gap:8px">' +
      '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
      '<h1 style="flex:1;margin:0;font-size:16px">Profil</h1>' +
    '</div>' +
    '<div id="upbody"><div class="empty">Chargement du profil…</div></div>' +
  '</div>';
}

export function mount(root, ctx) {
  qs('[data-back]', root)?.addEventListener('click', () => back('/chat'));
  const handle = ctx.params.get('handle') || '';
  const body = qs('#upbody', root);
  if (!body || !handle) return;

  const paint = (d, uqChat) => {
    const p = d.public_profile || {};
    const s = d.stats || {};
    const items = s.items || {};
    const badge = (d.score_confiance && d.score_confiance.badge) || '';
    const ring = d.couleur_anneau || '';
    const ringCss = /^#[0-9a-f]{3,8}$/i.test(ring) ? ring : '#7c3aed';
    /* Suivi (abonnes) reserve aux createurs ; les membres ordinaires
     * n'ont que le reseau = amitie privee. */
    const createur = !!d.est_createur;
    const reseau = s.total_reseaux || 0;
    const cover = d.cover_url
      ? '<img src="' + esc(d.cover_url) + '" alt="" style="width:100%;height:150px;object-fit:cover;display:block"/>'
      : '<div style="height:110px;background:linear-gradient(135deg,#1e1b4b,#0ea5e9)"></div>';

    body.innerHTML =
      cover +
      '<div style="padding:0 16px 20px">' +
        '<div style="display:flex;justify-content:center;margin-top:-52px;position:relative;z-index:2">' +
          '<span style="display:block;border-radius:50%;padding:4px;background:' + esc(ringCss) + ';box-shadow:0 4px 18px rgba(0,0,0,.5)">' +
            '<span style="position:relative;display:inline-grid;place-items:center;width:96px;height:96px;border-radius:50%;overflow:hidden">' +
              '<span class="av" style="grid-area:1/1;width:96px;height:96px;font-size:38px;background:linear-gradient(135deg,#7c3aed,#0ea5e9)">' + esc((d.pseudo || d.name || '?').slice(0, 1).toUpperCase()) + '</span>' +
              (d.avatar_url
                ? '<img src="' + esc(d.avatar_url) + '" alt="" onerror="this.remove()" style="grid-area:1/1;width:96px;height:96px;border-radius:50%;object-fit:cover;display:block"/>'
                : '') +
            '</span>' +
          '</span></div>' +
        '<div style="text-align:center;margin-top:10px">' +
          '<b style="font-size:18px;color:#fff;display:inline-flex;align-items:center;gap:6px">' +
            esc(d.name || d.pseudo || handle) +
            (s.kyc_verifie ? '<span class="verif" title="KYC vérifié">' + icon('check') + '</span>' : '') +
          '</b>' +
          '<div class="tiny" style="margin-top:2px;display:flex;align-items:center;justify-content:center;gap:6px;flex-wrap:wrap">' +
            (d.pseudo && d.pseudo !== (d.name || '') ? esc(d.pseudo) + (badge ? ' · ' : '') : '') +
            (badge ? esc(badge) : '') +
            /* Badge KYC : vert si verifie, gris sinon — visible des deux cotes. */
            '<span title="' + (s.kyc_verifie ? 'Identité vérifiée (KYC)' : 'Identité non vérifiée') + '" ' +
            'style="display:inline-flex;align-items:center;gap:3px;padding:1px 8px;border-radius:999px;font-size:9px;' +
            (s.kyc_verifie
              ? 'background:rgba(34,197,94,.15);color:#4ade80;border:1px solid rgba(34,197,94,.35)'
              : 'background:rgba(255,255,255,.05);color:var(--dim);border:1px solid var(--line2)') + '">' +
            icon('kyc', 'ic13') + (s.kyc_verifie ? 'KYC vérifié' : 'KYC non vérifié') + '</span>' +
          '</div>' +
          repHtml(s.reputation, d.score_confiance && d.score_confiance.total,
            uqChat || (/^UQ-/i.test(handle) ? handle : d.pseudo),
            {
              likes: items.likes,
              vues: items.vues,
              lien: createur ? s.total_abonnes : reseau,
            }) +
        '</div>' +
        '<div style="display:flex;gap:8px;justify-content:center;margin:14px 0;flex-wrap:wrap">' +
          '<span class="tiny" style="padding:5px 12px;border-radius:999px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1)">' + fmt(s.total_publications) + ' publications</span>' +
          (createur
            ? '<span class="tiny" style="padding:5px 12px;border-radius:999px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1)">' + fmt(s.total_abonnes) + ' abonnés</span>'
            : '<span class="tiny" style="padding:5px 12px;border-radius:999px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1)">' + fmt(reseau) + ' réseau</span>') +
          (s.note_moyenne ? '<span class="tiny" style="padding:5px 12px;border-radius:999px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1)">★ ' + esc(s.note_moyenne) + ' (' + fmt(s.nb_avis) + ')</span>' : '') +
          (s.ventes ? '<span class="tiny" style="padding:5px 12px;border-radius:999px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1)">' + fmt(s.ventes) + ' ventes</span>' : '') +
        '</div>' +
        '<div style="display:flex;gap:10px;margin-bottom:16px">' +
          (uqChat
            ? '<button class="btn" id="upchat" style="flex:1">' + icon('chat', 'ic18') + ' Discuter</button>'
            : '') +
          (uqChat
            ? '<button class="btn ghost" id="upinvite" style="flex:1">' + icon('mail', 'ic18') + ' Inviter</button>'
            : '') +
          (createur
            ? '<button class="btn ghost" id="upfollow" style="flex:1">' +
              (d.vous_suivez_deja ? 'Abonné ✓' : 'Suivre') + '</button>'
            : '<button class="btn ghost" id="upami" style="flex:1">' +
              (d.demande_envoyee_par_moi ? 'Demande envoyée…' : 'Demander en amitié') + '</button>') +
        '</div>' +
        '<div style="background:rgba(255,255,255,.04);border:1px solid var(--line2);border-radius:14px;padding:4px 14px">' +
          field('Description', p.description) +
          field('Ville', p.city) +
          field('Ville d’origine', p.origin_city) +
          field('Occupation', p.occupation) +
          field('Situation', p.marital_status) +
          (s.anciennete_jours != null
            ? field('Membre depuis', s.anciennete_jours + ' jour' + (s.anciennete_jours > 1 ? 's' : ''))
            : '') +
        '</div>' +
        /* Boutiques publiques en bas du profil : P2P mobile-money
         * (offres escrow) et Zando (articles en vente). */
        ((d.a_p2p || d.a_zando)
          ? '<div style="display:flex;gap:10px;margin-top:14px">' +
            (d.a_p2p
              ? '<button class="btn ghost" data-boutique="p2p" data-uboutiq="' + esc(uqChat || '') + '" ' +
                'style="flex:1;display:flex;align-items:center;justify-content:center;gap:8px">' +
                icon('p2p', 'ic18') + ' P2P Mobile</button>'
              : '') +
            (d.a_zando
              ? '<button class="btn ghost" data-boutique="zando" data-uboutiq="' + esc(uqChat || '') + '" ' +
                'style="flex:1;display:flex;align-items:center;justify-content:center;gap:8px">' +
                icon('bag', 'ic18') + ' Boutique Zando</button>'
              : '') +
            '</div>'
          : '') +
      '</div>';

    qs('#upchat', root)?.addEventListener('click', () => go('/chat/' + encodeURIComponent(uqChat)));
    /* « Inviter » : envoie une invitation chat — elle arrive dans les
     * notifications du membre (accepter/refuser) avant toute discussion. */
    qs('#upinvite', root)?.addEventListener('click', async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      try {
        const r = await chatV2Invite({ to: uqChat });
        toast(r && r.deja_lie ? 'Vous pouvez déjà discuter' : 'Invitation envoyée');
      } catch (err) {
        toast(err && err.message ? err.message : 'Invitation impossible');
      } finally { b.disabled = false; }
    });
    /* « Demander en amitie » : PIN requis (1 USD gele 12 h, rembourse
     * si refuse/expire). L'amitie reste privee — jamais affichee sur
     * le profil public. */
    qs('#upami', root)?.addEventListener('click', async (e) => {
      const b = e.currentTarget;
      if (d.demande_envoyee_par_moi) { toast('Demande déjà envoyée'); return; }
      let pinOk = false;
      const pin = await askPin({
        title: 'Demande d’amitié',
        lead: 'Code PIN pour envoyer la demande d’amitié.',
      verify: async (p) => { try { await networkRequest({ destinataire: uqChat || handle, pin: p }); pinOk = true; return true; } catch { return false; } },
      });
      if (!pin || !pinOk) return;
      b.disabled = true;
      try {
        d.demande_envoyee_par_moi = true;
        d.demande_envoyee_par_moi = true;
        b.textContent = 'Demande envoyée…';
        toast('Demande d’amitié envoyée');
      } catch (err) {
        toast(err && err.message ? err.message : 'Demande impossible');
      } finally { b.disabled = false; }
    });
    /* Pastilles reputation → overlay detaille (5 couleurs + %). */
    root.querySelectorAll('[data-rep]').forEach((el) => el.addEventListener('click', () => {
      document.getElementById('repoverlay')?.remove();
      const ov = document.createElement('div');
      ov.innerHTML = repOverlay(s.reputation, d.score_confiance && d.score_confiance.total,
        s.note_moyenne, s.nb_avis);
      const el2 = ov.firstElementChild;
      el2.addEventListener('click', (ev) => { if (ev.target === el2) el2.remove(); });
      document.body.appendChild(el2);
    }));
    /* Bouton (i) → menu contextuel : copier UQ / reseau / signalement. */
    qs('[data-infomenu]', root)?.addEventListener('click', () => {
      document.getElementById('infomenu')?.remove();
      const ov = document.createElement('div');
      ov.innerHTML = infoMenuHtml(uqChat || (/^UQ-/i.test(handle) ? handle : d.pseudo), d);
      const el = ov.firstElementChild;
      el.addEventListener('click', (ev) => { if (ev.target === el) el.remove(); });
      document.body.appendChild(el);
      el.querySelectorAll('[data-imenu="uq"]').forEach((b) => b.addEventListener('click', () => {
        const uq = uqChat || (/^UQ-/i.test(handle) ? handle : d.pseudo) || '';
        navigator.clipboard && navigator.clipboard.writeText(uq).then(() => toast('Numéro UQ copié'));
        el.remove();
      }));
      el.querySelectorAll('[data-imenu="reseau"]').forEach((b) => b.addEventListener('click', async () => {
        el.remove();
        let pinOk = false;
        const pin = await askPin({
          title: 'Ajout au réseau',
          lead: 'Code PIN pour l’ajout au réseau (1 USD).',
          verify: async (p) => { try { await networkRequest({ destinataire: uqChat || handle, pin: p }); pinOk = true; return true; } catch { return false; } },
        });
        if (!pin || !pinOk) return;
        try {
          toast('Demande d’amitié envoyée — le réseau s’ajoute à l’acceptation');
        } catch (err) { toast(err && err.message ? err.message : 'Ajout impossible'); }
      }));
      el.querySelectorAll('[data-imenu="close"]').forEach((b) => b.addEventListener('click', () => el.remove()));
      el.querySelectorAll('[data-imenu="signaler"]').forEach((b) => b.addEventListener('click', () => {
        el.remove();
        openReportForm(uqChat || (/^UQ-/i.test(handle) ? handle : d.pseudo) || '', d);
      }));
    });
    /* Boutiques : P2P mobile-money et Zando de ce membre. */
    root.querySelectorAll('[data-boutique]').forEach((b) => b.addEventListener('click', () => {
      openBoutique(b.dataset.boutique, b.dataset.uboutiq || uqChat || handle, d.pseudo || d.name);
    }));
    qs('#upfollow', root)?.addEventListener('click', async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      try {
        if (d.vous_suivez_deja) {
          await followRemove(handle);
          d.vous_suivez_deja = false;
          b.textContent = 'Suivre';
        } else {
          await followAdd(handle);
          d.vous_suivez_deja = true;
          b.textContent = 'Abonné ✓';
        }
        if (d.stats) d.stats.total_abonnes = (d.stats.total_abonnes || 0) + (d.vous_suivez_deja ? 1 : -1);
      } catch (err) {
        toast(err && err.message ? err.message : 'Action impossible');
      } finally { b.disabled = false; }
    });
  };

  /* Profil deja connu localement (contact/ami) : affichage instantane
   * depuis le miroir, puis le serveur rafraichit les donnees. */
  const cached = profileGet(handle);
  if (cached) {
    paint({
      pseudo: cached.pseudo || cached.uq_pseudo,
      name: cached.name,
      avatar_url: cached.photo,
      public_profile: cached.public || {},
      stats: cached.stats || {},
      vous_suivez_deja: !!cached.following,
      est_createur: !!cached.createur,
      a_zando: !!cached.zando,
      a_p2p: !!cached.p2p,
      demande_envoyee_par_moi: !!cached.demande_envoyee,
    }, cached.uq || null);
  }

  (async () => {
    try {
      const d = await profilePublic(handle);
      if (!d || d.status !== 'success') throw new Error((d && d.message) || 'Profil introuvable');
      /* « Discuter » a besoin du numero UQ : si le handle est un pseudo,
       * on le resout via l'annuaire chat. */
      let uqChat = /^UQ-/i.test(handle) ? handle : null;
      if (!uqChat && d.pseudo) {
        try {
          const dir = await chatV2Directory(d.pseudo);
          const hit = ((dir && dir.membres) || []).find((m) =>
            (m.display || m.pseudo || '').toLowerCase() === String(d.pseudo).toLowerCase());
          uqChat = hit && hit.uq;
        } catch {}
      }
      cache[handle] = d;
      /* Miroir local : le profil public est conserve sur l'appareil
       * (amis = sync locale) ; le serveur reste la source de verite. */
      profileSave(uqChat || (/^UQ-/i.test(handle) ? handle : d.pseudo) || handle, {
        pseudo: d.pseudo, name: d.name, photo: d.avatar_url,
        public: d.public_profile || null, stats: d.stats || null,
        following: !!d.vous_suivez_deja,
        createur: !!d.est_createur,
        zando: !!d.a_zando,
        p2p: !!d.a_p2p,
        demande_envoyee: !!d.demande_envoyee_par_moi,
      });
      paint(d, uqChat);
    } catch (e) {
      body.innerHTML = '<div class="empty">' + esc(e && e.message ? e.message : 'Profil introuvable') + '</div>';
    }
  })();
}
