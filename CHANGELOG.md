# Changelog

All notable changes to Park the Bus will be documented in this file.

## [1.4.0] - 2027-01-01

Man of the Match. Careers started in 1.2 or 1.3 carry on. Ratings count from the first match played in 1.4.

### Added
- **Man of the match** on the full-time report, with his rating. Equal ratings go to the winning side, then goals, then assists
- **Rankings** replaces Top Goals: goals, man of the match awards and average rating, filtered by division. An average needs a third of the weeks played to qualify
- **Player profile**: average rating for the last three matches, the season and the career, and man of the match awards
- **Artwork**: five versions each of the match day, win, draw and defeat paintings. No version shows twice in a row

### Changed
- **Match ratings** are fairer across positions. Keepers and defenders gain from a clean sheet and lose for goals conceded, saves count a little less, strikers start lower, and wide players get a small lift. Keepers used to average 7.5 and full backs 6.2; now every position averages between 6.8 and 7.1

### Fixed
- On a phone the full-time report, half-time and bench dialogs use the whole screen instead of the small pitch area
- On a phone the league table, rankings and line-ups fit the screen. The wide tables also pushed the team talk panel off the edge
- Man of the match could go to the second-best player, because a random amount was added to each rating
- Position colours were missing on the match screen and the player profile since the eight positions came in

## [1.3.0] - 2027-01-01

Keeping Up. Careers started in 1.2 carry on.

### Changed
- **Wages** rise 10% with every skill point ($40 a week at skill 30, $104 at 40, $167 at 45) instead of with the square of skill. The discounts after thirty are unchanged
- **AI clubs spend** between seasons: each uses up to 80% of its bank on as many as three signings, each at least two points better than the weakest starter he replaces. Signings come from outside the league, so the free agents on your market are left alone

## [1.2.0] - 2027-01-01

Left, Right and Centre. Old saves are not compatible: start a new career.

### Changed
- **Eight positions**: GK, DL, DC, DR, ML, MC, MR, ST replace GK, DEF, MID, STR. Squads are 2 GK, 2 DL, 4 DC, 2 DR, 2 ML, 4 MC, 2 MR, 4 ST
- **Formations** name every slot. 4-4-2 is DL, DC, DC, DR, ML, MC, MC, MR, ST, ST. Back threes play three DC with wide midfielders
- **Out of position**: another spot in the same line costs 5%, one line away 10%, two lines away is not allowed
- **Specializations** give +5% in the right spot and nothing elsewhere. Playmaker: MC. Creator: ML, MR. Ball winner: DC, MC. Anchor: GK, DC. Target man: ST. Speedster: DL, DR, ML, MR, ST. The old bonus for matching a team tactic is gone
- **Signing fees**: $25,000 for an average player (skill 30) in his prime, 11% more for each skill point above that and 11% less for each point below. Age 21 and under costs 25% more, 29 to 31 costs 20% less, 32 and over 45% less. Selling still returns 65%
- **Gate receipts** are four times higher: $7,600 / $5,800 / $4,200 / $3,000 base per home game in Divisions 1 to 4
- **Prize money, sponsors, cup prizes, parachute and solidarity payments** are six times higher
- **Starting budgets, facility and scouting costs** are eight times higher. Wages and TV money are unchanged

## [1.1.0] - 2026-12-31

The Books Balance. An economy and fitness pass.

### Changed
- **League prize money** by final position replaces the old season-end payout. Champions get $7,000 / $5,000 / $3,500 / $2,500 in Divisions 1 to 4, sliding to a quarter of that for the bottom club. The old payout paid most in Division 4, was sized for a shorter season and never appeared in the accounts
- **Stamina recovery**: 8 points back in the week after playing, 20 for a match sat out, 40 for each further match in a row rested (was a flat 12 for resting and nothing after playing)
- **Sponsors** pay $1,250, $2,000 and $3,750 a season (were $500, $1,000 and $2,000)
- **Wages by age**: 15% less at 31 to 32, 30% less at 33 to 34, 45% less from 35
- **Ageing**: one decline roll a season instead of two stacked rolls
- **Division 3 and 4 income**: base gate up to $1,050 and $750 (were $1,000 and $700), weekly TV money up to $245 and $170 (were $220 and $150)
- **Out of work**: the dashboard shows only the job offers, and the header reads "No club"
- **Club badges** no longer have a pale vertical stripe behind the city mark
- **Season accounts** list facility and scouting spending, and open each season with the prize, sponsor and stadium money paid between seasons

### Fixed
- A cup win showed as a Division 2 runner-up medal on the season recap
- The Office showed the old club's accounts and facilities to a manager without a club
- The season recap and scout report ignored the language setting in places
- The accounts now say when the season sponsor pays, and list stadium income on its own line

## [1.0.0] - 2026-12-31

The Revamp. Old saves are not compatible: start a new career.

