/**
 * sim.ts — The match engine.
 *
 * A match is simulated one minute at a time. In each minute one side may
 * build a *play*: a chain of real decisions (pass, dribble, shoot) made by
 * individual players standing in the areas the tactics gave them. Whether a
 * pass arrives depends on the passer, the receiver and the defenders close
 * to where the ball lands. Goals only come from shots.
 *
 * Because the engine is steppable, anything the manager does mid-match
 * (a substitution, a change of instructions) changes what happens next.
 * The same engine plays AI fixtures instantly via `playToEnd`.
 *
 * Geometry: every side thinks in its *own orientation* (own goal at x = 0,
 * attacking towards x = 105). `toAbs` converts to pitch coordinates, where
 * the home side attacks left-to-right.
 *
 * Tuning: constants in `TUNE` are calibrated by `tests/sim-balance.test.ts`
 * to roughly 2.7 goals a game with a modest home advantage.
 */

import type {
  Line,
  AttrKey, MatchEvent, MatchPlay, PitchPoint, Player, PlayerAttrs, PlaySegment,
  Position, TacticPlan, Team, TeamTalkEffect, Zone,
} from '../types';
import { ensureAttrs } from './attributes';
import {
  DEFAULT_PLAN, GOAL_WIDTH, GOAL_Y, PITCH_LENGTH, PITCH_WIDTH,
  clonePlan, lineupOrder, resolveBoard, zoneArea, zoneCentre,
} from './tactics';
import { FORM_OVR_PCT, MORALE_STRENGTH_PCT, ON_FIRE_BONUS, lineOf, perPosition, roleSpotBonus } from '../config';

/* ================================================================
   TUNING
   ================================================================ */

/** Calibrated constants. Change with the balance test open. */
export const TUNE = {
  /** Chance that a minute contains a play, per tempo step (averaged over both sides) */
  playChance: [0.7, 0.8, 0.9],
  /** Exponent on attribute duels: higher = quality matters more */
  duelPower: 2.3,
  /** Multiplier on every home player's effectiveness */
  homeAdvantage: 1.045,
  /** Base completion of an unpressured short pass */
  passBase: 0.96,
  /** Completion lost per metre beyond `passFreeDist` */
  passDistCost: 0.0035,
  passFreeDist: 12,
  /** How much defenders near the receiver / the passer threaten a pass */
  recvThreat: 0.09,
  passerThreat: 0.03,
  /** Extra difficulty for passes into the final third */
  finalThirdCost: 0.93,
  /** Chance to shoot by distance band: <11m, <17m, <24m, <33m */
  shoot: [0.9, 0.6, 0.3, 0.1],
  /** Metres defenders are caught upfield at the start of an opposition move */
  breakLag: 16,
  /** How much defenders around the shooter cut the chance down */
  shotCrowd: 0.55,
  /** Global scale on shot quality */
  shotScale: 1.62,
  /** How strongly passers prefer team-mates further up the pitch (per metre) */
  forwardPull: 0.08,
  /** Base chance to try a dribble instead of a pass */
  dribbleChance: 0.16,
  /** Energy lost per minute before modifiers */
  energyDrain: 0.3,
  /** Foul chance on a lost dribble, and card chances given a foul */
  foulChance: 0.2,
  yellowChance: 0.28,
  redChance: 0.004,
  /** Injury chance per challenge on the dribbler */
  injuryChance: 0.006,
  /** Share of in-match energy loss that carries over as lost stamina */
  staminaCarry: 0.42,
};

/** Maximum substitutions per side. */
export const MAX_SUBS = 3;

/* ================================================================
   STATE TYPES
   ================================================================ */

/** One player on the pitch (or sent off / replaced) for the duration of a match. */
export interface SimPlayer {
  /** Squad player this entry was built from */
  ref: Player;
  name: string;
  /** Position he is playing */
  pos: Position;
  /** Shirt number shown on the pitch */
  number: number;
  /** Attribute sheet (shared with the squad player, read-only here) */
  attrs: PlayerAttrs;
  /** Static multiplier: form, morale, out-of-position, difficulty, team talk */
  mult: number;
  /** 0-100, drains through the match */
  energy: number;
  /** Energy at the moment he came on */
  startEnergy: number;
  /** Area he covers, own orientation */
  zone: Zone;
  /** First-choice pass target (slot) or null */
  passTo: number | null;
  /** False once sent off */
  on: boolean;
  yellows: number;
  sentOff: boolean;
  /** Weeks out if he was hurt during the match (0 = fine) */
  injuredFor: number;
  /** Minute he entered (0 for starters) */
  cameOn: number;
  goals: number;
  assists: number;
  shots: number;
  passes: number;
  passesOk: number;
  tackles: number;
  saves: number;
}

/** Per-side running totals. */
export interface SideStats {
  possession: number;
  passes: number;
  passesOk: number;
  shots: number;
  onTarget: number;
  xg: number;
  tackles: number;
  fouls: number;
}

/** One team in a running match. */
export interface SimSide {
  team: Team;
  teamId: number;
  home: boolean;
  /** Managed by the engine's assistant (AI clubs) */
  ai: boolean;
  plan: TacticPlan;
  /** Eleven lineup slots; substitutions replace entries in place */
  players: SimPlayer[];
  /** Everyone who has appeared, for apps and stamina */
  appeared: SimPlayer[];
  subsUsed: number;
  /** Team-talk style modifiers */
  atkMult: number;
  defMult: number;
  cardMult: number;
  drainMult: number;
  /** Base multiplier applied to every player on this side */
  baseMult: number;
  stats: SideStats;
}

/** Phase of play. */
export type SimPhase = 'first' | 'half' | 'second' | 'full' | 'et1' | 'et2' | 'pens' | 'done';

/** A complete running match. */
export interface MatchSim {
  home: SimSide;
  away: SimSide;
  /** Last minute that has been played */
  minute: number;
  homeGoals: number;
  awayGoals: number;
  /** Shoot-out score, once taken */
  pens?: [number, number];
  /** Kick-by-kick record of the shoot-out */
  penKicks?: Array<{ home: boolean; name: string; scored: boolean }>;
  /** True for knockout ties (extra time and penalties if level) */
  knockout: boolean;
  /** True once extra time has been started */
  extraTime: boolean;
  plays: MatchPlay[];
  events: MatchEvent[];
  /** Ball position (absolute) after the last play */
  ball: PitchPoint;
  /** Seed of the last play, so idle positions stay stable between plays */
  seed: number;
  finished: boolean;
}

