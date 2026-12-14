/* ===================== Zodiac Fighter - battle scene prototype ===================== */

// ---------- scale the fixed 1920x1080 design canvas to fit the window ----------
let currentScale = 1;
function fitGameRoot() {
  const root = document.getElementById('gameRoot');
  currentScale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  root.style.transform = `scale(${currentScale})`;
}
window.addEventListener('resize', fitGameRoot);
fitGameRoot();

// ---------- asset helpers ----------
const ZODIACS = [
  'ARIS', 'TAURUS', 'GEMINI', 'CANCER', 'LEO', 'VIRGO',
  'LIBRA', 'SCORPIO', 'SAGITTARIUS', 'CAPRICORN', 'AQUARIUS', 'PISCES'
];
const NUMBER_WORDS = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];

const PLAYER_ZODIAC = 'SAGITTARIUS';

const P_IMG = (f) => `Image/Maries/${f}.png`;
const E_IMG = (f) => `Image/Franken/FRANKEN_${f}.png`;
const C_IMG = (f) => `Image/Card/${f}.png`;

function numTopSrc(n) { return C_IMG(`${NUMBER_WORDS[n - 1]}-TOP`); }
function numBotSrc(n) { return C_IMG(`${NUMBER_WORDS[n - 1]}`); }

// ---------- ultimate move definitions ----------
const POWER_MOVES = [
  { key: 'POWER-3', label: 'พุ่งชน', cost: 20, mult: 1.3 },
  { key: 'POWER-1', label: 'คลื่นพลัง', cost: 40, mult: 1.6 },
  { key: 'POWER-2', label: 'สายฟ้า', cost: 60, mult: 2.0 },
  // hits every living Franky at once with its own bolt; uses the lightning pose (POWER-2)
  { key: 'STORM', pose: 'POWER-2', label: 'พายุสายฟ้า', cost: 90, mult: 1.5, aoe: true },
];

// ---------- state ----------
const state = {
  player: { name: 'Amnuay', level: 1, hp: 100, maxHp: 100, be: 100, maxBe: 100 },
  // shared level for every Franky (ctrl +/-); each Franky's own HP lives in `enemies`
  enemy: { level: 1 },
};

// ---------- enemy squad: 1-6 Franky, random count AND random spots each new game ----------
const ENEMY_MIN = 1;
const ENEMY_MAX = 6;
let enemyCount = ENEMY_MAX; // re-rolled in buildEnemies() at the start of every game
const ENEMY_MAX_HP = 50;
const ENEMY_SIZE = 384;          // px, square sprite box - same size as the player
const ENEMY_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
// ENEMY_MAX fixed spots spread evenly across the RIGHT half of the screen only. Each game picks
// a random set of them (all 6 when the squad is full), then letters A, B, C... go left to right.
// Rows alternate per spot, counted from the right: the rightmost spot is front row (lower, drawn
// in front), the next one back row (higher, drawn behind), etc. Same-row spots are 2 steps
// (~255px) apart > Franky's ~169px body width; front/back neighbours overlap a little and the
// front row is drawn (and clicked) on top there.
// leftmost spot: Franky's visible body (from 28% of its box) starts right at the screen centre (960)
const ENEMY_FIRST_LEFT = 852;
// rightmost spot (front row): its head tag still ends left of the enemy reveal card (x >= 1742)
const ENEMY_LAST_LEFT = 1490;
const ENEMY_STEP = (ENEMY_LAST_LEFT - ENEMY_FIRST_LEFT) / (ENEMY_MAX - 1); // ~128px
// layer stack (effects start at z 8):  back row 2 < player 4 < front row 6
// A Franky running out to attack, while it is passing other Franky (see trackAttackerZ):
//  - front (lower) row runner: goes BEHIND its row-mates (B stays on top of D when D runs past it)
//  - back (upper) row runner: goes OVER its back-row mates (E runs over C and A) but still
//    behind the whole front row
// and only once it is clear of them all does it come up over Amnuay.
const Z_BACK_ROW = 2;
const PLAYER_HOME_Z = 4;
const Z_FRONT_ROW = 6;
const Z_BACK_RUNNER = 5;   // back-row attacker passing Franky: over the back row, under the front row
const Z_FRONT_RUNNER = 5;  // front-row attacker passing Franky: under its row-mates, over the back row
const Z_ATTACKER_CLEAR = 7; // attacker clear of every Franky: over Amnuay
const ENEMY_GRID_SLOTS = Array.from({ length: ENEMY_MAX }, (_, i) => {
  const fromRight = ENEMY_MAX - 1 - i;
  const front = fromRight % 2 === 0;
  return {
    left: Math.round(ENEMY_LAST_LEFT - fromRight * ENEMY_STEP),
    bottom: front ? 35 : 185,
    z: front ? Z_FRONT_ROW : Z_BACK_ROW,
  };
});
function enemySlots(count) {
  const pool = ENEMY_GRID_SLOTS.slice();
  for (let i = pool.length - 1; i > 0; i--) { // shuffle, then take the first `count` spots
    const j = rand(0, i);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count).sort((p, q) => p.left - q.left);
}
let enemies = [];
let currentTarget = null; // the Franky shown in the top-right panel

// ---------- dom refs ----------
const dom = {
  playerLevel: document.getElementById('playerLevel'),
  enemyLevel: document.getElementById('enemyLevel'),
  playerHpFill: document.getElementById('playerHpFill'),
  playerHpNum: document.getElementById('playerHpNum'),
  playerBeFill: document.getElementById('playerBeFill'),
  playerBeNum: document.getElementById('playerBeNum'),
  enemyName: document.getElementById('enemyName'),
  enemyLayer: document.getElementById('enemyLayer'),
  enemyHpFill: document.getElementById('enemyHpFill'),
  enemyHpNum: document.getElementById('enemyHpNum'),
  encounterBanner: document.getElementById('encounterBanner'),
  playerRevealSlot: document.getElementById('playerRevealSlot'),
  enemyRevealSlot: document.getElementById('enemyRevealSlot'),
  playerFighter: document.getElementById('playerFighter'),
  playerSprite: document.getElementById('playerSprite'),
  fireballFx: document.getElementById('fireballFx'),
  lightningFx: document.getElementById('lightningFx'),
  screenFlash: document.getElementById('screenFlash'),
  battleArea: document.querySelector('.battle-area'),
  messageText: document.getElementById('messageText'),
  autoBtn: document.getElementById('autoBtn'),
  choiceRow: document.getElementById('choiceRow'),
  cardRow: document.getElementById('cardRow'),
};

