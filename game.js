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
const E_IMG = (f) => `Image/Enemies/Franky/FRANKEN_${f}.png`;
// frames are .png unless the name already carries its own extension (the .webp death frames)
const EF_IMG = (f) => `Image/Enemies/Eye Flyer/${f}${/\.\w+$/.test(f) ? '' : '.png'}`;
// Eye Flyer's killing-blow animation: flickers between these two from the hit until it lands
const EF_DEATH_FRAMES = ['Eye Flyer Short 1.webp', 'Eye Flyer Short 2.webp'];
const EF_DEATH_FRAME_MS = 80;
// warm the cache so the first death doesn't flash an empty frame while the files load
EF_DEATH_FRAMES.forEach((f) => { new Image().src = EF_IMG(f); });
const C_IMG = (f) => `Image/Card/${f}.png`;

const ENEMY_SIZE = 384; // px, square sprite box - same size as the player; Franky uses this as-is

// ---------- enemy squad kinds: Franky and Eye Flyer can both show up in any squad slot ----------
// zodiac + ultimates let a kind use a zodiac-card-triggered special move, the same way the player's
// own SAGITTARIUS card unlocks POWER_MOVES; a kind with no zodiac (Franky) never rolls one.
// TESTING ONLY: every enemy kind that has ultimates (Eye Flyer) uses one on EVERY turn, whatever card
// it reveals. Set back to false before shipping.
const DEBUG_ENEMY_ALWAYS_ULTIMATE = true;
const ENEMY_KINDS = {
  franky: {
    img: E_IMG,
    name: (letter) => `Franky ${letter}`,
    zodiac: null,
    ultimates: [],
    hasGuardPose: true,   // has a dedicated GUARD frame for a missed hit
    hasClaw: true,        // swaps to a dedicated CLAW frame on impact, after its ATTACK windup
    attackFrame: 'ATTACK',
    floats: false,
    size: ENEMY_SIZE,
    idleMs: 650,
    fastMove: false,
  },
  eyeflyer: {
    img: EF_IMG,
    name: (letter) => `Eye Flyer ${letter}`,
    zodiac: 'CAPRICORN',
    ultimates: ['FIRE', 'BEAM'],
    hasGuardPose: false,  // no dedicated guard/dodge frame - falls back to flying away instead (see dodgeOut/dodgeBack)
    hasClaw: false,       // one frame (LASER-SHOOT) covers both the run-in and the hit
    attackFrame: 'LASER-SHOOT',
    floats: true,
    size: Math.round(ENEMY_SIZE * 0.8), // 20% smaller than Franky/the player
    idleMs: 220,  // flickers between its 2 idle frames much quicker than Franky's lumbering 650ms
    fastMove: true, // a flying drone - crosses the gap quickly whenever it moves
  },
};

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
  gameRoot: document.getElementById('gameRoot'),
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
  fireballCharge: document.getElementById('fireballCharge'),
  fireballChargeOuter: document.getElementById('fireballChargeOuter'),
  fireballChargeCore: document.getElementById('fireballChargeCore'),
  fireballWrap: document.getElementById('fireballWrap'),
  fireballFx: document.getElementById('fireballFx'),
  lightningFx: document.getElementById('lightningFx'),
  beamLaserFx: document.getElementById('beamLaserFx'),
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
    // any squad slot can roll either kind, so a game can field a mixed group of Franky and Eye Flyer
    const kindKey = Math.random() < 0.5 ? 'franky' : 'eyeflyer';
    const kind = ENEMY_KINDS[kindKey];
    const letter = ENEMY_LETTERS[i];
    const el = document.createElement('div');
    el.className = 'fighter enemy-fighter' + (kind.floats ? ' floating hover-lift' : '');
    el.style.left = `${slot.left}px`;
    el.style.bottom = `${slot.bottom}px`;
    el.style.zIndex = String(slot.z);
    el.style.width = `${kind.size}px`;
    el.style.height = `${kind.size}px`;
    el.innerHTML = `
      <div class="sprite-wrap">
        ${kind.floats ? '<div class="enemy-shadow"></div>' : ''}
        <img src="${kind.img('IDLE-1')}" alt="${kind.name(letter)}">
      </div>
      <div class="enemy-tag">
        <span class="enemy-tag-name">${letter}</span>
        <div class="mini-hp"><div class="mini-hp-fill"></div></div>
      </div>
      <div class="hit-zone"></div>`;
    dom.enemyLayer.appendChild(el);
    const spriteImg = el.querySelector('.sprite-wrap img');
    if (kind.floats) {
      // randomize each Eye Flyer's own bob so a squad of them doesn't drift in perfect unison
      // set on the fighter itself so both the sprite and its name/HP tag inherit them and bob in sync
      el.style.setProperty('--bob-x', `${rand(10, 26)}`);
      el.style.setProperty('--bob-y', `${rand(12, 22)}`);
      // [vertical bob, horizontal sway]: the bob runs at half the sway's period (figure-8 path)
      const swayS = 1.8 + Math.random() * 1.2;
      const delayS = Math.random() * 3;
      // the tag gets the exact same timing, so it rides along with the body instead of hanging still
      [spriteImg, el.querySelector('.enemy-tag')].forEach((node) => {
        node.style.animationDuration = `${(swayS / 2).toFixed(2)}s, ${swayS.toFixed(2)}s`;
        node.style.animationDelay = `-${delayS.toFixed(2)}s, -${delayS.toFixed(2)}s`;
      });
    }
    return {
      kind: kindKey,
      img: kind.img,
      size: kind.size,
      idleMs: kind.idleMs,
      fastMove: kind.fastMove,
      name: kind.name(letter),
      hp: ENEMY_MAX_HP, maxHp: ENEMY_MAX_HP,
      slot, el,
      hpFill: el.querySelector('.mini-hp-fill'),
      hitZone: el.querySelector('.hit-zone'),
      idleTimer: null, idleFrame: 1,
      setSprite(frame) {
        spriteImg.src = kind.img(frame);
        // floating kinds hover extra high while idling and while reeling from a hit (see .hover-lift
        // in style.css); attack/beam frames drop back to the base height so beam-emitter and
        // approach math stay aligned
        // (never while .falling: the death fall flickers frames all the way down, and must stay dropped)
        // (and always while .casting: the beam ultimate fires from wherever it is hovering)
        if (kind.floats) el.classList.toggle('hover-lift', !el.classList.contains('falling')
          && (el.classList.contains('casting') || frame.startsWith('IDLE') || frame === 'ATTACKED'
            || EF_DEATH_FRAMES.includes(frame)));
      },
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
// ATTACK.png is large (~6.8 MB): load it up front so the first run-in doesn't show an empty frame
new Image().src = P_IMG('ATTACK');
const playerActor = {
  el: dom.playerFighter,
  setSprite(frame) {
    dom.playerSprite.src = P_IMG(frame);
    // ATTACK's artwork is framed smaller and higher on its own canvas than the other frames - this
    // class scales/shifts it back to the same body size and foot line (see .frame-attack in style.css)
    dom.playerFighter.classList.toggle('frame-attack', frame === 'ATTACK');
  },
  idleTimer: null, idleFrame: 1,
};

function startIdle(actor) {
  stopIdle(actor);
  actor.idleTimer = setInterval(() => {
    actor.idleFrame = actor.idleFrame === 1 ? 2 : 1;
    actor.setSprite(`IDLE-${actor.idleFrame}`);
  }, actor.idleMs || 650); // each enemy kind can flicker its 2 idle frames at its own rate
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
      { label: 'ใช้ Item', disabled: true, onClick: () => {} },
      { label: 'หนี', disabled: true, onClick: () => {} },
    ]);
  });
}

let currentHand = []; // the hand on the table this round (auto-play reads it to choose a card)
function renderPlayerHand(hand) {
  currentHand = hand;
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
    const pick = (move) => {
      pendingAuto = null;
      clearChoices();
      dom.choiceRow.classList.remove('power-grid');
      showAutoBtn(true);
      resolve(move);
    };
    const opts = POWER_MOVES.map((move) => ({
      label: `${move.label} (${move.cost} BE)`,
      disabled: state.player.be < move.cost,
      onClick: () => pick(move),
    }));
    setMessage('ท่าไม้ตาย! เลือกท่าที่จะใช้');
    showAutoBtn(false); // keep the box to message + moves so the column fits
    // two columns, scrolling once there are enough moves to need it - future-proofing against a
    // longer POWER_MOVES list without growing the (fixed-height) message box taller
    dom.choiceRow.classList.add('power-grid');
    showChoices(opts);
    // auto-play: a random ultimate among the ones Amnuay can afford
    pendingAuto = () => {
      const affordable = POWER_MOVES.filter((m) => state.player.be >= m.cost);
      pick(affordable[rand(0, affordable.length - 1)]);
    };
    if (autoPlay) scheduleAuto(700);
  });
}

