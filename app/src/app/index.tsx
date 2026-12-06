import type { HassEntity } from 'home-assistant-js-websocket';
import { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  SectionList,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConnectionBadge } from '@/components/connection-badge';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import {
  floorFilters,
  formatState,
  friendlyName,
  groupByArea,
  isOffline,
} from '@/ha/selectors';
import { useHaStore } from '@/ha/store';
import { useTheme } from '@/hooks/use-theme';

/** The floating tab bar sits at the top on web and at the bottom on phones. */
const WEB_TAB_BAR_HEIGHT = 72;

export default function HomeScreen() {
  const theme = useTheme();
  const entities = useHaStore((s) => s.entities);
  const entityRegistry = useHaStore((s) => s.entityRegistry);
  const devices = useHaStore((s) => s.devices);
  const areas = useHaStore((s) => s.areas);
  const locationName = useHaStore((s) => s.config?.location_name);
  const floors = useHaStore((s) => s.floors);
  const [query, setQuery] = useState('');
  const [pickedFloorId, setPickedFloorId] = useState<string | null>(null);

  const filters = useMemo(
    () => floorFilters(entities, entityRegistry, devices, areas, floors),
    [entities, entityRegistry, devices, areas, floors],
  );
  // A floor deleted in Home Assistant while it was picked falls back to "All".
  const floorId = filters.some((f) => f.floorId === pickedFloorId) ? pickedFloorId : null;

  const sections = useMemo(
    () =>
      groupByArea(entities, entityRegistry, devices, areas, query, floorId ? { floorId, floors } : null),
    [entities, entityRegistry, devices, areas, query, floorId, floors],
  );
  const shown = sections.reduce((n, s) => n + s.data.length, 0);

  return (
    <ThemedView style={styles.root}>
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.entity_id}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <View style={styles.header}>
              <View style={styles.titleRow}>
                <ThemedText type="subtitle" style={styles.title} numberOfLines={1}>
                  {locationName || 'Home'}
                </ThemedText>
                {Platform.OS !== 'web' && <ConnectionBadge />}
              </View>
              <TextInput
                style={[
                  styles.search,
                  {
                    color: theme.text,
                    backgroundColor: theme.backgroundElement,
                    borderColor: theme.border,
                  },
                ]}
                value={query}
                onChangeText={setQuery}
                placeholder="Search devices"
                placeholderTextColor={theme.textSecondary}
                autoCapitalize="none"
                autoCorrect={false}
                clearButtonMode="while-editing"
                accessibilityLabel="Search devices"
              />
              {filters.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.chips}>
                  <Chip label="All" selected={floorId === null} onPress={() => setPickedFloorId(null)} />
                  {filters.map((f) => (
                    <Chip
                      key={f.floorId}
                      label={`${f.title} ${f.count}`}
                      selected={floorId === f.floorId}
                      onPress={() => setPickedFloorId(f.floorId)}
                    />
                  ))}
                </ScrollView>
              )}
              <ThemedText type="small" themeColor="textSecondary">
                {shown} {shown === 1 ? 'entity' : 'entities'}
              </ThemedText>
            </View>
          }
          renderSectionHeader={({ section }) => (
            <ThemedText type="smallBold" themeColor="textSecondary" style={styles.sectionHeader}>
              {section.title.toUpperCase()}
            </ThemedText>
          )}
          renderItem={({ item }) => <EntityRow entity={item} />}
          ListEmptyComponent={
            <ThemedText themeColor="textSecondary" style={styles.empty}>
              {query
                ? 'Nothing matches that search.'
                : floorId
                  ? 'Nothing on this level yet. Give its rooms this floor in Home Assistant.'
                : 'Home Assistant has no devices yet. Add integrations there and they will appear here.'}
            </ThemedText>
          }
        />
      </SafeAreaView>
    </ThemedView>
  );
}

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? theme.accent : theme.backgroundElement,
          borderColor: selected ? theme.accent : theme.border,
        },
      ]}>
      <ThemedText type="smallBold" style={{ color: selected ? theme.onAccent : theme.text }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

function EntityRow({ entity }: { entity: HassEntity }) {
  const theme = useTheme();
  const offline = isOffline(entity);

  return (
    <ThemedView type="backgroundElement" style={styles.row}>
      <View style={styles.rowText}>
        <ThemedText numberOfLines={1}>{friendlyName(entity)}</ThemedText>
        <ThemedText type="code" themeColor="textSecondary" numberOfLines={1}>
          {entity.entity_id}
        </ThemedText>
      </View>
      <ThemedText
        type="smallBold"
        numberOfLines={1}
        style={[styles.state, offline && { color: theme.danger }]}>
        {formatState(entity)}
      </ThemedText>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center' },
  safeArea: { flex: 1, width: '100%', maxWidth: MaxContentWidth },
  listContent: {
    paddingHorizontal: Spacing.three,
    paddingTop: Platform.OS === 'web' ? WEB_TAB_BAR_HEIGHT + Spacing.three : Spacing.three,
    paddingBottom: BottomTabInset + Spacing.four,
    gap: Spacing.two,
  },
  header: { gap: Spacing.two, marginBottom: Spacing.two },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  title: { flex: 1 },
  search: {
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: 10,
    fontSize: 16,
  },
  chips: { gap: Spacing.two, paddingVertical: Spacing.one },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  sectionHeader: { marginTop: Spacing.three, letterSpacing: 0.5 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Spacing.two,
  },
  rowText: { flex: 1, minWidth: 0 },
  state: { maxWidth: '45%', textAlign: 'right' },
  empty: { textAlign: 'center', marginTop: Spacing.five },
});
