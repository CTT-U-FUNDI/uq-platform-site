/* UQMail — messagerie façon Gmail, branchee sur le vrai backend.
 * Lecture : GET /api/mail/boite/{uq}/{dossier} + /message/{uq}/{id}.
 * Envoi UQ : POST /api/mail/send avec la session JWT (le serveur prend
 * l'expéditeur dans le jeton). L'adresse lue est l'identité UQ du compte
 * (prenom@zando.uq / @ufundi.uq), jamais une adresse inventee. */
import { icon, esc, on, qs, qsa } from '../core/dom.js?v=4';
import { go, back } from '../core/router.js';
import { toast, toastErreur, toastSaisie, closeAll } from '../ui/kit.js';
import { hasSession } from '../core/api.js?v=10';

const FOLDERS = [
  ['inbox', 'Boîte de réception', 'inbox'],
  ['sent', 'Messages envoyés', 'send'],
  ['drafts', 'Brouillons', 'file'],
  ['spam', 'Spam', 'shield'],
];

function myUq() {
  return (localStorage.getItem('uq_number') || '').trim();
}

function myAddress() {
  return (localStorage.getItem('uq_email') || '').trim().toLowerCase();
}

/* ---------- fetch backend (meme moteur que l'app) ---------- */
async function apiMail(path, opts = {}) {
  const { get, post } = await import('../core/api.js?v=10');
  if ((opts.method || 'GET').toUpperCase() === 'POST') return post(path, opts.body || {});
  return get(path);
}

const BOX = { folder: 'inbox', messages: [], nonLus: 0, loaded: false, loading: false, error: '' };
const MSG = { id: null, data: null, loading: false };
let SEARCH = '';

async function loadBox(force = false, folder) {
  const uq = myUq();
  if (!uq || !hasSession()) return;
  const f = folder || BOX.folder;
  if (BOX.loading || (BOX.loaded && !force && f === BOX.folder)) return;
  BOX.folder = f;
  BOX.loading = true;
  BOX.error = '';
  try {
    const d = await apiMail('/api/mail/boite/' + encodeURIComponent(uq) + '/' + encodeURIComponent(f));
    BOX.messages = (d && d.messages) || [];
    BOX.nonLus = Number((d && d.non_lus) || 0);
    BOX.loaded = true;
  } catch (e) {
    BOX.error = (e && e.message) || 'Boîte injoignable';
    BOX.loaded = false;
  } finally {
    BOX.loading = false;
  }
}

async function loadMessage(id) {
  const uq = myUq();
  MSG.id = id;
  MSG.loading = true;
  MSG.data = null;
  try {
    const d = await apiMail('/api/mail/message/' + encodeURIComponent(uq) + '/' + encodeURIComponent(id));
    MSG.data = (d && d.message) || null;
  } catch (e) {
    MSG.data = null;
    MSG.error = (e && e.message) || 'Message injoignable';
  } finally {
    MSG.loading = false;
  }
}

/* ---------- helpers affichage ---------- */
function initiales(addr) {
  const s = String(addr || '?').trim();
  const name = s.includes('@') ? s.split('@')[0] : s;
  return name.slice(0, 2).toUpperCase() || '?';
}

const AVA_COLORS = ['#7c3aed', '#2563eb', '#059669', '#d97706', '#dc2626', '#0891b2', '#db2777'];
function avaColor(addr) {
  const s = String(addr || '');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return AVA_COLORS[Math.abs(h) % AVA_COLORS.length];
}

function fmtDate(ts) {
  const n = Number(ts);
  if (!n) return '';
  const d = new Date(n < 1e12 ? n * 1000 : n);
  if (isNaN(d)) return '';
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const diff = now - d;
  if (diff < 7 * 86400e3) return d.toLocaleDateString('fr-FR', { weekday: 'short' });
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}

function peerOf(m) {
  return BOX.folder === 'sent' || BOX.folder === 'drafts' ? (m.to_addr || m.to || '') : (m.from_addr || m.from || '');
}

