/**
 * career.ts — The manager's career.
 *
 * Everything that makes the job feel like a job:
 *   - a board with an objective and a confidence meter, and the sack
 *   - a reputation that decides which clubs will call
 *   - weekly wages, gate receipts and television money
 *   - an inbox of small decisions (bids, sponsors, unhappy players)
 *   - an end-of-season review with awards and job approaches
 *
 * Only the manager's own club has detailed finances. AI clubs keep the
 * simpler budget model so 63 other balance sheets do not need tuning.
 *
 * @module engine/career
 */

import type { BoardObjective, BoardState, GameState, InboxChoice, InboxItem, JobOffer, Player, Position, Team } from '../types';
import {
  BOARD_GRACE_WEEKS, BOARD_SACK_AT, BOARD_START_CONFIDENCE, BOARD_WARN_AT, GATE_BASE,
  GATE_STADIUM_BONUS, INBOX_EVENT_CHANCE, NUM_DIVISIONS, OBJECTIVE_TARGET, REPUTATION_FOR_DIV,
  SQUAD_MAX, SQUAD_MIN, STARTING_BUDGET_BY_DIV, TEAMS_PER_DIV, WEEKLY_TV_MONEY,
} from '../config';
import { pick, rand, shuffle } from '../utils/helpers';
import { adjustSkill, playerWage, trainAttribute } from './attributes';
import { book, emptyLedger } from './ledger';
import { getSortedDiv } from './league';
import { autoSelectAI } from './match';
import { genName, makePlayer } from './player';
import { returnLoans } from './season';
import { DEFAULT_PLAN, clonePlan } from './tactics';
import { playerMarketValue } from './transfers';

/** Constrain a value to a range (no rounding, unlike the shared helper). */
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/* ================================================================
   STANDING AND OBJECTIVES
   ================================================================ */

/** Average skill of a club's best eleven: a quick measure of its quality. */
export const squadQuality = (team: Team): number => {
  const best = [...team.players].sort((a, b) => b.skill - a.skill).slice(0, 11);
  return best.length ? best.reduce((sum, p) => sum + p.skill, 0) / best.length : 0;
};

/**
 * Where a club ought to finish on squad quality alone.
 *
 * @param G    - Game state
 * @param team - The club
 * @returns 1-based expected position in its division
 */
export const expectedRank = (G: GameState, team: Team): number => {
  const rivals = G.teams.filter(tm => tm.div === team.div);
  const mine = squadQuality(team);
  return 1 + rivals.filter(tm => tm !== team && squadQuality(tm) > mine).length;
};

/**
 * Current league position of a club.
 *
 * @param G    - Game state
 * @param team - The club
 * @returns 1-based position, or `TEAMS_PER_DIV` if it is not in a division
 */
export const leaguePosition = (G: GameState, team: Team): number => {
  const idx = getSortedDiv(G, team.div).indexOf(team);
  return idx >= 0 ? idx + 1 : TEAMS_PER_DIV;
};

/**
 * What the board will ask for, given the squad it has paid for.
 *
 * @param G    - Game state
 * @param team - The club
 */
export const objectiveFor = (G: GameState, team: Team): BoardObjective => {
  const rank = expectedRank(G, team);
  if (rank <= 3) return team.div === 1 ? 'title' : 'promotion';
  if (rank <= 7) return 'topHalf';
  if (rank <= 12) return 'midTable';
  return 'survive';
};

/** Worst position that still satisfies an objective. */
export const objectiveTarget = (objective: BoardObjective): number => OBJECTIVE_TARGET[objective] ?? 12;

/** Starting reputation for a brand-new manager, by the division he starts in. */
const STARTING_REPUTATION: Readonly<Record<number, number>> = { 1: 50, 2: 36, 3: 24, 4: 12 };

/* ================================================================
   INBOX
   ================================================================ */

/**
 * Put a message in the manager's inbox.
 *
 * @param G    - Game state
 * @param item - Message without id and date (filled in here)
 * @returns The stored item
 */
