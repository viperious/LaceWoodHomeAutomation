import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import {
  Auth,
  ERR_HASS_HOST_REQUIRED,
  createLongLivedTokenAuth,
  getAuth,
} from 'home-assistant-js-websocket';
import { Platform } from 'react-native';

import { loadTokens, saveTokens } from './token-storage';

const isWeb = Platform.OS === 'web';

/**
 * Home Assistant identifies an OAuth client by a URL. On web that is simply
 * the page's own origin. A native app has no origin, so it must name a hosted
 * page that lists `lacewood://auth-callback` in a `<link rel="redirect_uri">`
 * tag; that page arrives with the hosted web app (milestone M6). Until then
 * native builds sign in with an access token.
 */
const NATIVE_CLIENT_ID = process.env.EXPO_PUBLIC_OAUTH_CLIENT_ID || undefined;
const NATIVE_REDIRECT = 'lacewood://auth-callback';

export const oauthAvailable = isWeb || !!NATIVE_CLIENT_ID;

/**
 * Returns the saved session, if any. On web this also completes a sign-in
 * when the page has just come back from Home Assistant's login screen.
 */
export async function restoreAuth(): Promise<Auth | null> {
  if (!isWeb) {
    const data = await loadTokens();
    return data ? new Auth(data, saveTokens) : null;
  }
  const returning = window.location.search.includes('auth_callback');
  try {
    return await getAuth({ loadTokens, saveTokens });
  } catch (err) {
    if (err === ERR_HASS_HOST_REQUIRED) {
      return null;
    }
    throw err;
  } finally {
    if (returning) {
      // Drop ?auth_callback=1&code=… so a reload does not replay a spent code.
      window.history.replaceState(null, '', window.location.pathname);
    }
  }
}

/**
 * Sign in through Home Assistant's own login page. On web this navigates away
 * and never resolves; `restoreAuth` finishes the job when the page returns.
 */
export async function signInWithOAuth(hassUrl: string): Promise<Auth> {
  if (isWeb) {
    return getAuth({ hassUrl, saveTokens });
  }
  if (!NATIVE_CLIENT_ID) {
    throw new Error('Home Assistant sign-in is not configured for this build.');
  }
  const state = Crypto.randomUUID();
  const authorizeUrl =
    `${hassUrl}/auth/authorize?response_type=code` +
    `&client_id=${encodeURIComponent(NATIVE_CLIENT_ID)}` +
    `&redirect_uri=${encodeURIComponent(NATIVE_REDIRECT)}` +
    `&state=${encodeURIComponent(state)}`;
  const result = await WebBrowser.openAuthSessionAsync(authorizeUrl, NATIVE_REDIRECT);
  if (result.type !== 'success') {
    throw new Error('Sign-in was cancelled.');
  }
  const params = new URL(result.url).searchParams;
  const code = params.get('code');
  if (!code || params.get('state') !== state) {
    throw new Error('Home Assistant returned an invalid sign-in response.');
  }
  return getAuth({ hassUrl, clientId: NATIVE_CLIENT_ID, authCode: code, saveTokens });
}

/** Long-lived access token sign-in. The caller persists it once a connection succeeds. */
export function signInWithToken(hassUrl: string, token: string): Auth {
  return createLongLivedTokenAuth(hassUrl, token.trim());
}

export function persistAuth(auth: Auth): void {
  saveTokens(auth.data);
}

/** Forget the saved session, revoking it on the server when it is revocable. */
export async function clearAuth(auth: Auth | null): Promise<void> {
  saveTokens(null);
  if (auth?.data.refresh_token) {
    try {
      await auth.revoke();
    } catch {
      // Best effort: the local copy is already gone.
    }
  }
}