function filtered() {
  const q = SEARCH.trim().toLowerCase();
  if (!q) return BOX.messages;
  return BOX.messages.filter((m) =>
    [m.from_addr, m.from_name, m.to_addr, m.subject, m.apercu].join(' ').toLowerCase().includes(q));
}

function rows() {
  const list = filtered();
  if (!list.length) {
    if (BOX.loading && !BOX.loaded) return '<div class="empty">Chargement de la boîte…</div>';
    return '<div class="empty"><span class="e">📬</span>' +
      (SEARCH ? 'Aucun résultat pour « ' + esc(SEARCH) + ' ».' : 'Aucun message dans ce dossier pour le moment.') +
      (BOX.error ? '<div class="tiny" style="margin-top:6px">' + esc(BOX.error) + '</div>' : '') +
    '</div>';
  }
  return list.map((m) => {
    const peer = peerOf(m);
    const unread = !m.is_read;
    return '<button class="mailrow' + (unread ? ' unread' : '') + '" data-msg="' + esc(m.id) + '">' +
      '<span class="mailava" style="background:' + avaColor(peer) + '">' + esc(initiales(peer)) + '</span>' +
      '<span class="mailtxt">' +
        '<span class="mailhead"><b class="mailfrom">' + esc(m.from_name || peer || 'Expéditeur') + '</b>' +
        '<span class="maildate">' + esc(fmtDate(m.date)) + '</span></span>' +
        '<span class="mailsubj">' + esc(m.subject || '(sans objet)') + '</span>' +
        '<span class="mailprev">' + esc(m.apercu || '') + '</span>' +
      '</span>' +
      (unread ? '<span class="maildot" aria-label="Non lu"></span>' : '') +
    '</button>';
  }).join('');
}

/* ---------- écran liste ---------- */
export function render(ctx) {
  const folder = (ctx && ctx.params && ctx.params.get('dossier')) || BOX.folder;
  if (folder !== BOX.folder) { BOX.folder = folder; BOX.loaded = false; }
  if (!BOX.loaded && !BOX.loading) {
    void loadBox(false, BOX.folder).then(() => window.__uqRender?.());
  }
  const addr = myAddress();
  const labelMoi = addr || 'ton adresse UQ';
  const folderTabs = FOLDERS.map(([id, label, ic]) =>
    '<button class="chip' + (BOX.folder === id ? ' on' : '') + '" data-folder="' + id + '">' +
      icon(ic === 'inbox' ? 'mail' : ic) + ' ' + esc(label) +
      (id === 'inbox' && BOX.nonLus ? ' (' + BOX.nonLus + ')' : '') +
    '</button>').join('');

  return '<div class="screen mail-screen">' +
    '<div class="shead">' +
      '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
      '<h1>UQMail</h1>' +
      '<button class="iconbtn" data-refresh aria-label="Actualiser">' + icon('refresh') + '</button>' +
    '</div>' +

    '<div class="mail-idcard">' +
      '<span class="mailava big" style="background:#7c3aed">' + esc(initiales(addr)) + '</span>' +
      '<span class="mail-idtxt"><b>' + esc(labelMoi) + '</b>' +
      '<span class="tiny">ton adresse UQ — envoie et reçois ici</span></span>' +
      '<button class="btn sm" data-compose>' + icon('plus') + ' Nouveau</button>' +
    '</div>' +

    '<div class="mail-search">' +
      '<div class="search mail-searchbox">' + icon('search') +
        '<input id="uqmail-q" type="search" placeholder="Rechercher dans UQMail" value="' + esc(SEARCH) + '" autocomplete="off"/>' +
      '</div>' +
    '</div>' +

    '<nav class="chips mail-folders" aria-label="Dossiers">' + folderTabs + '</nav>' +

    (BOX.error && BOX.loaded === false
      ? '<div class="card"><p class="small">La boîte est injoignable pour le moment.</p>' +
        '<p class="tiny" style="margin-top:4px">' + esc(BOX.error) + '</p>' +
        '<button class="btn sm ghost" data-refresh style="margin-top:8px">Réessayer</button></div>'
      : '<div id="maillist">' + rows() + '</div>') +

    '<button class="mail-fab" data-compose aria-label="Nouveau message">' + icon('plus') + '</button>' +
  '</div>';
}