export const pushInbox = (G: GameState, item: Omit<InboxItem, 'id' | 'season' | 'week'>): InboxItem => {
  G.inboxSeq = (G.inboxSeq ?? 0) + 1;
  const full: InboxItem = { ...item, id: G.inboxSeq, season: G.season, week: G.week };
  G.inbox = [full, ...(G.inbox ?? [])].slice(0, 40);
  return full;
};

/** Messages still waiting for a decision. */
export const pendingDecisions = (G: GameState): InboxItem[] =>
  (G.inbox ?? []).filter(item => item.choices && !item.done);

/* ================================================================
   STARTING A JOB
   ================================================================ */

/** Human-readable objective, used in board messages. */
const OBJECTIVE_TEXT: Readonly<Record<BoardObjective, string>> = {
  title: 'challenge for the title (top 2)',
  promotion: 'win promotion (top 3)',
  topHalf: 'finish in the top half (8th or better)',
  midTable: 'finish in mid-table (12th or better)',
  survive: 'stay up (13th or better)',
};

/**
 * Set the board's objective for the season and tell the manager.
 *
 * @param G         - Game state
 * @param keepTrust - Carry confidence over from last season instead of resetting it
 */
export const setSeasonObjective = (G: GameState, keepTrust = true): BoardState | null => {
  if (G.playerTeamId == null) return null;
  const team = G.teams[G.playerTeamId];
  const objective = objectiveFor(G, team);
  const confidence = keepTrust && G.board
    ? clamp(Math.round(G.board.confidence * 0.5 + 32), 35, 85)
    : BOARD_START_CONFIDENCE;
  G.board = { objective, confidence };
  pushInbox(G, {
    kind: 'board',
    title: 'The board sets its target',
    body: `The board expects ${team.name} to ${OBJECTIVE_TEXT[objective]} this season. `
      + 'Results move their confidence in you every week. Let it run out and you will be looking for a new club.',
    done: true,
  });
  return G.board;
};

/**
 * Set up the career layer for a new game or a new job.
 *
 * @param G - Game state with `playerTeamId` chosen
 */
export const initCareer = (G: GameState): void => {
  if (G.playerTeamId == null) return;
  const team = G.teams[G.playerTeamId];
  G.inbox = [];
  G.inboxSeq = 0;
  G.ledger = emptyLedger();
  G.reputation = STARTING_REPUTATION[team.div] ?? 12;
  G.sacked = false;
  G.jobOffers = [];
  G.stints = [{ teamName: team.name, fromSeason: G.season, toSeason: null }];
  G.plan = clonePlan(DEFAULT_PLAN);
  setSeasonObjective(G, false);
};

/* ================================================================
   WEEKLY MONEY
   ================================================================ */

/** Weekly wage bill of a club. */
export const wageBill = (team: Team): number => team.players.reduce((sum, p) => sum + playerWage(p), 0);

/**
 * Gate receipts for a home match.
 *
 * Crowds follow form: a side near the top with good morale fills the
 * ground, a struggling one plays to empty seats.
 *
 * @param G     - Game state
 * @param team  - The home club
 * @param share - Share of the gate kept (cup finals are split)
 */
export const gateReceipts = (G: GameState, team: Team, share = 1): number => {
  const base = GATE_BASE[team.div] ?? GATE_BASE[4];
  const position = leaguePosition(G, team);
  const fill = clamp(0.62 + (team.morale ?? 0) * 0.02 + ((TEAMS_PER_DIV + 1 - position) / TEAMS_PER_DIV) * 0.3, 0.45, 1.1);
  const stadium = 1 + (G.facilities?.stadium ?? 0) * GATE_STADIUM_BONUS;
  return Math.round((base * fill * stadium * share) / 10) * 10;
};

/** What a match day did to the bank balance. */
export interface WeekMoney { gate: number; wages: number; tv: number }

