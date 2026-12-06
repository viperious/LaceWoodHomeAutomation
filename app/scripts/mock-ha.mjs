// A stand-in Home Assistant for UI work and smoke tests when the real one is
// not reachable. Speaks just enough of the WebSocket API for the app.
//
//   npm run mock-ha            → ws://localhost:8124, access token "dev-token"
//
// In the app, sign in with address http://localhost:8124 and that token.

import { WebSocketServer } from 'ws';

const PORT = Number(process.env.MOCK_HA_PORT ?? 8124);
const TOKEN = process.env.MOCK_HA_TOKEN ?? 'dev-token';
const VERSION = '2026.11.0';

const now = () => Date.now() / 1000;

const floors = [
  { floor_id: 'main_floor', name: 'Main Floor', level: 0 },
  { floor_id: 'second_floor', name: 'Second Floor', level: 1 },
  { floor_id: 'garage', name: 'Garage', level: null },
];

const areas = [
  { area_id: 'kitchen', name: 'Kitchen', floor_id: 'main_floor' },
  { area_id: 'garage', name: 'Garage', floor_id: 'garage' },
  { area_id: 'living_room', name: 'Living Room', floor_id: 'main_floor' },
];

const devices = [
  { id: 'dev_opener', area_id: 'garage', name: 'Garage Door Opener', name_by_user: null },
  { id: 'dev_thermostat', area_id: 'living_room', name: 'Ecobee', name_by_user: null },
  { id: 'dev_plug', area_id: 'kitchen', name: 'Kasa Plug', name_by_user: null },
];

const registryEntry = (entity_id, extra = {}) => ({
  entity_id,
  area_id: null,
  device_id: null,
  name: null,
  platform: 'mock',
  hidden_by: null,
  disabled_by: null,
  entity_category: null,
  labels: [],
  ...extra,
});

const entityRegistry = [
  registryEntry('light.kitchen_island', { area_id: 'kitchen' }),
  registryEntry('switch.coffee_maker', { device_id: 'dev_plug' }),
  registryEntry('sensor.coffee_maker_signal', { device_id: 'dev_plug', entity_category: 'diagnostic' }),
  registryEntry('cover.garage_door', { device_id: 'dev_opener' }),
  registryEntry('climate.living_room', { device_id: 'dev_thermostat' }),
  registryEntry('sensor.living_room_temperature', { device_id: 'dev_thermostat' }),
  registryEntry('vacuum.roomba', { area_id: 'living_room' }),
  registryEntry('fan.bedroom_fan'),
];

/** entity_id → { s: state, a: attributes, lc: last_changed } (Home Assistant's compressed form). */
const states = {
  'light.kitchen_island': { s: 'on', a: { friendly_name: 'Kitchen Island', brightness: 180 } },
  'switch.coffee_maker': { s: 'off', a: { friendly_name: 'Coffee Maker' } },
  'sensor.coffee_maker_signal': { s: '-58', a: { friendly_name: 'Coffee Maker Signal', unit_of_measurement: 'dBm' } },
  'cover.garage_door': { s: 'closed', a: { friendly_name: 'Garage Door', device_class: 'garage' } },
  'climate.living_room': { s: 'heat', a: { friendly_name: 'Living Room Thermostat', current_temperature: 70, temperature: 71 } },
  'sensor.living_room_temperature': { s: '70.0', a: { friendly_name: 'Living Room Temperature', unit_of_measurement: '°F' } },
  'vacuum.roomba': { s: 'docked', a: { friendly_name: 'Roomba' } },
  'fan.bedroom_fan': { s: 'unavailable', a: { friendly_name: 'Bedroom Fan' } },
  'sun.sun': { s: 'above_horizon', a: { friendly_name: 'Sun' } },
};
for (const state of Object.values(states)) state.lc = now();