### Added
- **City badges**: every one of the 109 clubs carries a mark for its city (an orca for Vancouver, a tram for Lisbon, a harp for Dublin). Custom clubs keep the generic motifs
- **Painted Office**: training ground, youth academy and stadium have a painting for each level, and each sponsor tier has its own scene
- **Bigger world**: 16 clubs per division (64 league clubs), a 30-week season, three up and three down
- **Live match you can manage**: a steppable engine that waits for you. Substitute by clicking a player, change instructions at any minute, watch energy bars drain, follow commentary, stats and the other scores. Pause, 1x / 2x / 4x, or skip and let the assistant finish
- **Player attributes**: control, passing, work rate, speed, shooting, heading, finishing, tackling, aggression, plus goalkeeping. Skill is the weighted total for the position
- **Team instructions**: mentality, pressing, width, tempo and passing sliders, with four presets
- **Tactics board (optional)**: drag each player's area, stretch it, and set his first pass. The board warns about gaps, long passes and stranded forwards
- **Knockout cup**: all 64 clubs, six rounds, fresh draw every round, extra time and penalties, neutral final, prize money and a trophy
- **Career layer**: board objective and confidence, the sack, rescue jobs, approaches from bigger clubs, manager reputation
- **Inbox with decisions**: bids, sponsor offers, unhappy players, training camps, youth gems, media and physio calls
- **Finances**: weekly wages, gate receipts, TV money and a season ledger in the Office
- **Winter transfer window** (weeks 15 to 17) and a transfer list for your own players
- **Cup tab** in the calendar with every round and a roll of honour
- **Art prompt library** in `docs/ART-PROMPTS.md` for generating optional artwork locally

### Changed
- Transfer values, asking prices and budgets rebased so they sit on the same scale as wages and gate money
- Starting budgets depend on the division
- AI clubs list one fringe player each rather than half the squad
- Portuguese and Spanish cover the new screens. Inbox messages and commentary are English only for now

### Removed
- The old replay-only match view and the fixed four-tactic model

## [0.92.0] - 2026-10-12

### Added
- **Possession-based match engine** — matches are generated as a timeline of plays (pass chains ending in a shot or a turnover). Goals, scorers and assists are derived from the shots, so what you see on the pitch is exactly what produced the score. Shot volume and conversion are calibrated to the existing expected-goals model, so tactics, formations, synergies and matchups balance exactly as before
- **Live pitch view** — SVG pitch with both lineups as numbered dots in their formation, passes and shots drawn as lines as they happen, the ball gliding along, goal / saved / wide / blocked banners, red-card dismissals and a shot map that builds up through the match
- **Broadcast scoreboard** — club logos, formation and tactic per side, big score, live clock, possession indicator, HT / FT badge
- **Live match stats** — possession, shots, shots on target and xG under the pitch, and in the full-time summary
- **Chances in the events feed** — saves, misses and blocks appear as muted rows with their xG; goals show the assist
- **Dashboard** — last result and next fixture cards redesigned with club logos and a result-coloured banner

### Changed
- Match replay now advances one minute per tick (about 70 seconds at 1x); 2x and 4x speeds and the skip buttons remain
- Removed the leftover styles from the old synthetic tactical layer

## [0.91.0] - 2026-04-05

### Added
- **Menu locking during match simulation** — navigation is blocked while a match is in progress, preventing the bug where subsequent matches would skip simulation
- **Immersive match screen** — full-screen simulation page with pitch gradient background, goal pulse animations, and match summary at full-time
- **Team talk system** — 12 possible team talks with 5 randomly presented per match; each has unique effects on morale, attack/defense bonuses, stamina drain, yellow card risk, form boost, and more
- **Auto-sub at half-time** — option to automatically substitute the most tired/weakest starters with the best available bench players
- **Glass morphism UI** — semi-transparent card surfaces with backdrop-filter blur applied globally to top bar, nav bar, cards, and overlays
- **Global pitch gradient background** — the match screen's gradient now persists across all views with `background-attachment: fixed`
- **Nav active glow** — subtle green glow on the active navigation button
- **Keyboard shortcut guards** — D/S/T/C/G/M/B/H/R/P keys blocked during match simulation; Space still works for HT/FT continue

### Fixed
- **Simulation skip bug** — removed speed control feature that caused closure state corruption, breaking simulation on subsequent matches
- **Duplicate football emoji** — "Play Week X" button no longer shows two football emojis
- **Match score readability** — score text changed to white with text-shadow for better contrast against the gradient background
- **Build failure** — `activeTeamTalk` made optional on `GameState` so existing test fixtures compile

### Changed
- Half-time and full-time buttons repositioned closer to the match score for easier access on mobile
- Font sizes tightened across breakpoints (15px base, 14px tablet, 13px phone) for better mobile compatibility
- Surface CSS variables switched to semi-transparent `rgba()` values for glass effect
- Light theme receives a soft green gradient variant
- Top bar title font reduced from 1.15rem to 1rem

## [0.90.0] and earlier

See commit history for previous changes.