/**
 * Pay the wages and bank the takings after a match.
 *
 * @param G        - Game state
 * @param homeGame - True when the manager's club was at home
 * @param cup      - True for a cup tie (no television money; wages are weekly, paid on league weeks only)
 * @param share    - Share of the gate kept
 */
export const settleMatchDay = (G: GameState, homeGame: boolean, cup = false, share = 1): WeekMoney => {
  if (G.playerTeamId == null) return { gate: 0, wages: 0, tv: 0 };
  const team = G.teams[G.playerTeamId];
  const gate = homeGame ? gateReceipts(G, team, share) : 0;
  const wages = cup ? 0 : wageBill(team);
  const tv = cup ? 0 : WEEKLY_TV_MONEY[team.div] ?? 0;
  G.budgets[team.id] = (G.budgets[team.id] || 0) + gate + tv - wages;
  book(G, 'gate', gate);
  book(G, 'other', tv);
  book(G, 'wages', wages);
  return { gate, wages, tv };
};

/* ================================================================
   BOARD CONFIDENCE
   ================================================================ */

/**
 * Move the board's confidence after a result.
 *
 * @param G      - Game state
 * @param result - Outcome for the manager's club
 * @param cup    - True for a cup tie (smaller swings)
 */
export const updateBoardAfterMatch = (G: GameState, result: 'W' | 'D' | 'L', cup = false): void => {
  if (!G.board || G.playerTeamId == null) return;
  const team = G.teams[G.playerTeamId];
  let delta = cup
    ? (result === 'W' ? 1.5 : -0.5)
    : (result === 'W' ? 2.2 : result === 'D' ? 0.2 : -2.4);

  if (!cup && G.week >= 6) {
    const gap = leaguePosition(G, team) - objectiveTarget(G.board.objective);
    delta += gap <= -4 ? 0.8 : gap <= 0 ? 0.4 : gap <= 3 ? -0.4 : -1.2;
  }
  if ((G.budgets[team.id] || 0) < 0) delta -= 1;
  G.board.confidence = clamp(G.board.confidence + delta, 0, 100);
};

/* ================================================================
   JOBS
   ================================================================ */

/**
 * Clubs that would hire the manager right now.
 *
 * @param G    - Game state
 * @param kind - 'rescue' after the sack (modest clubs), 'approach' for a step up
 */
export const findJobOffers = (G: GameState, kind: JobOffer['kind']): JobOffer[] => {
  if (G.playerTeamId == null) return [];
  const current = G.teams[G.playerTeamId];
  const reputation = G.reputation ?? 10;
  const inLeague = G.teams.filter(tm => tm.div >= 1 && tm.div <= NUM_DIVISIONS && tm.id !== current.id);

  if (kind === 'rescue') {
    /* A sacked manager drops a level, or takes a struggler at his old one. */
    const currentDiv = current.div >= 1 ? current.div : NUM_DIVISIONS;
    const willing = inLeague.filter(tm =>
      tm.div > currentDiv || (tm.div === currentDiv && expectedRank(G, tm) > TEAMS_PER_DIV / 2));
    const pool = willing.length >= 3 ? willing : inLeague.filter(tm => tm.div === NUM_DIVISIONS);
    return shuffle([...pool]).sort((a, b) => a.div - b.div).slice(0, 3)
      .map(tm => ({ teamId: tm.id, kind }));
  }

  /* An approach: a bigger job than the one he has, from a club that can stomach his record. */
  const better = inLeague.filter(tm =>
    reputation >= (REPUTATION_FOR_DIV[tm.div] ?? 100)
    && (tm.div < current.div || (tm.div === current.div && squadQuality(tm) > squadQuality(current) + 1.5)));
  return shuffle([...better]).slice(0, 2).map(tm => ({ teamId: tm.id, kind }));
};

/**
 * Sack the manager and line up the clubs willing to take him.
 *
 * @param G      - Game state
 * @param reason - Line for the inbox
 */
