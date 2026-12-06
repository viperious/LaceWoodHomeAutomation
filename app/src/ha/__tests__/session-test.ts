import * as haws from 'home-assistant-js-websocket';

import * as authModule from '../auth';
import { bootstrap, callService, signInWithToken, signOut } from '../session';
import { initialHaState, useHaStore } from '../store';

jest.mock('../auth', () => ({
  oauthAvailable: true,
  restoreAuth: jest.fn(),
  signInWithOAuth: jest.fn(),
  signInWithToken: jest.fn(),
  persistAuth: jest.fn(),
  clearAuth: jest.fn(async () => {}),
}));

jest.mock('home-assistant-js-websocket', () => ({
  ...jest.requireActual('home-assistant-js-websocket'),
  createConnection: jest.fn(),
  subscribeEntities: jest.fn(),
  subscribeConfig: jest.fn(),
  getUser: jest.fn(),
  callService: jest.fn(),
}));

const auth = jest.mocked(authModule);
const lib = jest.mocked(haws);

type Listener = (conn: unknown, data?: unknown) => void;

/** A stand-in for the client library's Connection that serves canned registries. */
function fakeConnection() {
  const listeners: Record<string, Listener[]> = {};
  const eventHandlers: Record<string, () => void> = {};
  const registries: Record<string, unknown[]> = {
    'config/floor_registry/list': [{ floor_id: 'main', name: 'Main Floor', level: 0 }],
    'config/area_registry/list': [{ area_id: 'kitchen', name: 'Kitchen', floor_id: 'main' }],
    'config/device_registry/list': [{ id: 'd1', area_id: 'kitchen', name: 'Lamp', name_by_user: null }],
    'config/entity_registry/list': [{ entity_id: 'light.lamp', device_id: 'd1', area_id: null }],
  };
  const conn = {
    registries,
    addEventListener: (type: string, cb: Listener) => {
      (listeners[type] ??= []).push(cb);
    },
    fire: (type: string, data?: unknown) => listeners[type]?.forEach((cb) => cb(conn, data)),
    sendMessagePromise: jest.fn(async (msg: { type: string }) => registries[msg.type]),
    subscribeEvents: jest.fn(async (cb: () => void, eventType: string) => {
      eventHandlers[eventType] = cb;
      return async () => {};
    }),
    fireHaEvent: (eventType: string) => eventHandlers[eventType]?.(),
    close: jest.fn(),
  };
  return conn;
}

const fakeAuth = (hassUrl = 'http://ha.local:8123') =>
  ({ data: { hassUrl, refresh_token: 'r' } }) as haws.Auth;

const flush = () => new Promise<void>((resolve) => setImmediate(() => resolve()));

beforeEach(async () => {
  await signOut();
  useHaStore.setState(initialHaState);
  jest.clearAllMocks();
  lib.getUser.mockResolvedValue({ id: 'u1', name: 'Sam', is_admin: true } as haws.HassUser);
});

