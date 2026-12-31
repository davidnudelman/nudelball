/** tune.ts — try TUNE overrides: TUNE_JSON='{"recvThreat":0.3}' npx vite-node scripts/tune.ts */
import { TUNE } from '../src/engine/sim';
import { run, makeTeam } from './balance';
import { PLAN_PRESETS } from '../src/engine/tactics';
import { FORMATIONS } from '../src/config';
Object.assign(TUNE as Record<string, unknown>, JSON.parse(process.env.TUNE_JSON || '{}'));
const N = Number(process.env.N || 300);
const f = (r: ReturnType<typeof run>): string => `${r.label.padEnd(26)} g ${(r.hg / r.n).toFixed(2)}-${(r.ag / r.n).toFixed(2)} WDL ${(r.hw / r.n * 100).toFixed(0)}/${(r.d / r.n * 100).toFixed(0)}/${(r.aw / r.n * 100).toFixed(0)} sh ${(r.shots / r.n / 2).toFixed(1)} pass ${(r.pass / r.n / 2).toFixed(0)} poss ${(r.poss / r.n).toFixed(0)} Y ${(r.y / r.n / 2).toFixed(2)} R ${(r.r / r.n / 2).toFixed(3)} inj ${(r.inj / r.n / 2).toFixed(3)}`;
console.log(f(run('div2 even', N, () => [makeTeam(0, 2), makeTeam(1, 2)])));
console.log(f(run('div4 even', N, () => [makeTeam(0, 4), makeTeam(1, 4)])));
if (process.env.FULL) {
  console.log(f(run('div1 H v div2', N, () => [makeTeam(0, 1), makeTeam(1, 2)])));
  console.log(f(run('div4 H v div1', N, () => [makeTeam(0, 4), makeTeam(1, 1)])));
  console.log(f(run('div2 +3 home', N, () => [makeTeam(0, 2, 4, 3), makeTeam(1, 2)])));
  for (const [k, plan] of Object.entries(PLAN_PRESETS)) console.log(f(run(`H ${k} v bal`, N, () => [makeTeam(0, 2), makeTeam(1, 2)], plan)));
  for (const [k, plan] of Object.entries(PLAN_PRESETS)) console.log(f(run(`H bal v ${k}`, N, () => [makeTeam(0, 2), makeTeam(1, 2)], undefined, plan)));
  console.log(f(run('attack v counter', N, () => [makeTeam(0, 2), makeTeam(1, 2)], PLAN_PRESETS.attack, PLAN_PRESETS.counter)));
  console.log(f(run('attack v defensive', N, () => [makeTeam(0, 2), makeTeam(1, 2)], PLAN_PRESETS.attack, PLAN_PRESETS.defensive)));
  FORMATIONS.forEach((fm, i) => console.log(f(run(`H ${fm.label} v 442`, N, () => [makeTeam(0, 2, i), makeTeam(1, 2)]))));
}
