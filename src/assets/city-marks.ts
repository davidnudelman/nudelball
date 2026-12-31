/// <reference types="vite/client" />
/**
 * city-marks.ts — A club emblem mark for each city.
 *
 * Every club is named after its city, so the mark in its badge is tied
 * to that city: a landmark, an animal or a local symbol. The marks are
 * white silhouettes with transparency, stored in `./city-marks/` as
 * `<slug>.webp`, and tinted by the badge that carries them.
 *
 * A club whose city has no mark (a custom club, for example) keeps the
 * procedural motif from `logos.ts`.
 *
 * @module assets/city-marks
 */

/**
 * Every mark file, keyed by path, as a served URL.
 * `no-inline` keeps each mark a separate cached file: a badge is drawn
 * many times per screen, and an embedded image would be repeated in the
 * markup every time.
 */
const FILES = import.meta.glob('./city-marks/*.webp', { eager: true, query: '?no-inline', import: 'default' }) as Record<string, string>;

/**
 * Turn a city name into its file slug: lower case, accents removed,
 * anything that is not a letter or digit becomes a hyphen.
 *
 * @param city - Club or city name, for example "São Paulo"
 * @returns The slug, for example "sao-paulo"
 */
export const citySlug = (city: string): string =>
  city
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Slug to URL, built once. */
const MARKS: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(FILES).map(([path, url]) => [path.split('/').pop()!.replace(/\.webp$/, ''), url]),
);

/**
 * The mark for a city, if one exists.
 *
 * @param city - Club or city name
 * @returns The image URL, or `null` when the city has no mark
 */
export const cityMarkUrl = (city: string | undefined): string | null =>
  (city && MARKS[citySlug(city)]) || null;

/** Slugs of every city that has a mark (used by tests). */
export const CITY_MARK_SLUGS: readonly string[] = Object.keys(MARKS);
