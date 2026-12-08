// Place story: poza (cea făcută de tine, dacă vii din Scan), povestea locului,
// "Add to route" și "Save". Stă în tab-ul Route, deci Back te duce de unde ai venit.
// Locurile din OpenStreetMap n-au poveste scrisă de noi: „Spune-mi povestea” o cere lui Rovi.
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  Clock,
  Landmark,
  MapPin,
  Plus,
  Share2,
  Sun,
  type LucideIcon,
} from 'lucide-react-native';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Mascot } from '@/components/assistant/mascot';
import { PlaceAbout } from '@/components/place/place-about';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { fonts, fontSize, radius, spacing } from '@/constants/theme';
import { useCity } from '@/context/city';
import { useRoute } from '@/context/route';
import { useSession } from '@/context/session';
import { makeStyles, useTheme } from '@/context/theme';
import { findPlace, placeStories } from '@/data/mock';
import { kindIcon } from '@/data/place-kinds';
import { cachedPlace } from '@/services/place-cache';
import { cachedStory, canTellStory, tellStory } from '@/services/story-api';
import type { PlaceStory } from '@/types';

export default function PlaceScreen() {
  const { colors } = useTheme();
  const styles = useStyles();
  const { t } = useTranslation();
  const { id, photo } = useLocalSearchParams<{ id: string; photo?: string }>();
  const { activeRoute, addStop, isPlaceSaved, toggleSavedPlace, savedPlaces } = useRoute();
  const savedSnapshot = savedPlaces.find((p) => p.id === id);
  const place =
    findPlace(id) ??
    activeRoute?.stops.find((s) => s.id === id) ??
    savedSnapshot ??
    cachedPlace(id);
  const { user, token } = useSession();
  const { city } = useCity();
  const [aiStory, setAiStory] = useState<PlaceStory | undefined>(() => cachedStory(id));
  const [writing, setWriting] = useState(false);
  const [storyError, setStoryError] = useState<string | null>(null);
  const story = placeStories[id] ?? savedSnapshot?.story ?? aiStory;

  if (!place) {
    return (
      <SafeAreaView style={styles.safe}>
        <EmptyState
          icon={Landmark}
          title={t('place.notFound')}
          text={t('place.notFoundText')}
          action={{ title: t('common.goBack'), onPress: () => router.back() }}
        />
      </SafeAreaView>
    );
  }

  const inRoute = !!activeRoute?.stops.some((s) => s.id === place.id);
  const KindIcon = kindIcon(place.kind);
  const saved = isPlaceSaved(place.id);

  async function onTellStory() {
    if (writing) return;
    setWriting(true);
    setStoryError(null);
    try {
      setAiStory(
        await tellStory(place!, {
          city: city.name,
          token: user?.isGuest ? null : token,
        }),
      );
    } catch (e) {
      setStoryError(e instanceof Error && e.message ? e.message : t('place.storyFailed'));
    } finally {
      setWriting(false);
    }
  }

  function onAdd() {
    // fără rută activă, locul ăsta începe una nouă
    addStop(place!);
  }

  const onShare = () =>
    Share.share({
      message: story
        ? `${place.name}${story.area ? ` (${story.area})` : ''}\n\n${story.story}\n\n— via Rovelo`
        : `${place.name}\n\n— via Rovelo`,
    });

  return (
    <View style={styles.safe}>
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.lg }} bounces={false}>
        <View style={styles.hero}>
          {photo ? (
            <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <View style={styles.heroPlaceholder}>
              <View style={styles.heroIcon}>
                <KindIcon size={56} color={colors.primary} strokeWidth={1.5} />
              </View>
            </View>
          )}
          <SafeAreaView edges={['top']} style={styles.heroBar}>
            <HeroButton icon={ArrowLeft} label={t('common.back')} onPress={() => router.back()} />
            <HeroButton icon={Share2} label={t('place.share')} onPress={onShare} />
          </SafeAreaView>
          <View style={styles.visitBadge}>
            <Clock size={14} color={colors.text} strokeWidth={2} />
            <Text style={styles.visitText}>{t('place.visit', { min: place.visitMinutes })}</Text>
          </View>
        </View>

        <View style={styles.body}>
          {!!(story?.category || place.blurb) && (
            <Text style={styles.category}>{(story?.category ?? place.blurb).toUpperCase()}</Text>
          )}
          <Text style={styles.title}>{place.name}</Text>
          {story ? (
            <>
              {!!story.area && (
                <View style={styles.areaRow}>
                  <MapPin size={16} color={colors.textSecondary} strokeWidth={1.75} />
                  <Text style={styles.area}>{story.area}</Text>
                </View>
              )}

              <Text style={styles.story}>{story.story}</Text>

              {!!story.tip && (
                <View style={styles.tipRow}>
                  <Sun size={18} color={colors.textSecondary} strokeWidth={1.75} />
                  <Text style={styles.tip}>{story.tip}</Text>
                </View>
              )}

              {!!story.source && (
                <View style={styles.sourceRow}>
                  <Mascot size={22} />
                  <Text style={styles.source}>
                    {story.source === 'wikipedia'
                      ? t('place.byRoviWiki')
                      : story.source === 'osm'
                        ? t('place.byRoviOsm')
                        : t('place.byRoviNoSource')}
                  </Text>
                </View>
              )}
            </>
          ) : canTellStory(place.id) ? (
            <View style={styles.tellCard}>
              <Mascot size={44} thinking={writing} />
              <View style={styles.tellText}>
                <Text style={styles.tellTitle}>
                  {writing ? t('place.writing') : t('place.tellTitle')}
                </Text>
                <Text style={styles.tellHint}>{storyError ?? t('place.tellHint')}</Text>
              </View>
              {writing ? (
                <ActivityIndicator color={colors.primary} />
              ) : (
                <Pressable
                  onPress={onTellStory}
                  accessibilityRole="button"
                  hitSlop={6}
                  style={({ pressed }) => [styles.tellButton, pressed && { opacity: 0.8 }]}>
                  <Text style={styles.tellButtonText}>
                    {storyError ? t('place.retry') : t('place.tell')}
                  </Text>
                </Pressable>
              )}
            </View>
          ) : (
            <Text style={styles.storySoon}>{t('place.storySoon')}</Text>
          )}

          {canTellStory(place.id) && <PlaceAbout id={place.id} kind={place.kind} />}
        </View>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={styles.actions}>
        <View style={styles.addButton}>
          <Button
            title={inRoute ? t('place.inRoute') : t('place.addToRoute')}
            icon={inRoute ? Check : Plus}
            disabled={inRoute}
            onPress={onAdd}
          />
        </View>
        <Button
          title={saved ? t('place.saved') : t('place.save')}
          icon={saved ? BookmarkCheck : Bookmark}
          variant="outline"
          onPress={() => toggleSavedPlace(story ? { ...place, story } : place)}
        />
      </SafeAreaView>
    </View>
  );
}

