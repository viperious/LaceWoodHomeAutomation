/**
 * Turn what a person types ("homeassistant.local:8123", "192.168.1.5:8123/",
 * "https://ha.example.com/lovelace") into the origin Home Assistant expects.
 * Throws with a readable message when the input cannot be a URL.
 */
export function normalizeHassUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error('Enter the address of your Home Assistant.');
  }
  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed);
  const withScheme = hasScheme ? trimmed : `http://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new Error('That does not look like a valid address.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('The address must start with http:// or https://.');
  }
  if (!url.hostname) {
    throw new Error('That does not look like a valid address.');
  }
  return `${url.protocol}//${url.host}`;
}
