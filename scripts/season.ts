/**
 * Headless season runner: plays whole seasons through the same code
 * path as the game, with the assistant managing the human side.
 * Usage: SEASONS=3 npx vite-node scripts/season.ts
 */
import { G, initNewGame } from '../src/state/game-state';
import { assignRivals } from '../src/engine/season';
import { beginCareer, beginSeason, closeCupRound, completeLeagueWeek, playOtherFixtures, playerFixture } from '../src/engine/week';
import { cupRoundDue, playerTie, simulateRound } from '../src/engine/cup';
import { autoSelectAI } from '../src/engine/match';
import { leaguePosition, resolveInbox, pendingDecisions, takeJob, wageBill } from '../src/engine/career';
import { SEASON_WEEKS } from '../src/config';

const seasons = Number(process.env.SEASONS ?? 2);
initNewGame();
G.manager = 'Test';
G.playerTeamId = G.teams.find(t => t.div === Number(process.env.DIV ?? 3))!.id;
assignRivals(G);
beginCareer(G);

for (let s = 0; s < seasons; s++) {
  let goals = 0; let games = 0;
  while (G.week <= SEASON_WEEKS) {
    const me = G.teams[G.playerTeamId!];
    if (G.sacked) { console.log(`  sacked in week ${G.week}; offers:`, G.jobOffers!.map(o => G.teams[o.teamId].name)); takeJob(G, G.jobOffers![0].teamId); continue; }
    autoSelectAI(me, -1);
    for (const item of pendingDecisions(G)) console.log(`   [w${G.week}] ${item.title} -> ${resolveInbox(G, item.id, Math.random() < 0.5 ? 0 : 1)}`);
    if (cupRoundDue(G)) {
      const tie = playerTie(G);
      simulateRound(G, 1);
      closeCupRound(G, tie);
      continue;
    }
    const mine = playerFixture(G);
    playOtherFixtures(G, 1, null);
    for (let d = 1; d <= 4; d++) for (const f of G.fixtures[d][G.week - 1]) { goals += f.homeGoals! + f.awayGoals!; games++; }
    completeLeagueWeek(G, mine?.fixture ?? null, 1, 1);
  }
  const me = G.teams[G.playerTeamId!];
  console.log(`Season ${G.season}: ${me.name} div ${me.div} | goals/game ${(goals / games).toFixed(2)} | budget ${G.budgets[me.id]} | wages ${wageBill(me)} | conf ${G.board?.confidence.toFixed(0)} | rep ${G.reputation} | sacked ${G.sacked}`);
  console.log('  ledger', JSON.stringify(G.ledger));
  console.log('  verdict', JSON.stringify(G.seasonRecapData?.verdict), 'cup', G.seasonRecapData?.cupChampion);
  console.log('  inbox', G.inbox!.slice(0, 6).map(i => i.title).join(' | '));
  if (G.sacked) takeJob(G, G.jobOffers![0].teamId);
  G.seasonRecapData = null;
  beginSeason(G);
  const counts = [1, 2, 3, 4].map(d => G.teams.filter(t => t.div === d).length);
  console.log('  new season divisions', counts.join('/'), 'squad', G.teams[G.playerTeamId!].players.length, 'pos', leaguePosition(G, G.teams[G.playerTeamId!]));
}
