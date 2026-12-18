# Alpine Apex

An arcade downhill skiing game for the browser, built with three.js and TypeScript. Carve
through fifteen mountains in six different worlds: snowy alpine valleys, a crystal glacier, a candy
mountain, a haunted wood, a volcano and a rainbow road floating in space, plus a
2.4 km summit-to-village descent, a ski-cross track and a terrain park. Race two cups (four 2-minute
races each, on points, against rivals matched to your rating), dodge snowcats and rolling snowballs, hit boost pads,
pick your line at forks, outrun avalanches, push through whiteouts, gamble on one more rotation,
and spend your winnings on skis and outfits. A built-in admin panel and level editor let you
change any mountain or build your own.

## Playing

```bash
npm install
npm run dev
```

Then open the printed URL. `npm run build` writes a static build to `dist/`. Its asset paths
are relative, so it runs from any static host or sub-folder.

### Controls

| Action | Keyboard | Gamepad | Touch |
| --- | --- | --- | --- |
| Carve | A / D or ← / → | Left stick, D-pad | Hold the left or right side |
| Run straight in a tuck | W or ↑ | Stick up, RT | Let go |
| Brake (with steer: power slide) | S or ↓ | Stick down, LT | Hold a side and drag down |
| Jump: hold to crouch, release to pop | Space | A | Hold both for a beat, lift either |
| Fire your power-up (power races) | E or F | B | Swipe up, or tap the item slot |
| Grab, held in the air | Shift, J or K | X or RB | Let go of everything |
| Spin and flip in the air | Steer, tuck or brake | Stick | Hold a side to spin, both to backflip |
| Reset to the piste | Q | LB | ↺ |
| Restart the run | R | Y | |
| Pause | Esc or P | Start | ❚❚ |
| Camera | C | Back | |

On touch screens every input is a hold. Steering is a turn rate: hold a side and the skis keep
turning that way, harder at low speed; let go and they hold the line, then drift back down the hill.
Run straight and you tuck by yourself.
Holding both sides for a beat loads a jump; lifting either thumb pops it, and a quick switch from
one side to the other never jumps by accident. In the air the skier straightens up the moment you
let go, so every rotation is a bet against the landing. Settings → Touch switches to the classic
layout of drag-to-steer plus on-screen buttons.

Combining a grab with tuck or brake gives a nose or tail grab, and with steering an indy.
Release a jump right at a kicker's lip for a perfect pop. Land straight, and keep moving
between tricks to bank the combo before its timer runs out.

### What makes a run

- **Turbo carves.** Hold one deep, clean carve through a corner and sparks build under your skis:
  blue, then orange. Straighten out (or switch edges) to fire a turbo; orange is the big one.
  Skidding, braking or a lazy half-turn loses the charge.
- **Rocket start.** Crouch (hold both) through the countdown and let go right on GO.
- **Pump the rollers.** Crouch over a crest and let go as you drop down its back side for a burst.
- **Snow.** Groomed piste grips. Ice is fast but slides wide and scrapes. Powder off the piste
  bogs you down under a heavy spray.
- **Close calls.** Skimming a tree or rock triggers a slow-motion flash and a chime, a speed
  burst and combo points. Chain them for a multiplier. Clean carves, landings and close calls
  fill the **flow** meter, which pulls the camera back and raises your top speed.
- **The greed mechanic.** Each full rotation in the air adds ×1 to that trick's multiplier.
  The landing ring shows how long until you touch down. Still rotating when it runs out means
  over-rotating, a wipeout that loses the whole combo.
- **Forks.** The mountain splits around forested ridges: a wide groomed lane lined with coins, or a
  tight icy chute, rock-lined and nearer the fall line, with a ×2 gate or a chest. The chute is
  faster if you hold it.
- **Zones.** Longer mountains are built from named zones that change the pressure: exposed
  ridges, dense timberline, whiteouts where glowing beacons are all you can see, and avalanche
  sections that release behind you and chase you to the bottom.
- **Set pieces.** Glowing boost pads fire you forward. Snowcats groom back and forth across the
  run and giant snowballs roll down from the trees: dodge them, or jump clean over one for a
  hurdle bonus. Berms bank the turns on the ski-cross track and whoops send you airborne.
