import * as SecureStore from 'expo-secure-store';
import type { AuthData } from 'home-assistant-js-websocket';

const KEY = 'lacewood.ha-auth';

export async function loadTokens(): Promise<AuthData | null> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    return raw ? (JSON.parse(raw) as AuthData) : null;
  } catch {
    return null;
  }
}

/** Fire-and-forget so it matches the client library's synchronous `saveTokens` callback. */
export function saveTokens(data: AuthData | null): void {
  const write = data
    ? SecureStore.setItemAsync(KEY, JSON.stringify(data))
    : SecureStore.deleteItemAsync(KEY);
  write.catch((err) => console.warn('Could not persist Home Assistant credentials', err));
}