// ---------- small utils ----------
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function setMessage(text) { dom.messageText.textContent = text; }

function renderBars() {
  dom.playerLevel.textContent = state.player.level;
  dom.enemyLevel.textContent = state.enemy.level;
  dom.playerHpFill.style.width = `${(state.player.hp / state.player.maxHp) * 100}%`;
  dom.playerHpNum.textContent = `${Math.max(0, state.player.hp)}/${state.player.maxHp}`;
  dom.playerBeFill.style.width = `${(state.player.be / state.player.maxBe) * 100}%`;
  dom.playerBeNum.textContent = `${state.player.be}/${state.player.maxBe}`;
  enemies.forEach((e) => {
    e.hpFill.style.width = `${(e.hp / e.maxHp) * 100}%`;
  });
  const t = currentTarget;
  if (t) {
    dom.enemyName.textContent = t.name;
    dom.enemyHpFill.style.width = `${(t.hp / t.maxHp) * 100}%`;
    dom.enemyHpNum.textContent = `${Math.max(0, t.hp)}/${t.maxHp}`;
  }
}

// a knocked-out Franky lies on the ground for ENEMY_CORPSE_MS, then slowly fades away
const ENEMY_CORPSE_MS = 7000;
function killEnemy(e) {
  stopIdle(e);
  e.setSprite('DEAD');
  e.el.classList.add('dead');
  const el = e.el;
  // if a new game rebuilds the squad first, this element is already gone and the fade is harmless
  setTimeout(() => el.classList.add('faded'), ENEMY_CORPSE_MS);
}

function aliveEnemies() { return enemies.filter((e) => e.hp > 0); }

function buildEnemies() {
  enemies.forEach((e) => stopIdle(e));
  dom.enemyLayer.innerHTML = '';
  enemyCount = rand(ENEMY_MIN, ENEMY_MAX);
  enemies = enemySlots(enemyCount).map((slot, i) => {
    const el = document.createElement('div');
    el.className = 'fighter enemy-fighter';
    el.style.left = `${slot.left}px`;
    el.style.bottom = `${slot.bottom}px`;
    el.style.zIndex = String(slot.z);
    el.innerHTML = `
      <div class="sprite-wrap"><img src="${E_IMG('IDLE-1')}" alt="Franky ${ENEMY_LETTERS[i]}"></div>
      <div class="enemy-tag">
        <span class="enemy-tag-name">${ENEMY_LETTERS[i]}</span>
        <div class="mini-hp"><div class="mini-hp-fill"></div></div>
      </div>
      <div class="hit-zone"></div>`;
    dom.enemyLayer.appendChild(el);
    const img = el.querySelector('.sprite-wrap img');
    return {
      name: `Franky ${ENEMY_LETTERS[i]}`,
      hp: ENEMY_MAX_HP, maxHp: ENEMY_MAX_HP,
      slot, el, img,
      hpFill: el.querySelector('.mini-hp-fill'),
      hitZone: el.querySelector('.hit-zone'),
      idleTimer: null, idleFrame: 1,
      setSprite(frame) { img.src = E_IMG(frame); },
    };
  });
  currentTarget = enemies[0];
}

// ---------- level test controls ----------
// plain "+" / "-": Amnuay's level ±1 (1-99)
// ctrl + "+" / "-": Franky's level ±5 (1-99)
// both levels scale damage the same way (see levelMult in combat math)
function flashLevel(el) {
  el.classList.remove('flash');
  void el.offsetWidth;
  el.classList.add('flash');
}
window.addEventListener('keydown', (e) => {
  if (e.key !== '+' && e.key !== '=' && e.key !== '-' && e.key !== '_') return;
  const isPlus = (e.key === '+' || e.key === '=');

  if (e.ctrlKey) {
    e.preventDefault(); // don't let the browser zoom on ctrl +/-
    state.enemy.level = clamp(state.enemy.level + (isPlus ? 5 : -5), 1, 99);
    flashLevel(dom.enemyLevel);
    renderBars();
    setMessage(`ทดสอบ: Franky Level ${state.enemy.level}`);
    return;
  }

  state.player.level = clamp(state.player.level + (isPlus ? 1 : -1), 1, 99);
  flashLevel(dom.playerLevel);
  renderBars();
});

// ---------- BE test control: "B" fills Amnuay's BE to max (BE no longer regenerates on its own) ----------
window.addEventListener('keydown', (e) => {
  if (e.key !== 'b' && e.key !== 'B') return;
  state.player.be = state.player.maxBe;
  renderBars();
  setMessage('ทดสอบ: เติม BE เต็ม!');
});

// ---------- idle animation loop ----------
// an "actor" is the player or one Franky: { el, setSprite(frame), idleTimer, idleFrame }
const playerActor = {
  el: dom.playerFighter,
  setSprite(frame) { dom.playerSprite.src = P_IMG(frame); },
  idleTimer: null, idleFrame: 1,
};

function startIdle(actor) {
  stopIdle(actor);
  actor.idleTimer = setInterval(() => {
    actor.idleFrame = actor.idleFrame === 1 ? 2 : 1;
    actor.setSprite(`IDLE-${actor.idleFrame}`);
  }, 650);
}
function stopIdle(actor) {
  if (actor.idleTimer) clearInterval(actor.idleTimer);
  actor.idleTimer = null;
}
function startAllIdle() {
  startIdle(playerActor);
  aliveEnemies().forEach(startIdle);
}

