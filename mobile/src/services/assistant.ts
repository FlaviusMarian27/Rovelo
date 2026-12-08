// Asistentul Rovi. Deocamdată răspunsurile sunt de test (doar interfața);
// la pasul următor, ask() cheamă backend-ul (POST /api/assistant/chat), unde stă cheia modelului AI.
import i18n from '@/i18n';

export type ChatMessage = { id: string; role: 'user' | 'assistant'; text: string };

/** Răspunsul lui Rovi la ultima întrebare. Primește toată conversația (agentul are nevoie de context). */
export async function ask(messages: ChatMessage[]): Promise<string> {
  await new Promise((r) => setTimeout(r, 1100)); // "se gândește"
  const last = messages[messages.length - 1]?.text.toLowerCase() ?? '';
  if (/plimb|walk|rut|route|traseu|spazier|balade|paseo|passegg|séta/.test(last)) {
    return i18n.t('assistant.mock.walk');
  }
  if (/aproape|near|lângă|nähe|près|cerca|vicin|közel/.test(last)) {
    return i18n.t('assistant.mock.nearby');
  }
  return i18n.t('assistant.mock.default');
}

// Conversația rămâne în memorie cât e deschisă aplicația (închizi chatul și revii, e tot acolo).
let conversation: ChatMessage[] = [];
export const loadConversation = () => conversation;
export const keepConversation = (messages: ChatMessage[]) => {
  conversation = messages;
};
