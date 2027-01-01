/**
 * attributes.ts — Player attribute sheets.
 *
 * Every player carries ten attributes on the same 1-50 scale as the old
 * single `skill` number. `skill` is kept on the player as the derived
 * overall (a position-weighted average), so everything that only cares
 * about "how good is he" keeps working, while the match engine and the
 * squad screens can look at the detail.
 *
 * Design notes:
 * - The weights per position each sum to 1, so shifting every weighted
 *   attribute by n shifts the overall by exactly n (`adjustSkill`).
 * - Sheets are generated *from* a target overall, then nudged until the
 *   derived overall matches it, so division skill ranges stay meaningful.
 */

import { FEE_AVERAGE_SKILL, WAGE_AT_AVERAGE, WAGE_GROWTH_PER_SKILL } from '../config';
import type { AttrKey, Player, PlayerAttrs, PlayerRole, Position } from '../types';

/** All attribute keys in display order (SMS order, keeping last). */
export const ATTR_KEYS: readonly AttrKey[] = [
  'cnt', 'pas', 'wrk', 'spd', 'sht', 'hdg', 'fin', 'tkl', 'agr', 'kpr',
] as const;

/** Outfield attributes shown for non-keepers. */
export const OUTFIELD_ATTR_KEYS: readonly AttrKey[] = ATTR_KEYS.filter(k => k !== 'kpr');

/** Hard bounds for any single attribute. */
export const ATTR_MIN = 1;
export const ATTR_MAX = 50;

/**
 * How much each attribute contributes to the overall, by natural position.
 * Each row sums to 1.
 */
export const POSITION_WEIGHTS: Readonly<Record<Position, Readonly<Partial<Record<AttrKey, number>>>>> = {
  GK: { kpr: 0.74, cnt: 0.10, pas: 0.08, spd: 0.08 },
  DC: { tkl: 0.30, hdg: 0.20, agr: 0.12, wrk: 0.10, spd: 0.10, cnt: 0.10, pas: 0.08 },
  DL: { tkl: 0.26, spd: 0.20, wrk: 0.16, pas: 0.12, cnt: 0.10, hdg: 0.08, agr: 0.08 },
  DR: { tkl: 0.26, spd: 0.20, wrk: 0.16, pas: 0.12, cnt: 0.10, hdg: 0.08, agr: 0.08 },
  MC: { pas: 0.26, cnt: 0.20, wrk: 0.18, tkl: 0.12, sht: 0.10, spd: 0.08, fin: 0.06 },
  ML: { spd: 0.22, pas: 0.22, cnt: 0.20, wrk: 0.14, sht: 0.08, fin: 0.08, tkl: 0.06 },
  MR: { spd: 0.22, pas: 0.22, cnt: 0.20, wrk: 0.14, sht: 0.08, fin: 0.08, tkl: 0.06 },
  ST: { fin: 0.30, sht: 0.16, spd: 0.16, hdg: 0.14, cnt: 0.14, pas: 0.06, wrk: 0.04 },
} as const;

/** Small attribute biases that make roles visible on the sheet. */
const ROLE_BIAS: Readonly<Record<string, Readonly<Partial<Record<AttrKey, number>>>>> = {
  playmaker: { pas: 3, cnt: 2, tkl: -2 },
  targetMan: { hdg: 4, spd: -3, fin: 1 },
  ballWinner: { tkl: 3, agr: 3, pas: -2 },
  speedster: { spd: 5, hdg: -3 },
  creator: { cnt: 3, pas: 2, wrk: -2 },
  anchor: { wrk: 3, hdg: 2, spd: -2 },
} as const;

const clampAttr = (v: number): number => Math.max(ATTR_MIN, Math.min(ATTR_MAX, Math.round(v)));
const randInt = (a: number, b: number): number => Math.floor(Math.random() * (b - a + 1)) + a;

/**
 * Derived overall for a sheet at a given position (unrounded).
 *
 * @param attrs - The attribute sheet
 * @param pos   - Position whose weights apply
 */
export const overallExact = (attrs: PlayerAttrs, pos: Position): number => {
  const weights = POSITION_WEIGHTS[pos];
  return (Object.keys(weights) as AttrKey[])
    .reduce((sum, key) => sum + attrs[key] * (weights[key] ?? 0), 0);
};

