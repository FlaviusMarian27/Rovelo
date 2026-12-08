// „Despre loc”: o descriere pentru orice loc din OpenStreetMap, fără AI.
// Textul: descrierea din OSM (în limba aplicației, dacă există), altfel o propoziție după tipul
// locului. Dedesubt, ce știm sigur: anul, arhitectul, stilul, monument istoric, program, adresă.
import {
  CalendarDays,
  Church,
  Clock,
  Globe,
  Landmark,
  MapPin,
  Palette,
  PencilRuler,
  ShieldCheck,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { fonts, fontSize, spacing } from '@/constants/theme';
import { makeStyles, useTheme } from '@/context/theme';
import { cachedPlaceInfo, fetchPlaceInfo, type PlaceDetails } from '@/services/place-info';

type Fact = { icon: LucideIcon; label: string; value: string; url?: string };

const ROMAN = [
  '',
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
  'XIII',
  'XIV',
  'XV',
  'XVI',
  'XVII',
  'XVIII',
  'XIX',
  'XX',
  'XXI',
];

// "art_nouveau" → "Art nouveau"; "italian;pizza" → "Italian, pizza"
const pretty = (v: string) => {
  const s = v
    .split(';')
    .map((p) => p.trim().replace(/_/g, ' '))
    .filter(Boolean)
    .join(', ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export function PlaceAbout({ id, kind }: { id: string; kind?: string }) {
  const { t, i18n } = useTranslation();
  const styles = useStyles();
  const [details, setDetails] = useState<PlaceDetails | null>(
    () => cachedPlaceInfo(id)?.details ?? null,
  );
  const [placeKind, setPlaceKind] = useState(kind ?? cachedPlaceInfo(id)?.kind);

  useEffect(() => {
    let alive = true;
    fetchPlaceInfo(id)
      .then((info) => {
        if (!alive) return;
        setDetails(info.details ?? {});
        setPlaceKind(info.kind);
      })
      .catch(() => alive && setDetails({})); // fără server: rămâne propoziția după tip
    return () => {
      alive = false;
    };
  }, [id]);

  const d = details ?? {};
  const lang = i18n.language;
  const described = d[`description:${lang}`] ?? d.description;
  const generic = placeKind ? t(`about.kinds.${placeKind}`, { defaultValue: '' }) : '';
  const text = described || generic;

  const translated = (group: string, v: string) =>
    v
      .split(';')
      .map((p) => t(`about.${group}.${p.trim()}`, { defaultValue: pretty(p) }))
      .join(', ');

  const year = (v: string) => {
    const c = /^C(\d{1,2})$/i.exec(v.trim());
    if (c) return t('about.century', { n: Number(c[1]), roman: ROMAN[Number(c[1])] ?? c[1] });
    return v.replace(/^(\d{4})-\d{2}(-\d{2})?$/, '$1').replace('..', '–');
  };

  const facts: Fact[] = [];
  if (d.start_date)
    facts.push({ icon: CalendarDays, label: t('about.built'), value: year(d.start_date) });
  if (d.architect)
    facts.push({ icon: PencilRuler, label: t('about.architect'), value: d.architect });
  if (d['building:architecture'])
    facts.push({
      icon: Landmark,
      label: t('about.style'),
      value: translated('styles', d['building:architecture']),
    });
  if (d.heritage || d['ref:LMI'])
    facts.push({ icon: ShieldCheck, label: t('about.heritage'), value: d['ref:LMI'] ?? '' });
  if (d.denomination || d.religion)
    facts.push({
      icon: Church,
      label: t('about.faith'),
      value: translated('faiths', (d.denomination ?? d.religion)!),
    });
  if (d.artist_name) facts.push({ icon: Palette, label: t('about.artist'), value: d.artist_name });
  if (d.cuisine)
    facts.push({ icon: UtensilsCrossed, label: t('about.cuisine'), value: pretty(d.cuisine) });
  if (d.opening_hours) facts.push({ icon: Clock, label: t('about.hours'), value: d.opening_hours });
  if (d['addr:street'])
    facts.push({
      icon: MapPin,
      label: t('about.address'),
      value: [d['addr:street'], d['addr:housenumber']].filter(Boolean).join(' '),
    });
  const site = d.website ?? d['contact:website'];
  if (site) {
    const url = /^https?:\/\//i.test(site) ? site : `https://${site}`;
    facts.push({
      icon: Globe,
      label: t('about.website'),
      value: url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''),
      url,
    });
  }

  if (!text && !facts.length) return null;

  return (
    <View style={styles.section}>
      <Text style={styles.heading}>{t('about.title')}</Text>
      {!!text && <Text style={styles.text}>{text}</Text>}
      {facts.map((f) => (
        <FactRow key={f.label} fact={f} />
      ))}
    </View>
  );
}

function FactRow({ fact }: { fact: Fact }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { icon: Icon, label, value, url } = fact;
  const content = (
    <>
      <Icon size={18} color={colors.textSecondary} strokeWidth={1.75} />
      <Text style={styles.label}>{label}</Text>
      {!!value && (
        <Text style={[styles.value, url && styles.link]} numberOfLines={3}>
          {value}
        </Text>
      )}
    </>
  );
  return url ? (
    <Pressable
      onPress={() => Linking.openURL(url)}
      accessibilityRole="link"
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
      {content}
    </Pressable>
  ) : (
    <View style={styles.row}>{content}</View>
  );
}

const useStyles = makeStyles((colors) => ({
  section: { marginTop: spacing.lg, gap: spacing.sm },
  heading: { fontFamily: fonts.semibold, fontSize: fontSize.md, color: colors.text },
  text: {
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    lineHeight: 25,
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  label: {
    width: 120,
    fontFamily: fonts.medium,
    fontSize: fontSize.sm,
    lineHeight: 20,
    color: colors.text,
  },
  value: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: fontSize.sm,
    lineHeight: 20,
    color: colors.textSecondary,
  },
  link: { color: colors.primary },
}));
