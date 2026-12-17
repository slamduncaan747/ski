# Alpine Apex

An arcade downhill skiing game for the browser, built with three.js and TypeScript. Carve
through five mountains, race rivals, outrun avalanches, link trick combos in the terrain park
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
| Steer | A / D or ← / → | Left stick, D-pad | Hold the left or right side |
| Speed | W or ↑ (tuck) | Stick up, RT (tuck) | Tap left and right in turn (skate) |
| Brake (with steer: power slide) | S or ↓ | Stick down, LT | Hold a side and drag down |
| Jump: hold to crouch, release to pop | Space | A | Tap both sides together |
| Grab, held in the air | Shift, J or K | X, B or RB | Hold both sides |
| Spin and flip in the air | Steer, tuck or brake | Stick | Hold a side; drag up or down |
| Reset to the piste | Q | LB | ↺ |
| Restart the run | R | Y | |
| Pause | Esc or P | Start | ❚❚ |
| Camera | C | Back | |

On touch screens, each tap is a skating stride: alternate sides, and the faster you tap the faster
you go, with diminishing returns as you near top speed. Two taps that land at almost the same
moment count as a jump, so rushing the rhythm can throw you into the air. Settings → Touch switches
to the classic layout of drag-to-steer plus on-screen buttons.

Combining a grab with tuck or brake gives a nose or tail grab, and with steering an indy.
Release a jump right at a kicker's lip for a perfect pop. Land straight, and keep moving
between tricks to bank the combo before its timer runs out.

### The career

| Mountain | Stars to unlock | Events |
| --- | --- | --- |
| Bunny Hollow | 0 | Lesson, slalom, snowflake hunt |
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
