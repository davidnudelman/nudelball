/**
 * player-profile.ts — Individual player profile/stats page renderer.
 *
 * Renders detailed player stats including age, skill, OVR, stamina,
 * form, season stats, career stats, and retirement information.
 */

import type { GameState, Settings, Player, Position } from '../../types';
import { POS_CSS, FORM_OVR_PCT, RETIREMENT_AGE, SQUAD_MIN, ROLE_SPOTS, ROLE_SPOT_BONUS } from '../../config';
import { getOopPenalty } from '../../engine/player';
import { playerAvatar } from '../../utils/helpers';
import { icon } from '../../assets/icons';
import { t } from '../../data/i18n';
import { playerSellValue } from './market';
import { attrBars } from '../components/attrs';
import { playerWage } from '../../engine/attributes';
import { careerAverage, recentAverage, seasonAverage } from '../../engine/ratings';

/* ================================================================
   HELPERS
   ================================================================ */

/* The out-of-position rule lives in the engine so every screen agrees with the match. */

/** Calculate effective overall rating for a player */
function playerOvr(p: Player): number {
  const stam = p.stamina != null ? p.stamina : 100;
  const base = p.skill * (0.5 + 0.5 * stam / 100);
  const freshBonus = (p.benchStreak >= 3 && p.selected) ? 1.10 : 1.0;
  const oopMult = getOopPenalty(p.pos, p.assignedPos);
  const formMult = 1.0 + ((p.form || 0) * FORM_OVR_PCT);
  const raw = Math.round(base * freshBonus * oopMult * formMult);
  return Math.max(1, Math.min(raw, p.skill));
}

/* ================================================================
   MAIN PLAYER PROFILE RENDERER
   ================================================================ */

/**
 * Render the player profile view into the DOM.
 *
 * Shows:
 * - Player header (position badge + name)
 * - Key stats: Age, Skill, OVR, Stamina, Form
 * - This Season stats: Apps, Goals, Yellow/Red cards
 * - Career stats: Total Apps, Total Goals
 * - Retirement warning (if applicable)
 * - Back to Squad button
 *
 * @param G        - The current game state
 * @param settings - User settings
 */
