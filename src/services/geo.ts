// ============================================================
// UQ Geo — listes officielles pays / provinces / villes
// Source unique : backend /api/geo/* (seed geo_lock : COD, CMR, TCD).
// Les codes sont ISO3 (COD, CMR, TCD) — jamais de saisie libre.
// ============================================================
import { apiFetch } from '../api/client';

export interface GeoPays {
  code: string;        // ISO3 — 'COD'
  code2: string;       // ISO2 — 'CD'
  nom: string;
  phone_prefix: string;
  enabled: boolean;
  region_level: string;
  region_label_fr: string;
}

export interface GeoItem {
  id: number;
  code: string;
  nom: string;
}

let cachePays: GeoPays[] | null = null;
const cacheRegions = new Map<string, GeoItem[]>();
const cacheVilles = new Map<number, GeoItem[]>();

async function getJson(path: string): Promise<any> {
  const resp = await apiFetch(path);
  if (!resp.ok) throw new Error(`geo ${resp.status}`);
  return resp.json();
}

/** Pays ouverts à l'inscription (nationalité = pays de naissance sauf étranger). */
export async function geoPaysOuverts(): Promise<GeoPays[]> {
  if (cachePays) return cachePays;
  const data = await getJson('/api/geo/countries');
  cachePays = (data.pays || []).filter((p: GeoPays) => p.enabled);
  return cachePays;
}

/** Provinces (COD/TCD) ou régions (CMR) du pays — ISO3. */
export async function geoRegions(paysIso3: string): Promise<GeoItem[]> {
  const key = paysIso3.toUpperCase();
  if (cacheRegions.has(key)) return cacheRegions.get(key)!;
  const data = await getJson(`/api/geo/regions?country=${key}`);
  const items: GeoItem[] = data.regions || [];
  cacheRegions.set(key, items);
  return items;
}

/** Villes/communes d'une province ou région (id vient de geoRegions). */
export async function geoVilles(parentId: number): Promise<GeoItem[]> {
  if (cacheVilles.has(parentId)) return cacheVilles.get(parentId)!;
  const data = await getJson(`/api/geo/cities?region_id=${parentId}`);
  const items: GeoItem[] = data.villes || [];
  cacheVilles.set(parentId, items);
  return items;
}

/** Indicatif téléphonique du pays (ex. '+243' pour COD). */
export function indicatifDe(pays: GeoPays | undefined): string {
  return pays?.phone_prefix || '+243';
}