describe('bootstrap', () => {
  it('shows sign-in when nothing is saved', async () => {
    auth.restoreAuth.mockResolvedValue(null);
    await bootstrap();
    expect(useHaStore.getState().status).toBe('signedOut');
    expect(lib.createConnection).not.toHaveBeenCalled();
  });

  it('connects with a saved session and fills the store', async () => {
    const conn = fakeConnection();
    auth.restoreAuth.mockResolvedValue(fakeAuth());
    lib.createConnection.mockResolvedValue(conn as unknown as haws.Connection);
    lib.subscribeEntities.mockImplementation((_conn, cb) => {
      cb({ 'light.lamp': { entity_id: 'light.lamp', state: 'on' } as haws.HassEntity });
      return () => {};
    });

    await bootstrap();

    const state = useHaStore.getState();
    expect(state.status).toBe('connected');
    expect(state.hassUrl).toBe('http://ha.local:8123');
    expect(state.user?.name).toBe('Sam');
    expect(state.entities['light.lamp'].state).toBe('on');
    expect(state.floors.main.name).toBe('Main Floor');
    expect(state.areas.kitchen.name).toBe('Kitchen');
    expect(state.devices.d1.area_id).toBe('kitchen');
    expect(state.entityRegistry['light.lamp'].device_id).toBe('d1');
  });

  it('tracks connection drops and registry changes', async () => {
    const conn = fakeConnection();
    auth.restoreAuth.mockResolvedValue(fakeAuth());
    lib.createConnection.mockResolvedValue(conn as unknown as haws.Connection);
    await bootstrap();

    conn.fire('disconnected');
    expect(useHaStore.getState().status).toBe('reconnecting');
    conn.fire('ready');
    expect(useHaStore.getState().status).toBe('connected');

    conn.registries['config/area_registry/list'] = [{ area_id: 'den', name: 'Den' }];
    conn.fireHaEvent('area_registry_updated');
    await flush();
    expect(Object.keys(useHaStore.getState().areas)).toEqual(['den']);
  });

  it('forgets a saved session that Home Assistant rejects', async () => {
    auth.restoreAuth.mockResolvedValue(fakeAuth());
    lib.createConnection.mockRejectedValue(haws.ERR_INVALID_AUTH);
    await bootstrap();
    expect(useHaStore.getState().status).toBe('signedOut');
    expect(useHaStore.getState().error).toMatch(/expired/);
    expect(auth.clearAuth).toHaveBeenCalled();
  });

  it('keeps the session and retries when Home Assistant is unreachable', async () => {
    jest.useFakeTimers();
    try {
      auth.restoreAuth.mockResolvedValue(fakeAuth());
      lib.createConnection.mockRejectedValueOnce(haws.ERR_CANNOT_CONNECT);
      await bootstrap();
      expect(useHaStore.getState().status).toBe('unreachable');
      expect(auth.clearAuth).not.toHaveBeenCalled();

      lib.createConnection.mockResolvedValue(fakeConnection() as unknown as haws.Connection);
      await jest.advanceTimersByTimeAsync(5000);
      expect(useHaStore.getState().status).toBe('connected');
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('signInWithToken', () => {
  it('normalises the address, connects, then saves', async () => {
    const nextAuth = fakeAuth('http://192.168.1.5:8123');
    auth.signInWithToken.mockReturnValue(nextAuth);
    lib.createConnection.mockResolvedValue(fakeConnection() as unknown as haws.Connection);

    await signInWithToken(' 192.168.1.5:8123/ ', 'tok');

    expect(auth.signInWithToken).toHaveBeenCalledWith('http://192.168.1.5:8123', 'tok');
    expect(auth.persistAuth).toHaveBeenCalledWith(nextAuth);
    expect(useHaStore.getState().status).toBe('connected');
  });

  it('keeps the sign-in form on screen while connecting', async () => {
    auth.signInWithToken.mockReturnValue(fakeAuth());
    let finish!: (conn: haws.Connection) => void;
    lib.createConnection.mockReturnValue(new Promise((resolve) => (finish = resolve)));

    const pending = signInWithToken('ha.local:8123', 'tok');
    await flush();
    expect(useHaStore.getState().status).toBe('signedOut');

    finish(fakeConnection() as unknown as haws.Connection);
    await pending;
    expect(useHaStore.getState().status).toBe('connected');
  });

  it('reports a bad token without saving it', async () => {
    auth.signInWithToken.mockReturnValue(fakeAuth());
    lib.createConnection.mockRejectedValue(haws.ERR_INVALID_AUTH);

    await signInWithToken('ha.local:8123', 'bad');

    expect(auth.persistAuth).not.toHaveBeenCalled();
    expect(useHaStore.getState().status).toBe('signedOut');
    expect(useHaStore.getState().error).toMatch(/rejected/);
  });

  it('reports a missing token or address before connecting', async () => {
    await signInWithToken('ha.local:8123', '  ');
    expect(useHaStore.getState().error).toMatch(/token/i);
    await signInWithToken('', 'tok');
    expect(useHaStore.getState().error).toMatch(/address/i);
    expect(lib.createConnection).not.toHaveBeenCalled();
  });
});

describe('signOut and callService', () => {
  it('closes the connection, clears data and revokes the session', async () => {
    const conn = fakeConnection();
    const saved = fakeAuth();
    auth.restoreAuth.mockResolvedValue(saved);
    lib.createConnection.mockResolvedValue(conn as unknown as haws.Connection);
    await bootstrap();

    await callService('light', 'turn_on', undefined, { entity_id: 'light.lamp' });
    expect(lib.callService).toHaveBeenCalledWith(conn, 'light', 'turn_on', undefined, {
      entity_id: 'light.lamp',
    });

    await signOut();
    expect(conn.close).toHaveBeenCalled();
    expect(auth.clearAuth).toHaveBeenCalledWith(saved);
    expect(useHaStore.getState()).toMatchObject({ status: 'signedOut', entities: {}, user: null });
    await expect(callService('light', 'turn_on')).rejects.toThrow(/Not connected/);
  });
});
