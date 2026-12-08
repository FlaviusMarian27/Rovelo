// Rovi, asistentul AI. Vorbește cu backend-ul (POST /api/assistant/chat), unde stă cheia modelului;
// modelul poate căuta locuri reale și poate face plimbări cu generatorul nostru.
import i18n from '@/i18n';
import { api } from '@/services/api';
import { toStop, type PlannedStop } from '@/services/planner-api';
import type { City, Coord, Stop } from '@/types';

export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  route?: { stops: Stop[]; totalMinutes: number }; // plimbarea făcută de Rovi (card cu „Deschide traseul”)
  places?: Stop[]; // locurile despre care vorbește (butoane)
  error?: boolean;
};

type ChatResponse = {
  reply: string;
  route: { stops: PlannedStop[]; totalMinutes: number } | null;
  places: PlannedStop[] | null;
};

/** Răspunsul lui Rovi la ultima întrebare. Trimite toată conversația (agentul are nevoie de context). */
export async function ask(
  messages: ChatMessage[],
  ctx: { city: City; location: Coord | null; token?: string | null },
): Promise<ChatMessage> {
  const res = await api<ChatResponse>('/api/assistant/chat', {
    method: 'POST',
    token: ctx.token,
    timeoutMs: 60_000, // modelul + uneltele (căutare, generare de rută) pot dura câteva secunde
    body: {
      messages: messages
        .filter((m) => !m.error && m.text.trim())
        .map((m) => ({ role: m.role, text: m.text })),
      city: { name: ctx.city.name, coord: ctx.city.coord },
      location: ctx.location,
      lang: i18n.language,
    },
  });
  const route = res.route?.stops?.length
    ? { stops: res.route.stops.map(toStop), totalMinutes: res.route.totalMinutes }
    : undefined;
  const places = res.places?.length ? res.places.map(toStop) : undefined;
  return {
    id: `a${Date.now()}`,
    role: 'assistant',
    text: res.reply || (route ? i18n.t('assistant.routeReady') : i18n.t('assistant.empty')),
    route,
    places,
  };
}

// Conversația rămâne în memorie cât e deschisă aplicația (închizi chatul și revii, e tot acolo).
let conversation: ChatMessage[] = [];
export const loadConversation = () => conversation;
export const keepConversation = (messages: ChatMessage[]) => {
  conversation = messages;
};
