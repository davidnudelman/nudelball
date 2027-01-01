/**
 * Economy and recovery rules: league prizes, sponsors, wages by age,
 * the accounts, and stamina recovery between matches.
 */
import { describe, expect, it } from 'vitest';
import {
  LEAGUE_PRIZE_FLOOR, LEAGUE_PRIZE_TOP, PLAYED_RECOVERY, REST_RECOVERY, REST_STREAK_MULT, SPONSORSHIP_TIERS,
} from '../src/config';
import { playerWage, wageAgeFactor } from '../src/engine/attributes';
import { book, carryOver, emptyLedger, ledgerBalance } from '../src/engine/ledger';
import { restPlayer } from '../src/engine/match';
import { makePlayer } from '../src/engine/player';
import { leaguePrize } from '../src/engine/season';
import { startCareerSeason, takeJob } from '../src/engine/career';
import { beginCareer } from '../src/engine/week';
import { G as liveGame, initNewGame } from '../src/state/game-state';
import type { GameState } from '../src/types';

describe('league prize money', () => {
  it('pays the top prize to the champions and the floor to the bottom club', () => {
    for (const div of [1, 2, 3, 4]) {
      expect(leaguePrize(div, 1, 16)).toBe(LEAGUE_PRIZE_TOP[div]);
      expect(leaguePrize(div, 16, 16)).toBe(Math.round((LEAGUE_PRIZE_TOP[div] * LEAGUE_PRIZE_FLOOR) / 50) * 50);
    }
  });

  it('never pays more for a worse finish', () => {
    const prizes = Array.from({ length: 16 }, (_, i) => leaguePrize(3, i + 1, 16));
    prizes.slice(1).forEach((prize, i) => expect(prize).toBeLessThanOrEqual(prizes[i]));
  });

  it('pays more in a higher division for the same position', () => {
    [1, 8, 16].forEach((pos) => {
      expect(leaguePrize(1, pos, 16)).toBeGreaterThan(leaguePrize(2, pos, 16));
      expect(leaguePrize(3, pos, 16)).toBeGreaterThan(leaguePrize(4, pos, 16));
    });
  });
});

describe('sponsors', () => {
  it('pays more for each tier', () => {
    const incomes = SPONSORSHIP_TIERS.map(tier => tier.incomePerSeason);
    expect(incomes).toEqual([...incomes].sort((a, b) => a - b));
    expect(incomes[0]).toBeGreaterThanOrEqual(1000);
  });
});

describe('wages by age', () => {
  it('charges full wages up to thirty and less after', () => {
    expect(wageAgeFactor(22)).toBe(1);
    expect(wageAgeFactor(30)).toBe(1);
    expect(playerWage({ skill: 30, age: 31 })).toBeLessThan(playerWage({ skill: 30, age: 30 }));
    expect(playerWage({ skill: 30, age: 35 })).toBeLessThan(playerWage({ skill: 30, age: 33 }));
  });

  it('treats a player with no age as a full-wage player', () => {
    expect(playerWage({ skill: 30 })).toBe(playerWage({ skill: 30, age: 25 }));
  });
});

describe('accounts', () => {
  it('counts facility spending against the balance, also for a ledger saved without the line', () => {
    const G = { ledger: emptyLedger() } as unknown as GameState;
    book(G, 'gate', 1000);
    book(G, 'facilities', 300);
    expect(ledgerBalance(G.ledger!)).toBe(700);

    const old = { gate: 500, wages: 100, prizes: 0, sponsors: 0, transfersIn: 0, transfersOut: 0, other: 0 };
    expect(ledgerBalance(old)).toBe(400);
    const H = { ledger: old } as unknown as GameState;
    book(H, 'facilities', 150);
    expect(ledgerBalance(H.ledger!)).toBe(250);
    book(H, 'stadium', 500);
    expect(ledgerBalance(H.ledger!)).toBe(750);
  });

  it('opens the new season accounts with money paid between seasons', () => {
    const G = { sacked: true, inbox: [] } as unknown as GameState;
    carryOver(G, 'prizes', 2000);
    carryOver(G, 'sponsors', 1250);
    carryOver(G, 'prizes', 500);
    startCareerSeason(G);
    expect(G.ledger!.prizes).toBe(2500);
    expect(G.ledger!.sponsors).toBe(1250);
    expect(G.ledger!.wages).toBe(0);
    expect(G.ledgerCarry).toBeUndefined();
  });
});

describe('changing clubs between seasons', () => {
  it('leaves the old club prize money out of the new club accounts', () => {
    initNewGame();
    const G = liveGame;
    G.playerTeamId = G.teams.find(team => team.div === 4)!.id;
    beginCareer(G);
    carryOver(G, 'prizes', 2250);
    const nextClub = G.teams.find(team => team.div >= 1 && team.id !== G.playerTeamId)!;
    expect(takeJob(G, nextClub.id)).toBe(true);
    expect(G.ledgerCarry).toBeUndefined();
    startCareerSeason(G);
    expect(G.ledger!.prizes).toBe(0);
  });
});

describe('starting a new career', () => {
  it('drops money and recaps left over from the last one', () => {
    carryOver(liveGame, 'prizes', 2250);
    liveGame.seasonRecapData = { season: 3 } as GameState['seasonRecapData'];
    initNewGame();
    expect(liveGame.ledgerCarry).toBeUndefined();
    expect(liveGame.seasonRecapData).toBeNull();
  });
});

describe('stamina recovery', () => {
  it('gives the normal rest for one match out and double from the second in a row', () => {
    const p = makePlayer('Rested Player', 'MID', 30, 25);
    p.stamina = 20;
    restPlayer(p);
    expect(p.stamina).toBe(20 + REST_RECOVERY);
    expect(p.benchStreak).toBe(1);
    restPlayer(p);
    expect(p.stamina).toBe(20 + REST_RECOVERY + REST_RECOVERY * REST_STREAK_MULT);
    expect(p.benchStreak).toBe(2);
  });

  it('never goes above 100', () => {
    const p = makePlayer('Fresh Player', 'DEF', 30, 25);
    p.stamina = 95;
    restPlayer(p);
    restPlayer(p);
    expect(p.stamina).toBe(100);
  });

  it('rests harder than it recovers after playing', () => {
    expect(REST_RECOVERY).toBeGreaterThan(PLAYED_RECOVERY);
  });
});
