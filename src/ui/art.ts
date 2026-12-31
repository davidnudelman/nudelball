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