export const sackManager = (G: GameState, reason: string): void => {
  if (G.playerTeamId == null || G.sacked) return;
  const team = G.teams[G.playerTeamId];
  G.sacked = true;
  G.reputation = clamp((G.reputation ?? 10) - 10, 0, 100);
  const stint = (G.stints ?? []).find(s => s.toSeason === null);
  if (stint) { stint.toSeason = G.season; stint.exit = 'sacked'; }
  G.jobOffers = findJobOffers(G, 'rescue');
  pushInbox(G, {
    kind: 'board',
    title: `Sacked by ${team.name}`,
    body: `${reason} The board has terminated your contract. A few chairmen still rate you: pick your next club.`,
    done: true,
  });
};

/**
 * Take charge of another club.
 *
 * The old club keeps everything that belonged to it (facilities,
 * sponsor, youth set-up); the manager brings only his ideas.
 *
 * @param G      - Game state
 * @param teamId - The new club
 * @returns False when the move is not possible
 */
export const takeJob = (G: GameState, teamId: number): boolean => {
  const next = G.teams[teamId];
  if (!next || next.div < 1 || teamId === G.playerTeamId) return false;

  const stints = G.stints ?? [];
  const open = stints.find(s => s.toSeason === null);
  if (open) { open.toSeason = G.season; open.exit = open.exit ?? 'moved'; }

  returnLoans(G);
  /* Pick a sensible eleven while the club is still AI-run, then hand it over. */
  autoSelectAI(next, -1);
  G.playerTeamId = teamId;
  G.selectedFormationIdx = next.aiFormation;
  G.tactic = 'balanced';
  G.plan = clonePlan(DEFAULT_PLAN);
  G.facilities = { trainingFacility: 0, youthAcademy: 0, stadium: 0 };
  G.sponsorship = null;
  G.youthProspects = [];
  G.negotiation = null;
  G.loans = [];
  G.ledger = emptyLedger();
  /* Money the old club was paid between seasons stays with the old club. */
  G.ledgerCarry = undefined;
  G.budgets[teamId] = Math.max(G.budgets[teamId] || 0, STARTING_BUDGET_BY_DIV[next.div] ?? 2000);
  G.sacked = false;
  G.jobOffers = [];
  G.stints = [...stints, { teamName: next.name, fromSeason: G.season, toSeason: null }];
  /* Old offers and bids belong to the old job. */
  for (const item of G.inbox ?? []) if (item.choices) item.done = true;
  setSeasonObjective(G, false);
  return true;
};

/* ================================================================
   INBOX EVENTS
   ================================================================ */

const YES_NO = (yes: string, no: string, effect: string): InboxChoice[] => [
  { label: yes, effect: `${effect}:yes` },
  { label: no, effect: `${effect}:no` },
];

/** A possible event: returns false when it does not apply this week. */
type EventMaker = (G: GameState, team: Team) => boolean;

/** Another club bids for one of the manager's players. */
const bidEvent: EventMaker = (G, team) => {
  if (team.players.length <= SQUAD_MIN) return false;
  const listed = team.players.filter(p => p.listed);
  const target = listed.length ? pick(listed) : pick(team.players.filter(p => p.injuredFor <= 0));
  if (!target) return false;
  const buyers = G.teams.filter(tm => tm.div >= 1 && tm.id !== team.id && tm.players.length < SQUAD_MAX
    && Math.abs(tm.div - team.div) <= 1);
  if (!buyers.length) return false;
  const buyer = pick(buyers);
  const factor = target.listed ? 0.8 + Math.random() * 0.25 : 1.05 + Math.random() * 0.45;
  const fee = Math.round((playerMarketValue(target) * factor) / 50) * 50;
  pushInbox(G, {
    kind: 'transfer',
    title: `${buyer.name} bid for ${target.name}`,
    body: `${buyer.name} have offered $${fee.toLocaleString()} for ${target.name} (${target.pos}, ${target.skill}). `
      + `His market value is $${playerMarketValue(target).toLocaleString()}.`,
    choices: YES_NO('Accept the bid', 'Turn it down', 'bid'),
    data: { player: target.name, fee, buyerId: buyer.id },
  });
  return true;
};

