/**
 * live-match.ts — The match day screen.
 *
 * Unlike the old replay, nothing here is decided in advance. The screen
 * owns a running `MatchSim` and asks it for one minute at a time, so a
 * substitution or a change of instructions made on minute 62 really does
 * change what happens on minute 63.
 *
 * Layout:
 *   - scoreboard with clock, speed, pause and skip
 *   - both elevens with live energy bars (click your own player to swap him)
 *   - a top-down canvas pitch with small players and a moving ball
 *   - instructions strip (the five sliders), commentary, stats, other scores
 *
 * @module ui/views/live-match
 */

import type { GameState, MatchPlay, PitchPoint, Player, Settings, TacticId, TacticPlan, Team } from '../../types';
import {
  MAX_SUBS, advanceMinute, advanceTo, benchOf, computeStats, endMinute, playerPoint,
  playToEnd, ratingOf, setPlan, substitute, winnerOf,
} from '../../engine/sim';
import type { MatchSim, SimPlayer, SimSide } from '../../engine/sim';
import {
  GOAL_WIDTH, MENTALITY_LABELS, PASSING_LABELS, PITCH_LENGTH, PITCH_WIDTH, PLAN_PRESETS,
  PRESSING_LABELS, SLIDER_KEYS, TEMPO_LABELS, WIDTH_LABELS, clonePlan,
} from '../../engine/tactics';
import type { SliderKey } from '../../engine/tactics';
import { lineOf } from '../../config';
import { manOfTheMatch } from '../../engine/ratings';
import { SFX } from '../../audio/sfx';
import { icon } from '../../assets/icons';
import { rollMatchArt } from '../art';
import { t } from '../../data/i18n';
import { describePlay, describeEvent } from '../../data/commentary';
import { hexToRgb, teamLogo } from '../../utils/helpers';
import { escapeHtml } from '../components/templates';

/* ================================================================
   PUBLIC TYPES
   ================================================================ */

/** Another match in the same round, shown on the live scores ticker. */
export interface OtherResult {
  home: Team;
  away: Team;
  /** Goal minutes, in order */
  goals: Array<{ minute: number; home: boolean }>;
}

/** Everything the screen needs to run a match. */
export interface LiveMatchOptions {
  sim: MatchSim;
  G: GameState;
  settings: Settings;
  /** Competition line above the scoreboard, e.g. "Division 2 · Week 5" */
  title: string;
  /** Other matches kicking off at the same time */
  others: OtherResult[];
  /** Called once at the final whistle, before the report is shown */
  onFullTime: (sim: MatchSim) => void;
  /** Called when the manager leaves the report */
  onContinue: () => void;
}

/* ================================================================
   CONSTANTS
   ================================================================ */

/** Real milliseconds one match minute lasts at 1x. */
const MINUTE_MS = 620;
/** Shortest time a single pass may be drawn in, at 1x. */
const MIN_SEGMENT_MS = 230;
/** Metres of run-off drawn around the pitch. */
const MARGIN = 4;
/** Slider labels, in the order of `SLIDER_KEYS`. */
const SLIDER_LABELS: Record<SliderKey, readonly string[]> = {
  mentality: MENTALITY_LABELS,
  pressing: PRESSING_LABELS,
  width: WIDTH_LABELS,
  tempo: TEMPO_LABELS,
  passing: PASSING_LABELS,
};
/** Presets offered as one-click buttons. */
const PRESET_ORDER: readonly TacticId[] = ['defensive', 'balanced', 'attack', 'counter'];

/* ================================================================
   SMALL HELPERS
   ================================================================ */

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const ease = (k: number): number => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

/** True when a hex colour is light enough to need dark trim. */
const isLight = (hex: string): boolean => {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150;
};

const colourGap = (a: string, b: string): number => {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
};

/** Shirt and trim colours for one side. */
interface Kit { shirt: string; trim: string }

/**
 * Pick kits so the two sides never look alike. The away side changes
 * to its second colour, then to white, when it clashes with the hosts
 * (or with the grass).
 *
 * @param home - Home club
 * @param away - Away club
 */
export const pickKits = (home: Team, away: Team): { home: Kit; away: Kit } => {
  const grass = '#2f8f3f';
  const homeShirt = colourGap(home.c1, grass) > 70 ? home.c1 : home.c2;
  const candidates = [away.c1, away.c2, '#f4f4f4', '#151515'];
  const awayShirt = candidates.find(c => colourGap(c, homeShirt) > 120 && colourGap(c, grass) > 70) ?? '#f4f4f4';
  const trim = (shirt: string, alt: string): string =>
    (colourGap(shirt, alt) > 90 ? alt : isLight(shirt) ? '#151515' : '#ffffff');
  return {
    home: { shirt: homeShirt, trim: trim(homeShirt, homeShirt === home.c1 ? home.c2 : home.c1) },
    away: { shirt: awayShirt, trim: trim(awayShirt, awayShirt === away.c1 ? away.c2 : away.c1) },
  };
};

/** Short display name: surname only when the full name is long. */
const shortName = (name: string): string => {
  if (name.length <= 13) return name;
  const parts = name.split(' ');
  return parts.length > 1 ? `${parts[0][0]}. ${parts.slice(1).join(' ')}` : name;
};

/* ================================================================
   THE SCREEN
   ================================================================ */

