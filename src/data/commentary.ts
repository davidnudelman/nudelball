/**
 * commentary.ts — Lines for the live match feed.
 *
 * Kept short and dry, in the spirit of the old text-mode managers:
 * the pitch shows what happened, the feed says who did it.
 *
 * @module data/commentary
 */

import type { MatchEvent, MatchPlay } from '../types';
import type { SimSide } from '../engine/sim';
import { pick } from '../utils/helpers';

/** Replace `{key}` placeholders in a template. */
const fill = (template: string, vars: Record<string, string>): string =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => vars[key] ?? '');

const GOAL_LINES = [
  'GOAL. {scorer} finishes it off for {team}.',
  'GOAL. {scorer} makes no mistake.',
  '{scorer} scores. {team} celebrate.',
  'GOAL for {team}. {scorer} picks his spot.',
] as const;
const GOAL_ASSIST_LINES = [
  'GOAL. {assist} finds {scorer}, who buries it.',
  'GOAL. {scorer} converts the pass from {assist}.',
  '{assist} sets it up, {scorer} scores. {team} are flying.',
] as const;
const HEADER_LINES = [
  'GOAL. {scorer} rises highest and heads it in.',
  'GOAL. A towering header from {scorer}.',
] as const;
const PENALTY_GOAL_LINES = ['GOAL. {scorer} sends the keeper the wrong way from the spot.'] as const;
const FREEKICK_GOAL_LINES = ['GOAL. {scorer} curls the free kick over the wall and in.'] as const;
const SAVED_LINES = [
  '{shooter} shoots. {keeper} saves.',
  'Good stop by {keeper} to deny {shooter}.',
  '{keeper} gets down well to keep out {shooter}.',
] as const;
const OFF_LINES = [
  '{shooter} fires wide.',
  '{shooter} drags his shot past the post.',
  'Over the bar from {shooter}.',
] as const;
const BLOCKED_LINES = [
  "{shooter}'s shot is blocked.",
  'A defender throws himself in front of the shot from {shooter}.',
] as const;
const PENALTY_MISS_LINES = ['Penalty to {team}. {shooter} fails to score.'] as const;
const WON_BACK_LINES = [
  '{defender} wins it back for {opp}.',
  '{defender} reads the pass and steps in.',
  'Strong challenge from {defender}.',
] as const;
const FOUL_LINES = ['Free kick. {defender} brings his man down.'] as const;

/**
 * One line of commentary for a finished play.
 *
 * Routine turnovers are only mentioned now and then, so the feed is
 * not flooded; shots and goals always get a line.
 *
 * @param play   - The play
 * @param att    - Side that had the ball
 * @param def    - Side that defended
 * @param scorer - Scorer's name (goals), from the match record
 * @param assist - Provider's name (goals), when there was one
 * @returns The line, or an empty string for a play not worth a mention
 */
export const describePlay = (play: MatchPlay, att: SimSide, def: SimSide, scorer?: string, assist?: string): string => {
  const shooter = play.shooterSlot != null ? att.players[play.shooterSlot]?.name ?? '' : '';
  const keeper = def.players.find(p => p.pos === 'GK' && p.on)?.name ?? 'the keeper';
  const defender = play.defenderSlot != null ? def.players[play.defenderSlot]?.name ?? '' : '';
  const vars = {
    scorer: scorer || shooter, assist: assist || '', shooter, keeper, defender,
    team: att.team.name, opp: def.team.name,
  };

  switch (play.outcome) {
    case 'goal':
      if (play.setPiece === 'penalty') return fill(pick(PENALTY_GOAL_LINES), vars);
      if (play.setPiece === 'freekick') return fill(pick(FREEKICK_GOAL_LINES), vars);
      if (play.header) return fill(pick(HEADER_LINES), vars);
      return fill(pick(assist ? GOAL_ASSIST_LINES : GOAL_LINES), vars);
    case 'saved':
      return play.setPiece === 'penalty' ? fill(pick(PENALTY_MISS_LINES), vars) : fill(pick(SAVED_LINES), vars);
    case 'off':
      return play.setPiece === 'penalty' ? fill(pick(PENALTY_MISS_LINES), vars) : fill(pick(OFF_LINES), vars);
    case 'blocked':
      return fill(pick(BLOCKED_LINES), vars);
    case 'foul':
      return defender ? fill(pick(FOUL_LINES), vars) : '';
    default:
      return defender && Math.random() < 0.22 ? fill(pick(WON_BACK_LINES), vars) : '';
  }
};

/**
 * One line for a card, a change or a knock.
 *
 * @param ev       - The event
 * @param teamName - Club it belongs to
 */
export const describeEvent = (ev: MatchEvent, teamName: string): string => {
  const name = ev.playerName || '';
  switch (ev.type) {
    case 'yellow': return `Yellow card for ${name} (${teamName}).`;
    case 'red': return `RED CARD. ${name} is sent off. ${teamName} are a man down.`;
    case 'sub': return `${teamName} change: ${name} on for ${ev.offName || 'a team-mate'}.`;
    case 'injury': return `${name} (${teamName}) is hurt and struggling to run it off.`;
    default: return '';
  }
};
