import {
  type Auth,
  type Connection,
  ERR_CANNOT_CONNECT,
  ERR_INVALID_AUTH,
  ERR_INVALID_HTTPS_TO_HTTP,
  type HassServiceTarget,
  callService as haCallService,
  createConnection,
  getUser,
  subscribeConfig,
  subscribeEntities,
} from 'home-assistant-js-websocket';

import {
  clearAuth,
  persistAuth,
  restoreAuth,
  signInWithOAuth as oauthSignIn,
  signInWithToken as tokenSignIn,
} from './auth';
import { resetHaData, useHaStore } from './store';
import type { AreaEntry, DeviceEntry, EntityRegistryEntry, FloorEntry } from './types';
import { normalizeHassUrl } from './url';

const RETRY_MS = 5000;

let auth: Auth | null = null;
let connection: Connection | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

const set = useHaStore.setState;

function describe(err: unknown): string {
  if (err === ERR_INVALID_AUTH) return 'Home Assistant rejected those credentials.';
  if (err === ERR_CANNOT_CONNECT) {
    return 'Could not reach Home Assistant. Check the address and that this device is on the same network.';
  }
  if (err === ERR_INVALID_HTTPS_TO_HTTP) {
    return 'A secure (https) page cannot connect to an http Home Assistant address.';
  }
  return err instanceof Error ? err.message : 'Something went wrong while connecting.';
}

function keyBy<T, K extends keyof T>(items: T[], key: K): Record<string, T> {
  const out: Record<string, T> = {};
  for (const item of items) out[String(item[key])] = item;
  return out;
}

/** Load one registry now and again whenever Home Assistant says it changed. */
async function trackRegistry<T>(
  conn: Connection,
  name: 'floor' | 'area' | 'device' | 'entity',
  apply: (items: T[]) => void,
): Promise<void> {
  const load = async () => {
    try {
      const items = await conn.sendMessagePromise<T[]>({ type: `config/${name}_registry/list` });
      // Home Assistant older than 2024.4 has no floor registry and answers with nothing useful.
      if (connection === conn) apply(Array.isArray(items) ? items : []);
    } catch (err) {
      console.warn(`Could not load the ${name} registry`, err);
    }
  };
  await load();
  // The client library re-establishes this subscription after a reconnect.
  await conn.subscribeEvents(load, `${name}_registry_updated`);
}

function teardown(): void {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  connection?.close();
  connection = null;
}

/**
 * Open the connection for `nextAuth` and start feeding the store.
 * Rejects with the client library's error codes.
 *
 * `interactive` is a sign-in from the form: the status stays `signedOut` until
 * the connection is up, so the form (and what was typed) stays on screen.
 */
async function connect(nextAuth: Auth, interactive = false): Promise<void> {
  teardown();
  set({
    status: interactive ? 'signedOut' : 'connecting',
    error: null,
    hassUrl: nextAuth.data.hassUrl,
  });

  const conn = await createConnection({ auth: nextAuth });
  auth = nextAuth;
  connection = conn;

  conn.addEventListener('disconnected', () => {
    if (connection === conn) set({ status: 'reconnecting' });
  });
  conn.addEventListener('ready', () => {
    if (connection === conn) set({ status: 'connected' });
  });
  conn.addEventListener('reconnect-error', (_conn, code) => {
    if (connection === conn && code === ERR_INVALID_AUTH) {
      void signOut('Your session expired. Sign in again.');
    }
  });

  subscribeEntities(conn, (entities) => {
    if (connection === conn) set({ entities });
  });
  subscribeConfig(conn, (config) => {
    if (connection === conn) set({ config });
  });

  const [user] = await Promise.all([
    getUser(conn).catch(() => null),
    trackRegistry<FloorEntry>(conn, 'floor', (items) => set({ floors: keyBy(items, 'floor_id') })),
    trackRegistry<AreaEntry>(conn, 'area',(items) => set({ areas: keyBy(items, 'area_id') })),
    trackRegistry<DeviceEntry>(conn, 'device', (items) => set({ devices: keyBy(items, 'id') })),
    trackRegistry<EntityRegistryEntry>(conn, 'entity', (items) =>
      set({ entityRegistry: keyBy(items, 'entity_id') }),
    ),
  ]);
  if (connection === conn) set({ status: 'connected', user });
}

/** Connect with a saved session. If Home Assistant is unreachable, say why and keep trying. */
async function connectSaved(savedAuth: Auth): Promise<void> {
  const hassUrl = savedAuth.data.hassUrl;
  try {
    await connect(savedAuth);
  } catch (err) {
    teardown();
    if (err === ERR_INVALID_AUTH) {
      auth = null;
      resetHaData({ status: 'signedOut', error: 'Your session expired. Sign in again.', hassUrl });
      await clearAuth(null);
    } else {
      resetHaData({ status: 'unreachable', error: describe(err), hassUrl });
      retryTimer = setTimeout(() => void connectSaved(savedAuth), RETRY_MS);
    }
  }
}

/** Called once at app start. */
export async function bootstrap(): Promise<void> {
  let saved: Auth | null;
  try {
    saved = await restoreAuth();
  } catch (err) {
    resetHaData({ status: 'signedOut', error: describe(err), hassUrl: null });
    return;
  }
  if (!saved) {
    resetHaData({ status: 'signedOut', error: null, hassUrl: null });
    return;
  }
  auth = saved;
  await connectSaved(saved);
}

/** Try again immediately from the "unreachable" screen. */
export async function retryNow(): Promise<void> {
  if (auth && useHaStore.getState().status === 'unreachable') {
    await connectSaved(auth);
  }
}

async function finishSignIn(
  hassUrlInput: string,
  getAuthFor: (hassUrl: string) => Auth | Promise<Auth>,
): Promise<void> {
  let hassUrl: string | null = null;
  try {
    hassUrl = normalizeHassUrl(hassUrlInput);
    const nextAuth = await getAuthFor(hassUrl);
    await connect(nextAuth, true);
    persistAuth(nextAuth);
  } catch (err) {
    teardown();
    auth = null;
    resetHaData({ status: 'signedOut', error: describe(err), hassUrl });
  }
}

/** Failures land in the store's `error`; the sign-in functions never reject. */
export function signInWithOAuth(hassUrlInput: string): Promise<void> {
  return finishSignIn(hassUrlInput, oauthSignIn);
}

export function signInWithToken(hassUrlInput: string, token: string): Promise<void> {
  return finishSignIn(hassUrlInput, (hassUrl) => {
    if (!token.trim()) throw new Error('Paste an access token.');
    return tokenSignIn(hassUrl, token);
  });
}

export async function signOut(message: string | null = null): Promise<void> {
  const previous = auth;
  const hassUrl = useHaStore.getState().hassUrl;
  teardown();
  auth = null;
  resetHaData({ status: 'signedOut', error: message, hassUrl });
  await clearAuth(previous);
}

/** The single way screens ask Home Assistant to do something. */
export function callService(
  domain: string,
  service: string,
  data?: Record<string, unknown>,
  target?: HassServiceTarget,
): Promise<unknown> {
  if (!connection) {
    return Promise.reject(new Error('Not connected to Home Assistant.'));
  }
  return haCallService(connection, domain, service, data, target);
}

/** For features that need raw WebSocket commands (history, statistics, energy). */
export function getConnection(): Connection | null {
  return connection;
}
