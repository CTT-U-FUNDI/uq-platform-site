import { useEffect, useState } from 'react';
import apiClient from '../../api/client';
import { Icon } from '../../components/ui/Icon';
import '../foundation/theme.css';

/**
 * Fiche item Zando (zando_apercu.html) — escrow + moteur localisation REEL.
 * Backend : /api/zando/item/{id}, /api/marketplace/* (serveur = source de verite).
 */

interface Item {
  id?: string; item_id?: string; titre?: string; title?: string;
  description?: string; prix?: number; price?: number; prix_usd?: number;
  media_urls?: string; image?: string; vendeur?: string; seller?: string; shop_id?: string;
  vendeur_uq?: string; seller_uq?: string; vendeur_id?: string; seller_id?: string;
  pseudo?: string; categorie?: string; category?: string; type_produit?: string;
  price_usd?: number; price_borb?: number;
  latitude?: number; longitude?: number; sold?: boolean; statut?: string;
}

interface Tx {
  id: number; statut?: string; role?: string; code_livraison?: string;
  montant?: number; points_total?: number;
}

// Le backend enveloppe parfois les reponses en {status, data}.
const unwrap = <T,>(p: Promise<{ data: T }>) =>
  p.then((r) => {
    const body: any = r.data;
    if (body && typeof body === 'object' && 'status' in body && body.data !== undefined && body.data !== null) {
      return body.data as T;
    }
    return body as T;
  });

