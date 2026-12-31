/**
 * week.ts — What happens around the manager's own match.
 *
 * The match screen plays one fixture live. This module does the rest
 * of the week with no screen involved: the other results, wages and
 * takings, training, the board's mood, cup rounds the manager is not
 * part of, and the end of the season.
 *
 * @module engine/week
 */

import type { CupTie, Fixture, GameState } from '../types';
import { CUP_ROUNDS, NUM_DIVISIONS, SEASON_WEEKS, TRANSFER_DEADLINE_WEEK, WINTER_WINDOW, isWindowOpen } from '../config';
import { captureFinish, initCareer, pushInbox, seasonReview, settleMatchDay, startCareerSeason, updateBoardAfterMatch, weeklyCareerTick } from './career';
import { completeRound, cupRoundDue, initCup, currentTies, isFinal, playerTie, roundKey, simulateRound } from './cup';
import { decayMorale, simulateMatch } from './match';
import { carryOver } from './ledger';
import { endOfSeason, startNewSeason } from './season';
import { applyAITraining, applyTraining } from './training';
import { applyDeadlineDayScramble, generateSeasonFreeAgents } from './transfers';

/** English names for the cup rounds, used in inbox messages. */
const ROUND_NAMES: readonly string[] = ['First Round', 'Second Round', 'Third Round', 'Quarter-final', 'Semi-final', 'Final'];

/**
 * The manager's league fixture for the current week, if not yet played.
 *
 * @param G - Game state
 */
export const playerFixture = (G: GameState): { fixture: Fixture; div: number } | null => {
  for (let d = 1; d <= NUM_DIVISIONS; d++) {
    const round = G.fixtures[d]?.[G.week - 1];
    const fixture = round?.find(f => f.home === G.playerTeamId || f.away === G.playerTeamId);
    if (fixture) return fixture.homeGoals === null ? { fixture, div: d } : null;
  }
  return null;
};

/**
 * Play every league fixture of the current week except one.
 *
 * @param G          - Game state
 * @param difficulty - AI strength multiplier
 * @param skip       - Fixture being played live
 */
export const playOtherFixtures = (G: GameState, difficulty: number, skip: Fixture | null): void => {
  for (let d = 1; d <= NUM_DIVISIONS; d++) {
    for (const f of G.fixtures[d]?.[G.week - 1] ?? []) {
      if (f === skip || f.homeGoals !== null) continue;
      simulateMatch(f, G, { difficulty });
    }
  }
};

/** Result letter for the manager's club in a finished match. */
const resultFor = (G: GameState, home: number, homeGoals: number, awayGoals: number, winner?: number): 'W' | 'D' | 'L' => {
  if (winner !== undefined) return winner === G.playerTeamId ? 'W' : 'L';
  if (homeGoals === awayGoals) return 'D';
  return (homeGoals > awayGoals) === (home === G.playerTeamId) ? 'W' : 'L';
};

/**
 * Close a cup round: draw the next one and tell the manager.
 *
 * @param G    - Game state
 * @param mine - The manager's tie in the round just played, if he had one
 */
export const closeCupRound = (G: GameState, mine: CupTie | null): void => {
  const outcome = completeRound(G);
  if (!outcome) return;
  const name = ROUND_NAMES[outcome.round] ?? 'Cup';

  if (mine) {
    const won = mine.winner === G.playerTeamId;
    const opponent = G.teams[mine.home === G.playerTeamId ? mine.away : mine.home];
    const score = `${mine.homeGoals}-${mine.awayGoals}${mine.pens ? ` (${mine.pens[0]}-${mine.pens[1]} on penalties)` : mine.aet ? ' after extra time' : ''}`;
    updateBoardAfterMatch(G, won ? 'W' : 'L', true);
    if (outcome.championId === undefined) {
      pushInbox(G, {
        kind: 'cup',
        title: won ? `Cup: through to the next round` : 'Cup: knocked out',
        body: won
          ? `You beat ${opponent.name} ${score} in the ${name}.`
          : `${opponent.name} knocked you out in the ${name}, ${score}. The league is all that is left.`,
        done: true,
      });
    }
  }

  if (outcome.championId !== undefined) {
    const champion = G.teams[outcome.championId];
    const runnerUp = G.teams[outcome.runnerUpId!];
    pushInbox(G, {
      kind: 'cup',
      title: outcome.championId === G.playerTeamId ? 'You have won the Cup' : `${champion.name} win the Cup`,
      body: outcome.championId === G.playerTeamId
        ? `${champion.name} lift the trophy after beating ${runnerUp.name} in the final. The board, and the town, will not forget it.`
        : `${champion.name} beat ${runnerUp.name} in the final.`,
      done: true,
    });
    return;
  }

  const next = playerTie(G);
  if (next) {
    const home = next.home === G.playerTeamId;
    const opponent = G.teams[home ? next.away : next.home];
    const round = G.cup!.nextRound;
    pushInbox(G, {
      kind: 'cup',
      title: `Cup draw: ${opponent.name} ${isFinal(round) ? 'in the final' : home ? 'at home' : 'away'}`,
      body: `The ${ROUND_NAMES[round]} draw pairs you with ${opponent.name} (Division ${opponent.div}). `
        + (isFinal(round) ? 'The final is played on neutral ground.' : 'One match. Extra time and penalties if needed.'),
      done: true,
    });
  }
};

