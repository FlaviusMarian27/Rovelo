// Panoul „Sugestia zilei”: pornit / oprit și ora la care îți scrie Rovi, aleasă de tine
// (ore și minute cu + / −, plus câteva ore rapide). Același stil ca OptionSheet.
import { Bell, ChevronDown, ChevronUp, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Modal, Pressable, Switch, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { fonts, fontSize, radius, spacing } from '@/constants/theme';
import { makeStyles, useTheme } from '@/context/theme';
import { formatNudgeTime, type NudgeTime } from '@/services/daily-nudge';

const MINUTE_STEP = 5;
const PRESETS: { key: string; time: NudgeTime }[] = [
  { key: 'morning', time: { hour: 9, minute: 0 } },
  { key: 'noon', time: { hour: 13, minute: 0 } },
  { key: 'evening', time: { hour: 18, minute: 0 } },
];

type Props = {
  visible: boolean;
  onClose: () => void;
  current: NudgeTime | null; // null = oprită
  onSave: (time: NudgeTime | null) => void;
};

export function NudgeSheet({ visible, onClose, current, onSave }: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [enabled, setEnabled] = useState(current !== null);
  const [time, setTime] = useState<NudgeTime>(current ?? { hour: 18, minute: 0 });

  // la fiecare deschidere pornim de la setarea salvată
  useEffect(() => {
    if (!visible) return;
    setEnabled(current !== null);
    setTime(current ?? { hour: 18, minute: 0 });
  }, [visible, current]);

  const stepHour = (d: number) => setTime((v) => ({ ...v, hour: (v.hour + d + 24) % 24 }));
  const stepMinute = (d: number) =>
    setTime((v) => ({ ...v, minute: (v.minute + d * MINUTE_STEP + 60) % 60 }));

  const save = () => {
    onSave(enabled ? time : null);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t('common.close')}>
        <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + spacing.md }]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.icon}>
              <Bell size={20} color={colors.primary} strokeWidth={1.75} />
            </View>
            <Text style={styles.title}>{t('profile.nudgeTitle')}</Text>
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchLabel}>{t('profile.nudge')}</Text>
              <Text style={styles.switchHint}>{t('profile.nudgeHint')}</Text>
            </View>
            <Switch
              value={enabled}
              onValueChange={setEnabled}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={colors.onPrimary}
              accessibilityLabel={t('profile.nudge')}
            />
          </View>

          <View
            style={[styles.clock, !enabled && styles.disabled]}
            pointerEvents={enabled ? 'auto' : 'none'}>
            <Stepper
              value={String(time.hour).padStart(2, '0')}
              onUp={() => stepHour(1)}
              onDown={() => stepHour(-1)}
              upLabel={t('profile.nudgeHourUp')}
              downLabel={t('profile.nudgeHourDown')}
            />
            <Text style={styles.colon}>:</Text>
            <Stepper
              value={String(time.minute).padStart(2, '0')}
              onUp={() => stepMinute(1)}
              onDown={() => stepMinute(-1)}
              upLabel={t('profile.nudgeMinuteUp')}
              downLabel={t('profile.nudgeMinuteDown')}
            />
          </View>

          <View
            style={[styles.presets, !enabled && styles.disabled]}
            pointerEvents={enabled ? 'auto' : 'none'}>
            {PRESETS.map((p) => {
              const selected = p.time.hour === time.hour && p.time.minute === time.minute;
              return (
                <Pressable
                  key={p.key}
                  onPress={() => setTime(p.time)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.preset,
                    selected && styles.presetSelected,
                    pressed && { opacity: 0.7 },
                  ]}>
                  <Text style={[styles.presetLabel, selected && styles.presetLabelSelected]}>
                    {t(`profile.nudgePreset.${p.key}`)}
                  </Text>
                  <Text style={[styles.presetTime, selected && styles.presetLabelSelected]}>
                    {formatNudgeTime(p.time)}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Button title={t('profile.nudgeSave')} onPress={save} />
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            style={({ pressed }) => [styles.cancel, pressed && { opacity: 0.6 }]}>
            <Text style={styles.cancelText}>{t('common.cancel')}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Stepper({
  value,
  onUp,
  onDown,
  upLabel,
  downLabel,
}: {
  value: string;
  onUp: () => void;
  onDown: () => void;
  upLabel: string;
  downLabel: string;
}) {
  const styles = useStyles();
  return (
    <View style={styles.stepper}>
      <StepButton icon={ChevronUp} label={upLabel} onPress={onUp} />
      <Text style={styles.digits}>{value}</Text>
      <StepButton icon={ChevronDown} label={downLabel} onPress={onDown} />
    </View>
  );
}

function StepButton({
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
      hitSlop={6}
      style={({ pressed }) => [
        styles.stepButton,
        pressed && { backgroundColor: colors.primarySoft },
      ]}>
      <Icon size={24} color={colors.text} strokeWidth={1.75} />
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.backdrop },
  sheet: {
    backgroundColor: colors.background,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginBottom: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md - 4,
    marginBottom: spacing.md,
  },
  icon: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: fonts.semibold, fontSize: fontSize.lg, color: colors.text },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  switchLabel: { fontFamily: fonts.medium, fontSize: fontSize.md, color: colors.text },
  switchHint: {
    marginTop: 2,
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    lineHeight: 17,
    color: colors.textSecondary,
  },
  clock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    marginVertical: spacing.lg,
  },
  disabled: { opacity: 0.35 },
  stepper: { alignItems: 'center', gap: spacing.xs },
  stepButton: {
    width: 56,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  digits: {
    fontFamily: fonts.semibold,
    fontSize: 44,
    lineHeight: 54,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  colon: { fontFamily: fonts.semibold, fontSize: 44, lineHeight: 54, color: colors.textMuted },
  presets: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg },
  preset: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  presetSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  presetLabel: { fontFamily: fonts.medium, fontSize: fontSize.xs + 1, color: colors.text },
  presetTime: {
    marginTop: 2,
    fontFamily: fonts.regular,
    fontSize: fontSize.xs,
    color: colors.textSecondary,
  },
  presetLabelSelected: { color: colors.primary },
  cancel: { alignItems: 'center', paddingVertical: spacing.md, marginTop: spacing.xs },
  cancelText: { fontFamily: fonts.medium, fontSize: fontSize.md, color: colors.textSecondary },
}));