/* ---------- écran message ---------- */
export function renderMessage(ctx) {
  const id = (ctx && ctx.params && (ctx.params.get('id') || ctx.params.get('msg'))) || '';
  if (String(MSG.id) !== String(id) || (!MSG.data && !MSG.loading)) {
    void loadMessage(id).then(() => window.__uqRender?.());
  }
  if (!MSG.data) {
    return '<div class="screen"><div class="shead">' +
      '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button><h1>Message</h1><div style="width:34px"></div></div>' +
      '<div class="empty">' + (MSG.loading ? 'Chargement du message…' : 'Message introuvable.') + '</div></div>';
  }
  const m = MSG.data;
  const body = esc(m.body_text || '').replace(/\n/g, '<br/>');
  return '<div class="screen mail-screen">' +
    '<div class="shead">' +
      '<button class="iconbtn" data-back aria-label="Retour">' + icon('back') + '</button>' +
      '<h1 style="font-size:15px">Message</h1>' +
      '<button class="iconbtn" data-refresh aria-label="Actualiser">' + icon('refresh') + '</button>' +
    '</div>' +
    '<article class="mail-open card">' +
      '<h2 class="mail-opensubj">' + esc(m.subject || '(sans objet)') + '</h2>' +
      '<div class="mail-openhead">' +
        '<span class="mailava" style="background:' + avaColor(m.from_addr) + '">' + esc(initiales(m.from_addr)) + '</span>' +
        '<span class="mailtxt">' +
          '<b>' + esc(m.from_name || m.from_addr || 'Expéditeur') + '</b>' +
          '<span class="tiny">à ' + esc(m.to_addr || '') + ' · ' + esc(fmtDate(m.date)) + '</span>' +
        '</span>' +
      '</div>' +
      '<div class="mail-body">' + body + '</div>' +
      '<div class="mail-openacts">' +
        '<button class="btn sm" data-reply>' + icon('back') + ' Répondre</button>' +
        '<button class="btn sm ghost" data-forward>' + icon('share') + ' Transférer</button>' +
        '<button class="btn sm ghost" data-copyfrom>Copier l’adresse</button>' +
      '</div>' +
    '</article>' +
  '</div>';
}

