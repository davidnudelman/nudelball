/**
 * cup.ts — The knockout cup.
 *
 * All 64 league clubs enter. Six rounds, one tie each, drawn fresh
 * every round with no seeding, so a Division 4 side can pull a giant
 * out of the hat at home. Level after 90 minutes means extra time and
 * then penalties. The final is played on neutral ground.
 *
 * A round is played after each league week in `CUP_WEEKS`.
 *
 * @module engine/cup
 */

import type { CupState, CupTie, GameState, Team } from '../types';
import { CUP_ROUNDS, CUP_ROUND_KEYS, CUP_RUNNER_UP_PRIZE, CUP_WEEKS, CUP_WIN_PRIZES, NUM_DIVISIONS } from '../config';
import { shuffle } from '../utils/helpers';
import { finalizeMatch, startMatch } from './match';
import type { ResultSink } from './match';
import { playToEnd, winnerOf } from './sim';
import type { MatchSim } from './sim';

/** Clubs currently in the league structure. */
const leagueClubs = (G: GameState): Team[] => G.teams.filter(tm => tm.div >= 1 && tm.div <= NUM_DIVISIONS);

/**
 * Pair up a list of clubs at random.
 *
 * @param teamIds - Clubs still in the hat (even count)
 * @returns One tie per pair; the first club drawn is at home
 */
export const drawTies = (teamIds: readonly number[]): CupTie[] => {
  const hat = shuffle([...teamIds]);
  const ties: CupTie[] = [];
  for (let i = 0; i + 1 < hat.length; i += 2) {
    ties.push({ home: hat[i], away: hat[i + 1], homeGoals: null, awayGoals: null });
  }
  return ties;
};

/**
 * Start a new cup: every league club goes into the first-round draw.
 *
 * @param G - Game state
 */
export const initCup = (G: GameState): CupState => {
  const cup: CupState = { rounds: [drawTies(leagueClubs(G).map(tm => tm.id))], nextRound: 0 };
  G.cup = cup;
  return cup;
};

/**
 * Whether a cup round should be played before the next league match.
 *
 * @param G - Game state (`G.week` is the next league week to play)
 */
export const cupRoundDue = (G: GameState): boolean => {
  const cup = G.cup;
  if (!cup || cup.nextRound >= CUP_ROUNDS) return false;
  return G.week > CUP_WEEKS[cup.nextRound];
};

/** Ties of the round that is next to be played (empty when the cup is over). */
export const currentTies = (G: GameState): CupTie[] => {
  const cup = G.cup;
  if (!cup || cup.nextRound >= CUP_ROUNDS) return [];
  return cup.rounds[cup.nextRound] ?? [];
};

/**
 * The manager's tie in the next round, if his club is still in.
 *
 * @param G - Game state
 */
export const playerTie = (G: GameState): CupTie | null =>
  currentTies(G).find(tie => tie.home === G.playerTeamId || tie.away === G.playerTeamId) ?? null;

/** Whether the manager's club is still in the cup. */
export const playerInCup = (G: GameState): boolean => playerTie(G) !== null;

/** i18n key for a round's name. */
export const roundKey = (round: number): string => CUP_ROUND_KEYS[Math.min(round, CUP_ROUNDS - 1)];

/** True when the given round index is the final. */
export const isFinal = (round: number): boolean => round === CUP_ROUNDS - 1;

/**
 * Kick off a cup tie.
 *
 * @param tie        - The tie
 * @param G          - Game state
 * @param difficulty - AI strength multiplier
 * @param auto       - Let the assistant manage the human side (instant results)
 */
export const startTie = (tie: CupTie, G: GameState, difficulty = 1, auto = false): MatchSim =>
  startMatch(tie, G, {
    difficulty,
    knockout: true,
    neutral: isFinal(G.cup?.nextRound ?? 0),
    autoManageHuman: auto,
  });

