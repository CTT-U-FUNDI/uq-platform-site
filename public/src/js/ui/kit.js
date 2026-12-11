import { icon, qs } from '../core/dom.js?v=3';

const layer = () => qs('#layer');
let pop = null;
let popAnchor = null;

export function closePop() {
  if (pop) pop.remove();
  if (popAnchor) popAnchor.classList.remove('open');
  pop = null;
  popAnchor = null;
}

export function closeModal() {
  const l = layer();
  if (l) l.innerHTML = '';
}

export function closeAll() {
  closePop();
  closeModal();
}

/* ---------- modale centrée, fond flouté ---------- */
export function modal(html, opts = {}) {
  const l = layer();
  l.innerHTML = '<div class="scrim"><div class="sheet" role="dialog" aria-modal="true">' + html + '</div></div>';
  const scrim = l.firstElementChild;
  const card = scrim.firstElementChild;

  scrim.addEventListener('click', (e) => { if (e.target === scrim) close(); });
  qs('.x', card)?.addEventListener('click', close);
  card.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) close();
  });

  function close() {
    l.innerHTML = '';
    opts.onClose?.();
  }
  opts.mount?.(card, close);
  return { close, card };
}

export function sheet({ title, lead = '', body = '', actions = '', wide = false }, opts = {}) {
  return modal(
    '<div class="shead2"><h2>' + title + '</h2>' +
    '<button class="x" aria-label="Fermer">' + icon('close') + '</button></div>' +
    (lead ? '<p class="slead">' + lead + '</p>' : '') +
    '<div class="sbody">' + body + '</div>' +
    (actions ? '<div style="margin-top:14px">' + actions + '</div>' : ''),
    opts
  );
}

/* ---------- popover ancré (verre transparent) ---------- */
export function popover(anchor, html, opts = {}) {
  if (pop && popAnchor === anchor) { closePop(); return null; }
  closePop();
  const el = document.createElement('div');
  el.className = 'pop';
  el.innerHTML = html;
  document.body.appendChild(el);

  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const left = Math.max(8, Math.min(r.left, vw - w - 8));
  let top = r.bottom + 8;
  if (top + h > vh - 10) top = Math.max(10, r.top - h - 8);
  el.style.left = left + 'px';
  el.style.top = top + 'px';

  pop = el;
  popAnchor = anchor;
  anchor.classList.add('open');

  const closeIfOutside = (e) => {
    if (!el.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) closePop();
  };
  setTimeout(() => document.addEventListener('pointerdown', closeIfOutside, { once: false }), 0);
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) closePop();
  });
  el._cleanup = () => document.removeEventListener('pointerdown', closeIfOutside);
  opts.mount?.(el);
  return el;
}

/* ---------- toasts ---------- */
export function toast(msg, ms = 2400) {
  const box = qs('#toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    el.style.transition = '.25s';
    setTimeout(() => el.remove(), 260);
  }, ms);
}

/* ---------- confirmation ---------- */
export function confirmDialog({ title, text, ok = 'Confirmer', danger = false }) {
  return new Promise((resolve) => {
    const m = sheet({
      title,
      lead: text,
      actions:
        '<div style="display:flex;gap:8px">' +
        '<button class="btn ghost" data-no style="flex:1">Annuler</button>' +
        '<button class="btn" data-yes style="flex:1;' + (danger ? 'background:linear-gradient(135deg,#dc2626,#b91c1c)' : '') + '">' + ok + '</button></div>'
    });
    m.card.querySelector('[data-no]').addEventListener('click', () => { m.close(); resolve(false); });
    m.card.querySelector('[data-yes]').addEventListener('click', () => { m.close(); resolve(true); });
  });
}

/* ---------- règle de navigation interne ---------- */
export function bindBack(root, fn) {
  qs('[data-back]', root)?.addEventListener('click', fn);
}

/* ---------- erreurs lisibles : titre + explication + action ----------
 * Même règle que le React (lib/messagesErreur.ts) : jamais le texte
 * technique du navigateur. On lit le statut HTTP si présent. */
export function classerErreurSim(e, fallback = 'Cette action n’a pas abouti.') {
  const st = (e && (e.status ?? (e.response && e.response.status))) || 0;
  const msg = String((e && (e.message || (e.response && e.response.data && (e.response.data.message || e.response.data.error)))) || '');
  const bas = msg.toLowerCase();
  if (st >= 500) return { titre: 'Serveur momentanément indisponible', texte: 'Le serveur UQ ne répond pas bien en ce moment. Ce n’est pas un problème de ta saisie.', action: 'Réessaie dans quelques minutes.' };
  if (!st || /network error|failed to fetch|load failed|injoignable|hors ligne|hors-ligne/.test(bas)) return { titre: 'Connexion impossible', texte: 'Ton téléphone n’a pas pu joindre le serveur UQ.', action: 'Vérifie tes données mobiles ou ton Wi-Fi, puis réessaie.' };
  if (/timeout|délai dépassé|delai depasse/.test(bas)) return { titre: 'Le serveur met du temps à répondre', texte: 'Le serveur UQ est peut-être en train de démarrer.', action: 'Attends un instant, puis réessaie.' };
  if (st === 429 || /trop de tentative/.test(bas)) return { titre: 'Trop de tentatives', texte: 'Tu as fait trop d’essais en peu de temps.', action: 'Attends quelques minutes, puis réessaie.' };
  if (st === 404) return { titre: 'Introuvable', texte: 'Ce que tu cherches n’existe pas ou plus.', action: 'Vérifie l’information saisie, puis réessaie.' };
  if (st === 403) return { titre: 'Accès refusé', texte: 'Le serveur a refusé cette action pour ton compte.', action: 'Vérifie que tu es bien connecté, puis réessaie.' };
  if (st === 401 && /pin/.test(bas)) return { titre: 'Code PIN incorrect', texte: 'Ce code PIN ne correspond pas.', action: 'Vérifie les chiffres du PIN, puis réessaie.' };
  if (st === 401) return { titre: 'Session expirée', texte: 'Ta session a expiré ou tes identifiants sont refusés.', action: 'Reconnecte-toi à ton compte UQ.' };
  if (msg && msg.length <= 180 && !/network error|failed to fetch|http \d{3}/i.test(msg)) return { titre: 'Données à corriger', texte: msg, action: 'Vérifie l’information saisie, puis réessaie.' };
  return { titre: 'Une erreur est survenue', texte: fallback, action: 'Vérifie ta connexion, puis réessaie.' };
}

export function toastErreur(e, fallback) {
  const m = e && e.titre && e.texte ? e : classerErreurSim(e, fallback);
  toast(m.titre + '. ' + m.texte + ' ' + (m.action || ''), 4200);
  return m;
}

export function toastSaisie(titre, texte, action) {
  toast(titre + '. ' + texte + ' ' + (action || ''), 4200);
}
