import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/ui/Icon';
import { createZandoItem, publishZandoItem } from '../foundation/api';
import '../foundation/theme.css';

/** Zando Studio — 7 ecrans, textes courts, fonctions reelles. */

type Step = 1 | 2 | 3 | 4 | 5 | 6 | 7;

const CATEGORIES = [
  'Tech & Services', 'Loisirs', 'Voyage', 'Sport',
  'Musique', 'Gastronomie', 'Bien-être', 'Culture',
];

const FILTERS = [
  { f: 'none', label: 'Naturel' },
  { f: 'brightness(1.06) contrast(1.05)', label: 'Lumière' },
  { f: 'sepia(0.11) saturate(1.1) brightness(1.02)', label: 'Chaleur' },
  { f: 'contrast(1.13) saturate(1.06)', label: 'Netteté' },
];

const QUICK = [5, 20, 50, 100];
const MAP_ICONS: Record<string, string> = {
  'Tech & Services': 'smartphone', 'Loisirs': 'gamepad', 'Voyage': 'rocket',
  'Sport': 'target', 'Musique': 'music', 'Gastronomie': 'utensils',
  'Bien-être': 'heart', 'Culture': 'film',
};

export function StudioScreen({ onClose, onPublish }: { onClose?: () => void; onPublish?: () => void }) {
  const [step, setStep] = useState<Step>(1);
  const [intent, setIntent] = useState<'Produit' | 'Service'>('Produit');
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video' | ''>('');
  const [camOn, setCamOn] = useState(false);
  const [filter, setFilter] = useState('none');
  const [category, setCategory] = useState('Tech & Services');
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [price, setPrice] = useState('');
  const [location, setLocation] = useState('');
  const [gpsShared, setGpsShared] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [mapMode, setMapMode] = useState<'plan' | 'sat'>('plan');
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');
  const [published, setPublished] = useState(false);
  const [permMsg, setPermMsg] = useState('');
  // ===== Brouillon auto-sauvegarde (survit a la fermeture) =====
  const DRAFT_KEY = 'uq_zs_draft';
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d?.step) setStep(Math.min(Math.max(d.step, 1), 7) as Step);
      if (d?.intent) setIntent(d.intent);
      if (d?.title) setTitle(d.title);
      if (d?.desc) setDesc(d.desc);
      if (d?.price) setPrice(d.price);
      if (d?.location) setLocation(d.location);
      if (d?.category) setCategory(d.category);
    } catch { /* brouillon corrompu : on repart propre */ }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ step, intent, title, desc, price, location, category }));
      } catch { /* quota : ignorer */ }
    }, 400);
    return () => clearTimeout(t);
  }, [step, intent, title, desc, price, location, category]);

  const clearDraft = () => { try { localStorage.removeItem(DRAFT_KEY); } catch {} };

  const fileRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCam = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamOn(false);
  };

  // ===== Permissions + fonctions reelles =====
  const openCamera = async () => {
    setPermMsg('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }, audio: false,
      });
      streamRef.current = stream;
      setCamOn(true);
      setTimeout(() => { if (videoRef.current) videoRef.current.srcObject = stream; }, 0);
    } catch {
      setPermMsg('Caméra refusée — utilise « Importer ».');
    }
  };

  const capturePhoto = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) { setPermMsg('Caméra pas prête.'); return; }
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d')?.drawImage(v, 0, 0);
    setMediaUrl(c.toDataURL('image/jpeg', 0.85));
    setMediaType('image');
    stopCam();
  };

  const onFile = (f: File | undefined) => {
    if (!f) return;
    setMediaUrl(URL.createObjectURL(f));
    setMediaType(f.type.startsWith('video') ? 'video' : 'image');
    stopCam();
  };

  const askGps = () => {
    setPermMsg('');
    if (!navigator.geolocation) { setPermMsg('GPS indisponible.'); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsShared(true);
        setPermMsg('Position OK.');
      },
      () => setPermMsg('GPS refusé — quartier seul suffit.'),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  };

  const pickIntent = (t: 'Produit' | 'Service') => {
    setIntent(t);
    setTitle(t === 'Service' ? 'Réparation smartphone' : '');
    setDesc('');
    setPrice(t === 'Service' ? '25' : '');
    setStep(2); // choix = action : on avance direct
  };

  const next = () => {
    setError(''); setPermMsg('');
    if (step === 4 && (!title.trim() || !desc.trim())) { setError('Titre + description requis.'); return; }
    if (step === 5 && (!price || Number(price) <= 0)) { setError('Prix requis.'); return; }
    if (step === 6 && !location.trim()) { setError('Quartier requis.'); return; }
    if (step < 7) setStep((step + 1) as Step);
    else void publish();
  };

  const publish = async () => {
    setPublishing(true); setError('');
    try {
      const meta: Record<string, unknown> = { type_produit: intent === 'Service' ? 'service' : 'physique' };
      if (coords && (coords.lat !== 0 || coords.lng !== 0)) {
        meta.latitude = coords.lat; meta.longitude = coords.lng;
      }
      const created = await createZandoItem({
        type: intent === 'Service' ? 'service' : 'produit',
        title: title.trim(),
        description: [desc.trim(), location.trim() ? `📍 ${location.trim()}` : ''].filter(Boolean).join('\n'),
        subtitle: '',
        price_borb: Number(price) || 0,
        price_usd: 0,
        category,
        media_urls: mediaUrl ? JSON.stringify([mediaUrl]) : '[]',
        ...meta,
      });
      if (!created?.item_id) { setError(created?.message || 'Création impossible.'); setPublishing(false); return; }
      await publishZandoItem(created.item_id);
      setPublished(true); clearDraft(); onPublish?.();
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Erreur réseau.');
    } finally { setPublishing(false); }
  };

  const head = (t: string, s?: string) => (
    <div className="zs-head-block" style={{ marginBottom: 14 }}>
      <h1 className="zs-title-xl">{t}</h1>
      {s && <p className="zs-subtitle">{s}</p>}
    </div>
  );

  if (published) {
    return (
      <div className="zs-root uq-empty-state">
        <Icon name="checkCircle" size={56} tone="success" />
        <h2 style={{ fontSize: 22, fontWeight: 800, margin: '12px 0 6px' }}>Annonce en ligne</h2>
        <button className="zs-btn-primary" style={{ width: '100%', maxWidth: 270, marginTop: 18 }} onClick={onClose}>Terminer</button>
      </div>
    );
  }

  return (
    <div className="zs-root uq-shell">
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px 8px' }}>
        <button className="zs-icon-circle" style={{ visibility: step === 1 ? 'hidden' : 'visible' }} onClick={() => { stopCam(); setStep((step - 1) as Step); }} aria-label="Retour">
          <Icon name="arrowLeft" size={18} />
        </button>
        <span style={{ fontSize: 12, color: '#9aa0aa', fontWeight: 600 }}>{step} / 7</span>
        <button className="zs-draft-pill" onClick={() => { clearDraft(); onClose?.(); }}>Brouillon</button>
      </header>

      <main className="uq-content" style={{ flex: 1, overflowY: 'auto', paddingTop: 0 }}>
        {/* 1 — Intention */}
        {step === 1 && (
          <section className="zs-screen zs-active">
            {head('Que publier ?', 'Produit ou service')}
            <div className="zs-intent-stack">
              <button type="button" className={`zs-intent-card zs-prod ${intent === 'Produit' ? 'zs-selected' : ''}`} onClick={() => pickIntent('Produit')}>
                <div className="zs-ico-box"><Icon name="package" size={24} /></div>
                <div><h2>Produit</h2><p>Objet physique, remis en main propre.</p></div>
              </button>
              <button type="button" className={`zs-intent-card zs-serv ${intent === 'Service' ? 'zs-selected' : ''}`} onClick={() => pickIntent('Service')}>
                <div className="zs-ico-box"><Icon name="wrench" size={24} /></div>
                <div><h2>Service</h2><p>Réparation, prestation sur place.</p></div>
              </button>
            </div>
          </section>
        )}

        {/* 2 — Visuel */}
        {step === 2 && (
          <section className="zs-screen zs-active">
            {head('Visuel', 'Photo ou vidéo')}
            <div className="zs-stage-frame">
              <div className="zs-reticle" />
              <div className="zs-stage-hud"><span className="zs-hud-chip">{camOn ? 'Caméra active' : 'Studio prêt'}</span></div>
              <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', background: '#000' }}>
                {camOn ? (
                  <video ref={videoRef} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : mediaUrl ? (
                  mediaType === 'video'
                    ? <video src={mediaUrl} autoPlay muted loop playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', filter: filter === 'none' ? undefined : filter }} />
                    : <img src={mediaUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', filter: filter === 'none' ? undefined : filter }} />
                ) : (
                  <Icon name="image" size={44} tone="muted" />
                )}
              </div>
            </div>
            <div className="zs-cam-controls">
              <div className="zs-shutter-dock">
                <label className="zs-tool-chip"><Icon name="image" size={15} /> Importer
                  <input ref={fileRef} type="file" accept="image/*,video/*" style={{ display: 'none' }} onChange={(e) => onFile(e.target.files?.[0])} />
                </label>
                <button type="button" className={`zs-shutter-ring ${camOn ? 'zs-is-video' : ''}`} onClick={camOn ? capturePhoto : openCamera} aria-label="Capturer">
                  <span className="zs-shutter-core" />
                </button>
                <button type="button" className="zs-tool-chip" onClick={camOn ? stopCam : openCamera}>
                  <Icon name={camOn ? 'x' : 'camera'} size={15} /> {camOn ? 'Stop' : 'Caméra'}
                </button>
              </div>
            </div>
            {mediaUrl && !camOn && (
              <div className="zs-soft-editor">
                <div className="zs-presets-row">
                  {FILTERS.map(({ f, label }) => (
                    <button key={f} type="button" className={`zs-preset-btn ${filter === f ? 'zs-active' : ''}`} onClick={() => setFilter(f)}>{label}</button>
                  ))}
                </div>
              </div>
            )}
            {permMsg && <p style={{ color: '#f5b544', fontSize: 12, textAlign: 'center', marginTop: 8 }}>{permMsg}</p>}
          </section>
        )}

        {/* 3 — Catégorie */}
        {step === 3 && (
          <section className="zs-screen zs-active">
            {head('Catégorie')}
            <div className="zs-cat-grid">
              {CATEGORIES.map((c) => (
                <button key={c} type="button" className={`zs-cat-tile ${category === c ? 'zs-selected' : ''}`} onClick={() => setCategory(c)}>
                  <span className="zs-c-dot"><Icon name={MAP_ICONS[c] as any} size={15} /></span>{c}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 4 — Titre & description */}
        {step === 4 && (
          <section className="zs-screen zs-active">
            {head('Annonce')}
            <div className="zs-input-group">
              <div className="zs-label-bar"><span>Titre</span><span>{title.length}/50</span></div>
              <input type="text" className="zs-field-box" maxLength={50} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="iPhone 17 Air" />
            </div>
            <div className="zs-input-group">
              <div className="zs-label-bar"><span>Description</span></div>
              <textarea className="zs-area-box" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Décrivez en 2-3 phrases…" />
            </div>
          </section>
        )}

        {/* 5 — Prix */}
        {step === 5 && (
          <section className="zs-screen zs-active">
            {head('Prix', 'En dollars')}
            <div className="zs-price-center">
              <div className="zs-amount-card"><span>$</span>
                <input type="number" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" />
              </div>
              <div className="zs-quick-chips">
                {QUICK.map((q) => (
                  <button key={q} type="button" className="zs-q-chip" onClick={() => setPrice(String((Number(price) || 0) + q))}>+{q}$</button>
                ))}
              </div>
              <div className="zs-escrow-shield">
                <Icon name="shield" size={20} tone="success" />
                <div><strong>Séquestre UQ</strong> — fonds bloqués jusqu’à la remise.</div>
              </div>
            </div>
          </section>
        )}

        {/* 6 — Lieu */}
        {step === 6 && (
          <section className="zs-screen zs-active">
            {head('Lieu de remise', 'Quartier suffit')}
            <div className="zs-input-group">
              <input type="text" className="zs-field-box" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Kalemie / Kichanga" />
            </div>
            <button type="button" className="zs-tool-chip" style={{ marginBottom: 10 }} onClick={askGps}>
              <Icon name="pin" size={15} /> {gpsShared ? 'GPS ✓' : 'Partager ma position'}
            </button>
            <div className="zs-map-shell">
              <div className="zs-map-canvas">
                <div className="zs-map-tabs">
                  <button type="button" className={mapMode === 'plan' ? 'zs-on' : ''} onClick={() => setMapMode('plan')}>Plan</button>
                  <button type="button" className={mapMode === 'sat' ? 'zs-on' : ''} onClick={() => setMapMode('sat')}>Satellite</button>
                </div>
                <svg viewBox="0 0 300 170" preserveAspectRatio="xMidYMid slice">
                  {mapMode === 'plan' ? (
                    <g><rect width="300" height="170" fill="#0d1f33" /><g stroke="#294563" strokeWidth="3" fill="none" opacity=".8"><path d="M0 60H300M0 110H300M80 0V170M170 0V170M240 0V170" /></g></g>
                  ) : (
                    <g><rect width="300" height="170" fill="#2a4528" /><path d="M190 0L200 85C230 130 190 160 240 170" stroke="#1b5273" strokeWidth="22" fill="none" /><g stroke="#bdb8aa" strokeWidth="4" fill="none"><path d="M0 60H300M0 110H300M80 0V170M170 0V170M240 0V170" /></g></g>
                  )}
                  <g transform="translate(210 75)">
                    <circle r="10" fill="#f43f5e" opacity=".45" /><circle r="6" fill="#f43f5e" stroke="#fff" strokeWidth="2" />
                  </g>
                </svg>
              </div>
            </div>
            <div className="zs-privacy-card">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Icon name="lock" size={16} tone={gpsShared ? 'success' : 'warning'} />
                <span style={{ fontSize: 12 }}>{gpsShared ? 'Position partagée' : 'GPS privé par défaut'}</span>
              </div>
            </div>
            {permMsg && <p style={{ color: '#f5b544', fontSize: 12, textAlign: 'center', marginTop: 8 }}>{permMsg}</p>}
          </section>
        )}

        {/* 7 — Aperçu */}
        {step === 7 && (
          <section className="zs-screen zs-active">
            {head('Aperçu')}
            <div className="zs-zando-preview">
              <div className="zs-zp-hero">
                <div className="zs-zp-seller">
                  <div className="zs-zp-avatar">{(title || 'U')[0].toUpperCase()}</div>
                  <div style={{ lineHeight: 1.15 }}>
                    <div style={{ fontSize: 11, fontWeight: 600 }}>vous</div>
                    <div style={{ fontSize: 9, color: '#cbd5e1' }}>Vendeur · Zando</div>
                  </div>
                </div>
              </div>
              <div className="zs-zp-body">
                <div className="zs-zp-header">
                  <div>
                    <div style={{ fontSize: 12, color: '#94a3b8' }}>{intent} · {category}</div>
                    <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-.5px' }}>{title || '—'}</div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: '#007AFF', marginTop: 2 }}>${price || '0'}</div>
                  </div>
                  <div className="zs-zp-buy-btn"><Icon name="shoppingCart" size={18} /></div>
                </div>
                <p style={{ fontSize: 12.5, lineHeight: 1.45, color: '#e2e8f0', margin: '8px 0' }}>{desc || '—'}</p>
                <div className="zs-zp-loc-box">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, color: '#f8fafc' }}>
                    <Icon name="lock" size={14} tone="warning" /> {gpsShared ? 'Position partagée' : 'Localisation privée'}
                  </div>
                  <div style={{ fontSize: 11, color: '#fecdd3', marginTop: 2 }}>
                    <Icon name="pin" size={12} /> {location || '—'}
                  </div>
                </div>
                <div className="zs-zp-escrow-box">
                  <Icon name="shield" size={18} tone="success" />
                  <div>Paiement sécurisé par séquestre UQ.</div>
                </div>
              </div>
            </div>
          </section>
        )}

        {(error || permMsg) && <p style={{ color: error ? '#f43f5e' : '#f5b544', fontSize: 12.5, textAlign: 'center', marginTop: 10 }}>{error || permMsg}</p>}
      </main>

      {step > 1 && (
        <footer className="uq-dock" style={{ position: 'fixed', bottom: 'calc(14px + env(safe-area-inset-bottom,0px))', display: 'flex', gap: 10, justifyContent: 'center', zIndex: 50 }}>
          <button className="zs-btn-secondary" style={{ flex: 1 }} onClick={() => { stopCam(); setStep((step - 1) as Step); }}>Retour</button>
          <button className="zs-btn-primary zs-publish" style={{ flex: 2 }} disabled={publishing} onClick={next}>
            {publishing ? '…' : step === 7 ? 'Publier' : 'Continuer'}
          </button>
        </footer>
      )}
    </div>
  );
}

export default StudioScreen;
