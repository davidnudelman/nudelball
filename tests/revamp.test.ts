/**
 * revamp.test.ts — Integration tests for the 1.0 systems.
 *
 * These drive the real engine end to end (attributes, tactics, the
 * steppable match, the cup and a full league week) rather than mocking
 * the pieces, because the value of these systems is in how they fit.
 */

import { beforeEach, describe, expect, it } from 'vitest';
import { G, initNewGame } from '../src/state/game-state';
import { assignRivals } from '../src/engine/season';
import { CUP_ROUNDS, CUP_WEEKS, SEASON_WEEKS, isWindowOpen } from '../src/config';
import {
  ATTR_KEYS, ATTR_MAX, ATTR_MIN, ensureAttrs, generateAttrs, overallFromAttrs, playerWage, trainAttribute,
} from '../src/engine/attributes';
import {
  DEFAULT_PLAN, PLAN_PRESETS, analyseBoard, clonePlan, hasBoardOverrides, lineupOrder, resolveBoard, zoneArea,
} from '../src/engine/tactics';
import {
  MAX_SUBS, advanceMinute, advanceTo, benchOf, computeStats, createMatch, playToEnd, setPlan, substitute, winnerOf,
} from '../src/engine/sim';
import { autoSelectAI } from '../src/engine/match';
import { cupRoundDue, currentTies, drawTies, playerTie, simulateRound } from '../src/engine/cup';
import { beginCareer, closeCupRound, completeLeagueWeek, playOtherFixtures, playerFixture } from '../src/engine/week';
import { leaguePosition, pendingDecisions, resolveInbox, sackManager, takeJob, wageBill } from '../src/engine/career';
import { ledgerBalance } from '../src/engine/ledger';
import { playerMarketValue, playerSellValue } from '../src/engine/transfers';
import type { PlayerAttrs, Position, Team } from '../src/types';

/** Start a fresh career in the given division with an eleven picked. */
const newCareer = (div = 3): Team => {
  initNewGame();
  G.manager = 'Tester';
  G.playerTeamId = G.teams.find(tm => tm.div === div)!.id;
  assignRivals(G);
  beginCareer(G);
  const me = G.teams[G.playerTeamId];
  autoSelectAI(me, -1);
  return me;
};

/** Two league clubs with elevens picked, for engine-only tests. */
const twoClubs = (): [Team, Team] => {
  initNewGame();
  G.playerTeamId = null;
  const [home, away] = G.teams.filter(tm => tm.div === 2);
  autoSelectAI(home, -1);
  autoSelectAI(away, -1);
  return [home, away];
};

describe('world size', () => {
  beforeEach(() => { initNewGame(); });

  it('has four divisions of sixteen clubs', () => {
    for (const div of [1, 2, 3, 4]) expect(G.teams.filter(tm => tm.div === div)).toHaveLength(16);
  });

  it('schedules a 30-week double round robin', () => {
    expect(SEASON_WEEKS).toBe(30);
    for (const div of [1, 2, 3, 4]) {
      expect(G.fixtures[div]).toHaveLength(30);
      for (const week of G.fixtures[div]) expect(week).toHaveLength(8);
    }
  });
});

