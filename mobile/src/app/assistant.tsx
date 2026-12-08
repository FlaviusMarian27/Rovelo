// Chatul cu Rovi, asistentul AI. Se deschide din butonul cu mascota de pe Acasă.
// Deocamdată răspunsurile sunt de test (services/assistant.ts); interfața e cea finală.
import { router } from 'expo-router';
import { ArrowUp, RotateCcw, X } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Mascot } from '@/components/assistant/mascot';
import { fonts, fontSize, radius, spacing } from '@/constants/theme';
import { useSession } from '@/context/session';
import { makeStyles, useTheme } from '@/context/theme';
import { ask, keepConversation, loadConversation, type ChatMessage } from '@/services/assistant';

const SUGGESTIONS = ['s1', 's2', 's3', 's4'] as const;

export default function AssistantScreen() {
  const { colors, scheme } = useTheme();
  const styles = useStyles();
  const { t } = useTranslation();
  const { user } = useSession();
  const [messages, setMessages] = useState<ChatMessage[]>(loadConversation);
  const [text, setText] = useState('');
  const [thinking, setThinking] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => keepConversation(messages), [messages]);

  async function send(raw: string) {
    const q = raw.trim();
    if (!q || thinking) return;
    const next: ChatMessage[] = [...messages, { id: `u${Date.now()}`, role: 'user', text: q }];
    setMessages(next);
    setText('');
    setThinking(true);
    try {
      const answer = await ask(next);
      setMessages((cur) => [...cur, { id: `a${Date.now()}`, role: 'assistant', text: answer }]);
    } catch {
      setMessages((cur) => [
        ...cur,
        { id: `a${Date.now()}`, role: 'assistant', text: t('assistant.error') },
      ]);
    } finally {
      setThinking(false);
    }
  }

  const empty = messages.length === 0;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Mascot size={40} thinking={thinking} />
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{t('assistant.name')}</Text>
          <Text style={styles.subtitle}>
            {thinking ? t('assistant.thinking') : t('assistant.subtitle')}
          </Text>
        </View>
        {!empty && (
          <Pressable
            onPress={() => setMessages([])}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('assistant.clear')}
            style={styles.headerBtn}>
            <RotateCcw size={20} color={colors.textSecondary} strokeWidth={1.75} />
          </Pressable>
        )}
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('common.close')}
          style={styles.headerBtn}>
          <X size={22} color={colors.text} strokeWidth={1.75} />
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          ref={scroll}
          contentContainerStyle={[styles.content, empty && styles.contentEmpty]}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
          {empty ? (
            <View style={styles.welcome}>
              <Mascot size={96} />
              <Text style={styles.hello}>
                {user && !user.isGuest
                  ? t('assistant.greeting', { name: user.firstName })
                  : t('assistant.greetingAnon')}
              </Text>
              <Text style={styles.intro}>{t('assistant.intro')}</Text>
              <View style={styles.suggestions}>
                {SUGGESTIONS.map((k) => (
                  <Pressable
                    key={k}
                    onPress={() => send(t(`assistant.suggestions.${k}`))}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.suggestion, pressed && { opacity: 0.7 }]}>
                    <Text style={styles.suggestionText}>{t(`assistant.suggestions.${k}`)}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            messages.map((m) => (
              <Animated.View
                key={m.id}
                entering={FadeInDown.duration(220)}
                style={[styles.row, m.role === 'user' ? styles.rowUser : styles.rowBot]}>
                {m.role === 'assistant' && <Mascot size={28} />}
                <View
                  style={[styles.bubble, m.role === 'user' ? styles.bubbleUser : styles.bubbleBot]}>
                  <Text style={m.role === 'user' ? styles.textUser : styles.textBot}>{m.text}</Text>
                </View>
              </Animated.View>
            ))
          )}
          {thinking && (
            <Animated.View entering={FadeInDown.duration(200)} style={[styles.row, styles.rowBot]}>
              <Mascot size={28} thinking />
              <View style={[styles.bubble, styles.bubbleBot]}>
                <Text style={styles.dots}>•••</Text>
              </View>
            </Animated.View>
          )}
        </ScrollView>

        <View style={styles.inputBar}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={t('assistant.placeholder')}
            placeholderTextColor={colors.textMuted}
            style={styles.input}
            multiline
            maxLength={500}
            keyboardAppearance={scheme}
          />
          <Pressable
            onPress={() => send(text)}
            disabled={!text.trim() || thinking}
            accessibilityRole="button"
            accessibilityLabel={t('assistant.send')}
            style={({ pressed }) => [
              styles.send,
              (!text.trim() || thinking) && styles.sendDisabled,
              pressed && { opacity: 0.8 },
            ]}>
            <ArrowUp size={20} color={colors.onPrimary} strokeWidth={2.25} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 4,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  name: { fontFamily: fonts.semibold, fontSize: fontSize.md + 1, color: colors.text },
  subtitle: { fontFamily: fonts.regular, fontSize: fontSize.xs + 1, color: colors.textSecondary },
  headerBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  content: { padding: spacing.md, gap: spacing.md },
  contentEmpty: { flexGrow: 1, justifyContent: 'center' },
  welcome: { alignItems: 'center', gap: spacing.sm + 4, paddingHorizontal: spacing.sm },
  hello: {
    marginTop: spacing.sm,
    fontFamily: fonts.semibold,
    fontSize: fontSize.lg + 2,
    color: colors.text,
    textAlign: 'center',
  },
  intro: {
    fontFamily: fonts.regular,
    fontSize: fontSize.sm + 1,
    lineHeight: 22,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  suggestions: { alignSelf: 'stretch', gap: spacing.sm, marginTop: spacing.md },
  suggestion: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 4,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  suggestionText: { fontFamily: fonts.medium, fontSize: fontSize.sm + 1, color: colors.text },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  rowUser: { justifyContent: 'flex-end', paddingLeft: spacing.xxl },
  rowBot: { justifyContent: 'flex-start', paddingRight: spacing.xl },
  bubble: {
    flexShrink: 1,
    paddingHorizontal: spacing.md - 2,
    paddingVertical: spacing.sm + 2,
    borderRadius: radius.lg,
  },
  bubbleUser: { backgroundColor: colors.primary, borderBottomRightRadius: radius.sm / 2 },
  bubbleBot: { backgroundColor: colors.surface, borderBottomLeftRadius: radius.sm / 2 },
  textUser: {
    fontFamily: fonts.regular,
    fontSize: fontSize.md - 1,
    lineHeight: 21,
    color: colors.onPrimary,
  },
  textBot: {
    fontFamily: fonts.regular,
    fontSize: fontSize.md - 1,
    lineHeight: 21,
    color: colors.text,
  },
  dots: {
    fontFamily: fonts.semibold,
    fontSize: fontSize.md,
    letterSpacing: 2,
    color: colors.textMuted,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.background,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: spacing.md,
    paddingTop: 11,
    paddingBottom: 11,
    borderRadius: 22,
    backgroundColor: colors.surface,
    fontFamily: fonts.regular,
    fontSize: fontSize.md,
    color: colors.text,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: { opacity: 0.4 },
}));
