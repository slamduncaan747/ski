# Alpine Apex

Kart racing on skis, in the browser, built with three.js and TypeScript. Six racers, four twisty
Mario Kart-style tracks in four different worlds, item boxes, carve turbos, rocket starts, tricks off
kickers and a four-race cup on points. Every 3D model, the character portraits and the item icons are
built in Blender from Python scripts.

## Playing

```bash
npm install
npm run dev
```

Then open the printed URL. `npm run build` writes a static build to `dist/`. Its asset paths are
relative, so it runs from any static host or sub-folder.

### Controls

| Action | Keyboard | Gamepad | Touch |
| --- | --- | --- | --- |
| Carve left / right | A / D or ← / → | Left stick, D-pad | Hold the left or right half of the screen |
| Hop (and trick in the air) | Space, W or ↑ | A, RB, RT | Both thumbs at once (or add the second thumb while carving) |
| Use your item | Shift, E, X or K | X, B, LB, LT | Swipe up anywhere, or tap the item slot |
| Pause | Esc or P | Start | ❚❚ button |

### How to race

- **Carve for turbo.** Hold a turn and sparks build under your skis: blue, then orange, then purple.
  Let go, or flick to the other side, to fire a turbo; longer carves give bigger ones.
- **Rocket start.** Hop just as the countdown hits 1. Hop too early and you stall.
- **Hop and trick.** Hop off a kicker or a crest and you trick in the air; land it for a boost.
  Gap jumps need speed.
- **Items.** Ski through the rainbow ? boxes. Rocket: a long boost. Snowball: flies straight ahead.
  Homing snowball: chases the racer in front. Ice patch: dropped behind you. Racers further back
  roll stronger items.
- **Walls** bounce you off and cost speed; the Summit's ridges have no walls at all.

### The Snowflake Cup

| Track | World | Highlights |
| --- | --- | --- |
| Pinewood Pass | Sunny pine forest | Big Pine Berm, whoops, Slalom Woods, a split around a pine island, covered bridge, frozen pond, Creek Jump |
| Crystal Cavern | Glowing ice cave | Glacier run, a 560° corkscrew down the Great Spiral, crystal slalom, ice pillars, Abyss Jump, frozen river |
| Sunset Canyon | Red-rock desert canyon | Red Rock Twists, the Triple Gap, a trestle bridge over the gorge, the Old Mine, Hoodoo Valley, cliff hairpins |
| Aurora Summit | Night under the aurora | Wall-free Starlight Ridge, three switchbacks, the Ice Village split, Aurora Corkscrew, the Big Leap |

Each race is about two minutes. Points go 15-12-10-8-6-4. You start the first race at the back;
after that the grid lines up by points, leaders last. Three classes: Green Circle, Blue Square and
Black Diamond. Your rating moves with each cup result, and the class that matches it is marked.
Progress, best times and settings are saved in the browser.

## How it works

```
src/
  track/      def.ts (segment language), track.ts (spline ribbon, banking, walls, ground query),
              tracks/*.ts (the four courses)
  sim/        skier.ts (kart-style ski physics), bot.ts (rival driver), race.ts (items, places, finish)
  game/       app.ts (screens and loop), cup.ts (points, grids, rating), input.ts, save.ts, chars.ts
  render/     raceScene.ts, trackView.ts (ribbon, fences, tunnels, props), land.ts (terrain, scatter),
              skierView.ts (procedurally posed rig), camera.ts, sky.ts, fx.ts, themes.ts, assets.ts
  ui/         hud.ts, menus.ts, trackMap.ts, styles.css
  audio/      audio.ts (procedural sound and music, no audio files)
tools/blender/  kit.py, assets.py (every 3D model → src/assets/models/assets.json, glTF),
                icons.py (portraits and item icons → src/assets/icons/*.webp)
```

**Tracks** are written as a list of straights and turns (`S(len)`, `T(deg, radius)`) with features
attached by distance: kickers and gap jumps, rollers, dash pads, item boxes, dividers that split the
road, tunnels, ice and named zones. The engine samples the centre line every metre, eases curvature in
and out, banks the road into the turns, raises lips on walled edges and answers "where am I on the
track?" for any point, which handles spirals that pass over themselves.

**Physics** are the same for you and the rivals. Grip is pure sideways friction, so speed comes from
gravity, carve turbos, pads, rocket starts and landing tricks, never from the banks. Rivals drive the
racing line with the same controls you have; their class sets how cleanly they carve and a small
push or drag, and a light rubber band keeps the pack together.

### Rebuilding the art

Needs Blender 4 with numpy (and python3-pil for the icons):

```bash
blender -b --factory-startup -P tools/blender/assets.py
blender -b --factory-startup -P tools/blender/icons.py
```

`assets.py -- --preview sheet.png [--only pine_a,chalet]` renders a contact sheet of the models.

## Development

```bash
npm run check   # typecheck + lint + unit tests + production build
npm run e2e     # after a build: plays title → race → results in headless Chromium
```

The unit tests check every track for length, total turning and banking, self-overlap, frame sanity,
features, and that rivals of any skill finish it in 85–140 s without falling. They also play whole
races (places, items, rocket starts, class strength) and score cups.

Debug hash parameters: `#race=<track>` (single race), `&autostart`, `&autoplay` (the game drives
for you), `&s=<metres>` (drop the field further down the course), `&fixed` (fixed time step).