export function ItemScreen({ itemId, onBack }: { itemId: string; onBack?: () => void }) {
  const [item, setItem] = useState<Item | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tx, setTx] = useState<Tx | null>(null);
  const [pin, setPin] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [locOpen, setLocOpen] = useState(false);
  const [gpsMessage, setGpsMessage] = useState('');
  const [distInfo, setDistInfo] = useState<{ km: number; min: number } | null>(null);
  const [positions, setPositions] = useState<any[] | null>(null);
  const [proche, setProche] = useState(false);

  // ===== Chargement item =====
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const d = await unwrap(apiClient.get(`/api/zando/item/${encodeURIComponent(itemId)}`));
        if (alive) setItem((d as any)?.item || (d as any) || null);
      } catch (e: any) {
        if (alive) setError(e?.response?.data?.message || 'Item introuvable.');
      } finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [itemId]);

  /* ===== Distance + itinéraire : position du vendeur vs la mienne ===== */
  useEffect(() => {
    const lat = Number((item as any)?.latitude);
    const lng = Number((item as any)?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return;
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        apiClient.get('/api/geo/distance', {
          params: { lat1: pos.coords.latitude, lon1: pos.coords.longitude, lat2: lat, lon2: lng },
        }).then((r) => {
          const d = (r.data as any)?.data || r.data;
          if (d?.distance_km != null) setDistInfo({ km: d.distance_km, min: d.duree_min || 0 });
        }).catch(() => {});
      },
      () => {},
      { enableHighAccuracy: false, maximumAge: 60000, timeout: 8000 },
    );
  }, [item]);

  /* ===== Positions live des acteurs de la transaction (toutes les 15 s) ===== */
  useEffect(() => {
    if (!tx?.id) { setPositions(null); setProche(false); return; }
    let alive = true;
    const pull = () => {
      apiClient.get(`/api/marketplace/${tx.id}/positions`)
        .then((r) => {
          if (!alive) return;
          const d = (r.data as any)?.data || r.data;
          if (d?.positions) setPositions(d.positions);
          if (d?.proche != null) setProche(Boolean(d.proche));
        })
        .catch(() => {});
    };
    pull();
    const t = window.setInterval(pull, 15000);
    return () => { alive = false; window.clearInterval(t); };
  }, [tx?.id]);

  const itineraire = () => {
    const lat = Number((item as any)?.latitude);
    const lng = Number((item as any)?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    // L'app cartographique de l'appareil trace l'itinéraire réel.
    window.open(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`, '_blank');
  };

  useEffect(() => {
    if (!locOpen || !tx?.id) return;
    if (!navigator.geolocation) {
      setGpsMessage('La géolocalisation n’est pas disponible sur cet appareil.');
      return;
    }
    let last = 0;
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const now = Date.now();
        if (now - last < 20000) return;
        last = now;
        apiClient.post(`/api/marketplace/${tx.id}/gps`, {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        }).then(() => setGpsMessage('Position transmise pour cette transaction.'))
          .catch(() => setGpsMessage('Impossible de transmettre la position.'));
      },
      () => setGpsMessage('Autorisez la localisation dans le navigateur pour la partager.'),
      { enableHighAccuracy: true, maximumAge: 15000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [locOpen, tx?.id]);

  const post = async (path: string, body?: any) => {
    setBusy(true); setError('');
    try {
      const d = await unwrap(apiClient.post(path, body));
      return d;
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Erreur réseau.');
      return null;
    } finally { setBusy(false); }
  };

  const img = (() => {
    try { const m = JSON.parse(item?.media_urls || '[]'); return Array.isArray(m) ? m[0] : ''; } catch { return ''; }
  })();
  const titre = item?.titre || item?.title || 'Annonce';
  const prix = item?.price_usd ?? item?.prix_usd ?? item?.prix ?? item?.price ?? 0;
  const prixBorb = item?.price_borb;
  const vendeur = item?.vendeur || item?.seller || item?.pseudo || item?.shop_id || 'Vendeur';
  const cat = item?.categorie || item?.category || 'Produit';
  const vendeurInitial = (vendeur || 'V')[0].toUpperCase();
  const vendeurUq = [item?.vendeur_uq, item?.seller_uq, item?.vendeur_id, item?.seller_id, item?.shop_id, item?.vendeur, item?.seller]
    .find((value) => typeof value === 'string' && /^UQ-[A-Z0-9-]+$/i.test(value.trim()))?.trim().toUpperCase() || '';
  const currentUq = localStorage.getItem('uq_number')?.trim().toUpperCase() || '';
  const estVendeur = Boolean(vendeurUq && currentUq && vendeurUq === currentUq);

  const acheter = async () => {
    if (!item) return;
    if (!localStorage.getItem('uq_token')) { setError('Connectez-vous pour acheter cet article.'); return; }
    if (estVendeur) { setError('Vous ne pouvez pas acheter votre propre article.'); return; }
    if (item.sold || item.statut === 'vendu') { setError('Cet article a déjà été vendu.'); return; }
    if (!vendeurUq) { setError('Le numéro UQ du vendeur est indisponible.'); return; }
    const amount = Number(prixBorb);
    if (!Number.isSafeInteger(amount) || amount <= 0) { setError('Le montant en BORB de cet article est indisponible.'); return; }
    const d = await post('/api/marketplace/transactions', {
      produit_id: String(item.item_id || item.id),
      type_produit: item.type_produit || 'physique',
      vendeur: vendeurUq,
      points_total: amount,
      points_livraison: 0,
      devise: 'BORB',
    });
    const id = (d as any)?.id;
    if (id) setTx({ id });
  };

  const payer = async () => {
    if (!tx || pin.length < 4) { setError('PIN requis.'); return; }
    const d = await post(`/api/marketplace/${tx.id}/payer`, { pin });
    if (d) setTx({ ...tx, ...(d as any) });
  };

  const action = async (a: 'livre' | 'recoit' | 'code' | 'litige' | 'annuler') => {
    if (!tx) return;
    const body = a === 'code' ? { code } : undefined;
    const d = await post(`/api/marketplace/${tx.id}/action`, { action: a, ...(body || {}) });
    if (d) setTx({ ...tx, ...(d as any) });
  };

  return (
    <div className="zs-root uq-shell">
      {/* Topbar */}
      <header style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px' }}>
        <button className="zs-icon-circle" onClick={onBack} aria-label="Retour"><Icon name="arrowLeft" size={18} /></button>
        <span style={{ fontSize: 13, fontWeight: 700, flex: 1 }}>Zando</span>
        <button className="zs-glass-btn" style={{ width: 36, height: 36, borderRadius: 10 }} aria-label="Partager"><Icon name="share" size={16} /></button>
      </header>

      {loading ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#9aa0aa', fontSize: 13 }}>Chargement…</div>
      ) : !item ? (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#f43f5e', fontSize: 13 }}>{error || 'Introuvable'}</div>
      ) : (
        <main style={{ flex: 1, overflowY: 'auto', padding: '0 14px 110px' }}>
          {/* Hero */}
          <div className="zs-stage-frame" style={{ height: 260, borderRadius: 18, marginBottom: 12 }}>
            {img ? <img src={img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Icon name="image" size={48} tone="muted" />}
            {/* Pilule vendeur */}
            <div style={{ position: 'absolute', left: 10, bottom: 10, display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px 6px 6px', borderRadius: 999, background: 'rgba(18,18,26,0.82)', backdropFilter: 'blur(14px)', border: '1px solid rgba(255,255,255,0.12)' }}>
              <div style={{ width: 26, height: 26, borderRadius: '50%', background: 'linear-gradient(135deg,#007AFF,#10b981)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800 }}>{vendeurInitial}</div>
              <div style={{ lineHeight: 1.1 }}>
                <div style={{ fontSize: 11, fontWeight: 700 }}>{vendeur}</div>
                <div style={{ fontSize: 9, color: '#9aa0aa' }}>Vendeur · Zando</div>
              </div>
            </div>
          </div>

          {/* Titre + prix */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 11, color: '#9aa0aa', marginBottom: 2 }}>{cat} {item.sold || item.statut === 'vendu' ? '· 🔒 Vendu' : ''}</div>
              <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-.5px' }}>{titre}</div>
              <div style={{ fontSize: 17, fontWeight: 700, color: '#007AFF', marginTop: 2 }}>
                {Number.isFinite(Number(prix)) && Number(prix) > 0 ? `$${Number(prix).toFixed(2)}` : 'Prix sur demande'}
              </div>
              {Number.isFinite(Number(prixBorb)) && Number(prixBorb) > 0 && (
                <div style={{ fontSize: 11, color: '#9aa0aa', marginTop: 2 }}>{Number(prixBorb).toLocaleString()} BORB</div>
              )}
            </div>
            <button className="zs-zp-buy-btn" style={{ width: 44, height: 44, borderRadius: 14 }} onClick={acheter} disabled={busy || estVendeur || Boolean(item.sold) || item.statut === 'vendu'} aria-label="Acheter">
              <Icon name="shoppingCart" size={20} />
            </button>
          </div>

          {/* Description */}
          {item.description && (
            <div style={{ marginTop: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#9aa0aa', marginBottom: 4 }}>Description</div>
              <p style={{ fontSize: 13, lineHeight: 1.5, color: '#cbd5e1', margin: 0, whiteSpace: 'pre-line' }}>{item.description}</p>
            </div>
          )}

          {/* Localisation */}
          <div className="zs-zp-loc-box" style={{ marginTop: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, color: '#f8fafc', marginBottom: 4 }}>
              <Icon name="lock" size={15} tone="warning" />
              <span>{locOpen ? 'Partage de position activé' : 'Position non partagée'}</span>
              <button className="zs-tool-chip" style={{ marginLeft: 'auto', minHeight: 30, fontSize: 11 }} onClick={() => { setGpsMessage(''); setLocOpen((v) => !v); }} disabled={!tx}>
                {locOpen ? 'Arrêter' : 'Partager'}
              </button>
            </div>
            <div style={{ fontSize: 11, color: '#9aa0aa' }}>
              {tx ? gpsMessage || 'Votre position ne sera partagée qu’après votre accord.' : 'Créez une transaction avant de partager votre position.'}
            </div>
          </div>

          {/* Localisation vendeur : distance + itinéraire */}
          {((item as any)?.latitude != null && Number((item as any).latitude) !== 0) && (
            <div className="zs-zp-loc-box" style={{ marginTop: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icon name="pin" size={15} tone="warning" />
                <span style={{ fontSize: 12, fontWeight: 600, flex: 1 }}>
                  {distInfo ? `À ${distInfo.km} km · ~${distInfo.min} min` : 'Localisation disponible'}
                </span>
                <button className="zs-tool-chip" style={{ minHeight: 32, fontSize: 11 }} onClick={itineraire}>
                  Itinéraire
                </button>
              </div>
            </div>
          )}

          {/* Escrow note */}
          <div className="zs-zp-escrow-box" style={{ marginTop: 14 }}>
            <Icon name="shield" size={18} tone="success" />
            <div>Paiement sécurisé : fonds séquestrés par UQ jusqu’à la remise.</div>
          </div>

          {/* ===== PANNEAU TRANSACTION (escrow) ===== */}
          {tx && (
            <div className="zs-field-box" style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Icon name="shield" size={16} tone="success" />
                <span style={{ fontSize: 13, fontWeight: 700 }}>Transaction #{tx.id}</span>
                <span style={{ marginLeft: 'auto', fontSize: 11, color: '#9aa0aa' }}>{tx.statut || 'reservation'}</span>
              </div>

              {!tx.statut || tx.statut === 'reservation' ? (
                <>
                  <input className="zs-field-box" type="password" inputMode="numeric" placeholder="Code PIN" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} />
                  <button className="zs-btn-primary" disabled={busy} onClick={payer}>Payer (séquestre)</button>
                </>
              ) : null}

              {(tx.statut === 'payee' || tx.statut === 'confirme' || tx.statut === 'en_route') && (
                <>
                  <div style={{ fontSize: 12, color: '#9aa0aa' }}>En attente de livraison…</div>
                  <input className="zs-field-box" placeholder="Code de livraison" value={code} onChange={(e) => setCode(e.target.value)} />
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="zs-btn-secondary" style={{ flex: 1, minHeight: 44 }} onClick={() => action('livre')}>Livré</button>
                    <button className="zs-btn-primary" style={{ flex: 1, minHeight: 44 }} disabled={!code} onClick={() => action('recoit')}>Reçu</button>
                  </div>
                </>
              )}

              {/* Positions live des acteurs (acheteur / vendeur / livreur) */}
              {positions && positions.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 10px', borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}>
                  {proche && (
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#34d399' }}>● Les parties sont proches — rencontre possible</div>
                  )}
                  {positions.map((p: any) => (
                    <div key={p.uq} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: p.lat != null ? '#34d399' : '#64748b' }} />
                      <span style={{ fontWeight: 700, textTransform: 'capitalize' }}>{p.role}</span>
                      <span style={{ color: '#9aa0aa', marginLeft: 'auto' }}>
                        {p.lat != null ? 'Position partagée' : 'Hors ligne'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <button className="zs-btn-secondary" style={{ minHeight: 40, fontSize: 12 }} onClick={() => action('litige')}>Signaler un litige</button>
            </div>
          )}

          {error && <p style={{ color: '#f43f5e', fontSize: 12.5, textAlign: 'center', marginTop: 10 }}>{error}</p>}
        </main>
      )}

      {/* Dock */}
      <footer className="uq-dock" style={{ position: 'fixed', bottom: 'calc(14px + env(safe-area-inset-bottom,0px))', display: 'flex', gap: 8, zIndex: 50 }}>
        <button className="zs-btn-secondary" style={{ flex: 1 }} onClick={() => { setGpsMessage(''); setLocOpen((v) => !v); }} disabled={!tx}>
          <Icon name="pin" size={15} /> {locOpen ? 'Arrêter GPS' : 'Partager GPS'}
        </button>
        <button className="zs-btn-primary zs-publish" style={{ flex: 2 }} onClick={acheter} disabled={busy || Boolean(tx) || estVendeur || Boolean(item?.sold) || item?.statut === 'vendu'}>
          {tx ? 'Transaction en cours' : 'Acheter'}
        </button>
      </footer>
    </div>
  );
}

export default ItemScreen;