/**
 * Play any cup rounds that are due and do not involve the manager.
 *
 * @param G          - Game state
 * @param difficulty - AI strength multiplier
 */
export const playCupRoundsOffscreen = (G: GameState, difficulty: number): void => {
  let guard = CUP_ROUNDS;
  while (guard-- > 0 && cupRoundDue(G) && !playerTie(G) && currentTies(G).length) {
    simulateRound(G, difficulty);
    closeCupRound(G, null);
  }
};

/**
 * Everything that follows the manager's league match: money, the
 * board, training, the calendar, the inbox, and the season's end.
 *
 * @param G            - Game state
 * @param fixture      - The manager's fixture, already finalised
 * @param difficulty   - AI strength multiplier
 * @param trainingMult - Training multiplier from the difficulty setting
 * @returns True when the season has just ended
 */
export const completeLeagueWeek = (G: GameState, fixture: Fixture | null, difficulty: number, trainingMult: number): boolean => {
  if (fixture && fixture.homeGoals !== null && fixture.awayGoals !== null) {
    settleMatchDay(G, fixture.home === G.playerTeamId);
    updateBoardAfterMatch(G, resultFor(G, fixture.home, fixture.homeGoals, fixture.awayGoals));
  }

  applyTraining(G, trainingMult);
  applyAITraining(G);
  for (const tm of G.teams) {
    if (tm.div >= 1 && tm.div <= NUM_DIVISIONS) decayMorale(tm);
  }

  G.week++;

  /* Transfer windows */
  const wasOpen = G.transferWindow;
  G.transferWindow = isWindowOpen(G.week) && G.week <= SEASON_WEEKS;
  if (G.week === TRANSFER_DEADLINE_WEEK) {
    applyDeadlineDayScramble(G);
    pushInbox(G, {
      kind: 'transfer',
      title: 'Deadline day',
      body: 'The window shuts after this match. Free agents have dropped their prices and a few late names have appeared.',
      done: true,
    });
  } else if (!wasOpen && G.transferWindow && G.week === WINTER_WINDOW[0]) {
    generateSeasonFreeAgents(G);
    pushInbox(G, {
      kind: 'transfer',
      title: 'The winter window is open',
      body: `You can buy and sell until week ${WINTER_WINDOW[1]}. A new group of free agents is looking for a club.`,
      done: true,
    });
  }

  weeklyCareerTick(G);
  playCupRoundsOffscreen(G, difficulty);

  if (G.week > SEASON_WEEKS) {
    finishSeason(G);
    return true;
  }
  return false;
};

/**
 * Run the end-of-season processing and store the recap for the dashboard.
 *
 * @param G - Game state
 */
export const finishSeason = (G: GameState): void => {
  const finish = captureFinish(G);
  const result = endOfSeason(G);
  const verdict = seasonReview(G, finish);

  const playerCash = (result.financialAwards ?? [])
    .filter(fa => fa.team.id === G.playerTeamId && fa.type !== 'solidarityPaid')
    .reduce((sum, fa) => sum + fa.amount, 0);
  if (playerCash > 0) carryOver(G, 'prizes', playerCash);

  G.seasonRecapData = {
    season: G.season,
    moves: result.moves.map(m => ({ teamId: m.team.id, type: m.type, from: m.from, to: m.to })),
    financialAwards: result.financialAwards.map(fa => ({ teamId: fa.team.id, type: fa.type, amount: fa.amount })),
    playerTotalCash: playerCash,
    verdict: verdict && finish ? { ...verdict, div: finish.div } : null,
    cupChampion: G.cup?.championId !== undefined ? G.teams[G.cup.championId].name : undefined,
  };
};

/**
 * Start a manager's career at the club he has just picked.
 *
 * @param G - Game state with `playerTeamId` set
 */
export const beginCareer = (G: GameState): void => {
  initCup(G);
  initCareer(G);
  announceCupDraw(G);
};

/**
 * Roll the game over into a new season: squads age, fixtures are
 * drawn, the cup starts again and the board sets a new target.
 *
 * @param G - Game state
 */
export const beginSeason = (G: GameState): void => {
  startNewSeason(G);
  initCup(G);
  startCareerSeason(G);
  announceCupDraw(G);
};

/** Tell the manager who he has drawn in the first round. */
const announceCupDraw = (G: GameState): void => {
  const tie = playerTie(G);
  if (!tie) return;
  const home = tie.home === G.playerTeamId;
  const opponent = G.teams[home ? tie.away : tie.home];
  pushInbox(G, {
    kind: 'cup',
    title: `Cup draw: ${opponent.name} ${home ? 'at home' : 'away'}`,
    body: `All 64 clubs are in the hat. You have drawn ${opponent.name} (Division ${opponent.div}) in the ${ROUND_NAMES[0]}, to be played after league week 3.`,
    done: true,
  });
};

export { roundKey };