/**
 * Derived overall, rounded and clamped to the 1-50 skill scale.
 *
 * @param attrs - The attribute sheet
 * @param pos   - Position whose weights apply
 */
export const overallFromAttrs = (attrs: PlayerAttrs, pos: Position): number =>
  clampAttr(overallExact(attrs, pos));

/**
 * Generate a sheet whose derived overall equals `targetSkill`.
 *
 * Key attributes for the position sit around the target; the rest sit
 * lower. Outfielders get a token keeping value and keepers get modest
 * outfield numbers, which is what makes playing out of position hurt.
 *
 * @param pos         - Natural position
 * @param targetSkill - Desired overall (1-50)
 * @param role        - Optional role used to bias the sheet
 */
export const generateAttrs = (pos: Position, targetSkill: number, role?: PlayerRole): PlayerAttrs => {
  const target = clampAttr(targetSkill);
  const weights = POSITION_WEIGHTS[pos];
  const attrs = {} as PlayerAttrs;

  for (const key of ATTR_KEYS) {
    const weight = weights[key] ?? 0;
    if (key === 'kpr' && pos !== 'GK') {
      attrs[key] = randInt(1, 6);
    } else if (weight >= 0.1) {
      attrs[key] = clampAttr(target + randInt(-4, 4));
    } else if (weight > 0) {
      attrs[key] = clampAttr(target + randInt(-7, 3));
    } else {
      /* Unweighted attributes trail the overall but still scale with it. */
      attrs[key] = clampAttr(target * (pos === 'GK' ? 0.45 : 0.72) + randInt(-5, 5));
    }
  }

  const bias = role ? ROLE_BIAS[role] : undefined;
  if (bias) {
    for (const [key, delta] of Object.entries(bias) as Array<[AttrKey, number]>) {
      if (key === 'kpr' && pos !== 'GK') continue;
      attrs[key] = clampAttr(attrs[key] + delta);
    }
  }

  fitToOverall(attrs, pos, target);
  return attrs;
};

/**
 * Nudge the weighted attributes until the derived overall equals `target`.
 * Mutates the sheet. Converges in a handful of passes because each pass
 * moves the heaviest attributes first.
 */
const fitToOverall = (attrs: PlayerAttrs, pos: Position, target: number): void => {
  const keys = (Object.keys(POSITION_WEIGHTS[pos]) as AttrKey[])
    .sort((a, b) => (POSITION_WEIGHTS[pos][b] ?? 0) - (POSITION_WEIGHTS[pos][a] ?? 0));
  for (let guard = 0; guard < 200; guard++) {
    const current = overallFromAttrs(attrs, pos);
    if (current === target) return;
    const dir = current < target ? 1 : -1;
    /* Move one attribute that still has room, cycling through the heaviest. */
    const key = keys.find((k, i) => (guard + i) % keys.length === 0 && attrs[k] + dir >= ATTR_MIN && attrs[k] + dir <= ATTR_MAX)
      ?? keys.find(k => attrs[k] + dir >= ATTR_MIN && attrs[k] + dir <= ATTR_MAX);
    if (!key) return;
    attrs[key] = clampAttr(attrs[key] + dir);
  }
};

/**
 * Make sure a player (or free agent) has an attribute sheet, generating
 * one from his `skill` if needed, and that `skill` matches the sheet.
 *
 * @param p - Anything player-shaped with pos and skill
 * @returns The same object, for chaining
 */
export const ensureAttrs = <T extends { pos: Position; skill: number; attrs?: PlayerAttrs; role?: PlayerRole }>(p: T): T => {
  if (!p.attrs) {
    p.attrs = generateAttrs(p.pos, p.skill, p.role);
  }
  p.skill = overallFromAttrs(p.attrs, p.pos);
  return p;
};

/**
 * Recalculate `skill` from the sheet. Call after changing any attribute.
 *
 * @param p - The player to refresh
 */
export const recalcSkill = (p: { pos: Position; skill: number; attrs?: PlayerAttrs }): void => {
  if (p.attrs) p.skill = overallFromAttrs(p.attrs, p.pos);
};

/**
 * Move a player's overall by `delta` points by shifting every attribute
 * that counts for his position. This is the drop-in replacement for the
 * old `p.skill += n`.
 *
 * @param p     - The player
 * @param delta - Whole points to add (negative to remove)
 */
