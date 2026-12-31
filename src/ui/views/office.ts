/**
 * office.ts — The manager's desk at the top of the dashboard.
 *
 * Four tiles (board, bank, cup, season) and the inbox. This is the
 * part of the screen that answers "what should I be doing next?"
 * between matches. When the manager has been sacked it turns into the
 * list of clubs willing to hire him.
 *
 * @module ui/views/office
 */

import type { GameState, InboxItem, Settings } from '../../types';
import { BOARD_WARN_AT, CUP_ROUNDS, CUP_WEEKS, SEASON_WEEKS, WINTER_WINDOW, TRANSFER_DEADLINE_WEEK } from '../../config';
import { expectedRank, leaguePosition, objectiveTarget, squadQuality, wageBill } from '../../engine/career';
import { cupRoundDue, isFinal, playerTie, roundKey } from '../../engine/cup';
import { ledgerBalance } from '../../engine/ledger';
import { icon } from '../../assets/icons';
import { t } from '../../data/i18n';
import { teamLogo } from '../../utils/helpers';
import { escapeHtml } from '../components/templates';

/** Icon for each inbox category. */
const KIND_ICON: Readonly<Record<InboxItem['kind'], Parameters<typeof icon>[0]>> = {
  board: 'shield', transfer: 'handshake', squad: 'users', finance: 'money', cup: 'trophy', media: 'globe', award: 'star',
};

const money = (n: number): string => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString()}`;

/** English ordinal, e.g. 3 → "3rd". */
const nth = (n: number): string => {
  const rem = n % 100;
  const suffix = rem >= 11 && rem <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
};

/** One inbox row; items that need an answer show their buttons. */
const inboxRow = (item: InboxItem): string => {
  const open = !!item.choices && !item.done;
  const buttons = open
    ? `<div class="inbox-actions">${item.choices!.map((choice, i) =>
        `<button class="btn ${i === 0 ? 'btn-primary' : 'btn-secondary'} btn-sm" onclick="inboxChoose(${item.id},${i})">${escapeHtml(choice.label)}</button>`).join('')}</div>`
    : '';
  return `<div class="inbox-item kind-${item.kind}${open ? ' open' : ''}">` +
    `<span class="inbox-icon">${icon(KIND_ICON[item.kind] ?? 'inboxIn', 16)}</span>` +
    `<div class="inbox-body"><div class="inbox-title">${escapeHtml(item.title)}` +
    `<span class="inbox-when">S${item.season} W${item.week}</span></div>` +
    `<div class="inbox-text">${escapeHtml(item.body)}</div>${buttons}</div></div>`;
};

/** The screen a sacked manager sees: who will have him. */
const sackedPanel = (G: GameState, settings: Settings): string => {
  const offers = (G.jobOffers ?? []).map((offer) => {
    const club = G.teams[offer.teamId];
    if (!club) return '';
    return `<div class="job-card">${teamLogo(club, 'job-logo')}` +
      `<div class="job-info"><div class="job-name">${escapeHtml(club.name)}</div>` +
      `<div class="job-meta">${t(settings, 'division')} ${club.div} · ${t(settings, 'hubExpected')} ${nth(expectedRank(G, club))} · ` +
      `${t(settings, 'hubSquad')} ${squadQuality(club).toFixed(0)}</div></div>` +
      `<button class="btn btn-primary" onclick="takeJobOffer(${club.id})">${t(settings, 'hubTakeJob')}</button></div>`;
  }).join('');
  return `<div class="card sacked-card"><div class="card-title">${icon('warning', 16)} ${t(settings, 'hubSackedTitle')}</div>` +
    `<p class="sacked-text">${t(settings, 'hubSackedText')}</p><div class="job-list">${offers}</div></div>`;
};

/**
 * Render the desk into `#office-hub`.
 *
 * @param G        - Game state
 * @param settings - User settings
 */
