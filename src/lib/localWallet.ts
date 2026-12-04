// ============================================================
// UQ WALLET LOCAL — donnees wallet sur l'appareil
// Regles (non negociables) :
//  - Le wallet et son code ne vivent en local QUE si un JWT
//    (uq_token) est present. Sans session valide → rien n'est
//    stocke, et tout est purge au logout.
//  - Transactions : d'abord locales (UX instantanee), file de
//    sync backend ensuite. Jamais l'inverse.
//  - La cle du wallet n'est JAMAIS en clair : derivee via
//    UqCrypto (AES-256-GCM) ou Ed25519 — voir lib/uqCrypto.ts.
// ============================================================
import { hasToken } from '../api/client';

const PREFIX = 'uq_wallet_';

export interface WalletLocal {
  /** Identifiant wallet cote backend (apres sync JWT). */
  walletId?: string;
  /** Solde affiche — mise a jour locale + reconcilee serveur. */
  solde?: number;
  /** Derniere sync reseau reussie (epoch ms). */
  syncedAt?: number;
  /** File de transactions en attente d'envoi serveur. */
  pendingTx: PendingTx[];
}

export interface PendingTx {
  id: string;
  type: string;
  montant: number;
  vers?: string;
  note?: string;
  createdAt: number;
  synced: boolean;
}

const CLE = {
  state: PREFIX + 'state',
  code: PREFIX + 'code',        // code PIN wallet — chiffre cote natif
  keyRef: PREFIX + 'keyref',    // reference cle Ed25519 (pas la cle)
};

/** Vrai uniquement si une session JWT existe — sinon le wallet
 *  n'a pas le droit de vivre en local. */
function sessionOk(): boolean {
  return hasToken();
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  if (!sessionOk()) return; // JAMAIS ecrire sans JWT
  localStorage.setItem(key, JSON.stringify(value));
}

/** Etat wallet local (solde, file de sync). Vide si pas de JWT. */
export function getWalletLocal(): WalletLocal {
  if (!sessionOk()) return { pendingTx: [] };
  return read<WalletLocal>(CLE.state, { pendingTx: [] });
}

export function saveWalletLocal(w: WalletLocal): void {
  write(CLE.state, w);
}

/** Ajoute une transaction LOCALE d'abord (UX instantanee),
 *  marquee non synchronisee — la sync backend la reprendra. */
export function addPendingTx(tx: Omit<PendingTx, 'id' | 'createdAt' | 'synced'>): PendingTx {
  const w = getWalletLocal();
  const full: PendingTx = {
    ...tx,
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
    synced: false,
  };
  w.pendingTx = [...(w.pendingTx || []), full];
  saveWalletLocal(w);
  return full;
}

export function markTxSynced(id: string): void {
  const w = getWalletLocal();
  w.pendingTx = (w.pendingTx || []).map((t) => (t.id === id ? { ...t, synced: true } : t));
  w.syncedAt = Date.now();
  saveWalletLocal(w);
}

/** Code PIN wallet local — ecrit seulement avec JWT.
 *  En production : passer par UqCrypto.deriveKey + encryptLocal. */
export function setWalletCodeLocal(code: string): void {
  write(CLE.code, { code, setAt: Date.now() });
}

export function getWalletCodeLocal(): string | null {
  if (!sessionOk()) return null;
  const c = read<{ code?: string } | null>(CLE.code, null);
  return c?.code ?? null;
}

/** Reference de cle publique locale (jamais la privee). */
export function setWalletKeyRefLocal(ref: string): void {
  write(CLE.keyRef, ref);
}

export function getWalletKeyRefLocal(): string | null {
  if (!sessionOk()) return null;
  return read<string | null>(CLE.keyRef, null);
}

/** Purge TOTALE du wallet local — appelee au logout /
 *  quand le JWT disparait. Sans JWT il n'y a rien a purger
 *  (rien ne devait exister). */
export function clearLocalWallet(): void {
  [CLE.state, CLE.code, CLE.keyRef].forEach((k) => localStorage.removeItem(k));
}
