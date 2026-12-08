// Butonul rotund cu Rovi de pe Acasă: deschide chatul cu asistentul AI.
import { router } from 'expo-router';
import { Pressable, type ViewStyle } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { Mascot } from '@/components/assistant/mascot';
import { makeStyles } from '@/context/theme';

export function AssistantButton({ style }: { style?: ViewStyle }) {
  const styles = useStyles();
  const { t } = useTranslation();
  return (
    <Animated.View entering={ZoomIn.delay(400).springify().damping(12)} style={style}>
      <Pressable
        onPress={() => router.push('/assistant')}
        accessibilityRole="button"
        accessibilityLabel={t('assistant.open')}
        style={({ pressed }) => [styles.button, pressed && { transform: [{ scale: 0.94 }] }]}>
        <Mascot size={42} />
      </Pressable>
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) => ({
  button: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.shadow,
    shadowOpacity: 0.15,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
}));
