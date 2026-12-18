/**
 * CYCLE DE VIE D'UNE ANNONCE — règle du flux Zando.
 *
 * Une annonce publiée vit 48 h dans le flux public :
 *  - 'active'  : visible dans le flux, le compte à rebours tourne ;
 *  - fin des 48 h : elle sort du flux ('offline') et attend une décision
 *    de son propriétaire — republier (nouveau cycle de 48 h) ou laisser
 *    en veille ;
 *  - 'sold'    : sortie DÉFINITIVE du flux ; il ne reste que l'historique
 *    et les statistiques du profil privé, plus aucune republication.
 *
 * Tout est calculé à la lecture à partir de `expiresAt` : aucun minuteur
 * serveur. Les annonces de démonstration (seed) n'ont pas d'horodatage :
 * elles restent 'active' et ne sont jamais masquées.
 */

/** Durée de présence d'une annonce dans le flux public. */
export const PUBLISH_WINDOW_MS = 48 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/** Garantit les champs de cycle de vie. Idempotent, ne touche jamais une annonce vendue. */
export function ensureLifecycle(l, now = Date.now()) {
  if (!l || typeof l !== 'object') return l;
  if (l.status === 'sold') return l;
  const base = Number(l.publishedAt) || Number(l.createdAt) || now;
  l.publishedAt = base;
  if (!Number(l.expiresAt)) l.expiresAt = base + PUBLISH_WINDOW_MS;
  if (!l.status) l.status = 'active';
  return l;
}

/** 'active' | 'offline' | 'sold' | 'expired' (expired = 48 h atteintes, pas encore balayé). */
export function stateOf(l, now = Date.now()) {
  if (!l || typeof l !== 'object') return 'gone';
  if (l.status === 'sold') return 'sold';
  if (l.status === 'offline') return 'offline';
  const exp = Number(l.expiresAt) || (Number(l.publishedAt) + PUBLISH_WINDOW_MS);
  if (!Number.isFinite(exp) || exp <= 0) return 'active';
  return now >= exp ? 'expired' : 'active';
}

/** Visible dans le flux public ? */
export function isLive(l, now = Date.now()) {
  return stateOf(l, now) === 'active';
}

/** Millisecondes restantes avant la sortie du flux (0 si déjà sortie). */
export function timeLeft(l, now = Date.now()) {
  const exp = Number(l && l.expiresAt) || 0;
  if (!exp) return 0;
  return Math.max(0, exp - now);
}

/** Libellé court : « 31 h », « 12 min ». */
export function labelLeft(l, now = Date.now()) {
  const ms = timeLeft(l, now);
  if (!ms) return 'terminé';
  if (ms >= HOUR_MS) return Math.floor(ms / HOUR_MS) + ' h';
  return Math.max(1, Math.floor(ms / 60000)) + ' min';
}

/** Remet l'annonce dans le flux pour un nouveau cycle de 48 h. */
export function republish(l, now = Date.now()) {
  if (!l) return { ok: false, error: 'Annonce introuvable' };
  if (l.status === 'sold') return { ok: false, error: 'Annonce vendue — republication impossible' };
  l.publishedAt = now;
  l.expiresAt = now + PUBLISH_WINDOW_MS;
  l.status = 'active';
  l.republishedCount = (l.republishedCount || 0) + 1;
  l.lastRepublishedAt = now;
  return { ok: true, expiresAt: l.expiresAt, cycle: l.republishedCount };
}

/** Sortie définitive du flux (vente conclue). */
export function markSold(l, now = Date.now()) {
  if (!l) return { ok: false, error: 'Annonce introuvable' };
  l.status = 'sold';
  l.soldAt = now;
  l.offlineAt = now;
  return { ok: true };
}
