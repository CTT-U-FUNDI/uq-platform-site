import apiClient from '../../api/client';

/**
 * Client API de la nouvelle app UQ (from zero).
 * Backend Rust/Actix — routes /api/zando/*.
 */

const unwrap = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export interface ZandoCreatePayload {
  type: 'produit' | 'service';
  title: string;
  description: string;
  subtitle?: string;
  price_borb: number;
  price_usd?: number;
  category: string;
  media_urls: string; // tableau JSON stringifie cote backend
  latitude?: number;
  longitude?: number;
  type_produit?: string;
}

export const createZandoItem = (payload: ZandoCreatePayload) =>
  unwrap(
    apiClient.post<{ status?: string; item_id?: string; message?: string }>(
      '/api/zando/item/create',
      payload,
      { timeout: 30000 },
    ),
  );

export const publishZandoItem = (id: string) =>
  unwrap(apiClient.post(`/api/zando/item/${encodeURIComponent(id)}/publish`, undefined, { timeout: 30000 }));
