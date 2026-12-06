import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';

import {
  areaIdOf,
  floorFilters,
  floorIdOf,
  formatState,
  groupByArea,
  isUserFacing,
  NO_FLOOR,
  sortFloors,
  UNASSIGNED_AREA,
} from '../selectors';
import type { AreaEntry, DeviceEntry, EntityRegistryEntry, FloorEntry } from '../types';

function entity(entity_id: string, state: string, attributes: Record<string, unknown> = {}): HassEntity {
  return {
    entity_id,
    state,
    attributes,
    last_changed: '',
    last_updated: '',
    context: { id: '', user_id: null, parent_id: null },
  };
}

function reg(entity_id: string, extra: Partial<EntityRegistryEntry> = {}): EntityRegistryEntry {
  return {
    entity_id,
    area_id: null,
    device_id: null,
    name: null,
    platform: 'test',
    hidden_by: null,
    disabled_by: null,
    entity_category: null,
    ...extra,
  };
}

const areas: Record<string, AreaEntry> = {
  kitchen: { area_id: 'kitchen', name: 'Kitchen' },
  garage: { area_id: 'garage', name: 'Garage' },
};
const devices: Record<string, DeviceEntry> = {
  opener: { id: 'opener', area_id: 'garage', name: 'Opener', name_by_user: null },
};

describe('areaIdOf', () => {
  it('prefers the entity area over the device area', () => {
    const registry = { 'light.a': reg('light.a', { area_id: 'kitchen', device_id: 'opener' }) };
    expect(areaIdOf('light.a', registry, devices)).toBe('kitchen');
  });

  it('falls back to the device area', () => {
    const registry = { 'cover.door': reg('cover.door', { device_id: 'opener' }) };
    expect(areaIdOf('cover.door', registry, devices)).toBe('garage');
  });

  it('returns null without a registry entry', () => {
    expect(areaIdOf('sun.sun', {}, devices)).toBeNull();
  });
});

describe('isUserFacing', () => {
  it('hides hidden, disabled and diagnostic entities, shows the rest', () => {
    expect(isUserFacing(undefined)).toBe(true);
    expect(isUserFacing(reg('a.a'))).toBe(true);
    expect(isUserFacing(reg('a.a', { hidden_by: 'user' }))).toBe(false);
    expect(isUserFacing(reg('a.a', { disabled_by: 'integration' }))).toBe(false);
    expect(isUserFacing(reg('a.a', { entity_category: 'diagnostic' }))).toBe(false);
  });
});

describe('formatState', () => {
  it('appends the unit and names the offline states', () => {
    expect(formatState(entity('sensor.t', '72', { unit_of_measurement: '°F' }))).toBe('72 °F');
    expect(formatState(entity('light.a', 'on'))).toBe('on');
    expect(formatState(entity('light.a', 'unavailable'))).toBe('Unavailable');
    expect(formatState(entity('light.a', 'unknown'))).toBe('Unknown');
  });
});

describe('groupByArea', () => {
  const entities: HassEntities = {
    'light.sink': entity('light.sink', 'on', { friendly_name: 'Sink light' }),
    'light.island': entity('light.island', 'off', { friendly_name: 'Island light' }),
    'cover.door': entity('cover.door', 'closed', { friendly_name: 'Garage door' }),
    'sensor.rssi': entity('sensor.rssi', '-60', { friendly_name: 'Opener signal' }),
    'sun.sun': entity('sun.sun', 'above_horizon', { friendly_name: 'Sun' }),
    'switch.gone': entity('switch.gone', 'on', { friendly_name: 'Orphan' }),
  };
  const registry = {
    'light.sink': reg('light.sink', { area_id: 'kitchen' }),
    'light.island': reg('light.island', { area_id: 'kitchen' }),
    'cover.door': reg('cover.door', { device_id: 'opener' }),
    'sensor.rssi': reg('sensor.rssi', { device_id: 'opener', entity_category: 'diagnostic' }),
    // Points at an area that no longer exists.
    'switch.gone': reg('switch.gone', { area_id: 'deleted' }),
  };

  it('sorts areas and entities by name with Unassigned last, skipping diagnostics', () => {
    const sections = groupByArea(entities, registry, devices, areas);
    expect(sections.map((s) => s.title)).toEqual(['Garage', 'Kitchen', 'Unassigned']);
    expect(sections[0].data.map((e) => e.entity_id)).toEqual(['cover.door']);
    expect(sections[1].data.map((e) => e.entity_id)).toEqual(['light.island', 'light.sink']);
    expect(sections[2].areaId).toBe(UNASSIGNED_AREA);
    expect(sections[2].data.map((e) => e.entity_id)).toEqual(['switch.gone', 'sun.sun']);
  });

  it('filters by name or entity id, ignoring case', () => {
    expect(groupByArea(entities, registry, devices, areas, 'GARAGE')[0].data).toHaveLength(1);
    const byId = groupByArea(entities, registry, devices, areas, 'light.');
    expect(byId).toHaveLength(1);
    expect(byId[0].data).toHaveLength(2);
    expect(groupByArea(entities, registry, devices, areas, 'nope')).toEqual([]);
  });

  const floors: Record<string, FloorEntry> = {
    main: { floor_id: 'main', name: 'main floor', level: 0 },
    garage: { floor_id: 'garage', name: 'Garage' },
    shed: { floor_id: 'shed', name: 'Shed', level: 0 },
    roof: { floor_id: 'roof', name: 'Roof', level: 3 },
    loft: { floor_id: 'loft', name: 'Loft', level: 2 },
  };
  const flooredAreas: Record<string, AreaEntry> = {
    kitchen: { area_id: 'kitchen', name: 'Kitchen', floor_id: 'main' },
    garage: { area_id: 'garage', name: 'Garage', floor_id: 'garage' },
  };

  it('orders floors as the house list does, then others by level', () => {
    expect(sortFloors(floors).map((f) => f.floor_id)).toEqual([
      'roof',
      'main',
      'garage',
      'loft',
      'shed',
    ]);
  });

  it('finds an entity’s floor through its area', () => {
    expect(floorIdOf('cover.door', registry, devices, flooredAreas, floors)).toBe('garage');
    expect(floorIdOf('light.sink', registry, devices, areas, floors)).toBe(NO_FLOOR);
    expect(floorIdOf('sun.sun', registry, devices, flooredAreas, floors)).toBe(NO_FLOOR);
  });

  it('counts user-facing entities per floor, with the leftovers last', () => {
    const filters = floorFilters(entities, registry, devices, flooredAreas, floors);
    expect(filters.map((f) => [f.floorId, f.count])).toEqual([
      ['roof', 0],
      ['main', 2],
      ['garage', 1],
      ['loft', 0],
      ['shed', 0],
      [NO_FLOOR, 2],
    ]);
    expect(floorFilters(entities, registry, devices, flooredAreas, {})).toEqual([]);
  });

  it('keeps one floor when asked', () => {
    const on = (floorId: string) =>
      groupByArea(entities, registry, devices, flooredAreas, '', { floorId, floors }).map(
        (s) => s.title,
      );
    expect(on('main')).toEqual(['Kitchen']);
    expect(on('garage')).toEqual(['Garage']);
    expect(on('roof')).toEqual([]);
    expect(on(NO_FLOOR)).toEqual(['Unassigned']);
  });
});