/** Per-side options when creating a match. */
export interface SideOptions {
  plan?: TacticPlan;
  /** Extra strength multiplier (difficulty) */
  mult?: number;
  /** Let the engine make substitutions and tactical changes */
  ai?: boolean;
  /** Pre-match team talk effect */
  talk?: TeamTalkEffect;
}

/** Options for `createMatch`. */
export interface CreateMatchOptions {
  home?: SideOptions;
  away?: SideOptions;
  knockout?: boolean;
  /** No home advantage (cup final) */
  neutral?: boolean;
}

/* ================================================================
   SMALL HELPERS
   ================================================================ */

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const dist = (a: PitchPoint, b: PitchPoint): number => Math.hypot(a.x - b.x, a.y - b.y);
const mirror = (p: PitchPoint): PitchPoint => ({ x: PITCH_LENGTH - p.x, y: PITCH_WIDTH - p.y });

/**
 * Convert a point from a side's own orientation to pitch coordinates.
 *
 * @param home - True for the home side (no change)
 * @param p    - Point in own orientation
 */
export const toAbs = (home: boolean, p: PitchPoint): PitchPoint => (home ? { x: p.x, y: p.y } : mirror(p));

/** Attributes boosted by attacking talks, and those boosted by defensive ones. */
const ATK_KEYS: ReadonlySet<AttrKey> = new Set<AttrKey>(['pas', 'cnt', 'sht', 'fin', 'hdg', 'spd']);
const DEF_KEYS: ReadonlySet<AttrKey> = new Set<AttrKey>(['tkl', 'kpr']);

/** How much tiredness costs: 100 energy = full strength, 0 = this fraction. */
const ENERGY_FLOOR = 0.6;

/**
 * A player's effective attribute right now.
 *
 * @param side - His side (for talk multipliers)
 * @param p    - The player
 * @param key  - Attribute to read
 */
export const eff = (side: SimSide, p: SimPlayer, key: AttrKey): number => {
  const energy = ENERGY_FLOOR + (1 - ENERGY_FLOOR) * (p.energy / 100);
  const talk = ATK_KEYS.has(key) ? side.atkMult : DEF_KEYS.has(key) ? side.defMult : 1;
  const hurt = p.injuredFor > 0 ? 0.55 : 1;
  return Math.max(1, p.attrs[key] * p.mult * side.baseMult * energy * talk * hurt);
};

/** Probability that A beats D in a duel of two effective attributes. */
const duel = (a: number, d: number): number => {
  const pa = Math.pow(Math.max(1, a), TUNE.duelPower);
  const pd = Math.pow(Math.max(1, d), TUNE.duelPower);
  return pa / (pa + pd);
};

/** Slots currently on the pitch. */
export const activeSlots = (side: SimSide): number[] =>
  side.players.map((_, i) => i).filter(i => side.players[i].on);

/* ================================================================
   SETUP
   ================================================================ */

const emptyStats = (): SideStats => ({
  possession: 0, passes: 0, passesOk: 0, shots: 0, onTarget: 0, xg: 0, tackles: 0, fouls: 0,
});

/** Out-of-position penalty on top of the attributes simply not fitting. */
const oopMult = (natural: Position, playing: Position): number => {
  if (natural === playing) return 1;
  if (natural === 'GK' || playing === 'GK') return 0.6;
  /* Another spot in his own line costs little; another line costs more. */
  return lineOf(natural) === lineOf(playing) ? 0.97 : 0.94;
};

const makeSimPlayer = (ref: Player, pos: Position, number: number, cameOn: number): SimPlayer => {
  ensureAttrs(ref);
  const form = 1 + (ref.form || 0) * FORM_OVR_PCT * 0.6;
  const fresh = (ref.benchStreak || 0) >= 3 ? 1.03 : 1;
  const fire = ref.onFire ? ON_FIRE_BONUS : 1;
  const stamina = ref.stamina ?? 100;
  return {
    ref, name: ref.name, pos, number,
    attrs: ref.attrs!,
    mult: form * fresh * fire * oopMult(ref.pos, pos) * (1 + roleSpotBonus(ref.role, pos)),
    energy: stamina, startEnergy: stamina,
    zone: { x1: 0, y1: 0, x2: 10, y2: 10 }, passTo: null,
    on: true, yellows: 0, sentOff: false, injuredFor: 0, cameOn,
    goals: 0, assists: 0, shots: 0, passes: 0, passesOk: 0, tackles: 0, saves: 0,
  };
};

/**
 * Re-resolve zones and pass targets for a side from its current plan.
 * Called at kick-off and whenever the plan changes.
 */
const applyBoard = (side: SimSide): void => {
  const positions = side.players.map(p => p.pos);
  const board = resolveBoard(positions, side.plan);
  side.players.forEach((p, i) => {
    p.zone = board.zones[i];
    p.passTo = board.passTo[i];
  });
};

const makeSide = (team: Team, home: boolean, opts: SideOptions | undefined, neutral: boolean): SimSide => {
  const starters = lineupOrder(team);
  let shirt = 2;
  const players = starters.map(p => {
    const pos = p.assignedPos || p.pos;
    return makeSimPlayer(p, pos, pos === 'GK' ? 1 : shirt++, 0);
  });
  const talk = opts?.talk ?? {};
  let baseMult = (opts?.mult ?? 1) * (1 + (team.morale ?? 0) * MORALE_STRENGTH_PCT);
  if (home && !neutral) baseMult *= TUNE.homeAdvantage;
  if (talk.morale) baseMult *= 1 + talk.morale * 0.003;
  if (talk.tacticBonus) baseMult *= 1 + talk.tacticBonus * 0.6;
  if (talk.homeBonus && home) baseMult *= 1 + talk.homeBonus * 0.6;
  if (talk.revengeMult) baseMult *= 1 + (talk.revengeMult - 1) * 0.6;
  const side: SimSide = {
    team, teamId: team.id, home,
    ai: opts?.ai ?? true,
    plan: clonePlan(opts?.plan ?? DEFAULT_PLAN),
    players, appeared: [...players], subsUsed: 0,
    atkMult: 1 + (talk.atkBonus ?? 0),
    defMult: 1 + (talk.defBonus ?? 0),
    cardMult: talk.yellowRisk ?? 1,
    drainMult: talk.staminaDrain ?? 1,
    baseMult,
    stats: emptyStats(),
  };
  if (talk.youngBoost) {
    for (const p of players) if ((p.ref.age || 25) <= 21) p.mult *= 1 + talk.youngBoost;
  }
  applyBoard(side);
  return side;
};

