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

### 8. `draw.webp`: full-time draw

- **Size:** 960 x 411
- **Where:** header strip of the full-time report after a draw
- **Safe area:** none
- **Description:** two opponents shaking hands at the centre circle.

```
[house style] Wide strip of two footballers from opposing teams, one in a plain
red kit and one in a plain blue kit, shaking hands at the centre circle after
the final whistle, both tired and muddy. Main action in the vertical middle.
Honours even.
```

### Variations

`matchday`, `victory`, `draw` and `defeat` each have five versions. Add a number
to the file name (`victory-2.webp`) and the game finds it. Every match picks one
at random and never repeats the last one. Add as many as you like. The new ones
were made at 21:9, 1280 wide for match day and 960 wide for results.

| File | Scene |
|---|---|
| matchday-2 | Rainy night, umbrellas on the terrace |
| matchday-3 | Golden late afternoon, low sun, plain flags |
| matchday-4 | Snow through the floodlights, woolly hats |
| matchday-5 | View out of the tunnel, coloured smoke |
| victory-2 | Knee slide to the corner flag |
| victory-3 | Terrace going wild, scarves and ticker tape |
| victory-4 | Dugout erupting, manager leaping |
| victory-5 | Team in a line saluting the stand at sunset |
| draw-2 | Ball on the centre spot of an empty pitch |
| draw-3 | Two managers, a shrug and a handshake |
| draw-4 | Goalmouth scramble, keeper on the ball |
| draw-5 | Two opponents walking off with swapped shirts |
| defeat-2 | Keeper sitting against the post in the rain |
| defeat-3 | Manager alone in the dugout |
| defeat-4 | One fan left on an empty terrace |
| defeat-5 | Muddy players trudging down the tunnel |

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
| `src/art/draw.webp` | 960 x 411 | Full-time, draw |
| `src/art/<slot>-2.webp` to `-5.webp` | 1280 or 960 wide, 21:9 | Variations of matchday, victory, draw, defeat |

## Not covered yet

Club crests, player portraits, flags and the pitch are drawn in code and have no
image slots. Say the word if you want slots for those too.

---

## City marks (club badges)

Every club badge carries a white mark for its city: a landmark, an animal
or a local symbol. The badge shape and colours stay procedural; only the
mark is an image.

- Folder: `src/assets/city-marks/`
- File name: the city slug, lower case, no accents, hyphens for spaces
  (`sao-paulo.webp`, `new-york.webp`, `medellin.webp`)
- Format: 160 x 160 WebP, pure white shape on a transparent background
- A city with no file falls back to the generic motif, so a new club only
  needs one new file

Prompt pattern (1:1):

> Simple bold pictogram icon of **{subject}**. Solid pure white silhouette
> on a solid pure black background. Flat, centered, thick shapes, few
> cut-out details, no text, no letters, no frame, no gradient, no grey.

Then convert brightness to transparency (black becomes clear, white stays
solid), crop to the shape, pad to a square and resize to 160 px.

Keep subjects generic to the city. Do not imitate a real club crest.

