// "Agentul AI" pe telefon:
//   replanRoute → Rovi alege ce opriri scoatem (POST /api/assistant/replan), cu algoritmul local
//                 ca rezervă (fără internet / server / cheie AI);
//   recognizeLandmark → Rovi se uită la poză și alege clădirea dintre locurile de lângă tine
//                       (POST /api/assistant/recognize).
import * as Location from 'expo-location';

import i18n from '@/i18n';
import { api } from '@/services/api';
import { rememberPlaces } from '@/services/place-cache';
import { toStop, type PlannedStop } from '@/services/planner-api';
import type { City, Coord, Route, Stop } from '@/types';
import { buildRoute, estimateLeg } from '@/utils/geo';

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

// Unde ești când faci poza (cerem voie, scanarea are nevoie de locație ca să știe ce e în jur).
async function hereNow(): Promise<Coord | null> {
  try {
    let { granted } = await Location.getForegroundPermissionsAsync();
    if (!granted) ({ granted } = await Location.requestForegroundPermissionsAsync());
    if (!granted) return null;
    const pos =
      (await Location.getLastKnownPositionAsync({ maxAge: 2 * 60_000, requiredAccuracy: 100 })) ??
      (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
    return { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
  } catch {
    return null;
  }
}

/** Recunoaște clădirea din poză (JPEG în base64). Aruncă ApiError 404 dacă nu o recunoaște. */
export async function recognizeLandmark(
  base64: string,
  ctx: { city: City; token?: string | null },
): Promise<Stop> {
  const location = await hereNow();
  const res = await api<{ place: PlannedStop }>('/api/assistant/recognize', {
    method: 'POST',
    token: ctx.token,
    timeoutMs: 45_000, // poza urcă pe server, apoi la model
    body: {
      image: base64,
      location,
      city: { name: ctx.city.name, coord: ctx.city.coord },
      lang: i18n.language,
    },
  });
  const place = toStop(res.place);
  rememberPlaces([place]); // ca Place story să-l găsească după id
  return place;
}
