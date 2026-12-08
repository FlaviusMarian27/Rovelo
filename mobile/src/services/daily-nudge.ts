// Sugestia zilei: o notificare locală pe zi, la ora aleasă în Profil, cu un mesaj încurajator
// (o plimbare, puțină mișcare, un traseu salvat, „n-ai mai ieșit de câteva zile”).
// Notificările locale nu au nevoie de server; programăm următoarele 14 zile, fiecare cu alt mesaj,
// și le refacem la fiecare deschidere a aplicației (mesajele țin cont de ultima plimbare).
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import i18n from '@/i18n';

const SETTINGS_KEY = 'rovelo.nudge';
const LAST_WALK_KEY = 'rovelo.lastWalk';
const CHANNEL = 'daily';
const DAYS = 14;
const GENERAL = 8; // nudge.general.m1 … m8

/** Ora sugestiei zilnice (aleasă de utilizator în Profil). */
export type NudgeTime = { hour: number; minute: number };

export const formatNudgeTime = ({ hour, minute }: NudgeTime) =>
  `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

// Notificarea apare și cu aplicația deschisă
try {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
} catch {
  // web: fără notificări
}

/** Ora sugestiei zilnice, sau null dacă e oprită. */
export async function getNudgeTime(): Promise<NudgeTime | null> {
  try {
    const raw = await AsyncStorage.getItem(SETTINGS_KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<NudgeTime> | null) : null;
    if (!saved || typeof saved.hour !== 'number') return null;
    return { hour: saved.hour, minute: typeof saved.minute === 'number' ? saved.minute : 0 };
  } catch {
    return null;
  }
}

/** Ține minte când ai pornit ultima plimbare (pentru „n-ai mai ieșit de X zile”). */
export function rememberWalk() {
  AsyncStorage.setItem(LAST_WALK_KEY, String(Date.now())).catch(() => {});
}

async function lastWalk(): Promise<number | null> {
  try {
    const raw = await AsyncStorage.getItem(LAST_WALK_KEY);
    return raw ? Number(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Pornește (cu ora aleasă) sau oprește (null) sugestia zilei.
 * Întoarce false dacă utilizatorul n-a dat voie la notificări.
 */
export async function setNudgeTime(time: NudgeTime | null, ctx: NudgeContext): Promise<boolean> {
  if (time !== null) {
    const { granted } = await Notifications.requestPermissionsAsync();
    if (!granted) return false;
  }
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(time)).catch(() => {});
  await scheduleNudges(ctx, time);
  if (time !== null) {
    // confirmare imediată: vezi pe loc cum arată (și că notificările merg)
    await Notifications.scheduleNotificationAsync({
      content: {
        title: i18n.t('nudge.on.title'),
        body: i18n.t('nudge.on.body', { time: formatNudgeTime(time) }),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 3,
        channelId: CHANNEL,
      },
    }).catch(() => {});
  }
  return true;
}

export type NudgeContext = { name?: string; city: string; savedRoutes: number };

/** Reprogramează următoarele zile (la pornirea aplicației și când se schimbă setarea). */
export async function scheduleNudges(ctx: NudgeContext, time?: NudgeTime | null) {
  const at = time === undefined ? await getNudgeTime() : time;
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (at === null) return;
    const { granted } = await Notifications.getPermissionsAsync();
    if (!granted) return;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: i18n.t('nudge.channel'),
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }

    const walkedAt = await lastWalk();
    const now = new Date();
    for (let d = 0; d < DAYS; d++) {
      const when = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + d,
        at.hour,
        at.minute,
        0,
      );
      if (when.getTime() <= now.getTime() + 60_000) continue; // ora de azi a trecut deja
      const { title, body } = message(when, d, walkedAt, ctx);
      await Notifications.scheduleNotificationAsync({
        content: { title, body, data: { kind: 'nudge' } },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: when,
          channelId: CHANNEL,
        },
      });
    }
  } catch {
    // pe web / fără modul de notificări: nu programăm nimic
  }
}

/** Mesajul pentru o zi: „n-ai mai ieșit” > weekend > traseu salvat > unul din mesajele generale. */
function message(when: Date, dayIndex: number, walkedAt: number | null, ctx: NudgeContext) {
  const vars = { name: ctx.name ?? '', city: ctx.city, count: ctx.savedRoutes };
  const t = (key: string, extra: Record<string, unknown> = {}) =>
    i18n.t(key, { ...vars, ...extra });
  const named = (key: string) => (ctx.name ? t(`${key}Named`) : t(key));

  const idleDays = walkedAt ? Math.floor((when.getTime() - walkedAt) / 86_400_000) : null;
  if (idleDays !== null && idleDays >= 3 && dayIndex % 2 === 0) {
    return { title: named('nudge.idle.title'), body: t('nudge.idle.body', { days: idleDays }) };
  }
  const day = when.getDay();
  if ((day === 6 || day === 0) && dayIndex % 3 !== 2) {
    return { title: t('nudge.weekend.title'), body: t('nudge.weekend.body') };
  }
  if (ctx.savedRoutes > 0 && dayIndex % 4 === 3) {
    return { title: t('nudge.saved.title'), body: t('nudge.saved.body') };
  }
  // mesaj diferit de la o zi la alta (și nu mereu același în aceeași zi a săptămânii)
  const dayOfYear = Math.floor(
    (when.getTime() - new Date(when.getFullYear(), 0, 0).getTime()) / 86_400_000,
  );
  const n = (dayOfYear % GENERAL) + 1;
  return { title: t(`nudge.general.m${n}.title`), body: t(`nudge.general.m${n}.body`) };
}
