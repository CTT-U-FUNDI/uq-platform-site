import { useEffect, useRef, useState } from 'react';
import { Card, Hint } from './Ui';
import { Icon } from './Icon';
import { marketplaceGps, marketplacePositions, type MarketplacePositions } from '../../../v2/lib/api';
import { useSession } from '../../../v2/lib/session';

const ENVOI_SECS = 20;   // POST /gps toutes les 20 s max
const POLL_SECS = 10;    // GET /positions toutes les 10 s

const COULEURS: Record<string, string> = {
  acheteur: '#4C8DFF',
  vendeur: '#34C759',
  livreur: '#FF9500',
};

function formatDistance(m: number | null): string {
  if (m === null || m === undefined) return '—';
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  return `${(m / 1000).toFixed(1).replace('.', ',')} km`;
}

/** Projection équirectangulaire autour du centre : suffisant à l'échelle
 *  d'une remise (< quelques km). Le SVG est en coordonnées locales. */
function projeter(
  lat: number, lng: number, centre: { lat: number; lng: number }, echelle: number,
): { x: number; y: number } {
  const dx = (lng - centre.lng) * Math.cos((centre.lat * Math.PI) / 180);
  const dy = lat - centre.lat;
  return { x: 150 + dx * echelle, y: 85 - dy * echelle };
}

/**
 * Panneau localisation live d'une transaction physique :
 * envoie ma position (throttlé), poll les positions des autres,
 * affiche la carte SVG avec les vraies coordonnées + distances serveur.
 * Résilient : les échecs réseau gardent le dernier état affiché.
 */
export function TxLocationPanel({ txId, actif }: { txId: number; actif: boolean }) {
  const { uq, toast } = useSession();
  const [data, setData] = useState<MarketplacePositions | null>(null);
  const [erreur, setErreur] = useState(false);
  const dernierEnvoi = useRef(0);
  const uid = useRef(uq);
  uid.current = uq;

  useEffect(() => {
    if (!actif) return;
    let arrete = false;
    let watchId: number | null = null;

    const envoyer = (lat: number, lng: number) => {
      const now = Date.now();
      if (now - dernierEnvoi.current < ENVOI_SECS * 1000) return;
      dernierEnvoi.current = now;
      marketplaceGps(txId, lat, lng).catch(() => undefined);
    };

    // 1. Ma position : watchPosition si dispo, sinon getCurrentPosition périodique.
    if (navigator.geolocation?.watchPosition) {
      watchId = navigator.geolocation.watchPosition(
        (p) => envoyer(p.coords.latitude, p.coords.longitude),
        () => undefined,
        { enableHighAccuracy: true, maximumAge: 15000 },
      );
    } else if (navigator.geolocation) {
      const timer = window.setInterval(() => {
        navigator.geolocation.getCurrentPosition(
          (p) => envoyer(p.coords.latitude, p.coords.longitude),
          () => undefined,
          { enableHighAccuracy: true, timeout: 10000 },
        );
      }, ENVOI_SECS * 1000);
      // nettoyé avec le polling ci-dessous
      (window as any).__txGpsTimer = timer;
    }

    // 2. Polling des positions (serveur recalcule les distances).
    const poll = async () => {
      if (arrete) return;
      try {
        const res = await marketplacePositions(txId);
        if (!arrete) {
          setData(res);
          setErreur(false);
        }
      } catch {
        // Réseau fluctuant : on garde le dernier état, indicateur discret.
        if (!arrete) setErreur(true);
      }
    };
    void poll();
    const interval = window.setInterval(() => void poll(), POLL_SECS * 1000);

    return () => {
      arrete = true;
      window.clearInterval(interval);
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      const t = (window as any).__txGpsTimer;
      if (t) window.clearInterval(t);
    };
  }, [txId, actif]);

  // Points projetés : centre = moyenne des positions connues.
  const points = (data?.positions || []).filter((p) => p.lat !== null && p.lng !== null);
  const centre = points.length
    ? {
        lat: points.reduce((s, p) => s + (p.lat || 0), 0) / points.length,
        lng: points.reduce((s, p) => s + (p.lng || 0), 0) / points.length,
      }
    : null;
  // Échelle : ~0.002° ≈ 200 m → on vise ~300 px de large pour 500 m.
  const echelle = 60000; // px par degré

  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <Icon name="pin" size={16} />
        <b style={{ fontSize: 13 }}>Position en direct</b>
        {data?.proche && (
          <span style={{ marginLeft: 'auto', fontSize: 11, color: '#34C759', fontWeight: 700 }}>
            À moins de {data.rayon_m} m
          </span>
        )}
        {erreur && (
          <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--v2-ink-3)' }}>
            Hors ligne — dernière position
          </span>
        )}
      </div>

      {centre ? (
        <svg viewBox="0 0 300 170" style={{ width: '100%', borderRadius: 12, background: '#0f2236' }}>
          {/* grille simple */}
          {[30, 75, 120].map((y) => (
            <line key={y} x1="0" y1={y} x2="300" y2={y} stroke="#2e4a68" strokeWidth="1" opacity=".5" />
          ))}
          {[50, 100, 150, 200, 250].map((x) => (
            <line key={x} x1={x} y1="0" x2={x} y2="170" stroke="#2e4a68" strokeWidth="1" opacity=".5" />
          ))}
          {/* lignes entre acheteur et vendeur/livreur */}
          {(() => {
            const a = points.find((p) => p.role === 'acheteur');
            const autres = points.filter((p) => p.role !== 'acheteur');
            return autres.map((o) => {
              const pa = projeter(a?.lat || 0, a?.lng || 0, centre, echelle);
              const pb = projeter(o.lat || 0, o.lng || 0, centre, echelle);
              return (
                <line
                  key={o.uq}
                  x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y}
                  stroke="#ff9500" strokeWidth="2" strokeDasharray="5 4" opacity=".8"
                />
              );
            });
          })()}
          {points.map((p) => {
            const { x, y } = projeter(p.lat || 0, p.lng || 0, centre, echelle);
            const couleur = COULEURS[p.role] || '#fff';
            const estMoi = p.uq === uid.current;
            return (
              <g key={p.uq}>
                {estMoi && <circle cx={x} cy={y} r="10" fill={couleur} opacity=".25" />}
                <circle cx={x} cy={y} r="6" fill={couleur} stroke="#fff" strokeWidth="2" />
                <text x={x + 9} y={y + 3} fontSize="9" fill="#fff" fontWeight="600">
                  {p.role}{estMoi ? ' (moi)' : ''}
                </text>
              </g>
            );
          })}
        </svg>
      ) : (
        <Hint icon="pin" tone="neutral">
          En attente des positions GPS des participants…
        </Hint>
      )}

      {data && (
        <div style={{ display: 'flex', gap: 10, marginTop: 8, fontSize: 11, color: 'var(--v2-ink-2)', flexWrap: 'wrap' }}>
          <span>
            Acheteur ↔ Vendeur : <b>{formatDistance(data.distance_acheteur_vendeur_m)}</b>
          </span>
          {data.distance_acheteur_livreur_m !== null && (
            <span>
              Acheteur ↔ Livreur : <b>{formatDistance(data.distance_acheteur_livreur_m)}</b>
            </span>
          )}
          <span style={{ marginLeft: 'auto', color: 'var(--v2-ink-3)' }}>
            Rayon : {data.rayon_m} m
          </span>
        </div>
      )}
    </Card>
  );
}