export const renderOffice = (G: GameState, settings: Settings): void => {
  const el = document.getElementById('office-hub');
  if (!el || G.playerTeamId == null) return;
  const team = G.teams[G.playerTeamId];
  if (!team) return;
  const tr = (key: string, vars?: Record<string, string | number>): string => t(settings, key, vars);

  if (G.sacked) {
    el.innerHTML = sackedPanel(G, settings);
    return;
  }

  /* ---- Board ---- */
  const board = G.board;
  const confidence = Math.round(board?.confidence ?? 50);
  const mood = confidence >= 70 ? 'good' : confidence >= BOARD_WARN_AT ? 'warn' : 'low';
  const target = board ? objectiveTarget(board.objective) : 0;
  const position = team.div >= 1 ? leaguePosition(G, team) : 0;
  const boardTile =
    `<div class="hub-tile"><div class="hub-label">${icon('shield', 14)} ${tr('hubBoard')}</div>` +
    `<div class="hub-value">${board ? tr(`objective_${board.objective}`) : ''}</div>` +
    `<div class="hub-meter" role="img" aria-label="${tr('hubConfidence')} ${confidence}%"><span class="${mood}" style="width:${confidence}%"></span></div>` +
    `<div class="hub-sub">${tr('hubConfidence')}: <b>${confidence}%</b> · ${tr(`hubMood_${mood}`)}</div></div>`;

  /* ---- Bank ---- */
  const budget = G.budgets[team.id] || 0;
  const wages = wageBill(team);
  const ledger = G.ledger;
  const bankTile =
    `<div class="hub-tile"><div class="hub-label">${icon('money', 14)} ${tr('hubBank')}</div>` +
    `<div class="hub-value ${budget < 0 ? 'neg' : ''}">${money(budget)}</div>` +
    `<div class="hub-sub">${tr('hubWages')}: <b>${money(wages)}</b> ${tr('hubPerWeek')}</div>` +
    `<div class="hub-sub">${tr('hubSeasonBalance')}: <b class="${ledger && ledgerBalance(ledger) < 0 ? 'neg' : 'pos'}">${ledger ? money(ledgerBalance(ledger)) : '$0'}</b></div></div>`;

  /* ---- Cup ---- */
  const cup = G.cup;
  const tie = playerTie(G);
  let cupLine = tr('hubCupOut');
  let cupSub = '';
  if (cup?.championId !== undefined) {
    cupLine = cup.championId === team.id ? tr('hubCupWon') : tr('hubCupWinner', { team: G.teams[cup.championId].name });
  } else if (tie && cup) {
    const home = tie.home === team.id;
    const opponent = G.teams[home ? tie.away : tie.home];
    cupLine = `${tr(roundKey(cup.nextRound))}: ${escapeHtml(opponent.name)}`;
    cupSub = cupRoundDue(G)
      ? `<b class="pos">${tr('hubCupNext')}</b>`
      : `${isFinal(cup.nextRound) ? tr('hubNeutral') : home ? tr('home') : tr('away')} · ${tr('hubAfterWeek', { week: CUP_WEEKS[cup.nextRound] })}`;
  } else if (cup && cup.nextRound < CUP_ROUNDS) {
    cupSub = tr('hubCupStill', { round: tr(roundKey(cup.nextRound)) });
  }
  const cupTile =
    `<div class="hub-tile"><div class="hub-label">${icon('trophy', 14)} ${tr('cupName')}</div>` +
    `<div class="hub-value small">${cupLine}</div><div class="hub-sub">${cupSub}</div></div>`;

  /* ---- Season ---- */
  const week = Math.min(G.week, SEASON_WEEKS);
  const windowNote = G.transferWindow
    ? `<b class="pos">${tr('hubWindowOpen')}</b>`
    : G.week < WINTER_WINDOW[0] ? tr('hubWindowOpens', { week: WINTER_WINDOW[0] }) : tr('hubWindowShut');
  const seasonTile =
    `<div class="hub-tile"><div class="hub-label">${icon('calendar', 14)} ${tr('season')} ${G.season}</div>` +
    `<div class="hub-value">${position ? nth(position) : '-'} <span class="hub-of">${tr('division')} ${team.div}</span></div>` +
    `<div class="hub-meter"><span class="neutral" style="width:${(week / SEASON_WEEKS) * 100}%"></span></div>` +
    `<div class="hub-sub">${tr('week')} ${week}/${SEASON_WEEKS} · ${tr('hubTarget')} ${nth(target)} · ${windowNote}</div></div>`;

  /* ---- Inbox ---- */
  const inbox = G.inbox ?? [];
  const open = inbox.filter(item => item.choices && !item.done);
  const recent = inbox.filter(item => !open.includes(item)).slice(0, 5);
  const inboxHtml = [...open, ...recent].map(inboxRow).join('')
    || `<div class="inbox-empty">${tr('hubInboxEmpty')}</div>`;
  const deadline = G.transferWindow && G.week === TRANSFER_DEADLINE_WEEK
    ? `<span class="badge">${tr('hubDeadline')}</span>` : '';

  el.innerHTML =
    `<div class="hub-banner" aria-hidden="true"></div><div class="hub-tiles">${boardTile}${bankTile}${cupTile}${seasonTile}</div>` +
    `<div class="card inbox-card"><div class="card-title">${icon('inboxIn', 16)} ${tr('hubInbox')}` +
    `${open.length ? ` <span class="badge badge-alert">${open.length}</span>` : ''} ${deadline}</div>${inboxHtml}</div>`;

  /* A cup tie comes before the next league match: say so on the fixture card. */
  const label = document.getElementById('next-week-label');
  if (label && tie && cup && cupRoundDue(G)) {
    label.textContent = `${tr('week')} ${G.week} (${tr('hubAfterCup')})`;
  }
};