- **Power races.** Ski through rainbow **?** boxes to roll an item, then swipe up (E on a
  keyboard) to fire it: a rocket boost, a triple rocket, a homing snowball, an ice slick dropped
  behind you, a shield, or a bomb that lands on the leader. Rivals use them on you too. A hit is a
  stumble (some speed and your turbo charge), never a wipeout, so items shake a race up without
  deciding it. Rivals ride the same physics and controls you do, on your skis.
- **Cups.** Four races back to back, points for every finish (15, 12, 10, 8, 6, 4). Your rating
  rises when you win and falls when you lose, and sets how sharp the next field rides. Finish the
  Frost Cup to open the Star Cup, whose fields ride a little sharper.
- **Worlds.** Every cup mountain is its own world with its own trees, rocks, ground, sky, particles
  and hazards: lollipops and chocolate ponds, gravestones and drifting ghosts that knock you off
  balance, rivers of lava you jump from launch ramps, and a road in space with nothing past its
  edges. Ride off it and you are fished back on.
- **Set pieces of the cup mountains.** Ice caves with a luge chute through them, a rock tunnel,
  switchbacks, an alpine village with footbridges and a ski jump, and a glacier rift of crevasses
  you clear with speed or cross on a snow bridge.

### The career

| Mountain | Stars to unlock | Events |
| --- | --- | --- |
| Bunny Hollow | 0 | Lesson, slalom, snowflake hunt, Bunny Brawl power race |
| Frostbite Caves | 0 | Frost Cup race 1: two ice caves with luge chutes; power race, time trial |
| Avalanche Pass | 0 | Frost Cup race 2: switchbacks, a rock tunnel, an avalanche at your heels |
| Alpine Village | 0 | Frost Cup race 3: two village streets, a chairlift and a ski jump |
| Glacier Rift | 0 | Frost Cup race 4: crevasses, a luge, a whiteout and a cave |
| Sugar Rush | Frost Cup | Star Cup race 1: gumdrop whoops, lollipop sweepers, chocolate ponds, three wafer ramps |
| Spooky Hollow | Frost Cup | Star Cup race 2: a narrow haunted trail, ghosts, a graveyard slalom, a bone bridge, a crypt |
| Magma Run | Frost Cup | Star Cup race 3: lava rivers to jump, obsidian glass, lava bombs, a caldera tunnel |
| Star Road | Frost Cup | Star Cup final: a rainbow road in space, gap jumps, a split into two ribbons, a spiral |
| The Long Way Down | 1 | Summit-to-village race, rivals, Summit Showdown power race, big-mountain freestyle, village slalom |
| Pinecrest Glades | 3 | Time trial against your ghost, rivals race, giant slalom |
| Thunder Cross | 5 | Thunder Cup power race, ski-cross heat, time trial |
| Sunset Park | 8 | Slopestyle, token lines, rivals race |
| Glacier Gorge | 15 | Avalanche escape, rivals race, time trial, Ice Wars power race |
| The Apex | 24 | Championship, avalanche, freestyle |

Every mountain also has a free ride, with no clock, hidden snowflakes and a secret to find.

### Admin panel and level editor

**⚙ Admin & level editor** on the title screen opens the admin panel:

- **Cheats:** unlock everything, god mode (no wipeouts), autopilot (a bot skis for you), your top
  speed, rival pace and how fast power-race boxes refill. Also: grant coins, award every star, reset
  progress.
- **Levels:** edit any built-in mountain (your changes sit on top of it, and *Reset to original*
  drops them), make a new level, or import one.

The editor shows the run top-down and straightened along its centreline, drawn the way you see it
skiing down: the summit at the top and your left on the left. The strip on the right is the whole
run with its real bends; tap or drag it to jump. Pick a tool (kicker, rail, boost pad, snowcat,
rolling snowball, coin trail, rock, tree island, ice, whoops, berm, fork, zone) and tap the run to
place it. Tap anything to select it, drag its handles to move or reshape it, and tune it in the
sheet below. The course panel (tap the name) sets the name, sky, length, piste width, steepness,
twistiness, bumps and forest density, and adds or removes events. **Auto-set star targets** lets
bots ride each event and sets the thresholds from their results. **▶ Test** saves the level and
drops you (or a bot) into free ride or any of its events; quitting brings you back to the editor.
Levels export and import as JSON, so you can move them between devices.