/**
 * Build a match from two teams' current selections.
 *
 * @param home - Home team (selected players are the lineup)
 * @param away - Away team
 * @param opts - Plans, difficulty, knockout rules
 */
export const createMatch = (home: Team, away: Team, opts: CreateMatchOptions = {}): MatchSim => ({
  home: makeSide(home, true, opts.home, !!opts.neutral),
  away: makeSide(away, false, opts.away, !!opts.neutral),
  minute: 0, homeGoals: 0, awayGoals: 0,
  knockout: !!opts.knockout, extraTime: false,
  plays: [], events: [],
  ball: { x: PITCH_LENGTH / 2, y: PITCH_WIDTH / 2 },
  seed: Math.random() * 1000,
  finished: false,
});

/* ================================================================
   POSITIONS AND PRESSURE
   ================================================================ */

/** How far each line follows the ball up and down the pitch. */
const FOLLOW_X: Readonly<Record<Position, number>> = perPosition({ GK: 0.06, DEF: 0.34, MID: 0.42, STR: 0.38 });
/** Extra metres a defender may leave his area by, per pressing step. */
const PRESS_MARGIN: readonly number[] = [0, 3, 7];

/**
 * Where a player stands, in his side's own orientation, given the ball.
 * He follows the ball but never leaves his area (plus a pressing margin
 * when defending).
 *
 * @param side      - His side
 * @param slot      - Lineup slot
 * @param ballOwn   - Ball position in this side's own orientation
 * @param seed      - Play seed, for a small stable wobble
 * @param defending - True when the other side has the ball
 * @param lag       - Metres the player is caught upfield (transition)
 */
export const pointOwn = (side: SimSide, slot: number, ballOwn: PitchPoint, seed: number, defending: boolean, lag = 0): PitchPoint => {
  const p = side.players[slot];
  const z = p.zone;
  const c = zoneCentre(z);
  const kx = FOLLOW_X[p.pos] * (defending ? 1.15 : 1);
  const ky = p.pos === 'GK' ? 0.08 : defending ? 0.38 : 0.22;
  const margin = defending && p.pos !== 'GK' ? PRESS_MARGIN[clamp(side.plan.pressing, 0, 2)] : 0;
  /* `lag` = metres a defender is still caught upfield just after his side lost the ball. */
  const x = c.x + (ballOwn.x - PITCH_LENGTH / 2) * kx + Math.sin(seed + slot * 1.7) * 1.3 + (p.pos === 'GK' ? 0 : lag);
  const y = c.y + (ballOwn.y - PITCH_WIDTH / 2) * ky + Math.cos(seed * 0.7 + slot * 2.3) * 1.6;
  return {
    /* Pressing lets a defender step up and across, never drop deeper than his area. */
    x: clamp(x, Math.max(1, z.x1), Math.min(PITCH_LENGTH - 1, z.x2 + margin)),
    y: clamp(y, Math.max(1, z.y1 - margin), Math.min(PITCH_WIDTH - 1, z.y2 + margin)),
  };
};

/**
 * Where a player stands in pitch coordinates. Used by the live view.
 *
 * @param sim       - The match
 * @param home      - Which side
 * @param slot      - Lineup slot
 * @param ball      - Ball position in pitch coordinates
 * @param seed      - Play seed
 * @param defending - True when the other side has the ball
 */
export const playerPoint = (sim: MatchSim, home: boolean, slot: number, ball: PitchPoint, seed: number, defending: boolean): PitchPoint => {
  const side = home ? sim.home : sim.away;
  return toAbs(home, pointOwn(side, slot, toAbs(home, ball), seed, defending));
};

/** Snapshot of the defending side's outfield positions, in attacker orientation. */
interface DefShape {
  pts: Array<{ slot: number; at: PitchPoint; tkl: number; weight: number }>;
  sigma: number;
}

const defShape = (def: SimSide, ballAtt: PitchPoint, seed: number, lag = 0): DefShape => {
  const ballDef = mirror(ballAtt);
  const mentality = clamp(def.plan.mentality, 0, 4);
  const pressing = clamp(def.plan.pressing, 0, 2);
  /* Standing off keeps the block tight; pressing high leaves room in behind. */
  const compact = COMPACTNESS[mentality] * [1.08, 1, 0.96][pressing];
  lag *= EXPOSURE[mentality] * [0.85, 1, 1.2][pressing];
  const pts = activeSlots(def)
    .filter(i => def.players[i].pos !== 'GK')
    .map((i) => {
      const p = def.players[i];
      return {
        slot: i,
        at: mirror(pointOwn(def, i, ballDef, seed, true, lag)),
        tkl: eff(def, p, 'tkl'),
        /* Defenders defend better than forwards tracking back, and tired legs cover less. */
        weight: LINE_DEFENDING[p.pos] * compact * (ENERGY_FLOOR + (1 - ENERGY_FLOOR) * (p.energy / 100)),
      };
    });
  return { pts, sigma: 7 };
};

/** How much each line contributes to defensive pressure. */
const LINE_DEFENDING: Readonly<Record<Position, number>> = perPosition({ GK: 0, DEF: 1.15, MID: 0.8, STR: 0.4 });

/** Bodies behind the ball: cautious sides defend tighter, adventurous ones looser. */
const COMPACTNESS: readonly number[] = [1.5, 1.25, 1, 0.9, 0.8];
/** How badly each mentality is caught out when the ball is lost. */
const EXPOSURE: readonly number[] = [0.45, 0.7, 1, 1.15, 1.32];

/** Defensive pressure at a point: how many defenders, how good, who is nearest. */
interface Pressure {
  amount: number;
  quality: number;
  nearest: number;
  nearestDist: number;
}

const pressureAt = (shape: DefShape, pt: PitchPoint): Pressure => {
  let amount = 0;
  let weighted = 0;
  let nearest = -1;
  let nearestDist = Infinity;
  for (const d of shape.pts) {
    const dd = dist(d.at, pt);
    const c = Math.exp(-dd / shape.sigma) * d.weight;
    amount += c;
    weighted += c * d.tkl;
    if (dd < nearestDist) { nearestDist = dd; nearest = d.slot; }
  }
  return { amount, quality: amount > 1e-6 ? weighted / amount : 1, nearest, nearestDist };
};