function HeroButton({
  icon: Icon,
  label,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [styles.heroButton, pressed && { opacity: 0.7 }]}>
      <Icon size={22} color={colors.text} strokeWidth={1.75} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  hero: { height: 330, backgroundColor: colors.surface },
  heroPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  heroIcon: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBar: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
  },
  heroButton: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  visitBadge: {
    position: 'absolute',
    right: spacing.md,
    bottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md - 4,
    height: 32,
    borderRadius: radius.full,
    backgroundColor: colors.background,
  },
  visitText: {
    fontFamily: fonts.medium,
    fontSize: fontSize.xs + 1,
    color: colors.text,
  },
  body: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  category: {
    fontFamily: fonts.medium,
    fontSize: fontSize.xs,
    letterSpacing: 0.5,
    color: colors.textSecondary,
  },
  title: {
    marginTop: spacing.sm,
    fontFamily: fonts.semibold,
    fontSize: fontSize.xl,
    lineHeight: 34,
    color: colors.text,
  },
  areaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.sm,
  },
  area: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  story: {
    marginTop: spacing.lg,
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    lineHeight: 25,
    color: colors.textSecondary,
  },
  storySoon: {
    marginTop: spacing.lg,
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    lineHeight: 21,
    color: colors.textMuted,
    fontStyle: 'italic',
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  sourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  source: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.textMuted,
  },
  tellCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md - 4,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  tellText: { flex: 1 },
  tellTitle: {
    fontFamily: fonts.semibold,
    fontSize: fontSize.sm,
    color: colors.text,
  },
  tellHint: {
    marginTop: 2,
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  tellButton: {
    paddingHorizontal: spacing.md,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tellButtonText: {
    fontFamily: fonts.semibold,
    fontSize: fontSize.xs + 1,
    color: colors.onPrimary,
  },
  tip: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    color: colors.textSecondary,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.md - 4,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  addButton: { flex: 1 },
}));
