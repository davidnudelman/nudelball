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

/** The slots the stylesheets know how to use. The file name is the slot name. */
export const ART_SLOTS = ['welcome', 'office', 'matchday', 'cup', 'sacked', 'victory', 'defeat'] as const;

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
 * Find the image for each slot.
 *
 * @returns Slot name to URL, for the slots that have a file
 */
export const findArt = (): Partial<Record<ArtSlot, string>> =>
  Object.entries(FILES).reduce<Partial<Record<ArtSlot, string>>>((found, [path, url]) => {
    const name = path.split('/').pop()!.replace(/\.[a-z]+$/i, '').toLowerCase();
    return (ART_SLOTS as readonly string[]).includes(name) ? { ...found, [name]: url } : found;
  }, {});

/**
 * Publish the artwork to CSS: `--art-<slot>` holds the image and the
 * root element gets `has-art-<slot>`.
 *
 * @returns The slots that were filled
 */
export const applyArt = (): ArtSlot[] => {
  const root = document.documentElement;
  const found = findArt();
  const slots = Object.keys(found) as ArtSlot[];
  slots.forEach((slot) => {
    root.style.setProperty('--art-' + slot, 'url("' + found[slot] + '")');
    root.classList.add('has-art-' + slot);
  });
  return slots;
};