// ---------- card generation ----------
function generateCard() {
  return {
    zodiac: ZODIACS[rand(0, ZODIACS.length - 1)],
    atk: rand(1, 9),
    def: rand(1, 9),
  };
}
function generateHand(n) {
  return Array.from({ length: n }, generateCard);
}

function buildCardFaceContent(card) {
  return `
    <img class="card-layer" src="${C_IMG('CARD')}">
    <img class="card-layer" src="${C_IMG(card.zodiac)}">
    <img class="card-layer" src="${numTopSrc(card.atk)}">
    <img class="card-layer" src="${numBotSrc(card.def)}">
  `;
}

function createFlipCard() {
  const outer = document.createElement('div');
  outer.className = 'card-flip-outer';
  outer.innerHTML = `
    <div class="card-flip-inner">
      <div class="card-face card-back"><img class="card-layer" src="${C_IMG('BACK-CARD')}"></div>
      <div class="card-face card-front"></div>
    </div>
  `;
  return outer;
}

// six face-down cards sitting ready, before the hand is actually dealt/known
function renderFacedownDeck(n) {
  dom.cardRow.innerHTML = '';
  for (let i = 0; i < n; i++) {
    const outer = createFlipCard();
    outer.style.animationDelay = `${i * 0.06}s`;
    outer.classList.add('deck-wait');
    dom.cardRow.appendChild(outer);
  }
}

// ---------- choice helpers (button-driven promises) ----------
function showChoices(options) {
  // options: [{label, onClick, disabled, cls}]
  dom.choiceRow.innerHTML = '';
  options.forEach((opt) => {
    const btn = document.createElement('button');
    btn.className = 'choice-btn' + (opt.cls ? ' ' + opt.cls : '');
    btn.textContent = opt.label;
    if (opt.disabled) btn.disabled = true;
    btn.addEventListener('click', opt.onClick);
    dom.choiceRow.appendChild(btn);
  });
}
function clearChoices() { dom.choiceRow.innerHTML = ''; }

function waitForIntroChoice() {
  return new Promise((resolve) => {
    showChoices([
      { label: 'ต่อสู้', onClick: () => { clearChoices(); resolve(); } },
      { label: 'ใช้ของ', disabled: true, onClick: () => {} },
      { label: 'หนี', disabled: true, onClick: () => {} },
    ]);
  });
}

function renderPlayerHand(hand) {
  // reuse the face-down deck already sitting on the table if it matches, otherwise deal a fresh one
  let outers = [...dom.cardRow.children];
  const reusable = outers.length === hand.length
    && outers.every((o) => o.classList.contains('card-flip-outer') && !o.querySelector('.card-flip-inner').classList.contains('flipped'));
  if (!reusable) {
    renderFacedownDeck(hand.length);
    outers = [...dom.cardRow.children];
  }

  return new Promise((resolve) => {
    outers.forEach((outer, i) => {
      outer.classList.remove('deck-wait', 'disabled', 'selected'); // reset in case this card was closed from last round
      const card = hand[i];
      const inner = outer.querySelector('.card-flip-inner');
      outer.querySelector('.card-front').innerHTML = buildCardFaceContent(card);

      setTimeout(() => inner.classList.add('flipped'), 200 + i * 90);

      // assigning (not addEventListener) so reused cards don't pile up stale handlers round after round
      outer.onclick = () => {
        if (outer.classList.contains('disabled')) return;
        if (!inner.classList.contains('flipped')) return;
        outers.forEach((o) => o.classList.remove('selected'));
        outer.classList.add('selected');
        outers.forEach((o) => o.classList.add('disabled'));
        resolve(card);
      };
    });
  });
}

function waitForUltimateChoice() {
  return new Promise((resolve) => {
    const pick = (move) => { pendingAuto = null; clearChoices(); showAutoBtn(true); resolve(move); };
    const opts = POWER_MOVES.map((move) => ({
      label: `${move.label} (${move.cost} BE)`,
      cls: 'power-opt',
      disabled: state.player.be < move.cost,
      onClick: () => pick(move),
    }));
    setMessage('ท่าไม้ตาย! เลือกท่าที่จะใช้');
    showAutoBtn(false); // keep the box to message + 4 moves so the column fits
    showChoices(opts);
    // auto-play: a random ultimate among the ones Amnuay can afford
    pendingAuto = () => {
      const affordable = POWER_MOVES.filter((m) => state.player.be >= m.cost);
      pick(affordable[rand(0, affordable.length - 1)]);
    };
    if (autoPlay) scheduleAuto(700);
  });
}

// ---------- auto-play: the game picks a random card / ultimate / target by itself ----------
// Each choice the player would make registers pendingAuto (how to make that choice randomly);
// while auto-play is on it fires after a short beat. Turning it on mid-choice fires right away.
let autoPlay = false;
let pendingAuto = null;
function scheduleAuto(ms) {
  setTimeout(() => { if (autoPlay && pendingAuto) pendingAuto(); }, ms);
}
// one-shot: the button only offers to turn auto-play ON; there is no way to cancel it
// until the game ends (battleLoop switches it off again at game over)
function showAutoBtn(show) { dom.autoBtn.hidden = !show || autoPlay; }
dom.autoBtn.addEventListener('click', () => {
  if (autoPlay) return;
  autoPlay = true;
  showAutoBtn(false);
  scheduleAuto(250);
});

// picks a random card from the hand once the cards have finished flipping face-up
function autoPickCard() {
  const outers = [...dom.cardRow.children];
  if (outers.some((o) => o.classList.contains('disabled'))) return; // already chosen
  if (outers.some((o) => !o.querySelector('.card-flip-inner').classList.contains('flipped'))) {
    setTimeout(() => { if (autoPlay && pendingAuto === autoPickCard) autoPickCard(); }, 200);
    return;
  }
  outers[rand(0, outers.length - 1)].onclick();
}

// ---------- sprite action helpers ----------
function setPlayerSprite(frame) { playerActor.setSprite(frame); }

