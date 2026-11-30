import { useEffect, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import apiClient from '../../api/client';
import { Icon } from '../../components/ui/Icon';
import '../foundation/theme.css';

const UqConnexion = registerPlugin<{
  open(options: { token: string; uq: string }): Promise<void>;
}>('UqConnexion');

/**
 * Accueil Zando — topbar glass epinglee en haut (zando_apercu.html) :
 * menu categories | recherche IA | notifications / filtre / plus.
 */

export function HomeScreen({ onOpenItem }: { onOpenItem?: (id: string) => void }) {
  const [items, setItems] = useState<any[]>([]);
  const [loadingItems, setLoadingItems] = useState(true);
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Tout');
  const [notifOpen, setNotifOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [connexionError, setConnexionError] = useState('');

  const openConnexion = async () => {
    setConnexionError('');
    const token = localStorage.getItem('uq_token') || '';
    const uq = localStorage.getItem('uq_number') || '';
    if (!Capacitor.isNativePlatform()) {
      setConnexionError('La boutique Connexion est disponible dans l’application Android.');
      return;
    }
    try {
      await UqConnexion.open({ token, uq });
    } catch {
      setConnexionError('Boutique Connexion indisponible. Vérifie ta session et ta connexion.');
    }
  };

  useEffect(() => {
    let alive = true;
    apiClient.get('/api/zando/items')
      .then((r: any) => { if (alive) setItems(r.data?.items || []); })
      .catch(() => {})
      .finally(() => { if (alive) setLoadingItems(false); });
    return () => { alive = false; };
  }, []);

  const categories = ['Tout', ...new Set(items.map((item) => item.categorie || item.category).filter(Boolean))];
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleItems = items.filter((item) => {
    const category = item.categorie || item.category || '';
    const matchesCategory = selectedCategory === 'Tout' || category === selectedCategory;
    const searchable = [item.titre, item.title, item.description, category].filter(Boolean).join(' ').toLocaleLowerCase();
    return matchesCategory && (!normalizedQuery || searchable.includes(normalizedQuery));
  });

  return (
    <div className="zs-root uq-shell">
      {/* ===== TOPBAR racine (fixee en haut) ===== */}
      <header className="uq-header" style={{
        position: 'sticky', top: 0, zIndex: 40,
        display: 'flex', alignItems: 'center', gap: 8,
        background: 'linear-gradient(180deg,rgba(14,10,35,.98),rgba(14,10,35,.82) 75%,transparent)',
      }}>
        <button
          className="zs-glass-btn"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Catégories"
          style={{ width: 40, height: 40, borderRadius: 12, flex: 'none' }}
        >
          <Icon name="grid" size={18} />
        </button>

        <label className="zs-glass-btn" style={{
          flex: 1, height: 40, borderRadius: 12, display: 'flex', alignItems: 'center', gap: 8,
          padding: '0 12px', cursor: 'text',
        }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: '#70b0ff', fontSize: 11, fontWeight: 800 }}>
            <Icon name="sparkle" size={13} /> IA
          </span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un article"
            style={{ flex: 1, background: 'none', border: 'none', outline: 'none', color: '#fff', fontSize: 13 }}
          />
        </label>

        <div style={{ display: 'flex', gap: 8, flex: 'none' }}>
          <button
            className="zs-glass-btn"
            onClick={() => setNotifOpen((v) => !v)}
            aria-label="Notifications"
            style={{ width: 40, height: 40, borderRadius: 12, position: 'relative' }}
          >
            <Icon name="bell" size={18} />
            <span style={{ position: 'absolute', top: 8, right: 9, width: 7, height: 7, borderRadius: '50%', background: '#f43f5e' }} />
          </button>
          <button className="zs-glass-btn" onClick={() => setMenuOpen((v) => !v)} aria-label="Filtrer par catégorie" style={{ width: 40, height: 40, borderRadius: 12 }}>
            <Icon name="sliders" size={18} />
          </button>
        </div>
      </header>

      {/* ===== Panneau categories (deroule sous la topbar) ===== */}
      {menuOpen && (
        <div style={{
          position: 'sticky', top: 'calc(58px + env(safe-area-inset-top,0px))', zIndex: 39,
          margin: '8px 10px 0', borderRadius: 16, padding: 8,
          background: 'rgba(18,18,26,0.9)', backdropFilter: 'blur(16px)',
          border: '1px solid rgba(255,255,255,0.12)', boxShadow: '0 15px 35px rgba(0,0,0,0.6)',
          display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 6,
        }}>
          {categories.map((category) => (
            <button key={category} onClick={() => { setSelectedCategory(category); setMenuOpen(false); }} style={{
              background: selectedCategory === category ? 'rgba(0,122,255,0.28)' : 'rgba(255,255,255,0.06)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: 10, padding: '10px 4px', color: '#fff', fontSize: 11, fontWeight: 600, cursor: 'pointer',
            }}>{category}</button>
          ))}
        </div>
      )}

      {/* ===== Panneau notifications ===== */}
      {notifOpen && (
        <div style={{
          position: 'sticky', top: 'calc(58px + env(safe-area-inset-top,0px))', zIndex: 39,
          margin: '8px 10px 0', borderRadius: 16, padding: 14,
          background: 'rgba(18,18,26,0.9)', backdropFilter: 'blur(16px)',
          border: '1px solid rgba(255,255,255,0.12)',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 700 }}>Notifications</span>
            <button onClick={() => setNotifOpen(false)} style={{ background: 'none', border: 'none', color: '#9aa0aa', cursor: 'pointer' }}>
              <Icon name="x" size={16} />
            </button>
          </div>
          <div style={{ fontSize: 12, color: '#9aa0aa' }}>Aucune notification</div>
        </div>
      )}

      {/* ===== Corps : grille items Zando (GET /api/zando/items) ===== */}
      <main className="uq-content" style={{ flex: 1, overflowY: 'auto', paddingTop: 8 }}>
        <button
          type="button"
          onClick={openConnexion}
          style={{
            width: '100%', marginBottom: 12, padding: 14, color: '#fff', textAlign: 'left',
            background: 'linear-gradient(135deg, rgba(0,122,255,.24), rgba(34,197,94,.14))',
            border: '1px solid rgba(112,176,255,.35)', borderRadius: 16, cursor: 'pointer',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Icon name="wifi" size={28} tone="info" />
            <span style={{ flex: 1 }}>
              <strong style={{ display: 'block', fontSize: 14 }}>Boutique Connexion</strong>
              <span style={{ display: 'block', marginTop: 3, color: '#b8c4d9', fontSize: 11.5 }}>
                Partage et découvre de la connexion Wi-Fi
              </span>
            </span>
            <span style={{ color: '#70b0ff', fontSize: 12, fontWeight: 800 }}>Explorer</span>
          </span>
        </button>
        {connexionError ? (
          <div role="alert" style={{ marginBottom: 12, color: '#ffb4b4', fontSize: 12 }}>
            {connexionError}
          </div>
        ) : null}
        {loadingItems ? (
          <div style={{ textAlign: 'center', color: '#9aa0aa', fontSize: 13, paddingTop: 40 }}>Chargement…</div>
        ) : visibleItems.length === 0 ? (
          <div style={{ textAlign: 'center', color: '#9aa0aa', fontSize: 13, paddingTop: 40 }}>
            <Icon name="sparkle" size={40} tone="muted" />
            <div style={{ marginTop: 10 }}>{items.length === 0 ? 'Aucune annonce' : 'Aucun résultat pour ces filtres'}</div>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,1fr)', gap: 10 }}>
            {visibleItems.map((it: any) => {
              const id = String(it.item_id || it.id || '');
              let img = '';
              try { const m = JSON.parse(it.media_urls || '[]'); img = Array.isArray(m) ? m[0] : ''; } catch {}
              const prix = it.price_usd ?? it.prix_usd ?? it.prix ?? it.price;
              const prixBorb = it.price_borb;
              return (
                <button key={id} onClick={() => id && onOpenItem?.(id)} style={{
                  background: 'rgba(255,255,255,.05)', border: '1px solid rgba(255,255,255,.1)', borderRadius: 14,
                  overflow: 'hidden', textAlign: 'left', cursor: 'pointer', padding: 0, color: '#fff',
                }}>
                  <div style={{ height: 110, background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {img ? <img src={img} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <Icon name="image" size={26} tone="muted" />}
                  </div>
                  <div style={{ padding: '8px 10px' }}>
                    <div style={{ fontSize: 12, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.titre || it.title || 'Annonce'}</div>
                    <div style={{ fontSize: 11, color: '#007AFF', fontWeight: 700, marginTop: 2 }}>
                      {Number.isFinite(Number(prix)) && Number(prix) > 0 ? `$${Number(prix).toFixed(2)}` : Number(prixBorb) > 0 ? `${Number(prixBorb).toLocaleString()} BORB` : 'Prix sur demande'}
                    </div>
                    <div style={{ fontSize: 9, color: '#9aa0aa', marginTop: 1 }}>{it.categorie || it.category || ''}</div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

export default HomeScreen;