const config = {
  location_name: 'LaceWood (mock)',
  version: VERSION,
  latitude: 0,
  longitude: 0,
  elevation: 0,
  unit_system: { length: 'mi', mass: 'lb', temperature: '°F', volume: 'gal' },
  time_zone: 'America/Chicago',
  components: [],
  config_dir: '/config',
  allowlist_external_dirs: [],
  allowlist_external_urls: [],
  state: 'RUNNING',
  external_url: null,
  internal_url: null,
  currency: 'USD',
  country: 'US',
  language: 'en',
  safe_mode: false,
  recovery_mode: false,
  config_source: 'storage',
};

/** socket → subscribe_entities message id */
const entitySubscribers = new Map();

function setState(entityId, state) {
  const entry = states[entityId];
  if (!entry || entry.s === state) return;
  entry.s = state;
  entry.lc = now();
  for (const [socket, id] of entitySubscribers) {
    send(socket, { id, type: 'event', event: { c: { [entityId]: { '+': { s: state, lc: entry.lc } } } } });
  }
}

const send = (socket, payload) => socket.send(JSON.stringify(payload));
const ok = (socket, id, result = null) => send(socket, { id, type: 'result', success: true, result });

const TOGGLES = {
  turn_on: () => 'on',
  turn_off: () => 'off',
  toggle: (current) => (current === 'on' ? 'off' : 'on'),
  open_cover: () => 'open',
  close_cover: () => 'closed',
};

function handle(socket, msg) {
  switch (msg.type) {
    case 'ping':
      return send(socket, { id: msg.id, type: 'pong' });
    case 'supported_features':
    case 'subscribe_events':
    case 'unsubscribe_events':
      return ok(socket, msg.id);
    case 'get_config':
      return ok(socket, msg.id, config);
    case 'auth/current_user':
      return ok(socket, msg.id, { id: 'user1', name: 'Mock Admin', is_owner: true, is_admin: true, credentials: [], mfa_modules: [] });
    case 'config/floor_registry/list':
      return ok(socket, msg.id, floors);
    case 'config/area_registry/list':
      return ok(socket, msg.id, areas);
    case 'config/device_registry/list':
      return ok(socket, msg.id, devices);
    case 'config/entity_registry/list':
      return ok(socket, msg.id, entityRegistry);
    case 'subscribe_entities':
      entitySubscribers.set(socket, msg.id);
      ok(socket, msg.id);
      return send(socket, { id: msg.id, type: 'event', event: { a: states } });
    case 'call_service': {
      const next = TOGGLES[msg.service];
      const ids = [msg.target?.entity_id ?? msg.service_data?.entity_id ?? []].flat();
      if (next) for (const id of ids) if (states[id]) setState(id, next(states[id].s));
      return ok(socket, msg.id, { context: { id: String(now()), parent_id: null, user_id: 'user1' } });
    }
    default:
      return send(socket, {
        id: msg.id,
        type: 'result',
        success: false,
        error: { code: 'unknown_command', message: `Mock does not implement ${msg.type}` },
      });
  }
}

const server = new WebSocketServer({ port: PORT, path: '/api/websocket' });

server.on('connection', (socket) => {
  let authed = false;
  send(socket, { type: 'auth_required', ha_version: VERSION });

  socket.on('message', (raw) => {
    const parsed = JSON.parse(raw.toString());
    if (!authed) {
      if (parsed.type === 'auth' && parsed.access_token === TOKEN) {
        authed = true;
        send(socket, { type: 'auth_ok', ha_version: VERSION });
      } else {
        send(socket, { type: 'auth_invalid', message: 'Invalid access token' });
        socket.close();
      }
      return;
    }
    // Clients may batch several commands into one frame.
    for (const msg of [parsed].flat()) handle(socket, msg);
  });

  socket.on('close', () => entitySubscribers.delete(socket));
});

// Something visibly live: the temperature drifts every two seconds.
setInterval(() => {
  const current = Number(states['sensor.living_room_temperature'].s);
  const next = Math.min(74, Math.max(66, current + (Math.random() < 0.5 ? -0.1 : 0.1)));
  setState('sensor.living_room_temperature', next.toFixed(1));
}, 2000);

console.log(`Mock Home Assistant on http://localhost:${PORT} (token: ${TOKEN})`);