/* ================================================================
   POSSESSION
   ================================================================ */

/**
 * Midfield control: technical quality of the players whose areas reach the
 * middle of the pitch. Drives who gets the ball each minute.
 */
const control = (side: SimSide): number => {
  let total = 0;
  for (const i of activeSlots(side)) {
    const p = side.players[i];
    if (p.pos === 'GK') continue;
    const z = p.zone;
    const overlap = Math.max(0, Math.min(z.x2, 75) - Math.max(z.x1, 30)) / Math.max(1, z.x2 - z.x1);
    const quality = (eff(side, p, 'pas') + eff(side, p, 'cnt') + eff(side, p, 'wrk')) / 3;
    total += quality * (0.45 + 0.75 * overlap);
  }
  /* Cautious sides give the ball away on purpose; adventurous ones keep it. */
  /* Pressing wins the ball back more often; sitting off concedes it. */
  return total * [0.95, 1, 1.06][clamp(side.plan.pressing, 0, 2)];
};

/** Home side's share of possession this minute. */
const possessionShare = (sim: MatchSim): number => {
  const h = Math.pow(control(sim.home), 1.6);
  const a = Math.pow(control(sim.away), 1.6);
  return clamp(h / Math.max(1e-6, h + a), 0.25, 0.75);
};

/* ================================================================
   BUILDING A PLAY
   ================================================================ */

/** Preferred pass length (ideal, spread) per passing style. */
const PASS_STYLE: ReadonlyArray<readonly [number, number]> = [[13, 11], [19, 15], [30, 20]];
/** Longest chain per tempo step: patient sides recycle, fast sides go. */
const MAX_STEPS: readonly number[] = [9, 7, 6];

/** How quickly each tempo / passing style exploits a side caught upfield. */
const BREAK_TEMPO: readonly number[] = [0.5, 1, 1.4];
const BREAK_PASSING: readonly number[] = [0.8, 1, 1.25];

const goalDist = (own: PitchPoint): number => Math.hypot(PITCH_LENGTH - own.x, GOAL_Y - own.y);
const inBox = (own: PitchPoint): boolean => own.x >= 88.5 && Math.abs(own.y - GOAL_Y) <= 20.16;

const keeperOf = (side: SimSide): SimPlayer | null => {
  const gk = side.players.find(p => p.on && p.pos === 'GK');
  return gk ?? null;
};

/** Raw chance quality from distance and angle, before the shooter/keeper duel. */
const baseShotQuality = (own: PitchPoint): number => {
  const d = goalDist(own);
  const byDistance = Math.min(0.5, 0.5 * Math.exp(-(d - 6) / 8.5));
  const angle = 1 - Math.min(Math.abs(own.y - GOAL_Y), 22) / 40;
  return byDistance * angle;
};

/** Add a match event and return it. */
const pushEvent = (sim: MatchSim, ev: MatchEvent): MatchEvent => {
  sim.events.push(ev);
  return ev;
};

interface ShotContext {
  att: SimSide;
  def: SimSide;
  shooter: number;
  fromOwn: PitchPoint;
  pressure: number;
  header: boolean;
  setPiece?: 'penalty' | 'freekick';
}

/** Resolve a shot: quality, outcome, where the ball ends up. */
const takeShot = (sim: MatchSim, ctx: ShotContext, play: MatchPlay): void => {
  const { att, def, shooter, fromOwn } = ctx;
  const sp = att.players[shooter];
  const d = goalDist(fromOwn);
  const strike = ctx.header
    ? eff(att, sp, 'hdg')
    : d < 17 ? eff(att, sp, 'fin') * 0.8 + eff(att, sp, 'cnt') * 0.2
      : eff(att, sp, 'sht');
  const gk = keeperOf(def);
  const keeping = gk ? eff(def, gk, 'kpr') : 4;
  const matchup = clamp(2 * duel(strike, keeping), 0.25, 1.75);

  let xg: number;
  if (ctx.setPiece === 'penalty') {
    xg = clamp(0.76 * (0.75 + 0.5 * duel(eff(att, sp, 'fin'), keeping)), 0.55, 0.92);
  } else if (ctx.setPiece === 'freekick') {
    xg = clamp(0.075 * matchup, 0.02, 0.2);
  } else {
    const crowd = 1 - TUNE.shotCrowd * (1 - Math.exp(-ctx.pressure));
    xg = clamp(baseShotQuality(fromOwn) * matchup * crowd * (ctx.header ? 0.8 : 1) * TUNE.shotScale, 0.01, 0.85);
  }

  const home = att.home;
  const goalX = home ? PITCH_LENGTH : 0;
  const fromAbs = toAbs(home, fromOwn);
  const side = Math.random() < 0.5 ? -1 : 1;
  let outcome: MatchPlay['outcome'];
  let to: PitchPoint;
  if (Math.random() < xg) {
    outcome = 'goal';
    to = { x: goalX, y: GOAL_Y + side * rnd(0.4, GOAL_WIDTH / 2 - 0.4) };
  } else {
    const blockChance = ctx.setPiece === 'penalty' ? 0 : clamp(0.06 + 0.12 * ctx.pressure, 0, 0.45);
    const roll = Math.random();
    if (roll < blockChance) {
      outcome = 'blocked';
      to = {
        x: fromAbs.x + (goalX - fromAbs.x) * rnd(0.25, 0.45),
        y: fromAbs.y + (GOAL_Y - fromAbs.y) * rnd(0.25, 0.45),
      };
    } else if (roll < blockChance + (1 - blockChance) * 0.52) {
      outcome = 'saved';
      to = { x: home ? goalX - 1 : goalX + 1, y: GOAL_Y + side * rnd(0, GOAL_WIDTH / 2 - 0.2) };
      if (gk) gk.saves++;
    } else {
      outcome = 'off';
      to = { x: home ? PITCH_LENGTH + 2.5 : -2.5, y: GOAL_Y + side * rnd(GOAL_WIDTH / 2 + 0.8, GOAL_WIDTH / 2 + 7) };
    }
  }

  play.segments.push({ kind: 'shot', from: fromAbs, to, fromSlot: shooter, toSlot: null });
  play.outcome = outcome;
  play.shooterSlot = shooter;
  play.xg = Math.round(xg * 100) / 100;
  play.header = ctx.header || undefined;
  play.setPiece = ctx.setPiece;

  sp.shots++;
  att.stats.shots++;
  att.stats.xg += xg;
  if (outcome === 'goal' || outcome === 'saved') att.stats.onTarget++;
  if (outcome === 'goal') {
    sp.goals++;
    if (home) sim.homeGoals++; else sim.awayGoals++;
    const assist = play.assistSlot != null && play.assistSlot !== shooter ? att.players[play.assistSlot] : null;
    if (assist) assist.assists++; else play.assistSlot = undefined;
    pushEvent(sim, {
      type: 'goal', teamId: att.teamId, minute: play.minute,
      scorer: sp.name, assist: assist?.name,
    });
  } else if (play.assistSlot === shooter) {
    play.assistSlot = undefined;
  }
};

