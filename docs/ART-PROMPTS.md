# Art prompt library

Optional artwork for Park the Bus 1.0. The game runs without any of it: every
screen has a built-in SVG and CSS look. Generate what you like, drop the files
in, rebuild, and the game picks them up.

## How to use

1. Generate an image with the prompt below.
2. Export it at the listed size. WebP is preferred (`.png` and `.jpg` also work).
3. Save it as `src/art/<file name>`. The name must match exactly.
4. Run `npm run build` (or just reload the dev server).

No code changes are needed. The loader is `src/ui/art.ts`. The styles are at the
bottom of `src/styles/revamp.css`.

## House style

Paste this block at the start of every prompt so the set looks like one game.

```
Early 1990s European football management game cover art, hand-painted gouache
and airbrush illustration, slightly grainy print texture, warm floodlight
highlights against deep navy and pitch-green shadows, confident simple shapes,
no photorealism, no 3D render look. No text, no letters, no numbers, no logos,
no badges, no sponsor marks, no real players, no real clubs, no real stadiums.
Faces loosely painted and generic.
```

Negative prompt (if your tool takes one):

```
text, watermark, signature, logo, crest, sponsor, brand, real person likeness,
photograph, 3d render, glossy plastic, lens flare, extra limbs, distorted hands
```

Palette reference (matches the UI):

| Role | Hex |
|---|---|
| Night navy | `#0D1117` |
| Pitch green | `#2A8439` |
| Accent green | `#3FB950` |
| Floodlight amber | `#FFE27A` |
| Warning red | `#F85149` |

## Composition rules

- The UI puts a dark gradient over most images. Keep the subject bold and readable when dimmed.
- Leave the stated safe area calm. Text sits there.
- No small detail. These are shown at modest sizes.

## The slots

### 1. `welcome.webp`: title screen

- **Size:** 1920 x 1080 (16:9)
- **Where:** full background of the welcome screen, behind the title and the club picker
- **Safe area:** centre column, about 40% of the width, stays dark and quiet
- **Description:** a small-town stadium at dusk, seen from behind the dugout. An empty bench, a tactics clipboard, one floodlight on.

```
[house style] Wide view from behind a football dugout at dusk, empty wooden
bench in the foreground with a clipboard and a paper cup, a modest stadium
stand across the pitch, a single floodlight glowing amber, mist over the
grass. Quiet and expectant mood. Centre of the image dark and uncluttered.
```

### 2. `office.webp`: the manager's desk

- **Size:** 1600 x 400 (4:1 banner)
- **Where:** banner above the board, bank, cup and season tiles on the dashboard
- **Safe area:** bottom third fades to dark
- **Description:** a cramped manager's office. Desk, rotary phone, stacked papers, a window onto the pitch.

```
[house style] Panoramic banner of a cramped football manager's office, wooden
desk with a rotary telephone, stacked paper folders, a mug, a magnetic tactics
board on the wall with plain round magnets, a window on the right looking out
onto a floodlit pitch. Lived-in and slightly untidy. Bottom third darker.
```

### 3. `matchday.webp`: scoreboard backdrop

- **Size:** 1600 x 360 (wide banner)
- **Where:** behind the scoreboard and match controls in the live match
- **Safe area:** the whole image is heavily dimmed. Texture and light matter, detail does not
- **Description:** a full stand under floodlights, crowd as blocks of colour, scarves held up.

```
[house style] Wide banner of a packed football stand at night under
floodlights, the crowd painted as loose blocks of colour, plain single-colour
scarves raised, light haze and a few flares of amber light. No readable
banners. Even composition with no single focal point.
```

### 4. `cup.webp`: cup banner

- **Size:** 1600 x 400 (4:1 banner)
- **Where:** top of the Cup tab in the calendar
- **Safe area:** bottom third fades to dark
- **Description:** a silver knockout trophy with plain ribbons on a plinth by the tunnel.

```
[house style] Panoramic banner of a tall silver football trophy with two
handles and plain green and white ribbons, standing on a plinth at the mouth
of a players' tunnel, the pitch and floodlights glowing beyond. Trophy placed
left of centre. No engraving, no text on the trophy.
```

### 5. `sacked.webp`: the sack

- **Size:** 1200 x 500
- **Where:** right-hand side of the "You have been sacked" panel. The left half is covered by the text
- **Safe area:** left 45% is covered. Put the subject on the right
- **Description:** a manager walking out of the stadium gate in the rain with a cardboard box.

```
[house style] A football manager in a long coat seen from behind, walking out
of a stadium gate in light rain, carrying a cardboard box, a single street
lamp, wet tarmac reflections. Figure on the right third of the frame. Left
half dark and empty. Wry rather than tragic mood.
```

### 6. `victory.webp`: full-time win

- **Size:** 880 x 260
- **Where:** header strip of the full-time report after a win
- **Safe area:** none, it is a short strip
- **Description:** players in a huddle, arms up, seen from the stand.

```
[house style] Short wide strip showing a group of footballers in plain kits
celebrating in a huddle, arms raised, painted loosely from a distance, amber
floodlight glow, confetti-like specks of light. Joyful.
```

### 7. `defeat.webp`: full-time loss

- **Size:** 880 x 260
- **Where:** header strip of the full-time report after a defeat
- **Safe area:** none
- **Description:** an empty pitch after the final whistle, one player sitting on the grass.

```
[house style] Short wide strip showing an emptying football pitch after the
final whistle, one footballer in a plain kit sitting on the grass with head
down, long shadows, cold blue light, the stand behind half empty. Quiet.
```

## Suggested generation settings

- Generate at the stated aspect ratio, then downscale to the listed size.
- Three or four candidates per slot is plenty. Pick the one that still reads when darkened to about 25% brightness.
- Target under 250 KB per file after WebP export (quality 75 to 82).

## Checklist

| File | Size | Screen |
|---|---|---|
| `src/art/welcome.webp` | 1920 x 1080 | Title screen |
| `src/art/office.webp` | 1600 x 400 | Dashboard banner |
| `src/art/matchday.webp` | 1600 x 360 | Live match scoreboard |
| `src/art/cup.webp` | 1600 x 400 | Cup tab |
| `src/art/sacked.webp` | 1200 x 500 | Sacked panel |
| `src/art/victory.webp` | 880 x 260 | Full-time, win |
| `src/art/defeat.webp` | 880 x 260 | Full-time, defeat |

## Not covered yet

Club crests, player portraits, flags and the pitch are drawn in code and have no
image slots. Say the word if you want slots for those too.
