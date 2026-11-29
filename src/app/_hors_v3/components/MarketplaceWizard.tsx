import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Hint, Loader, Sheet } from './Ui';
import { PinPad } from './PinPad';
import { TxLocationPanel } from './TxLocationPanel';
import { Icon } from './Icon';
import {
  STATUT_TX_LABELS,
  TYPE_PRODUIT_LABELS,
  describeError,
  livreurList,
  marketplaceAction,
  marketplaceAccepter,
  marketplaceAssignLivreur,
  marketplaceDetail,
  marketplaceGps,
  marketplacePayer,
  marketplaceRefuser,
  marketplaceLivreurAccepte,
  marketplaceLivreurRefuse,
  horsUqAcheteur,
  horsUqVendeur,
  horsUqRefuser,
  horsUqTerminer,
  horsUqLitige,
  type MarketplaceTransaction,
} from '../../../v2/lib/api';
import { useSession } from '../../../v2/lib/session';
import { useDisplayAmount } from '../../../v2/lib/currency';

const normUq = (v?: string | null) =>
  (v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

const ETAPES = [
  { id: 'accord', label: 'Accord', icon: 'users' },
  { id: 'place', label: 'Place', icon: 'pin' },
  { id: 'route', label: 'Route', icon: 'send' },
  { id: 'rencontre', label: 'Rencontre', icon: 'check' },
  { id: 'code', label: 'Code', icon: 'shield' },
  { id: 'termine', label: 'Terminé', icon: 'check' },
] as const;

const TYPES_PHYSIQUES = ['physique', 'transport', 'sport', 'domicile'];

function etapeDe(tx: MarketplaceTransaction): number {
  switch (tx.statut) {
    case 'reservation':
      return 0;
    case 'payee':
    case 'hors_uq_attente_vendeur':
    case 'hors_uq_confirme':
      return 1;
    case 'confirme':
    case 'attente_livreur':
      return tx.livreur_uq ? 2 : 1;
    case 'en_validation':
      return 4;
    case 'libere':
    case 'annule':
    case 'rembourse':
      return 5;
    case 'litige':
      return 4;
    default:
      return 0;
  }
}

function gpsActif(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('GPS non disponible'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => reject(new Error('Autorise la localisation')),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  });
}

/**
 * Parcours marketplace guidé, mobile, une action à la fois :
 * accord → place → route → rencontre → code → terminé.
 * Le GPS n'est partagé qu'à l'étape « rencontre » (types physiques).
 */
