/**
 * help.ts -- "How to Play" overlay renderer.
 *
 * Builds an accordion-style help overlay with collapsible sections
 * covering all game mechanics: getting started, squad management,
 * formations, tactics, match day, training, transfers, facilities,
 * player lifecycle, form, morale, and more.
 *
 * The first section is opened by default on render.
 */

import type { Settings } from '../../types';

/* ================================================================
   TOGGLE
   ================================================================ */

/**
 * Toggle the help overlay visibility.
 *
 * When opening, calls `renderHelp()` to populate the accordion content.
 *
 * @param settings - User settings (passed to renderHelp for potential i18n)
 */
export function toggleHelp(settings: Settings): void {
  const overlay = document.getElementById('help-overlay');
  if (!overlay) return;

  const visible = overlay.style.display === 'flex';
  overlay.style.display = visible ? 'none' : 'flex';
  if (!visible) renderHelp(settings);
}

/* ================================================================
   RENDER
   ================================================================ */

/**
 * Help section definition.
 */
interface HelpSection {
  /** Section title (shown in the accordion header) */
  title: string;
  /** Section body HTML content */
  content: string;
}

/**
 * Render the help overlay content with accordion sections.
 *
 * Each section is a collapsible panel. Clicking the section title
 * toggles it open/closed via the CSS class `.open`. The first
 * section is opened by default.
 *
 * @param _settings - User settings (reserved for future i18n, currently unused)
 */