// ---------- target selection: click a living Franky (auto-picks when only one is left) ----------
function waitForTarget() {
  const alive = aliveEnemies();
  if (alive.length === 1) return Promise.resolve(alive[0]);
  setMessage('เลือก Franky ที่จะโจมตี (คลิกที่ตัวศัตรู)');
  return new Promise((resolve) => {
    const pick = (e) => {
      pendingAuto = null;
      alive.forEach((x) => { x.el.classList.remove('targetable'); x.hitZone.onclick = null; });
      resolve(e);
    };
    alive.forEach((e) => {
      e.el.classList.add('targetable');
      e.hitZone.onclick = () => pick(e);
    });
    // auto-play: a random living Franky
    pendingAuto = () => pick(alive[rand(0, alive.length - 1)]);
    if (autoPlay) scheduleAuto(600);
  });
}

// ---------- real pixel-silhouette bounds (so "reaching" the opponent means the actual
// drawn pixels touch, not just the transparent sprite box edges) ----------
// Measured directly from the PNG alpha channels (550x550 source canvas) - precomputed
// rather than scanned at runtime, since file:// pages can taint a canvas on getImageData.
const SPRITE_BOUNDS = {
  [P_IMG('ATTACK')]: { width: 550, left: 97, right: 474 },
  [P_IMG('POWER-1')]: { width: 550, left: 114, right: 431 },
  [P_IMG('POWER-3')]: { width: 550, left: 33, right: 510 },
  [P_IMG('IDLE-1')]: { width: 550, left: 170, right: 380 },
  [E_IMG('ATTACK')]: { width: 550, left: 63, right: 494 },
  [E_IMG('IDLE-1')]: { width: 550, left: 153, right: 396 },
};
function visibleEdgeFraction(src, edge) {
  const b = SPRITE_BOUNDS[src];
  if (!b) return edge === 'left' ? 0 : 1; // unknown frame - fall back to full box edge
  return edge === 'left' ? b.left / b.width : b.right / b.width;
}

// measures the live gap between the two fighters' actual drawn pixels (not just their
// transparent sprite boxes) so "advance" closes the distance until the art really overlaps -
// by overlapFrac of the target's own visible body width, so the attacker visibly reaches into them.
function computeApproachDx(moverEl, targetEl, moverOnLeft, moverSrc, targetSrc, overlapFrac = 0.60) {
  const moverRect = moverEl.getBoundingClientRect();
  const targetRect = targetEl.getBoundingClientRect();

  const tb = SPRITE_BOUNDS[targetSrc];
  const targetVisibleFrac = tb ? (tb.right - tb.left) / tb.width : 1;
  const targetVisibleWidthDesign = (targetVisibleFrac * targetRect.width) / (currentScale || 1);
  const overlapPx = overlapFrac * targetVisibleWidthDesign;

  if (moverOnLeft) {
    const moverEdge = moverRect.left + visibleEdgeFraction(moverSrc, 'right') * moverRect.width;
    const targetEdge = targetRect.left + visibleEdgeFraction(targetSrc, 'left') * targetRect.width;
    const gapDesign = (targetEdge - moverEdge) / (currentScale || 1);
    return Math.max(0, gapDesign + overlapPx);
  } else {
    const moverEdge = moverRect.left + visibleEdgeFraction(moverSrc, 'left') * moverRect.width;
    const targetEdge = targetRect.left + visibleEdgeFraction(targetSrc, 'right') * targetRect.width;
    const gapDesign = (moverEdge - targetEdge) / (currentScale || 1);
    return -Math.max(0, gapDesign + overlapPx);
  }
}

// vertical part of the run: the fighters stand at different depths, so line the mover's feet
// (box bottom - both sprite sets put their feet at ~472/550 of the canvas) up with the target's feet.
function computeApproachDy(moverEl, targetEl) {
  const moverRect = moverEl.getBoundingClientRect();
  const targetRect = targetEl.getBoundingClientRect();
  return (targetRect.bottom - moverRect.bottom) / (currentScale || 1);
}

async function advance(fighterEl, dx, dy, ms = 380) {
  fighterEl.style.setProperty('--dx', `${dx}px`);
  fighterEl.style.setProperty('--dy', `${dy}px`);
  await wait(ms);
}

// launches the wave-ultimate fireball from Amnuay's hand to Franky, fast, flickering between
// its two fire frames, using the same real-pixel-edge measurement as the melee approach.
const FIREBALL_FRAMES = ['Image/Effect/Maeries/BALL FIRE/FIREBALL-1.png', 'Image/Effect/Maeries/BALL FIRE/FIREBALL-2.png'];
const FIREBALL_LAUNCH_BOTTOM = 240; // matches .fireball-fx bottom: Amnuay's hand height
async function flyFireball(target) {
  const fb = dom.fireballFx;
  const playerRect = dom.playerFighter.getBoundingClientRect();
  const enemyRect = target.el.getBoundingClientRect();
  const scale = currentScale || 1;
  const fbWidthDesign = fb.getBoundingClientRect().width / scale || 170;

  const startX = (playerRect.left + visibleEdgeFraction(P_IMG('POWER-1'), 'right') * playerRect.width) / scale;
  const endX = (enemyRect.left + visibleEdgeFraction(E_IMG('IDLE-1'), 'left') * enemyRect.width) / scale;

  const launchX = startX - fbWidthDesign * 0.15; // emits just past the outstretched hands
  // lands with its glowing core inside the target's body, so its tail is already clear of the
  // Franky standing next to the target (same-row neighbours leave a ~86px gap)
  const impactX = endX - fbWidthDesign * 0.35;
  // aim at the same chest height on the target as the original single-Franky shot (170/384 of the box)
  const impactBottom = target.slot.bottom + ENEMY_SIZE * (170 / 384);

  fb.style.transition = 'none';
  fb.style.left = `${launchX}px`;
  fb.style.setProperty('--fx', '0px');
  fb.style.setProperty('--fy', '0px');
  fb.style.opacity = '1';
  void fb.offsetWidth; // flush so the travel transition below actually animates
  fb.style.transition = '';

  let frame = 0;
  const flicker = setInterval(() => {
    frame = frame ? 0 : 1;
    fb.src = FIREBALL_FRAMES[frame];
  }, 70);

  const stopZ = trackEffectZ(fb, target); // flies behind any Franky standing in front of its path
  fb.style.setProperty('--fx', `${impactX - launchX}px`);
  fb.style.setProperty('--fy', `${FIREBALL_LAUNCH_BOTTOM - impactBottom}px`);
  await wait(200); // fast - matches "พุ่งไปชนด้วยความเร็ว"

  clearInterval(flicker);
  stopZ();
  fb.style.opacity = '0';
}

