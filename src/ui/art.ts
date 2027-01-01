/// <reference types="vite/client" />
/**
 * art.ts — Optional artwork.
 *
 * Images dropped into `src/art/` are discovered at build time and
 * exposed to the stylesheets as CSS variables, with a matching class on
 * the root element. No image is required: each screen keeps its built-in
 * look until its file exists.
 *
 * File names and prompts live in `docs/ART-PROMPTS.md`.
 *
 * @module ui/art
 */

/**
 * The slots the stylesheets know how to use. The file name is the slot
 * name; extra versions of the same slot add a number (`victory-2`).
 */
export const ART_SLOTS = ['welcome', 'office', 'matchday', 'cup', 'sacked', 'victory', 'draw', 'defeat'] as const;

/** A slot that artwork can fill. */
export type ArtSlot = typeof ART_SLOTS[number];

/** Every image in the art folder, keyed by path, as a served URL. */
const FILES = import.meta.glob('../art/*.{webp,png,jpg,jpeg}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** Painted Office scenes (facility levels and sponsor tiers), keyed by path. */
const OFFICE_FILES = import.meta.glob('../art/office/*.{webp,png,jpg,jpeg}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

/** Office scene name (file name without extension) to URL. */
const OFFICE_ART: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(OFFICE_FILES).map(([path, url]) => [path.split('/').pop()!.replace(/\.[a-z]+$/i, '').toLowerCase(), url]),
);

/**
 * The painted scene for an Office card, if one exists.
 *
 * Facility scenes are named `<facility>-<level>` (`training-0` to
 * `stadium-3`); sponsor scenes are named `sponsor-<tier>`.
 *
 * @param name - Scene name, for example "youth-2" or "sponsor-large"
 * @returns The image URL, or `null` so the caller draws its built-in scene
 */
export const officeArtUrl = (name: string): string | null => OFFICE_ART[name.toLowerCase()] || null;

/**
 * Find the images for each slot, in file order.
 *
 * @returns Slot name to URLs, for the slots that have at least one file
 */
export const findArt = (): Partial<Record<ArtSlot, string[]>> =>
  Object.entries(FILES).reduce<Partial<Record<ArtSlot, string[]>>>((found, [path, url]) => {
    const name = path.split('/').pop()!.replace(/(-\d+)?\.[a-z]+$/i, '').toLowerCase() as ArtSlot;
    return ART_SLOTS.includes(name) ? { ...found, [name]: [...(found[name] ?? []), url] } : found;
  }, {});

/** What each slot is showing now, so the next pick can differ. */
const showing: Partial<Record<ArtSlot, string>> = {};

/** Put one image in a slot. */
const showArt = (slot: ArtSlot, url: string): void => {
  const root = document.documentElement;
  showing[slot] = url;
  root.style.setProperty('--art-' + slot, 'url("' + url + '")');
  root.classList.add('has-art-' + slot);
};

/**
 * Pick one of several images at random, never the one shown last time.
 *
 * @param urls    - The versions to choose from
 * @param current - The one on screen now, if any
 * @param random  - Random source in [0, 1), replaceable in tests
 */
export const pickVariant = (urls: readonly string[], current?: string, random: () => number = Math.random): string => {
  const fresh = urls.filter(url => url !== current);
  const pool = fresh.length ? fresh : urls;
  return pool[Math.floor(random() * pool.length)];
};

/**
 * Publish the artwork to CSS: `--art-<slot>` holds the image and the
 * root element gets `has-art-<slot>`.
 *
 * @returns The slots that were filled
 */
export const applyArt = (): ArtSlot[] => {
  const found = findArt();
  const slots = Object.keys(found) as ArtSlot[];
  slots.forEach(slot => showArt(slot, found[slot]![0]));
  return slots;
};

/**
 * New scenery for a new match: a fresh picture behind the scoreboard and
 * for each way it can end. The endings are fetched now, so the painting
 * is ready at the final whistle.
 */
export const rollMatchArt = (): void => {
  const found = findArt();
  for (const slot of ['matchday', 'victory', 'draw', 'defeat'] as const) {
    const urls = found[slot];
    if (!urls) continue;
    const url = pickVariant(urls, showing[slot]);
    showArt(slot, url);
    if (slot !== 'matchday') new Image().src = url;
  }
};
