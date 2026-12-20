# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Zodiac Fighter: a browser card-battle prototype written in plain HTML, CSS and JS. There is no build step, no package.json, no linter and no test suite. The whole game is three files: `index.html`, `style.css` and `game.js`. All art is PNG under `Image/`. `Image/Audio/SFX/` holds the sound effect clips and `Image/Audio/Music/` the one looping battle track; both are played from `game.js` via plain `Audio` elements, no Web Audio API.

- **Run:** open `index.html` directly in a browser. A local server is not needed; the code is written to work from `file://`.
- **Verify:** use a headless browser such as Playwright driving system Chrome. Load `index.html` and call the game's globals with `page.evaluate`. All top-level functions and `let`/`const` bindings are reachable from page scripts: `enemies`, `state`, `dom`, `autoPlay`, `waitForTarget`, `performEnemyAttack`, and so on.
  - Top-level `function` declarations can be wrapped or replaced through `window.x = ...`, for example to force a target or log attacks.
  - `const` helpers like `wait` cannot be replaced.
  - `buildEnemies()` rolls a random squad size, so reload the page until `enemies.length` matches what the test needs.
- **In-game debug keys:**
  - `+` / `-` changes every hero's level.
  - Ctrl `+` / `-` changes the shared Franky level by ±5.
  - `B` fills every hero's BE.

All UI text is Thai. Keep new player-facing strings in Thai.

## Architecture

### Fixed design canvas
Everything is laid out in px on a 1920×1080 `#gameRoot`, which `fitGameRoot()` scales with a CSS transform. `getBoundingClientRect()` therefore returns *scaled* screen px. Divide by `currentScale` to get design px before writing `left`, `--dx`, and similar values.

