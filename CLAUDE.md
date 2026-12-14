# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Zodiac Fighter: a browser card-battle prototype written in plain HTML, CSS and JS. There is no build step, no package.json, no linter and no test suite. The whole game is three files: `index.html`, `style.css` and `game.js`. All art is PNG under `Image/`. `Image/Audio/` is no longer used, because the music was removed.

- **Run:** open `index.html` directly in a browser. A local server is not needed; the code is written to work from `file://`.
- **Verify:** use a headless browser such as Playwright driving system Chrome. Load `index.html` and call the game's globals with `page.evaluate`. All top-level functions and `let`/`const` bindings are reachable from page scripts: `enemies`, `state`, `dom`, `autoPlay`, `waitForTarget`, `performEnemyAttack`, and so on.
  - Top-level `function` declarations can be wrapped or replaced through `window.x = ...`, for example to force a target or log attacks.
  - `const` helpers like `wait` cannot be replaced.
  - `buildEnemies()` rolls a random squad size, so reload the page until `enemies.length` matches what the test needs.
- **In-game debug keys:**
  - `+` / `-` changes the player level.
  - Ctrl `+` / `-` changes the shared Franky level by ±5.
  - `B` fills BE.

All UI text is Thai. Keep new player-facing strings in Thai.

## Architecture

### Fixed design canvas
Everything is laid out in px on a 1920×1080 `#gameRoot`, which `fitGameRoot()` scales with a CSS transform. `getBoundingClientRect()` therefore returns *scaled* screen px. Divide by `currentScale` to get design px before writing `left`, `--dx`, and similar values.

### Game flow
The game flow is async and promise-driven:
- `runGame()` → `buildEnemies()` → `showEncounter()` → `battleLoop()`.
- Each round in `battleLoop`:
  1. Pick a card with `renderPlayerHand`.
  2. If the card is the player's zodiac (`PLAYER_ZODIAC`) and BE allows, choose an ultimate with `waitForUltimateChoice` from `POWER_MOVES`.
  3. Pick a target with `waitForTarget`. This is skipped for the `aoe` storm move.
  4. Call `resolveRound()`.
- `resolveRound` reveals every living Franky's card. It then runs one turn per actor (the player plus every living Franky), ordered by card DEF descending with random tie-breaks.
- Every user choice is a Promise resolved by a button or a click.

### Auto-play
Each choice point sets `pendingAuto` to a function that makes that choice randomly. While `autoPlay` is true, `scheduleAuto(ms)` fires it.
- The auto button is one-shot: it can only turn auto-play on.
- `battleLoop` switches auto-play off at game over.
- During the ultimate choice the button is hidden so the message box fits.

### Actors
`playerActor` and each entry of `enemies` share a shape: `{ el, setSprite, idleTimer, idleFrame }`, which is used by `startIdle` and `stopIdle`. Each Franky also carries `name`, `hp`, `slot` (`{left, bottom, z}`), `hitZone` (the only clickable part; `.enemy-fighter` itself is `pointer-events: none`) and a mini HP bar.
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
This part is easy to break. The static stack is back row `Z_BACK_ROW` 2, then player `PLAYER_HOME_Z` 4, then front row `Z_FRONT_ROW` 6. Effects use z 8 and above.

While something moves, a `requestAnimationFrame` tracker recomputes its z-index every frame from horizontal overlap with each Franky's body span (`visibleSpan`, based on the idle silhouette):
- `trackAttackerZ`, for a Franky running at the player:
  - A front-row runner passes behind its row-mates.
  - A back-row runner passes over the back row and under the front row.
  - Once the runner is clear of every Franky, it is raised over the player.
- `trackPlayerZ`, for the player running at a target:
  - With a front-row target, the player passes behind front-row Franky and over the back row.
  - With a back-row target, the player stays at z 3: over the whole back row, under the whole front row.
  - On the target, the player is drawn at `target.slot.z + 1`.
- `trackEffectZ`, for the wave-ultimate fireball: it follows the same depth rules. It extrapolates one frame ahead because the fireball moves ~75px per frame.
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
