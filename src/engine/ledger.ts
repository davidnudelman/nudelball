/**
 * ledger.ts — The manager's club accounts for the current season.
 *
 * A tiny module on its own so both the transfer market and the career
 * engine can book money without importing each other.
 *
 * @module engine/ledger
 */

import type { FinanceLedger, GameState } from '../types';

/** A fresh, empty set of accounts. */
export const emptyLedger = (): FinanceLedger => ({
  gate: 0, wages: 0, prizes: 0, sponsors: 0, transfersIn: 0, transfersOut: 0, other: 0,
});

/**
 * Book an amount against one line of the accounts.
 *
 * @param G      - Game state
 * @param line   - Which line (`transfersIn` is money received for players)
 * @param amount - Positive amount
 */
export const book = (G: GameState, line: keyof FinanceLedger, amount: number): void => {
  if (!G.ledger) G.ledger = emptyLedger();
  G.ledger[line] += amount;
};

/**
 * Money in minus money out for the season so far.
 *
 * @param ledger - The accounts
 */
export const ledgerBalance = (ledger: FinanceLedger): number =>
  ledger.gate + ledger.prizes + ledger.sponsors + ledger.transfersIn + ledger.other
  - ledger.wages - ledger.transfersOut;
