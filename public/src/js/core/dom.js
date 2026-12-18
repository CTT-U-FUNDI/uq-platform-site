/* Helpers DOM + jeu d'icônes SVG (contour, cohérent) */

const P = {
  search: 'M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm4.6 11.1L20.5 20',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  bell: 'M6.5 17.5h11l-1.4-2.1V10a4.1 4.1 0 0 0-8.2 0v5.4ZM10.4 20.2a2 2 0 0 0 3.2 0',
  tune: 'M4 8h9M17 8h3M4 12h4M12 12h8M4 16h11M19 16h1',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  pin: 'M12 21s6.2-6.4 6.2-10.6A6.2 6.2 0 0 0 5.8 10.4C5.8 14.6 12 21 12 21Zm0-8.6a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  heart: 'M12 20.3 4.9 13a4.9 4.9 0 0 1 7.1-6.7 4.9 4.9 0 0 1 7.1 6.7Z',
  share: 'M14.5 4.5 20 9.7l-5.5 5.2v-3.2c-4 0-6.7 1.3-9 4.6.6-5 3.2-8 9-8.4Z',
  cart: 'M7 4.5h2.1l2.2 8.9a1.8 1.8 0 0 0 1.7 1.3h4.7a1.8 1.8 0 0 0 1.7-1.3L21 7.6H6.2M9.6 19.4a1.4 1.4 0 1 1-2.8 0 1.4 1.4 0 0 1 2.8 0Zm8 0a1.4 1.4 0 1 1-2.8 0 1.4 1.4 0 0 1 2.8 0Z',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  back: 'M14.5 5.5 8 12l6.5 6.5',
  chev: 'M9.5 6l6 6-6 6',
  plus: 'M12 5.5v13M5.5 12h13',
  user: 'M12 4.6a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2ZM5.2 20c1.4-3.4 3.9-5 6.8-5s5.4 1.6 6.8 5',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  play: 'M8.5 5.6v12.8L19 12Z',
  chat: 'M4.5 5.5h15v10.6H9.4L4.5 20Z',
  studio: 'M4 8.6h3l1.4-2h7.2l1.4 2h3v9.4H4ZM12 9.4a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8Z',
  shield: 'M12 3.4 19 6.4v5.3c0 4.4-2.9 7.5-7 9.3-4.1-1.8-7-4.9-7-9.3V6.4Z',
  wallet: 'M4 7.5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5.5A1.5 1.5 0 0 1 4 18V7.5Zm0 0V6a1.5 1.5 0 0 1 1.5-1.5H16M16.5 13.4h.01',
  settings: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Zm7.4-3.2c0 .6-.1 1.1-.2 1.6l2 1.5-2 3.5-2.3-1a7.6 7.6 0 0 1-2.7 1.6l-.3 2.6h-4l-.3-2.6a7.6 7.6 0 0 1-2.7-1.6l-2.3 1-2-3.5 2-1.5a8.7 8.7 0 0 1 0-3.2l-2-1.5 2-3.5 2.3 1a7.6 7.6 0 0 1 2.7-1.6L11.9 3h4l.3 2.6a7.6 7.6 0 0 1 2.7 1.6l2.3-1 2 3.5-2 1.5c.1.5.2 1 .2 1.6Z',
  lock: 'M6.5 10.5h11v9h-11Zm2.5 0V8a3 3 0 0 1 6 0v2.5',
  eye: 'M2.8 12S6.3 6.4 12 6.4 21.2 12 21.2 12 17.7 17.6 12 17.6 2.8 12 2.8 12Zm9.2-2.4a2.4 2.4 0 1 0 0 4.8 2.4 2.4 0 0 0 0-4.8Z',
  eyeoff: 'M4 4l16 16M9.5 9.6A2.4 2.4 0 0 0 12 14.4M6.8 6.9C4.4 8.6 2.8 12 2.8 12S6.3 17.6 12 17.6c1.6 0 3-.4 4.2-1M18 15.6c2-1.7 3.2-3.6 3.2-3.6S17.7 6.4 12 6.4c-.7 0-1.4.1-2 .3',
  star: 'M12 4.2l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4L4.2 9.9l5.4-.8Z',
  check: 'M5 12.6 9.4 17 19 7.4',
  chart: 'M4 20V10M9.4 20V5.5M14.8 20v-6.4M20 20V8',
  bag: 'M5 9h14l-1.2 11H6.2ZM8.6 9V7.2a3.4 3.4 0 0 1 6.8 0V9',
  send: 'M4 12 20 4l-4.4 16-4-6.4Z',
  copy: 'M9 9h9.5v9.5H9ZM5.5 15H4V4.5h10.5V6',
  sparkle: 'M12 3.5l1.8 4.6 4.7 1.8-4.7 1.8L12 16.3l-1.8-4.6-4.7-1.8 4.7-1.8ZM18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8Z',
  refresh: 'M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5V9h-4.5',
  p2p: 'M7 8h10M13 4l4 4-4 4M17 16H7M11 20l-4-4 4-4',
  home: 'M4 10.5 12 4l8 6.5V20h-6v-6H10v6H4Z',
  users: 'M9 11a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8ZM3.6 19.4c1.1-3 3-4.5 5.4-4.5s4.3 1.5 5.4 4.5M15.4 5.2a3.4 3.4 0 0 1 0 6.6M17 15.4c1.7.7 2.9 2.1 3.4 4',
  fire: 'M12 21c3.6 0 6-2.4 6-5.6 0-4-4-5.4-3.4-9.4-3 1-5.2 3.6-5.2 6.2 0 1.4.6 2.2.6 3-1-.4-1.6-1.4-1.8-2.6C6.7 14 6 15.6 6 17c0 2.4 2.4 4 6 4Z',
  mic: 'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM6.2 11.2a5.8 5.8 0 0 0 11.6 0M12 17v3.6M9 20.6h6',
  image: 'M4.5 6.5h15v11h-15ZM4.5 15.5l4-4 3 3 3.5-3.5 5 5M9.5 10a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6Z',
  clip: 'M8.5 12.5l6.8-6.8a3.2 3.2 0 0 1 4.5 4.5l-8.3 8.3a4.8 4.8 0 0 1-6.8-6.8l7.6-7.6',
  videocall: 'M4 7.5h11.5a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H4a1.5 1.5 0 0 1-1.5-1.5v-6A1.5 1.5 0 0 1 4 7.5Zm15.5 3 2.5-2v8l-2.5-2',
  phone: 'M6.8 4.5h2.6l1.4 4-2 1.6a12.5 12.5 0 0 0 5.6 5.6l1.6-2 4 1.4v2.6a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.8 6.7a2 2 0 0 1 2-2.2Z',
  mute: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Zm13.5 2.5a3.6 3.6 0 0 0-2-3.2v6.4a3.6 3.6 0 0 0 2-3.2Z',
  thumbtack: 'M9.5 4.5h5l-.6 5.2 3 3.3H7.1l3-3.3Z',
  family: 'M9.5 11a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4ZM4 19.5c.7-3.1 2.7-4.7 5.5-4.7s4.8 1.6 5.5 4.7M16.5 10.8a2.4 2.4 0 1 0 0-4.8M18 14.6c1.3.7 2.2 2.1 2.5 4.4',
  church: 'M5 21V9.8L12 4l7 5.8V21M3.5 21h17M9.5 21v-5h5v5',
  smile: 'M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM8.6 20c.7-3.3 1.9-4.9 3.4-4.9s2.7 1.6 3.4 4.9M9.2 10.4h.01M14.8 10.4h.01',
  briefcase: 'M4.5 7.5h15v10.5h-15ZM4.5 7.5V6a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v1.5M9.5 11.5h5',
  building: 'M5 21V5.8L12 3.5l7 2.3V21M3.5 21h17M9.5 9h1.6M13.4 9H15M9.5 13h1.6M13.4 13H15M9.5 17h1.6M13.4 17H15',
  gradcap: 'M12 4.8 21 9.2l-9 4.4L3 9.2Zm-9 4.4v5.4c0 1.6 4 2.9 9 2.9s9-1.3 9-2.9V9.2M21 13.6v4.6',
  handshake: 'M8.5 13.5 5.8 16.2a2.6 2.6 0 0 0 3.7 3.7l1.9-1.9M15.5 13.5l2.7 2.7a2.6 2.6 0 0 1-3.7 3.7l-1.9-1.9M12 4.5v7M8.8 8.2l3.2-3.7 3.2 3.7',
  mail: 'M4 6.5h16v11H4ZM4.5 7.5l7.5 5.5 7.5-5.5',
  clock: 'M12 4.2a7.8 7.8 0 1 0 0 15.6 7.8 7.8 0 0 0 0-15.6ZM12 7.5V12l3 2',
  contact: 'M6.5 4.5h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2ZM12 8.6a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8ZM8.4 14.8c.7-1.9 2-2.9 3.6-2.9s2.9 1 3.6 2.9M16.9 11.2h.01M16.9 13.6h.01',
  kyc: 'M4 6.5h16v11H4ZM7 10.4a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6ZM10.4 15.6h6.2M10.4 18h3.8M17.2 13.6l1 1 1.8-2',
  refresh: 'M20 12a8 8 0 1 1-2.4-5.7M20 4.5V10h-5.5',
  trendup: 'M3.5 16.5 9 11l3.2 3.2L20.5 7M20.5 7v4.6M20.5 7h-4.6',
  trenddown: 'M3.5 7.5 9 13l3.2-3.2L20.5 17M20.5 17v-4.6M20.5 17h-4.6',
  arrows: 'M7 4v13M7 4 3.5 7.5M7 4l3.5 3.5M17 20V7M17 20l3.5-3.5M17 20l-3.5-3.5',
  gift: 'M4 11.5h16v8.5H4ZM4 11.5V8a2.6 2.6 0 0 1 5-.9M12 11.5V7.1a2.6 2.6 0 0 1 5 .4v4M12 11.5h-3.5M12 11.5h3.5M12 7.5V5h4.5M12 7.5V5H7.5',
  file: 'M6.5 3.5h7.5l4 4v13h-11.5ZM13.5 3.5V8h4.5M9.5 12.5h5M9.5 15.8h5M9.5 19.2h3',
  trash: 'M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2M10 11v6M14 11v6'
};

