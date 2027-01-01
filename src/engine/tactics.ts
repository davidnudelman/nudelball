/**
 * tactics.ts — Team instructions and the tactics board.
 *
 * Two layers, after Soccer Management Simulator:
 *
 * 1. **Sliders** (`TacticPlan`): mentality, pressing, width, tempo and
 *    passing style. These generate every player's area and first-choice
 *    pass automatically (SMS called this "AUTO PST").
 * 2. **Board overrides**: any player can be given a hand-drawn area and a
 *    specific pass target. Overrides are sparse; untouched players keep
 *    following the sliders.
 *
 * All geometry is in metres on a 105 x 68 pitch in *own orientation*:
 * the team's own goal is at x = 0 and it attacks towards x = 105.
 */

import type { Player, Position, TacticId, TacticPlan, Team, Zone, Line } from '../types';
import { POS_ORDER, lineOf } from '../config';

/** Pitch length in metres (goal line to goal line). */
export const PITCH_LENGTH = 105;
/** Pitch width in metres (touchline to touchline). */
export const PITCH_WIDTH = 68;
/** Goal mouth width in metres. */
export const GOAL_WIDTH = 7.32;
/** Centre of the goal on the y axis. */
export const GOAL_Y = PITCH_WIDTH / 2;

/** Slider labels, used by the UI and tests. Index = slider step. */
export const MENTALITY_LABELS = ['Park the Bus', 'Defensive', 'Balanced', 'Attacking', 'All-Out Attack'] as const;
export const PRESSING_LABELS = ['Stand Off', 'Normal', 'Press High'] as const;
export const WIDTH_LABELS = ['Narrow', 'Normal', 'Wide'] as const;
export const TEMPO_LABELS = ['Patient', 'Normal', 'Fast'] as const;
export const PASSING_LABELS = ['Short', 'Mixed', 'Direct'] as const;

/** Number of steps on each slider. */
export const SLIDER_STEPS = { mentality: 5, pressing: 3, width: 3, tempo: 3, passing: 3 } as const;

/** Slider keys in display order. */
export type SliderKey = keyof typeof SLIDER_STEPS;
export const SLIDER_KEYS: readonly SliderKey[] = ['mentality', 'pressing', 'width', 'tempo', 'passing'] as const;

/** Neutral instructions. */
export const DEFAULT_PLAN: Readonly<TacticPlan> = { mentality: 2, pressing: 1, width: 1, tempo: 1, passing: 1 };

/**
 * One-click presets. The four legacy tactic ids map onto slider settings
 * so the quick buttons, the AI and the role system keep a shared language.
 */
export const PLAN_PRESETS: Readonly<Record<TacticId, Readonly<TacticPlan>>> = {
  attack: { mentality: 4, pressing: 2, width: 2, tempo: 2, passing: 1 },
  balanced: { mentality: 2, pressing: 1, width: 1, tempo: 1, passing: 1 },
  defensive: { mentality: 0, pressing: 0, width: 0, tempo: 0, passing: 1 },
  counter: { mentality: 1, pressing: 0, width: 1, tempo: 2, passing: 2 },
} as const;

/**
 * Copy a plan, dropping the board unless asked to keep it.
 *
 * @param plan      - Source plan
 * @param keepBoard - Keep per-player overrides
 */
export const clonePlan = (plan: Readonly<TacticPlan>, keepBoard = true): TacticPlan => {
  const copy: TacticPlan = {
    mentality: plan.mentality, pressing: plan.pressing, width: plan.width,
    tempo: plan.tempo, passing: plan.passing,
  };
  if (keepBoard && plan.board) {
    copy.board = {};
    for (const [slot, o] of Object.entries(plan.board)) {
      copy.board[Number(slot)] = { zone: o.zone ? { ...o.zone } : undefined, passTo: o.passTo };
    }
  }
  return copy;
};

/**
 * Classify a plan as one of the four legacy tactic ids. Used for labels
 * and for anything that still reasons about "attack vs counter".
 *
 * @param plan - The team instructions
 */
export const planToTacticId = (plan: Readonly<TacticPlan>): TacticId => {
  if (plan.mentality >= 3) return 'attack';
  if (plan.mentality <= 1 && plan.passing === 2 && plan.tempo >= 1) return 'counter';
  if (plan.mentality <= 1) return 'defensive';
  return 'balanced';
};

/**
 * Selected players in lineup order: keeper first, then each line in squad
 * order. Slot indices used by the board and the match engine come from
 * this ordering.
 *
 * @param team - The team whose selection to read
 */
export const lineupOrder = (team: Pick<Team, 'players'>): Player[] => {
  const starters = team.players.filter(p => p.selected);
  return POS_ORDER.flatMap(pos => starters.filter(p => (p.assignedPos || p.pos) === pos));
};

