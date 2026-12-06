import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';

import type { AreaEntry, DeviceEntry, EntityRegistryEntry, FloorEntry } from './types';

export const UNASSIGNED_AREA = '__unassigned__';

export function domainOf(entityId: string): string {
  return entityId.slice(0, entityId.indexOf('.'));
}

export function friendlyName(entity: HassEntity): string {
  return entity.attributes.friendly_name || entity.entity_id;
}

/** "72 °F", "on", "Unavailable". */
export function formatState(entity: HassEntity): string {
  const { state } = entity;
  if (state === 'unavailable') return 'Unavailable';
  if (state === 'unknown') return 'Unknown';
  const unit = entity.attributes.unit_of_measurement;
  return unit ? `${state} ${unit}` : state;
}

export function isOffline(entity: HassEntity): boolean {
  return entity.state === 'unavailable';
}

/** An entity's own area wins; otherwise it inherits its device's area. */
export function areaIdOf(
  entityId: string,
  entityRegistry: Record<string, EntityRegistryEntry>,
  devices: Record<string, DeviceEntry>,
): string | null {
  const entry = entityRegistry[entityId];
  if (!entry) return null;
  if (entry.area_id) return entry.area_id;
  return (entry.device_id && devices[entry.device_id]?.area_id) || null;
}

/**
 * False for entities the owner hid or disabled, and for a device's
 * configuration/diagnostic entities (signal strength, firmware, and so on).
 * Entities with no registry entry are shown.
 */
export function isUserFacing(entry: EntityRegistryEntry | undefined): boolean {
  if (!entry) return true;
  return !entry.hidden_by && !entry.disabled_by && !entry.entity_category;
}

/**
 * The levels of this house, in the order they are offered as filters. A floor
 * in Home Assistant with one of these names (any letter case) takes that
 * position; other floors follow, highest level first.
 */
export const HOUSE_LEVELS = [
  'Roof',
  'Attic',
  'Second Floor',
  'Main Floor',
  'Basement',
  'Garage',
  'Front Yard',
  'Driveway',
  'Garden',
  'RV Pad',
] as const;

/** Filter value for entities whose area has no floor, or that have no area. */
export const NO_FLOOR = '__no_floor__';

const levelRank = new Map<string, number>(HOUSE_LEVELS.map((name, i) => [name.toLowerCase(), i]));

export function sortFloors(floors: Record<string, FloorEntry>): FloorEntry[] {
  const rank = (f: FloorEntry) => levelRank.get(f.name.trim().toLowerCase()) ?? HOUSE_LEVELS.length;
  return Object.values(floors).sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (b.level ?? -Infinity) - (a.level ?? -Infinity) ||
      a.name.localeCompare(b.name),
  );
}

/** The floor an entity is on, through its area; `NO_FLOOR` when that chain is broken anywhere. */
export function floorIdOf(
  entityId: string,
  entityRegistry: Record<string, EntityRegistryEntry>,
  devices: Record<string, DeviceEntry>,
  areas: Record<string, AreaEntry>,
  floors: Record<string, FloorEntry>,
): string {
  const areaId = areaIdOf(entityId, entityRegistry, devices);
  const floorId = areaId ? areas[areaId]?.floor_id : null;
  return floorId && floors[floorId] ? floorId : NO_FLOOR;
}

export type FloorFilter = {
  floorId: string;
  title: string;
  /** User-facing entities on this floor. */
  count: number;
};

/**
 * One filter per floor, in house order, then "No level" if anything is left
 * over. Empty when Home Assistant has no floors, so there is nothing to filter by.
 */
export function floorFilters(
  entities: HassEntities,
  entityRegistry: Record<string, EntityRegistryEntry>,
  devices: Record<string, DeviceEntry>,
  areas: Record<string, AreaEntry>,
  floors: Record<string, FloorEntry>,
): FloorFilter[] {
  const sorted = sortFloors(floors);
  if (sorted.length === 0) return [];

  const counts = new Map<string, number>();
  for (const entityId of Object.keys(entities)) {
    if (!isUserFacing(entityRegistry[entityId])) continue;
    const floorId = floorIdOf(entityId, entityRegistry, devices, areas, floors);
    counts.set(floorId, (counts.get(floorId) ?? 0) + 1);
  }

  const filters = sorted.map((f) => ({
    floorId: f.floor_id,
    title: f.name,
    count: counts.get(f.floor_id) ?? 0,
  }));
  const leftover = counts.get(NO_FLOOR) ?? 0;
  if (leftover > 0) filters.push({ floorId: NO_FLOOR, title: 'No level', count: leftover });
  return filters;
}

export type AreaSection = {
  areaId: string;
  title: string;
  data: HassEntity[];
};

/**
 * User-facing entities grouped by area, areas A–Z with "Unassigned" last and
 * entities A–Z within each. `query` filters on name or entity id; `floor`
 * keeps one floor (or `NO_FLOOR`).
 */
export function groupByArea(
  entities: HassEntities,
  entityRegistry: Record<string, EntityRegistryEntry>,
  devices: Record<string, DeviceEntry>,
  areas: Record<string, AreaEntry>,
  query = '',
  floor: { floorId: string; floors: Record<string, FloorEntry> } | null = null,
): AreaSection[] {
  const needle = query.trim().toLowerCase();
  const buckets = new Map<string, HassEntity[]>();

  for (const entity of Object.values(entities)) {
    if (!isUserFacing(entityRegistry[entity.entity_id])) continue;
    if (
      needle &&
      !friendlyName(entity).toLowerCase().includes(needle) &&
      !entity.entity_id.toLowerCase().includes(needle)
    ) {
      continue;
    }
    if (
      floor &&
      floorIdOf(entity.entity_id, entityRegistry, devices, areas, floor.floors) !== floor.floorId
    ) {
      continue;
    }
    const areaId = areaIdOf(entity.entity_id, entityRegistry, devices);
    const key = areaId && areas[areaId] ? areaId : UNASSIGNED_AREA;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(entity);
    else buckets.set(key, [entity]);
  }

  const sections: AreaSection[] = [];
  for (const [areaId, data] of buckets) {
    data.sort((a, b) => friendlyName(a).localeCompare(friendlyName(b)));
    sections.push({
      areaId,
      title: areaId === UNASSIGNED_AREA ? 'Unassigned' : areas[areaId].name,
      data,
    });
  }
  sections.sort((a, b) => {
    if (a.areaId === UNASSIGNED_AREA) return 1;
    if (b.areaId === UNASSIGNED_AREA) return -1;
    return a.title.localeCompare(b.title);
  });
  return sections;
}
