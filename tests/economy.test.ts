/**
 * Economy and recovery rules: league prizes, sponsors, wages by age,
 * the accounts, and stamina recovery between matches.
 */
import { describe, expect, it } from 'vitest';
import {
  FORMATIONS, POS_ORDER, ROLES_BY_POSITION, ROLE_SPOTS, ROLE_SPOT_BONUS, SQUAD_COMP, lineOf, roleSpotBonus,
  LEAGUE_PRIZE_FLOOR, LEAGUE_PRIZE_TOP, PLAYED_RECOVERY, REST_RECOVERY, REST_STREAK_MULT, SPONSORSHIP_TIERS,
} from '../src/config';
import { playerWage, wageAgeFactor } from '../src/engine/attributes';
import { book, carryOver, emptyLedger, ledgerBalance } from '../src/engine/ledger';
import { restPlayer } from '../src/engine/match';
import { getOopPenalty, makePlayer } from '../src/engine/player';
import { autoSelectAI, teamStrength } from '../src/engine/match';
import { hasOldPositions } from '../src/state/save-manager';
import { leaguePrize } from '../src/engine/season';
import { aiSpendOnSquad } from '../src/engine/transfers';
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
    const p = makePlayer('Rested Player', 'MC', 30, 25);
    p.stamina = 20;
    restPlayer(p);
    expect(p.stamina).toBe(20 + REST_RECOVERY);
    expect(p.benchStreak).toBe(1);
    restPlayer(p);
    expect(p.stamina).toBe(20 + REST_RECOVERY + REST_RECOVERY * REST_STREAK_MULT);
    expect(p.benchStreak).toBe(2);
  });

  it('never goes above 100', () => {
    const p = makePlayer('Fresh Player', 'DC', 30, 25);
    p.stamina = 95;
    restPlayer(p);
    restPlayer(p);
    expect(p.stamina).toBe(100);
  });

  it('rests harder than it recovers after playing', () => {
    expect(REST_RECOVERY).toBeGreaterThan(PLAYED_RECOVERY);
  });
});

describe('eight positions', () => {
  it('puts every position in a line of the team', () => {
    expect(POS_ORDER.map(lineOf)).toEqual(['GK', 'DEF', 'DEF', 'DEF', 'MID', 'MID', 'MID', 'STR']);
  });

  it('gives every squad enough natural players for every formation', () => {
    for (const formation of FORMATIONS) {
      for (const pos of POS_ORDER) expect(SQUAD_COMP[pos]).toBeGreaterThanOrEqual(formation.slots[pos]);
    }
  });

  it('costs a little inside a line, more one line away, and bars two lines away', () => {
    expect(getOopPenalty('DL', 'DC')).toBe(0.95);
    expect(getOopPenalty('ML', 'MR')).toBe(0.95);
    expect(getOopPenalty('DR', 'MR')).toBe(0.9);
    expect(getOopPenalty('DC', 'ST')).toBe(0);
    expect(getOopPenalty('GK', 'DC')).toBe(0);
  });

  it('fields the formation asked for, slot by slot', () => {
    initNewGame();
    const team = liveGame.teams[0];
    team.aiFormation = FORMATIONS.findIndex(f => f.label === '4-4-2');
    autoSelectAI(team, -1);
    const fielded = team.players.filter(p => p.selected).map(p => p.assignedPos);
    for (const pos of POS_ORDER) {
      expect(fielded.filter(p => p === pos)).toHaveLength(FORMATIONS[team.aiFormation].slots[pos]);
    }
  });

  it('refuses a save from before the eight positions', () => {
    const old = { teams: [{ players: [{ pos: 'DEF' }] }] } as unknown as Partial<GameState>;
    expect(hasOldPositions(old)).toBe(true);
    initNewGame();
    expect(hasOldPositions(liveGame)).toBe(false);
  });
});

describe('specializations', () => {
  it('pay only in the right spots', () => {
    expect(roleSpotBonus('playmaker', 'MC')).toBe(ROLE_SPOT_BONUS);
    expect(roleSpotBonus('playmaker', 'ML')).toBe(0);
    expect(roleSpotBonus('targetMan', 'ST')).toBe(ROLE_SPOT_BONUS);
    expect(roleSpotBonus('targetMan', 'MC')).toBe(0);
    expect(roleSpotBonus(null, 'MC')).toBe(0);
    expect(roleSpotBonus(undefined, 'MC')).toBe(0);
  });

  it('are only handed to players whose own position is a right spot', () => {
    for (const pos of POS_ORDER) {
      for (const role of ROLES_BY_POSITION[pos]) {
        if (role) expect(ROLE_SPOTS[role]).toContain(pos);
      }
    }
  });

  it('make a side of specialists stronger than the same side without them', () => {
    initNewGame();
    const team = liveGame.teams[0];
    autoSelectAI(team, -1);
    for (const p of team.players) { p.role = null; p.onFire = false; }
    const plain = teamStrength(team);
    for (const p of team.players) p.role = ROLES_BY_POSITION[p.pos].find(r => r) ?? null;
    expect(teamStrength(team)).toBeGreaterThan(plain);
  });
});

describe('wages by skill', () => {
  it('grow by about a tenth with every skill point', () => {
    for (const skill of [25, 30, 35, 40, 45]) {
      expect(playerWage({ skill: skill + 1 }) / playerWage({ skill })).toBeCloseTo(1.1, 1);
    }
  });

  it('make a squad of 45s cost more than four times a squad of 30s', () => {
    expect(playerWage({ skill: 45 })).toBeGreaterThan(playerWage({ skill: 30 }) * 4);
  });
});

describe('AI clubs spending', () => {
  /** A fresh world where the manager runs team 0 and every club has the same cash. */
  const world = (cash: number): void => {
    initNewGame();
    liveGame.playerTeamId = 0;
    liveGame.transferLog = [];
    for (const team of liveGame.teams) liveGame.budgets[team.id] = cash;
  };
  const totalSkill = (id: number): number => liveGame.teams[id].players.reduce((sum, p) => sum + p.skill, 0);

  it('improves squads, keeps their size and never overdraws', () => {
    world(150000);
    const rivals = liveGame.teams.filter(t => t.div >= 1 && t.div <= 4 && t.id !== 0);
    const before = rivals.map(t => ({ id: t.id, skill: totalSkill(t.id), size: t.players.length }));
    aiSpendOnSquad(liveGame);
    for (const club of before) {
      expect(totalSkill(club.id)).toBeGreaterThanOrEqual(club.skill);
      expect(liveGame.teams[club.id].players).toHaveLength(club.size);
      expect(liveGame.budgets[club.id]).toBeGreaterThanOrEqual(0);
    }
    const sum = (pick: (id: number) => number): number => before.reduce((total, club) => total + pick(club.id), 0);
    expect(sum(totalSkill)).toBeGreaterThan(before.reduce((total, club) => total + club.skill, 0));
    expect(liveGame.transferLog.some(entry => entry.type === 'buy')).toBe(true);
  });

  it('leaves the manager and the free agents alone', () => {
    world(150000);
    const squad = [...liveGame.teams[0].players];
    const agents = [...liveGame.freeAgents];
    aiSpendOnSquad(liveGame);
    expect(liveGame.teams[0].players).toEqual(squad);
    expect(liveGame.budgets[0]).toBe(150000);
    expect(liveGame.freeAgents).toEqual(agents);
  });

  it('signs nobody without money', () => {
    world(0);
    aiSpendOnSquad(liveGame);
    for (const team of liveGame.teams) expect(liveGame.budgets[team.id]).toBeGreaterThanOrEqual(0);
  });
});
