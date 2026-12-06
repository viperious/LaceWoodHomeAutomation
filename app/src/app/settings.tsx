import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { signOut } from '@/ha/session';
import { useHaStore } from '@/ha/store';
import { useTheme } from '@/hooks/use-theme';

const WEB_TAB_BAR_HEIGHT = 72;

export default function SettingsScreen() {
  const theme = useTheme();
  const hassUrl = useHaStore((s) => s.hassUrl);
  const user = useHaStore((s) => s.user);
  const config = useHaStore((s) => s.config);
  const status = useHaStore((s) => s.status);

  return (
    <ThemedView style={styles.root}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.content}>
          <ThemedText type="subtitle">Settings</ThemedText>

          <ThemedView type="backgroundElement" style={styles.card}>
            <Row label="Home Assistant" value={hassUrl ?? ''} />
            <Row label="Status" value={status === 'connected' ? 'Connected' : 'Reconnecting…'} />
            <Row label="Home" value={config?.location_name ?? ''} />
            <Row label="Version" value={config?.version ?? ''} />
            <Row
              label="Signed in as"
              value={user ? `${user.name}${user.is_admin ? ' (administrator)' : ''}` : ''}
            />
          </ThemedView>

          <Pressable
            onPress={() => void signOut()}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.button,
              { borderColor: theme.danger, opacity: pressed ? 0.7 : 1 },
            ]}>
            <ThemedText type="smallBold" style={{ color: theme.danger }}>
              Sign out
            </ThemedText>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type="small" style={styles.value} numberOfLines={1}>
        {value || '–'}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center' },
  safeArea: { flex: 1, width: '100%', maxWidth: MaxContentWidth },
  content: {
    paddingHorizontal: Spacing.three,
    paddingTop: Platform.OS === 'web' ? WEB_TAB_BAR_HEIGHT + Spacing.three : Spacing.three,
    paddingBottom: BottomTabInset + Spacing.four,
    gap: Spacing.three,
  },
  card: { borderRadius: Spacing.three, paddingHorizontal: Spacing.three },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingVertical: Spacing.three,
  },
  value: { flex: 1, textAlign: 'right' },
  button: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