// ---------- auto-play: the game picks a card / ultimate / target by itself ----------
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

// ---------- backing out a step with Esc/Backspace ----------
// one shared hook: whichever step is currently waiting on the player (card pick, or target select)
// sets backHandler to its own undo; only one step is ever open to it at a time. Never while
// auto-play has taken over - once it's picked for the player, there is no going back.
const GO_BACK = Symbol('go-back');
let backHandler = null;
document.addEventListener('keydown', (e) => {
  if ((e.key !== 'Escape' && e.key !== 'Backspace') || !backHandler || autoPlay) return;
  e.preventDefault();
  const back = backHandler;
  backHandler = null;
  back();
});

// auto-play's card choice (no randomness):
// 1. Normally the card with the highest attack + defence (ties: higher attack, then higher defence).
// 2. If Amnuay can afford an ultimate and holds a card of his own zodiac, it prefers that card, to
//    use the ultimate - UNLESS that card is beaten on BOTH attack and defence by another card in
//    the hand; then the ultimate isn't worth it and rule 1 applies.
function cardScore(c) { return c.atk + c.def; }
function betterCard(a, b) {
  if (cardScore(a) !== cardScore(b)) return cardScore(a) > cardScore(b);
  if (a.atk !== b.atk) return a.atk > b.atk;
  return a.def > b.def;
}
function chooseAutoCardIndex(hand) {
  let best = 0;
  hand.forEach((c, i) => { if (betterCard(c, hand[best])) best = i; });

  const canUltimate = state.player.be >= POWER_MOVES[0].cost;
  if (canUltimate) {
    let bestZodiac = -1;
    hand.forEach((c, i) => {
      if (c.zodiac === PLAYER_ZODIAC && (bestZodiac < 0 || betterCard(c, hand[bestZodiac]))) bestZodiac = i;
    });
    if (bestZodiac >= 0) {
      const z = hand[bestZodiac];
      const outclassed = hand.some((c) => c.atk > z.atk && c.def > z.def);
      if (!outclassed) return bestZodiac;
    }
  }
  return best;
}

// picks a card from the hand (see chooseAutoCardIndex) once the cards have finished flipping face-up
function autoPickCard() {
  const outers = [...dom.cardRow.children];
  if (outers.some((o) => o.classList.contains('disabled'))) return; // already chosen
  if (outers.some((o) => !o.querySelector('.card-flip-inner').classList.contains('flipped'))) {
    setTimeout(() => { if (autoPlay && pendingAuto === autoPickCard) autoPickCard(); }, 200);
    return;
  }
  outers[chooseAutoCardIndex(currentHand)].onclick();
}

// ---------- sprite action helpers ----------
function setPlayerSprite(frame) { playerActor.setSprite(frame); }

// ---------- target selection: click a living Franky (auto-picks when only one is left) ----------
// clicking a target is the confirmation that this card is the one being played - so Esc/Backspace
// here un-confirms it instead, resolving GO_BACK so the caller returns to picking a card
function waitForTarget() {
  const alive = aliveEnemies();
  if (alive.length === 1) return Promise.resolve(alive[0]);
  setMessage('เลือกศัตรูที่จะโจมตี (คลิกที่ตัวศัตรู)');
  return new Promise((resolve) => {
    const stop = () => {
      pendingAuto = null;
      backHandler = null;
      clearChoices();
      alive.forEach((x) => { x.el.classList.remove('targetable'); x.hitZone.onclick = null; });
    };
    const pick = (e) => { stop(); resolve(e); };
    alive.forEach((e) => {
      e.el.classList.add('targetable');
      e.hitZone.onclick = () => pick(e);
    });
    // auto-play: a random living Franky
    pendingAuto = () => pick(alive[rand(0, alive.length - 1)]);
    if (autoPlay) scheduleAuto(600);
    const goBack = () => { stop(); resolve(GO_BACK); };
    backHandler = goBack;
    // a clickable stand-in for the Esc/Backspace shortcut, in case the player doesn't know it
    if (!autoPlay) showChoices([{ label: 'เลือกไพ่ใบอื่น', onClick: goBack }]);
  });
}

// ---------- real pixel-silhouette bounds (so "reaching" the opponent means the actual
// drawn pixels touch, not just the transparent sprite box edges) ----------
// Measured directly from the PNG alpha channels (550x550 source canvas) - precomputed
// rather than scanned at runtime, since file:// pages can taint a canvas on getImageData.
const SPRITE_BOUNDS = {
  // ATTACK is a 2048x2048 canvas (visible x 363-1377) drawn through .frame-attack's scale(1.115)
  // about the box's centre line (style.css) - these are the edges AFTER that scale, in 2048 units
  [P_IMG('ATTACK')]: { width: 2048, left: 287, right: 1418 },
  [P_IMG('POWER-1')]: { width: 550, left: 114, right: 431 },
  [P_IMG('POWER-3')]: { width: 550, left: 33, right: 510 },
  [P_IMG('IDLE-1')]: { width: 550, left: 170, right: 380 },
  [E_IMG('ATTACK')]: { width: 550, left: 63, right: 494 },
  [E_IMG('IDLE-1')]: { width: 550, left: 153, right: 396 },
  // Eye Flyer's canvas is 2048x2048 (vs. the 550x550 Franky/player canvases), measured the same way
  [EF_IMG('IDLE-1')]: { width: 2048, left: 366, right: 1729 },
  [EF_IMG('LASER-SHOOT')]: { width: 2048, left: 526, right: 1729 },
};
function visibleEdgeFraction(src, edge) {
  const b = SPRITE_BOUNDS[src];
  if (!b) return edge === 'left' ? 0 : 1; // unknown frame - fall back to full box edge
  return edge === 'left' ? b.left / b.width : b.right / b.width;
}