/** A local sponsor turns up with a choice. */
const sponsorEvent: EventMaker = (G, team) => {
  const amount = Math.round((GATE_BASE[team.div] ?? 700) * (0.5 + Math.random() * 0.5) / 50) * 50;
  pushInbox(G, {
    kind: 'finance',
    title: 'A local sponsor calls',
    body: `A local firm wants its name on the dugouts. Take $${amount.toLocaleString()} in cash, `
      + 'or have them fund an open day for supporters, which would lift the mood around the squad.',
    choices: [
      { label: `Take the $${amount.toLocaleString()}`, effect: 'sponsor:yes' },
      { label: 'Hold the open day', effect: 'sponsor:no' },
    ],
    data: { amount },
  });
  return true;
};

/** A good player is tired of the bench. */
const unhappyEvent: EventMaker = (G, team) => {
  const quality = squadQuality(team);
  const sulker = team.players.find(p => !p.selected && (p.benchStreak || 0) >= 4 && p.skill >= quality - 1 && p.injuredFor <= 0);
  if (!sulker) return false;
  pushInbox(G, {
    kind: 'squad',
    title: `${sulker.name} wants to play`,
    body: `${sulker.name} has knocked on your door. He has not started for ${sulker.benchStreak} matches and wants to know where he stands.`,
    choices: [
      { label: 'Promise him a start', effect: 'unhappy:yes' },
      { label: 'Tell him to earn it', effect: 'unhappy:no' },
    ],
    data: { player: sulker.name },
  });
  return true;
};

/** A training camp, at a price. */
const campEvent: EventMaker = (G, team) => {
  const cost = Math.round(wageBill(team) * 0.6 / 50) * 50;
  pushInbox(G, {
    kind: 'squad',
    title: 'Training camp on offer',
    body: `Your coaches want to take the squad away for a few days. It would cost $${cost.toLocaleString()}, `
      + 'freshen every player up and sharpen a handful of them.',
    choices: YES_NO('Book the camp', 'Stay at home', 'camp'),
    data: { cost },
  });
  return true;
};

/** The scouts have found a youngster. */
const gemEvent: EventMaker = (G, team) => {
  if (team.players.length >= SQUAD_MAX) return false;
  const pos = pick<Position>(['DC', 'DL', 'DR', 'MC', 'MC', 'ML', 'MR', 'ST', 'ST']);
  const skill = Math.round(clamp(squadQuality(team) - rand(2, 6), 8, 44));
  const fee = Math.round((playerMarketValue({ skill, age: 18 }) * 0.8) / 50) * 50;
  const name = genName(team.country);
  pushInbox(G, {
    kind: 'transfer',
    title: 'Scout report: a youngster worth a look',
    body: `Your scout rates ${name}, an 18-year-old ${pos} (${skill}) playing non-league football. `
      + `His club wants $${fee.toLocaleString()}. Young players improve fast when they play.`,
    choices: YES_NO('Sign him', 'Pass', 'gem'),
    data: { name, pos, skill, fee },
  });
  return true;
};

/** The press smell blood after a bad run. */
const mediaEvent: EventMaker = (G, team) => {
  if ((team.morale ?? 0) > -2) return false;
  pushInbox(G, {
    kind: 'media',
    title: 'The press want answers',
    body: 'After a poor run the reporters are waiting. Back your players in public, or tell them a few home truths?',
    choices: [
      { label: 'Back the players', effect: 'media:yes' },
      { label: 'Hand out home truths', effect: 'media:no' },
    ],
  });
  return true;
};

/** The physio thinks an injured player could be rushed back. */
const physioEvent: EventMaker = (G, team) => {
  const hurt = team.players.find(p => p.injuredFor >= 2);
  if (!hurt) return false;
  pushInbox(G, {
    kind: 'squad',
    title: `${hurt.name}: rush him back?`,
    body: `${hurt.name} is out for ${hurt.injuredFor} more matches. The physio can try an intensive programme. `
      + 'It usually takes a match off the lay-off, but now and then it makes things worse.',
    choices: [
      { label: 'Try the programme', effect: 'physio:yes' },
      { label: 'Let it heal', effect: 'physio:no' },
    ],
    data: { player: hurt.name },
  });
  return true;
};

