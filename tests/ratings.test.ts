/**
 * tests/ratings.test.ts — Man of the match, rating averages, rankings,
 * and the match-day scenery and badge colours that go with them.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { G, initNewGame } from '../src/state/game-state';
import { beginCareer, completeLeagueWeek, playOtherFixtures, playerFixture } from '../src/engine/week';
import { autoSelectAI, finalizeMatch, startMatch } from '../src/engine/match';
import { startNewSeason } from '../src/engine/season';
import { playToEnd, ratingOf } from '../src/engine/sim';
import type { MatchSim } from '../src/engine/sim';
import { makePlayer } from '../src/engine/player';
import {
  careerAverage, manOfTheMatch, playerRankings, rankingMinGames, recentAverage, recordRating,
  resetSeasonRatings, seasonAverage,
} from '../src/engine/ratings';
import { POS_ORDER, lineOf } from '../src/config';
import matchCss from '../src/styles/revamp.css?raw';
import { ART_SLOTS, findArt, pickVariant } from '../src/ui/art';

/** Play the manager's next league match to the end, without saving it. */
const playNext = (): { sim: MatchSim; fixture: NonNullable<ReturnType<typeof playerFixture>>['fixture'] } => {
  const { fixture } = playerFixture(G)!;
  const sim = startMatch(fixture, G, { autoManageHuman: true });
  playToEnd(sim);
  return { sim, fixture };
};

beforeEach(() => {
  initNewGame();
  G.playerTeamId = G.teams.find(tm => tm.div === 3)!.id;
  beginCareer(G);
  autoSelectAI(G.teams[G.playerTeamId], -1);
});

describe('man of the match', () => {
  it('is always the highest rating on the pitch, and is saved with it', () => {
    for (let i = 0; i < 15; i++) {
      const { sim, fixture } = playNext();
      const top = Math.max(...[...sim.home.appeared, ...sim.away.appeared].map(sp => ratingOf(sim, sp)));
      const best = manOfTheMatch(sim)!;
      expect(best.rating).toBe(top);
      finalizeMatch(sim, fixture, G, true);
      expect(fixture.motm).toBe(best.player.name);
      expect(fixture.motmTeamId).toBe(best.teamId);
      expect(fixture.motmRating).toBe(top);
      expect(best.player.ref.ratings!.season[2]).toBeGreaterThan(0);
      G.week++;
    }
  });

  it('goes to the winning side when ratings are level', () => {
    const { sim } = playNext();
    for (const sp of [...sim.home.appeared, ...sim.away.appeared]) {
      Object.assign(sp, { goals: 0, assists: 0, tackles: 0, saves: 0, shots: 0, passes: 0, passesOk: 0, yellows: 0, sentOff: false });
    }
    sim.homeGoals = 0;
    sim.awayGoals = 1;
    expect(manOfTheMatch(sim)!.teamId).toBe(sim.away.teamId);
  });
});

describe('match rating', () => {
  it('rewards a clean sheet and charges the back line for goals conceded', () => {
    const { sim } = playNext();
    const rate = (pos: string): number => ratingOf(sim, sim.home.appeared.find(sp => sp.pos === pos)!);
    sim.awayGoals = 0;
    const clean = [rate('GK'), rate('DC'), rate('ST')];
    sim.awayGoals = 3;
    const beaten = [rate('GK'), rate('DC'), rate('ST')];
    expect(clean[0]).toBeGreaterThan(beaten[0]);
    expect(clean[1]).toBeGreaterThan(beaten[1]);
    expect(clean[2]).toBe(beaten[2]);
  });
});

describe('rating averages', () => {
  it('keeps the last three, the season and the career apart', () => {
    const p = makePlayer('Test Player', 'MC', 30, 24);
    expect([recentAverage(p), seasonAverage(p), careerAverage(p)]).toEqual([null, null, null]);
    [5, 6, 7, 8].forEach((r, i) => recordRating(p, r, i === 3));
    expect(recentAverage(p)).toBeCloseTo(7);
    expect(seasonAverage(p)).toBeCloseTo(6.5);
    resetSeasonRatings(p);
    recordRating(p, 9, false);
    expect(seasonAverage(p)).toBeCloseTo(9);
    expect(recentAverage(p)).toBeCloseTo(8);
    expect(careerAverage(p)).toBeCloseTo(7);
    expect(p.ratings!.career).toEqual([35, 5, 1]);
  });

  it('starts the new season clean', () => {
    const p = G.teams[G.playerTeamId!].players.find(q => q.age < 25)!;
    recordRating(p, 8, true);
    startNewSeason(G);
    expect(p.ratings!.season).toEqual([0, 0, 0]);
    expect(p.ratings!.career).toEqual([8, 1, 1]);
  });
});

describe('rankings', () => {
  it('ranks each metric, filters by division and asks for enough matches', () => {
    for (let week = 0; week < 7; week++) {
      const mine = playerFixture(G);
      playOtherFixtures(G, 1, null);
      completeLeagueWeek(G, mine?.fixture ?? null, 1, 1);
    }
    expect(rankingMinGames(G)).toBe(Math.ceil((G.week - 1) / 3));
    for (const metric of ['goals', 'motm', 'rating'] as const) {
      const rows = playerRankings(G, metric, 2);
      expect(rows.length).toBeGreaterThan(5);
      expect(rows.every(r => G.teams[r.teamId].div === 2)).toBe(true);
      expect(rows.every((r, i) => i === 0 || rows[i - 1].value >= r.value)).toBe(true);
      expect(playerRankings(G, metric).length).toBeGreaterThan(rows.length);
    }
    expect(playerRankings(G, 'rating').every(r => r.games! >= rankingMinGames(G))).toBe(true);
  }, 30000);
});

describe('match-day look', () => {
  it('has five paintings for the match and for every result', () => {
    const art = findArt();
    for (const slot of ['matchday', 'victory', 'draw', 'defeat'] as const) expect(art[slot]).toHaveLength(5);
    expect(ART_SLOTS.every(slot => (art[slot] ?? []).length > 0)).toBe(true);
  });

  it('never shows the same painting twice in a row', () => {
    const urls = ['a', 'b', 'c'];
    for (const r of [0, 0.5, 0.99]) expect(pickVariant(urls, 'b', () => r)).not.toBe('b');
    expect(pickVariant(['only'], 'only')).toBe('only');
  });

  it('has a badge colour for every position', () => {
    for (const pos of POS_ORDER) expect(matchCss).toContain(`.lm-pos.pos-${lineOf(pos)} {`);
  });
});
