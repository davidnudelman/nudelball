/**
 * City marks and painted Office scenes.
 *
 * Every club is named after its city, and every city must have its own
 * mark so no club falls back to a generic badge.
 */
import { describe, expect, it } from 'vitest';
import { TEAMS_DATA, WAITING_TEAMS_DATA } from '../src/config';
import { CITY_MARK_SLUGS, cityMarkUrl, citySlug } from '../src/assets/city-marks';
import { teamLogoSvg } from '../src/assets/logos';
import { officeArtUrl } from '../src/ui/art';
import { sponsorBadge, stadiumScene, trainingScene, youthScene } from '../src/ui/views/office-visuals';
import type { TeamLogo } from '../src/types';

const ALL_CLUBS = [...TEAMS_DATA, ...WAITING_TEAMS_DATA].map((club) => club.name);
const LOGO: TeamLogo = { shape: 'shield', motif: 'star', variant: 0 } as TeamLogo;

describe('city marks', () => {
  it('turns city names into file slugs', () => {
    expect(citySlug('São Paulo')).toBe('sao-paulo');
    expect(citySlug('Medellín')).toBe('medellin');
    expect(citySlug('Asunción')).toBe('asuncion');
    expect(citySlug('New York')).toBe('new-york');
    expect(citySlug('Tel Aviv')).toBe('tel-aviv');
  });

  it('has a mark for every club city', () => {
    const missing = ALL_CLUBS.filter((name) => !cityMarkUrl(name));
    expect(missing).toEqual([]);
  });

  it('has no mark that belongs to no club', () => {
    const wanted = new Set(ALL_CLUBS.map(citySlug));
    expect(CITY_MARK_SLUGS.filter((slug) => !wanted.has(slug))).toEqual([]);
  });

  it('gives every city a different mark', () => {
    const urls = ALL_CLUBS.map((name) => cityMarkUrl(name));
    expect(new Set(urls).size).toBe(ALL_CLUBS.length);
  });

  it('draws the city mark in the badge, and the stored motif for an unknown club', () => {
    const known = teamLogoSvg(LOGO, '#113355', '#ffcc00', 'Vancouver');
    expect(known).toContain('<image');
    expect(known).toContain(cityMarkUrl('Vancouver')!);

    const custom = teamLogoSvg(LOGO, '#113355', '#ffcc00', 'Nudel Town');
    expect(custom).not.toContain('<image');
    expect(custom).toContain('<polygon');

    expect(teamLogoSvg(LOGO, '#113355', '#ffcc00')).not.toContain('<image');
  });
});

describe('painted Office scenes', () => {
  it('has a painting for every facility level and sponsor tier', () => {
    const names = [
      ...['training', 'youth', 'stadium'].flatMap((facility) => [0, 1, 2, 3].map((level) => `${facility}-${level}`)),
      ...['small', 'medium', 'large'].map((tier) => `sponsor-${tier}`),
    ];
    expect(names.filter((name) => !officeArtUrl(name))).toEqual([]);
  });

  it('shows the painting on facility cards and clamps the level', () => {
    expect(trainingScene(2)).toContain(officeArtUrl('training-2')!);
    expect(youthScene(0)).toContain(officeArtUrl('youth-0')!);
    expect(stadiumScene(9)).toContain(officeArtUrl('stadium-3')!);
  });

  it('keeps the tier medal as a stamp over the sponsor painting', () => {
    const badge = sponsorBadge('large', true);
    expect(badge).toContain(officeArtUrl('sponsor-large')!);
    expect(badge).toContain('is-stamp');
    expect(badge).toContain('is-active');
  });
});