/** Book or dismiss a defender after a foul. Returns the card shown, if any. */
const maybeCard = (sim: MatchSim, def: SimSide, slot: number, minute: number): 'yellow' | 'red' | undefined => {
  const dp = def.players[slot];
  const temper = 0.7 + (dp.attrs.agr / 50) * 0.6;
  const roll = Math.random();
  const red = TUNE.redChance * temper;
  const yellow = TUNE.yellowChance * temper * def.cardMult;
  if (roll < red || (roll < red + yellow * 0.6 && dp.yellows >= 1)) {
    if (roll >= red) {
      dp.yellows++;
      pushEvent(sim, { type: 'yellow', teamId: def.teamId, minute, playerName: dp.name });
    }
    dp.sentOff = true;
    dp.on = false;
    pushEvent(sim, { type: 'red', teamId: def.teamId, minute, playerName: dp.name });
    return 'red';
  }
  if (roll < red + yellow) {
    dp.yellows++;
    pushEvent(sim, { type: 'yellow', teamId: def.teamId, minute, playerName: dp.name });
    return 'yellow';
  }
  return undefined;
};

/** Pick the on-pitch player with the best value of an attribute. */
const bestAt = (side: SimSide, key: AttrKey): number => {
  let best = -1;
  let bestV = -1;
  for (const i of activeSlots(side)) {
    if (side.players[i].pos === 'GK') continue;
    const v = eff(side, side.players[i], key);
    if (v > bestV) { bestV = v; best = i; }
  }
  return best;
};

/**
 * Build one play for the side in possession.
 *
 * @param sim    - The match
 * @param att    - Side with the ball
 * @param def    - Side without it
 * @param minute - Match minute of the play
 */
