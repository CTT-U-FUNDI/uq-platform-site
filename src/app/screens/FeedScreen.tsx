import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  listRecommendedItems,
  listZandoItems,
  listZandoCustomTypes,
  listShops,
  listShopItems,
  listFollowers,
  listFollowing,
  followUser,
  unfollowUser,
  interactZando,
  type ZandoItem,
} from '../../v2/lib/api';
import {
  parseMediaUrls,
  firstImageUrl,
  firstContentUrl,
  estVitrineBoutique,
  isVideoUrl,
} from '../../v2/lib/format';
import { useSession } from '../../v2/lib/session';
import { RefIcon } from '../../components/ui/RefIcon';
import '../../styles/uqref.css';

/**
 * Écran « Zando / Feed » — reproduction exacte du design de référence
 * (UQ FRONTEND/src/js/screens/feed.js + ui/cards.js) branchée sur la
 * vraie API : /api/zando/items/recommandes, /api/follow, interact item.
 * Aucune donnée simulée.
 */

type Slide =
  | { kind: 'item'; item: ZandoItem }
  | { kind: 'vitrine'; item: ZandoItem }
  | { kind: 'shop'; shop: ShopLite };

interface ShopLite {
  id: string;
  owner: string;
  name: string;
  description?: string;
  category?: string;
  photo?: string;
}