export const adjustSkill = (p: Player, delta: number): void => {
  ensureAttrs(p);
  if (!delta) return;
  const attrs = p.attrs!;
  for (const key of Object.keys(POSITION_WEIGHTS[p.pos]) as AttrKey[]) {
    attrs[key] = clampAttr(attrs[key] + delta);
  }
  recalcSkill(p);
};

/** Attribute groups a training focus can target. */
export const TRAINING_ATTR_GROUPS: Readonly<Record<string, readonly AttrKey[]>> = {
  balanced: ['cnt', 'pas', 'wrk', 'spd', 'sht', 'hdg', 'fin', 'tkl'],
  fitness: ['wrk', 'spd'],
  development: ['cnt', 'pas', 'wrk', 'spd', 'sht', 'hdg', 'fin', 'tkl'],
  attacking: ['fin', 'sht', 'hdg', 'cnt'],
  defending: ['tkl', 'hdg', 'wrk', 'agr'],
  technical: ['pas', 'cnt', 'sht'],
} as const;

/**
 * Raise one attribute by a point, chosen from a group and weighted towards
 * what matters for the player's position. Keepers always train keeping
 * part of the time.
 *
 * @param p     - The player to improve
 * @param group - Candidate attributes (defaults to the balanced set)
 * @returns The attribute that improved, or null if everything is capped
 */
export const trainAttribute = (p: Player, group: readonly AttrKey[] = TRAINING_ATTR_GROUPS.balanced): AttrKey | null => {
  ensureAttrs(p);
  const attrs = p.attrs!;
  const weights = POSITION_WEIGHTS[p.pos];
  const pool: AttrKey[] = p.pos === 'GK' ? ['kpr', 'kpr', 'kpr', ...group] : [...group];
  const candidates = pool.filter(k => attrs[k] < ATTR_MAX);
  if (!candidates.length) return null;
  /* Position-relevant attributes are three times as likely to be picked. */
  const scored = candidates.map(k => ({ k, w: 1 + (weights[k] ?? 0) * 10 }));
  const total = scored.reduce((sum, c) => sum + c.w, 0);
  let roll = Math.random() * total;
  let chosen = scored[scored.length - 1].k;
  for (const c of scored) {
    roll -= c.w;
    if (roll <= 0) { chosen = c.k; break; }
  }
  attrs[chosen] = clampAttr(attrs[chosen] + 1);
  recalcSkill(p);
  return chosen;
};

/**
 * Lower one attribute by a point (ageing, fatigue). Physical attributes
 * go first for older players.
 *
 * @param p        - The player
 * @param physical - Prefer speed and work rate
 */
export const decayAttribute = (p: Player, physical = false): void => {
  ensureAttrs(p);
  const attrs = p.attrs!;
  const weighted = Object.keys(POSITION_WEIGHTS[p.pos]) as AttrKey[];
  const pool = physical ? [...weighted, 'spd', 'spd', 'wrk'] as AttrKey[] : weighted;
  const candidates = pool.filter(k => attrs[k] > ATTR_MIN);
  if (!candidates.length) return;
  const key = candidates[Math.floor(Math.random() * candidates.length)];
  attrs[key] = clampAttr(attrs[key] - 1);
  recalcSkill(p);
};

/**
 * Share of the full wage a player asks for at his age. Veterans accept
 * less, which gives a reason to keep an experienced player whose resale
 * value has gone.
 *
 * @param age - Player age (defaults to a peak-age player)
 */
export const wageAgeFactor = (age = 25): number =>
  age <= 30 ? 1 : age <= 32 ? 0.85 : age <= 34 ? 0.7 : 0.55;

/**
 * Weekly wage for a player, paid only by the manager's club.
 * Grows by a fixed percentage per skill point, the same shape as the
 * transfer fee, so a better squad costs clearly more to keep. Players
 * past thirty take a discount.
 *
 * @param p - Anything with a skill rating and, optionally, an age
 */
export const playerWage = (p: { skill: number; age?: number }): number =>
  Math.max(5, Math.round(
    WAGE_AT_AVERAGE * Math.pow(WAGE_GROWTH_PER_SKILL, p.skill - FEE_AVERAGE_SKILL) * wageAgeFactor(p.age),
  ));
