// Reprogramează sugestia zilei când pornește aplicația și când se schimbă ce apare în mesaje
// (contul, orașul, limba, câte trasee ai salvate). Nu desenează nimic.
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { useCity } from '@/context/city';
import { useRoute } from '@/context/route';
import { useSession } from '@/context/session';
import { scheduleNudges } from '@/services/daily-nudge';

export function NudgeScheduler() {
  const { user } = useSession();
  const { city } = useCity();
  const { savedRoutes } = useRoute();
  const { i18n } = useTranslation();
  const name = user && !user.isGuest ? user.firstName : undefined;

  useEffect(() => {
    if (!user) return;
    scheduleNudges({ name, city: city.name, savedRoutes: savedRoutes.length });
  }, [user, name, city.name, savedRoutes.length, i18n.language]);

  return null;
}