### Game flow
The game flow is async and promise-driven:
- `runGame()` → `buildHeroes()` → `buildEnemies()` → `showEncounter()` → `battleLoop()`.
- Each round in `battleLoop`, every living hero in turn runs `chooseHeroAction`:
  1. Pick a card with `renderPlayerHand`. One hand of 6 is dealt per round (`battleLoop`'s `hand`) and every hero picks from it; a card an earlier hero took is greyed out and labelled with that hero's name (`taken`), and can't be picked again that round.
  2. If the card is that hero's own zodiac (`hero.zodiac`) and BE allows, choose an ultimate with `waitForUltimateChoice` from `hero.moves`.
  3. Pick a target with `waitForTarget`. This is skipped for the `aoe` storm move.
  Then `resolveRound(picks)` runs.
- Each round first shows the "เลือกวิธีต่อสู้!" gate (`waitForCombatMethod`). Esc/Backspace (or the ย้อนกลับ choice) backs out one step through `backHandler` / `GO_BACK`: from target select back to the same hero's card pick (same hand), from a hero's card pick to the previous hero's pick, and from the first hero's card pick to the gate.
- `resolveRound` reveals every living Franky's card. It then runs one turn per actor (every living hero plus every living Franky), ordered by card DEF descending with random tie-breaks. Each enemy attacks a random living hero; a hero whose chosen target already fell attacks another living enemy.
- The game is lost only when every hero is down.
- Every user choice is a Promise resolved by a button or a click.

### Auto-play
Each choice point sets `pendingAuto` to a function that makes that choice randomly. While `autoPlay` is true, `scheduleAuto(ms)` fires it.
- The auto button is one-shot: it can only turn auto-play on.
- `battleLoop` switches auto-play off at game over.
- During the ultimate choice the button is hidden so the message box fits.

### Party (heroes)
- `HERO_DEFS` defines each hero: image folder (`Image/Character/<Name>/`), `zodiac`, ultimate list (`NAMU_MOVES`, `KIERA_MOVES`), sprite `box` size, `castPoint` (wave glow spot in the POWER-1 pose), `chestFrac` (where enemy beams aim), `runFrame` and `normalFrames`.
- `PARTY` lists who fights (max `PARTY_MAX` = 4); `buildHeroes()` places them on `HERO_SLOTS` and builds one panel row each (`buildPartyPanel`).
- Namu: SAGITTARIUS, normal hit PUNCH/KICK, ultimates dash/wave/lightning/storm. Kiera: VIRGO, normal hit = run in (ATTACK) then strike in POWER-1, ultimates wave (POWER-1), lightning (POWER-2), fireball volley (`kind: 'volley'`, `aoe`, POWER-1 pose: `performVolleyAttack` fires one fireball at each living enemy in turn) and heal (`kind: 'heal'`, `ally: true`, POWER-2 pose: refills one living hero's HP to full, picked with `waitForAllyTarget` by clicking a hero's `.hit-zone`; the healed hero blinks via `.heal-glow`). `moveUsable` disables a heal while every living hero is at full HP.
- Move `kind` (`dash` / `wave` / `lightning` / `storm`) decides how an ultimate plays out, not its frame key.
- Effect colour is per hero: `fxColor` in `HERO_DEFS` (`'orange'` default, `'blue'` for Namu) picks the image folders in `FX_DIRS` (`BALL FIRE` / `ELECTRIC` vs `BALL FIRE BLUE` / `ELECTRIC BLUE`) and the `.fx-blue` CSS class that recolours the charge glow and halos.

### Actors
Each entry of `heroes` and of `enemies` share a shape: `{ el, setSprite, idleTimer, idleFrame }`, which is used by `startIdle` and `stopIdle`. Each Franky also carries `name`, `hp`, `slot` (`{left, bottom, z}`), `hitZone` (the only clickable part; `.enemy-fighter` itself is `pointer-events: none`) and a mini HP bar.
- Dead Franky get the `dead` class immediately.
- They get `faded` after `ENEMY_CORPSE_MS`.
- `aliveEnemies()` filters on `hp > 0`.

### Enemy placement
- `ENEMY_GRID_SLOTS` defines 6 fixed spots spread across the right half of the screen.
- Rows alternate counted from the right: the rightmost spot is the **front (lower) row**, the next is the back (upper) row, and so on.
- `enemySlots(count)` picks a random subset. Letters A–F are assigned left to right.

### Movement and reach
- A fighter moves via CSS vars `--dx` / `--dy` (`transform: translate(...)`), through `advance()` and `retreat()`.
- "Reaching" an opponent is pixel-accurate.
  - `SPRITE_BOUNDS` holds pre-measured visible-pixel bounds per sprite. It is hardcoded because canvas `getImageData` is tainted on `file://`.
  - `computeApproachDx` overlaps a fraction of the target's visible body.
  - `computeApproachDy` aligns feet; both sprite sets put feet at ~472/550 of the canvas.
- If you add sprite frames that are used for distance math, measure them and add them to `SPRITE_BOUNDS`. Unknown frames fall back to the full box.

### Depth layering
This part is easy to break. The static stack is enemy back row `Z_BACK_ROW` 2, heroes (see `HERO_SLOTS`, z 2-6), then enemy front row `Z_FRONT_ROW` 6. Effects use z 8 and above. Enemies and effects come after the heroes in the DOM, so at an equal z they draw on top.

Each `HERO_SLOTS` entry has both a `front` boolean (which row it's in, used by movement/attack depth logic to tell a front-row target from a back-row one) and its own static `z` - no two slots share a z, so two heroes standing still (e.g. two overlapping corpses) never need a DOM-order tiebreak. Top to bottom today: Namu (6) > Vichan (4) > the reserved 4th slot (3) > Kiera (2). Namu and Vichan are both `front: true`, so they're treated the same row for the above/under-the-whole-front-row rules below, but each still has its own resting z - Vichan still has to duck behind Namu specifically when their paths cross, since Namu stands deeper within that same row.

While something moves, a `requestAnimationFrame` tracker recomputes its z-index every frame from horizontal overlap with each Franky's or hero's body span (`visibleSpan`/`heroSpan`, based on the idle silhouette):
- `trackAttackerZ`, for a Franky running at the player:
  - A front-row runner passes behind its row-mates.
  - A back-row runner passes over the back row and under the front row.
  - Once the runner is clear of every Franky, it comes up to just over its *target's own* depth (`target.slot.z + 1`) - not a single shared height, so heading for a shallower front-row hero (Vichan) it still stays under a deeper one (Namu) it has to cross. Going for a back-row hero it stays at that hero's own z, under the whole front row either way.
- `trackPlayerZ`, for a hero running at a target (not used for ranged ultimates, which keep the hero's own z):
  - While passing any OTHER hero with a higher static z than its own - a back-row hero passing the front row, or Vichan passing Namu - it ducks behind that hero, at its own z (always lower than any hero it would duck behind, by construction).
  - With a front-row target, the player otherwise passes behind front-row Franky and over the back row.
  - With a back-row target, the player stays at its own z: over the whole back row, under the whole front row.
  - On the target, the player is drawn at `target.slot.z + 1`.
- `trackEffectZ`, for the wave-ultimate fireball: it follows the same depth rules, and a shooter's shot passes behind any hero with a higher static z than the shooter's own (the whole front row, for a back-row shooter; also Namu, for Vichan's own shot) at the shooter's own z. It extrapolates one frame ahead because the fireball moves ~75px per frame.
- Lightning bolts use `target.slot.z + 1`.

These rules came from explicit user requests. Keep them when changing movement or adding effects.

### Combat math
- `levelMult(L) = 1 + (L-1)*0.2`.
- Damage is scaled by `levelMult(attacker) / levelMult(defender)`, so level matters symmetrically for both sides.
- Normal hit: `atk*ratio - def`. It is fully defended when the result is ≤ 0.
- Ultimates: `atk*ratio*mult`.
- BE does not regenerate; only ultimates spend it.

### Layout coupling
The bottom message box has a fixed height. It stacks the message, then the command buttons (`.choice-row`, one per row), then the auto button. The ultimate prompt (message plus 4 buttons) only just fits. If you change font sizes, button padding, the number of choices or message length, re-check that it does not overflow.