/** A drawn player: where he is and where he is heading (metres). */
interface Actor { x: number; y: number; tx: number; ty: number; visible: boolean }

/**
 * Show the match screen and run the match to the final whistle.
 *
 * @param opts - The match and its surroundings
 */
export const runLiveMatch = (opts: LiveMatchOptions): void => {
  const { sim, G, settings } = opts;
  const root = document.getElementById('match-sim');
  if (!root) {
    /* No screen to draw on (tests, odd states): just play it out. */
    playToEnd(sim);
    opts.onFullTime(sim);
    opts.onContinue();
    return;
  }

  rollMatchArt();

  const humanHome: boolean | null =
    sim.home.teamId === G.playerTeamId ? true : sim.away.teamId === G.playerTeamId ? false : null;
  const humanSide: SimSide | null = humanHome === null ? null : humanHome ? sim.home : sim.away;
  const kits = pickKits(sim.home.team, sim.away.team);
  const tr = (key: string, vars?: Record<string, string | number>): string => t(settings, key, vars);

  /* ---------------- state ---------------- */
  let speed: number = settings.matchSpeed || 1;
  let paused = false;
  let pausedByDialog = false;
  let stopped = false;
  let shownHome = 0;
  let shownAway = 0;
  let eventsShown = 0;
  let raf = 0;
  /** The minute currently being drawn. */
  let current: { play: MatchPlay | null; start: number; duration: number; segment: number; done: boolean } | null = null;
  /** Fading pass lines: absolute metres plus birth time. */
  const trails: Array<{ from: PitchPoint; to: PitchPoint; born: number; shot: boolean; home: boolean }> = [];
  const ball = { x: PITCH_LENGTH / 2, y: PITCH_WIDTH / 2, lift: 0 };
  let carrier: { home: boolean; slot: number } | null = null;
  let banner: { text: string; until: number; home: boolean } | null = null;

  const makeActors = (home: boolean): Actor[] =>
    Array.from({ length: 11 }, (_, slot) => {
      const p = playerPoint(sim, home, slot, sim.ball, 1, false);
      return { x: p.x, y: p.y, tx: p.x, ty: p.y, visible: true };
    });
  const actors = { home: makeActors(true), away: makeActors(false) };

  /* ---------------- markup ---------------- */
  document.body.classList.add('match-active');
  const sideHead = (side: SimSide): string =>
    `<div class="lm-team ${side.home ? 'home' : 'away'}">${teamLogo(side.team, 'lm-logo')}` +
    `<span class="lm-team-name">${escapeHtml(side.team.name)}</span></div>`;

  root.innerHTML =
    `<div class="lm" id="lm">` +
      `<div class="lm-top">` +
        `<div class="lm-comp">${escapeHtml(opts.title)}</div>` +
        `<div class="lm-score-row">${sideHead(sim.home)}` +
          `<div class="lm-score"><span id="lm-h">0</span><span class="lm-dash">:</span><span id="lm-a">0</span></div>` +
          `${sideHead(sim.away)}</div>` +
        `<div class="lm-clock-row"><span class="lm-clock" id="lm-clock">0'</span>` +
          `<div class="lm-progress"><div class="lm-progress-fill" id="lm-progress"></div></div>` +
          `<span class="lm-phase" id="lm-phase">${tr('lmKickOff')}</span></div>` +
        `<div class="lm-controls">` +
          `<button class="btn lm-btn" id="lm-pause" aria-pressed="false">${tr('lmPause')}</button>` +
          `<div class="lm-speed" role="group" aria-label="${tr('matchSpeed')}">` +
            [1, 2, 4].map(s => `<button class="lm-btn lm-speed-btn" data-speed="${s}">${s}x</button>`).join('') +
          `</div>` +
          `<button class="btn lm-btn" id="lm-skip">${tr('lmSkip')}</button>` +
        `</div>` +
      `</div>` +
      `<div class="lm-main">` +
        `<div class="lm-xi home" id="lm-xi-home"></div>` +
        `<div class="lm-pitch-wrap"><canvas class="lm-pitch" id="lm-canvas" aria-label="${tr('lmPitch')}"></canvas>` +
          `<div class="lm-overlay" id="lm-overlay" hidden></div></div>` +
        `<div class="lm-xi away" id="lm-xi-away"></div>` +
      `</div>` +
      `<div class="lm-bottom">` +
        `<div class="lm-panel lm-tactics" id="lm-tactics"></div>` +
        `<div class="lm-panel lm-feed-panel"><div class="lm-panel-title">${tr('lmCommentary')}</div><div class="lm-feed" id="lm-feed" aria-live="polite"></div></div>` +
        `<div class="lm-panel lm-side-panel"><div class="lm-panel-title">${tr('lmStats')}</div><div id="lm-stats"></div>` +
          `<div class="lm-panel-title lm-others-title">${tr('lmOtherScores')}</div><div class="lm-others" id="lm-others"></div></div>` +
      `</div>` +
    `</div>`;

  const $ = (id: string): HTMLElement => document.getElementById(id)!;
  const canvas = $('lm-canvas') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d');
  const overlay = $('lm-overlay');

  /* ---------------- canvas geometry ---------------- */
  let scale = 6;
  const px = (m: number): number => (m + MARGIN) * scale;
  const resize = (): void => {
    const width = canvas.parentElement?.clientWidth || 640;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    scale = width / (PITCH_LENGTH + MARGIN * 2);
    const height = (PITCH_WIDTH + MARGIN * 2) * scale;
    canvas.style.height = `${height}px`;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  /* ---------------- drawing ---------------- */
  const drawPitch = (c: CanvasRenderingContext2D): void => {
    const L = PITCH_LENGTH;
    const W = PITCH_WIDTH;
    c.fillStyle = '#1f6b30';
    c.fillRect(0, 0, px(L + MARGIN), px(W + MARGIN));
    /* Mown stripes */
    for (let i = 0; i < 12; i++) {
      c.fillStyle = i % 2 ? '#2f8f3f' : '#2a8439';
      c.fillRect(px(i * L / 12), px(0), (L / 12) * scale + 1, W * scale);
    }
    c.strokeStyle = 'rgba(255,255,255,0.78)';
    c.lineWidth = Math.max(1, scale * 0.18);
    c.strokeRect(px(0), px(0), L * scale, W * scale);
    c.beginPath();
    c.moveTo(px(L / 2), px(0));
    c.lineTo(px(L / 2), px(W));
    c.stroke();
    c.beginPath();
    c.arc(px(L / 2), px(W / 2), 9.15 * scale, 0, Math.PI * 2);
    c.stroke();
    const box = (depth: number, height: number): void => {
      c.strokeRect(px(0), px(W / 2 - height / 2), depth * scale, height * scale);
      c.strokeRect(px(L - depth), px(W / 2 - height / 2), depth * scale, height * scale);
    };
    box(16.5, 40.3);
    box(5.5, 18.3);
    /* Goals */
    c.fillStyle = 'rgba(255,255,255,0.9)';
    c.fillRect(px(-1.8), px(W / 2 - GOAL_WIDTH / 2), 1.8 * scale, GOAL_WIDTH * scale);
    c.fillRect(px(L), px(W / 2 - GOAL_WIDTH / 2), 1.8 * scale, GOAL_WIDTH * scale);
    c.fillStyle = 'rgba(255,255,255,0.78)';
    for (const sx of [11, L / 2, L - 11]) {
      c.beginPath();
      c.arc(px(sx), px(W / 2), Math.max(1.2, scale * 0.3), 0, Math.PI * 2);
      c.fill();
    }
  };

  /** One small footballer, seen from above: shadow, shirt, head. */
  const drawPlayer = (c: CanvasRenderingContext2D, a: Actor, kit: Kit, sp: SimPlayer, isCarrier: boolean, mine: boolean): void => {
    const x = px(a.x);
    const y = px(a.y);
    const r = Math.max(4, scale * 1.15);
    c.fillStyle = 'rgba(0,0,0,0.28)';
    c.beginPath();
    c.ellipse(x + r * 0.25, y + r * 0.75, r * 0.95, r * 0.5, 0, 0, Math.PI * 2);
    c.fill();
    if (isCarrier) {
      c.strokeStyle = 'rgba(255,255,255,0.9)';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(x, y, r * 1.55, 0, Math.PI * 2);
      c.stroke();
    }
    /* Shirt: keepers wear their own colour. */
    c.fillStyle = sp.pos === 'GK' ? (mine ? '#f2d024' : '#ff7ad1') : kit.shirt;
    c.strokeStyle = sp.pos === 'GK' ? '#151515' : kit.trim;
    c.lineWidth = Math.max(1, r * 0.3);
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    /* Head */
    c.fillStyle = '#2b1d14';
    c.beginPath();
    c.arc(x, y - r * 0.15, r * 0.48, 0, Math.PI * 2);
    c.fill();
    /* Tired legs show: a red tick under an exhausted player. */
    if (sp.energy < 35) {
      c.fillStyle = '#f85149';
      c.fillRect(x - r * 0.6, y + r * 1.35, r * 1.2, Math.max(1.5, r * 0.25));
    }
    if (isCarrier) {
      c.font = `600 ${Math.max(9, scale * 1.6)}px system-ui, sans-serif`;
      c.textAlign = 'center';
      c.lineWidth = 3;
      c.strokeStyle = 'rgba(0,0,0,0.65)';
      c.strokeText(shortName(sp.name), x, y - r * 2.1);
      c.fillStyle = '#ffffff';
      c.fillText(shortName(sp.name), x, y - r * 2.1);
    }
  };

  const draw = (now: number): void => {
    if (!ctx) return;
    drawPitch(ctx);

    /* Pass lines fade over a second and a half. */
    for (let i = trails.length - 1; i >= 0; i--) {
      const tr0 = trails[i];
      const age = (now - tr0.born) / 1500;
      if (age >= 1) { trails.splice(i, 1); continue; }
      ctx.strokeStyle = tr0.shot ? `rgba(255,236,150,${0.85 * (1 - age)})` : `rgba(255,255,255,${0.42 * (1 - age)})`;
      ctx.lineWidth = tr0.shot ? 2.2 : 1.4;
      ctx.setLineDash(tr0.shot ? [] : [4, 4]);
      ctx.beginPath();
      ctx.moveTo(px(tr0.from.x), px(tr0.from.y));
      ctx.lineTo(px(tr0.to.x), px(tr0.to.y));
      ctx.stroke();
    }
    ctx.setLineDash([]);

    /* Players, furthest up the screen first so nearer ones overlap. */
    const all = [
      ...actors.home.map((a, slot) => ({ a, slot, home: true })),
      ...actors.away.map((a, slot) => ({ a, slot, home: false })),
    ].filter(e => e.a.visible).sort((p, q) => p.a.y - q.a.y);
    for (const e of all) {
      const side = e.home ? sim.home : sim.away;
      drawPlayer(ctx, e.a, e.home ? kits.home : kits.away, side.players[e.slot],
        !!carrier && carrier.home === e.home && carrier.slot === e.slot, humanHome === e.home);
    }

    /* Ball with a small shadow; `lift` raises it on long balls and shots. */
    const bx = px(ball.x);
    const by = px(ball.y);
    const br = Math.max(2.4, scale * 0.55);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(bx + 1, by + 1 + ball.lift * scale * 0.5, br, br * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#151515';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(bx, by - ball.lift * scale, br * (1 + ball.lift * 0.12), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (banner && now < banner.until) {
      const k = Math.min(1, (banner.until - now) / 400);
      ctx.globalAlpha = k;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, px(PITCH_WIDTH / 2) - scale * 7, px(PITCH_LENGTH + MARGIN), scale * 14);
      ctx.font = `800 ${scale * 8}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffe27a';
      ctx.fillText(banner.text, px(PITCH_LENGTH / 2), px(PITCH_WIDTH / 2) + scale * 2.8);
      ctx.globalAlpha = 1;
    }
  };

  /* ---------------- side panels ---------------- */
  const energyClass = (e: number): string => (e >= 65 ? 'good' : e >= 40 ? 'warn' : 'low');

  const renderXI = (side: SimSide): void => {
    const el = $(side.home ? 'lm-xi-home' : 'lm-xi-away');
    const mine = humanSide === side;
    const canSub = mine && side.subsUsed < MAX_SUBS && !sim.finished && benchOf(side).length > 0;
    const rows = side.players.map((p, slot) => {
      const marks =
        (p.goals > 0 ? `<span class="lm-mark goal" title="${tr('goals')}">${'●'.repeat(Math.min(p.goals, 4))}</span>` : '') +
        (p.sentOff ? `<span class="lm-mark red"></span>` : p.yellows > 0 ? `<span class="lm-mark yellow"></span>` : '') +
        (p.injuredFor > 0 ? `<span class="lm-mark hurt" title="${tr('injured')}">+</span>` : '');
      const energy = Math.round(p.energy);
      const cls = `lm-row${p.on ? '' : ' off'}${mine && canSub && p.on ? ' clickable' : ''}`;
      const attrs = mine && canSub && p.on
        ? ` role="button" tabindex="0" data-slot="${slot}" title="${tr('lmSubHint')}"`
        : '';
      return `<div class="${cls}"${attrs}>` +
        `<span class="lm-pos pos-${lineOf(p.pos)}">${p.pos}</span>` +
        `<span class="lm-name">${escapeHtml(shortName(p.name))}</span>${marks}` +
        `<span class="lm-energy" title="${tr('lmEnergy')} ${energy}"><span class="lm-energy-fill ${energyClass(energy)}" style="width:${energy}%"></span></span>` +
        `</div>`;
    }).join('');
    const subs = `<div class="lm-subs-left">${tr('lmSubsLeft', { n: MAX_SUBS - side.subsUsed })}</div>`;
    el.innerHTML = `<div class="lm-xi-title" style="border-color:${(side.home ? kits.home : kits.away).shirt}">` +
      `${escapeHtml(side.team.name)}</div>${rows}${subs}`;
  };

  const renderStats = (): void => {
    const s = computeStats(sim);
    const row = (label: string, h: number | string, a: number | string, share?: number): string =>
      `<div class="lm-stat"><span class="lm-stat-h">${h}</span><span class="lm-stat-label">${label}` +
      (share === undefined ? '' : `<span class="lm-stat-bar"><span style="width:${share}%"></span></span>`) +
      `</span><span class="lm-stat-a">${a}</span></div>`;
    $('lm-stats').innerHTML =
      row(tr('lmPossession'), `${s.homePossession}%`, `${s.awayPossession}%`, s.homePossession) +
      row(tr('lmShots'), `${s.homeShots} (${s.homeOnTarget})`, `${s.awayShots} (${s.awayOnTarget})`) +
      row('xG', s.homeXg.toFixed(2), s.awayXg.toFixed(2)) +
      row(tr('lmPassing'), `${s.homePassPct}%`, `${s.awayPassPct}%`);
  };

  const renderOthers = (): void => {
    const minute = sim.minute;
    $('lm-others').innerHTML = opts.others.map((o) => {
      const upTo = o.goals.filter(g => g.minute <= minute);
      const h = upTo.filter(g => g.home).length;
      const a = upTo.length - h;
      const fresh = upTo.some(g => g.minute === minute);
      return `<div class="lm-other${fresh ? ' fresh' : ''}"><span class="lm-other-h">${escapeHtml(o.home.name)}</span>` +
        `<span class="lm-other-score">${h} - ${a}</span><span class="lm-other-a">${escapeHtml(o.away.name)}</span></div>`;
    }).join('') || `<div class="lm-empty">${tr('lmNoOthers')}</div>`;
  };

  const renderScore = (): void => {
    $('lm-h').textContent = String(shownHome);
    $('lm-a').textContent = String(shownAway);
  };

  const renderClock = (): void => {
    $('lm-clock').textContent = `${sim.minute}'`;
    ($('lm-progress') as HTMLElement).style.width = `${Math.min(100, (sim.minute / endMinute(sim)) * 100)}%`;
    const phase = sim.finished ? 'lmFullTime'
      : sim.minute < 45 ? 'lmFirstHalf'
      : sim.minute < 90 ? 'lmSecondHalf'
      : 'lmExtraTime';
    $('lm-phase').textContent = tr(phase);
  };

  const feed = (minute: number, text: string, kind = ''): void => {
    const el = $('lm-feed');
    const row = document.createElement('div');
    row.className = `lm-line ${kind}`;
    row.innerHTML = `<span class="lm-min">${minute}'</span><span>${escapeHtml(text)}</span>`;
    el.prepend(row);
    while (el.children.length > 70) el.lastElementChild?.remove();
  };

  /* ---------------- instructions strip ---------------- */
  const renderTactics = (): void => {
    const el = $('lm-tactics');
    if (!humanSide) { el.innerHTML = ''; return; }
    const plan = humanSide.plan;
    const sliders = SLIDER_KEYS.map((key) => {
      const labels = SLIDER_LABELS[key];
      const buttons = labels.map((_, i) =>
        `<button class="lm-seg${plan[key] === i ? ' active' : ''}" data-key="${key}" data-val="${i}" ` +
        `aria-label="${tr(`plan_${key}`)}: ${tr(`plan_${key}_${i}`)}" aria-pressed="${plan[key] === i}"></button>`).join('');
      return `<div class="lm-slider"><span class="lm-slider-name">${tr(`plan_${key}`)}</span>` +
        `<span class="lm-segs">${buttons}</span><span class="lm-slider-val">${tr(`plan_${key}_${plan[key]}`)}</span></div>`;
    }).join('');
    const presets = PRESET_ORDER.map(id =>
      `<button class="lm-btn lm-preset" data-preset="${id}">${tr(`preset_${id}`)}</button>`).join('');
    el.innerHTML = `<div class="lm-panel-title">${tr('lmInstructions')}</div>${sliders}<div class="lm-presets">${presets}</div>`;
  };

  const changePlan = (mutate: (plan: TacticPlan) => TacticPlan): void => {
    if (!humanSide || humanHome === null || sim.finished) return;
    setPlan(sim, humanHome, mutate(clonePlan(humanSide.plan)));
    SFX.tactic();
    renderTactics();
  };

  $('lm-tactics').addEventListener('click', (ev) => {
    const target = (ev.target as HTMLElement).closest('button');
    if (!target) return;
    const { key, val, preset } = target.dataset;
    if (preset) {
      changePlan(plan => ({ ...clonePlan(PLAN_PRESETS[preset as TacticId], false), board: plan.board }));
      feed(Math.max(1, sim.minute), tr('lmPlanChanged', { plan: tr(`preset_${preset}`) }), 'note');
    } else if (key && val !== undefined) {
      changePlan(plan => ({ ...plan, [key]: Number(val) }));
    }
  });

  /* ---------------- overlays: bench, half-time, full-time ---------------- */
  const closeOverlay = (): void => {
    overlay.hidden = true;
    overlay.innerHTML = '';
    if (pausedByDialog) { pausedByDialog = false; setPaused(false); }
  };

  const openBench = (slot: number): void => {
    if (!humanSide || humanHome === null) return;
    const out = humanSide.players[slot];
    if (!out?.on || humanSide.subsUsed >= MAX_SUBS) return;
    if (!paused) { pausedByDialog = true; setPaused(true); }
    /* Like-for-like options first, then by quality. */
    const bench = [...benchOf(humanSide)].sort((a, b) =>
      Number(b.pos === out.pos) - Number(a.pos === out.pos) || b.skill - a.skill);
    const rows = bench.map((p, i) =>
      `<button class="lm-bench-row" data-bench="${i}">` +
      `<span class="lm-pos pos-${lineOf(p.pos)}">${p.pos}</span><span class="lm-name">${escapeHtml(p.name)}</span>` +
      `<span class="lm-bench-skill">${p.skill}</span>` +
      `<span class="lm-energy"><span class="lm-energy-fill ${energyClass(p.stamina)}" style="width:${Math.round(p.stamina)}%"></span></span>` +
      `</button>`).join('');
    overlay.innerHTML =
      `<div class="lm-dialog" role="dialog" aria-modal="true" aria-label="${tr('lmSubTitle')}">` +
      `<div class="lm-dialog-title">${tr('lmSubOff', { name: out.name })}</div>` +
      `<div class="lm-dialog-sub">${tr('lmSubPick')}</div>` +
      `<div class="lm-bench">${rows}</div>` +
      `<button class="btn lm-btn" id="lm-bench-cancel">${tr('cancel')}</button></div>`;
    overlay.hidden = false;
    overlay.onclick = (ev) => {
      const btn = (ev.target as HTMLElement).closest('button');
      if (!btn) return;
      if (btn.dataset.bench !== undefined) {
        const incoming: Player | undefined = bench[Number(btn.dataset.bench)];
        if (incoming && substitute(sim, humanHome, slot, incoming)) {
          SFX.sub();
          flushEvents();
          renderXI(humanSide);
        }
      }
      overlay.onclick = null;
      closeOverlay();
    };
  };

  const xiClick = (ev: Event): void => {
    if (ev instanceof KeyboardEvent && ev.key !== 'Enter' && ev.key !== ' ') return;
    const row = (ev.target as HTMLElement).closest<HTMLElement>('[data-slot]');
    if (!row) return;
    ev.preventDefault();
    openBench(Number(row.dataset.slot));
  };
  if (humanHome !== null) {
    const own = $(humanHome ? 'lm-xi-home' : 'lm-xi-away');
    own.addEventListener('click', xiClick);
    own.addEventListener('keydown', xiClick);
  }

  /** A break in play: half-time, the start of extra time. */
  const showBreak = (titleKey: string): void => {
    SFX.whistle();
    paused = true;
    const s = computeStats(sim);
    overlay.innerHTML =
      `<div class="lm-dialog lm-break" role="dialog" aria-modal="true">` +
      `<div class="lm-dialog-title">${tr(titleKey)}</div>` +
      `<div class="lm-break-score">${escapeHtml(sim.home.team.name)} ${sim.homeGoals} - ${sim.awayGoals} ${escapeHtml(sim.away.team.name)}</div>` +
      `<div class="lm-dialog-sub">${tr('lmBreakStats', { hp: s.homePossession, ap: s.awayPossession, hs: s.homeShots, as: s.awayShots })}</div>` +
      (humanSide ? `<div class="lm-dialog-sub">${tr('lmBreakHint')}</div>` : '') +
      `<button class="btn btn-primary lm-btn" id="lm-resume">${tr('lmResume')}</button></div>`;
    overlay.hidden = false;
    overlay.onclick = (ev) => {
      if (!(ev.target as HTMLElement).closest('#lm-resume')) return;
      overlay.onclick = null;
      overlay.hidden = true;
      overlay.innerHTML = '';
      setPaused(false);
    };
    syncPauseButton();
  };

  const showFullTime = (): void => {
    opts.onFullTime(sim);
    SFX.whistle();
    const result = winnerOf(sim);
    const humanWon = humanHome === null ? null : (result === 'home') === humanHome && result !== 'draw';
    if (humanWon) SFX.cheer();
    const headline = humanHome === null || result === 'draw'
      ? tr(result === 'draw' ? 'lmDraw' : 'lmFullTime')
      : tr(humanWon ? 'lmWin' : 'lmDefeat');
    const scorers = (side: SimSide): string => sim.events
      .filter(e => e.type === 'goal' && e.teamId === side.teamId)
      .map(e => `${escapeHtml(e.scorer || '')} ${e.minute}'`).join(', ') || '&nbsp;';
    const pens = sim.pens ? `<div class="lm-dialog-sub">${tr('lmPensResult', { h: sim.pens[0], a: sim.pens[1] })}</div>` : '';
    const best = manOfTheMatch(sim);
    const motm = best
      ? `<div class="motm-banner"><span class="inline-icon">${icon('star', 14)}</span> <span><b>${tr('rcMotm')}:</b> ` +
        `${escapeHtml(best.player.name)} (${escapeHtml((best.teamId === sim.home.teamId ? sim.home : sim.away).team.name)})</span> ` +
        `<span class="lm-rating-val hi">${best.rating.toFixed(1)}</span></div>`
      : '';
    /* Which painting tops the report. A spectator has no side, so he gets none. */
    const outcome = humanHome === null ? '' : result === 'draw' ? 'draw' : humanWon ? 'win' : 'loss';
    const ratings = (humanSide ?? sim.home).appeared
      .map(p => ({ p, r: ratingOf(sim, p) }))
      .sort((a, b) => b.r - a.r)
      .map(({ p, r }) => `<div class="lm-rating"><span class="lm-pos pos-${lineOf(p.pos)}">${p.pos}</span>` +
        `<span class="lm-name">${escapeHtml(p.name)}${p === best?.player ? ` <span class="lm-motm" title="${tr('rcMotm')}">${icon('star', 12)}</span>` : ''}</span><span class="lm-rating-val ${r >= 7.5 ? 'hi' : r < 5.5 ? 'lo' : ''}">${r.toFixed(1)}</span></div>`)
      .join('');
    const s = computeStats(sim);
    overlay.innerHTML =
      `<div class="lm-dialog lm-report" role="dialog" aria-modal="true">` +
      (outcome ? `<div class="lm-report-art ${outcome}"></div>` : '') +
      `<div class="lm-dialog-title ${outcome}">${headline}</div>` +
      `<div class="lm-break-score">${escapeHtml(sim.home.team.name)} ${sim.homeGoals} - ${sim.awayGoals} ${escapeHtml(sim.away.team.name)}</div>${pens}` +
      `<div class="lm-report-scorers"><span>${scorers(sim.home)}</span><span>${scorers(sim.away)}</span></div>` +
      `<div class="lm-dialog-sub">${tr('lmBreakStats', { hp: s.homePossession, ap: s.awayPossession, hs: s.homeShots, as: s.awayShots })}</div>` +
      motm +
      `<div class="lm-panel-title">${tr('lmRatings')}</div><div class="lm-ratings">${ratings}</div>` +
      `<button class="btn btn-primary lm-btn" id="lm-continue">${tr('lmContinue')}</button></div>`;
    overlay.hidden = false;
    overlay.onclick = (ev) => {
      if (!(ev.target as HTMLElement).closest('#lm-continue')) return;
      teardown();
      opts.onContinue();
    };
    /* Focus without scrolling: the report opens at the painting, not at the button. */
    ($('lm-continue') as HTMLButtonElement).focus({ preventScroll: true });
  };

  /** Reveal a shoot-out one kick at a time, then show the report. */
  const showShootout = (): void => {
    const kicks = sim.penKicks ?? [];
    let shown = 0;
    const render = (): void => {
      const row = (home: boolean): string => kicks.slice(0, shown).filter(k => k.home === home)
        .map(k => `<span class="lm-pen ${k.scored ? 'in' : 'out'}" title="${escapeHtml(k.name)}"></span>`).join('');
      const last = kicks[shown - 1];
      overlay.innerHTML =
        `<div class="lm-dialog lm-break" role="dialog" aria-modal="true">` +
        `<div class="lm-dialog-title">${tr('lmPenalties')}</div>` +
        `<div class="lm-pens"><span>${escapeHtml(sim.home.team.name)}</span><span class="lm-pen-row">${row(true)}</span></div>` +
        `<div class="lm-pens"><span>${escapeHtml(sim.away.team.name)}</span><span class="lm-pen-row">${row(false)}</span></div>` +
        `<div class="lm-dialog-sub">${last ? escapeHtml(tr(last.scored ? 'lmPenScored' : 'lmPenMissed', { name: last.name })) : '&nbsp;'}</div></div>`;
      overlay.hidden = false;
    };
    const step = (): void => {
      if (stopped) return;
      if (shown >= kicks.length) { window.setTimeout(showFullTime, 900); return; }
      shown++;
      if (kicks[shown - 1].scored) SFX.click(); else SFX.whistle();
      render();
      window.setTimeout(step, 750 / Math.min(speed, 2));
    };
    render();
    window.setTimeout(step, 700);
  };

  /* ---------------- events and commentary ---------------- */
  /** Push cards, changes and knocks that the engine recorded since we last looked. */
  const flushEvents = (): void => {
    for (; eventsShown < sim.events.length; eventsShown++) {
      const ev = sim.events[eventsShown];
      if (ev.type === 'goal') continue;
      const team = ev.teamId === sim.home.teamId ? sim.home.team : sim.away.team;
      feed(ev.minute, describeEvent(ev, team.name), ev.type);
      if (ev.type === 'yellow') SFX.yellowCard();
      if (ev.type === 'red') SFX.redCard();
    }
  };

  /** What a finished play means for the screen. */
  const resolvePlay = (play: MatchPlay, now: number): void => {
    const att = play.home ? sim.home : sim.away;
    const def = play.home ? sim.away : sim.home;
    if (play.outcome === 'goal') {
      if (play.home) shownHome++; else shownAway++;
      renderScore();
      SFX.goal();
      banner = { text: tr('lmGoal'), until: now + 1500 / speed, home: play.home };
      const ev = [...sim.events].reverse().find(e => e.type === 'goal' && e.minute === play.minute && e.teamId === play.teamId);
      feed(play.minute, describePlay(play, att, def, ev?.scorer, ev?.assist), 'goal');
      ball.x = PITCH_LENGTH / 2;
      ball.y = PITCH_WIDTH / 2;
    } else {
      const line = describePlay(play, att, def);
      if (line) feed(play.minute, line, play.outcome);
    }
    carrier = null;
  };

  /* ---------------- the minute loop ---------------- */
  const setTargets = (ballAt: PitchPoint, attackingHome: boolean | null, seed: number): void => {
    for (const home of [true, false]) {
      const side = home ? sim.home : sim.away;
      const list = home ? actors.home : actors.away;
      list.forEach((a, slot) => {
        a.visible = side.players[slot].on;
        if (!a.visible) return;
        const p = playerPoint(sim, home, slot, ballAt, seed, attackingHome === null ? false : home !== attackingHome);
        a.tx = p.x;
        a.ty = p.y;
      });
    }
  };

  const beginSegment = (play: MatchPlay, index: number, now: number): void => {
    const seg = play.segments[index];
    setTargets(seg.to, play.home, play.seed + index);
    const list = play.home ? actors.home : actors.away;
    /* The man on the ball is where the ball is; the receiver runs onto it. */
    const from = list[seg.fromSlot];
    if (from) { from.tx = seg.from.x; from.ty = seg.from.y; }
    if (seg.toSlot !== null && list[seg.toSlot]) { list[seg.toSlot].tx = seg.to.x; list[seg.toSlot].ty = seg.to.y; }
    carrier = { home: play.home, slot: seg.kind === 'pass' && seg.toSlot !== null ? seg.toSlot : seg.fromSlot };
    trails.push({ from: seg.from, to: seg.to, born: now, shot: seg.kind === 'shot', home: play.home });
  };

  const startMinute = (now: number): void => {
    const play = advanceMinute(sim);
    const segments = play ? play.segments.length : 0;
    const duration = Math.max(MINUTE_MS, segments * MIN_SEGMENT_MS + 160) / speed;
    current = { play, start: now, duration, segment: -1, done: false };
    if (!play) setTargets(sim.ball, null, sim.seed + sim.minute);
    renderClock();
    renderOthers();
  };

  const finishMinute = (now: number): void => {
    if (!current) return;
    if (current.play) resolvePlay(current.play, now);
    flushEvents();
    renderXI(sim.home);
    renderXI(sim.away);
    renderStats();
    current = null;

    if (sim.finished) {
      stopped = true;
      shownHome = sim.homeGoals;
      shownAway = sim.awayGoals;
      renderScore();
      renderClock();
      if (sim.penKicks?.length) showShootout(); else showFullTime();
      return;
    }
    if (sim.minute === 45) showBreak('lmHalfTime');
    else if (sim.minute === 90 && sim.extraTime) showBreak('lmExtraTimeBreak');
    else if (sim.minute === 105) showBreak('lmExtraTimeHalf');
  };

  let last = performance.now();
  const frame = (now: number): void => {
    if (stopped && !current) { draw(now); return; }
    const dt = Math.min(64, now - last);
    last = now;

    if (!current && !paused && !stopped) startMinute(now);

    if (current) {
      const k = Math.min(1, (now - current.start) / current.duration);
      const play = current.play;
      if (play && play.segments.length) {
        const n = play.segments.length;
        /* The last tenth of the minute is left for the outcome to land. */
        const pos = Math.min(n - 0.0001, (k / 0.9) * n);
        const index = Math.floor(pos);
        if (index !== current.segment) { current.segment = index; beginSegment(play, index, now); }
        const seg = play.segments[index];
        const sk = ease(pos - index);
        ball.x = lerp(seg.from.x, seg.to.x, sk);
        ball.y = lerp(seg.from.y, seg.to.y, sk);
        const length = Math.hypot(seg.to.x - seg.from.x, seg.to.y - seg.from.y);
        ball.lift = seg.kind !== 'carry' && length > 22 ? Math.sin(sk * Math.PI) * Math.min(2.2, length / 18) : 0;
      } else {
        ball.x = lerp(ball.x, sim.ball.x, 0.06);
        ball.y = lerp(ball.y, sim.ball.y, 0.06);
        ball.lift = 0;
      }
      if (k >= 1) finishMinute(now);
    }

    /* Players close on their targets; faster at higher speeds. */
    const pull = 1 - Math.exp((-dt * speed) / 190);
    for (const a of [...actors.home, ...actors.away]) {
      a.x = lerp(a.x, a.tx, pull);
      a.y = lerp(a.y, a.ty, pull);
    }
    draw(now);
    raf = requestAnimationFrame(frame);
  };

  /* ---------------- controls ---------------- */
  const syncPauseButton = (): void => {
    const btn = $('lm-pause');
    btn.textContent = tr(paused ? 'lmPlay' : 'lmPause');
    btn.setAttribute('aria-pressed', String(paused));
    document.querySelectorAll<HTMLElement>('.lm-speed-btn').forEach(b =>
      b.classList.toggle('active', Number(b.dataset.speed) === speed));
  };
  function setPaused(value: boolean): void {
    paused = value;
    syncPauseButton();
  }

  const skipToEnd = (): void => {
    if (sim.finished) return;
    /* The assistant looks after the team for the rest of the match. */
    if (humanSide) humanSide.ai = true;
    overlay.onclick = null;
    overlay.hidden = true;
    current = null;
    const before = sim.plays.length;
    playToEnd(sim);
    for (const play of sim.plays.slice(before).filter(p => p.outcome === 'goal')) {
      const att = play.home ? sim.home : sim.away;
      const ev = sim.events.find(e => e.type === 'goal' && e.minute === play.minute && e.teamId === play.teamId);
      feed(play.minute, describePlay(play, att, play.home ? sim.away : sim.home, ev?.scorer, ev?.assist), 'goal');
    }
    flushEvents();
    shownHome = sim.homeGoals;
    shownAway = sim.awayGoals;
    stopped = true;
    renderScore();
    renderClock();
    renderXI(sim.home);
    renderXI(sim.away);
    renderStats();
    renderOthers();
    if (sim.penKicks?.length) showShootout(); else showFullTime();
  };

  const onKey = (ev: KeyboardEvent): void => {
    if (ev.code !== 'Space' || !overlay.hidden) return;
    const tag = (ev.target as HTMLElement).tagName;
    if (tag === 'BUTTON' || tag === 'INPUT') return;
    ev.preventDefault();
    setPaused(!paused);
  };

  $('lm-pause').addEventListener('click', () => { SFX.click(); setPaused(!paused); });
  $('lm-skip').addEventListener('click', () => { SFX.click(); skipToEnd(); });
  document.querySelectorAll<HTMLElement>('.lm-speed-btn').forEach(btn => btn.addEventListener('click', () => {
    speed = Number(btn.dataset.speed) || 1;
    settings.matchSpeed = speed as 1 | 2 | 4;
    syncPauseButton();
  }));
  document.addEventListener('keydown', onKey);

  function teardown(): void {
    stopped = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
    document.removeEventListener('keydown', onKey);
    document.body.classList.remove('match-active');
    root!.innerHTML = '';
  }

  /* ---------------- kick-off ---------------- */
  renderScore();
  renderClock();
  renderXI(sim.home);
  renderXI(sim.away);
  renderStats();
  renderOthers();
  renderTactics();
  syncPauseButton();
  SFX.whistle();
  feed(1, tr('lmKickOffLine', { home: sim.home.team.name, away: sim.away.team.name }), 'note');
  raf = requestAnimationFrame(frame);
};
