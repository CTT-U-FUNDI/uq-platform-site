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


/* ---------- saisie du code PIN ---------- */
/* Secousse d'erreur : utilise la classe .pin-input deja dans app.css. */
export function pinShake(root) {
  const el = qs('.pin-input', root) || qs('.pindots', root);
  if (!el) return;
  el.animate(
    [{ transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(0)' }],
    { duration: 320, easing: 'ease-out' }
  );
}

/* Demande un code PIN (4 a 6 chiffres) dans une popup.
 * verify(pin) doit retourner true si le code est accepte cote serveur.
 * Retourne le code si accepte, null si annule ou refuse. */
export function askPin({ title = 'Code PIN', lead = '', verify = null } = {}) {
  return new Promise((resolve) => {
    let pin = '';
    let busy = false;
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const m = sheet({
      title,
      body:
        (lead ? '<p class="slead">' + lead + '</p>' : '') +
        '<div class="pindots" id="askpin-dots"></div>' +
        '<p class="tiny" id="askpin-err" style="text-align:center;min-height:14px;color:#f87171"></p>' +
        '<div class="keypad" id="askpin-pad">' +
          ['1','2','3','4','5','6','7','8','9','','0','⌫'].map((k) =>
            k === '' ? '<span></span>' : '<button type="button" class="key" data-k="' + k + '">' + k + '</button>'
          ).join('') +
        '</div>',
      actions:
        '<div style="display:flex;gap:8px;margin-top:10px">' +
        '<button class="btn ghost" id="askpin-cancel" style="flex:1">Annuler</button></div>',
    });
    const card = m.card;
    const dotsBox = qs('#askpin-dots', card);
    const errEl = qs('#askpin-err', card);
    const paint = () => {
      if (dotsBox) dotsBox.innerHTML = Array.from({ length: pin.length }, () => '<span class="pindot on"></span>').join('');
    };
    const attempt = async () => {
      if (busy || done || pin.length < 4) return;
      busy = true;
      const tried = pin;
      let ok = false;
      try { ok = verify ? !!(await verify(tried)) : /^[0-9]{4,6}$/.test(tried); } catch { ok = false; }
      busy = false;
      if (done) return;
      if (ok) { m.close(); finish(tried); return; }
      if (pin !== tried) return;
      if (errEl) errEl.textContent = 'Code incorrect';
      pin = ''; paint();
      pinShake(card);
    };
    let timer = null;
    card.addEventListener('click', (e) => {
      const b = e.target.closest('[data-k]');
      const cancel = e.target.closest('#askpin-cancel');
      if (cancel && !b) { clearTimeout(timer); m.close(); finish(null); return; }
      if (!b || busy || done) return;
      const k = b.dataset.k;
      if (k === '⌫') { clearTimeout(timer); timer = null; pin = pin.slice(0, -1); paint(); return; }
      if (pin.length >= 6) return;
      pin += k; paint();
      clearTimeout(timer);
      if (pin.length >= 4) timer = setTimeout(attempt, 900); else timer = null;
    });
    m.card.querySelector('.x')?.addEventListener('click', () => { clearTimeout(timer); finish(null); });
  });
}