const buildPlay = (sim: MatchSim, att: SimSide, def: SimSide, minute: number): MatchPlay | null => {
  const active = activeSlots(att);
  if (active.length < 2) return null;
  const seed = Math.random() * 1000;
  const home = att.home;
  const plan = att.plan;
  const play: MatchPlay = { minute, teamId: att.teamId, home, segments: [], outcome: 'intercepted', seed };

  /* --- Where the move starts --- */
  let ball: PitchPoint;
  let carrier: number;
  const gkSlot = active.find(i => att.players[i].pos === 'GK');
  if (gkSlot != null && Math.random() < 0.14) {
    carrier = gkSlot;
    ball = { x: 8, y: GOAL_Y + rnd(-4, 4) };
  } else {
    /* Pressing wins the ball higher; a deep block wins it deeper. */
    const startX = clamp(rnd(16, 52) + 7 * (clamp(plan.pressing, 0, 2) - 1), 10, 62);
    const start = { x: startX, y: rnd(8, PITCH_WIDTH - 8) };
    let bestD = Infinity;
    carrier = active[0];
    for (const i of active) {
      if (att.players[i].pos === 'GK') continue;
      const d = dist(pointOwn(att, i, start, seed, false), start);
      if (d < bestD) { bestD = d; carrier = i; }
    }
    ball = pointOwn(att, carrier, start, seed, false);
  }

  const maxSteps = MAX_STEPS[clamp(plan.tempo, 0, 2)];
  const [idealLen, spreadLen] = PASS_STYLE[clamp(plan.passing, 0, 2)];
  const breakLag = TUNE.breakLag * BREAK_TEMPO[clamp(plan.tempo, 0, 2)] * BREAK_PASSING[clamp(plan.passing, 0, 2)];
  let lastPasser: number | undefined;
  let lastWasCross = false;

  for (let step = 0; step <= maxSteps; step++) {
    /* The side that just lost the ball needs a few seconds to get back into shape. */
    const shape = defShape(def, ball, seed, breakLag * Math.pow(0.55, step));
    const here = pressureAt(shape, ball);
    const cp = att.players[carrier];
    const d = goalDist(ball);

    /* --- Shoot? --- */
    if (cp.pos !== 'GK' && d < 33) {
      let pShoot = d < 11 ? TUNE.shoot[0] : d < 17 ? TUNE.shoot[1] : d < 24 ? TUNE.shoot[2] : TUNE.shoot[3];
      if (step === maxSteps) pShoot = Math.max(pShoot, 0.75);
      if (Math.random() < pShoot) {
        play.assistSlot = lastPasser;
        takeShot(sim, {
          att, def, shooter: carrier, fromOwn: ball, pressure: here.amount,
          header: lastWasCross && inBox(ball) && Math.random() < 0.6,
        }, play);
        return play;
      }
    }
    if (step === maxSteps) break;

    /* --- Dribble? --- */
    const canDribble = cp.pos !== 'GK' && ball.x > 30;
    const flair = (eff(att, cp, 'spd') + eff(att, cp, 'cnt')) / 2;
    const dribbleBias = TUNE.dribbleChance * (lineOf(cp.pos) === 'STR' ? 1.5 : lineOf(cp.pos) === 'MID' ? 1 : 0.5)
      * (here.amount < 0.35 ? 1.5 : 1);
    if (canDribble && Math.random() < dribbleBias) {
      const fromAbs = toAbs(home, ball);
      const advance = rnd(6, 14);
      const drift = (GOAL_Y - ball.y) * (ball.x > 80 ? rnd(0.2, 0.5) : rnd(-0.1, 0.2));
      const next = { x: clamp(ball.x + advance, 2, PITCH_LENGTH - 3), y: clamp(ball.y + drift, 3, PITCH_WIDTH - 3) };
      const there = pressureAt(shape, next);
      const contested = there.nearest >= 0 && there.nearestDist < 9;
      if (contested) {
        const dp = def.players[there.nearest];
        const stop = eff(def, dp, 'tkl') * (0.85 + 0.3 * (dp.attrs.agr / 50));
        if (Math.random() > duel(flair, stop)) {
          /* Tackled. Was it a foul? */
          const tackleAt = shape.pts.find(p => p.slot === there.nearest)!.at;
          play.segments.push({ kind: 'carry', from: fromAbs, to: toAbs(home, tackleAt), fromSlot: carrier, toSlot: null });
          play.defenderSlot = there.nearest;
          dp.tackles++;
          def.stats.tackles++;
          const foul = Math.random() < TUNE.foulChance * (0.6 + 0.8 * (dp.attrs.agr / 50));
          if (Math.random() < TUNE.injuryChance * (foul ? 2.5 : 1)) {
            cp.injuredFor = 1 + Math.floor(Math.random() * 5);
            play.injuredSlot = carrier;
            pushEvent(sim, { type: 'injury', teamId: att.teamId, minute, playerName: cp.name });
          }
          if (!foul) { play.outcome = 'tackled'; return play; }
          def.stats.fouls++;
          play.outcome = 'foul';
          play.card = maybeCard(sim, def, there.nearest, minute);
          /* Set pieces in dangerous areas become shots. */
          if (inBox(next)) {
            const taker = bestAt(att, 'fin');
            if (taker >= 0) {
              const spot = { x: PITCH_LENGTH - 11, y: GOAL_Y };
              takeShot(sim, { att, def, shooter: taker, fromOwn: spot, pressure: 0, header: false, setPiece: 'penalty' }, play);
            }
          } else if (goalDist(next) < 28 && Math.random() < 0.4) {
            const taker = bestAt(att, 'sht');
            if (taker >= 0) {
              takeShot(sim, { att, def, shooter: taker, fromOwn: next, pressure: 0, header: false, setPiece: 'freekick' }, play);
            }
          }
          return play;
        }
      }
      play.segments.push({ kind: 'carry', from: fromAbs, to: toAbs(home, next), fromSlot: carrier, toSlot: carrier });
      ball = next;
      lastWasCross = false;
      continue;
    }

    /* --- Pass: choose a receiver --- */
    let chosen = -1;
    let chosenPt: PitchPoint = ball;
    const preferred = cp.passTo != null && att.players[cp.passTo]?.on && cp.passTo !== carrier ? cp.passTo : -1;
    const options: Array<{ slot: number; pt: PitchPoint; w: number; press: Pressure }> = [];
    for (const i of active) {
      if (i === carrier) continue;
      const rp = att.players[i];
      if (rp.pos === 'GK' && (ball.x > 28 || cp.pos === 'GK')) continue;
      const pt = pointOwn(att, i, ball, seed, false);
      const len = dist(pt, ball);
      if (len < 4) continue;
      const gain = pt.x - ball.x;
      const press = pressureAt(shape, pt);
      const fit = Math.exp(-Math.pow((len - idealLen) / spreadLen, 2));
      const forward = clamp(1 + gain * TUNE.forwardPull, 0.2, 3.5);
      const open = 1 / (1 + press.amount * (plan.tempo === 0 ? 1.6 : plan.tempo === 2 ? 0.7 : 1.1));
      let w = fit * forward * open;
      if (i === preferred) w = w * 3.2 + 0.25;
      options.push({ slot: i, pt, w: w * w, press });
    }
    if (!options.length) break;
    const total = options.reduce((s, o) => s + o.w, 0);
    let roll = Math.random() * total;
    let opt = options[options.length - 1];
    for (const o of options) { roll -= o.w; if (roll <= 0) { opt = o; break; } }
    chosen = opt.slot;
    chosenPt = opt.pt;

    /* --- Does it get there? --- */
    const rp = att.players[chosen];
    const len = dist(chosenPt, ball);
    const quality = eff(att, cp, 'pas') * 0.65 + eff(att, rp, 'cnt') * 0.35;
    const win = duel(quality, opt.press.quality);
    /* Grows faster than linearly: threading a pass into a crowd is much harder than past one man. */
    const threat = Math.pow(opt.press.amount, 1.3) * TUNE.recvThreat
      + Math.min(1.5, here.amount) * TUNE.passerThreat;
    let pOk = (TUNE.passBase - TUNE.passDistCost * Math.max(0, len - TUNE.passFreeDist))
      * (1 - threat * 2 * (1 - win));
    if (chosenPt.x > 70) pOk *= TUNE.finalThirdCost;
    pOk = clamp(pOk, 0.05, 0.98);

    cp.passes++;
    att.stats.passes++;
    const fromAbs = toAbs(home, ball);
    if (Math.random() > pOk) {
      /* Cut out somewhere along the way by the nearest defender. */
      const t = rnd(0.5, 0.85);
      const cut = { x: ball.x + (chosenPt.x - ball.x) * t, y: ball.y + (chosenPt.y - ball.y) * t };
      const near = pressureAt(shape, cut);
      const end = near.nearest >= 0 && near.nearestDist < 10
        ? shape.pts.find(p => p.slot === near.nearest)!.at : cut;
      play.segments.push({ kind: 'pass', from: fromAbs, to: toAbs(home, end), fromSlot: carrier, toSlot: null });
      play.outcome = 'intercepted';
      if (near.nearest >= 0) { play.defenderSlot = near.nearest; def.players[near.nearest].tackles++; def.stats.tackles++; }
      return play;
    }
    cp.passesOk++;
    att.stats.passesOk++;
    play.segments.push({ kind: 'pass', from: fromAbs, to: toAbs(home, chosenPt), fromSlot: carrier, toSlot: chosen });
    lastWasCross = Math.abs(ball.y - GOAL_Y) > 17 && ball.x > 70 && inBox(chosenPt);
    lastPasser = carrier;
    carrier = chosen;
    ball = chosenPt;
  }

  /* Ran out of ideas: the move fizzles out. */
  if (!play.segments.length) return null;
  play.outcome = 'intercepted';
  return play;
};

/* ================================================================
   ENERGY
   ================================================================ */

const TEMPO_DRAIN: readonly number[] = [0.86, 1, 1.18];
const PRESS_DRAIN: readonly number[] = [0.9, 1, 1.2];