export function MarketplaceWizard({
  txId,
  onClose,
  onChanged,
}: {
  txId: number | null;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const { uq, toast } = useSession();
  const money = useDisplayAmount();
  const [tx, setTx] = useState<MarketplaceTransaction | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pinMode, setPinMode] = useState<'payer' | 'hors_uq_acheteur' | 'hors_uq_vendeur' | null>(null);
  const [pinValue, setPinValue] = useState('');
  const [code, setCode] = useState('');
  const [gpsEtat, setGpsEtat] = useState<'repos' | 'envoi' | 'ok'>('repos');
  const [livreurs, setLivreurs] = useState<string[]>([]);
  const [livreurChoisi, setLivreurChoisi] = useState('');

  const charger = useCallback(async () => {
    if (!txId) return;
    setLoading(true);
    setError(null);
    try {
      setTx(await marketplaceDetail(txId));
    } catch (err) {
      setError(describeError(err, 'Chargement impossible.'));
    } finally {
      setLoading(false);
    }
  }, [txId]);

  useEffect(() => {
    setTx(null);
    setCode('');
    setPinMode(null);
    void charger();
  }, [charger]);

  const appliquer = async (p: Promise<unknown>) => {
    try {
      const res = await p;
      if (res && typeof res === 'object' && 'statut' in res) {
        setTx(res as MarketplaceTransaction);
      }
      onChanged?.();
      return true;
    } catch (err) {
      toast(describeError(err, 'Action refusée.'), 'error');
      return false;
    }
  };

  const envoyerPin = async (pin: string) => {
    if (!tx || !pinMode) return;
    const res =
      pinMode === 'payer'
        ? marketplacePayer(tx.id, pin)
        : pinMode === 'hors_uq_acheteur'
          ? horsUqAcheteur(tx.id, pin)
          : horsUqVendeur(tx.id, pin);
    const ok = await appliquer(res);
    if (ok) {
      setPinMode(null);
      setPinValue('');
    }
  };

  const envoyerCode = async () => {
    if (!tx || code.trim().length < 4) {
      toast('Code incomplet.', 'error');
      return;
    }
    if (await appliquer(marketplaceAction(tx.id, 'code', code.trim().toUpperCase()))) {
      setCode('');
    }
  };

  const partagerPosition = async () => {
    if (!tx) return;
    setGpsEtat('envoi');
    try {
      const { lat, lng } = await gpsActif();
      await marketplaceGps(tx.id, lat, lng);
      setGpsEtat('ok');
      toast('Position envoyée', 'success');
    } catch {
      setGpsEtat('repos');
      toast('Position impossible.', 'error');
    }
  };

  // Liste des livreurs de confiance du vendeur (affichée au vendeur uniquement).
  useEffect(() => {
    if (!tx || normUq(tx.vendeur) !== normUq(uq) || tx.statut !== 'confirme') return;
    void livreurList()
      .then((l) => setLivreurs((l || []).map((x: any) => x.livreur || x.uq || String(x))))
      .catch(() => setLivreurs([]));
  }, [tx, uq]);

  const role = !tx
    ? null
    : normUq(tx.acheteur) === normUq(uq)
      ? 'acheteur'
      : normUq(tx.vendeur) === normUq(uq)
        ? 'vendeur'
        : normUq(tx.livreur_uq) === normUq(uq)
          ? 'livreur'
          : null;

  const etape = tx ? etapeDe(tx) : 0;
  const physique = tx ? TYPES_PHYSIQUES.includes(tx.type_produit) : false;
  const cloture = tx ? ['libere', 'annule', 'rembourse'].includes(tx.statut) : false;

  const annuler = () => void appliquer(marketplaceAction(tx!.id, 'annuler'));
  const litiger = () => {
    const motif = window.prompt('Motif du litige :');
    if (motif) void appliquer(marketplaceAction(tx!.id, 'litige', motif));
  };

  return (
    <Sheet open={Boolean(txId)} onClose={onClose} title="Transaction" subtitle={tx ? `#${tx.id}` : undefined}>
      {loading && !tx ? (
        <Loader label="Chargement…" />
      ) : error && !tx ? (
        <Card>
          <Hint icon="alert" tone="warning">{error}</Hint>
          <Button variant="secondary" block onClick={() => void charger()} style={{ marginTop: 10 }}>
            Réessayer
          </Button>
        </Card>
      ) : tx ? (
        <div className="v2-stack">
          {/* Indicateur d'étapes */}
          <div style={{ display: 'flex', gap: 4 }}>
            {ETAPES.map((e, i) => (
              <div
                key={e.id}
                title={e.label}
                style={{
                  flex: 1,
                  height: 4,
                  borderRadius: 2,
                  background:
                    i <= etape ? 'var(--v2-accent, #4f7cff)' : 'var(--v2-line, #e5e7eb)',
                }}
              />
            ))}
          </div>

          {/* En-tête : type + montant */}
          <Card>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Icon name="cart" size={22} />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700 }}>
                  {TYPE_PRODUIT_LABELS[tx.type_produit] || tx.type_produit}
                </div>
                <div className="v2-muted" style={{ fontSize: 12 }}>
                  {STATUT_TX_LABELS[tx.statut] || tx.statut} · rôle : {role}
                </div>
              </div>
              {tx.points_total !== undefined && (
                <div style={{ fontWeight: 780, color: 'var(--v2-accent)' }}>
                  {money.formatPoints(tx.points_total)}
                </div>
              )}
            </div>
          </Card>

          {pinMode ? (
            <Card>
              <PinPad value={pinValue} onChange={setPinValue} minLength={4} maxLength={6} />
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <Button variant="secondary" block onClick={() => { setPinMode(null); setPinValue(''); }}>
                  Annuler
                </Button>
                <Button block disabled={pinValue.length < 4} onClick={() => void envoyerPin(pinValue)}>
                  Valider
                </Button>
              </div>
            </Card>
          ) : (
            <>
              {/* ===== Étape 0 — Accord / réservation ===== */}
              {etape === 0 && role === 'vendeur' && (
                <Card>
                  <Hint icon="users" tone="neutral">Un acheteur veut ce produit.</Hint>
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <Button block onClick={() => void appliquer(marketplacePayer(tx.id, '').catch(() => marketplaceAccepter(tx.id)))}>Vendre</Button>
                    <Button variant="secondary" block onClick={() => void appliquer(marketplaceRefuser(tx.id))}>Refuser</Button>
                  </div>
                </Card>
              )}
              {etape === 0 && role === 'acheteur' && (
                <Card>
                  <Hint icon="clock" tone="neutral">En attente du vendeur…</Hint>
                </Card>
              )}

              {/* ===== Étape 1 — Paiement / confirmation ===== */}
              {etape === 1 && tx.mode_paiement !== 'hors_uq' && role === 'acheteur' && (
                <Card>
                  <Hint icon="shield" tone="neutral">Paie pour séquestrer le montant.</Hint>
                  <Button block style={{ marginTop: 10 }} onClick={() => setPinMode('payer')}>
                    Payer {tx.points_total !== undefined ? money.formatPoints(tx.points_total) : ''}
                  </Button>
                </Card>
              )}
              {etape === 1 && role === 'vendeur' && tx.statut === 'payee' && (
                <Card>
                  <Hint icon="check" tone="neutral">Paiement reçu en séquestre.</Hint>
                  <Button block style={{ marginTop: 10 }} onClick={() => void appliquer(marketplaceAccepter(tx.id))}>
                    Confirmer la vente
                  </Button>
                </Card>
              )}

              {/* ===== Étape 2 — Place / livreur ===== */}
              {etape === 2 && role === 'vendeur' && (
                <Card>
                  <Hint icon="send" tone="neutral">Assigne un livreur ou livre toi-même.</Hint>
                  {livreurs.length > 0 && (
                    <select
                      value={livreurChoisi}
                      onChange={(e) => setLivreurChoisi(e.target.value)}
                      style={{ width: '100%', marginTop: 8, padding: 8, borderRadius: 8 }}
                    >
                      <option value="">Choisir un livreur…</option>
                      {livreurs.map((l) => (
                        <option key={l} value={l}>{l}</option>
                      ))}
                    </select>
                  )}
                  <Button
                    block
                    style={{ marginTop: 8 }}
                    disabled={!livreurChoisi}
                    onClick={() => void appliquer(marketplaceAssignLivreur(tx.id, livreurChoisi))}
                  >
                    Assigner
                  </Button>
                </Card>
              )}
              {etape === 2 && role === 'livreur' && (
                <Card>
                  <Hint icon="send" tone="neutral">Mission de livraison assignée.</Hint>
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <Button block onClick={() => void appliquer(marketplaceLivreurAccepte(tx.id))}>Accepter</Button>
                    <Button variant="secondary" block onClick={() => void appliquer(marketplaceLivreurRefuse(tx.id))}>Refuser</Button>
                  </div>
                </Card>
              )}
              {etape === 2 && role === 'acheteur' && (
                <Card><Hint icon="clock" tone="neutral">Livraison en cours…</Hint></Card>
              )}

              {/* ===== Carte live (types physiques, transaction en cours) ===== */}
              {physique && ['confirme', 'attente_livreur', 'en_validation'].includes(tx.statut) && (
                <TxLocationPanel txId={tx.id} actif />
              )}

              {/* ===== Étape 3 — Route / actions livreur ===== */}
              {etape === 3 && role === 'livreur' && (
                <Card>
                  <Hint icon="send" tone="neutral">Récupère puis livre.</Hint>
                  <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <Button block onClick={() => void appliquer(marketplaceAction(tx.id, 'recupere'))}>Récupéré</Button>
                    <Button variant="secondary" block onClick={() => void appliquer(marketplaceAction(tx.id, 'livre'))}>Livré</Button>
                  </div>
                </Card>
              )}

              {/* ===== Étape 4 — Rencontre + code ===== */}
              {etape === 4 && (
                <Card>
                  <Hint icon="check" tone="neutral">
                    {tx.statut === 'litige' ? 'Litige en cours de jugement.' : 'Remise en cours.'}
                  </Hint>
                  {physique && role !== 'livreur' && tx.statut !== 'litige' && (
                    <Button
                      variant="secondary"
                      block
                      style={{ marginTop: 8 }}
                      onClick={() => void partagerPosition()}
                      disabled={gpsEtat === 'envoi'}
                    >
                      {gpsEtat === 'ok' ? 'Position partagée' : gpsEtat === 'envoi' ? 'Envoi…' : 'Partager ma position'}
                    </Button>
                  )}
                  {tx.statut === 'en_validation' && (
                    <div style={{ marginTop: 10 }}>
                      <input
                        value={code}
                        onChange={(e) => setCode(e.target.value.toUpperCase())}
                        placeholder="Code à 6 caractères"
                        maxLength={6}
                        style={{ width: '100%', padding: 10, borderRadius: 8, textAlign: 'center', letterSpacing: 4, fontWeight: 700 }}
                      />
                      <Button block style={{ marginTop: 8 }} onClick={() => void envoyerCode()}>
                        Valider le code
                      </Button>
                    </div>
                  )}
                </Card>
              )}

              {/* ===== Étape 5 — Terminé ===== */}
              {cloture && (
                <Card>
                  <Hint
                    icon={tx.statut === 'libere' ? 'check' : 'close'}
                    tone={tx.statut === 'libere' ? 'positive' : 'neutral'}
                  >
                    {STATUT_TX_LABELS[tx.statut] || tx.statut}
                  </Hint>
                </Card>
              )}

              {/* Actions communes */}
              {!cloture && !pinMode && (
                <div style={{ display: 'flex', gap: 8 }}>
                  {role === 'acheteur' && (
                    <Button variant="secondary" size="sm" icon="close" onClick={annuler}>Annuler</Button>
                  )}
                  {(role === 'acheteur' || role === 'livreur') && tx.statut !== 'litige' && (
                    <Button variant="secondary" size="sm" icon="alert" onClick={litiger}>Litige</Button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      ) : null}
    </Sheet>
  );
}
