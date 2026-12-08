// "Agentul AI" pe telefon:
//   replanRoute → Rovi alege ce opriri scoatem (POST /api/assistant/replan), cu algoritmul local
//                 ca rezervă (fără internet / server / cheie AI);
//   recognizeLandmark → încă mock (POST /landmarks/recognize mai târziu).
import i18n from '@/i18n';
import { places } from '@/data/mock';
import { api } from '@/services/api';
import type { Route, Stop } from '@/types';
import { buildRoute, estimateLeg } from '@/utils/geo';

const thinking = (ms = 1200) => new Promise((r) => setTimeout(r, ms));

export type ReplanResult = {
  route: Route;
  removed: Stop[];
  savedMin: number;
  reason?: string; // explicația lui Rovi (lipsește când a decis algoritmul local)
};

// timpul economisit dacă scoatem oprirea k (vizita + ocolul prin ea)
function saving(stops: Stop[], k: number) {
  const prev = stops[k - 1];
  const next = stops[k + 1];
  const via =
    (prev ? estimateLeg(prev.coord, stops[k].coord).walkMinutes : 0) +
    (next ? estimateLeg(stops[k].coord, next.coord).walkMinutes : 0);
  const direct = prev && next ? estimateLeg(prev.coord, next.coord).walkMinutes : 0;
  return stops[k].visitMinutes + via - direct;
}

function result(route: Route, stops: Stop[], removed: Stop[], savedMin: number, reason?: string) {
  const { title, duration, pace, tags } = route;
  return {
    route: buildRoute({ id: `${route.id}~${removed.length}`, title, duration, pace, tags }, stops),
    removed,
    savedMin: Math.max(1, Math.round(savedMin)),
    reason,
  };
}

/**
 * Scurtează ruta ca să recuperezi `lateMin` minute. Păstrează opririle deja vizitate,
 * oprirea curentă și ordinea celor rămase. Întâi îl întreabă pe Rovi ce să scoată;
 * dacă nu merge, scoate pe rând oprirea care economisește cel mai mult.
 * Întoarce null dacă nu are ce scoate.
 */
export async function replanRoute(
  route: Route,
  currentIndex: number,
  lateMin: number,
  ctx: { token?: string | null } = {},
): Promise<ReplanResult | null> {
  if (route.stops.length - 1 <= currentIndex) return null;
  try {
    return await replanWithRovi(route, currentIndex, lateMin, ctx.token);
  } catch {
    return replanLocally(route, currentIndex, lateMin);
  }
}

type ReplanResponse = { remove: string[]; reason: string | null };

async function replanWithRovi(
  route: Route,
  currentIndex: number,
  lateMin: number,
  token?: string | null,
): Promise<ReplanResult | null> {
  const upcoming = route.stops.slice(currentIndex + 1);
  const res = await api<ReplanResponse>('/api/assistant/replan', {
    method: 'POST',
    token,
    timeoutMs: 30_000,
    body: {
      lateMin: Math.max(1, Math.round(lateMin)),
      stops: upcoming.map((s, i) => ({
        id: s.id,
        name: s.name,
        kind: s.kind,
        visitMinutes: s.visitMinutes,
        savesMinutes: Math.max(0, Math.round(saving(route.stops, currentIndex + 1 + i))),
      })),
      interests: route.tags ?? [],
      lang: i18n.language,
    },
  });
  const ids = new Set(res.remove);
  const stops = [...route.stops];
  const removed: Stop[] = [];
  let saved = 0;
  // scoatem pe rând (de la coadă), ca economia fiecăreia să fie calculată pe ruta rămasă
  for (let k = stops.length - 1; k > currentIndex; k--) {
    if (!ids.has(stops[k].id)) continue;
    saved += saving(stops, k);
    removed.unshift(...stops.splice(k, 1));
  }
  if (!removed.length) throw new Error('nothing removed');
  return result(route, stops, removed, saved, res.reason ?? undefined);
}

function replanLocally(route: Route, currentIndex: number, lateMin: number): ReplanResult | null {
  const stops = [...route.stops];
  const removed: Stop[] = [];
  let saved = 0;
  while (saved < lateMin && stops.length - 1 > currentIndex) {
    let best = currentIndex + 1;
    for (let k = currentIndex + 1; k < stops.length; k++) {
      if (saving(stops, k) > saving(stops, best)) best = k;
    }
    saved += saving(stops, best);
    removed.push(...stops.splice(best, 1));
  }
  if (!removed.length) return null;
  return result(route, stops, removed, saved);
}

/** Recunoaște clădirea din poză. Mock: întoarce Catedrala (ca în Figma). */
export async function recognizeLandmark(_photoUri: string): Promise<Stop> {
  await thinking(1500);
  return places.catedrala;
}
