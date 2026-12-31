import { TUNE, createMatch, playToEnd } from '../src/engine/sim';
import { makeTeam } from './balance';
Object.assign(TUNE as Record<string, unknown>, JSON.parse(process.env.TUNE_JSON || '{}'));
const out: Record<string, number> = {}; const endX: number[] = []; let segs = 0; let plays = 0; const shotD: number[] = [];
let carries = 0;
for (let i = 0; i < 200; i++) {
  const sim = playToEnd(createMatch(makeTeam(0, 2), makeTeam(1, 2)));
  for (const p of sim.plays) {
    plays++; segs += p.segments.length; const oc = p.outcome === 'intercepted' && p.segments[p.segments.length - 1].toSlot != null ? 'fizzle' : p.outcome; out[oc] = (out[oc] || 0) + 1;
    carries += p.segments.filter(s => s.kind === 'carry').length;
    const last = p.segments[p.segments.length - 1];
    const x = p.home ? last.from.x : 105 - last.from.x;
    if (p.shooterSlot == null) endX.push(x); else shotD.push(Math.hypot(105 - x, 34 - (p.home ? last.from.y : 68 - last.from.y)));
  }
}
const hist = (a: number[], step: number): string => { const h: Record<number, number> = {}; a.forEach(v => { const k = Math.floor(v / step) * step; h[k] = (h[k] || 0) + 1; }); return Object.entries(h).map(([k, v]) => `${k}:${(v / a.length * 100).toFixed(0)}%`).join(' '); };
console.log('plays/match', plays / 200, 'segs/play', (segs / plays).toFixed(2), 'carries/play', (carries / plays).toFixed(2));
console.log(Object.entries(out).map(([k, v]) => `${k} ${(v / plays * 100).toFixed(1)}%`).join('  '));
console.log('turnover from x:', hist(endX, 15)); console.log('shot dist:', hist(shotD, 6));