/** Base centre line (x) and reach of each outfield line, before mentality. */
const LINE_SHAPE: Readonly<Record<Exclude<Line, 'GK'>, { x: number; back: number; fwd: number; shift: number }>> = {
  DEF: { x: 23, back: 14, fwd: 16, shift: 7 },
  MID: { x: 46, back: 18, fwd: 22, shift: 7 },
  STR: { x: 72, back: 16, fwd: 27, shift: 3.5 },
};

/** Team width in metres for each width step. */
const TEAM_WIDTH: readonly number[] = [40, 52, 62];

/** The keeper's box. */
const GK_ZONE: Readonly<Zone> = { x1: 1.5, y1: GOAL_Y - 10, x2: 16, y2: GOAL_Y + 10 };

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/**
 * Keep a zone inside the pitch and at least a few metres in each direction.
 *
 * @param z - Any rectangle (corners in any order)
 */
export const normalizeZone = (z: Zone): Zone => {
  let x1 = clamp(Math.min(z.x1, z.x2), 0, PITCH_LENGTH);
  let x2 = clamp(Math.max(z.x1, z.x2), 0, PITCH_LENGTH);
  let y1 = clamp(Math.min(z.y1, z.y2), 0, PITCH_WIDTH);
  let y2 = clamp(Math.max(z.y1, z.y2), 0, PITCH_WIDTH);
  if (x2 - x1 < 6) { const c = (x1 + x2) / 2; x1 = clamp(c - 3, 0, PITCH_LENGTH - 6); x2 = x1 + 6; }
  if (y2 - y1 < 6) { const c = (y1 + y2) / 2; y1 = clamp(c - 3, 0, PITCH_WIDTH - 6); y2 = y1 + 6; }
  return { x1, y1, x2, y2 };
};

/**
 * Generate every slot's area from the lineup's positions and the sliders.
 *
 * @param positions - Assigned position of each lineup slot, in lineup order
 * @param plan      - Team instructions (only mentality and width matter here)
 * @returns One zone per slot
 */
export const autoZones = (positions: readonly Position[], plan: Readonly<TacticPlan>): Zone[] => {
  const mentalityStep = clamp(plan.mentality, 0, 4) - 2;
  const width = TEAM_WIDTH[clamp(plan.width, 0, 2)];
  /* Zones are laid out line by line. Inside a line the lineup order runs
     left, centre, right, so each player's lane matches his position. */
  const lines = positions.map(lineOf);
  const counts: Record<Line, number> = { GK: 0, DEF: 0, MID: 0, STR: 0 };
  for (const line of lines) counts[line]++;
  const seen: Record<Line, number> = { GK: 0, DEF: 0, MID: 0, STR: 0 };

  return lines.map((pos) => {
    if (pos === 'GK') return { ...GK_ZONE };
    const shape = LINE_SHAPE[pos];
    const n = counts[pos];
    const i = seen[pos]++;
    /* Forwards drop back less than they push on, so a deep block keeps an outlet. */
    const dropScale = pos === 'DEF' ? 1 : pos === 'MID' ? 0.7 : 0.5;
    const cx = shape.x + mentalityStep * shape.shift * (mentalityStep < 0 ? dropScale : 1);
    const lane = width / n;
    /* Lanes run across the team width; neighbours overlap by a few metres. */
    const cy = GOAL_Y - width / 2 + lane * (i + 0.5);
    const halfY = n === 1 ? 15 : lane / 2 + 5;
    /* Wide players in a line sit a touch deeper (DEF) or higher (STR). */
    const edge = n > 1 ? Math.abs((i / (n - 1)) * 2 - 1) : 0;
    const stagger = pos === 'DEF' ? edge * 3 : pos === 'STR' ? -edge * 3 : 0;
    return normalizeZone({
      x1: cx - shape.back + stagger, x2: cx + shape.fwd + stagger,
      y1: cy - halfY, y2: cy + halfY,
    });
  });
};

/** Centre point of a zone. */
export const zoneCentre = (z: Readonly<Zone>): { x: number; y: number } =>
  ({ x: (z.x1 + z.x2) / 2, y: (z.y1 + z.y2) / 2 });

/** Area of a zone in square metres. */
export const zoneArea = (z: Readonly<Zone>): number => (z.x2 - z.x1) * (z.y2 - z.y1);

/**
 * Generate each slot's first-choice pass: the nearest team-mate one line
 * further forward. Strikers get a free choice (null).
 *
 * @param positions - Assigned position per slot
 * @param zones     - Resolved zone per slot
 */
