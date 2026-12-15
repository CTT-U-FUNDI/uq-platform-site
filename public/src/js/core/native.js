/* Partage + presse-papiers natifs (plugins Capacitor) avec repli web.
 * window.Capacitor.Plugins est injecté par le bridge Android — la sim
 * n'a pas de bundler, on accède donc aux plugins en global. */

function plugins() {
  try {
    return (window.Capacitor && window.Capacitor.Plugins) || null;
  } catch { return null; }
}

/* Copie dans le presse-papiers — retourne true si réussi. */
export async function copyNatif(texte) {
  const p = plugins();
  if (p && p.Clipboard && p.Clipboard.write) {
    try { await p.Clipboard.write({ string: String(texte) }); return true; }
    catch { /* repli web */ }
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(String(texte));
      return true;
    }
  } catch { /* repli execCommand */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = String(texte);
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

/* Ouvre le studio mini-site v2 (React SiteEditor dans l'app shell).
 * La sim vit sous /sim/index.html ; l'éditeur est dans /index.html.
 * ?site=edit demande à App.tsx de ne PAS rediriger vers la sim et
 * d'ouvrir directement l'éditeur, puis de revenir ici à la fermeture. */
export function openSiteEditorV2() {
  try {
    const u = new URL('../index.html', location.href);
    u.searchParams.set('site', 'edit');
    location.href = u.toString();
  } catch {
    location.href = '../index.html?site=edit';
  }
}

/* Anti-capture (FLAG_SECURE) — plugin maison UqSecureScreen.
 * Active sur les ecrans sensibles (wallet, infos perso) : bloque
 * screenshots, enregistrement et apercu dans le gestionnaire.
 * Sur web : aucun effet. */
export async function secureNatif(secure) {
  const p = plugins();
  const sp = p && p.UqSecureScreen;
  if (!sp || !sp.setSecure) return false;
  try { await sp.setSecure({ secure: !!secure }); return true; }
  catch { return false; }
}

/* Biométrie/PIN système — plugin maison UqBiometric (KeyguardManager).
 * Résout true si l'utilisateur est confirmé, false sinon.
 * Sur web : retourne false (pas de biométrie navigateur garantie). */
export async function biometryNatif() {
  const p = plugins();
  const bp = p && p.UqBiometric;
  if (!bp || !bp.authenticate) return false;
  try {
    await bp.authenticate({
      title: 'UQ',
      subtitle: 'Confirme pour déverrouiller ton coffre',
    });
    return true;
  } catch { return false; }
}

/* Feuille de partage native Android (WhatsApp, SMS, copier…).
 * Repli : copie le lien puis toast. Retourne true si la feuille a ouvert. */
export async function shareNatif({ titre = '', texte = '', url = '' }) {
  const p = plugins();
  if (p && p.Share && p.Share.share) {
    try {
      await p.Share.share({ title: titre, text: texte, url, dialogTitle: titre || 'Partager' });
      return true;
    } catch (e) {
      /* Annulation utilisateur = rejet — on ne traite pas comme erreur. */
      if (e && (e.message === 'Share canceled' || /cancel/i.test(e.message || ''))) return false;
    }
  }
  /* Repli web : Web Share API puis presse-papiers. */
  try {
    if (navigator.share) {
      await navigator.share({ title: titre, text: texte, url });
      return true;
    }
  } catch { /* ignoré */ }
  const ok = await copyNatif(url || texte);
  return ok ? 'copied' : false;
}

/* Détecte l'app native (Capacitor), pas le navigateur web. */
export function isNativeApp() {
  try {
    const C = window.Capacitor;
    if (!C) return false;
    if (typeof C.isNativePlatform === 'function') return !!C.isNativePlatform();
    return C.platform && C.platform !== 'web';
  } catch { return false; }
}
