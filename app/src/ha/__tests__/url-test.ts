import { normalizeHassUrl } from '../url';

describe('normalizeHassUrl', () => {
  it.each([
    ['homeassistant.local:8123', 'http://homeassistant.local:8123'],
    ['  192.168.1.5:8123/  ', 'http://192.168.1.5:8123'],
    ['https://ha.example.com/lovelace/0?x=1', 'https://ha.example.com'],
    ['HTTP://HomeAssistant.local:8123', 'http://homeassistant.local:8123'],
  ])('normalises %s', (input, expected) => {
    expect(normalizeHassUrl(input)).toBe(expected);
  });

  it.each(['', '   ', 'ftp://example.com', 'http://', 'not a url'])('rejects %p', (input) => {
    expect(() => normalizeHassUrl(input)).toThrow();
  });
});