/* ---------- composition ---------- */
function composeSheet(prefill = {}) {
  const layer = document.querySelector('#layer');
  if (!layer) return;
  const to = prefill.to || '';
  const subject = prefill.subject || '';
  const body = prefill.body || '';
  layer.innerHTML =
    '<div class="scrim"><div class="sheet mail-compose" role="dialog" aria-modal="true">' +
      '<div class="shead2"><h2>Nouveau message</h2>' +
      '<button class="x" data-close aria-label="Fermer">' + icon('close') + '</button></div>' +
      '<p class="slead">De : <b>' + esc(myAddress() || 'ton adresse UQ') + '</b></p>' +
      '<div class="sbody">' +
        '<div class="fld"><label for="uqmail-to">À</label>' +
          '<input class="inp" id="uqmail-to" type="email" placeholder="prenom@zando.uq" value="' + esc(to) + '" autocomplete="off"/></div>' +
        '<div class="fld"><label for="uqmail-subject">Objet</label>' +
          '<input class="inp" id="uqmail-subject" type="text" placeholder="(sans objet)" value="' + esc(subject) + '" autocomplete="off"/></div>' +
        '<div class="fld"><label for="uqmail-body">Message</label>' +
          '<textarea class="inp" id="uqmail-body" rows="7" placeholder="Écris ton message…" style="resize:vertical">' + esc(body) + '</textarea></div>' +
        '<p class="tiny" id="uqmail-hint">Adresse UQ interne (@zando.uq / @ufundi.uq) : livraison directe dans UQMail.</p>' +
        '<div style="display:flex;gap:8px;margin-top:12px">' +
          '<button class="btn ghost" data-close style="flex:1">Annuler</button>' +
          '<button class="btn" id="uqmail-send" style="flex:1">' + icon('send') + ' Envoyer</button>' +
        '</div>' +
      '</div>' +
    '</div></div>';
  const scrim = layer.firstElementChild;
  const card = scrim.firstElementChild;
  const close = () => { layer.innerHTML = ''; };
  scrim.addEventListener('click', (e) => { if (e.target === scrim) close(); });
  card.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  qs('#uqmail-to', card)?.focus();

  qs('#uqmail-send', card)?.addEventListener('click', async () => {
    const toV = (qs('#uqmail-to', card)?.value || '').trim().toLowerCase();
    const subjV = (qs('#uqmail-subject', card)?.value || '').trim();
    const bodyV = (qs('#uqmail-body', card)?.value || '').trim();
    if (!toV) { toastSaisie('Adresse manquante', 'Tu n’as pas écrit l’adresse du destinataire.', 'Écris une adresse UQ, par exemple nom@zando.uq.'); return; }
    const btn = qs('#uqmail-send', card);
    if (btn) { btn.disabled = true; btn.textContent = 'Envoi…'; }
    try {
      const uq = myUq();
      await apiMail('/api/mail/send', { method: 'POST', body: { uq, to: toV, subject: subjV, body: bodyV } });
      close();
      toast('Message envoyé à ' + toV);
      BOX.loaded = false;
      window.__uqRender?.();
    } catch (e) {
      if (btn) { btn.disabled = false; btn.innerHTML = icon('send') + ' Envoyer'; }
      toastErreur(e, 'Ton message n’a pas été envoyé.');
    }
  });
}

/* ---------- montage ---------- */
export function mountMessage(root) { mount(root); }

export function mount(root) {
  const q = qs('#uqmail-q', root);
  if (q) {
    q.addEventListener('input', () => {
      SEARCH = q.value;
      const list = qs('#maillist', root);
      if (list) list.innerHTML = rows();
    });
  }
  qs('[data-back]', root)?.addEventListener('click', () => back());
  qs('[data-refresh]', root)?.addEventListener('click', async () => {
    BOX.loaded = false;
    await loadBox(true, BOX.folder);
    window.__uqRender?.();
  });
  on(root, '[data-folder]', 'click', (el) => {
    BOX.folder = el.dataset.folder;
    BOX.loaded = false;
    go('/mail?dossier=' + encodeURIComponent(BOX.folder));
  });
  on(root, '[data-msg]', 'click', (el) => {
    go('/mail/message/' + encodeURIComponent(el.dataset.msg));
  });
  on(root, '[data-compose]', 'click', () => composeSheet());
  on(root, '[data-reply]', 'click', () => {
    const m = MSG.data;
    if (!m) return;
    composeSheet({
      to: m.from_addr || '',
      subject: 'Re: ' + (m.subject || ''),
      body: '\n\n—\n' + (m.body_text || '').slice(0, 800),
    });
  });
  on(root, '[data-forward]', 'click', () => {
    const m = MSG.data;
    if (!m) return;
    composeSheet({
      to: '',
      subject: 'Fwd: ' + (m.subject || ''),
      body: '\n\n— Message transféré —\nDe : ' + (m.from_addr || '') + '\n' + (m.body_text || ''),
    });
  });
  on(root, '[data-copyfrom]', 'click', async () => {
    const m = MSG.data;
    if (!m) return;
    try { await navigator.clipboard.writeText(m.from_addr || ''); toast('Adresse copiée'); }
    catch { toast('Copie impossible sur cet appareil'); }
  });
}