// Converts a screen-space X (from getBoundingClientRect, e.g. a fighter's hand) into the design-
// space X used for absolute left/right placement inside #gameRoot. #gameRoot scales from its own
// centre (960px), so dividing a screen X by currentScale alone is only correct when the window's
// aspect ratio happens to match the 1920x1080 design canvas exactly; any other aspect ratio
// letterboxes #gameRoot off-centre from the viewport's left edge, which must be subtracted first.
// (Delta/width measurements such as gaps and sprite widths don't need this - that constant offset
// cancels out when you subtract two screen positions, which is why computeApproachDx etc. above
// can divide by scale directly.)
function toDesignX(screenX) {
  return (screenX - dom.gameRoot.getBoundingClientRect().left) / (currentScale || 1);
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

// ---------- movement speeds (design px per ms) ----------
// every run / dash / projectile moves at a fixed SPEED, not a fixed duration, so a far target takes
// proportionally longer instead of the move visibly rushing - near and far look equally fast
const RUN_SPEED = 1.6;       // normal run-in (player ATTACK, Franky)
const DASH_SPEED = 3.5;      // player's dash ultimate
const EYEFLYER_SPEED = RUN_SPEED * 1.25; // Eye Flyer's crash-in (a fast flying drone) - quicker than a run, but not dash-fast
const FIREBALL_SPEED = 3;    // player's wave-ultimate fireball
const MIN_MOVE_MS = 60;      // floor only so a near-zero move still gets a frame or two

function moveMs(dist, speed) {
  return Math.max(MIN_MOVE_MS, Math.round(dist / speed));
}
// moves a fighter to (dx, dy) from its home spot over exactly `ms`
async function moveTo(fighterEl, dx, dy, ms) {
  fighterEl.style.setProperty('--move-ms', `${ms}ms`);
  fighterEl.style.setProperty('--dx', `${dx}px`);
  fighterEl.style.setProperty('--dy', `${dy}px`);
  await wait(ms);
}
function currentOffset(fighterEl) {
  return {
    dx: parseFloat(fighterEl.style.getPropertyValue('--dx')) || 0,
    dy: parseFloat(fighterEl.style.getPropertyValue('--dy')) || 0,
  };
}
// moves a fighter to (dx, dy) at a constant speed: duration = distance actually travelled / speed
async function advance(fighterEl, dx, dy, speed = RUN_SPEED) {
  const cur = currentOffset(fighterEl);
  await moveTo(fighterEl, dx, dy, moveMs(Math.hypot(dx - cur.dx, dy - cur.dy), speed));
}
// how long before a run-in actually lands to swap off its ATTACK (running) pose and onto the real
// strike frame (PUNCH/KICK/CLAW) - keeps the windup pose from holding all the way to impact
const STRIKE_SWITCH_LEAD_MS = 150;
// same glide as advance(), but calls strikeFn a beat before arrival instead of only once the
// fighter has fully landed on the target's spot
async function advanceToStrike(fighterEl, dx, dy, speed, strikeFn) {
  const cur = currentOffset(fighterEl);
  const totalMs = moveMs(Math.hypot(dx - cur.dx, dy - cur.dy), speed);
  const leadMs = Math.min(STRIKE_SWITCH_LEAD_MS, totalMs);
  fighterEl.style.setProperty('--move-ms', `${totalMs}ms`);
  fighterEl.style.setProperty('--dx', `${dx}px`);
  fighterEl.style.setProperty('--dy', `${dy}px`);
  await wait(totalMs - leadMs);
  strikeFn();
  await wait(leadMs);
}

// launches the wave-ultimate fireball from Amnuay's hand to Franky, fast, flickering between
// its two fire frames, using the same real-pixel-edge measurement as the melee approach.
const FIREBALL_FRAMES = ['Image/Effect/Maeries/BALL FIRE/FIREBALL-1.png', 'Image/Effect/Maeries/BALL FIRE/FIREBALL-2.png'];
const FIREBALL_LAUNCH_BOTTOM = 240; // matches .fireball-fx bottom: Amnuay's hand height
const FIREBALL_WRAP_H = 113;        // matches .fireball-wrap's height

// charges a glow at Amnuay's outstretched hand before the wave ultimate fires: it grows in place
// over FIREBALL_CHARGE_MS, and only once it's grown to size does flyFireball below launch the shot.
// Two overlapping layers (a soft outer halo + a tighter bright core, like the fireball's own
// glow/core pair) scale up concentrically about the already-centred point, with the core
// outgrowing the halo slightly less, so they read as one deepening ball of energy rather than a
// single flat circle.
const FIREBALL_CHARGE_MS = 550;
const FIREBALL_CHARGE_HALF = 75; // half of .fireball-charge's fixed 150px width/height
// the fingertips in the POWER-1 pose sit above FIREBALL_LAUNCH_BOTTOM (that constant is tuned for
// the fireball sprite's own bottom edge, not the hand), so the charge glow needs this extra lift
// to centre on them instead of on the heel of the hand.
const FIREBALL_CHARGE_HAND_LIFT = 67;
async function chargeFireballGlow() {
  const playerRect = dom.playerFighter.getBoundingClientRect();
  const handX = toDesignX(playerRect.left + visibleEdgeFraction(P_IMG('POWER-1'), 'right') * playerRect.width);
  await chargeGlow(handX, FIREBALL_LAUNCH_BOTTOM + FIREBALL_CHARGE_HAND_LIFT, 7);
}
// the charge-up glow itself, centred on any design-space point (Amnuay's hand, Eye Flyer's eye),
// drawn at the given z-index; resolves once it has grown to full size and starts fading
async function chargeGlow(centerX, centerBottom, zIndex) {
  const charge = dom.fireballCharge;
  const layers = [
    { el: dom.fireballChargeOuter, fromScale: 0.15, toScale: 1.3, fromOpacity: 0.3, toOpacity: 0.85 },
    // the core is fully opaque throughout the charge, not translucent like the outer halo - only
    // its size grows
    { el: dom.fireballChargeCore, fromScale: 0.3, toScale: 1.05, fromOpacity: 1, toOpacity: 1 },
  ];
  charge.style.left = `${centerX - FIREBALL_CHARGE_HALF}px`;
  charge.style.bottom = `${centerBottom - FIREBALL_CHARGE_HALF}px`;
  charge.style.zIndex = String(zIndex);

  layers.forEach(({ el, fromScale, fromOpacity }) => {
    el.style.transition = 'none';
    el.style.transform = `scale(${fromScale})`;
    el.style.opacity = String(fromOpacity); // starts faint and see-through, solidifying as it grows
  });
  void charge.offsetWidth; // flush so the grow transition below actually animates
  layers.forEach(({ el, toScale, toOpacity }) => {
    el.style.transition = `transform ${FIREBALL_CHARGE_MS}ms ease-in, opacity ${FIREBALL_CHARGE_MS}ms ease-in`;
    el.style.transform = `scale(${toScale})`;
    el.style.opacity = String(toOpacity); // nearly solid once it's reached full size
  });

  await wait(FIREBALL_CHARGE_MS);
  layers.forEach(({ el }) => {
    el.style.transition = 'opacity 0.12s linear';
    el.style.opacity = '0'; // fades out right as the shot itself appears in its place
  });
}
// ---------- impact explosion (fireball / beam hits) ----------
// 6 frames on a 2048x2048 canvas, the blast roughly centred on the canvas. Played as a throwaway
// <img> centred on the impact point, then removed; it doesn't hold up the hit reaction.
const BOMB_FRAMES = [1, 2, 3, 4, 5, 6].map((n) => `Image/Effect/Maeries/Bomb/BOMB-${n}.png`);
BOMB_FRAMES.forEach((src) => { new Image().src = src; });
const BOMB_SIZE = 520;     // design px for the whole 2048 canvas -> the blast itself ~180-250px across
const BOMB_FRAME_MS = 70;  // per frame: the whole blast lasts ~0.42s
function playBomb(centerX, centerBottom, zIndex) {
  const img = document.createElement('img');
  img.className = 'bomb-fx';
  img.alt = '';
  img.src = BOMB_FRAMES[0];
  img.style.width = `${BOMB_SIZE}px`;
  img.style.height = `${BOMB_SIZE}px`;
  img.style.left = `${centerX - BOMB_SIZE / 2}px`;
  img.style.bottom = `${centerBottom - BOMB_SIZE / 2}px`;
  img.style.zIndex = String(zIndex);
  dom.battleArea.appendChild(img);
  let frame = 0;
  const timer = setInterval(() => {
    frame += 1;
    if (frame >= BOMB_FRAMES.length) {
      clearInterval(timer);
      img.remove();
      return;
    }
    img.src = BOMB_FRAMES[frame];
  }, BOMB_FRAME_MS);
}

// a blast on a fighter's body: centred on its sprite as drawn right now (lift/bob included)
function bombOnFighter(fighterEl, zIndex) {
  const r = fighterEl.querySelector('.sprite-wrap img').getBoundingClientRect();
  playBomb(toDesignX(r.left + r.width / 2), toDesignBottom(r.top + r.height / 2), zIndex);
}

async function flyFireball(target) {
  const wrap = dom.fireballWrap;
  const fb = dom.fireballFx;
  const playerRect = dom.playerFighter.getBoundingClientRect();
  const enemyRect = target.el.getBoundingClientRect();
  const scale = currentScale || 1;
  const fbWidthDesign = wrap.getBoundingClientRect().width / scale || 170;

  const startX = toDesignX(playerRect.left + visibleEdgeFraction(P_IMG('POWER-1'), 'right') * playerRect.width);
  const endX = toDesignX(enemyRect.left + visibleEdgeFraction(target.img('IDLE-1'), 'left') * enemyRect.width);

  const launchX = startX - fbWidthDesign * 0.15; // emits just past the outstretched hands
  // lands with its glowing core inside the target's body, so its tail is already clear of the
  // Franky standing next to the target (same-row neighbours leave a ~86px gap)
  const impactX = endX - fbWidthDesign * 0.35;
  // aim at the same chest proportion on the target as the original single-Franky shot (170/384 of
  // its own box - Eye Flyer's smaller box still scales correctly since this is a fraction of it)
  const impactBottom = target.slot.bottom + target.size * (170 / 384);

  wrap.style.transition = 'none';
  wrap.style.left = `${launchX}px`;
  wrap.style.setProperty('--fx', '0px');
  wrap.style.setProperty('--fy', '0px');
  wrap.style.opacity = '1';
  void wrap.offsetWidth; // flush so the travel transition below actually animates
  wrap.style.transition = '';

  let frame = 0;
  const flicker = setInterval(() => {
    frame = frame ? 0 : 1;
    fb.src = FIREBALL_FRAMES[frame];
  }, 70);

  const stopZ = trackEffectZ(wrap, target); // flies behind any Franky standing in front of its path
  const fx = impactX - launchX;
  const fy = FIREBALL_LAUNCH_BOTTOM - impactBottom;
  // constant speed: a far target takes longer instead of the ball rushing to arrive in a fixed time
  const flyMs = moveMs(Math.hypot(fx, fy), FIREBALL_SPEED);
  wrap.style.transition = `transform ${flyMs}ms linear, opacity 0.08s linear`;
  wrap.style.setProperty('--fx', `${fx}px`);
  wrap.style.setProperty('--fy', `${fy}px`);
  await wait(flyMs);

  clearInterval(flicker);
  stopZ();
  wrap.style.opacity = '0';
  // blows up where it landed: on its glowing core, at its vertical middle, at the target's depth
  playBomb(impactX + fbWidthDesign * 0.5, impactBottom + FIREBALL_WRAP_H / 2, target.slot.z + 1);
}

// quick white strobe over the whole scene, like a lightning flash lighting up the sky
const FLASH_STEPS = [0.9, 0, 0.55, 0, 0.75, 0];
const FLASH_STEP_MS = 45;
const FLASH_PATTERN_MS = FLASH_STEPS.length * FLASH_STEP_MS; // ~0.27s
async function flashScreen() {
  const fl = dom.screenFlash;
  for (const op of FLASH_STEPS) {
    fl.style.opacity = String(op);
    await wait(FLASH_STEP_MS);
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
    // the -70 nudge was tuned for a 384px Franky; keep the same proportion for this target's own size
    lf.style.left = `${centerX - lfWidthDesign / 2 - 70 * (target.size / 384)}px`;
    lf.style.bottom = `${target.slot.bottom - 10}px`; // bolt lands at this Franky's feet
    // at this Franky's depth: a bolt on a back-row Franky goes behind the front row
    lf.style.zIndex = String(target.slot.z + 1);
    return lf;
  });

  flashScreen(); // runs concurrently with the bolts themselves
  // every bolt blows up on its target (one for lightning, one per Franky for the storm) - started
  // once the white strobe is over (it sits over everything and would hide the blast), and drawn
  // over its own bolt
  setTimeout(() => targets.forEach((t) => bombOnFighter(t.el, t.slot.z + 2)), FLASH_PATTERN_MS);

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

// Eye Flyer's "eye" (where its BEAM ultimate is emitted from) as a fraction of its own sprite box -
// measured directly off the IDLE-1/LASER-SHOOT artwork, which is a 1:1 canvas, so these fractions
// land on the same spot once drawn into its on-screen 384x384 box, no further correction needed.
// Re-measured as the centre of the red eye in IDLE-1/IDLE-2/LASER-SHOOT: (751, 1063) on the 2048 canvas.
const EYE_FLYER_EYE_X_FRAC = 0.367; // from the box's left edge
const EYE_FLYER_EYE_Y_FRAC = 0.481; // from the box's bottom edge

// BEAM ultimate: Eye Flyer freezes where it is (the caller adds .casting before its LASER-SHOOT
// frame, which pauses its bob and keeps its hover height), a charge glow builds on its eye - the very
// same glow, same size, that Amnuay's wave ultimate charges at his hand - and then a laser bolt
// (BEAM-LASER.png, drawn at the same scale as Eye Flyer's own art, never rotated) shoots out of the
// eye and travels to Amnuay. It moves at a fixed speed (px per ms), so a farther cast takes longer.
const BEAM_SPEED = 3.5; // design-px per ms
// BEAM-LASER.png is a 2048x2048 canvas like Eye Flyer's own frames; the laser only covers this part
const LASER_SRC = EF_IMG('BEAM-LASER');
const LASER_ART = { canvas: 2048, left: 40, right: 2007, top: 980, bottom: 1145 };
new Image().src = LASER_SRC; // load it up front so the first cast doesn't flash empty

// how much of the eye->chest dive angle a beam keeps, by horizontal gap: a close Eye Flyer's shot dives
// too steeply, so within BEAM_NEAR_PX its dive ANGLE is cut by 30%; beyond BEAM_FAR_PX it aims
// straight at the chest, and in between it blends.
const BEAM_NEAR_FLATTEN = 0.3;
const BEAM_NEAR_PX = 500;
const BEAM_FAR_PX = 800;
function beamFlattenFactor(gapPx) {
  const t = Math.min(1, Math.max(0, (gapPx - BEAM_NEAR_PX) / (BEAM_FAR_PX - BEAM_NEAR_PX)));
  return 1 - BEAM_NEAR_FLATTEN * (1 - t);
}

// design-space `bottom` for a screen-space Y, measured from .battle-area's bottom edge - the box every
// fighter and effect is positioned in (780px tall, NOT #gameRoot's 1080px: using #gameRoot put the
// glow/laser 300px too high)
function toDesignBottom(screenY) {
  return (dom.battleArea.getBoundingClientRect().bottom - screenY) / (currentScale || 1);
}

async function fireBeam(attacker, target) {
  const laser = dom.beamLaserFx;
  const art = laser.firstElementChild; // carries the image
  // the eye, measured off the sprite as it is actually drawn right now (bob/lift included - both are
  // frozen by .casting, so it stays put through the charge and the shot)
  const imgRect = attacker.el.querySelector('.sprite-wrap img').getBoundingClientRect();
  const eyeX = toDesignX(imgRect.left + EYE_FLYER_EYE_X_FRAC * imgRect.width);
  const eyeBottom = toDesignBottom(imgRect.bottom - EYE_FLYER_EYE_Y_FRAC * imgRect.height);

  await chargeGlow(eyeX, eyeBottom, attacker.slot.z + 1);

  // the laser at the same scale as Eye Flyer's own 2048 canvas is drawn at (its box size / 2048)
  const k = attacker.size / LASER_ART.canvas;
  const w = (LASER_ART.right - LASER_ART.left) * k;
  const h = (LASER_ART.bottom - LASER_ART.top) * k;
  art.style.backgroundImage = `url("${LASER_SRC}")`;
  art.style.backgroundSize = `${LASER_ART.canvas * k}px ${LASER_ART.canvas * k}px`;
  art.style.backgroundPosition = `${-LASER_ART.left * k}px ${-LASER_ART.top * k}px`;

  // anchored on its RIGHT end: it starts with that tail end sitting on the eye, the bolt already
  // sticking out in front of it, turned to point straight at Amnuay, and flies along that line until
  // its front tip touches him
  const targetRect = target.getBoundingClientRect();
  const targetEdgeX = toDesignX(targetRect.left + visibleEdgeFraction(P_IMG('IDLE-1'), 'right') * targetRect.width);
  const targetBottom = FIREBALL_LAUNCH_BOTTOM; // same chest height the fireball/lightning aim for
  // eye -> target, in screen directions (x right, y DOWN)
  const vx = targetEdgeX - eyeX;      // negative: Amnuay is to the left
  // a close Eye Flyer aims too steeply at his chest: flatten its dive by up to BEAM_NEAR_FLATTEN,
  // fading out with distance, and keep the shot on that flatter line (it lands a little higher on him)
  const rawDive = Math.atan2(eyeBottom - targetBottom, Math.abs(vx)); // + = aiming downwards
  const dive = rawDive * beamFlattenFactor(Math.abs(vx));
  const vy = Math.abs(vx) * Math.tan(dive); // + if the aim point is lower on screen than the eye
  const dist = Math.hypot(vx, vy);
  // the art points left (-x); turn it onto the eye->target line, about its right end (the eye)
  const angleDeg = Math.atan2(vy, vx) * 180 / Math.PI - 180;
  // its tip starts w along that line from the eye and has to end on the target: slide the rest
  const travel = Math.max(0, dist - w);
  const tx = (vx / dist) * travel;
  const ty = (vy / dist) * travel;
  laser.style.width = `${w}px`;
  laser.style.height = `${h}px`;
  laser.style.left = `${eyeX - w}px`;   // right end on the eye
  laser.style.bottom = `${eyeBottom - h / 2}px`;
  laser.style.zIndex = String(attacker.slot.z + 1); // in front of Eye Flyer, coming out of its eye
  laser.style.transformOrigin = 'right center';
  laser.style.transition = 'none';
  // rotate first (about the eye), then slide along the aim line - only the slide animates
  laser.style.transform = `translate(0px, 0px) rotate(${angleDeg}deg)`;
  laser.style.opacity = '1';
  void laser.offsetWidth; // flush so the flight below actually animates

  const flyMs = moveMs(travel, BEAM_SPEED);
  laser.style.transition = `transform ${flyMs}ms linear`;
  laser.style.transform = `translate(${tx}px, ${ty}px) rotate(${angleDeg}deg)`;
  await wait(flyMs);

  // it has reached Amnuay: gone on impact, blowing up where its tip hit, and Eye Flyer may move again
  laser.style.transition = 'opacity 0.08s linear';
  laser.style.opacity = '0';
  playBomb(eyeX + vx, eyeBottom - vy, Math.max(PLAYER_HOME_Z, attacker.slot.z) + 1);
  attacker.el.classList.remove('casting');
}

// back to its home spot at the same constant speed it went out
async function retreat(fighterEl, speed = RUN_SPEED) {
  await advance(fighterEl, 0, 0, speed);
}

// small camera shake - only when a hit actually lands, never on a successful guard
function shakeScreen() {
  const el = dom.battleArea;
  el.classList.remove('screen-shake');
  void el.offsetWidth; // restart the animation even if it's still mid-shake
  el.classList.add('screen-shake');
}

// anim may be null (an Eye Flyer miss, which has no dedicated dodge pose): then nothing is set and
// no shake/flash plays - whatever pose the target already has (its own floating idle) just continues
// fatal: this hit takes the target's HP to 0 - a floating enemy then plays its own fall (see fallDown)
async function playHitReaction(el, sprite, anim, holdMs = 350, fatal = false) {
  const hit = anim === 'ATTACKED';
  if (hit && fatal && el.classList.contains('floating')) {
    await fallDown(el, sprite);
    return;
  }
  if (hit && fatal) {
    // player / Franky killing blow: no ground knockback first - thrown straight into the hop
    el.classList.add('flash-white', 'hit-shake');
    shakeScreen();
    sprite(anim);
    await fatalSlide(el, sprite);
    el.classList.remove('hit-shake', 'flash-white');
    return; // the caller lays the DEAD frame down right where it lands
  }
  if (hit) {
    el.classList.add('flash-white');
    shakeScreen();
    knockOut(el);
  }
  if (anim) {
    el.classList.add('hit-shake');
    sprite(anim);
  }
  if (hit && el.classList.contains('floating')) {
    // Eye Flyer, in three beats: knocked back, and 0.1s into that it starts slowly tipping its nose
    // up; then it holds there on its ATTACKED pose for a beat so the hit reads clearly, then it
    // levels out while flying home - slower than it was knocked away
    await wait(FLOAT_TILT_DELAY_MS);
    const deg = FLOAT_KNOCK_TILT_MIN + Math.random() * (FLOAT_KNOCK_TILT_MAX - FLOAT_KNOCK_TILT_MIN);
    spinSprite(el, deg, FLOAT_TILT_IN_MS, 'ease-in-out');
    await wait(FLOAT_TILT_IN_MS + FLOAT_ATTACKED_HOLD_MS);
    el.classList.remove('hit-shake', 'flash-white');
    resyncFloatBob(el);
    // recovered: flies home on its normal idle (flickering its 2 idle frames at its own idle pace)
    let idleFrame = 1;
    sprite('IDLE-1');
    const idleFlicker = setInterval(() => {
      idleFrame = 3 - idleFrame;
      sprite(`IDLE-${idleFrame}`);
    }, ENEMY_KINDS.eyeflyer.idleMs);
    await knockReturn(el);
    clearInterval(idleFlicker);
    return;
  }
  await wait(holdMs);
  el.classList.remove('hit-shake', 'flash-white');
  if (hit) await knockReturn(el); // still on its ATTACKED pose while it glides home
}

// hit knockback: a landed hit shoves the fighter backwards (away from the way it faces - the player
// faces right so goes left, every enemy faces left so goes right) by 20% of its own box width, fast,
// then it glides slowly back to its spot. Uses the CSS `translate` property (see .fighter in style.css).
const KNOCKBACK_FRAC = 0.2;
const KNOCKBACK_OUT_MS = 150;
const KNOCKBACK_BACK_MS = 550;
// a floating enemy (Eye Flyer) is light: knocked farther back AND upward, then flies home slowly
const FLOAT_KNOCKBACK_FRAC = 0.4;    // of its box width, backwards
const FLOAT_KNOCKBACK_UP_FRAC = 0.15; // of its box height, upwards
const FLOAT_KNOCKBACK_OUT_MS = 80;   // knocked away - fast
const FLOAT_TILT_DELAY_MS = 30;      // the nose starts tipping up this long into the knockback
const FLOAT_TILT_IN_MS = 130;        // and tips up slowly over this long
const FLOAT_ATTACKED_HOLD_MS = 260;  // then holds on its ATTACKED pose this much longer before idle
const FLOAT_TILT_OUT_MS = 650;       // levels out again during the flight home
const FLOAT_KNOCKBACK_BACK_MS = 1100; // flies home - much slower than the knock away
function knockOut(el) {
  const floating = el.classList.contains('floating');
  const dir = el === dom.playerFighter ? -1 : 1;
  const dx = Math.round(dir * el.offsetWidth * (floating ? FLOAT_KNOCKBACK_FRAC : KNOCKBACK_FRAC));
  const dy = floating ? -Math.round(el.offsetHeight * FLOAT_KNOCKBACK_UP_FRAC) : 0; // - is up on screen
  el.style.setProperty('--kb-ms', `${floating ? FLOAT_KNOCKBACK_OUT_MS : KNOCKBACK_OUT_MS}ms`);
  el.style.setProperty('--kb-ease', 'ease-out');
  el.style.translate = `${dx}px ${dy}px`;
}
// a killing blow on the player or Franky: thrown straight into a short hop from where it stands -
// up off its feet and backwards, then drops to the ground, where the caller lays the DEAD frame down.
// x and y run as two separate animations (y added on top of x) so each gets its own easing: x is
// one smooth ease-out push the whole way, while y rises fast and drops with gravity-like
// acceleration. No rotation: every tilt variant tried looked comical.
const FATAL_HOP_BACK_PX = 315; // player's own killing-blow hop: distance backwards over the whole hop
const FATAL_HOP_UP_PX = 10;    // player's own apex height - just a slight lift
const FATAL_HOP_RISE_MS = 140; // up to the apex
const FATAL_HOP_FALL_MS = 380; // apex to the ground on DEAD
// when the ATTACKED pose gives way to DEAD, counted from the hit - kept separate from the apex so
// the hurt pose stays readable before it drops
const FATAL_DEAD_SWAP_MS = 320;
// Franky's killing blow travels the same distance as the player's hop, but once it lands it
// bounces back up off the ground once while still sliding backward, like Eye Flyer's own fall
// (see fallDown: "already sliding backwards during the ATTACKED hold; one ease-out push covers
// the hold and the fall") instead of sliding side to side - that read as a sway (ส่าย), not a
// bounce (กระเด็น). Still no rotation (see above: every tilt variant tried on Franky looked comical).
const FRANKY_FATAL_HOP_UP_PX = 70;      // apex of the initial throw-up - higher than the landing bounce
const FRANKY_FATAL_HOP_RISE_MS = 100;   // faster than the player's own rise - a quicker first float
const FRANKY_FATAL_BOUNCE_UP_PX = 50;   // how high the landing bounce rises
const FRANKY_FATAL_BOUNCE_MS = 220;     // how long the landing bounce takes, on top of the hop itself
const FRANKY_FATAL_BOUNCE_APEX_AT = 0.45; // where in the bounce phase it's highest
const FRANKY_FATAL_RETREAT_PX = 60;     // extra distance slid back over the bounce (315 + 60 = 375)
// any enemy standing close to the right screen edge (the front-row slots nearest it) must not slide
// its death knockback past that edge - hold it back, same as hitting a wall. Used by both Franky's
// fatalSlide and Eye Flyer's fallDown below.
const GAME_WIDTH = 1920; // design canvas width (#gameRoot) - see fitGameRoot
const EDGE_MARGIN_PX = 20; // a little daylight left between the corpse and the very edge
// how far right this enemy can still slide before its box (death frames aren't in SPRITE_BOUNDS, so
// this assumes the full box is visible - the safe, conservative edge) touches the screen edge
function rightEdgeRoom(el) {
  const left = parseFloat(el.style.left) || 0;
  const width = parseFloat(el.style.width) || 0;
  return Math.max(0, GAME_WIDTH - EDGE_MARGIN_PX - left - width);
}
async function fatalSlide(el, sprite) {
  const isPlayer = el === dom.playerFighter;
  const dir = isPlayer ? -1 : 1;
  const x0 = parseFloat(el.style.translate) || 0; // normally 0 - it starts from where it stands
  // the player's own hop is never clamped, so it keeps its full distance
  const edgeRoom = isPlayer ? FATAL_HOP_BACK_PX : rightEdgeRoom(el);
  const x1 = Math.round(x0 + dir * Math.min(FATAL_HOP_BACK_PX, edgeRoom));
  // Franky rises to its apex quicker than the player does - a snappier first float - then falls
  // at the same rate as the player's own hop
  const hopRiseMs = isPlayer ? FATAL_HOP_RISE_MS : FRANKY_FATAL_HOP_RISE_MS;
  const hopMs = hopRiseMs + FATAL_HOP_FALL_MS;
  const hopApexAt = hopRiseMs / hopMs;
  // Franky keeps sliding back, further still, all through its landing bounce; the player's own
  // hop is unchanged, so it has no bounce stage at all
  const bounceMs = isPlayer ? 0 : FRANKY_FATAL_BOUNCE_MS;
  const totalMs = hopMs + bounceMs;
  const landAt = hopMs / totalMs;
  const x2 = isPlayer ? x1 : Math.round(x0 + dir * Math.min(FATAL_HOP_BACK_PX + FRANKY_FATAL_RETREAT_PX, edgeRoom));
  const timing = { duration: totalMs, fill: 'forwards' };
  const push = el.animate([
    { translate: `${x0}px 0px`, easing: 'cubic-bezier(.25,.6,.4,1)' },
    { translate: `${x1}px 0px`, offset: landAt, easing: 'ease-out' },
    // keeps sliding back the whole time it's bouncing, instead of holding still until it's done
    { translate: `${x2}px 0px` },
  ], timing);
  const hopUpPx = isPlayer ? FATAL_HOP_UP_PX : FRANKY_FATAL_HOP_UP_PX;
  const liftKeyframes = [
    { translate: '0px 0px', easing: 'cubic-bezier(.2,.8,.4,1)' },
    // the drop accelerates like gravity (ease-in quad) - an ease-in-out hung at the top and looked floaty
    { translate: `0px ${-hopUpPx}px`, offset: hopApexAt * landAt, easing: 'cubic-bezier(.55,.085,.68,.53)' },
    { translate: '0px 0px', offset: landAt, easing: isPlayer ? undefined : 'ease-out' },
  ];
  if (!isPlayer) {
    // bounces up off the ground once - rising decelerates (ease-out), falling back accelerates
    // (ease-in), the same shape as Eye Flyer's own landing bounce
    liftKeyframes.push(
      { translate: `0px ${-FRANKY_FATAL_BOUNCE_UP_PX}px`, offset: landAt + (1 - landAt) * FRANKY_FATAL_BOUNCE_APEX_AT, easing: 'ease-in' },
      { translate: '0px 0px' },
    );
  }
  const lift = el.animate(liftKeyframes, { duration: totalMs, fill: 'forwards', composite: 'add' });
  // stays on its ATTACKED pose for a beat, then goes limp on its DEAD frame for the rest of the slide
  await wait(FATAL_DEAD_SWAP_MS);
  sprite('DEAD');
  await push.finished;
  // hand the final spot back to the inline style (no transition), then drop the finished animations
  el.style.setProperty('--kb-ms', '0ms');
  el.style.translate = `${x2}px 0px`;
  [push, lift].forEach((a) => a.cancel());
}
async function knockReturn(el) {
  const floating = el.classList.contains('floating');
  const ms = floating ? FLOAT_KNOCKBACK_BACK_MS : KNOCKBACK_BACK_MS;
  el.style.setProperty('--kb-ms', `${ms}ms`);
  el.style.setProperty('--kb-ease', 'ease-in-out');
  el.style.translate = '0px 0px';
  if (floating) spinSprite(el, 0, FLOAT_TILT_OUT_MS, 'ease-in-out'); // levels out early in the flight home
  await wait(ms);
}
// random knockback tilt for a floating enemy, in degrees - always nose-UP: it faces left, so a
// clockwise (positive) rotation lifts its front; a blow from the front never tips its nose down
const FLOAT_KNOCK_TILT_MIN = 50;
const FLOAT_KNOCK_TILT_MAX = 50; // never more than 50
// rotates only the sprite image (CSS `rotate` property, separate from its bob's translate/transform),
// about its own centre, over `ms`; see the rotate transition on .floating's img in style.css
function spinSprite(el, deg, ms, ease) {
  const img = el.querySelector('.sprite-wrap img');
  img.style.setProperty('--rot-ms', `${ms}ms`);
  img.style.setProperty('--rot-ease', ease);
  img.style.rotate = `${deg}deg`;
}

// .flash-white briefly swaps the sprite img's animation-name to the flash keyframe (see style.css),
// so its own bob restarts from scratch the moment flash-white is cleared - but the .enemy-tag's bob
// never stopped, so the two drift out of phase for good unless the tag's is restarted in lockstep.
function resyncFloatBob(el) {
  const tag = el.querySelector('.enemy-tag');
  tag.style.animation = 'none';
  void tag.offsetWidth; // force the drop to be seen before clearing it, so the bob truly restarts
  tag.style.animation = '';
}

// a floating enemy's killing blow: it freezes on its ATTACKED pose (still hovering) for a moment,
// then gets flung backwards while dropping to the ground - x eases out (thrown), the drop eases in
// (gravity), so together they trace a falling arc. The caller (killEnemy) then swaps to DEAD, which
// sits at the exact same ground height (.falling / .dead in style.css), so there's no jump.
// It tips its nose up, then spins FALL_SPINS full turn(s) on the way down and lands level for DEAD.
// the killing blow first tips its nose up (clockwise - it faces left) during the hold, then it
// carries on round the same way through one full turn on the way down, landing level for DEAD
const FALL_NOSE_UP_DEG = 18;
const FALL_SPINS = 1;
const FALL_HOLD_MS = 200;
const FALL_KNOCKBACK_FRAC = 1.5; // of its box width, backwards
// the backwards push's speed, in box-widths per ms: 20% faster than the old 1.2 widths per 1200ms.
// Its duration follows from distance / speed, so it can run a touch past the landing (a short slide).
const FALL_PUSH_SPEED = (1.2 / 1200) * 1.2;
const FALL_MS = 1000;            // whole fall: knockback, 2 spins, drop and one bounce
// the drop's shape, as fractions of FALL_MS: hits the ground, bounces up once, lands again
const FALL_LAND_AT = 0.55;       // first touch-down
const FALL_BOUNCE_AT = 0.78;     // top of the bounce
const FALL_BOUNCE_HEIGHT = 0.12; // bounce height, as a fraction of its box height
const FALL_GROUND_TOP = 0.17;    // ground level for the img's `top` - same 17% as .falling/.dead in style.css
async function fallDown(el, sprite) {
  el.classList.add('flash-white', 'hit-shake');
  shakeScreen();
  // the killing blow blows it up right where it hangs in the air (and again when it crashes, below)
  bombOnFighter(el, (Number(el.style.zIndex) || Z_BACK_ROW) + 1);
  // its dedicated death frames replace ATTACKED here, flickering through the hold and the whole fall;
  // the caller (killEnemy) swaps to DEAD once it has landed
  let deathFrame = 0;
  sprite(EF_DEATH_FRAMES[0]);
  const flicker = setInterval(() => {
    deathFrame = 1 - deathFrame;
    sprite(EF_DEATH_FRAMES[deathFrame]);
  }, EF_DEATH_FRAME_MS);
  // already sliding backwards during the ATTACKED hold; one ease-out push covers the hold and the fall
  el.style.setProperty('--kb-ms', `${Math.round(FALL_KNOCKBACK_FRAC / FALL_PUSH_SPEED)}ms`);
  el.style.setProperty('--kb-ease', 'ease-out');
  // the corpse stays where it lands, but not past the right screen edge (see rightEdgeRoom)
  const knockback = Math.min(el.offsetWidth * FALL_KNOCKBACK_FRAC, rightEdgeRoom(el));
  el.style.translate = `${Math.round(knockback)}px 0px`;
  spinSprite(el, FALL_NOSE_UP_DEG, FALL_HOLD_MS, 'ease-out'); // nose tips up during the hold
  await wait(FALL_HOLD_MS);
  el.classList.remove('hit-shake', 'flash-white');
  const img = el.querySelector('.sprite-wrap img');
  const startTop = getComputedStyle(img).top; // still hovering (hover-lift) - start the drop from there
  el.classList.remove('hover-lift');
  el.classList.add('falling');
  // drop -> bounce -> land: ease-in going down (gravity), ease-out going up (losing speed)
  const ground = `${FALL_GROUND_TOP * 100}%`;
  img.animate([
    { top: startTop, easing: 'ease-in' },
    { top: ground, offset: FALL_LAND_AT, easing: 'ease-out' },
    { top: `${(FALL_GROUND_TOP - FALL_BOUNCE_HEIGHT) * 100}%`, offset: FALL_BOUNCE_AT, easing: 'ease-in' },
    { top: ground },
  ], { duration: FALL_MS, fill: 'forwards' });
  // one clockwise turn (continuing from the nose-up tilt): fast off the hit, slowing as it lands
  spinSprite(el, 360 * FALL_SPINS, FALL_MS, 'cubic-bezier(.2,.7,.35,1)');
  await wait(FALL_MS);
  clearInterval(flicker);
  spinSprite(el, 0, 0, 'linear'); // 360deg looks the same as 0 - reset it instantly for the DEAD frame
  // it's a machine: it blows up again as it crashes down, just in front of its own wreck
  bombOnFighter(el, (Number(el.style.zIndex) || Z_BACK_ROW) + 1);
}

// Eye Flyer's stand-in for a guard/dodge pose: since it has no dedicated frame, a miss instead has
// it dart up and away to the right quickly, then drift back to its own spot slowly and gradually.
const EYEFLYER_DODGE_DX = 135;      // backwards: the old 90px + 50%
// upwards: 200% of the lift it gets from a landed hit (FLOAT_KNOCKBACK_UP_FRAC of its box height)
const EYEFLYER_DODGE_UP_MULT = 2;
const EYEFLYER_DODGE_OUT_MS = 180;  // quick dart away
const EYEFLYER_DODGE_BACK_MS = 750; // then a slow drift back
// it should already be clear of the spot this long before Amnuay's run-in reaches it
const EYEFLYER_DODGE_LEAD_MS = 60;
// split in two so the dart away can start DURING Amnuay's run-in (it reads the incoming blow and is
// gone before he arrives), and the drift back only after his swing has hit empty air.
// Always the same fixed distance, so fixed durations already give a consistent speed here.
async function dodgeOut(el) {
  const dy = -Math.round(el.offsetHeight * FLOAT_KNOCKBACK_UP_FRAC * EYEFLYER_DODGE_UP_MULT); // - is up
  await moveTo(el, EYEFLYER_DODGE_DX, dy, EYEFLYER_DODGE_OUT_MS);
}
async function dodgeBack(el) {
  await wait(80);
  await moveTo(el, 0, 0, EYEFLYER_DODGE_BACK_MS);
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
// after a melee strike lands (or whiffs), Amnuay keeps his strike pose this long before running home
const PLAYER_STRIKE_HOLD_MS = 300;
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
  const moveSpeed = isDash ? DASH_SPEED : RUN_SPEED;
  // a normal hit's outcome is rolled up front: a kind with no guard pose (Eye Flyer) that is going
  // to avoid it has to start dodging while Amnuay is still running in, not after the swing lands
  const normalRoll = isUltimate ? null
    : computeNormalDamage(card.atk, state.player.level, move.enemyDef, state.enemy.level);
  const willDodge = !!normalRoll && normalRoll.defended && !ENEMY_KINDS[target.kind].hasGuardPose;
  let dodgeOutDone = Promise.resolve();
  // picked up front so the run-in can swap to it before Amnuay actually arrives
  const normalFrame = !isUltimate && Math.random() < 0.5 ? 'PUNCH' : 'KICK';

  if (!stationary) {
    const moverFrame = isDash ? move.power.key : 'ATTACK';
    setPlayerSprite(moverFrame);
    // run all the way to this Franky's real spot: horizontally into its body, vertically to its row
    const dx = computeApproachDx(
      dom.playerFighter, target.el, true,
      P_IMG(moverFrame), target.img('IDLE-1')
    );
    const dy = computeApproachDy(dom.playerFighter, target.el);
    if (willDodge) {
      // time the dart away to finish just before Amnuay arrives at the spot it was hovering in
      const approachMs = moveMs(Math.hypot(dx, dy), moveSpeed);
      startIdle(target);
      dodgeOutDone = (async () => {
        await wait(Math.max(0, approachMs - EYEFLYER_DODGE_OUT_MS - EYEFLYER_DODGE_LEAD_MS));
        await dodgeOut(target.el);
      })();
    }
    if (isUltimate) {
      await advance(dom.playerFighter, dx, dy, moveSpeed);
    } else {
      // swap off the ATTACK (running) pose onto the real punch/kick a beat before landing, instead
      // of only once Amnuay has fully arrived
      await advanceToStrike(dom.playerFighter, dx, dy, moveSpeed, () => setPlayerSprite(normalFrame));
    }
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
    const r = normalRoll;
    damage = r.damage; defended = r.defended;
    // Eye Flyer has no dedicated guard/dodge frame - a miss just leaves it floating in its own idle
    animName = defended ? (ENEMY_KINDS[target.kind].hasGuardPose ? 'GUARD' : null) : 'ATTACKED';
    setMessage(defended ? `${target.name} ป้องกันได้! ไม่เสียพลัง` : `Amnuay โจมตีโดน! ${target.name} เสียพลัง ${damage}`);
  }

  if (isFireball) {
    await chargeFireballGlow(); // glow builds at Amnuay's hand first; the shot fires only once it's grown
    await flyFireball(target); // the fireball's flight *is* the travel/impact beat for this move
  } else if (isLightning) {
    await strikeLightning(target); // the bolt's strike *is* the impact beat for this move
  }
  // otherwise (normal hit / dash) the punch/kick/charge already landed on arrival - the defender
  // reacts immediately on contact instead of waiting a beat after the swing connects

  target.hp = clamp(target.hp - damage, 0, target.maxHp);
  renderBars();

  // Amnuay's own return-to-idle runs independently of the defender's reaction:
  // ranged ultimates (wave / lightning) linger on their pose a bit longer, everything else snaps back fast.
  const attackerHome = (async () => {
    if (stationary) {
      await wait(700);
      setPlayerSprite('IDLE-1');
    } else {
      await wait(PLAYER_STRIKE_HOLD_MS); // holds the punch/kick/dash pose a beat before heading home
      setPlayerSprite('IDLE-1');
      await retreat(dom.playerFighter, moveSpeed);
    }
    stopZ();
    dom.playerFighter.style.zIndex = String(PLAYER_HOME_Z);
    startIdle(playerActor);
  })();

  if (!animName) {
    // no dedicated guard/dodge pose for this kind - it already flew off up and to the right during
    // Amnuay's run-in (see willDodge above); now that his swing has missed, it glides back
    await dodgeOutDone;
    await dodgeBack(target.el);
  } else {
    // the target reacts (ATTACKED/GUARD) right away, on its own normal hold - not delayed by Amnuay's pose
    await playHitReaction(target.el, (f) => target.setSprite(f), animName, 350, target.hp <= 0);
  }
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
  setMessage(`Amnuay ใช้ท่าไม้ตาย "${move.power.label}"! ฟาดศัตรูทั้ง ${targets.length} ตัว ตัวละ ${damage}`);

  await strikeLightning(targets);

  targets.forEach((t) => { t.hp = clamp(t.hp - damage, 0, t.maxHp); });
  renderBars();

  const attackerHome = (async () => {
    await wait(700); // ranged ultimate: linger on the pose like the single lightning does
    setPlayerSprite('IDLE-1');
    startIdle(playerActor);
  })();

  await Promise.all(targets.map((t) => playHitReaction(t.el, (f) => t.setSprite(f), 'ATTACKED', 350, t.hp <= 0)));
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
  // each enemy's own body silhouette (idle frame); claws/arms/wings poking out are ignored,
  // otherwise unknown frames would count as the whole 384px box and an attacker could never be
  // "clear" at Amnuay
  const enemy = enemies.find((e) => e.el === el);
  const src = enemy ? enemy.img('IDLE-1') : E_IMG('IDLE-1');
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

// Eye Flyer's two zodiac-triggered ultimates: FIRE is the same crash-in motion as its normal
// attack, just stronger and (like every ultimate in this game) guard-proof; BEAM is a ranged,
// stand-still shot (see fireBeam above).
const EYEFLYER_FIRE_MULT = 1.35;
const EYEFLYER_BEAM_MULT = 1.7;

async function performEnemyAttack(attacker, enemyCard, playerDef, move = { type: 'normal' }) {
  stopIdle(attacker);
  stopIdle(playerActor); // player is the defender here; keep its sprite under manual control too

  const kind = ENEMY_KINDS[attacker.kind];
  const isUltimate = move.type === 'ultimate';
  const isBeam = isUltimate && move.power === 'BEAM';       // ranged - Eye Flyer stays put
  const isFireAttack = isUltimate && move.power === 'FIRE'; // same crash-in motion as normal, just stronger

  if (isBeam) {
    // freeze in place first (bob paused, hover height kept), so the LASER-SHOOT swap below doesn't
    // drop it and the eye stays put while it charges and fires (fireBeam removes .casting)
    attacker.el.classList.add('casting');
    attacker.setSprite(kind.attackFrame); // LASER-SHOOT: holds this pose while its eye charges, then fires
    const damage = computeUltimateDamage(enemyCard.atk, state.enemy.level, state.player.level, EYEFLYER_BEAM_MULT);
    setMessage(`${attacker.name} ใช้ท่าไม้ตาย "ยิงลำแสง"! ยิงใส่ Amnuay แรง ${damage}`);

    await fireBeam(attacker, dom.playerFighter); // the beam's own travel *is* the impact beat for this move

    state.player.hp = clamp(state.player.hp - damage, 0, state.player.maxHp);
    renderBars();

    const attackerHome = (async () => {
      await wait(500); // ranged ultimate: linger on its pose a bit, like the player's own wave/lightning do
      attacker.setSprite('IDLE-1');
      startIdle(attacker);
    })();

    await playHitReaction(dom.playerFighter, setPlayerSprite, 'ATTACKED', 350, state.player.hp <= 0);
    await attackerHome;

    if (state.player.hp <= 0) {
      setPlayerSprite('DEAD');
      dom.playerFighter.classList.add('dead');
      return true;
    }
    setPlayerSprite('IDLE-1');
    startIdle(playerActor);
    return false;
  }

  // normal attack, and the FIRE ultimate: both crash straight into Amnuay, just with a different
  // pose and (for the ultimate) stronger, guard-proof damage
  const stopZ = trackAttackerZ(attacker); // behind the other enemies while passing them, over Amnuay once clear
  const moveFrame = isFireAttack ? 'FIRE ATTACK' : kind.attackFrame;
  attacker.setSprite(moveFrame);
  // constant speed either way (see RUN_SPEED/DASH_SPEED): a flying drone just has a faster one
  const moveSpeed = attacker.fastMove ? EYEFLYER_SPEED : RUN_SPEED;
  // measured from the attacker's own BODY (idle silhouette), not its attack frame's reach: it has
  // to walk right into Amnuay and visibly cover him on the hit
  const enemyDx = computeApproachDx(
    attacker.el, dom.playerFighter, false,
    attacker.img('IDLE-1'), P_IMG('IDLE-1'), ENEMY_BODY_OVERLAP
  );
  const enemyDy = computeApproachDy(attacker.el, dom.playerFighter);
  // Franky swaps to its dedicated claw frame a beat before impact, instead of only once it has
  // fully arrived; Eye Flyer only has the one frame, so it just keeps running in on it
  if (kind.hasClaw) {
    await advanceToStrike(attacker.el, enemyDx, enemyDy, moveSpeed, () => attacker.setSprite('CLAW'));
  } else {
    await advance(attacker.el, enemyDx, enemyDy, moveSpeed);
  }

  let damage, defended;
  if (isFireAttack) {
    damage = computeUltimateDamage(enemyCard.atk, state.enemy.level, state.player.level, EYEFLYER_FIRE_MULT);
    defended = false;
    setMessage(`${attacker.name} ใช้ท่าไม้ตาย "พุ่งชนเพลิง"! โจมตีโดน Amnuay เสียพลัง ${damage}`);
  } else {
    const r = computeNormalDamage(enemyCard.atk, state.enemy.level, playerDef, state.player.level);
    damage = r.damage; defended = r.defended;
    setMessage(defended ? `Amnuay ป้องกันการโจมตีของ ${attacker.name} ได้!` : `${attacker.name} โจมตีโดน! Amnuay เสียพลัง ${damage}`);
  }
  // Amnuay reacts immediately on contact instead of waiting a beat after the charge/claw connects

  state.player.hp = clamp(state.player.hp - damage, 0, state.player.maxHp);
  renderBars();

  // attacker snaps back to idle right away; the defender holds its reaction pose on its own clock
  attacker.setSprite('IDLE-1');
  const attackerHome = (async () => {
    await retreat(attacker.el, moveSpeed);
    stopZ();
    attacker.el.style.zIndex = String(attacker.slot.z);
    startIdle(attacker);
  })();

  const animName = defended ? 'GUARD' : 'ATTACKED';
  await playHitReaction(dom.playerFighter, setPlayerSprite, animName, 350, state.player.hp <= 0);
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
  const order = turns.map((t) => (t.who === 'player' ? 'Amnuay' : t.who.name)).join(' → ');
  setMessage(`เปิดไพ่! ศัตรูทุกตัวจะโจมตีด้วย\nลำดับ (DEF สูงก่อน): ${order}`);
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
      // a zodiac-matching card (e.g. Eye Flyer's own CAPRICORN) unlocks a random pick among that
      // kind's own ultimates, the same way the player's SAGITTARIUS card unlocks POWER_MOVES
      const enemyKind = ENEMY_KINDS[enemy.kind];
      let enemyMove = { type: 'normal' };
      const zodiacMatch = enemyKind.zodiac && turn.card.zodiac === enemyKind.zodiac;
      if ((zodiacMatch || DEBUG_ENEMY_ALWAYS_ULTIMATE) && enemyKind.ultimates.length) {
        enemyMove = { type: 'ultimate', power: enemyKind.ultimates[rand(0, enemyKind.ultimates.length - 1)] };
      }
      const playerDown = await performEnemyAttack(enemy, turn.card, playerCard.def, enemyMove);
      if (playerDown) return { playerDown: true, downed };
    }
    await wait(250);
  }
  return { playerDown: false, downed };
}