Edits and custom levels live in local storage under `alpine-apex-levels-v1`. Custom levels have
ids starting with `x-`, and their stars never count towards the career.

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with hot reload |
| `npm run check` | Typecheck, lint, unit tests and production build (what CI runs) |
| `npm test` | Unit tests, including the course calibration |
| `npm run calibrate` | Prints the calibration table: bot results against every event's star thresholds |
| `npm run e2e` | Browser smoke test against `dist/` (needs Playwright, see below) |

Append `#debug` to the URL for an FPS and draw-call readout and a `window.__app` handle. Press
`` ` `` to toggle the readout. In the console, `__app.autopilotOn = true` hands the skis to the
bot and `__app.timeScale = 4` fast-forwards the game.

The end-to-end test boots the game in headless Chromium, plays the lesson on autopilot, then checks
the results screen, the saved progress, the map and pausing, and fails on any console error.
Screenshots go to `e2e/out/`.

```bash
npm i --no-save playwright && npx playwright install chromium
npm run build && npm run e2e
```

### Layout

```
src/
  core/      math helpers, seeded RNG
  world/     pure data: courses, themes, terrain heightfield, obstacles, kickers, rails, gates
  sim/       headless 60 Hz skier physics, trick scoring, the bot that drives rivals and autopilot
  game/      App (loop, modes, menus wiring), Run (one event's rules and scoring), Power (power-race items),
             levels (registry of built-in, edited and custom levels), autorun (headless bot runs), save, progress, gear, input
  render/    three.js: renderer and sky, course meshes, skier rigs, particles, camera rig, static-mesh merging
  audio/     WebAudio synth: music, wind, carving, SFX
  ui/        DOM HUD, menus, results, level editor, formatting
tests/       Vitest unit tests and the calibration suite
e2e/         Playwright smoke test
```

The simulation never touches three.js or the DOM. `World`, `Skier`, `Bot` and `Run` are plain
TypeScript and run headless in the tests. The render layer reads their state each frame and
interpolates between fixed steps, and `App` wires the pieces together.

### Adding or tuning a course

Courses are data, in `src/world/courses/*.ts`. A `CourseDef` describes the centreline, the slope
profile (`slopes: [z, gradient]`), terrain features (cliffs, gullies, mounds, rollers, pipes),
kickers, rails, trees, props and its events. Register it in `src/world/courses/index.ts`.

Bigger mountains add `zones` (`open` ridges, `whiteout`, `avalanche`, forest density), `fork`
features with a chute and a groomed lane, `ice` patches, and `alt` for the altitude readout.
`src/world/courses/summit.ts` uses all of them. Keep slalom gates and pickup lines out of fork
stretches. Set pieces are `boosts`, `movers` (snowcats and rolling snowballs), `berm` features and
course-wide `coins` trails; `src/world/courses/thunder.ts` shows them, and generates its berms from
the centreline's curvature. A `power` event can set its own `boxes` rows.

You can also build a course in the in-game editor, export it as JSON and paste the object into a
course file: the shape is the same, except that the theme is stored by name.

Star thresholds are checked by `tests/calibrate.test.ts`, which plays every event with a
"strong" bot (full skill, tricks) and a "casual" one (sloppier lines, never tucks). It requires
that a strong run earns at least one star and that a casual run cannot earn three. Power races
are chaotic by design, so they are judged over eight seeds: the strong bot must average at least
one star and beat the casual one, which may win at most twice. Run `npm run calibrate` after
changing a course and set the thresholds against the table it prints.

## Deploying

`.github/workflows/pages.yml` builds and publishes to GitHub Pages on every push to `main`, or
when started by hand. Enable it under **Settings → Pages → Source: GitHub Actions**.
`.github/workflows/ci.yml` runs the checks and the browser smoke test on every push and pull request.

## Credits

Display font: [Anton](https://fonts.google.com/specimen/Anton) by Vernon Adams, under the SIL Open Font License.
