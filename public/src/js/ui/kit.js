import { icon, qs } from '../core/dom.js?v=2';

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