// quick white strobe over the whole scene, like a lightning flash lighting up the sky
async function flashScreen() {
  const fl = dom.screenFlash;
  const pattern = [0.9, 0, 0.55, 0, 0.75, 0];
  for (const op of pattern) {
    fl.style.opacity = String(op);
    await wait(45);
  }
}

// strikes a bolt of lightning down onto each given Franky (one for the lightning ultimate, every
// living one for the storm ultimate) - all bolts crack down and flicker at the same moment.
const LIGHTNING_FRAMES = ['Image/Effect/Maeries/ELECTRIC/LIGHTNING-1.png', 'Image/Effect/Maeries/ELECTRIC/LIGHTNING-2.png'];
async function strikeLightning(targets) {
  targets = [].concat(targets);
  const base = dom.lightningFx;
  const scale = currentScale || 1;
  const lfWidthDesign = base.getBoundingClientRect().width / scale || 320;

  const bolts = targets.map((target, i) => {
    let lf = base;
    if (i > 0) { // extra bolts are temporary copies of the original effect element
      lf = base.cloneNode();
      lf.removeAttribute('id');
      base.after(lf);
    }
    const enemyRect = target.el.getBoundingClientRect();
    const centerX = (enemyRect.left + enemyRect.width / 2) / scale;
    // the -70 nudge was tuned for a 384px Franky; keep the same proportion for the smaller squad
    lf.style.left = `${centerX - lfWidthDesign / 2 - 70 * (ENEMY_SIZE / 384)}px`;
    lf.style.bottom = `${target.slot.bottom - 10}px`; // bolt lands at this Franky's feet
    // at this Franky's depth: a bolt on a back-row Franky goes behind the front row
    lf.style.zIndex = String(target.slot.z + 1);
    return lf;
  });

  flashScreen(); // runs concurrently with the bolts themselves

  let frame = 0;
  bolts.forEach((lf) => { lf.style.opacity = '1'; });
  const flicker = setInterval(() => {
    frame = frame ? 0 : 1;
    bolts.forEach((lf) => { lf.src = LIGHTNING_FRAMES[frame]; });
  }, 60);

  await wait(380);

  clearInterval(flicker);
  bolts.forEach((lf) => { lf.style.opacity = '0'; });
  bolts.slice(1).forEach((lf) => lf.remove());
}

async function retreat(fighterEl, ms = 380) {
  fighterEl.style.setProperty('--dx', `0px`);
  fighterEl.style.setProperty('--dy', `0px`);
  await wait(ms);
}

// small camera shake - only when a hit actually lands, never on a successful guard
function shakeScreen() {
  const el = dom.battleArea;
  el.classList.remove('screen-shake');
  void el.offsetWidth; // restart the animation even if it's still mid-shake
  el.classList.add('screen-shake');
}

async function playHitReaction(el, sprite, anim, holdMs = 350) {
  if (anim === 'ATTACKED') {
    el.classList.add('flash-white');
    shakeScreen();
  }
  el.classList.add('hit-shake');
  sprite(anim);
  await wait(holdMs);
  el.classList.remove('hit-shake', 'flash-white');
}

// ---------- combat math ----------
// Level power: every level above 1 adds +20%. Lv.1 = x1, Lv.66 = x14, Lv.85 = x17.8, Lv.99 = x20.6
// The attacker's card ATK is multiplied by (attacker power / defender power), same rule for both sides:
// - equal levels -> ratio 1, plain card math (no one-shots between same-level fighters)
// - Lv.66 vs Lv.1 -> ATK x14, so almost every hit is devastating and very hard to guard
function levelMult(level) {
  return 1 + (level - 1) * 0.2;
}
function levelRatio(attackerLevel, defenderLevel) {
  return levelMult(attackerLevel) / levelMult(defenderLevel);
}
function computeNormalDamage(attackerAtk, attackerLevel, defenderDef, defenderLevel) {
  const atk = attackerAtk * levelRatio(attackerLevel, defenderLevel);
  if (defenderDef >= atk) {
    return { damage: 0, defended: true };
  }
  return { damage: Math.max(1, Math.round(atk - defenderDef)), defended: false };
}
function computeUltimateDamage(attackerAtk, attackerLevel, defenderLevel, mult) {
  return Math.max(1, Math.round(attackerAtk * levelRatio(attackerLevel, defenderLevel) * mult));
}