export function renderHelp(_settings: Settings): void {
  const body = document.getElementById('help-body');
  if (!body) return;

  const sections: HelpSection[] = [
    {
      title: 'Getting Started',
      content: `
        <p>Welcome to <b>Park the Bus</b>! Pick a team, name your manager, and enter the dugout.</p>
        <p>Your goal is to climb through <b>4 divisions</b> to become the ultimate champion. Manage your squad, set tactics, buy and sell players, and lead your team to glory!</p>
        <p><b>Difficulty</b> affects AI strength, your budget, and training effectiveness:</p>
        <ul>
          <li><b>Easy</b> AI teams 10% weaker, 50% more budget, 30% faster training</li>
          <li><b>Normal</b> Standard settings</li>
          <li><b>Hard</b> AI teams 10% stronger, 25% less budget, 20% slower training</li>
        </ul>
      `,
    },
    {
      title: 'Dashboard',
      content: `
        <p>The dashboard shows your upcoming match, last result, league standing, and any team news (injuries, suspensions, transfers).</p>
        <p>At the end of each season, review the <b>Season Recap</b> showing awards (Golden Boot, best defence, etc.), final standings, and promotion/relegation before starting the next season.</p>
      `,
    },
    {
      title: 'Squad Management',
      content: `
        <p>Select 11 players from your squad. Assign each a <b>formation role</b> using the dropdown. Every squad must have exactly 1 GK.</p>
        <p><b>Stamina</b> drains with every match played, faster at high tempo and high pressing. A player who played gets 8 points back during the week. A player who sat the match out gets 20, and 40 for each further match in a row on the sidelines. Players below 45% risk losing skill, so rotate your squad.</p>
        <p><b>Fresh players</b> () have been benched 3+ matches and get a <b>+10% OVR boost</b> when selected.</p>
        <p><b>Injured</b> () and <b>suspended</b> () players cannot be selected until they recover.</p>
        <p><b>Auto-Pick</b> selects the best 11 for your formation using stamina-weighted skill, form, OOP fit, and freshness. Players below 60% stamina are excluded when possible.</p>
      `,
    },
    {
      title: 'Squad Rules (Auto-Rotation)',
      content: `
        <p>Automate squad rotation with rules on the Squad page:</p>
        <ul>
          <li><b>Rest Tired</b> Automatically bench players below 60% stamina before each match and fill gaps with the best available subs.</li>
          <li><b>Best XI</b> Auto-pick the highest-rated available 11 each week.</li>
        </ul>
        <p>Manual overrides always take priority you can still adjust after rules apply.</p>
      `,
    },
    {
      title: 'Specializations',
      content: `
        <p>Some players have a <b>specialization</b>. Play him in one of his right spots and he performs <b>5% better</b>. Anywhere else he is an ordinary player.</p>
        <table class="help-shortcuts-table" style="font-size:.82rem;margin:8px 0">
          <thead><tr><th>Specialization</th><th>Right spots</th><th>Strong at</th></tr></thead>
          <tbody>
            <tr><td>Playmaker</td><td>MC</td><td>Passing, control</td></tr>
            <tr><td>Creator</td><td>ML, MR</td><td>Control, passing</td></tr>
            <tr><td>Ball Winner</td><td>DC, MC</td><td>Tackling, aggression</td></tr>
            <tr><td>Anchor</td><td>GK, DC</td><td>Work rate, heading</td></tr>
            <tr><td>Target Man</td><td>ST</td><td>Heading, finishing</td></tr>
            <tr><td>Speedster</td><td>DL, DR, ML, MR, ST</td><td>Speed</td></tr>
          </tbody>
        </table>
      `,
    },
    {
      title: 'Formations & Tactics',
      content: `
        <p><b>Formations</b> set how many players play in each of the eight positions: GK, DL, DC, DR, ML, MC, MR and ST. A 4-4-2 is DL, two DC, DR, ML, two MC, MR and two ST. Playing a man out of position costs him:</p>
        <ul>
          <li>Another spot in his own line (DL at DC, ML at MR): -5%</li>
          <li>One line away (defender in midfield, midfielder up front): -10%</li>
          <li>Two lines away (defender up front): cannot play</li>
          <li>GK is locked and cannot play outfield</li>
        </ul>
        <p><b>Team instructions</b> sit above your squad list. Five sliders shape how the eleven plays:</p>
        <ul>
          <li><b>Mentality</b> How far up the pitch the team stands, from Park the Bus to All-Out Attack. Higher means more chances at both ends.</li>
          <li><b>Pressing</b> Press high to win the ball early. It costs energy and leaves space behind.</li>
          <li><b>Width</b> Wide stretches the opponent. Narrow packs the middle.</li>
          <li><b>Tempo</b> Fast means more moves and more mistakes. Patient keeps the ball.</li>
          <li><b>Passing</b> Short is safer. Direct gets forward quickly and loses the ball more often.</li>
        </ul>
        <p>The four <b>presets</b> (Defensive, Balanced, Attacking, Counter) set all five at once. That is all you need to play.</p>
        <p><b>The tactics board</b> is optional. Open it to see each player's area. Click a player, drag his area to move it, drag a corner to stretch it, and click a team-mate to make him the first pass. The board warns you about gaps, long passes and forwards nobody feeds. Reset a player or the whole board at any time.</p>
        <p><b>Attributes decide the duels.</b> Passing and control keep the ball, speed and tackling win it, shooting, heading and finishing score. Work rate slows tiredness. Aggression wins challenges and collects cards.</p>
      `,
    },
    {
      title: 'Match Day',
      content: `
        <p>The match is played live, one minute at a time, and <b>it waits for you</b>. Nothing is decided in advance.</p>
        <ul>
          <li><b>Substitutions</b> Click one of your players in the team list, then pick his replacement. Three per match. Watch the energy bars: tired players lose duels.</li>
          <li><b>Instructions</b> Move a slider or hit a preset at any minute. The change applies from the next move.</li>
          <li><b>Speed</b> Pause, 1x, 2x or 4x. Skip to the end hands the rest of the match to your assistant.</li>
          <li><b>Breaks</b> The match stops at half-time and before extra time so you can take stock.</li>
        </ul>
        <p>The panels show commentary, possession, shots, passing accuracy and the other scores of the day.</p>
        <p><b>Yellow cards</b> accumulate: 5 yellows is a 1-match suspension. A <b>red card</b> leaves you a man down for the rest of the match, plus a ban for the offender.</p>
        <p><b>Cup ties</b> go to extra time and penalties. The final is on neutral ground.</p>
      `,
    },
    {
      title: 'Player Form & On Fire',
      content: `
        <p>Players build <b>form</b> based on results: wins give +1, losses give -1, scoring goals gives an extra +1.</p>
        <p>Form ranges from <b>-3 to +3</b>, each point adjusting effective OVR by \u00B15%:</p>
        <ul>
          <li>= Hot streak (+2 or +3)</li>
          <li>= Cold streak (-2 or -3)</li>
        </ul>
        <p><b>On Fire:</b> Players with form +3 AND 3+ season goals enter "On Fire" status, gaining an additional <b>+8% OVR boost</b> on top of their form bonus.</p>
        <p>Bench players drift toward 0 form each week. Form resets at the start of each season.</p>
      `,
    },
    {
      title: 'Morale',
      content: `
        <p>Team <b>morale</b> ranges from -10 to +10 and affects team strength by <b>\u00B10.5% per point</b> (up to \u00B15% total).</p>
        <ul>
          <li><b>Win:</b> +1 morale</li>
          <li><b>Loss:</b> -1 morale</li>
          <li><b>Derby win:</b> +2 bonus morale on top of the standard win bonus</li>
          <li><b>Promotion:</b> +5 morale boost</li>
          <li><b>Relegation:</b> -5 morale penalty</li>
        </ul>
        <p>Keep winning to build momentum a team on +10 morale is 5% stronger than baseline!</p>
      `,
    },
    {
      title: 'Derby Matches',
      content: `
        <p>Certain teams are <b>local rivals</b>. When they meet, the match is flagged as a <b>Derby</b> (DERBY MATCH banner).</p>
        <p>Derby matches amplify the stakes:</p>
        <ul>
          <li><b>Form changes are doubled</b> wins give +2 form, losses give -2</li>
          <li><b>Derby win morale bonus</b> +2 extra morale on top of the standard +1</li>
        </ul>
        <p>Derbies are high-stakes losing one can tank your squad's form and morale in one blow!</p>
      `,
    },
    {
      title: 'Pressure (Title Race & Relegation)',
      content: `
        <p>In the <b>final 4 weeks</b> of the season, teams in a title race or relegation battle come under <b>pressure</b>:</p>
        <ul>
          <li><b>Title race:</b> Top 3 teams within 6 points of the leader</li>
          <li><b>Relegation battle:</b> Bottom 4 teams within 6 points of safety</li>
        </ul>
        <p>Under pressure:</p>
        <ul>
          <li><b>Form changes are amplified 1.5\u00D7</b> results matter more</li>
          <li><b>Team strength becomes unpredictable</b> \u00B18% random variance (nerves can help or hurt!)</li>
        </ul>
      `,
    },
    {
      title: 'Training System',
      content: `
        <p><b>Training</b> runs automatically each week. Set your focus on the Squad page:</p>
        <ul>
          <li><b>Balanced</b> All players get +8% skill gain chance on top of the 12% base</li>
          <li><b>Fitness</b> Extra stamina recovery (512 points), but skill chance halved</li>
          <li><b>Development</b> +8% skill chance for all; players under 22 get +16% total</li>
        </ul>
        <p><b>Training Facility</b> upgrades add +2% skill chance per level (see Facilities).</p>
        <p><b>Note:</b> AI teams also train each week at a reduced rate, so investing in your training facility gives a competitive edge rather than an insurmountable advantage.</p>
      `,
    },
    {
      title: 'Transfer Market',
      content: `
        <p>Buy free agents to strengthen your squad. Your <b>first signing each season is free</b>!</p>
        <p>Players cost based on their skill level and age. You can also <b>sell</b> unwanted players or <b>loan</b> players (at 30% of market value) to free up budget.</p>
        <p><b>Transfer Deadline:</b> Week 3 is deadline day prices drop 20% and 4 extra free agents appear. No signings after the deadline!</p>
        <p>Budget comes from league prize money, sponsorship, stadium income, and solidarity payments.</p>
      `,
    },
    {
      title: 'Facilities & Sponsorships',
      content: `
        <p>Invest in <b>facilities</b> to gain long-term advantages (3 upgrade levels each):</p>
        <table class="help-shortcuts-table" style="font-size:.82rem;margin:8px 0">
          <thead><tr><th>Facility</th><th>Effect</th><th>Cost (L1/L2/L3)</th></tr></thead>
          <tbody>
            <tr><td>Training Facility</td><td>+2% skill gain chance per level</td><td>5k / 8k / 12k</td></tr>
            <tr><td>Youth Academy</td><td>+1 skill on regens per level</td><td>8k / 13k / 20k</td></tr>
            <tr><td>Stadium</td><td>+150 per home game + 500 season bonus per level</td><td>3k / 5k / 8k</td></tr>
          </tbody>
        </table>
        <p><b>Sponsorships</b> provide income based on your division:</p>
        <ul>
          <li><b>Small:</b> 500/season (Div 4+)</li>
          <li><b>Medium:</b> 1,000/season (Div 3+)</li>
          <li><b>Large:</b> 2,000/season (Div 1 only)</li>
        </ul>
      `,
    },
    {
      title: 'Player Lifecycle & Retirement',
      content: `
        <p>Players develop based on age:</p>
        <ul>
          <li><b>1620:</b> 35% chance of +12 skill per season (peak growth)</li>
          <li><b>2125:</b> Moderate growth, tapering off</li>
          <li><b>2629:</b> Plateau small chance of +1 or -1</li>
          <li><b>3032:</b> 20% chance of decline (-1)</li>
          <li><b>3335:</b> 40% chance of decline (-12)</li>
          <li><b>3637:</b> 60% chance of decline (-12)</li>
        </ul>
        <p>At <b>age 38</b>, players retire and are <b>automatically replaced</b> by a new 18-year-old in the same position. The replacement's skill matches your division (higher divisions = stronger regens). Youth Academy upgrades boost regen skill.</p>
        <p>Watch for and icons next to players approaching retirement.</p>
      `,
    },
    {
      title: 'Promotion & Relegation',
      content: `
        <p>Each division has <b>16 clubs</b> and the season runs <b>30 weeks</b>. The <b>top 3</b> go up and the <b>bottom 3</b> go down.</p>
        <p>Division 1 champions win the league trophy. The bottom 3 of Division 4 are replaced by new clubs.</p>
        <p><b>The Cup</b> runs alongside: all 64 clubs, six knockout rounds, a fresh draw each round. Cup ties are played after league weeks 3, 8, 13, 18, 23 and 28.</p>
        <p><b>The board</b> sets a target each season. Results move their confidence. Let it run out and you are sacked, then you pick a new club from the offers on your desk.</p>
        <p><b>Money</b>: wages go out every week and rise about 10% with each skill point, gate receipts come in at home games, and TV money arrives weekly. The Office shows the season accounts.</p>
        <p>Prize money increases with each division level. Promotion gives +5 morale; relegation gives -5.</p>
      `,
    },
    {
      title: 'Trophy Room',
      content: `
        <p>The Trophy Room tracks your all-time records and milestones:</p>
        <ul>
          <li><b>Season records:</b> Best points, most wins, fewest defeats, best attack, best defence, best goal difference</li>
          <li><b>Match records:</b> Biggest win, biggest defeat, highest-scoring match</li>
          <li><b>Streaks:</b> Longest unbeaten run, longest win streak, consecutive Div 1 seasons</li>
          <li><b>Milestones:</b> Total promotions, relegations, clean sheets, highest power rating</li>
          <li><b>Hall of Fame:</b> All-time career goal scorers for your team</li>
        </ul>
        <p>League-wide records are also tracked can your team set the all-time best?</p>
      `,
    },
    {
      title: 'Sound Effects',
      content: `
        <p>The game uses synthesized sound effects for goals, whistles, cards, and more.</p>
        <p>Adjust the volume using the slider in Settings, or click the /button in the top bar to mute/unmute.</p>
      `,
    },
    {
      title: 'Keyboard Shortcuts',
      content: `
        <p>Use keyboard shortcuts to navigate and play faster:</p>
        <table class="help-shortcuts-table">
          <thead><tr><th>Key</th><th>Action</th></tr></thead>
          <tbody>
            <tr><td><kbd>D</kbd></td><td>Dashboard</td></tr>
            <tr><td><kbd>S</kbd></td><td>Squad</td></tr>
            <tr><td><kbd>T</kbd></td><td>Table</td></tr>
            <tr><td><kbd>C</kbd></td><td>Calendar</td></tr>
            <tr><td><kbd>G</kbd></td><td>Rankings (goals, man of the match, average rating)</td></tr>
            <tr><td><kbd>M</kbd></td><td>Market</td></tr>
            <tr><td><kbd>H</kbd></td><td>History</td></tr>
            <tr><td><kbd>R</kbd></td><td>Trophy Room</td></tr>
            <tr class="help-shortcuts-separator"><td colspan="2"></td></tr>
            <tr><td><kbd>P</kbd></td><td>Play Week / Play Match</td></tr>
            <tr><td><kbd>Space</kbd></td><td>Play Match / Continue (half-time & full-time)</td></tr>
            <tr><td><kbd>Esc</kbd></td><td>Close overlay (Settings, Help, Changelog)</td></tr>
            <tr class="help-shortcuts-separator"><td colspan="2"></td></tr>
            <tr><td><kbd>A</kbd></td><td>Auto-pick squad (Squad view only)</td></tr>
          </tbody>
        </table>
      `,
    },
  ];

  let h = '';
  for (const s of sections) {
    h += `<div class="help-section">` +
      `<div class="help-section-title" onclick="this.parentElement.classList.toggle('open')">${s.title}<span class="help-chevron"></span></div>` +
      `<div class="help-section-body">${s.content}</div>` +
      `</div>`;
  }
  body.innerHTML = h;

  /* Open the first section by default */
  const firstSection = body.querySelector('.help-section');
  if (firstSection) firstSection.classList.add('open');
}