describe('player attributes', () => {
  it('generates a sheet in range whose weighted total matches the target skill', () => {
    for (const pos of ['GK', 'DEF', 'MID', 'STR'] as Position[]) {
      for (const skill of [8, 20, 33, 45]) {
        const attrs = generateAttrs(pos, skill);
        for (const key of ATTR_KEYS) {
          expect(attrs[key]).toBeGreaterThanOrEqual(ATTR_MIN);
          expect(attrs[key]).toBeLessThanOrEqual(ATTR_MAX);
        }
        expect(Math.abs(overallFromAttrs(attrs, pos) - skill)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('gives every squad player a sheet at game start', () => {
    initNewGame();
    for (const tm of G.teams) for (const p of tm.players) expect(p.attrs).toBeDefined();
  });

  it('creates a sheet on demand without changing the skill', () => {
    const p = ensureAttrs<{ pos: Position; skill: number; attrs?: PlayerAttrs }>({ pos: 'MID', skill: 27 });
    expect(p.attrs).toBeDefined();
    expect(p.skill).toBe(27);
  });

  it('training never pushes an attribute past the cap', () => {
    initNewGame();
    const p = G.teams[0].players[0];
    for (let i = 0; i < 400; i++) trainAttribute(p);
    for (const key of ATTR_KEYS) expect(p.attrs![key]).toBeLessThanOrEqual(ATTR_MAX);
  });

  it('pays better players more, and values them more', () => {
    expect(playerWage({ skill: 40 })).toBeGreaterThan(playerWage({ skill: 20 }));
    expect(playerMarketValue({ skill: 40 })).toBeGreaterThan(playerMarketValue({ skill: 20 }));
    expect(playerSellValue({ skill: 30 })).toBeLessThan(playerMarketValue({ skill: 30 }));
  });
});

describe('tactics', () => {
  const positions: Position[] = ['GK', 'DEF', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'MID', 'STR', 'STR'];

  it('resolves a zone and a pass target for all eleven', () => {
    const board = resolveBoard(positions, DEFAULT_PLAN);
    expect(board.zones).toHaveLength(11);
    expect(board.passTo).toHaveLength(11);
    for (const zone of board.zones) expect(zoneArea(zone)).toBeGreaterThan(0);
  });

  it('pushes the team up the pitch when the mentality is attacking', () => {
    const centre = (plan: typeof DEFAULT_PLAN): number => {
      const zones = resolveBoard(positions, plan).zones.slice(1);
      return zones.reduce((sum, z) => sum + (z.x1 + z.x2) / 2, 0) / zones.length;
    };
    expect(centre({ ...DEFAULT_PLAN, mentality: 4 })).toBeGreaterThan(centre({ ...DEFAULT_PLAN, mentality: 0 }));
  });

  it('keeps board overrides out of the defaults and honours them when set', () => {
    expect(hasBoardOverrides(DEFAULT_PLAN)).toBe(false);
    const plan = clonePlan(DEFAULT_PLAN);
    plan.board = { 9: { zone: { x1: 60, y1: 10, x2: 100, y2: 30 }, passTo: 10 } };
    expect(hasBoardOverrides(plan)).toBe(true);
    const board = resolveBoard(positions, plan);
    expect(board.zones[9]).toMatchObject({ x1: 60, y1: 10, x2: 100, y2: 30 });
    expect(board.passTo[9]).toBe(10);
  });

  it('warns when a player is asked to cover most of the pitch', () => {
    const plan = clonePlan(DEFAULT_PLAN);
    plan.board = { 6: { zone: { x1: 0, y1: 0, x2: 105, y2: 68 } } };
    const warnings = analyseBoard(positions, resolveBoard(positions, plan)).map(w => w.key);
    expect(warnings).toContain('boardWarnHugeArea');
  });

  it('orders the lineup goalkeeper first', () => {
    const [home] = twoClubs();
    const order = lineupOrder(home);
    expect(order).toHaveLength(11);
    expect(order[0].assignedPos || order[0].pos).toBe('GK');
  });
});

describe('match engine', () => {
  it('advances one minute at a time and stops at 90 in a league match', () => {
    const [home, away] = twoClubs();
    const sim = createMatch(home, away);
    advanceMinute(sim);
    expect(sim.minute).toBe(1);
    advanceTo(sim, 45);
    expect(sim.minute).toBe(45);
    playToEnd(sim);
    expect(sim.minute).toBe(90);
    expect(sim.extraTime).toBeFalsy();
  });

  it('keeps the score in step with the goal events', () => {
    const [home, away] = twoClubs();
    const sim = playToEnd(createMatch(home, away));
    const goals = sim.events.filter(e => e.type === 'goal');
    expect(goals).toHaveLength(sim.homeGoals + sim.awayGoals);
    const stats = computeStats(sim);
    expect(stats.homePossession + stats.awayPossession).toBe(100);
  });

  it('always produces a winner in a knockout tie', () => {
    for (let i = 0; i < 12; i++) {
      const [home, away] = twoClubs();
      const sim = playToEnd(createMatch(home, away, { knockout: true }));
      expect(winnerOf(sim)).not.toBe('draw');
    }
  });

  it('allows three substitutions and no more', () => {
    const [home, away] = twoClubs();
    const sim = createMatch(home, away);
    advanceTo(sim, 30);
    let made = 0;
    for (let slot = 10; slot >= 1 && made < MAX_SUBS + 1; slot--) {
      const bench = benchOf(sim.home);
      if (!bench.length) break;
      if (substitute(sim, true, slot, bench[0])) made++;
      else break;
    }
    expect(made).toBe(MAX_SUBS);
    expect(sim.home.subsUsed).toBe(MAX_SUBS);
  });

  it('accepts a change of instructions mid-match', () => {
    const [home, away] = twoClubs();
    const sim = createMatch(home, away);
    advanceTo(sim, 20);
    setPlan(sim, true, clonePlan(PLAN_PRESETS.attack));
    expect(sim.home.plan.mentality).toBe(PLAN_PRESETS.attack.mentality);
    playToEnd(sim);
    expect(sim.minute).toBe(90);
  });

  it('drains energy over ninety minutes', () => {
    const [home, away] = twoClubs();
    const sim = playToEnd(createMatch(home, away));
    /* Starters only: a substitute sent on in the 90th minute is still fresh. */
    const outfield = sim.home.players.slice(1).filter(p => p.cameOn === 0);
    expect(outfield.length).toBeGreaterThan(0);
    expect(Math.max(...outfield.map(p => p.energy))).toBeLessThan(100);
  });

  it('stays in a believable scoring range (balance smoke test)', () => {
    let goals = 0;
    let homeWins = 0;
    let awayWins = 0;
    const games = 120;
    for (let i = 0; i < games; i++) {
      const [home, away] = twoClubs();
      const sim = playToEnd(createMatch(home, away));
      goals += sim.homeGoals + sim.awayGoals;
      if (sim.homeGoals > sim.awayGoals) homeWins++;
      if (sim.awayGoals > sim.homeGoals) awayWins++;
    }
    const perGame = goals / games;
    expect(perGame).toBeGreaterThan(1.6);
    expect(perGame).toBeLessThan(3.6);
    expect(homeWins).toBeGreaterThan(awayWins * 0.8);
  });
});

describe('cup', () => {
  it('draws every club into exactly one tie', () => {
    const ids = Array.from({ length: 64 }, (_, i) => i);
    const ties = drawTies(ids);
    expect(ties).toHaveLength(32);
    expect(new Set(ties.flatMap(tie => [tie.home, tie.away])).size).toBe(64);
  });

  it('falls due after its league week and puts the player in the first round', () => {
    newCareer();
    expect(G.cup!.rounds[0]).toHaveLength(32);
    expect(playerTie(G)).not.toBeNull();
    expect(cupRoundDue(G)).toBe(false);
    G.week = CUP_WEEKS[0] + 1;
    expect(cupRoundDue(G)).toBe(true);
  });

  it('halves the field every round and crowns a champion after six', () => {
    newCareer();
    for (let round = 0; round < CUP_ROUNDS; round++) {
      G.week = CUP_WEEKS[round] + 1;
      expect(currentTies(G)).toHaveLength(32 / 2 ** round);
      const mine = playerTie(G);
      simulateRound(G, 1);
      closeCupRound(G, mine);
    }
    expect(G.cup!.championId).toBeDefined();
    expect(G.teams[G.cup!.championId!].trophies.some(tr => tr.type === 'cup')).toBe(true);
  });
});

describe('career and the league week', () => {
  it('sets a board objective, a wage bill and an opening inbox', () => {
    const me = newCareer();
    expect(G.board).toBeDefined();
    expect(G.board!.confidence).toBeGreaterThan(0);
    expect(wageBill(me)).toBeGreaterThan(0);
    expect(G.inbox!.length).toBeGreaterThan(0);
  });

  it('plays a week: results recorded, wages paid, calendar moves on', () => {
    const me = newCareer();
    const before = G.budgets[me.id];
    /* Wages are paid before training nudges skills, so read the bill first. */
    const bill = wageBill(me);
    const mine = playerFixture(G)!;
    playOtherFixtures(G, 1, null);
    completeLeagueWeek(G, mine.fixture, 1, 1);
    expect(G.week).toBe(2);
    expect(mine.fixture.homeGoals).not.toBeNull();
    expect(G.ledger!.wages).toBe(bill);
    expect(G.budgets[me.id] - before).toBe(ledgerBalance(G.ledger!));
    expect(leaguePosition(G, me)).toBeGreaterThanOrEqual(1);
  });

  it('opens the transfer window at the start and again in winter', () => {
    expect(isWindowOpen(1)).toBe(true);
    expect(isWindowOpen(10)).toBe(false);
    expect(isWindowOpen(16)).toBe(true);
    expect(isWindowOpen(25)).toBe(false);
  });

  it('survives the sack: offers arrive and a new job can be taken', () => {
    const me = newCareer(2);
    sackManager(G, 'test');
    expect(G.sacked).toBe(true);
    expect(G.jobOffers!.length).toBeGreaterThan(0);
    const next = G.jobOffers![0].teamId;
    expect(next).not.toBe(me.id);
    expect(takeJob(G, next)).toBe(true);
    expect(G.sacked).toBeFalsy();
    expect(G.playerTeamId).toBe(next);
    expect(G.board).toBeDefined();
  });

  it('plays a whole season without breaking the divisions', () => {
    newCareer(4);
    let guard = 0;
    while (G.week <= SEASON_WEEKS && guard++ < 80) {
      if (G.sacked) { takeJob(G, G.jobOffers![0].teamId); continue; }
      autoSelectAI(G.teams[G.playerTeamId!], -1);
      for (const item of pendingDecisions(G)) resolveInbox(G, item.id, 0);
      if (cupRoundDue(G)) {
        const tie = playerTie(G);
        simulateRound(G, 1);
        closeCupRound(G, tie);
        continue;
      }
      const mine = playerFixture(G);
      playOtherFixtures(G, 1, null);
      completeLeagueWeek(G, mine?.fixture ?? null, 1, 1);
    }
    expect(G.week).toBeGreaterThan(SEASON_WEEKS);
    expect(G.seasonRecapData).toBeTruthy();
    expect(G.cup!.championId).toBeDefined();
    for (const div of [1, 2, 3, 4]) {
      expect(G.teams.filter(club => club.div === div)).toHaveLength(16);
      for (const week of G.fixtures[div]) for (const f of week) expect(f.homeGoals).not.toBeNull();
    }
  }, 60000);
});
