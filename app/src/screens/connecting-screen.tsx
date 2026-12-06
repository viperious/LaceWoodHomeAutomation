import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { retryNow, signOut } from '@/ha/session';
import { useHaStore } from '@/ha/store';
import { useTheme } from '@/hooks/use-theme';

/** Shown between having credentials and having a live connection. */
export function ConnectingScreen() {
  const theme = useTheme();
  const status = useHaStore((s) => s.status);
  const error = useHaStore((s) => s.error);
  const hassUrl = useHaStore((s) => s.hassUrl);
  const unreachable = status === 'unreachable';

  return (
    <ThemedView style={styles.root}>
      <ActivityIndicator size="large" color={theme.accent} />
      <ThemedText type="smallBold">
        {unreachable ? 'Trying to reach Home Assistant' : 'Connecting'}
      </ThemedText>
      {hassUrl && (
        <ThemedText type="small" themeColor="textSecondary">
          {hassUrl}
        </ThemedText>
      )}
      {unreachable && (
        <>
          {error && (
            <ThemedText type="small" style={[styles.message, { color: theme.danger }]}>
              {error}
            </ThemedText>
          )}
          <Pressable
            onPress={() => void retryNow()}
            accessibilityRole="button"
            style={[styles.button, { backgroundColor: theme.accent }]}>
            <ThemedText type="smallBold" style={{ color: theme.onAccent }}>
              Try now
            </ThemedText>
          </Pressable>
          <Pressable onPress={() => void signOut()} accessibilityRole="button" style={styles.link}>
            <ThemedText type="small" style={{ color: theme.accent }}>
              Sign out
            </ThemedText>
          </Pressable>
        </>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    padding: Spacing.four,
  },
  message: { textAlign: 'center', maxWidth: 360 },
  button: {
    marginTop: Spacing.three,
    borderRadius: Spacing.two,
    minHeight: 44,
    paddingHorizontal: Spacing.four,
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: { paddingVertical: Spacing.two },
});