export const autoPasses = (positions: readonly Position[], zones: readonly Zone[]): Array<number | null> => {
  const next: Record<Line, Line | null> = { GK: 'DEF', DEF: 'MID', MID: 'STR', STR: null };
  const lines = positions.map(lineOf);
  return lines.map((pos, slot) => {
    let targetLine = next[pos];
    /* Fall forward through empty lines (e.g. a red-carded midfield). */
    while (targetLine && !lines.includes(targetLine)) targetLine = next[targetLine];
    if (!targetLine) return null;
    const from = zoneCentre(zones[slot]);
    let best: number | null = null;
    let bestD = Infinity;
    lines.forEach((p, i) => {
      if (p !== targetLine) return;
      const d = Math.abs(zoneCentre(zones[i]).y - from.y);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  });
};

/** Fully resolved board: one zone and one pass target per lineup slot. */
export interface ResolvedBoard {
  zones: Zone[];
  passTo: Array<number | null>;
}

/**
 * Combine the auto preset with any hand-made overrides.
 *
 * @param positions - Assigned position per lineup slot
 * @param plan      - Team instructions, possibly with a board
 */
export const resolveBoard = (positions: readonly Position[], plan: Readonly<TacticPlan>): ResolvedBoard => {
  const zones = autoZones(positions, plan);
  const board = plan.board ?? {};
  for (const [key, o] of Object.entries(board)) {
    const slot = Number(key);
    if (slot > 0 && slot < zones.length && o.zone) zones[slot] = normalizeZone(o.zone);
  }
  const passTo = autoPasses(positions, zones);
  for (const [key, o] of Object.entries(board)) {
    const slot = Number(key);
    if (slot < 0 || slot >= zones.length || o.passTo === undefined) continue;
    const target = o.passTo;
    passTo[slot] = target != null && target >= 0 && target < zones.length && target !== slot ? target : null;
  }
  return { zones, passTo };
};

/** True when the plan carries at least one hand-made override. */
export const hasBoardOverrides = (plan: Readonly<TacticPlan>): boolean =>
  !!plan.board && Object.values(plan.board).some(o => o.zone || o.passTo !== undefined);

/** A plain-language warning about the shape, shown under the board. */
export interface BoardWarning {
  /** i18n key */
  key: string;
  /** Slots involved, for highlighting */
  slots: number[];
}

/**
 * Sanity-check a resolved board and describe problems the match engine
 * will punish: holes at the back, stranded forwards, hopeful long passes.
 *
 * @param positions - Assigned position per slot
 * @param board     - Resolved zones and passes
 */
export const analyseBoard = (positions: readonly Position[], board: Readonly<ResolvedBoard>): BoardWarning[] => {
  const warnings: BoardWarning[] = [];
  const outfield = positions.map((_, i) => i).filter(i => positions[i] !== 'GK');

  /* 1. Uncovered channels in the defensive third. */
  const channels = [[0, 22.7], [22.7, 45.3], [45.3, 68]];
  const holes = channels.filter(([y1, y2]) => !outfield.some((i) => {
    const z = board.zones[i];
    return z.x1 <= 30 && z.y1 < y2 - 4 && z.y2 > y1 + 4;
  }));
  if (holes.length) warnings.push({ key: 'boardWarnGap', slots: [] });

  /* 2. Passes that are too long to complete reliably. */
  const long = outfield.filter((i) => {
    const target = board.passTo[i];
    if (target == null) return false;
    const a = zoneCentre(board.zones[i]);
    const b = zoneCentre(board.zones[target]);
    return Math.hypot(a.x - b.x, a.y - b.y) > 42;
  });
  if (long.length) warnings.push({ key: 'boardWarnLongPass', slots: long });

  /* 3. Nobody gets near the opposition box. */
  if (!outfield.some(i => board.zones[i].x2 >= 88)) warnings.push({ key: 'boardWarnNoBox', slots: [] });

  /* 4. Players asked to cover half the pitch will be shattered by the hour. */
  const huge = outfield.filter(i => zoneArea(board.zones[i]) > 2600);
  if (huge.length) warnings.push({ key: 'boardWarnHugeArea', slots: huge });

  /* 5. Forwards nobody is told to pass to. */
  const targeted = new Set(board.passTo.filter((t): t is number => t != null));
  const stranded = outfield.filter(i => positions[i] === 'ST' && !targeted.has(i));
  if (stranded.length && stranded.length === positions.filter(p => p === 'ST').length) {
    warnings.push({ key: 'boardWarnStranded', slots: stranded });
  }
  return warnings;
};

/**
 * Pick sliders for an AI club from the old tactic id, with a little
 * per-club variety so opponents do not all feel the same.
 *
 * @param tactic - Base style chosen by the AI
 * @param seed   - Any stable number for the club (e.g. team id)
 */
export const aiPlanFor = (tactic: TacticId, seed: number): TacticPlan => {
  const plan = clonePlan(PLAN_PRESETS[tactic], false);
  const quirk = Math.abs(seed) % 6;
  if (quirk === 1) plan.width = clamp(plan.width + 1, 0, 2);
  if (quirk === 2) plan.passing = clamp(plan.passing + 1, 0, 2);
  if (quirk === 3) plan.pressing = clamp(plan.pressing + 1, 0, 2);
  if (quirk === 4) plan.tempo = clamp(plan.tempo - 1, 0, 2);
  if (quirk === 5) plan.width = clamp(plan.width - 1, 0, 2);
  return plan;
};