/** Drain one minute of energy from everyone on the pitch. */
const drainEnergy = (side: SimSide): void => {
  const teamRate = TUNE.energyDrain * TEMPO_DRAIN[clamp(side.plan.tempo, 0, 2)]
    * PRESS_DRAIN[clamp(side.plan.pressing, 0, 2)] * side.drainMult;
  for (const p of side.players) {
    if (!p.on) continue;
    if (p.pos === 'GK') { p.energy = Math.max(5, p.energy - teamRate * 0.25); continue; }
    const area = clamp(zoneArea(p.zone) / 1100, 0.8, 1.6);
    const engine = 1.3 - (p.attrs.wrk / 50) * 0.6;
    p.energy = Math.max(5, p.energy - teamRate * area * engine);
  }
};

/* ================================================================
   SUBSTITUTIONS AND PLAN CHANGES
   ================================================================ */

/**
 * Players who can still come on: fit, not suspended, not already used.
 *
 * @param side - The side
 */
export const benchOf = (side: SimSide): Player[] => {
  const used = new Set(side.appeared.map(p => p.ref));
  return side.team.players.filter(p => !used.has(p) && p.injuredFor <= 0 && p.suspendedFor <= 0);
};

/**
 * Replace the player in a slot with a bench player.
 *
 * @param sim     - The match
 * @param home    - Which side
 * @param slot    - Slot of the player coming off
 * @param incoming - Squad player coming on
 * @returns False when the change is not allowed
 */
export const substitute = (sim: MatchSim, home: boolean, slot: number, incoming: Player): boolean => {
  const side = home ? sim.home : sim.away;
  const out = side.players[slot];
  if (!out || !out.on || side.subsUsed >= MAX_SUBS || sim.finished) return false;
  if (!benchOf(side).includes(incoming)) return false;
  const fresh = makeSimPlayer(incoming, out.pos, out.number, sim.minute);
  /* Shirt numbers stay unique: bench players take the next free number. */
  fresh.number = 11 + side.appeared.length - 10;
  fresh.zone = out.zone;
  fresh.passTo = out.passTo;
  fresh.mult *= 1.04;
  side.players[slot] = fresh;
  side.appeared.push(fresh);
  side.subsUsed++;
  out.on = false;
  pushEvent(sim, { type: 'sub', teamId: side.teamId, minute: Math.max(1, sim.minute), playerName: fresh.name, offName: out.name });
  return true;
};

/**
 * Change a side's instructions mid-match.
 *
 * @param sim  - The match
 * @param home - Which side
 * @param plan - New instructions
 */
export const setPlan = (sim: MatchSim, home: boolean, plan: TacticPlan): void => {
  const side = home ? sim.home : sim.away;
  side.plan = clonePlan(plan);
  applyBoard(side);
};

/** The assistant: sensible changes for AI sides at set moments. */
const aiManage = (sim: MatchSim, side: SimSide): void => {
  const minute = sim.minute;
  if (![45, 60, 70, 80, 90, 105].includes(minute)) return;
  const mine = side.home ? sim.homeGoals : sim.awayGoals;
  const theirs = side.home ? sim.awayGoals : sim.homeGoals;

  /* Chase the game or shut it down. */
  if (minute >= 60) {
    const plan = clonePlan(side.plan);
    if (mine < theirs) plan.mentality = clamp(plan.mentality + 1, 0, 4);
    else if (mine > theirs && minute >= 70) plan.mentality = clamp(plan.mentality - 1, 0, 4);
    if (plan.mentality !== side.plan.mentality) { side.plan = plan; applyBoard(side); }
  }

  /* Swap out the most tired or injured outfielder for the best like-for-like option. */
  if (side.subsUsed >= MAX_SUBS) return;
  const bench = benchOf(side);
  if (!bench.length) return;
  const tired = activeSlots(side)
    .filter(i => side.players[i].pos !== 'GK')
    .sort((a, b) => {
      const pa = side.players[a]; const pb = side.players[b];
      return (pa.energy - (pa.injuredFor > 0 ? 100 : 0)) - (pb.energy - (pb.injuredFor > 0 ? 100 : 0));
    })[0];
  if (tired == null) return;
  const out = side.players[tired];
  if (out.energy > 58 && out.injuredFor <= 0) return;
  const candidate = bench
    .filter(p => p.pos === out.pos && (p.stamina ?? 100) >= 60)
    .sort((a, b) => b.skill - a.skill)[0];
  if (candidate && (out.injuredFor > 0 || candidate.skill >= out.ref.skill * 0.85)) {
    substitute(sim, side.home, tired, candidate);
  }
};

/* ================================================================
   RUNNING THE MATCH
   ================================================================ */

/** Last minute of the current period structure. */
export const endMinute = (sim: MatchSim): number => (sim.extraTime ? 120 : 90);

/**
 * Play the next minute.
 *
 * @param sim - The match
 * @returns The play that happened in that minute, or null for a quiet one
 */
export const advanceMinute = (sim: MatchSim): MatchPlay | null => {
  if (sim.finished || sim.minute >= endMinute(sim)) return null;
  sim.minute++;
  const minute = sim.minute;

  drainEnergy(sim.home);
  drainEnergy(sim.away);

  let play: MatchPlay | null = null;
  const tempo = (clamp(sim.home.plan.tempo, 0, 2) + clamp(sim.away.plan.tempo, 0, 2)) / 2;
  const chance = TUNE.playChance[Math.floor(tempo)] * (1 - (tempo % 1))
    + TUNE.playChance[Math.ceil(tempo)] * (tempo % 1);
  if (Math.random() < chance) {
    const homeHasIt = Math.random() < possessionShare(sim);
    const att = homeHasIt ? sim.home : sim.away;
    const def = homeHasIt ? sim.away : sim.home;
    play = buildPlay(sim, att, def, minute);
    if (play) {
      sim.plays.push(play);
      att.stats.possession += play.segments.length + 1;
      const last = play.segments[play.segments.length - 1];
      sim.ball = {
        x: clamp(last.to.x, 2, PITCH_LENGTH - 2),
        y: clamp(last.to.y, 2, PITCH_WIDTH - 2),
      };
      sim.seed = play.seed;
      if (play.outcome === 'goal') sim.ball = { x: PITCH_LENGTH / 2, y: PITCH_WIDTH / 2 };
    }
  }

  if (sim.home.ai) aiManage(sim, sim.home);
  if (sim.away.ai) aiManage(sim, sim.away);

  if (minute >= endMinute(sim)) {
    if (sim.knockout && sim.homeGoals === sim.awayGoals) {
      if (!sim.extraTime) sim.extraTime = true;
      else shootout(sim);
    }
    if (minute >= endMinute(sim)) sim.finished = true;
  }
  return play;
};

