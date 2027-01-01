/**
 * scorers.ts — Rankings view renderer.
 *
 * Ranks players by goals, man of the match awards or average rating,
 * with division filters and star/ball badges for current and previous
 * leaders.
 */

import type { GameState, RankingMetric, Settings } from '../../types';
import { playerRankings, rankingMinGames } from '../../engine/ratings';
import { teamLabel, playerAvatar } from '../../utils/helpers';
import { icon } from '../../assets/icons';
import { t } from '../../data/i18n';

/**
 * Check if a player is the current season's top scorer.
 *
 * @param G          - The current game state
 * @param playerName - Name of the player to check
 * @param teamId     - Team ID the player belongs to
 * @returns True if this player has the most goals this season
 */
export function isTopScorer(G: GameState, playerName: string, teamId: number): boolean {
  const scorers = Object.values(G.topScorers);
  if (!scorers.length) return false;
  const maxGoals = Math.max(...scorers.map(s => s.goals));
  if (maxGoals <= 0) return false;
  return scorers.some(s => s.goals === maxGoals && s.name === playerName && s.teamId === teamId);
}

/**
 * Check if a player was top scorer in a previous season (last 3 completed).
 *
 * @param G          - The current game state
 * @param playerName - Name of the player
 * @param teamId     - Team ID
 * @returns True if the player was a previous season's golden boot winner
 */
export function isPreviousTopScorer(G: GameState, playerName: string, teamId: number): boolean {
  if (!G.seasonHistory || !G.seasonHistory.length) return false;
  const cutoff = G.season - 3;
  for (let i = G.seasonHistory.length - 1; i >= 0; i--) {
    const entry = G.seasonHistory[i];
    if (entry.season <= cutoff) break;
    if (entry.topScorer && entry.topScorer.name === playerName) {
      if (entry.topScorer.teamId !== undefined) {
        if (entry.topScorer.teamId === teamId) return true;
      } else {
        const tm = G.teams[teamId];
        if (tm && entry.topScorer.teamName === tm.name) return true;
      }
    }
  }
  return false;
}

/** The rankings on offer: tab label, table title and value column. */
const METRICS: ReadonlyArray<{ id: RankingMetric; tab: string; title: string; column: string }> = [
  { id: 'goals', tab: 'rkGoals', title: 'topScorersTitle', column: 'thGoals' },
  { id: 'motm', tab: 'rkMotm', title: 'rkMotm', column: 'rkAwards' },
  { id: 'rating', tab: 'rkRating', title: 'rkRatingTitle', column: 'rkAvg' },
];

/** Most rows a ranking shows. */
const MAX_ROWS = 50;

/** Fill a tab strip with buttons. */
const fillTabs = (el: HTMLElement, tabs: Array<{ label: string; active: boolean; onPick: () => void }>): void => {
  el.replaceChildren(...tabs.map(({ label, active, onPick }) => {
    const btn = document.createElement('button');
    btn.className = 'div-tab' + (active ? ' active' : '');
    btn.textContent = label;
    btn.setAttribute('aria-pressed', String(active));
    btn.onclick = onPick;
    return btn;
  }));
};

/**
 * Render the Rankings view into the DOM.
 *
 * Two rows of filters (what to rank by, which division) above a table of
 * the best fifty players this season.
 *
 * @param G        - The current game state
 * @param settings - User settings (for i18n)
 */
export function renderScorers(G: GameState, settings: Settings): void {
  const metricTabs = document.getElementById('ranking-metric-tabs');
  const divTabs = document.getElementById('scorers-div-tabs');
  const card = document.getElementById('scorers-card');
  if (!metricTabs || !divTabs || !card) return;

  const metric = METRICS.find(m => m.id === G.rankingMetric) ?? METRICS[0];
  const redraw = (): void => renderScorers(G, settings);

  fillTabs(metricTabs, METRICS.map(m => ({
    label: t(settings, m.tab),
    active: m.id === metric.id,
    onPick: () => { G.rankingMetric = m.id; redraw(); },
  })));
  fillTabs(divTabs, [0, 1, 2, 3, 4].map(d => ({
    label: d === 0 ? t(settings, 'allDivisions') : `${t(settings, 'division')} ${d}`,
    active: d === G.scorersDivTab,
    onPick: () => { G.scorersDivTab = d; redraw(); },
  })));

  const isGoals = metric.id === 'goals';
  const rows = playerRankings(G, metric.id, G.scorersDivTab);
  const note = metric.id === 'rating'
    ? t(settings, 'rkMinGames', { n: rankingMinGames(G) })
    : metric.id === 'motm' ? t(settings, 'rkAllGames') : '';

  let h = `<div class="card-title">${t(settings, metric.title)} — ${t(settings, 'season')} ${G.season}</div>`;
  if (note) h += `<p class="ranking-note">${note}</p>`;

  if (!rows.length) {
    card.innerHTML = h + `<p style="color:var(--text-muted)">${t(settings, isGoals ? 'noGoalsYet' : 'rkEmpty')}</p>`;
    return;
  }

  const topValue = rows[0].value;
  h += `<table class="scorers-table"><thead><tr>` +
    `<th class="rank">${t(settings, 'thRank')}</th>` +
    `<th></th>` +
    `<th>${t(settings, 'thPlayer')}</th>` +
    `<th>${t(settings, 'thTeam')}</th>` +
    (isGoals ? '' : `<th class="games">${t(settings, 'rkGames')}</th>`) +
    `<th>${t(settings, metric.column)}</th></tr></thead><tbody>`;

  h += rows.slice(0, MAX_ROWS).map((row, i) => {
    const tm = G.teams[row.teamId];
    /* The star marks this season's leader, the ball a recent golden boot. */
    const badge = row.value === topValue
      ? `<span class="scorer-badge scorer-star">${icon('star', 14)}</span> `
      : isGoals && isPreviousTopScorer(G, row.name, row.teamId)
        ? `<span class="scorer-badge scorer-prev">${icon('ball', 14)}</span> `
        : '';
    const avatar = tm ? playerAvatar(row.name, { c1: tm.c1, c2: tm.c2, size: 32 }) : playerAvatar(row.name, { size: 32 });
    return `<tr${row.teamId === G.playerTeamId ? ' class="mine"' : ''}><td class="rank">${i + 1}</td>` +
      `<td class="sc-avatar">${avatar}</td>` +
      `<td>${badge}${row.name}</td>` +
      `<td><div class="team-cell">${tm ? teamLabel(tm) : ''}</div></td>` +
      (isGoals ? '' : `<td class="games">${row.games}</td>`) +
      `<td class="goals">${metric.id === 'rating' ? row.value.toFixed(2) : row.value}</td></tr>`;
  }).join('');

  card.innerHTML = h + '</tbody></table>';
}
