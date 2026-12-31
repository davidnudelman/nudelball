/**
 * attrs.ts — Drawing a player's attribute sheet.
 *
 * @module ui/components/attrs
 */

import type { AttrKey, Player, Position, Settings } from '../../types';
import { ATTR_KEYS, POSITION_WEIGHTS, ensureAttrs } from '../../engine/attributes';
import { t } from '../../data/i18n';

/** What the sheet helpers need to know about a player. */
type Sheetable = Pick<Player, 'pos' | 'skill' | 'attrs' | 'role'>;

/**
 * The full sheet as labelled bars. Attributes that matter most for
 * the player's position are marked, so it is clear what to train and
 * what to look for in the market.
 *
 * @param player   - Anyone with a position and a skill (sheet is created if missing)
 * @param settings - User settings (language)
 */
export const attrBars = (player: Sheetable, settings: Settings): string => {
  const attrs = ensureAttrs(player).attrs!;
  const weights = POSITION_WEIGHTS[player.pos as Position];
  const keys = ATTR_KEYS.filter(key => (player.pos === 'GK' ? true : key !== 'kpr'));
  const rows = keys.map((key: AttrKey) => {
    const value = attrs[key];
    const keyAttr = (weights[key] ?? 0) >= 0.12;
    const band = value >= 38 ? 'elite' : value >= 28 ? 'good' : value >= 18 ? 'fair' : 'poor';
    return '<div class="attr-row' + (keyAttr ? ' key' : '') + '">'
      + '<span class="attr-name" title="' + t(settings, 'attrHelp_' + key) + '">' + t(settings, 'attr_' + key) + '</span>'
      + '<span class="attr-bar"><span class="' + band + '" style="width:' + (value * 2) + '%"></span></span>'
      + '<span class="attr-val">' + value + '</span></div>';
  });
  return '<div class="attr-grid">' + rows.join('') + '</div>';
};

/** Three-letter labels for the compact strip. */
const SHORT: Readonly<Record<AttrKey, string>> = {
  cnt: 'CNT', pas: 'PAS', wrk: 'WRK', spd: 'SPD', sht: 'SHT', hdg: 'HDG', fin: 'FIN', tkl: 'TKL', agr: 'AGR', kpr: 'KPR',
};

/**
 * A one-line strip with the player's three best attributes.
 *
 * @param player - Anyone with a position and a skill
 */
export const attrStrip = (player: Sheetable): string => {
  const attrs = ensureAttrs(player).attrs!;
  const best = ATTR_KEYS
    .filter(key => (player.pos === 'GK' ? key !== 'fin' && key !== 'sht' : key !== 'kpr'))
    .sort((a, b) => attrs[b] - attrs[a])
    .slice(0, 3);
  return '<span class="attr-strip">'
    + best.map(key => '<span class="attr-chip">' + SHORT[key] + ' ' + attrs[key] + '</span>').join('')
    + '</span>';
};