/** A happy board loosens the purse strings. */
const boardGiftEvent: EventMaker = (G, team) => {
  if (!G.board || G.board.confidence < 78) return false;
  const amount = Math.round((GATE_BASE[team.div] ?? 700) * 0.8 / 50) * 50;
  G.budgets[team.id] = (G.budgets[team.id] || 0) + amount;
  book(G, 'other', amount);
  pushInbox(G, {
    kind: 'board',
    title: 'The chairman is pleased',
    body: `Results have the board smiling. They have released an extra $${amount.toLocaleString()} for you to spend.`,
    done: true,
  });
  return true;
};

const EVENT_MAKERS: readonly EventMaker[] = [
  bidEvent, bidEvent, sponsorEvent, unhappyEvent, unhappyEvent, campEvent, gemEvent, mediaEvent, physioEvent, boardGiftEvent,
];

/**
 * The weekly career tick, run after each league match:
 * expire old decisions, warn or sack, and maybe drop something new
 * on the manager's desk.
 *
 * @param G - Game state
 */
export const weeklyCareerTick = (G: GameState): void => {
  if (G.playerTeamId == null || G.sacked) return;
  const team = G.teams[G.playerTeamId];

  /* Decisions left for more than a week lapse: the answer is "no". */
  for (const item of pendingDecisions(G)) {
    if (item.season !== G.season || item.week < G.week - 1) item.done = true;
  }

  if (G.board) {
    if (G.board.confidence <= BOARD_SACK_AT && G.week > BOARD_GRACE_WEEKS) {
      sackManager(G, 'Results have not been good enough.');
      return;
    }
    if (G.board.confidence < BOARD_WARN_AT && !G.board.warned) {
      G.board.warned = true;
      pushInbox(G, {
        kind: 'board',
        title: 'A warning from the board',
        body: 'The chairman has called. The board is losing patience and expects an immediate improvement in results.',
        done: true,
      });
    } else if (G.board.confidence > BOARD_WARN_AT + 15) {
      G.board.warned = false;
    }
  }

  if (pendingDecisions(G).length < 2 && Math.random() < INBOX_EVENT_CHANCE) {
    /* Try a few times: some events only apply in certain situations. */
    for (const make of shuffle([...EVENT_MAKERS]).slice(0, 4)) {
      if (make(G, team)) break;
    }
  }
};

/**
 * Apply the manager's answer to an inbox item.
 *
 * @param G      - Game state
 * @param id     - Inbox item id
 * @param choice - Index into the item's choices
 * @returns A one-line outcome to show, or null when nothing was done
 */
