/**
 * tactics-board.ts — Team instructions on the squad screen.
 *
 * Two layers, both feeding the same `TacticPlan`:
 *
 *   1. Five sliders and four presets. Enough to manage a whole career.
 *   2. The board: every player's area drawn on a pitch, with an arrow
 *      to the team-mate he looks for first. Drag an area to move it,
 *      drag a corner to stretch it, click a second player to set the
 *      pass. Anything left alone follows the sliders.
 *
 * The board is drawn attacking left to right, the same way the match
 * is shown for the home side.
 *
 * @module ui/views/tactics-board
 */

import type { GameState, Position, Settings, TacticId, TacticPlan, Zone } from '../../types';
import {
  DEFAULT_PLAN, MENTALITY_LABELS, PASSING_LABELS, PITCH_LENGTH, PITCH_WIDTH, PLAN_PRESETS,
  PRESSING_LABELS, SLIDER_KEYS, TEMPO_LABELS, WIDTH_LABELS, analyseBoard, clonePlan,
  hasBoardOverrides, lineupOrder, normalizeZone, planToTacticId, resolveBoard, zoneCentre,
} from '../../engine/tactics';
import type { SliderKey } from '../../engine/tactics';
import { perPosition } from '../../config';
import { SFX } from '../../audio/sfx';
import { icon } from '../../assets/icons';
import { t } from '../../data/i18n';
import { escapeHtml } from '../components/templates';

const SLIDER_LABELS: Record<SliderKey, readonly string[]> = {
  mentality: MENTALITY_LABELS,
  pressing: PRESSING_LABELS,
  width: WIDTH_LABELS,
  tempo: TEMPO_LABELS,
  passing: PASSING_LABELS,
};
const PRESET_ORDER: readonly TacticId[] = ['defensive', 'balanced', 'attack', 'counter'];

/** Colour of each line on the board. */
const LINE_COLOUR: Readonly<Record<Position, string>> = perPosition({
  GK: '#f2d024', DEF: '#58a6ff', MID: '#3fb950', STR: '#f0883e',
});

/** Screen-only state: whether the board is open and who is selected. */
const ui = { open: false, selected: -1 };

/** What a drag is doing. */
interface Drag { slot: number; mode: 'move' | 'nw' | 'se'; startX: number; startY: number; zone: Zone; moved: boolean }
let drag: Drag | null = null;

/** The manager's plan, created on first use. */
const planOf = (G: GameState): TacticPlan => {
  if (!G.plan) G.plan = clonePlan(DEFAULT_PLAN);
  return G.plan;
};

/**
 * Forget hand-drawn areas and passes. Called when the formation
 * changes, because slots no longer mean the same players.
 *
 * @param G - Game state
 */
export const clearBoard = (G: GameState): void => {
  const plan = planOf(G);
  delete plan.board;
  ui.selected = -1;
};

/**
 * Render sliders, presets and (when open) the board into `#tactic-bar`.
 *
 * @param G        - Game state
 * @param settings - User settings
 * @param onChange - Called after every change (save and refresh power bars)
 */