const usd = (n?: number) =>
  '$' + Number(n || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const borb = (n?: number) => Number(n || 0).toLocaleString('fr-FR') + ' BORB';
const priceOf = (item: ZandoItem) =>
  item.price_usd != null && item.price_usd > 0 ? usd(item.price_usd) : borb(item.price_borb);

const CAT_EMOJI: Record<string, string> = {
  food: '🍽️', tech: '📱', mode: '👗', transport: '🏍️', sante: '🩺',
  sport: '⚽', services: '🛠️', maison: '🏠', general: '📦',
};
const catEmoji = (c?: string) => CAT_EMOJI[String(c || '').toLowerCase()] || '📦';
const catLabel = (c?: string) => (c || 'Général').replace(/_/g, ' ');

const GRADS: [string, string][] = [
  ['#7c3aed', '#ec4899'], ['#0ea5e9', '#6366f1'], ['#f59e0b', '#ef4444'],
  ['#10b981', '#0ea5e9'], ['#ec4899', '#8b5cf6'], ['#f97316', '#eab308'],
];
const gradOf = (id: string) => {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return GRADS[h % GRADS.length];
};

export function FeedScreen({ onOpenItem }: { onOpenItem: (id: string) => void }) {
  const { uq, pseudo } = useSession();
  const [items, setItems] = useState<ZandoItem[]>([]);
  const [shops, setShops] = useState<ShopLite[]>([]);
  const [types, setTypes] = useState<{ id: string; name: string; emoji?: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [cat, setCat] = useState('all');
  const [recherche, setRecherche] = useState('');
  const [likes, setLikes] = useState<Set<string>>(new Set());
  const [follows, setFollows] = useState<Set<string>>(new Set());
  const [toasts, setToasts] = useState<{ id: number; msg: string }[]>([]);
  const [pop, setPop] = useState<null | { kind: 'cats' | 'tune' | 'bell'; anchor: DOMRect }>(null);
  const [sheet, setSheet] = useState<null | { kind: 'shop'; shop: ShopLite } | { kind: 'activity' } | { kind: 'search' }>(null);
  const [shopItems, setShopItems] = useState<ZandoItem[]>([]);
  const [askText, setAskText] = useState('');
  const [activity, setActivity] = useState<{ followers: number; following: number; pubs: number } | null>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const toastId = useRef(0);

  const toast = useCallback((msg: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, msg }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2400);
  }, []);

  const load = useCallback(async (q?: string) => {
    setLoading(true);
    try {
      const rec = await listRecommendedItems(q ? { recherche: q, limite: 60 } : { limite: 60 });
      const list = rec?.items?.length ? rec.items : (await listZandoItems())?.items || [];
      setItems(list.filter((i) => !i.sold));
    } catch {
      try {
        const all = await listZandoItems();
        setItems((all?.items || []).filter((i) => !i.sold));
      } catch { setItems([]); }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    listShops().then((s) =>
      setShops(s.slice(0, 12).map((x) => ({
        id: x.id, owner: x.owner, name: x.name, description: x.description,
        category: x.category, photo: x.presentation_photo,
      }))),
    ).catch(() => {});
    listZandoCustomTypes().then((r) =>
      setTypes((r?.types || []).map((t) => ({ id: t.id, name: t.name, emoji: t.emoji }))),
    ).catch(() => {});
  }, []);

  /* ---- slides : items + vitrine + boutiques réelles entrelacées ---- */
  const slides = useMemo<Slide[]>(() => {
    const filtered = cat === 'all' ? items : items.filter((i) => (i.category || 'general') === cat);
    const out: Slide[] = [];
    let si = 0;
    filtered.forEach((item, idx) => {
      out.push({ kind: estVitrineBoutique(item) ? 'vitrine' : 'item', item });
      // une boutique réelle toutes les 4 publications
      if (shops.length && idx > 0 && idx % 4 === 3 && shops[si]) {
        out.push({ kind: 'shop', shop: shops[si++] });
      }
    });
    return out;
  }, [items, cat, shops]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    items.forEach((i) => {
      const c = i.category || 'general';
      counts.set(c, (counts.get(c) || 0) + 1);
    });
    types.forEach((t) => { if (!counts.has(t.id)) counts.set(t.id, 0); });
    return [...counts.entries()].map(([id, n]) => ({ id, n }));
  }, [items, types]);

  /* ---- actions réelles ---- */
  const toggleLike = (item: ZandoItem) => {
    const on = !likes.has(item.id);
    setLikes((s) => { const n = new Set(s); on ? n.add(item.id) : n.delete(item.id); return n; });
    interactZando(item.id, 'like').catch(() => {});
  };

  const toggleFollow = async (who: string) => {
    const on = !follows.has(who);
    setFollows((s) => { const n = new Set(s); on ? n.add(who) : n.delete(who); return n; });
    try {
      if (on) await followUser(who); else await unfollowUser(who);
      toast(on ? `uq@${who} ajouté à ton réseau` : 'Retiré de ton réseau');
    } catch {
      setFollows((s) => { const n = new Set(s); on ? n.delete(who) : n.add(who); return n; });
      toast('Action réseau impossible pour le moment');
    }
  };

  const share = async (id: string, label: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/#/item/${id}`);
    } catch { /* clipboard indisponible */ }
    interactZando(id, 'share').catch(() => {});
    toast(`Lien copié · ${label}`);
  };

  const openPop = (kind: 'cats' | 'tune' | 'bell', e: React.MouseEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPop((p) => (p?.kind === kind ? null : { kind, anchor: r }));
  };

  const openShop = async (shop: ShopLite) => {
    setSheet({ kind: 'shop', shop });
    try {
      const r = await listShopItems(shop.id);
      setShopItems(r?.items || []);
    } catch { setShopItems([]); }
  };

  const openActivity = async () => {
    setSheet({ kind: 'activity' });
    if (!pseudo) return;
    try {
      const [fo, fi] = await Promise.all([
        listFollowers(pseudo, 1, 0).catch(() => null),
        listFollowing(pseudo, 1, 0).catch(() => null),
      ]);
      setActivity({
        followers: fo?.total ?? 0,
        following: fi?.total ?? 0,
        pubs: items.filter((i) => (i.seller_pseudo || i.seller_id) === pseudo || zandoIsMine(i)).length,
      });
    } catch { /* stats indisponibles */ }
  };

  const zandoIsMine = (i: ZandoItem) =>
    Boolean(uq && (i.seller_id === uq || i.shop_id === uq));

  const publishSearch = () => {
    const q = askText.trim();
    if (!q) { toast('Décris ce que tu cherches'); return; }
    try { localStorage.setItem('uq_recherche', JSON.stringify({ q, at: Date.now() })); } catch {}
    setRecherche(q);
    setSheet(null);
    load(q);
    toast('Recherche enregistrée · résultats filtrés');
  };

  /* ---------- rendu ---------- */
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', flexDirection: 'column', background: 'var(--bg, #0a0e18)' }}>
      {/* topbar — markup identique à feed.js */}
      <div className="top">
        <button className="tbtn" onClick={(e) => openPop('cats', e)} aria-label="Catégories"><RefIcon name="grid" /></button>
        <div className="search"><RefIcon name="search" />
          <input
            placeholder="Rechercher sur Zando…" autoComplete="off"
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const q = (e.target as HTMLInputElement).value.trim();
                setRecherche(q); load(q || undefined);
              }
            }}
          /><span className="ia">✦ IA</span>
        </div>
        <button className="tbtn" onClick={(e) => { setAskText(recherche); openPop('tune', e); }} aria-label="Ce que je cherche"><RefIcon name="tune" /></button>
        <button className="tbtn bell" onClick={(e) => openPop('bell', e)} aria-label="Activité"><RefIcon name="bell" /></button>
      </div>

      {/* flux snap-scroll */}
      {loading ? (
        <div style={{ flex: 1, display: 'grid', placeItems: 'center', color: 'var(--muted,#a8b1c6)', fontSize: 12 }}>
          Chargement du flux…
        </div>
      ) : slides.length === 0 ? (
        <div className="screen" style={{ flex: 1, display: 'grid', placeItems: 'center', padding: '0 24px 120px' }}>
          <div className="empty">
            <span className="e">🧭</span>
            Aucune annonce{cat !== 'all' ? ` dans « ${catLabel(cat)} »` : ''}.<br />
            Le flux revient sur tout, et tu peux publier une demande.<br /><br />
            <button className="btn" onClick={() => setSheet({ kind: 'search' })}>Ce que je cherche</button>
          </div>
        </div>
      ) : (
        <div className="feed" ref={feedRef}>
          {slides.map((s, i) =>
            s.kind === 'shop' ? (
              <ShopSlide key={`shop-${s.shop.id}-${i}`} shop={s.shop} onOpen={() => openShop(s.shop)} onShare={() => share(s.shop.id, s.shop.name)} />
            ) : estVitrine(s) ? (
              <VitrineSlide key={s.item.id} item={s.item} onOpen={() => onOpenItem(s.item.id)} onLike={() => toggleLike(s.item)} liked={likes.has(s.item.id)} onShare={() => share(s.item.id, s.item.title)} />
            ) : (
              <ItemSlide key={s.item.id} item={s.item} onOpen={() => onOpenItem(s.item.id)} onLike={() => toggleLike(s.item)} liked={likes.has(s.item.id)} onFollow={toggleFollow} following={follows} onShare={() => share(s.item.id, s.item.title)} />
            ),
          )}
        </div>
      )}

      {/* popovers ancrés */}
      {pop?.kind === 'cats' && (
        <Pop anchor={pop.anchor} onClose={() => setPop(null)}>
          <div className="ph"><b>Catégories</b><button className="x" onClick={() => setPop(null)}><RefIcon name="close" /></button></div>
          <button className={`cat ${cat === 'all' ? 'on' : ''}`} onClick={() => { setCat('all'); setPop(null); }}>
            <span className="e">✨</span><span className="t">Tout le flux</span>
          </button>
          {categories.map((c) => (
            <button key={c.id} className={`cat ${cat === c.id ? 'on' : ''}`} onClick={() => { setCat(c.id); setPop(null); }}>
              <span className="e">{types.find((t) => t.id === c.id)?.emoji || catEmoji(c.id)}</span>
              <span className="t">{catLabel(c.id)}</span>
              <span className="c">{c.n}</span>
            </button>
          ))}
        </Pop>
      )}

      {pop?.kind === 'bell' && (
        <Pop anchor={pop.anchor} onClose={() => setPop(null)}>
          <div className="ph"><b>Activité</b><button className="x" onClick={() => setPop(null)}><RefIcon name="close" /></button></div>
          <button className="pl" onClick={() => { setPop(null); openActivity(); }}>
            <span className="e">⚡</span><span className="t">Mon réseau & publications</span>
          </button>
          <button className="btn ghost sm" style={{ width: '100%', marginTop: 8 }} onClick={() => { setPop(null); setTabChat?.(); }}>
            Ouvrir le chat
          </button>
        </Pop>
      )}

      {pop?.kind === 'tune' && (
        <Pop anchor={pop.anchor} onClose={() => setPop(null)}>
          <div className="ph"><b>Ce que je cherche</b><button className="x" onClick={() => setPop(null)}><RefIcon name="close" /></button></div>
          <p className="tiny" style={{ margin: '0 0 8px', lineHeight: 1.5 }}>
            ✦ Décris ton besoin — le moteur de recommandation filtre le flux pour toi.
          </p>
          <input className="inp" placeholder="poisson frais, iPhone, pagne wax…" value={askText} onChange={(e) => setAskText(e.target.value)} />
          <button className="btn" style={{ width: '100%', marginTop: 10 }} onClick={publishSearch}>Appliquer la recherche</button>
        </Pop>
      )}

      {/* feuille boutique */}
      {sheet?.kind === 'shop' && (
        <Sheet title={sheet.shop.name} lead={sheet.shop.description || sheet.shop.category || 'Boutique UQ'} onClose={() => setSheet(null)}>
          {shopItems.length === 0 ? (
            <p className="tiny">Chargement des produits de la boutique…</p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {shopItems.slice(0, 12).map((it) => {
                const media = parseMediaUrls(it.media_urls);
                const img = firstImageUrl(media);
                return (
                  <button key={it.id} onClick={() => { setSheet(null); onOpenItem(it.id); }}
                    style={{ border: '1px solid var(--line2)', borderRadius: 12, overflow: 'hidden', background: 'var(--card2)', textAlign: 'left' }}>
                    {img ? <img src={img} alt="" style={{ width: '100%', height: 90, objectFit: 'cover', display: 'block' }} /> : <div style={{ height: 90, display: 'grid', placeItems: 'center', fontSize: 26 }}>{catEmoji(it.category)}</div>}
                    <div style={{ padding: '8px 10px' }}>
                      <div style={{ fontSize: 11.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.title}</div>
                      <div style={{ fontSize: 10.5, color: 'var(--muted)', marginTop: 2 }}>{priceOf(it)}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </Sheet>
      )}

      {/* feuille activité */}
      {sheet?.kind === 'activity' && (
        <Sheet title="Activité" lead="Ton réseau et tes publications sur UQZ" onClose={() => setSheet(null)}>
          <div className="list" style={{ margin: '0 -16px' }}>
            <div className="li"><span className="ico">👥</span><span className="txt"><b>Abonnés</b><span>{activity ? activity.followers : '…'}</span></span></div>
            <div className="li"><span className="ico">➕</span><span className="txt"><b>Abonnements</b><span>{activity ? activity.following : '…'}</span></span></div>
            <div className="li"><span className="ico">📣</span><span className="txt"><b>Mes publications</b><span>{activity ? activity.pubs : '…'}</span></span></div>
          </div>
        </Sheet>
      )}

      {/* feuille « ce que je cherche » */}
      {sheet?.kind === 'search' && (
        <Sheet title="Ce que je cherche" lead="Décris ton besoin — la recherche enregistrée filtre le flux et les recommandations." onClose={() => setSheet(null)}>
          <input className="inp" placeholder="poisson frais frit, iPhone, pagne wax…" value={askText} onChange={(e) => setAskText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && publishSearch()} />
          <button className="btn" style={{ width: '100%', marginTop: 12 }} onClick={publishSearch}>Publier ma recherche</button>
        </Sheet>
      )}

      {/* toasts */}
      <div className="toasts" style={{ position: 'absolute' }}>
        {toasts.map((t) => <div key={t.id} className="toast">{t.msg}</div>)}
      </div>
    </div>
  );
}

const estVitrine = (s: Slide): s is { kind: 'vitrine'; item: ZandoItem } => s.kind === 'vitrine';

/* ---------- sous-composants ---------- */

function Pop({ anchor, onClose, children }: { anchor: DOMRect; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const closeIfOutside = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const t = setTimeout(() => document.addEventListener('pointerdown', closeIfOutside), 0);
    return () => { clearTimeout(t); document.removeEventListener('pointerdown', closeIfOutside); };
  }, [onClose]);
  const vw = window.innerWidth, vh = window.innerHeight;
  const w = 338;
  const left = Math.max(8, Math.min(anchor.left, vw - w - 8));
  let top = anchor.bottom + 8;
  if (top + 320 > vh - 10) top = Math.max(10, anchor.top - 320 - 8);
  return <div ref={ref} className="pop" style={{ left, top }}>{children}</div>;
}

function Sheet({ title, lead, onClose, children }: { title: string; lead?: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="scrim" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" role="dialog" aria-modal="true">
        <div className="shead2"><h2>{title}</h2><button className="x" onClick={onClose}><RefIcon name="close" /></button></div>
        {lead ? <p className="slead">{lead}</p> : null}
        <div className="sbody">{children}</div>
      </div>
    </div>
  );
}

function SellerRow({
  pseudo: who, verified, isShop, following, onFollow, onProfile, onShop,
}: {
  pseudo: string; verified?: boolean; isShop?: boolean; following?: boolean;
  onFollow?: () => void; onProfile?: () => void; onShop?: () => void;
}) {
  if (isShop) {
    return (
      <div className="seller">
        <span className="ava" style={{ background: 'linear-gradient(135deg,#007aff,#7c3aed)' }}><RefIcon name="bag" /></span>
        <div className="shopline">
          <button className="shopname" onClick={onShop}>{who}</button>
          <span className="verif"><RefIcon name="check" filled size={13} style={{ color: '#4da3ff' }} /></span>
          <span className="bo">Boutique</span>
        </div>
        {onFollow && <button className={`follow ${following ? 'on' : ''}`} onClick={onFollow}>{following ? '✓ Suivi' : 'Suivre'}</button>}
      </div>
    );
  }
  return (
    <div className="seller">
      <span className="ava"><RefIcon name="user" /></span>
      <button className="who" onClick={onProfile}>uq@{who}{verified ? <span className="verif"><RefIcon name="check" filled size={13} style={{ color: '#4da3ff' }} /></span> : null}</button>
      {onFollow && <button className={`follow ${following ? 'on' : ''}`} onClick={onFollow}>{following ? '✓ Réseau' : '+ Réseau'}</button>}
    </div>
  );
}

function ItemSlide({ item, onOpen, onLike, liked, onFollow, following, onShare }: {
  item: ZandoItem; onOpen: () => void; onLike: () => void; liked: boolean;
  onFollow: (who: string) => void; following: Set<string>; onShare: () => void;
}) {
  const media = parseMediaUrls(item.media_urls);
  const img = firstImageUrl(media);
  const isVid = Boolean(firstContentUrl(media) || media.some(isVideoUrl));
  const [g1, g2] = gradOf(item.id);
  const who = item.seller_pseudo || item.seller_id || 'anonyme';
  const hasLoc = item.latitude != null && item.longitude != null;

  return (
    <div className="slide">
      <div className="hero" style={{ '--g1': g1, '--g2': g2 } as React.CSSProperties}>
        <div className="hero-grid" />
        {img ? <img className="hero-photo" src={img} alt={item.title} /> : <span className="hero-emoji">{catEmoji(item.category)}</span>}
        <span className="badge">{isVid ? '● VIDÉO' : 'À VENDRE'}</span>
        {isVid ? <button className="play-fab" onClick={onOpen} aria-label="Regarder"><RefIcon name="play" /></button> : null}
      </div>
      <div className="panel">
        <SellerRow pseudo={who} onFollow={() => onFollow(who)} following={following.has(who)} />
        <div className="prow">
          <span className="tag">{catLabel(item.category)}</span>
          <h2 className="title">{item.title}</h2>
          <span className="price">{priceOf(item)}</span>
        </div>
        <div className="sub">{item.description || item.subtitle || ''}</div>
        <div className="rowacts">
          <button className="more" onClick={onOpen}>Voir +</button>
          {hasLoc ? <button className="loc" onClick={onOpen}><RefIcon name="pin" />{catLabel(item.category)}</button> : null}
          <div className="acts">
            <button className={`act ${liked ? 'on' : ''}`} onClick={onLike} aria-label="J'aime"><RefIcon name="heart" /></button>
            <button className="act" onClick={onShare} aria-label="Partager"><RefIcon name="share" /></button>
            <button className="act" onClick={onOpen} aria-label="Acheter"><RefIcon name="cart" /></button>
          </div>
        </div>
      </div>
    </div>
  );
}

function VitrineSlide({ item, onOpen, onLike, liked, onShare }: {
  item: ZandoItem; onOpen: () => void; onLike: () => void; liked: boolean; onShare: () => void;
}) {
  const media = parseMediaUrls(item.media_urls);
  const img = firstImageUrl(media);
  const [g1, g2] = gradOf(item.id);
  return (
    <div className="slide">
      <div className="hero" style={{ '--g1': g1, '--g2': g2 } as React.CSSProperties}>
        <div className="hero-grid" />
        {img ? <img className="hero-photo" src={img} alt={item.title} /> : <span className="hero-emoji">{catEmoji(item.category)}</span>}
        <span className="badge">● BOUTIQUE · PRÉSENCE 24 H</span>
      </div>
      <div className="panel prespanel">
        <div className="presid">
          <span className="presava">{catEmoji(item.category)}</span>
          <div className="prestxt"><b>{item.title}<span className="verif"><RefIcon name="check" filled size={13} style={{ color: '#4da3ff' }} /></span></b>
            <span>{catLabel(item.category)} · {item.seller_pseudo || 'Vendeur vérifié'}</span></div>
          <span className="presbadge">MINI-SITE</span>
        </div>
        <p className="prestag">{item.description || item.subtitle || 'Découvre la boutique en vidéo.'}</p>
        <div className="presacts">
          <button className={`act ${liked ? 'on' : ''}`} onClick={onLike} aria-label="J'aime"><RefIcon name="heart" /></button>
          <button className="act" onClick={onShare} aria-label="Partager"><RefIcon name="share" /></button>
          <button className="cta presopen" onClick={onOpen}><RefIcon name="bag" /> Ouvrir</button>
        </div>
      </div>
    </div>
  );
}

function ShopSlide({ shop, onOpen, onShare }: { shop: ShopLite; onOpen: () => void; onShare: () => void }) {
  const [g1, g2] = shop.photo ? ['#7c3aed', '#ec4899'] : gradOf(shop.id);
  return (
    <div className="slide">
      <div className="hero" style={{ '--g1': g1, '--g2': g2 } as React.CSSProperties}>
        <div className="media"><span className="orb" style={{ '--g1': g1 } as React.CSSProperties} /><div className="hero-grid" />
          {shop.photo ? <img className="hero-photo" src={shop.photo} alt={shop.name} /> : <span className="hero-emoji">{catEmoji(shop.category)}</span>}
        </div>
        <span className="mediabadge"><b>● BOUTIQUE</b> · UQZ</span>
      </div>
      <div className="panel">
        <SellerRow pseudo={shop.name} isShop following={false} onShop={onOpen} />
        <div className="prow" style={{ alignItems: 'center' }}>
          <h2 className="title">{shop.name}</h2>
        </div>
        <div className="sub">{shop.description || catLabel(shop.category)}</div>
        <div className="rowacts">
          <div className="acts">
            <button className="act" onClick={onShare} aria-label="Partager"><RefIcon name="share" /></button>
            <button className="act" onClick={onOpen} aria-label="Ouvrir"><RefIcon name="bag" /></button>
          </div>
          <button className="cta" style={{ width: 'auto', margin: '0 0 0 auto', padding: '0 22px' }} onClick={onOpen}>Ouvrir</button>
        </div>
      </div>
    </div>
  );
}

// réutilisé pour le bouton « chat » de la cloche (optionnel, sans route pour l'instant)
let setTabChat: (() => void) | undefined;
export function bindFeedChat(fn: () => void) { setTabChat = fn; }