export function icon(name, cls = '') {
  const d = P[name] || P.more;
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="24" height="24" class="' + cls + '" aria-hidden="true"><path d="' + d + '"/></svg>';
}

export function filled(name, cls = '') {
  const d = P[name] || P.more;
  return '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none" width="24" height="24" class="' + cls + '" aria-hidden="true"><path d="' + d + '"/></svg>';
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const usd = (n) => '$' + Number(n || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fc = (n) => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: 0 }) + ' FC';
export const compact = (n) => {
  const v = Number(n || 0);
  if (v >= 1e6) return (v / 1e6).toFixed(1).replace('.0', '') + 'M';
  if (v >= 1e3) return (v / 1e3).toFixed(1).replace('.0', '') + 'k';
  return String(Math.round(v));
};
export const stars = (note = 5, count) =>
  '<span class="rating">' + filled('star') + '<b>' + Number(note).toFixed(1) + '</b>' +
  (count != null ? ' <span class="cnt">(' + compact(count) + ')</span>' : '') + '</span>';

export const qs = (sel, root = document) => root.querySelector(sel);
export const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function on(root, sel, ev, fn) {
  root.addEventListener(ev, (e) => {
    const t = e.target.closest(sel);
    if (t && root.contains(t)) fn(t, e);
  });
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* Slug court pour les codes de partage : « Moto électrique » →
 * « moto-electrique ». Utilisé dans uqp<pseudo> et uq@zando.<slug>. */
export function slug(t) {
  return String(t || '')
    .normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}
