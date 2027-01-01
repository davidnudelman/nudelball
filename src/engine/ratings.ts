/**
 * ratings.ts — Match ratings over time: man of the match, averages and
 * the league-wide player rankings.
 *
 * `ratingOf` in sim.ts marks one match. This module keeps the running
 * totals on each player, so a season or a career average never needs the
 * old matches themselves. League and cup matches both count.
 *
 * @module engine/ratings
 */

import { RANKING_MIN_SHARE, RECENT_RATINGS, SEASON_WEEKS } from '../config';
import { ratingOf, winnerOf } from './sim';
import type { MatchSim, SimPlayer } from './sim';
import type { GameState, Player, RankingMetric, RatingRecord, RatingTotals } from '../types';

/** The best player of a match. */
export interface ManOfTheMatch {
  player: SimPlayer;
  teamId: number;
  rating: number;
}

/** One line of a ranking. */
export interface RankingRow {
  name: string;
  teamId: number;
  /** Goals, awards or average rating, depending on the ranking */
  value: number;
  /** Rated matches this season (absent for goals) */
  games?: number;
}

const emptyTotals = (): RatingTotals => [0, 0, 0];

/** A blank rating record, for players who have not been rated yet. */
export const emptyRatings = (): RatingRecord => ({ last: [], season: emptyTotals(), career: emptyTotals() });

/**
 * The highest-rated player on the pitch.
 *
 * Equal ratings are settled by the winning side first, then goals, then
 * assists. There is no luck in it, so the full-time screen and the saved
 * result always name the same player.
 *
 * @param sim - A finished match
 * @returns The player, or `null` when nobody appeared
 */
export const manOfTheMatch = (sim: MatchSim): ManOfTheMatch | null => {
  const result = winnerOf(sim);
  const won = (home: boolean): number => (result === (home ? 'home' : 'away') ? 1 : 0);
  const ranked = [sim.home, sim.away]
    .flatMap(side => side.appeared.map(player => ({
      player, teamId: side.teamId, rating: ratingOf(sim, player), won: won(side.home),
    })))
    .sort((a, b) => b.rating - a.rating || b.won - a.won
      || b.player.goals - a.player.goals || b.player.assists - a.player.assists);
  if (!ranked.length) return null;
  const { player, teamId, rating } = ranked[0];
  return { player, teamId, rating };
};

/** Add one match to a set of totals. The sum is rounded so saves stay short. */
const addMatch = ([sum, games, awards]: RatingTotals, rating: number, best: boolean): RatingTotals =>
  [Math.round((sum + rating) * 10) / 10, games + 1, awards + (best ? 1 : 0)];

/**
 * Write one match rating into a player's record.
 *
 * @param p      - The player (changed in place)
 * @param rating - His rating in the match
 * @param best   - True when he was man of the match
 */
export const recordRating = (p: Player, rating: number, best: boolean): void => {
  const before = p.ratings ?? emptyRatings();
  p.ratings = {
    last: [...before.last, rating].slice(-RECENT_RATINGS),
    season: addMatch(before.season, rating, best),
    career: addMatch(before.career, rating, best),
  };
};

/**
 * Clear the season totals. The last matches and the career carry over.
 *
 * @param p - The player (changed in place)
 */
export const resetSeasonRatings = (p: Player): void => {
  if (p.ratings) p.ratings = { ...p.ratings, season: emptyTotals() };
};

const averageOf = (totals?: RatingTotals): number | null =>
  (totals && totals[1] > 0 ? totals[0] / totals[1] : null);

/** Average rating over the last three matches he played, or `null` if none. */
export const recentAverage = (p: Player): number | null => {
  const last = p.ratings?.last ?? [];
  return last.length ? last.reduce((sum, r) => sum + r, 0) / last.length : null;
};

/** Average rating this season, or `null` if he has not played. */
export const seasonAverage = (p: Player): number | null => averageOf(p.ratings?.season);

/** Average rating over his career, or `null` if he has not played. */
export const careerAverage = (p: Player): number | null => averageOf(p.ratings?.career);

/**
 * Matches a player needs before his average is ranked, so one good
 * afternoon does not top the table.
 *
 * @param G - Game state
 */
export const rankingMinGames = (G: GameState): number =>
  Math.max(1, Math.ceil(Math.min(G.week - 1, SEASON_WEEKS) * RANKING_MIN_SHARE));

/**
 * Rank the players of the league this season, best first.
 *
 * @param G      - Game state
 * @param metric - What to rank by
 * @param div    - Division to show (0 = all four)
 */
export const playerRankings = (G: GameState, metric: RankingMetric, div = 0): RankingRow[] => {
  const clubs = G.teams.filter(tm => (div > 0 ? tm.div === div : tm.div >= 1 && tm.div <= 4));

  if (metric === 'goals') {
    const ids = new Set(clubs.map(tm => tm.id));
    return Object.values(G.topScorers)
      .filter(s => ids.has(s.teamId))
      .map(({ name, teamId, goals }) => ({ name, teamId, value: goals }))
      .sort((a, b) => b.value - a.value);
  }

  const minGames = metric === 'rating' ? rankingMinGames(G) : 1;
  return clubs
    .flatMap(tm => tm.players.map((p) => {
      const [, games, awards] = p.ratings?.season ?? emptyTotals();
      const average = seasonAverage(p) ?? 0;
      return { name: p.name, teamId: tm.id, games, average, value: metric === 'motm' ? awards : average };
    }))
    .filter(row => row.value > 0 && row.games >= minGames)
    /* Level on awards: the better average goes first. Level on average: more matches. */
    .sort((a, b) => b.value - a.value || b.average - a.average || b.games - a.games)
    .map(({ name, teamId, games, value }) => ({ name, teamId, games, value }));
};