/** Penalty shoot-out: five each, then sudden death. */
const shootout = (sim: MatchSim): void => {
  const order = (side: SimSide): SimPlayer[] =>
    activeSlots(side).map(i => side.players[i])
      .sort((a, b) => (b.pos === 'GK' ? -1 : b.attrs.fin) - (a.pos === 'GK' ? -1 : a.attrs.fin));
  const takers = { h: order(sim.home), a: order(sim.away) };
  const kicks: NonNullable<MatchSim['penKicks']> = [];
  let h = 0;
  let a = 0;
  const kick = (side: SimSide, opp: SimSide, taker: SimPlayer): boolean => {
    const gk = keeperOf(opp);
    const p = clamp(0.76 * (0.75 + 0.5 * duel(eff(side, taker, 'fin'), gk ? eff(opp, gk, 'kpr') : 4)), 0.5, 0.93);
    const scored = Math.random() < p;
    kicks.push({ home: side.home, name: taker.name, scored });
    return scored;
  };
  for (let round = 0; round < 40; round++) {
    const th = takers.h[round % takers.h.length];
    const ta = takers.a[round % takers.a.length];
    /* Kicks each side still has in the first five, after this round's kick. */
    const left = Math.max(0, 4 - round);
    if (kick(sim.home, sim.away, th)) h++;
    if (round < 5 && (h > a + left + 1 || a > h + left)) break;
    if (kick(sim.away, sim.home, ta)) a++;
    if (round < 4 ? (h > a + left || a > h + left) : h !== a) break;
  }
  if (h === a) { if (Math.random() < 0.5) h++; else a++; }
  sim.pens = [h, a];
  sim.penKicks = kicks;
};

/**
 * Play through to a given minute (or the end).
 *
 * @param sim      - The match
 * @param toMinute - Stop after this minute
 * @returns Plays generated along the way
 */
export const advanceTo = (sim: MatchSim, toMinute: number): MatchPlay[] => {
  const plays: MatchPlay[] = [];
  while (!sim.finished && sim.minute < Math.min(toMinute, endMinute(sim))) {
    const play = advanceMinute(sim);
    if (play) plays.push(play);
  }
  return plays;
};

/**
 * Play the whole match, including extra time and penalties in a knockout.
 *
 * @param sim - The match
 */
export const playToEnd = (sim: MatchSim): MatchSim => {
  while (!sim.finished) advanceTo(sim, endMinute(sim));
  return sim;
};

/**
 * Which side won. Draws are possible in league matches only.
 *
 * @param sim - A finished match
 * @returns 'home', 'away' or 'draw'
 */
export const winnerOf = (sim: MatchSim): 'home' | 'away' | 'draw' => {
  if (sim.homeGoals !== sim.awayGoals) return sim.homeGoals > sim.awayGoals ? 'home' : 'away';
  if (sim.pens) return sim.pens[0] > sim.pens[1] ? 'home' : 'away';
  return 'draw';
};

/* ================================================================
   REPORTING
   ================================================================ */

/** Headline numbers for the stats strip. */
export interface MatchStats {
  homePossession: number;
  awayPossession: number;
  homeShots: number;
  awayShots: number;
  homeOnTarget: number;
  awayOnTarget: number;
  homeXg: number;
  awayXg: number;
  homePassPct: number;
  awayPassPct: number;
}

/**
 * Summarise the match so far.
 *
 * @param sim - The match
 */
export const computeStats = (sim: MatchSim): MatchStats => {
  const h = sim.home.stats;
  const a = sim.away.stats;
  const total = h.possession + a.possession;
  const homePossession = total > 0 ? Math.round((h.possession / total) * 100) : 50;
  const pct = (s: SideStats): number => (s.passes > 0 ? Math.round((s.passesOk / s.passes) * 100) : 0);
  return {
    homePossession, awayPossession: 100 - homePossession,
    homeShots: h.shots, awayShots: a.shots,
    homeOnTarget: h.onTarget, awayOnTarget: a.onTarget,
    homeXg: Math.round(h.xg * 100) / 100, awayXg: Math.round(a.xg * 100) / 100,
    homePassPct: pct(h), awayPassPct: pct(a),
  };
};

/**
 * How each line is marked: a starting point, what a clean sheet is worth,
 * what each goal conceded costs and what each save earns. Without this,
 * busy keepers outrank everyone and full backs never get noticed.
 */
const RATING_BY_LINE: Readonly<Record<Line, { base: number; cleanSheet: number; conceded: number; save: number }>> = {
  GK: { base: 6.2, cleanSheet: 0.7, conceded: 0.35, save: 0.2 },
  DEF: { base: 6.2, cleanSheet: 0.8, conceded: 0.15, save: 0 },
  MID: { base: 6.2, cleanSheet: 0.2, conceded: 0, save: 0 },
  STR: { base: 5.7, cleanSheet: 0, conceded: 0, save: 0 },
};

/** Wide players see less of the ball than the men inside them. */
const WIDE_BONUS = 0.3;
const WIDE: readonly Position[] = ['DL', 'DR', 'ML', 'MR'];

/**
 * A 1-10 match rating for a player, built from what he actually did and,
 * for keepers and defenders, what the other side scored.
 *
 * @param sim - The match
 * @param p   - A player who appeared in it
 */
export const ratingOf = (sim: MatchSim, p: SimPlayer): number => {
  const line = RATING_BY_LINE[lineOf(p.pos)];
  const conceded = sim.home.appeared.includes(p) ? sim.awayGoals : sim.homeGoals;
  const passPct = p.passes > 3 ? p.passesOk / p.passes : 0.7;
  const raw = line.base + (WIDE.includes(p.pos) ? WIDE_BONUS : 0)
    + p.goals * 1.1 + p.assists * 0.7 + p.tackles * 0.12 + p.saves * line.save
    + (passPct - 0.7) * 2 + Math.min(p.shots, 4) * 0.08
    + (conceded === 0 ? line.cleanSheet : -conceded * line.conceded)
    - (p.sentOff ? 2 : 0) - p.yellows * 0.3;
  return Math.round(clamp(raw, 3, 10) * 10) / 10;
};

/**
 * Stamina a player is left with after the match.
 *
 * @param p - The player
 */
export const staminaAfter = (p: SimPlayer): number =>
  Math.max(10, Math.round(p.startEnergy - (p.startEnergy - p.energy) * TUNE.staminaCarry));

export type { PlaySegment };
