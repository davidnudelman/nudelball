/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import {
  addDownload, DOWNLOAD_FILE, isRealDownload, readCount, type CountStore,
} from '../netlify/lib/download-counter';

/** An in-memory store that honours conditional writes as Netlify Blobs does. */
function fakeStore(initial?: string): CountStore {
  let value = initial;
  let version = 0;
  return {
    get: async () => value ?? null,
    getWithMetadata: async () => (value === undefined ? null : { data: value, etag: `v${version}` }),
    set: async (_key, next, options) => {
      const allowed = 'onlyIfMatch' in options
        ? value !== undefined && options.onlyIfMatch === `v${version}`
        : value === undefined;
      if (allowed) {
        value = next;
        version++;
      }
      return { modified: allowed };
    },
  };
}

const request = (headers: Record<string, string> = {}, method = 'GET'): Request =>
  new Request('https://example.com/api/download', { method, headers });

describe('download counter', () => {
  it('starts at zero and counts up', async () => {
    const store = fakeStore();
    expect(await readCount(store)).toBe(0);
    expect(await addDownload(store)).toBe(1);
    expect(await addDownload(store)).toBe(2);
    expect(await readCount(store)).toBe(2);
  });

  it('counts every one of several downloads at the same moment', async () => {
    const store = fakeStore('10');
    await Promise.all(Array.from({ length: 6 }, () => addDownload(store)));
    expect(await readCount(store)).toBe(16);
  });

  it('gives up with a clear error when the store never accepts a write', async () => {
    const store: CountStore = { ...fakeStore('3'), set: async () => ({ modified: false }) };
    await expect(addDownload(store)).rejects.toThrow('counter was busy');
  });

  it('recovers from a damaged value', async () => {
    expect(await readCount(fakeStore('not a number'))).toBe(0);
  });

  it('ignores crawlers, link previews, prefetches and HEAD requests', () => {
    const browser = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0 Safari/537.36';
    expect(isRealDownload(request({ 'user-agent': browser }))).toBe(true);
    expect(isRealDownload(request({ 'user-agent': 'Googlebot/2.1' }))).toBe(false);
    expect(isRealDownload(request({ 'user-agent': 'facebookexternalhit/1.1' }))).toBe(false);
    expect(isRealDownload(request({ 'user-agent': browser, 'sec-purpose': 'prefetch' }))).toBe(false);
    expect(isRealDownload(request({ 'user-agent': browser }, 'HEAD'))).toBe(false);
  });

  it('points at a file that is in the site', () => {
    const served = Object.keys(import.meta.glob('../public/download/*.zip', { query: '?url' }));
    expect(served).toContain(`../public${DOWNLOAD_FILE}`);
  });
});
