import { registerPlugin } from '@capacitor/core';

interface UqSecureScreenPlugin {
  setSecure(o: { secure: boolean }): Promise<void>;
  isSecure(): Promise<{ secure: boolean }>;
}

const UqSecureScreen = registerPlugin<UqSecureScreenPlugin>('UqSecureScreen');

/**
 * Anti-capture Android (FLAG_SECURE) : bloque screenshots,
 * enregistrement d'ecran et apercu dans le gestionnaire de taches.
 * A activer sur les ecrans sensibles (login, wallet, PIN, KYC).
 * Sur web : aucun effet (pas de capture a bloquer).
 */
export async function setSecureScreen(secure: boolean): Promise<void> {
  try {
    await UqSecureScreen.setSecure({ secure });
  } catch {
    /* Plugin absent (web/desktop) — pas grave. */
  }
}

export async function isSecureScreen(): Promise<boolean> {
  try {
    const r = await UqSecureScreen.isSecure();
    return Boolean(r.secure);
  } catch {
    return false;
  }
}

export default UqSecureScreen;