// ---------- one side's attack sequence ----------
async function performPlayerAttack(card, move, target) {
  stopIdle(playerActor);
  stopIdle(target); // the defender's sprite is under manual control too
  // Amnuay runs BEHIND every Franky he passes (e.g. behind B on the way to D or F) and is
  // drawn just in front of the Franky he is hitting
  const stopZ = trackPlayerZ(target);
  const isUltimate = move && move.type === 'ultimate';
  // ranged ultimates (wave / lightning) fire from a standstill, no windup/approach
  const stationary = isUltimate && (move.power.key === 'POWER-1' || move.power.key === 'POWER-2');
  // the charge ultimate (dash) uses only its own pose, no ATTACK windup, and moves fast
  const isDash = isUltimate && move.power.key === 'POWER-3';
  // the wave ultimate throws an actual fireball projectile instead of a generic impact beat
  const isFireball = isUltimate && move.power.key === 'POWER-1';
  // the lightning ultimate cracks a bolt down onto the target instead of a generic impact beat
  const isLightning = isUltimate && move.power.key === 'POWER-2';
  const moveMs = isDash ? 150 : 380;

  if (!stationary) {
    if (isDash) dom.playerFighter.classList.add('fast-move');
    const moverFrame = isDash ? move.power.key : 'ATTACK';
    setPlayerSprite(moverFrame);
    // run all the way to this Franky's real spot: horizontally into its body, vertically to its row
    const dx = computeApproachDx(
      dom.playerFighter, target.el, true,
      P_IMG(moverFrame), E_IMG('IDLE-1')
    );
    const dy = computeApproachDy(dom.playerFighter, target.el);
    await advance(dom.playerFighter, dx, dy, moveMs);
  }

  let damage, defended, animName;
  if (isUltimate) {
    setPlayerSprite(move.power.key);
    damage = computeUltimateDamage(card.atk, state.player.level, state.enemy.level, move.power.mult);
    defended = false;
    animName = 'ATTACKED';
    state.player.be = clamp(state.player.be - move.power.cost, 0, state.player.maxBe);
    setMessage(`Amnuay ใช้ท่าไม้ตาย "${move.power.label}" ใส่ ${target.name}! โจมตี ${damage} แรง`);
  } else {
    const normalFrame = Math.random() < 0.5 ? 'PUNCH' : 'KICK';
    setPlayerSprite(normalFrame);
    const r = computeNormalDamage(card.atk, state.player.level, move.enemyDef, state.enemy.level);
    damage = r.damage; defended = r.defended;
    animName = defended ? 'GUARD' : 'ATTACKED';
    setMessage(defended ? `${target.name} ป้องกันได้! ไม่เสียพลัง` : `Amnuay โจมตีโดน! ${target.name} เสียพลัง ${damage}`);
  }

  if (isFireball) {
    await flyFireball(target); // the fireball's flight *is* the travel/impact beat for this move
  } else if (isLightning) {
    await strikeLightning(target); // the bolt's strike *is* the impact beat for this move
  } else {
    await wait(120);
  }

  target.hp = clamp(target.hp - damage, 0, target.maxHp);
  renderBars();

  // Amnuay's own return-to-idle runs independently of the defender's reaction:
  // ranged ultimates (wave / lightning) linger on their pose a bit longer, everything else snaps back fast.
  const attackerHome = (async () => {
    if (stationary) {
      await wait(700);
      setPlayerSprite('IDLE-1');
    } else {
      setPlayerSprite('IDLE-1');
      await retreat(dom.playerFighter, moveMs);
      if (isDash) dom.playerFighter.classList.remove('fast-move');
    }
    stopZ();
    dom.playerFighter.style.zIndex = String(PLAYER_HOME_Z);
    startIdle(playerActor);
  })();

  // the target reacts (ATTACKED/GUARD) right away, on its own normal hold - not delayed by Amnuay's pose
  await playHitReaction(target.el, (f) => target.setSprite(f), animName);
  await attackerHome;

  if (target.hp <= 0) {
    killEnemy(target);
    return true; // this Franky is down; player already back to idle
  }

  target.setSprite('IDLE-1');
  startIdle(target);
  return false;
}

// storm ultimate: Amnuay stays put and a bolt hits every living Franky simultaneously.
// Returns the Franky knocked out by it.
async function performStormAttack(card, move) {
  const targets = aliveEnemies();
  stopIdle(playerActor);
  targets.forEach(stopIdle);
  setPlayerSprite(move.power.pose);

  const damage = computeUltimateDamage(card.atk, state.player.level, state.enemy.level, move.power.mult);
  state.player.be = clamp(state.player.be - move.power.cost, 0, state.player.maxBe);
  setMessage(`Amnuay ใช้ท่าไม้ตาย "${move.power.label}"! ฟาด Franky ทั้ง ${targets.length} ตัว ตัวละ ${damage}`);

  await strikeLightning(targets);

  targets.forEach((t) => { t.hp = clamp(t.hp - damage, 0, t.maxHp); });
  renderBars();

  const attackerHome = (async () => {
    await wait(700); // ranged ultimate: linger on the pose like the single lightning does
    setPlayerSprite('IDLE-1');
    startIdle(playerActor);
  })();

  await Promise.all(targets.map((t) => playHitReaction(t.el, (f) => t.setSprite(f), 'ATTACKED')));
  await attackerHome;

  const downed = [];
  targets.forEach((t) => {
    if (t.hp <= 0) {
      killEnemy(t);
      downed.push(t);
    } else {
      t.setSprite('IDLE-1');
      startIdle(t);
    }
  });
  return downed;
}

// Layering for a Franky on the move: every frame, if its drawn pixels overlap any other Franky
// still on the field it sits underneath them (keeping front row over back row), otherwise it is
// lifted over Amnuay. Returns a stop function.
function visibleSpan(el) {
  const r = el.getBoundingClientRect();
  // Franky's body silhouette (idle frame); claws/arms poking out are ignored, otherwise unknown
  // frames would count as the whole 384px box and an attacker could never be "clear" at Amnuay
  const src = E_IMG('IDLE-1');
  return { left: r.left + visibleEdgeFraction(src, 'left') * r.width, right: r.left + visibleEdgeFraction(src, 'right') * r.width };
}
function trackAttackerZ(attacker) {
  const low = attacker.slot.z === Z_FRONT_ROW ? Z_FRONT_RUNNER : Z_BACK_RUNNER;
  let running = true;
  const tick = () => {
    if (!running) return;
    const me = visibleSpan(attacker.el);
    const passing = enemies.some((e) => {
      if (e === attacker || e.el.classList.contains('faded')) return false;
      const o = visibleSpan(e.el);
      return me.left < o.right && me.right > o.left;
    });
    attacker.el.style.zIndex = String(passing ? low : Z_ATTACKER_CLEAR);
    requestAnimationFrame(tick);
  };
  tick();
  return () => { running = false; };
}