export const resolveInbox = (G: GameState, id: number, choice: number): string | null => {
  const item = (G.inbox ?? []).find(entry => entry.id === id);
  if (!item || item.done || !item.choices?.[choice] || G.playerTeamId == null) return null;
  const team = G.teams[G.playerTeamId];
  const effect = item.choices[choice].effect;
  const data = item.data ?? {};
  const findPlayer = (): Player | undefined => team.players.find(p => p.name === data.player);
  item.done = true;

  switch (effect) {
    case 'bid:yes': {
      const player = findPlayer();
      const buyer = G.teams[Number(data.buyerId)];
      if (!player || !buyer || team.players.length <= SQUAD_MIN) return 'The deal fell through.';
      const fee = Number(data.fee);
      team.players.splice(team.players.indexOf(player), 1);
      buyer.players.push({ ...player, selected: false, assignedPos: null, listed: false, benchStreak: 0 });
      G.budgets[team.id] = (G.budgets[team.id] || 0) + fee;
      G.budgets[buyer.id] = Math.max(0, (G.budgets[buyer.id] || 0) - fee);
      book(G, 'transfersIn', fee);
      G.transferLog = [...(G.transferLog ?? []), {
        season: G.season, type: 'sell', playerName: player.name, teamId: team.id, teamName: team.name, amount: fee,
      }];
      return `${player.name} joins ${buyer.name} for $${fee.toLocaleString()}.`;
    }
    case 'bid:no':
      return 'Bid rejected.';
    case 'sponsor:yes': {
      const amount = Number(data.amount);
      G.budgets[team.id] = (G.budgets[team.id] || 0) + amount;
      book(G, 'sponsors', amount);
      return `$${amount.toLocaleString()} banked.`;
    }
    case 'sponsor:no':
      team.morale = clamp((team.morale ?? 0) + 2, -10, 10);
      return 'The open day was a hit. Morale is up.';
    case 'unhappy:yes': {
      const player = findPlayer();
      if (player) player.form = clamp((player.form || 0) + 1, -3, 3);
      return player ? `${player.name} leaves your office happy. Do not forget the promise.` : null;
    }
    case 'unhappy:no': {
      const player = findPlayer();
      if (!player) return null;
      if (Math.random() < 0.35) {
        player.listed = true;
        player.form = clamp((player.form || 0) - 1, -3, 3);
        return `${player.name} has asked for a transfer.`;
      }
      trainAttribute(player);
      return `${player.name} took it well and has trained like a man possessed.`;
    }
    case 'camp:yes': {
      const cost = Number(data.cost);
      G.budgets[team.id] = (G.budgets[team.id] || 0) - cost;
      book(G, 'wages', cost);
      for (const p of team.players) p.stamina = Math.min(100, p.stamina + 12);
      for (const p of shuffle([...team.players]).slice(0, 5)) trainAttribute(p);
      return 'The squad comes back fresher and sharper.';
    }
    case 'camp:no':
      return 'Training carries on as usual.';
    case 'gem:yes': {
      const fee = Number(data.fee);
      if (team.players.length >= SQUAD_MAX) return 'The squad is full. The deal is off.';
      if ((G.budgets[team.id] || 0) < fee) return 'You cannot afford him.';
      const youngster = makePlayer(String(data.name), data.pos as Position, Number(data.skill), 18);
      youngster.isAcademy = true;
      team.players.push(youngster);
      G.budgets[team.id] -= fee;
      book(G, 'transfersOut', fee);
      return `${youngster.name} signs and joins the squad.`;
    }
    case 'gem:no':
      return 'You pass on the youngster.';
    case 'media:yes':
      team.morale = clamp((team.morale ?? 0) + 1, -10, 10);
      return 'The dressing room appreciates the support.';
    case 'media:no': {
      const worked = Math.random() < 0.5;
      team.morale = clamp((team.morale ?? 0) + (worked ? 3 : -2), -10, 10);
      return worked ? 'It lit a fire under them. Morale jumps.' : 'It went down badly. Morale drops.';
    }
    case 'physio:yes': {
      const player = findPlayer();
      if (!player) return null;
      const worse = Math.random() < 0.28;
      player.injuredFor = Math.max(0, player.injuredFor + (worse ? 2 : -1));
      return worse ? `A setback. ${player.name} is out for longer.` : `${player.name} is ahead of schedule.`;
    }
    case 'physio:no':
      return 'No risks taken.';
    case 'job:yes': {
      const club = G.teams[Number(data.teamId)];
      return club && takeJob(G, club.id) ? `You are the new manager of ${club.name}.` : null;
    }
    case 'job:no':
      return 'You stay where you are.';
    default:
      return null;
  }
};

/* ================================================================
   SEASON REVIEW
   ================================================================ */

/** Where the manager's club finished, captured before divisions are reshuffled. */
export interface SeasonFinish {
  teamId: number;
  div: number;
  position: number;
}

/**
 * Record the final position. Call before `endOfSeason` moves clubs.
 *
 * @param G - Game state
 */
export const captureFinish = (G: GameState): SeasonFinish | null => {
  if (G.playerTeamId == null) return null;
  const team = G.teams[G.playerTeamId];
  return { teamId: team.id, div: team.div, position: leaguePosition(G, team) };
};

