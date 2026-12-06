import type { AuthData } from 'home-assistant-js-websocket';

const KEY = 'lacewood.ha-auth';

export async function loadTokens(): Promise<AuthData | null> {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as AuthData) : null;
  } catch {
    return null;
  }
}

export function saveTokens(data: AuthData | null): void {
  try {
    if (data) {
      localStorage.setItem(KEY, JSON.stringify(data));
    } else {
      localStorage.removeItem(KEY);
    }
  } catch (err) {
    console.warn('Could not persist Home Assistant credentials', err);
  }
}
