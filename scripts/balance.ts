/**
 * balance.ts — Headless balance report for the match engine.
 * Run with: npx vite-node scripts/balance.ts
 */
import type { Team, TacticPlan } from '../src/types';
import { FORMATIONS, SQUAD_COMP, DIV_RANGE } from '../src/config';
import { makePlayer, rand } from '../src/engine/player';
import { createMatch, playToEnd, computeStats, winnerOf } from '../src/engine/sim';
import { PLAN_PRESETS, DEFAULT_PLAN } from '../src/engine/tactics';

export const makeTeam = (id: number, div: number, formation = 4, skillShift = 0): Team => {
  const team: Team = {
    id, name: 'T' + id, div, c1: '#f00', c2: '#fff', country: 'EN', players: [],
    stats: { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 },
    seasonStats: { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 },
    trophies: [], aiFormation: formation,
  };
  const [lo, hi] = DIV_RANGE[div];
  for (const [pos, n] of Object.entries(SQUAD_COMP)) {
    for (let i = 0; i < n; i++) team.players.push(makePlayer('P' + id + pos + i, pos as never, rand(lo, hi) + skillShift, rand(20, 30)));
  }
  const slots = FORMATIONS[formation].slots;
  for (const pos of ['GK', 'DEF', 'MID', 'STR'] as const) {
    team.players.filter(p => p.pos === pos).sort((a, b) => b.skill - a.skill).slice(0, slots[pos])
      .forEach(p => { p.selected = true; p.assignedPos = pos; });
  }
  return team;
};

interface Row { label: string; n: number; hg: number; ag: number; hw: number; d: number; aw: number; shots: number; pass: number; poss: number; y: number; r: number; inj: number; plays: number }

export const run = (label: string, n: number, mk: () => [Team, Team], hp?: TacticPlan, ap?: TacticPlan): Row => {
  const row: Row = { label, n, hg: 0, ag: 0, hw: 0, d: 0, aw: 0, shots: 0, pass: 0, poss: 0, y: 0, r: 0, inj: 0, plays: 0 };
  for (let i = 0; i < n; i++) {
    const [h, a] = mk();
    const sim = playToEnd(createMatch(h, a, { home: { plan: hp ?? DEFAULT_PLAN }, away: { plan: ap ?? DEFAULT_PLAN } }));
    const st = computeStats(sim);
    row.hg += sim.homeGoals; row.ag += sim.awayGoals;
    const w = winnerOf(sim); if (w === 'home') row.hw++; else if (w === 'away') row.aw++; else row.d++;
    row.shots += st.homeShots + st.awayShots; row.pass += st.homePassPct + st.awayPassPct; row.poss += st.homePossession;
    row.y += sim.events.filter(e => e.type === 'yellow').length;
    row.r += sim.events.filter(e => e.type === 'red').length;
    row.inj += sim.events.filter(e => e.type === 'injury').length;
    row.plays += sim.plays.length;
  }
  return row;
};

const fmt = (r: Row): string =>
  `${r.label.padEnd(34)} goals ${(r.hg / r.n).toFixed(2)}-${(r.ag / r.n).toFixed(2)}  W/D/L ${(r.hw / r.n * 100).toFixed(0)}/${(r.d / r.n * 100).toFixed(0)}/${(r.aw / r.n * 100).toFixed(0)}  shots/team ${(r.shots / r.n / 2).toFixed(1)}  pass% ${(r.pass / r.n / 2).toFixed(0)}  homePoss ${(r.poss / r.n).toFixed(0)}  Y ${(r.y / r.n / 2).toFixed(2)} R ${(r.r / r.n / 2).toFixed(3)} inj ${(r.inj / r.n / 2).toFixed(3)} plays ${(r.plays / r.n).toFixed(0)}`;

if (process.env.BALANCE) {
  const N = Number(process.env.N || 600);
  const t0 = Date.now();
  for (const d of [1, 4]) console.log(fmt(run(`div${d} even 4-4-2`, N, () => [makeTeam(0, d), makeTeam(1, d)])));
  console.log(fmt(run('div1 home vs div2 away', N, () => [makeTeam(0, 1), makeTeam(1, 2)])));
  console.log(fmt(run('div4 home vs div1 away', N, () => [makeTeam(0, 4), makeTeam(1, 1)])));
  console.log(fmt(run('div2 +3 skill home', N, () => [makeTeam(0, 2, 4, 3), makeTeam(1, 2)])));
  for (const [k, plan] of Object.entries(PLAN_PRESETS)) {
    console.log(fmt(run(`home ${k} vs balanced`, N, () => [makeTeam(0, 2), makeTeam(1, 2)], plan)));
  }
  console.log(fmt(run('attack vs counter', N, () => [makeTeam(0, 2), makeTeam(1, 2)], PLAN_PRESETS.attack, PLAN_PRESETS.counter)));
  console.log(fmt(run('attack vs defensive', N, () => [makeTeam(0, 2), makeTeam(1, 2)], PLAN_PRESETS.attack, PLAN_PRESETS.defensive)));
  FORMATIONS.forEach((f, i) => console.log(fmt(run(`home ${f.label} vs 4-4-2`, N, () => [makeTeam(0, 2, i), makeTeam(1, 2)]))));
  console.log('ms/match', ((Date.now() - t0) / (N * 20)).toFixed(2));
}
