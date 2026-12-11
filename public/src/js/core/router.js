/* Routeur hash minimal avec pile de navigation (retour = écran réellement précédent) */

const KEY = 'uq.stack.v1';
let stack = [];
try { stack = JSON.parse(sessionStorage.getItem(KEY) || '[]') || []; } catch { stack = []; }
const subs = new Set();
let last = null;

export function current() {
  const raw = (location.hash || '#/feed').replace(/^#/, '');
  const [path, query] = raw.split('?');
  const params = new URLSearchParams(query || '');
  // paramètres de chemin (/:id, /:slug, /:handle…) exposés comme la query
  const seg = (path || '').split('/').filter(Boolean).map((s) => decodeURIComponent(s));
  const put = (k, v) => { if (v && !params.has(k)) params.set(k, v); };
  if (seg[0] === 'listing') put('id', seg[1]);
  if (seg[0] === 'item') put('id', seg[1]);
  if (seg[0] === 'shop') put('slug', seg[1]);
  if (seg[0] === 'b') put('slug', seg[1]);
  if (seg[0] === 'chat') put('id', seg[1]);
  if (seg[0] === 'u') put('handle', seg[1]);
  if (seg[0] === 'network') put('handle', seg[1]);
  if (seg[0] === 'me') put('shop', seg[1]);
  return { path: path || '/feed', params, raw };
}

export function go(path) {
  if (path === last) return;
  if (last) {
    stack.push(last);
    if (stack.length > 20) stack.shift();
    try { sessionStorage.setItem(KEY, JSON.stringify(stack)); } catch {}
  }
  location.hash = path;
}

export function replace(path) {
  location.hash = path;
}

export function back(fallback = '/feed') {
  let target = fallback;
  while (stack.length) {
    const t = stack.pop();
    if (t && t !== last) { target = t; break; }
  }
  try { sessionStorage.setItem(KEY, JSON.stringify(stack)); } catch {}
  location.hash = target;
}

export function subscribe(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}

export function start() {
  const fire = () => {
    const c = current();
    last = c.raw;
    subs.forEach((fn) => fn(c));
  };
  window.addEventListener('hashchange', fire);
  window.addEventListener('popstate', fire);
  fire();
}