// ---------- "เลือกวิธีต่อสู้!" gate: the dealt hand stays face-down until a method is chosen ----------
function waitForCombatMethod() {
  return new Promise((resolve) => {
    const pick = (result) => { backHandler = null; clearChoices(); resolve(result); };
    setMessage('เลือกวิธีต่อสู้!');
    showChoices([
      { label: 'เลือกไพ่เพื่อโจมตี', onClick: () => pick('card') },
      { label: 'เล่นอัตโนมัติ', onClick: () => pick('auto') },
      { label: 'ย้อนกลับ', onClick: () => pick('back') },
    ]);
    // a clickable stand-in for the Esc/Backspace shortcut, in case the player doesn't know it
    backHandler = () => pick('back');
  });
}

// ---------- main game loop ----------
async function showEncounter() {
  dom.encounterBanner.textContent = `พบศัตรู ${enemyCount} ตัว!`;
  dom.encounterBanner.classList.add('show');
  setMessage(`พบศัตรู ${enemyCount} ตัว ต้องการจะทำอะไร?`);
  renderFacedownDeck(6); // cards wait face-down until the player commits to fight
  await waitForIntroChoice();
  dom.encounterBanner.classList.remove('show');
}

async function battleLoop() {
  outer: while (true) {
    clearRevealSlots();
    showAutoBtn(false);
    let hand = generateHand(6);
    renderFacedownDeck(hand.length); // cards wait face-down until a method is chosen below

    if (!autoPlay) {
      const method = await waitForCombatMethod();
      if (method === 'back') { await showEncounter(); continue; }
      if (method === 'auto') autoPlay = true;
    }

    // reveal-and-pick: backing out of card-pick itself returns to the gate above ("continue
    // outer"), but backing out of target-select deals a fresh hand and comes straight back here
    // instead - no need to ask "เลือกวิธีต่อสู้!" again when the player already answered it
    let chosen, move, isStorm, target;
    cardPick: while (true) {
      setMessage('เลือกไพ่เพื่อโจมตี!');
      const handPicked = renderPlayerHand(hand);
      pendingAuto = autoPickCard;
      if (autoPlay) {
        scheduleAuto(900);
      } else {
        // a clickable stand-in for the Esc/Backspace shortcut, in case the player doesn't know it
        showChoices([{ label: 'ย้อนกลับ', onClick: () => backHandler() }]);
      }
      const backRequested = new Promise((resolve) => { backHandler = () => resolve(GO_BACK); });
      const picked = await Promise.race([handPicked, backRequested]);
      clearChoices();
      backHandler = null;
      pendingAuto = null;
      if (picked === GO_BACK) {
        // un-confirm the method choice - back to "เลือกวิธีต่อสู้!" with the same squad
        dom.cardRow.innerHTML = '';
        continue outer;
      }
      chosen = picked;

      move = { type: 'normal' };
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
      isStorm = !!(move.power && move.power.aoe);
      target = isStorm ? null : await waitForTarget();
      if (target === GO_BACK) {
        // un-confirm this card - a fresh hand, straight back to "เลือกไพ่เพื่อโจมตี!"
        hand = generateHand(6);
        renderFacedownDeck(hand.length);
        continue cardPick;
      }
      break;
    }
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
      setMessage(won ? 'คุณชนะ! ศัตรูทั้งหมดพ่ายแพ้' : 'คุณแพ้! Amnuay สิ้นสติ');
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
  dom.playerFighter.classList.remove('dead');
  dom.playerFighter.style.zIndex = String(PLAYER_HOME_Z);
  dom.playerFighter.style.setProperty('--dx', '0px');
  dom.playerFighter.style.setProperty('--dy', '0px');
  // a fatal hit leaves him at his knocked-back spot - snap home for the new game
  dom.playerFighter.style.setProperty('--kb-ms', '0ms');
  dom.playerFighter.style.translate = '0px 0px';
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