/** Verdict of the review, for the season recap screen. */
export interface SeasonVerdict {
  objective: BoardObjective;
  met: boolean;
  position: number;
  reputationChange: number;
  sacked: boolean;
}

/**
 * The board's end-of-season review: judge the objective, move the
 * manager's reputation, hand out a sack or line up job approaches.
 * Call after `endOfSeason`.
 *
 * @param G      - Game state
 * @param finish - Result of `captureFinish`
 */
export const seasonReview = (G: GameState, finish: SeasonFinish | null): SeasonVerdict | null => {
  if (!finish || !G.board || G.playerTeamId == null || G.sacked) return null;
  const team = G.teams[finish.teamId];
  const { objective } = G.board;
  const met = finish.position <= objectiveTarget(objective);
  const champion = finish.position === 1;
  const promoted = team.div >= 1 && team.div < finish.div;
  const relegated = team.div === 0 || team.div > finish.div;
  const wonCup = G.cup?.championId === team.id;
  const cupFinalist = G.cup?.runnerUpId === team.id;

  let reputation = met ? 4 : -4;
  if (champion) reputation += finish.div === 1 ? 12 : 5;
  if (promoted) reputation += 6;
  if (relegated) reputation -= 6;
  if (wonCup) reputation += 10;
  else if (cupFinalist) reputation += 4;
  G.reputation = clamp((G.reputation ?? 10) + reputation, 0, 100);

  G.board.confidence = clamp(G.board.confidence + (met ? 15 : -15) + (promoted ? 10 : 0) + (relegated ? -20 : 0) + (wonCup ? 10 : 0), 0, 100);

  pushInbox(G, {
    kind: 'board',
    title: met ? 'Season review: target met' : 'Season review: target missed',
    body: `${team.name} finished ${finish.position}${ordinal(finish.position)} in Division ${finish.div}. `
      + `The board asked you to ${OBJECTIVE_TEXT[objective]}. `
      + (met ? 'They are satisfied with your work.' : 'They are not impressed.'),
    done: true,
  });
  if (champion || promoted || wonCup) {
    pushInbox(G, {
      kind: 'award',
      title: 'Manager of the Year shortlist',
      body: `Your season with ${team.name} has been noticed across the game. Your reputation has grown.`,
      done: true,
    });
  }

  let sacked = false;
  if (team.div === 0) {
    sackManager(G, `${team.name} have dropped out of the league.`);
    sacked = true;
  } else if (!met && G.board.confidence < 22) {
    sackManager(G, 'The season fell short of what the board demanded.');
    sacked = true;
  } else {
    for (const offer of findJobOffers(G, 'approach')) {
      const club = G.teams[offer.teamId];
      pushInbox(G, {
        kind: 'board',
        title: `Job offer: ${club.name}`,
        body: `${club.name} (Division ${club.div}) want you as their new manager. `
          + 'Accept and you start next season there. Your current club keeps its squad, facilities and bank balance.',
        choices: [
          { label: `Join ${club.name}`, effect: 'job:yes' },
          { label: 'Stay loyal', effect: 'job:no' },
        ],
        data: { teamId: club.id },
      });
    }
  }
  return { objective, met, position: finish.position, reputationChange: reputation, sacked };
};

/** English ordinal suffix. */
const ordinal = (n: number): string => {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return 'th';
  return ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
};

/**
 * Start-of-season housekeeping for the career layer: new accounts and
 * a new target. Call after `startNewSeason`.
 *
 * @param G - Game state
 */
export const startCareerSeason = (G: GameState): void => {
  /* Open the new accounts with whatever was paid between seasons. */
  G.ledger = { ...emptyLedger(), ...(G.ledgerCarry ?? {}) };
  G.ledgerCarry = undefined;
  for (const item of G.inbox ?? []) if (item.choices) item.done = true;
  if (!G.sacked) setSeasonObjective(G, true);
};
