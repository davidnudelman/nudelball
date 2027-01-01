/**
 * Counts downloads of Soccer Management Simulator.
 *
 * The count lives in one Netlify Blobs entry. Blobs has no "add one" operation,
 * so an update reads the number, then writes the next one only if nobody else
 * has written in between. If somebody has, it reads again and retries.
 */

/** The parts of a Netlify Blobs store the counter uses. Tests pass a fake. */
export interface CountStore {
  getWithMetadata(key: string): Promise<{ data: string; etag?: string } | null>;
  get(key: string): Promise<string | null>;
  set(
    key: string,
    value: string,
    options: { onlyIfMatch: string } | { onlyIfNew: true },
  ): Promise<{ modified: boolean }>;
}

/** Blob entry that holds the number. */
export const COUNT_KEY = 'soccer-management-simulator';

/** Where the real file is served from. */
export const DOWNLOAD_FILE = '/download/SoccerManagementSimulator-shareware-v1.01-ready.zip';

/** Attempts before giving up on a busy counter. The visitor still gets the file. */
const MAX_ATTEMPTS = 8;

/** Crawlers and link previews, which fetch links without anybody downloading. */
const BOT_PATTERN = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|whatsapp/i;

/** Reads a stored count. Anything that is not a whole number counts as zero. */
const parseCount = (raw: string | null | undefined): number =>
  raw && /^\d+$/.test(raw) ? Number(raw) : 0;

/** The number of downloads so far. */
export async function readCount(store: CountStore): Promise<number> {
  return parseCount(await store.get(COUNT_KEY));
}

/**
 * Adds one download.
 *
 * @returns the new count
 * @throws when every attempt lost the race to another download
 */
export async function addDownload(store: CountStore): Promise<number> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const current = await store.getWithMetadata(COUNT_KEY);
    const next = parseCount(current?.data) + 1;
    const { modified } = await store.set(
      COUNT_KEY,
      String(next),
      current?.etag ? { onlyIfMatch: current.etag } : { onlyIfNew: true },
    );
    if (modified) return next;
  }
  throw new Error(`Download not counted: the counter was busy for ${MAX_ATTEMPTS} attempts`);
}

/** Whether a request is a person downloading, not a crawler, a link preview or a prefetch. */
export function isRealDownload(request: Request): boolean {
  const purpose = request.headers.get('sec-purpose') ?? request.headers.get('purpose') ?? '';
  return (
    request.method === 'GET' &&
    !purpose.includes('prefetch') &&
    !BOT_PATTERN.test(request.headers.get('user-agent') ?? '')
  );
}
