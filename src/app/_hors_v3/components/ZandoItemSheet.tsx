import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { PublicProfileSheet } from './PublicProfileSheet';
import { MarketplaceWizard } from './MarketplaceWizard';
import { PinSheet } from './PinSheet';
import { Button, Card, Sheet } from './Ui';
import {
  describeError,
  getShop,
  interactZando,
  marketplaceCreer,
  marketplacePositions,
  marquerZandoVendu,
  deleteZandoItem,
  requestNetwork,
  paritePointsParBorb,
  zandoOwner,
  zandoStamp,
  type ZandoItem,
} from '../../../v2/lib/api';
import { estVitrineBoutique, firstContentUrl, parseMediaUrls, relativeDay } from '../../../v2/lib/format';
import { identityAvatar, identityLabel, useIdentity } from '../../../v2/lib/identity';
import { useSession } from '../../../v2/lib/session';
import { useNotifications } from '../../../v2/lib/notifications';
import { useDisplayAmount } from '../../../v2/lib/currency';

export function ZandoItemSheet({
  item,
  onClose,
  onMessage,
  onPlay,
  onOpenBoutique,
}: {
  item: ZandoItem | null;
  onClose: () => void;
  onMessage: (uq: string, item?: ZandoItem) => void;
  onPlay?: (item: ZandoItem) => void;
  onOpenBoutique?: (seller: string) => void;
}) {
  const { toast, authenticated, uq: monUq } = useSession();
  const money = useDisplayAmount();
  const [liked, setLiked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [registered, setRegistered] = useState<string | null>(null);
  const [profilOuvert, setProfilOuvert] = useState(false);
  const [txId, setTxId] = useState<number | null>(null);
  const [achatBusy, setAchatBusy] = useState(false);
  const [vendeurBusy, setVendeurBusy] = useState(false);
  const [pinNetworkOpen, setPinNetworkOpen] = useState(false);
  const notif = useNotifications();
  const [reseauBusy, setReseauBusy] = useState(false);
  const [dansReseau, setDansReseau] = useState(false);
  const [positionItem, setPositionItem] = useState<{ lat: number; lng: number } | null>(null);
  const [positions, setPositions] = useState<any>(null);
  const [mapMode, setMapMode] = useState<'plan' | 'sat'>('plan');
  const posPoll = useRef<ReturnType<typeof setInterval> | null>(null);

  const media = item ? parseMediaUrls(item.media_urls) : [];
  const playUrl = item ? firstContentUrl(media) : '';
  const owner = zandoOwner(item);
  const sellerUq = /^UQ-\d+$/i.test(owner) ? owner : undefined;
  const sellerIdentity = useIdentity(sellerUq);
  const sellerLabel = item?.seller_pseudo || (sellerUq ? identityLabel(sellerUq, sellerIdentity) : owner);
  const stamp = zandoStamp(item);
  const vitrine = estVitrineBoutique(item);
  const typeSolo = String(item?.type || '').toLowerCase();
  const estVenteSolo = typeSolo === 'produit';
  const estServiceSolo = typeSolo === 'service';
  const estSolo = estVenteSolo || estServiceSolo;
  const estLeVendeur = Boolean(sellerUq && monUq && sellerUq.toUpperCase() === monUq.toUpperCase());
  const peutAcheter = estSolo && !vitrine && Boolean(sellerUq) && authenticated && !estLeVendeur && !item?.sold;
  const typeLabel = estServiceSolo ? 'Service solo' : estVenteSolo ? 'Vente solo' : null;

  useEffect(() => {
    if (!item || !authenticated) return;
    if (registered === item.id) return;
    setRegistered(item.id);
    interactZando(item.id, 'view').catch(() => undefined);
  }, [item, authenticated, registered]);

  useEffect(() => {
    setLiked(false);
    setDansReseau(false);
    setPositionItem(null);
  }, [item?.id]);

  // Position de l'item : la colonne shop_items fait foi (captée au Studio) ;
  // à défaut, celle de la boutique du vendeur.
  useEffect(() => {
    const lat = Number(item?.latitude);
    const lng = Number(item?.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
      setPositionItem({ lat, lng });
      return;
    }
    setPositionItem(null);
    const shopId = item?.shop_id;
    if (!shopId) return;
    let actif = true;
    getShop(shopId)
      .then((res) => {
        const shop = (res as any)?.shop || res;
        const lat = Number(shop?.latitude);
        const lng = Number(shop?.longitude);
        if (actif && Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
          setPositionItem({ lat, lng });
        }
      })
      .catch(() => undefined);
    return () => {
      actif = false;
    };
  }, [item?.id, item?.shop_id, item?.latitude, item?.longitude]);

  const like = async () => {
    if (!item || liked || busy) return;
    if (!authenticated) {
      toast('Connecte-toi pour enregistrer cette offre.', 'error');
      return;
    }
    setBusy(true);
    try {
      await interactZando(item.id, 'like');
      setLiked(true);
      toast('Offre enregistrée', 'success');
    } catch {
      toast('Enregistrement impossible.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const partager = () => {
    if (!item) return;
    const url = new URL(window.location.href);
    url.searchParams.set('item', item.id);
    void navigator.clipboard?.writeText(url.toString());
    toast('Lien copié', 'success');
  };

  const integrerReseau = (pin: string) =>
    requestNetwork({ destinataire: sellerUq || '', pin }).then((res: any) => {
      if (res?.status === 'ok' || res?.demande_id) {
        setDansReseau(true);
        toast('Demande envoyée — en attente du vendeur', 'success');
      } else {
        toast(res?.message || 'Demande impossible.', 'error');
      }
    }).catch(() => { toast('Réseau indisponible.', 'error'); });

  const acheter = async () => {
    if (!item || !sellerUq || achatBusy) return;
    const parite = paritePointsParBorb();
    if (!parite) {
      toast('Conversion prix → points indisponible.', 'error');
      return;
    }
    const pointsTotal = Math.round((Number(item.price_borb) || 0) * parite);
    if (pointsTotal <= 0) {
      toast('Prix invalide.', 'error');
      return;
    }
    setAchatBusy(true);
    try {
      const res = await marketplaceCreer({
        produit_id: item.id,
        // Le type marketplace choisi au Studio fait foi ; sinon déduction simple.
        type_produit:
          item.type_produit || (estServiceSolo ? 'service' : 'physique'),
        vendeur: sellerUq,
        points_total: pointsTotal,
        devise: 'POINTS',
      });
      setTxId(res.id);
    } catch (error) {
      toast(describeError(error, 'Réservation impossible.'), 'error');
    } finally {
      setAchatBusy(false);
    }
  };

  // Positions live : polling 10s pendant la transaction (backend = verite).
  useEffect(() => {
    if (!txId) {
      setPositions(null);
      if (posPoll.current) { clearInterval(posPoll.current); posPoll.current = null; }
      return;
    }
    const pull = () => {
      marketplacePositions(txId)
        .then((d: any) => setPositions(d))
        .catch(() => undefined);
    };
    pull();
    posPoll.current = setInterval(pull, 10000);
    return () => { if (posPoll.current) { clearInterval(posPoll.current); posPoll.current = null; } };
  }, [txId]);

  const vendeurAction = async (action: 'sold' | 'delete') => {
    if (!item || vendeurBusy) return;
    setVendeurBusy(true);
    try {
      if (action === 'sold') {
        await marquerZandoVendu(item.id);
        toast('Annonce marquée vendue', 'success');
      } else {
        await deleteZandoItem(item.id);
        toast('Annonce supprimée', 'success');
        onClose();
      }
    } catch {
      toast('Action impossible.', 'error');
    } finally {
      setVendeurBusy(false);
    }
  };

  const ouvrirProfil = () => {
    if (sellerUq) setProfilOuvert(true);
  };

  const glassBtn: React.CSSProperties = {
    width: 40, height: 40, borderRadius: 12, flex: 'none', cursor: 'pointer',
    background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.12)',
    color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(14px)',
  };

  return (
    <>
      {item && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 400, background: '#0e0a23', color: '#fff',
          display: 'flex', flexDirection: 'column', overflowY: 'auto',
        }}>
          {/* Topbar zando_apercu : categories | recherche IA | notif / filtre / plus */}
          <div style={{
            position: 'sticky', top: 'calc(10px + env(safe-area-inset-top,0px))', zIndex: 5,
            display: 'flex', alignItems: 'center', gap: 8, padding: '0 10px',
          }}>
            <button onClick={onClose} aria-label="Catégories" style={glassBtn}>
              <Icon name="grid" size={18} />
            </button>
            <label style={{
              flex: 1, height: 40, borderRadius: 12, display: 'flex', alignItems: 'center', gap: 8,
              padding: '0 12px', cursor: 'text',
              background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.12)', backdropFilter: 'blur(14px)',
            }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#70b0ff', fontSize: 10, fontWeight: 800 }}>
                <Icon name="sparkle" size={12} /> IA
              </span>
              <input
                placeholder="Recherche intelligente"
                style={{ flex: 1, background: 'none', border: 'none', outline: 'none', color: '#fff', fontSize: 13, minWidth: 0 }}
              />
            </label>
            <button onClick={() => toast(`${notif.counts?.zando ?? 0} notification(s)`, 'default')} aria-label="Notifications" style={{ ...glassBtn, position: 'relative' }}>
              <Icon name="bell" size={18} />
              {(notif.counts?.zando ?? 0) > 0 && (
                <span style={{ position: 'absolute', top: 6, right: 7, width: 7, height: 7, borderRadius: '50%', background: '#f43f5e' }} />
              )}
            </button>
            <button onClick={partager} aria-label="Filtrer" style={glassBtn}>
              <Icon name="sliders" size={18} />
            </button>
            <button onClick={partager} aria-label="Partager" style={glassBtn}>
              <Icon name="share" size={18} />
            </button>
          </div>

          <div className="v2-stack" style={{ paddingBottom: 110 }}>

            {/* ===== HERO : image + pilule vendeur en bas à gauche ===== */}
            <div className="v2-item-hero" style={{ borderRadius: 0, height: "46dvh", minHeight: 300 }}>
              {media[0] ? (
                <img className="v2-item-hero-img" src={media[0]} alt={item.title} />
              ) : (
                <div
                  className="v2-item-hero-img"
                  style={{ display: 'grid', placeItems: 'center', color: 'var(--v2-ink-3)' }}
                >
                  <Icon name="image" size={34} />
                </div>
              )}

              {/* Pilule vendeur (glass) — clic → profil public */}
              <div className="v2-seller-pill" onClick={ouvrirProfil} role="button">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <div
                    style={{
                      width: 26,
                      height: 26,
                      flex: 'none',
                      borderRadius: '50%',
                      overflow: 'hidden',
                      background: 'linear-gradient(135deg,#007AFF,#5856D6)',
                      display: 'grid',
                      placeItems: 'center',
                      fontWeight: 700,
                      fontSize: 11,
                    }}
                  >
                    {(sellerLabel || 'V').slice(0, 1).toUpperCase()}
                  </div>
                  <div style={{ lineHeight: 1.15, minWidth: 0 }}>
                    <div style={{ fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {sellerLabel || 'Vendeur'}
                    </div>
                    <div style={{ fontSize: 9, color: '#ccc', whiteSpace: 'nowrap' }}>Vendeur · Zando</div>
                  </div>
                </div>
                {authenticated && !estLeVendeur && (
                  <button
                    className="v2-net-btn"
                    disabled={dansReseau || reseauBusy}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPinNetworkOpen(true);
                    }}
                  >
                    {dansReseau ? '✓ Réseau' : '+ Intégrer au réseau'}
                  </button>
                )}
              </div>
            </div>

            {/* ===== Rangée titre + actions ===== */}
            <div className="v2-actions-row" style={{ alignItems: 'flex-end' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="v2-muted" style={{ fontSize: 12 }}>
                  {vitrine ? 'Boutique' : (typeLabel || item.category || 'Offre')}
                  {item.sold ? ' · 🔒 Verrouillé' : ''}
                  {stamp ? ` · ${relativeDay(stamp)}` : ''}
                </div>
                <div className="v2-title-big">{item.title}</div>
                {!vitrine && (
                  <div className="v2-price-big">Prix : {money.format(item.price_borb)}</div>
                )}
                {playUrl && onPlay && !vitrine && (
                  <div className="v2-muted" style={{ fontSize: 11, marginTop: 2 }}>
                    Lecture : {money.format(item.price_borb)}/s
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-end', flex: 'none' }}>
                <Button
                  variant="secondary"
                  icon="send"
                  onClick={() => sellerUq && onMessage(sellerUq, item || undefined)}
                  disabled={!sellerUq}
                  className="v2-glass v2-glass--pill"
                >
                  Contacter
                </Button>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <Button
                      variant="secondary"
                      icon={liked ? 'check' : 'heart'}
                      onClick={like}
                      disabled={liked}
                      className="v2-glass v2-glass--round"
                      title="Aimer"
                    />
                    <span className="v2-glass-label">Aimer</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <Button
                      variant="secondary"
                      icon="external"
                      onClick={partager}
                      className="v2-glass v2-glass--round"
                      title="Partager"
                    />
                    <span className="v2-glass-label">Partager</span>
                  </div>
                  {peutAcheter && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <Button
                        className="v2-buy-btn"
                        loading={achatBusy}
                        onClick={() => void acheter()}
                        title="Acheter — Séquestre UQ"
                      >
                        <Icon name="cart" size={22} />
                      </Button>
                      <span className="v2-glass-label" style={{ fontWeight: 'bold' }}>Acheter</span>
                    </div>
                  )}
                  {playUrl && onPlay && !vitrine && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <Button
                        className="v2-buy-btn"
                        onClick={() => onPlay(item)}
                        title="Lire ce contenu"
                      >
                        <Icon name="play" size={22} />
                      </Button>
                      <span className="v2-glass-label" style={{ fontWeight: 'bold' }}>Lire</span>
                    </div>
                  )}
                  {vitrine && sellerUq && onOpenBoutique && (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                      <Button
                        className="v2-buy-btn"
                        onClick={() => onOpenBoutique(sellerUq)}
                        title="Explorer la boutique"
                      >
                        <Icon name="market" size={22} />
                      </Button>
                      <span className="v2-glass-label" style={{ fontWeight: 'bold' }}>Boutique</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* ===== VUE VENDEUR (privee) : stats + actions owner ===== */}
            {estLeVendeur && estSolo && !vitrine && (
              <div style={{
                borderRadius: 16, padding: '12px 14px',
                background: 'rgba(0,122,255,.08)', border: '1px solid rgba(0,122,255,.25)',
                display: 'flex', flexDirection: 'column', gap: 10,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Icon name="lock" size={15} />
                  <span style={{ fontSize: 12, fontWeight: 700 }}>Espace vendeur — privé</span>
                  <span style={{ marginLeft: 'auto', fontSize: 10, color: '#9aa0aa' }}>
                    {(item.view_count ?? 0)} vues · {(item.like_count ?? 0)} likes
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <Button size="sm" variant="secondary" icon="eye" style={{ flex: 1 }} onClick={() => {}}>Aperçu public</Button>
                  <Button
                    size="sm" variant="secondary" icon="check"
                    style={{ flex: 1 }} disabled={vendeurBusy || Boolean(item.sold)}
                    onClick={() => void vendeurAction('sold')}
                  >{item.sold ? 'Vendu' : 'Marquer vendu'}</Button>
                  <Button
                    size="sm" variant="secondary" icon="trash"
                    style={{ flex: 1, color: '#f43f5e' }} disabled={vendeurBusy}
                    onClick={() => void vendeurAction('delete')}
                  >Supprimer</Button>
                </div>
              </div>
            )}

            {/* ===== Description ===== */}
            {item.description ? (
              <div>
                <div className="v2-h3" style={{ marginBottom: 4, fontSize: 13, color: 'var(--v2-ink-3)' }}>
                  Description
                </div>
                <p style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--v2-ink-2)', margin: 0 }}>
                  {item.description}
                </p>
              </div>
            ) : null}

            {/* ===== Localisation : verrouillée jusqu'à la transaction ===== */}
            <div className="v2-loc-card">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 8,
                  fontSize: 11,
                }}
              >
                {positionItem ? (
                  <span className="v2-loc-live"><i />En direct</span>
                ) : (
                  <span className="v2-muted" style={{ fontWeight: 700 }}>Inactif</span>
                )}
                <span style={{ fontWeight: 600 }}>Position du vendeur</span>
              </div>

              {positionItem ? (
                <div className="v2-muted" style={{ fontSize: 12 }}>
                  <Icon name="pin" size={13} />{' '}
                  {positionItem.lat.toFixed(4)}, {positionItem.lng.toFixed(4)}
                  <div style={{ fontSize: 10, marginTop: 4, opacity: .7 }}>
                    Mis à jour à la publication — le suivi temps réel s'active pendant la transaction.
                  </div>
                </div>
              ) : null}

              {/* ===== CARTE LIVE : positions reelles pendant la transaction ===== */}
              {positions && (() => {
                const pts = positions?.positions || positions?.points || {};
                const keys = Object.keys(pts);
                if (!keys.length) return null;
                const lats = keys.map((k) => Number(pts[k]?.lat ?? pts[k]?.latitude));
                const lngs = keys.map((k) => Number(pts[k]?.lng ?? pts[k]?.longitude));
                const allLa = [...lats, positionItem?.lat || 0].filter(Boolean);
                const allLn = [...lngs, positionItem?.lng || 0].filter(Boolean);
                const minLa = Math.min(...allLa) - 0.001, maxLa = Math.max(...allLa) + 0.001;
                const minLn = Math.min(...allLn) - 0.001, maxLn = Math.max(...allLn) + 0.001;
                const proj = (lat: number, lng: number) => ({
                  x: 16 + ((lng - minLn) / Math.max(maxLn - minLn, 1e-6)) * 268,
                  y: 156 - ((lat - minLa) / Math.max(maxLa - minLa, 1e-6)) * 140,
                });
                const colors = ['#007AFF', '#10b981', '#f5b544', '#f43f5e'];
                const proche = Boolean(positions?.proche ?? positions?.close);
                return (
                  <div style={{ marginTop: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          onClick={() => setMapMode('plan')}
                          style={{ fontSize: 10, fontWeight: 700, padding: '4px 10px', borderRadius: 8, border: 'none', cursor: 'pointer', background: mapMode === 'plan' ? '#007AFF' : 'rgba(255,255,255,.08)', color: '#fff' }}
                        >Plan</button>
                        <button
                          onClick={() => setMapMode('sat')}
                          style={{ fontSize: 10, fontWeight: 700, padding: '4px 10px', borderRadius: 8, border: 'none', cursor: 'pointer', background: mapMode === 'sat' ? '#007AFF' : 'rgba(255,255,255,.08)', color: '#fff' }}
                        >Satellite</button>
                      </div>
                      <span style={{ marginLeft: 'auto', fontSize: 10, color: proche ? '#10b981' : '#9aa0aa', fontWeight: 700 }}>
                        {proche ? 'À moins de 3 m' : `${keys.length} position${keys.length > 1 ? 's' : ''}`}
                      </span>
                    </div>
                    <svg viewBox="0 0 300 170" style={{ width: '100%', height: 150, borderRadius: 12, display: 'block', background: mapMode === 'plan' ? '#0d1f33' : '#2a4528' }}>
                      {mapMode === 'plan' ? (
                        <g stroke="#294563" strokeWidth="3" fill="none" opacity=".8">
                          <path d="M0 60H300M0 110H300M80 0V170M170 0V170M240 0V170" />
                        </g>
                      ) : (
                        <g stroke="#bdb8aa" strokeWidth="4" fill="none">
                          <path d="M0 60H300M0 110H300M80 0V170M170 0V170M240 0V170" />
                        </g>
                      )}
                      {positionItem && (() => {
                        const p = proj(positionItem.lat, positionItem.lng);
                        return <circle cx={p.x} cy={p.y} r={7} fill="#f43f5e" stroke="#fff" strokeWidth={2} />;
                      })()}
                      {keys.map((k, i) => {
                        const lat = Number(pts[k]?.lat ?? pts[k]?.latitude);
                        const lng = Number(pts[k]?.lng ?? pts[k]?.longitude);
                        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
                        const p = proj(lat, lng);
                        return <circle key={k} cx={p.x} cy={p.y} r={6} fill={colors[i % 4]} stroke="#fff" strokeWidth={1.5} />;
                      })}
                    </svg>
                  </div>
                );
              })()}
              {!(positionItem) && (
                <div className="v2-loc-lock">
                  <div className="v2-lk">
                    <Icon name="lock" size={14} /> Localisation verrouillée
                  </div>
                  <div className="v2-ls">
                    Elle s'active automatiquement quand l'item est réservé : l'acheteur clique sur{' '}
                    <b>Acheter</b> et le vendeur accepte de <b>lancer la discussion</b>.
                  </div>
                  <div className="v2-loc-steps">
                    <span className="v2-loc-step">① Acheteur : Acheter</span>
                    <span className="v2-loc-step">② Vendeur : Confirmer</span>
                  </div>
                </div>
              )}
            </div>

            {/* ===== Note séquestre ===== */}
            <div className="v2-note-escrow">
              <Icon name="info" size={18} />
              <div>
                Paiement sécurisé : les fonds sont séquestrés par UQ jusqu'à la remise en main propre.
              </div>
            </div>

          </div>
        </div>
      )}

      <MarketplaceWizard txId={txId} onClose={() => setTxId(null)} />

      <PinSheet
        open={pinNetworkOpen}
        onClose={() => setPinNetworkOpen(false)}
        title="Ajouter au réseau"
        subtitle={sellerUq ? `Demande à ${sellerUq}` : undefined}
        onSubmit={async (pin: string) => {
          await integrerReseau(pin);
        }}
      />

      <PublicProfileSheet
        pseudo={profilOuvert && sellerUq ? sellerUq : ''}
        onClose={() => setProfilOuvert(false)}
        onContact={
          sellerUq
            ? () => {
                setProfilOuvert(false);
                onMessage(sellerUq, item || undefined);
              }
            : undefined
        }
      />
    </>
  );
}
