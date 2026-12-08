// „Despre loc”: etichetele OpenStreetMap ale unui loc (an, arhitect, stil, program…),
// de la GET /api/explore/place. Doar pentru locurile din OSM (id „osm:…”).
import { api } from '@/services/api';

export type PlaceDetails = Partial<Record<string, string>>;

type PlaceInfo = { id: string; kind: string; details: PlaceDetails };

const cache = new Map<string, PlaceInfo>();

export const cachedPlaceInfo = (id: string) => cache.get(id);

export async function fetchPlaceInfo(id: string): Promise<PlaceInfo> {
  const hit = cache.get(id);
  if (hit) return hit;
  const info = await api<PlaceInfo>(`/api/explore/place?id=${encodeURIComponent(id)}`);
  cache.set(id, info);
  return info;
}
