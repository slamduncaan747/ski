# Alpine Apex

An arcade downhill skiing game for the browser, built with three.js and TypeScript. Carve
through six mountains, from a 2.4 km summit-to-village descent to a terrain park. Race rivals,
pick your line at forks, outrun avalanches, push through whiteouts, gamble on one more rotation,
and spend your winnings on skis and outfits.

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
| Tuck for speed | W or ↑ | Stick up, RT | Hold both sides |
| Brake (with steer: power slide) | S or ↓ | Stick down, LT | Hold a side and drag down |
| Jump: hold to crouch, release to pop | Space | A | Hold both, lift both together |
| Grab, held in the air | Shift, J or K | X, B or RB | Let go of everything |
| Spin and flip in the air | Steer, tuck or brake | Stick | Hold a side to spin, both to backflip |
| Reset to the piste | Q | LB | ↺ |
| Restart the run | R | Y | |
| Pause | Esc or P | Start | ❚❚ |
| Camera | C | Back | |

On touch screens every input is a hold. The edge bites harder the longer you hold a side, so short
holds steer gently. Holding both sides tucks and loads a jump: lift both fingers within a tenth of a
second of each other to pop, or lift one first to roll out of the tuck into a carve without jumping.
In the air the skier straightens up the moment you let go, so every rotation is a bet against the
landing. Settings → Touch switches to the classic layout of drag-to-steer plus on-screen buttons.

Combining a grab with tuck or brake gives a nose or tail grab, and with steering an indy.
Release a jump right at a kicker's lip for a perfect pop. Land straight, and keep moving
between tricks to bank the combo before its timer runs out.

### What makes a run

- **Carve rhythm.** Switching edges at the right moment (not too twitchy, not too lazy) pumps
  speed and builds a rhythm streak; holding one edge too long chatters and scrubs speed.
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

### The career

| Mountain | Stars to unlock | Events |
| --- | --- | --- |
| Bunny Hollow | 0 | Lesson, slalom, snowflake hunt |
| The Long Way Down | 1 | Summit-to-village race, rivals, big-mountain freestyle, village slalom |
| Pinecrest Glades | 3 | Time trial against your ghost, rivals race, giant slalom |
| Sunset Park | 8 | Slopestyle, token lines, rivals race |
| Glacier Gorge | 15 | Avalanche escape, rivals race, time trial |
| The Apex | 24 | Championship, avalanche, freestyle |

Every mountain also has a free ride, with no clock, hidden snowflakes and a secret to find.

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
  game/      App (loop, modes, menus wiring), Run (one event's rules and scoring), save, progress, gear, input
  render/    three.js: renderer and sky, course meshes, skier rigs, particles, camera rig, static-mesh merging
  audio/     WebAudio synth: music, wind, carving, SFX
  ui/        DOM HUD, menus, results, formatting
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
stretches.

Star thresholds are checked by `tests/calibrate.test.ts`, which plays every event with a
"strong" bot (full skill, tricks) and a "casual" one (sloppier lines, never tucks). It requires
that a strong run earns at least one star and that a casual run cannot earn three. Run
`npm run calibrate` after changing a course and set the thresholds against the table it prints.

## Deploying

`.github/workflows/pages.yml` builds and publishes to GitHub Pages on every push to `main`, or
when started by hand. Enable it under **Settings → Pages → Source: GitHub Actions**.
`.github/workflows/ci.yml` runs the checks and the browser smoke test on every push and pull request.

## Credits

Display font: [Anton](https://fonts.google.com/specimen/Anton) by Vernon Adams, under the SIL Open Font License.