| City | Subject | City | Subject |
| --- | --- | --- | --- |
| Barcelona | basilica spires | Madrid | bear and tree |
| Manchester | worker bee | Liverpool | anchor and rope |
| Porto | arch bridge | Lisbon | vintage tram |
| Rome | amphitheatre | Istanbul | domed mosque |
| Berlin | columned city gate | Dortmund | mine headframe |
| Paris | lattice tower | Lyon | lion head |
| São Paulo | cable-stayed bridge | Santos | coffee branch |
| Amsterdam | canal houses | Seoul | palace gate |
| Chicago | elevated train | Los Angeles | palms and sun |
| Vancouver | orca | Toronto | maple leaf |
| Kiev | onion-dome church | Warsaw | mermaid with sword |
| Cairo | pyramids | Montevideo | radiant sun |
| Tokyo | torii and volcano | Beijing | round temple |
| Andorra | mountain peaks | Falklands | penguin |
| Arapiraca | tobacco leaf | Buenos Aires | obelisk |
| Stockholm | three crowns | Melbourne | koala |
| Munich | twin-tower church | Naples | volcano and bay |
| Milan | gothic cathedral | Marseille | fishing sailboat |
| Seville | folding fan | Valencia | orange |
| Glasgow | thistle | Leeds | owl |
| Newcastle | castle keep | Eindhoven | light bulb |
| Prague | bridge tower | Vienna | giant ferris wheel |
| Copenhagen | viking longship | Brussels | sphere lattice |
| Bucharest | triumphal arch | Athens | columned temple |
| Belgrade | fortress gate | Budapest | chain bridge |
| Dublin | harp | Helsinki | domed cathedral |
| Oslo | ski jumper | Zurich | clock tower |
| Geneva | water jet | Bilbao | oak tree |
| Bordeaux | grapes | Frankfurt | bank towers |
| Hamburg | container ship | Leipzig | violin |
| Lille | fleur-de-lis | Monaco | racing car |
| Miami | flamingo | New York | hand with torch |
| Dallas | cowboy hat | Seattle | leaping salmon |
| Atlanta | phoenix | Denver | bison |
| Mexico City | eagle on cactus | Lima | llama |
| Quito | condor | Medellín | orchid |
| Guadalajara | agave | Monterrey | saddle mountain |
| Recife | carnival parasol | Curitiba | araucaria pine |
| Porto Alegre | mate gourd | Belo Horizonte | vaulted chapel |
| Brasília | crown cathedral | Salvador | lighthouse |
| Osaka | castle | Shanghai | sphere tower |
| Busan | seagull and waves | Mumbai | lotus |
| Bangkok | elephant | Jakarta | komodo dragon |
| Riyadh | falcon | Doha | dhow |
| Cape Town | table mountain | Lagos | talking drum |
| Casablanca | star lantern | Accra | cocoa pod |
| Nairobi | giraffe | Sydney | sail-roof hall |
| Perth | swan | Auckland | kiwi |
| Wellington | cable car | Bogota | emerald |
| Santiago | deer on a rock | Zagreb | necktie |
| Tel Aviv | olive branch | Havana | 1950s convertible |
| Caracas | macaw | La Paz | pan flute |
| Asunción | jaguar | Panama City | toucan |
| San José | ox cart wheel | Florianópolis | surfboard and wave |
| Manaus | river dolphin | | |

## Office scenes (facilities and sponsors)

Painted cards for the Office. Same house style as the slots above. The
drawn SVG scenes remain as the fallback when a file is missing.

- Folder: `src/art/office/`
- Facilities: `training-0` to `training-3`, `youth-0` to `youth-3`,
  `stadium-0` to `stadium-3`. 640 x 352 WebP, generated at 16:9.
- Sponsors: `sponsor-small`, `sponsor-medium`, `sponsor-large`.
  480 x 360 WebP, generated at 4:3.
- All scenes: elevated three-quarter view, no text, no logos, no signs.

| File | Scene |
| --- | --- |
| training-0 | Muddy, patchy pitch, leaning goal, wooden shed, chain-link fence |
| training-1 | One tidy pitch, mini goals, cones, small brick changing hut |
| training-2 | Two pitches, floodlights, two-storey gym building |
| training-3 | Four striped pitches, glass performance centre, indoor dome |
| youth-0 | Gravel pitch, jumpers for goalposts, portable cabin, kids in mixed shirts |
| youth-1 | Brick clubhouse, one small pitch, coach with clipboard, matching kits |
| youth-2 | Academy building with dormitory wing, two pitches, floodlights |
| youth-3 | School-like campus, indoor hall, four small pitches |
| stadium-0 | Railed pitch, one small wooden stand, grass banks |
| stadium-1 | Two covered stands, open terraces, short floodlight pylons |
| stadium-2 | Four roofed stands, corner floodlights, big crowd |
| stadium-3 | Two-tier bowl with sweeping roof, packed crowd |
| sponsor-small | Baker shaking hands with a club official outside a corner bakery |
| sponsor-medium | Business owner and official with a plain shirt, factory and vans behind |
| sponsor-large | Executives signing at a boardroom table, skyline at dusk |