// Same idea for Amnuay's run: while his body overlaps the Franky being hit he is drawn just in
// front of it; while he is passing any other Franky he goes by depth (see below); elsewhere he keeps
// the target's layer + 1 (so there is no flicker when he reaches it).
function trackPlayerZ(target) {
  const onTarget = String(target.slot.z + 1);
  // running to a front-row target he is at front-row depth: under the front row, over the back row;
  // running to a back-row target he is ALWAYS over every back-row Franky and under every
  // front-row Franky (z 3, the same as onTarget for a back-row target)
  const under = String(target.slot.z === Z_FRONT_ROW ? Z_FRONT_ROW - 1 : Z_BACK_ROW + 1);
  const overlaps = (a, b) => a.left < b.right && a.right > b.left;
  let running = true;
  const tick = () => {
    if (!running) return;
    const r = dom.playerFighter.getBoundingClientRect();
    const me = { left: r.left + visibleEdgeFraction(P_IMG('IDLE-1'), 'left') * r.width, right: r.left + visibleEdgeFraction(P_IMG('IDLE-1'), 'right') * r.width };
    let z = onTarget;
    if (!overlaps(me, visibleSpan(target.el))) {
      const passing = enemies.some((e) => e !== target && !e.el.classList.contains('faded') && overlaps(me, visibleSpan(e.el)));
      if (passing) z = under;
    }
    dom.playerFighter.style.zIndex = z;
    requestAnimationFrame(tick);
  };
  tick();
  return () => { running = false; };
}

// Layering for a projectile (the wave ultimate's fireball) on its way to `target`: while it
// overlaps any other Franky it goes under it by depth (front-row target: under the front row but
// over the back row; back-row target: over the back row, under the front row); on the target itself it sits right in
// front of that Franky; in open air it is drawn over everything.
function trackEffectZ(el, target) {
  // same depth rule as Amnuay: aimed at the back row it flies over back-row Franky, under the front row
  const under = String(target.slot.z === Z_FRONT_ROW ? Z_FRONT_ROW - 1 : Z_BACK_ROW + 1);
  const overlaps = (a, b) => a.left < b.right && a.right > b.left;
  let running = true;
  let prevLeft = null;
  const tick = () => {
    if (!running) return;
    const r = el.getBoundingClientRect();
    // the fireball covers ~75px per frame and a rect read here is one frame old, so judge the
    // layer from where it is about to be drawn (current position + last frame's movement)
    const step = prevLeft === null ? 0 : r.left - prevLeft;
    prevLeft = r.left;
    const me = { left: r.left + step + r.width * 0.15, right: r.right + step - r.width * 0.15 }; // the glowing core
    const onTarget = overlaps(me, visibleSpan(target.el));
    // reaching its target always wins, so the impact is never hidden
    const passing = !onTarget
      && enemies.some((e) => e !== target && !e.el.classList.contains('faded') && overlaps(me, visibleSpan(e.el)));
    // on the target: at the target's own depth + 1 (a back-row hit stays behind the front row)
    el.style.zIndex = passing ? under : (onTarget ? String(target.slot.z + 1) : '8');
    requestAnimationFrame(tick);
  };
  tick();
  return () => { running = false; }; // keeps its last layer while it fades out
}

// how deep Franky's body goes into Amnuay's visible width when it lands a claw
const ENEMY_BODY_OVERLAP = 0.5;

async function performEnemyAttack(attacker, enemyCard, playerDef) {
  stopIdle(attacker);
  stopIdle(playerActor); // player is the defender here; keep its sprite under manual control too
  const stopZ = trackAttackerZ(attacker); // behind the other Franky while passing them, over Amnuay once clear
  attacker.setSprite('ATTACK');
  // measured from Franky's BODY (idle silhouette), not the ATTACK frame's outstretched arm:
  // the claw frame reaches far less than that arm, so Franky has to walk right into Amnuay
  // and visibly cover him on the hit
  const enemyDx = computeApproachDx(
    attacker.el, dom.playerFighter, false,
    E_IMG('IDLE-1'), P_IMG('IDLE-1'), ENEMY_BODY_OVERLAP
  );
  const enemyDy = computeApproachDy(attacker.el, dom.playerFighter);
  await advance(attacker.el, enemyDx, enemyDy);

  attacker.setSprite('CLAW');
  const { damage, defended } = computeNormalDamage(enemyCard.atk, state.enemy.level, playerDef, state.player.level);
  setMessage(defended ? `Amnuay ป้องกันการโจมตีของ ${attacker.name} ได้!` : `${attacker.name} โจมตีโดน! Amnuay เสียพลัง ${damage}`);
  await wait(120);

  state.player.hp = clamp(state.player.hp - damage, 0, state.player.maxHp);
  renderBars();

  // attacker snaps back to idle right away; the defender holds its reaction pose on its own clock
  attacker.setSprite('IDLE-1');
  const attackerHome = (async () => {
    await retreat(attacker.el);
    stopZ();
    attacker.el.style.zIndex = String(attacker.slot.z);
    startIdle(attacker);
  })();

  const animName = defended ? 'GUARD' : 'ATTACKED';
  await playHitReaction(dom.playerFighter, setPlayerSprite, animName);
  await attackerHome;

  if (state.player.hp <= 0) {
    setPlayerSprite('DEAD');
    dom.playerFighter.classList.add('dead');
    return true; // player defeated; enemy already back to idle
  }

  setPlayerSprite('IDLE-1');
  startIdle(playerActor);
  return false;
}

// ---------- reveal enemy card ----------
// once a card is picked, all 6 hand cards close back face-down for the rest of the fight
function closeAllHandCards() {
  [...dom.cardRow.children].forEach((outer) => {
    const inner = outer.querySelector('.card-flip-inner');
    if (inner) inner.classList.remove('flipped');
    outer.classList.remove('selected');
    outer.classList.add('disabled', 'deck-wait');
  });
}

// shows each side's chosen card right under that character's own stat panel;
// the enemy slot shows whichever Franky is acting right now, captioned with its name
const miniCard = (card) => `
  <div class="reveal-card-mini">
    <img class="card-layer" src="${C_IMG('CARD')}">
    <img class="card-layer" src="${C_IMG(card.zodiac)}">
    <img class="card-layer" src="${numTopSrc(card.atk)}">
    <img class="card-layer" src="${numBotSrc(card.def)}">
  </div>`;
