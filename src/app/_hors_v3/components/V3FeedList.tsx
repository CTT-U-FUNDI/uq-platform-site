import { Icon } from './Icon';
import { ZandoMark } from './ZandoMark';
import { sqlStamp, zandoOwner, type ZandoItem } from '../../../v2/lib/api';
import { estVitrineBoutique, firstContentUrl, firstImageUrl, formatDureeRestante, formatInt, parseMediaUrls } from '../../../v2/lib/format';

type Props = {
  items: ZandoItem[];
  categories: string[];
  category: string;
  query: string;
  notifCount: number;
  onQueryChange: (value: string) => void;
  onCategoryChange: (value: string) => void;
  sellerOf: (item: ZandoItem) => string;
  priceOf: (item: ZandoItem) => string;
  onOpenItem: (item: ZandoItem) => void;
  onMessage: (peer: string, item?: ZandoItem) => void;
  onOpenStudio: () => void;
  onOpenProfile?: () => void;
  onOpenNotifications?: () => void;
  onOpenSystemShop?: () => void;
  onOpenShop?: (seller: string) => void;
  onKeep: (item: ZandoItem) => void;
  onShare: (item: ZandoItem) => void;
  onPlay?: (item: ZandoItem) => void;
};

function InternetMarketCard({ onOpen }: { onOpen?: () => void }) {
  return (
    <article className="v3-item-card v3-internet-item">
      <button type="button" className="v3-item-cover v3-internet-cover" onClick={onOpen} aria-label="Explorer les connexions Internet">
        <span className="v3-internet-visual"><Icon name="globe" size={42} /></span>
        <span className="v3-item-type">Boutique système</span>
      </button>
      <div className="v3-item-content">
        <div className="v3-item-meta">
          <span>Réseau UQ</span>
          <span>Autour de toi</span>
        </div>
        <h3>Connexion Internet</h3>
        <p className="v3-item-description">Explore les accès proposés à proximité ou découvre comment partager ta connexion.</p>
        <div className="v3-item-bottom">
          <span className="v3-item-kind">Offres locales</span>
          <button type="button" className="v3-primary-action" onClick={onOpen}>
            Explorer <Icon name="forward" size={15} />
          </button>
        </div>
      </div>
    </article>
  );
}

export function V3FeedList({
  items,
  categories,
  category,
  query,
  notifCount,
  onQueryChange,
  onCategoryChange,
  sellerOf,
  priceOf,
  onOpenItem,
  onMessage,
  onOpenStudio,
  onOpenProfile,
  onOpenNotifications,
  onOpenSystemShop,
  onOpenShop,
  onKeep,
  onShare,
  onPlay,
}: Props) {
  return (
    <div className="v3-feed-page">
      <header className="v3-feed-header">
        <div>
          <span className="v3-eyebrow" style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <ZandoMark size={18} /> UQZ · ZANDO
          </span>
          <h1>Le marché vivant</h1>
        </div>
        <div className="v3-header-actions">
          <button type="button" className="v3-icon-action" aria-label="Notifications" onClick={onOpenNotifications}>
            <Icon name="bell" size={19} />
            {notifCount > 0 && <span className="v3-notif-dot">{notifCount > 9 ? '9+' : notifCount}</span>}
          </button>
          <button type="button" className="v3-icon-action" aria-label="Profil et paramètres" onClick={onOpenProfile}>
            <Icon name="user" size={19} />
          </button>
        </div>
      </header>

      <div className="v3-feed-tools">
        <label className="v3-search">
          <Icon name="search" size={18} />
          <input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Chercher dans le marché"
            aria-label="Chercher dans le marché"
          />
          {query && <button type="button" aria-label="Effacer la recherche" onClick={() => onQueryChange('')}>×</button>}
        </label>
        <button type="button" className="v3-studio-shortcut" onClick={onOpenStudio}>
          <Icon name="plus" size={18} /> Studio
        </button>
      </div>

      <nav className="v3-categories" aria-label="Catégories du marché">
        {categories.map((entry) => (
          <button
            type="button"
            key={entry}
            data-active={category === entry}
            onClick={() => onCategoryChange(entry)}
          >
            {entry === 'all' ? 'Pour toi' : entry}
          </button>
        ))}
      </nav>

      <div className="v3-list-heading">
        <h2>À découvrir</h2>
        <span>{formatInt(items.length)} {items.length === 1 ? 'publication' : 'publications'}</span>
      </div>

      {items.length === 0 ? (
        <div className="v3-item-list">
          <div className="v3-empty-state">
            <span className="v3-empty-mark"><Icon name="market" size={25} /></span>
            <h2>Aucune publication ici</h2>
            <p>Publie une offre ou explore les autres catégories du marché.</p>
            <button type="button" onClick={onOpenStudio}>Ouvrir le Studio</button>
          </div>
          <InternetMarketCard onOpen={onOpenSystemShop} />
        </div>
      ) : (
        <div className="v3-item-list">
          {items.map((item) => {
            const media = parseMediaUrls(item.media_urls);
            const cover = firstImageUrl(media) || media[0];
            const isShop = estVitrineBoutique(item);
            const playable = Boolean(firstContentUrl(media));
            const remaining = sqlStamp(item.expires_at)
              ? Math.max(0, Math.round((sqlStamp(item.expires_at) - Date.now()) / 1000))
              : 0;
            const seller = sellerOf(item);
            const open = () => isShop ? onOpenShop?.(zandoOwner(item)) : onOpenItem(item);

            return (
              <article className="v3-item-card" key={item.id}>
                <button type="button" className="v3-item-cover" onClick={open} aria-label={`Ouvrir ${item.title}`}>
                  {cover ? (
                    <img src={cover} alt={item.title} loading="lazy" />
                  ) : (
                    <span className="v3-cover-placeholder"><Icon name={isShop ? 'market' : 'image'} size={30} /></span>
                  )}
                  <span className="v3-item-type">{isShop ? 'Mini-site' : item.category || 'Zando'}</span>
                </button>
                <div className="v3-item-content">
                  <div className="v3-item-meta">
                    <span>{seller}</span>
                    {remaining > 0 && <span className="v3-time-label">{formatDureeRestante(remaining)}</span>}
                  </div>
                  <h3>{item.title || (isShop ? 'Boutique à découvrir' : 'Publication Zando')}</h3>
                  {item.subtitle && !isShop && <p className="v3-item-subtitle">{item.subtitle}</p>}
                  {item.description && <p className="v3-item-description">{item.description}</p>}
                  <div className="v3-item-bottom">
                    {isShop ? (
                      <span className="v3-item-kind">Vitrine · sans prix d’achat</span>
                    ) : (
                      <span className="v3-item-price">{priceOf(item)}{playable ? <small> / s</small> : null}</span>
                    )}
                    <button type="button" className="v3-primary-action" onClick={open}>
                      {isShop ? 'Explorer' : 'Voir l’offre'} <Icon name="forward" size={15} />
                    </button>
                  </div>
                  {!isShop && (
                    <div className="v3-item-actions">
                      <button type="button" onClick={() => onKeep(item)}><Icon name="sparkles" size={15} /> Garder</button>
                      <button type="button" onClick={() => onShare(item)}><Icon name="external" size={15} /> Partager</button>
                      <button type="button" onClick={() => onMessage(zandoOwner(item), item)}><Icon name="chat" size={15} /> Contacter</button>
                      {playable && onPlay && <button type="button" onClick={() => onPlay(item)}><Icon name="play" size={15} /> Lire</button>}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
          <InternetMarketCard onOpen={onOpenSystemShop} />
        </div>
      )}
    </div>
  );
}