/**
 * Write a finished tie into the cup and pay the winner.
 *
 * @param sim - The finished match
 * @param tie - The tie it belongs to
 * @param G   - Game state
 */
export const finalizeTie = (sim: MatchSim, tie: CupTie, G: GameState): void => {
  const sink: ResultSink = { home: tie.home, away: tie.away, homeGoals: null, awayGoals: null, events: [] };
  finalizeMatch(sim, sink, G, false);
  tie.homeGoals = sim.homeGoals;
  tie.awayGoals = sim.awayGoals;
  if (sim.extraTime) tie.aet = true;
  if (sim.pens) tie.pens = sim.pens;
  tie.winner = winnerOf(sim) === 'home' ? tie.home : tie.away;

  const round = G.cup?.nextRound ?? 0;
  const prize = CUP_WIN_PRIZES[round] ?? 0;
  G.budgets[tie.winner] = (G.budgets[tie.winner] || 0) + prize;
  if (tie.winner === G.playerTeamId && G.ledger) G.ledger.prizes += prize;
  if (isFinal(round)) {
    const loser = tie.winner === tie.home ? tie.away : tie.home;
    G.budgets[loser] = (G.budgets[loser] || 0) + CUP_RUNNER_UP_PRIZE;
    if (loser === G.playerTeamId && G.ledger) G.ledger.prizes += CUP_RUNNER_UP_PRIZE;
  }
};

/**
 * Simulate every tie of the current round that has not been played.
 * The manager's own tie is skipped when it is being played live.
 *
 * @param G          - Game state
 * @param difficulty - AI strength multiplier
 * @param skip       - Tie to leave alone (played live elsewhere)
 */
export const simulateRound = (G: GameState, difficulty = 1, skip: CupTie | null = null): void => {
  for (const tie of currentTies(G)) {
    if (tie === skip || tie.homeGoals !== null) continue;
    const sim = startTie(tie, G, difficulty, true);
    playToEnd(sim);
    finalizeTie(sim, tie, G);
  }
};

/** What closing a round produced, for news and the trophy cabinet. */
export interface RoundOutcome {
  /** Index of the round just completed */
  round: number;
  /** Set when the final has been played */
  championId?: number;
  runnerUpId?: number;
}

/**
 * Close the current round once all its ties are played: draw the next
 * one, or crown the winner after the final.
 *
 * @param G - Game state
 * @returns What happened, or null if ties are still outstanding
 */
export const completeRound = (G: GameState): RoundOutcome | null => {
  const cup = G.cup;
  if (!cup || cup.nextRound >= CUP_ROUNDS) return null;
  const ties = cup.rounds[cup.nextRound];
  if (!ties || ties.some(tie => tie.winner === undefined)) return null;

  const round = cup.nextRound;
  cup.nextRound++;
  if (isFinal(round)) {
    const final = ties[0];
    cup.championId = final.winner;
    cup.runnerUpId = final.winner === final.home ? final.away : final.home;
    const champion = G.teams[cup.championId!];
    const runnerUp = G.teams[cup.runnerUpId];
    champion.trophies.push({ type: 'cup', season: G.season });
    G.cupHistory = [...(G.cupHistory ?? []), { season: G.season, champion: champion.name, runnerUp: runnerUp.name }];
    return { round, championId: cup.championId, runnerUpId: cup.runnerUpId };
  }
  cup.rounds.push(drawTies(ties.map(tie => tie.winner!)));
  return { round };
};

/**
 * How far a club went, for the season review.
 *
 * @param G      - Game state
 * @param teamId - The club
 * @returns Index of the last round it played in, or -1 if the cup has not started
 */
export const furthestRound = (G: GameState, teamId: number): number => {
  const rounds = G.cup?.rounds ?? [];
  let best = -1;
  rounds.forEach((ties, i) => {
    if (ties.some(tie => tie.home === teamId || tie.away === teamId)) best = i;
  });
  return best;
};