function renderPlayerReveal(playerCard) {
  closeAllHandCards();
  dom.playerRevealSlot.innerHTML = miniCard(playerCard);
}
function renderEnemyReveal(enemy, card) {
  dom.enemyRevealSlot.innerHTML = `
    <div class="reveal-wrap">
      <div class="reveal-caption">${enemy.name}</div>
      ${miniCard(card)}
    </div>`;
}
function clearRevealSlots() {
  dom.playerRevealSlot.innerHTML = '';
  dom.enemyRevealSlot.innerHTML = '';
}

// ---------- round orchestration ----------
// Every living Franky draws its own card and attacks Amnuay this round, not just the target.
// Turn order is by card DEF, highest first (ties broken randomly); Amnuay's single attack
// lands on his chosen target when his turn in that order comes up.
// target is null for the storm ultimate (it hits everyone). Returns { playerDown, downed: [Franky...] }
async function resolveRound(playerCard, move, target) {
  const isStorm = !!(move.power && move.power.aoe);
  renderPlayerReveal(playerCard);

  const turns = [
    { who: 'player', def: playerCard.def, tie: Math.random() },
    ...aliveEnemies().map((e) => {
      const card = generateCard();
      e.roundCard = card;
      return { who: e, card, def: card.def, tie: Math.random() };
    }),
  ].sort((a, b) => (b.def - a.def) || (b.tie - a.tie));

  const shown = target || aliveEnemies()[0];
  renderEnemyReveal(shown, shown.roundCard);
  const order = turns.map((t) => (t.who === 'player' ? 'Amnuay' : t.who.name.replace('Franky ', ''))).join(' → ');
  setMessage(`เปิดไพ่! Franky ทุกตัวจะโจมตีด้วย\nลำดับ (DEF สูงก่อน): ${order}`);
  await wait(1800);

  const downed = [];
  for (const turn of turns) {
    if (turn.who === 'player') {
      if (isStorm) {
        downed.push(...await performStormAttack(playerCard, move));
      } else {
        renderEnemyReveal(target, target.roundCard);
        if (await performPlayerAttack(playerCard, { ...move, enemyDef: target.roundCard.def }, target)) downed.push(target);
      }
    } else {
      const enemy = turn.who;
      if (enemy.hp <= 0) continue; // knocked out earlier this round, loses its turn
      renderEnemyReveal(enemy, turn.card);
      const playerDown = await performEnemyAttack(enemy, turn.card, playerCard.def);
      if (playerDown) return { playerDown: true, downed };
    }
    await wait(250);
  }
  return { playerDown: false, downed };
}

// ---------- main game loop ----------
async function showEncounter() {
  dom.encounterBanner.textContent = `พบศัตรู Franky ${enemyCount} ตัว!`;
  dom.encounterBanner.classList.add('show');
  setMessage(`พบศัตรู Franky ${enemyCount} ตัว ต้องการจะทำอะไร?`);
  renderFacedownDeck(6); // cards wait face-down until the player commits to fight
  await waitForIntroChoice();
  dom.encounterBanner.classList.remove('show');
}

async function battleLoop() {
  while (true) {
    clearRevealSlots();
    setMessage('เลือกไพ่เพื่อโจมตี!');
    const hand = generateHand(6);

    showAutoBtn(true);
    const handPicked = renderPlayerHand(hand);
    pendingAuto = autoPickCard;
    if (autoPlay) scheduleAuto(900);
    const chosen = await handPicked;
    pendingAuto = null;

    let move = { type: 'normal' };
    if (chosen.zodiac === PLAYER_ZODIAC) {
      if (state.player.be < POWER_MOVES[0].cost) {
        setMessage('ไพ่ตรงราศี SAGITTARIUS แต่ BE ไม่พอ! ใช้โจมตีปกติแทน');
        await wait(1200);
      } else {
        const power = await waitForUltimateChoice();
        move = { type: 'ultimate', power };
      }
    }

    // the storm ultimate hits everyone, so there is no single target to pick
    const isStorm = !!(move.power && move.power.aoe);
    const target = isStorm ? null : await waitForTarget();
    if (target) currentTarget = target;
    renderBars();

    const { playerDown, downed } = await resolveRound(chosen, move, target);

    if (currentTarget.hp <= 0 && aliveEnemies().length > 0) currentTarget = aliveEnemies()[0];
    if (downed.length && !playerDown && aliveEnemies().length > 0) {
      setMessage(`${downed.map((e) => e.name).join(', ')} พ่ายแพ้! เหลือศัตรูอีก ${aliveEnemies().length} ตัว`);
      await wait(1100);
    }
    renderBars();

    const won = aliveEnemies().length === 0;
    if (playerDown || won) {
      await wait(500);
      clearRevealSlots();
      // the game is over: auto-play always switches off; the player has to turn it on again next game
      autoPlay = false;
      pendingAuto = null;
      showAutoBtn(false);
      setMessage(won ? 'คุณชนะ! Franky ทั้งหมดพ่ายแพ้' : 'คุณแพ้! Amnuay สิ้นสติ');
      showChoices([{
        label: 'เริ่มใหม่',
        onClick: () => { clearChoices(); resetGame(); },
      }]);
      return;
    }

    await wait(400);
  }
}

function resetGame() {
  state.player.hp = state.player.maxHp;
  state.player.be = state.player.maxBe;
  dom.playerFighter.classList.remove('dead', 'fast-move');
  dom.playerFighter.style.zIndex = String(PLAYER_HOME_Z);
  dom.playerFighter.style.setProperty('--dx', '0px');
  dom.playerFighter.style.setProperty('--dy', '0px');
  setPlayerSprite('IDLE-1');
  dom.cardRow.innerHTML = '';
  clearRevealSlots();
  runGame();
}

async function runGame() {
  buildEnemies();
  renderBars();
  startAllIdle();
  await showEncounter();
  await battleLoop();
}

runGame();