export function renderPlayerProfile(G: GameState, settings: Settings): void {
  const el = document.getElementById('playerprofile-content');
  if (!el) return;

  const pt = G.teams[G.playerTeamId!];
  const viewing = G.viewingPlayerId;
  if (viewing == null) {
    el.innerHTML = '<div class="card-title">Player Profile</div><p style="padding:16px;color:var(--text-dim)">No player selected.</p>';
    return;
  }
  /* viewingPlayerId can be a plain number (legacy) or a ViewingPlayerId object */
  const idx = typeof viewing === 'number' ? viewing : (viewing as { playerIdx: number }).playerIdx;
  if (!pt.players[idx]) {
    el.innerHTML = '<div class="card-title">Player Profile</div><p style="padding:16px;color:var(--text-dim)">No player selected.</p>';
    return;
  }

  const p = pt.players[idx];
  const ovr = playerOvr(p);
  const posClass = POS_CSS[p.pos as keyof typeof POS_CSS] || '';
  const formVal = p.form || 0;
  const formLabel = formVal > 0 ? ('+' + formVal) : formVal.toString();
  const formIcon =
    formVal >= 2 ? icon('fire', 14) :
    formVal >= 1 ? icon('chartUp', 14) :
    formVal <= -2 ? icon('chartDown', 14) :
    formVal <= -1 ? icon('arrowDown', 14) :
    icon('close', 14);
  const streakLabel = (p.formStreak || 0) > 1 ? (' (' + p.formStreak + ' match streak)') : '';

  /* Procedural portrait, tinted with the player's team colours */
  const portrait = playerAvatar(p.name, { c1: pt.c1, c2: pt.c2, size: 96 });

  let h = `<div class="card-title">Player Profile</div>`;

  /* Header with portrait + identity */
  h += `<div class="pp-header">`;
  h += `<div class="pp-portrait">${portrait}</div>`;
  h += `<div class="pp-identity">`;
  h += `<div class="pp-name-row"><span class="pp-pos ${posClass}">${p.pos}</span><span class="pp-name">${p.name}</span></div>`;
  h += `<div class="pp-club">${pt.name}</div>`;
  h += `</div>`;
  h += `</div>`;

  /* Key stats grid */
  h += `<div class="pp-stat-grid">`;
  h += `<div class="pp-stat-card"><span class="ps-val">${p.age || '?'}</span><span class="ps-label">Age</span></div>`;
  h += `<div class="pp-stat-card"><span class="ps-val">${p.skill}</span><span class="ps-label">Skill</span></div>`;
  h += `<div class="pp-stat-card"><span class="ps-val">${ovr}</span><span class="ps-label">OVR</span></div>`;
  h += `<div class="pp-stat-card"><span class="ps-val">${p.stamina || 100}%</span><span class="ps-label">Stamina</span></div>`;
  h += `<div class="pp-stat-card"><span class="ps-val">${formIcon} ${formLabel}</span><span class="ps-label">Form${streakLabel}</span></div>`;
  if (p.suspendedFor > 0) {
    h += `<div class="pp-stat-card"><span class="ps-val" style="color:var(--red)">${p.suspendedFor}</span><span class="ps-label">Suspended</span></div>`;
  }
  if (p.injuredFor > 0) {
    h += `<div class="pp-stat-card"><span class="ps-val" style="color:var(--red)">${p.injuredFor}</span><span class="ps-label">Injured</span></div>`;
  }
  h += `</div>`;

  /* Attribute sheet (1.0) */
  h += '<div class="pp-section"><div class="pp-section-title">' + t(settings, 'attrTitle')
    + (p.role ? ' <span class="badge">' + t(settings, 'role_' + p.role)
      + ' · +' + Math.round(ROLE_SPOT_BONUS * 100) + '% ' + ROLE_SPOTS[p.role].join('/') + '</span>' : '') + '</div>';
  h += attrBars(p, settings);
  h += '<p class="attr-note">' + t(settings, 'attrNote') + '</p></div>';

  /* Match ratings (1.4): league and cup */
  const last = p.ratings?.last ?? [];
  const ratingCard = (label: string, value: number | null, note = ''): string =>
    `<div class="pp-stat-card"><span class="ps-val ${value === null ? '' : value >= 7.5 ? 'pos' : value < 5.5 ? 'neg' : ''}">` +
    `${value === null ? '-' : value.toFixed(2)}</span><span class="ps-label">${label}</span>` +
    `${note ? `<span class="pp-rating-note">${note}</span>` : ''}</div>`;
  const [, careerRated, careerAwards] = p.ratings?.career ?? [0, 0, 0];
  h += `<div class="pp-section"><div class="pp-section-title">${t(settings, 'rkRatings')}</div><div class="pp-stat-grid">`;
  h += ratingCard(t(settings, 'rkLast3'), recentAverage(p), last.map(r => r.toFixed(1)).join(' · '));
  h += ratingCard(t(settings, 'rkSeasonAvg'), seasonAverage(p));
  h += ratingCard(t(settings, 'rkCareerAvg'), careerAverage(p), careerRated ? t(settings, 'rkGamesRated', { n: careerRated }) : '');
  h += `<div class="pp-stat-card"><span class="ps-val">${careerAwards}</span><span class="ps-label">${t(settings, 'rcMotm')}</span></div>`;
  h += `</div></div>`;

  /* This Season stats */
  h += `<div class="pp-section"><div class="pp-section-title">This Season</div>`;
  h += `<div class="pp-stat-grid">`;
  h += `<div class="pp-stat-card"><span class="ps-val">${p.seasonApps || 0}</span><span class="ps-label">Appearances</span></div>`;
  h += `<div class="pp-stat-card"><span class="ps-val">${p.seasonGoals || 0}</span><span class="ps-label">Goals</span></div>`;
  h += `<div class="pp-stat-card"><span class="ps-val">${p.seasonYellows || 0}</span><span class="ps-label">Yellow Cards</span></div>`;
  h += `<div class="pp-stat-card"><span class="ps-val">${p.seasonReds || 0}</span><span class="ps-label">Red Cards</span></div>`;
  h += `</div></div>`;

  /* Career stats */
  h += `<div class="pp-section"><div class="pp-section-title">Career Stats</div>`;
  h += `<div class="pp-stat-grid">`;
  h += `<div class="pp-stat-card"><span class="ps-val">${p.careerApps || 0}</span><span class="ps-label">Appearances</span></div>`;
  h += `<div class="pp-stat-card"><span class="ps-val">${p.careerGoals || 0}</span><span class="ps-label">Goals</span></div>`;
  h += `</div></div>`;

  /* Retirement info */
  const retireYears = RETIREMENT_AGE - (p.age || 25);
  if (retireYears <= 3) {
    h += `<div class="pp-section"><div class="pp-section-title">Retirement</div>`;
    h += `<p style="color:var(--text-dim);font-size:.85rem">${
      retireYears <= 1
        ? `<span class="inline-icon warn">${icon('warning', 14)}</span> This player will retire at the end of this season!`
        : `<span class="inline-icon">${icon('clock', 14)}</span> This player will retire in ` + retireYears + ' seasons.'
    } Players who retire are automatically replaced by a new 18-year-old in the same position, with skill matching your division level.</p>`;
    h += `</div>`;
  }

  /* ================================================================
     Transfer / Sell Section
     ================================================================
     Allow the user to sell this player directly from the profile page.
     The UI mirrors the market's sell button: disabled when the transfer
     window is shut or when the squad is already at the minimum size.
     A confirmation dialog guards the
     destructive action. The `onSellPlayer` callback is wired through
     main.ts and navigates back to the squad view on success. */
  const sellVal = playerSellValue(p);
  const squadSize = pt.players.length;
  const canSellSquadSize = squadSize > SQUAD_MIN;
  const canSell = canSellSquadSize && p.injuredFor === 0 && p.suspendedFor === 0;

  h += `<div class="pp-section pp-sell-section">`;
  h += `<div class="pp-section-title">${icon('money', 14)} ${t(settings, 'transferMarket')}</div>`;
  h += `<div class="pp-sell-row">`;
  h += `<div class="pp-sell-info">`;
  h += `<div class="pp-sell-label">${t(settings, 'sellValueLabel')}</div>`;
  h += `<div class="pp-sell-value">$${sellVal.toLocaleString()}</div>`;
  h += '<div class="pp-sell-label">' + t(settings, 'wageLabel') + ': $' + playerWage(p).toLocaleString() + ' ' + t(settings, 'hubPerWeek') + '</div>';
  h += `</div>`;
  h += '<button class="btn ' + (p.listed ? 'btn-primary' : 'btn-secondary') + '" onclick="toggleListed(' + idx + ')" title="' + t(settings, 'listedHelp') + '">'
    + t(settings, p.listed ? 'listedRemove' : 'listedAdd') + '</button>';

  /* Build the sell button - the disabled reason is shown in a tooltip-like note below */
  const sellBtnOnClick = `confirmSellPlayerFromProfile(${idx})`;
  h += `<button class="btn btn-danger pp-sell-btn" ${canSell ? `onclick="${sellBtnOnClick}"` : 'disabled'}>`;
  h += `${icon('inboxOut', 14)} ${t(settings, 'sell')}`;
  h += `</button>`;
  h += `</div>`;

  /* Explanation of why the button is disabled, if applicable */
  if (!canSellSquadSize) {
    h += `<div class="pp-sell-reason">${t(settings, 'minSquad')} (${SQUAD_MIN})</div>`;
  } else if (p.injuredFor > 0) {
    h += `<div class="pp-sell-reason">${t(settings, 'cannotSellInjured')}</div>`;
  } else if (p.suspendedFor > 0) {
    h += `<div class="pp-sell-reason">${t(settings, 'cannotSellSuspended')}</div>`;
  }
  h += `</div>`;

  /* Back button */
  h += `<div style="margin-top:16px"><button class="btn btn-outline btn-has-icon" onclick="showView('squad')"><span class="btn-icon">${icon('arrowLeft', 14)}</span> ${t(settings, 'backToSquad')}</button></div>`;

  el.innerHTML = h;
}

/**
 * Set the player to view and navigate to the player profile.
 *
 * @param G        - The current game state
 * @param playerIdx - Index of the player in the team's roster
 * @param showView - Function to switch views
 */
export function showPlayerProfile(
  G: GameState,
  playerIdx: number,
  showView: (v: string) => void,
): void {
  G.viewingPlayerId = playerIdx as unknown as typeof G.viewingPlayerId;
  showView('playerprofile');
}
