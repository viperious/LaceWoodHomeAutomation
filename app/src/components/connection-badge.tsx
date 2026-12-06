import { StyleSheet, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useHaStore } from '@/ha/store';
import { useTheme } from '@/hooks/use-theme';

import { ThemedText } from './themed-text';

/** A dot plus "Live" / "Reconnecting…" so stale data is never mistaken for current. */
export function ConnectionBadge() {
  const theme = useTheme();
  const live = useHaStore((s) => s.status === 'connected');

  return (
    <View style={styles.row} accessibilityRole="text">
      <View style={[styles.dot, { backgroundColor: live ? theme.success : theme.danger }]} />
      <ThemedText type="small" themeColor="textSecondary">
        {live ? 'Live' : 'Reconnecting…'}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
