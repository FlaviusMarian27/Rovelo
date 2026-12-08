// Povestea unui loc, scrisă de Rovi pe server (POST /api/assistant/story) după Wikipedia, când există.
// Doar locurile din OpenStreetMap (id „osm:…”) au poveste pe server.
import i18n from '@/i18n';
import { api } from '@/services/api';
import type { PlaceStory } from '@/types';

type StoryResponse = {
  story: string;
  tip: string | null;
  source: 'wikipedia' | 'osm' | 'ai';
};

export const canTellStory = (id: string) => id.startsWith('osm:');

// Ce am primit deja, cât e deschisă aplicația (id + limbă).
const cache = new Map<string, PlaceStory>();
const key = (id: string) => `${id}|${i18n.language}`;

export const cachedStory = (id: string) => cache.get(key(id));

export async function tellStory(
  place: { id: string; blurb?: string },
  ctx: { city?: string; token?: string | null },
): Promise<PlaceStory> {
  const hit = cache.get(key(place.id));
  if (hit) return hit;
  const res = await api<StoryResponse>('/api/assistant/story', {
    method: 'POST',
    token: ctx.token,
    timeoutMs: 45_000, // Wikipedia + modelul
    body: { id: place.id, lang: i18n.language, city: ctx.city },
  });
  const story: PlaceStory = {
    category: place.blurb ?? '',
    area: ctx.city ?? '',
    story: res.story,
    tip: res.tip ?? '',
    source: res.source,
  };
  cache.set(key(place.id), story);
  return story;
}