export const renderTactics = (G: GameState, settings: Settings, onChange: () => void): void => {
  const el = document.getElementById('tactic-bar');
  if (!el || G.playerTeamId == null) return;
  const team = G.teams[G.playerTeamId];
  const plan = planOf(G);
  const tr = (key: string, vars?: Record<string, string | number>): string => t(settings, key, vars);

  const commit = (): void => {
    G.tactic = planToTacticId(plan);
    onChange();
    renderTactics(G, settings, onChange);
  };

  /* ---------- sliders ---------- */
  const sliders = SLIDER_KEYS.map((key) => {
    const steps = SLIDER_LABELS[key].length;
    const segs = Array.from({ length: steps }, (_, i) =>
      `<button class="tp-seg${plan[key] === i ? ' active' : ''}" data-key="${key}" data-val="${i}" ` +
      `aria-pressed="${plan[key] === i}" aria-label="${tr(`plan_${key}`)}: ${tr(`plan_${key}_${i}`)}" title="${tr(`plan_${key}_${i}`)}"></button>`).join('');
    return `<div class="tp-slider"><span class="tp-name">${tr(`plan_${key}`)}</span>` +
      `<span class="tp-segs steps-${steps}">${segs}</span>` +
      `<span class="tp-val">${tr(`plan_${key}_${plan[key]}`)}</span></div>`;
  }).join('');

  const active = (id: TacticId): boolean =>
    SLIDER_KEYS.every(key => plan[key] === PLAN_PRESETS[id][key]);
  const presets = PRESET_ORDER.map(id =>
    `<button class="tactic-btn${active(id) ? ' active' : ''}" data-preset="${id}">${tr(`preset_${id}`)}</button>`).join('');

  /* ---------- board ---------- */
  const lineup = lineupOrder(team);
  const positions = lineup.map(p => (p.assignedPos || p.pos) as Position);
  const ready = lineup.length === 11;
  let boardHtml = '';
  if (ui.open) {
    if (!ready) {
      boardHtml = `<div class="tb-note">${tr('boardNeedEleven')}</div>`;
    } else {
      const board = resolveBoard(positions, plan);
      if (ui.selected >= lineup.length) ui.selected = -1;
      /* The selected area is drawn last so it can always be grabbed. */
      const drawOrder = board.zones.map((_, slot) => slot).sort((a, b) => Number(a === ui.selected) - Number(b === ui.selected));
      const zones = drawOrder.map((slot) => {
        const z = board.zones[slot];
        const colour = LINE_COLOUR[positions[slot]];
        const sel = slot === ui.selected;
        const custom = !!plan.board?.[slot]?.zone;
        return `<rect class="tb-zone${sel ? ' sel' : ''}${custom ? ' custom' : ''}" data-slot="${slot}" data-mode="move" ` +
          `x="${z.x1}" y="${z.y1}" width="${z.x2 - z.x1}" height="${z.y2 - z.y1}" ` +
          `fill="${colour}" stroke="${colour}"/>` +
          (sel && slot > 0
            ? `<circle class="tb-handle" data-slot="${slot}" data-mode="nw" cx="${z.x1}" cy="${z.y1}" r="2"/>` +
              `<circle class="tb-handle" data-slot="${slot}" data-mode="se" cx="${z.x2}" cy="${z.y2}" r="2"/>`
            : '');
      }).join('');
      const arrows = board.passTo.map((target, slot) => {
        if (target == null) return '';
        const a = zoneCentre(board.zones[slot]);
        const b = zoneCentre(board.zones[target]);
        const custom = plan.board?.[slot]?.passTo !== undefined;
        return `<line class="tb-pass${custom ? ' custom' : ''}${slot === ui.selected ? ' sel' : ''}" ` +
          `x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" marker-end="url(#tb-arrow)"/>`;
      }).join('');
      const dots = board.zones.map((z, slot) => {
        const c = zoneCentre(z);
        const p = lineup[slot];
        const surname = p.name.split(' ').slice(-1)[0];
        return `<g class="tb-player${slot === ui.selected ? ' sel' : ''}" data-slot="${slot}" data-mode="pick">` +
          `<circle cx="${c.x}" cy="${c.y}" r="2.4" fill="${LINE_COLOUR[positions[slot]]}"/>` +
          `<text x="${c.x}" y="${c.y + 5.4}">${escapeHtml(surname.slice(0, 10))}</text></g>`;
      }).join('');
      const warnings = analyseBoard(positions, board)
        .map(w => `<li>${icon('warning', 12)} ${tr(w.key)}</li>`).join('');
      const selected = ui.selected >= 0 ? lineup[ui.selected] : null;
      const hint = selected
        ? tr('boardHintSelected', { name: selected.name })
        : tr('boardHint');

      boardHtml =
        `<div class="tb-wrap">` +
        `<svg class="tb-pitch" id="tb-pitch" viewBox="-2 -2 ${PITCH_LENGTH + 4} ${PITCH_WIDTH + 4}" role="img" aria-label="${tr('boardTitle')}">` +
        `<defs><marker id="tb-arrow" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="4" markerHeight="4" orient="auto">` +
        `<path d="M0 0 L6 3 L0 6 z" fill="currentColor"/></marker></defs>` +
        `<rect class="tb-grass" x="0" y="0" width="${PITCH_LENGTH}" height="${PITCH_WIDTH}"/>` +
        `<g class="tb-marks"><line x1="${PITCH_LENGTH / 2}" y1="0" x2="${PITCH_LENGTH / 2}" y2="${PITCH_WIDTH}"/>` +
        `<circle cx="${PITCH_LENGTH / 2}" cy="${PITCH_WIDTH / 2}" r="9.15"/>` +
        `<rect x="0" y="${PITCH_WIDTH / 2 - 20.15}" width="16.5" height="40.3"/>` +
        `<rect x="${PITCH_LENGTH - 16.5}" y="${PITCH_WIDTH / 2 - 20.15}" width="16.5" height="40.3"/></g>` +
        `<text class="tb-dir" x="${PITCH_LENGTH / 2}" y="${PITCH_WIDTH - 2}">${tr('boardAttack')} →</text>` +
        `${zones}${arrows}${dots}</svg>` +
        `<div class="tb-side"><div class="tb-hint">${hint}</div>` +
        `<div class="tb-actions">` +
        `<button class="btn btn-secondary btn-sm" data-board="reset-one"${ui.selected < 0 ? ' disabled' : ''}>${tr('boardResetPlayer')}</button>` +
        `<button class="btn btn-secondary btn-sm" data-board="reset-all"${hasBoardOverrides(plan) ? '' : ' disabled'}>${tr('boardResetAll')}</button>` +
        `</div>` +
        (warnings ? `<ul class="tb-warnings">${warnings}</ul>` : `<div class="tb-ok">${icon('check', 12)} ${tr('boardOk')}</div>`) +
        `</div></div>`;
    }
  }

  el.innerHTML =
    `<div class="tp-head"><span class="tactic-label"><span class="inline-icon">${icon('tactic', 14)}</span> ${tr('planTitle')}</span>` +
    `<span class="tp-presets">${presets}</span></div>` +
    `<div class="tp-sliders">${sliders}</div>` +
    `<button class="btn btn-secondary btn-sm tb-toggle" data-board="toggle" aria-expanded="${ui.open}">` +
    `${icon('tactic', 14)} ${tr(ui.open ? 'boardHide' : 'boardShow')}` +
    `${hasBoardOverrides(plan) ? ` <span class="badge">${tr('boardCustom')}</span>` : ''}</button>` +
    boardHtml;

  /* ---------- clicks ---------- */
  el.onclick = (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLElement>('button');
    if (!btn) return;
    const { key, val, preset, board: action } = btn.dataset;
    if (preset) {
      const next = clonePlan(PLAN_PRESETS[preset as TacticId], false);
      for (const k of SLIDER_KEYS) plan[k] = next[k];
      SFX.tactic();
      commit();
    } else if (key && val !== undefined) {
      plan[key as SliderKey] = Number(val);
      SFX.tactic();
      commit();
    } else if (action === 'toggle') {
      ui.open = !ui.open;
      renderTactics(G, settings, onChange);
    } else if (action === 'reset-one' && ui.selected >= 0) {
      if (plan.board) delete plan.board[ui.selected];
      commit();
    } else if (action === 'reset-all') {
      clearBoard(G);
      commit();
    }
  };

  /* ---------- dragging on the board ---------- */
  const svg = document.getElementById('tb-pitch') as SVGSVGElement | null;
  if (!svg || !ready) return;

  /** Pointer position in pitch metres. */
  const toPitch = (ev: PointerEvent): { x: number; y: number } => {
    const matrix = svg.getScreenCTM();
    if (!matrix) return { x: 0, y: 0 };
    const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(matrix.inverse());
    return { x: pt.x, y: pt.y };
  };
  const ensureSlot = (slot: number): NonNullable<TacticPlan['board']>[number] => {
    if (!plan.board) plan.board = {};
    if (!plan.board[slot]) plan.board[slot] = {};
    return plan.board[slot];
  };

  svg.onpointerdown = (ev) => {
    const target = (ev.target as Element).closest<SVGElement>('[data-slot]');
    if (!target) {
      if (ui.selected !== -1) { ui.selected = -1; renderTactics(G, settings, onChange); }
      return;
    }
    const slot = Number(target.dataset.slot);
    const mode = target.dataset.mode as 'move' | 'nw' | 'se' | 'pick';

    /* With one player selected, clicking another sets (or clears) the pass. */
    if (ui.selected >= 0 && slot !== ui.selected && mode === 'pick') {
      const entry = ensureSlot(ui.selected);
      entry.passTo = entry.passTo === slot ? undefined : slot;
      if (entry.passTo === undefined && !entry.zone) delete plan.board![ui.selected];
      SFX.click();
      commit();
      return;
    }
    if (slot !== ui.selected) {
      ui.selected = slot;
      renderTactics(G, settings, onChange);
      return;
    }
    if (mode === 'pick' || slot === 0) return; /* The keeper stays in his box. */

    const start = toPitch(ev);
    const zone = resolveBoard(positions, plan).zones[slot];
    drag = { slot, mode: mode as Drag['mode'], startX: start.x, startY: start.y, zone: { ...zone }, moved: false };
    svg.setPointerCapture(ev.pointerId);
    ev.preventDefault();
  };

  svg.onpointermove = (ev) => {
    if (!drag) return;
    const now = toPitch(ev);
    const dx = now.x - drag.startX;
    const dy = now.y - drag.startY;
    if (Math.abs(dx) + Math.abs(dy) > 0.8) drag.moved = true;
    const z = drag.zone;
    const next: Zone = drag.mode === 'move'
      ? { x1: z.x1 + dx, y1: z.y1 + dy, x2: z.x2 + dx, y2: z.y2 + dy }
      : drag.mode === 'nw'
        ? { x1: z.x1 + dx, y1: z.y1 + dy, x2: z.x2, y2: z.y2 }
        : { x1: z.x1, y1: z.y1, x2: z.x2 + dx, y2: z.y2 + dy };
    /* Moving keeps the size: stop at the touchline instead of squashing. */
    if (drag.mode === 'move') {
      const w = z.x2 - z.x1;
      const h = z.y2 - z.y1;
      next.x1 = Math.max(0, Math.min(PITCH_LENGTH - w, next.x1));
      next.y1 = Math.max(0, Math.min(PITCH_WIDTH - h, next.y1));
      next.x2 = next.x1 + w;
      next.y2 = next.y1 + h;
    }
    const fixed = normalizeZone(next);
    ensureSlot(drag.slot).zone = fixed;
    /* Update the rectangle in place so the drag stays smooth. */
    const rect = svg.querySelector<SVGRectElement>(`rect.tb-zone[data-slot="${drag.slot}"]`);
    if (rect) {
      rect.setAttribute('x', String(fixed.x1));
      rect.setAttribute('y', String(fixed.y1));
      rect.setAttribute('width', String(fixed.x2 - fixed.x1));
      rect.setAttribute('height', String(fixed.y2 - fixed.y1));
    }
  };

  const endDrag = (): void => {
    if (!drag) return;
    const moved = drag.moved;
    drag = null;
    if (moved) commit();
  };
  svg.onpointerup = endDrag;
  svg.onpointercancel = endDrag;
};
