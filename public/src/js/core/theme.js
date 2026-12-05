import { state, save } from './store.js?v=2';

const MQ = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-color-scheme: light)')
  : null;

export const THEMES = [
  { id: 'auto', label: 'Auto' },
  { id: 'light', label: 'Clair' },
  { id: 'dark', label: 'Sombre' }
];

export function resolved() {
  const p = state.prefs.theme || 'auto';
  if (p === 'auto') return MQ && MQ.matches ? 'light' : 'dark';
  return p === 'light' ? 'light' : 'dark';
}

export function applyTheme() {
  const mode = resolved();
  document.documentElement.dataset.theme = mode;
  document.documentElement.dataset.themePref = state.prefs.theme || 'auto';
  document.documentElement.classList.toggle('still', state.prefs.animations === false);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', mode === 'light' ? '#f4efe6' : '#0a0e18');
}

export function setTheme(value) {
  state.prefs.theme = value;
  save();
  applyTheme();
}

export function watchTheme(onChange) {
  if (!MQ) return;
  const handler = () => {
    if ((state.prefs.theme || 'auto') !== 'auto') return;
    applyTheme();
    onChange?.();
  };
  if (MQ.addEventListener) MQ.addEventListener('change', handler);
  else if (MQ.addListener) MQ.addListener(handler);
}
