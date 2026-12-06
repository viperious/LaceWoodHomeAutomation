import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { oauthAvailable } from '@/ha/auth';
import { signInWithOAuth, signInWithToken } from '@/ha/session';
import { useHaStore } from '@/ha/store';
import { useTheme } from '@/hooks/use-theme';

const DEFAULT_URL = process.env.EXPO_PUBLIC_HA_URL ?? '';

export function LoginScreen() {
  const theme = useTheme();
  const error = useHaStore((s) => s.error);
  const lastUrl = useHaStore((s) => s.hassUrl);

  const [url, setUrl] = useState(lastUrl ?? DEFAULT_URL);
  const [token, setToken] = useState('');
  const [useToken, setUseToken] = useState(!oauthAvailable);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await (useToken ? signInWithToken(url, token) : signInWithOAuth(url));
    } finally {
      setBusy(false);
    }
  };

  const inputStyle = [
    styles.input,
    { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: theme.border },
  ];

  return (
    <ThemedView style={styles.root}>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <ThemedText type="subtitle">LaceWood</ThemedText>
            <ThemedText themeColor="textSecondary">
              Connect to your Home Assistant to get started.
            </ThemedText>

            <ThemedText type="smallBold" style={styles.label}>
              Home Assistant address
            </ThemedText>
            <TextInput
              style={inputStyle}
              value={url}
              onChangeText={setUrl}
              placeholder="http://homeassistant.local:8123"
              placeholderTextColor={theme.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              inputMode="url"
              returnKeyType={useToken ? 'next' : 'go'}
              onSubmitEditing={useToken ? undefined : submit}
              accessibilityLabel="Home Assistant address"
            />

            {useToken && (
              <>
                <ThemedText type="smallBold" style={styles.label}>
                  Long-lived access token
                </ThemedText>
                <TextInput
                  style={inputStyle}
                  value={token}
                  onChangeText={setToken}
                  placeholder="Paste the token"
                  placeholderTextColor={theme.textSecondary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  secureTextEntry
                  returnKeyType="go"
                  onSubmitEditing={submit}
                  accessibilityLabel="Long-lived access token"
                />
                <ThemedText type="small" themeColor="textSecondary">
                  In Home Assistant: your profile, Security, Long-lived access tokens.
                </ThemedText>
              </>
            )}

            {error && (
              <ThemedText type="small" style={{ color: theme.danger }} accessibilityRole="alert">
                {error}
              </ThemedText>
            )}

            <Pressable
              onPress={submit}
              disabled={busy}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.button,
                { backgroundColor: theme.accent, opacity: busy || pressed ? 0.7 : 1 },
              ]}>
              {busy ? (
                <ActivityIndicator color={theme.onAccent} />
              ) : (
                <ThemedText type="smallBold" style={{ color: theme.onAccent }}>
                  {useToken ? 'Connect' : 'Sign in with Home Assistant'}
                </ThemedText>
              )}
            </Pressable>

            {oauthAvailable && (
              <Pressable
                onPress={() => setUseToken((v) => !v)}
                accessibilityRole="button"
                style={styles.switchMode}>
                <ThemedText type="small" style={{ color: theme.accent }}>
                  {useToken ? 'Sign in with your Home Assistant login instead' : 'Use an access token instead'}
                </ThemedText>
              </Pressable>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  safeArea: { flex: 1, alignItems: 'center' },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: Spacing.four,
    gap: Spacing.two,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  label: { marginTop: Spacing.three },
  input: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: 12,
    fontSize: 16,
  },
  button: {
    marginTop: Spacing.three,
    borderRadius: Spacing.two,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.three,
  },
  switchMode: { alignSelf: 'center', paddingVertical: Spacing.three },
});
