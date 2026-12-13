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
];

// ---------- state ----------
const state = {
  player: { name: 'Amnuay', level: 1, hp: 100, maxHp: 100, be: 100, maxBe: 100 },
  enemy: { name: 'Franky', level: 1, hp: 50, maxHp: 50, be: 0, maxBe: 100 },
};

// ---------- dom refs ----------
const dom = {
  playerLevel: document.getElementById('playerLevel'),
  playerHpFill: document.getElementById('playerHpFill'),
  playerHpNum: document.getElementById('playerHpNum'),
  playerBeFill: document.getElementById('playerBeFill'),
  playerBeNum: document.getElementById('playerBeNum'),
  enemyHpFill: document.getElementById('enemyHpFill'),
  enemyHpNum: document.getElementById('enemyHpNum'),
  encounterBanner: document.getElementById('encounterBanner'),
  playerRevealSlot: document.getElementById('playerRevealSlot'),
  enemyRevealSlot: document.getElementById('enemyRevealSlot'),
  playerFighter: document.getElementById('playerFighter'),
  enemyFighter: document.getElementById('enemyFighter'),
  playerSprite: document.getElementById('playerSprite'),
  enemySprite: document.getElementById('enemySprite'),
  fireballFx: document.getElementById('fireballFx'),
  lightningFx: document.getElementById('lightningFx'),
  screenFlash: document.getElementById('screenFlash'),
  battleArea: document.querySelector('.battle-area'),
  bgMusic: document.getElementById('bgMusic'),
  messageText: document.getElementById('messageText'),
  choiceRow: document.getElementById('choiceRow'),
  cardRow: document.getElementById('cardRow'),
};

// ---------- background music (looping, 30% quieter, restarts on "new game") ----------
dom.bgMusic.volume = 0.7;
dom.bgMusic.loop = true;
dom.bgMusic.play().catch(() => {}); // browsers may block this until a real user gesture happens
window.addEventListener('click', () => {
  if (dom.bgMusic.paused) dom.bgMusic.play().catch(() => {});
}, { once: true });

// ---------- small utils ----------
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function setMessage(text) { dom.messageText.textContent = text; }

function renderBars() {
  dom.playerLevel.textContent = state.player.level;
  dom.playerHpFill.style.width = `${(state.player.hp / state.player.maxHp) * 100}%`;
  dom.playerHpNum.textContent = `${Math.max(0, state.player.hp)}/${state.player.maxHp}`;
  dom.playerBeFill.style.width = `${(state.player.be / state.player.maxBe) * 100}%`;
  dom.playerBeNum.textContent = `${state.player.be}/${state.player.maxBe}`;
  dom.enemyHpFill.style.width = `${(state.enemy.hp / state.enemy.maxHp) * 100}%`;
  dom.enemyHpNum.textContent = `${Math.max(0, state.enemy.hp)}/${state.enemy.maxHp}`;
}

// ---------- level test controls ----------
// plain "+" / "-": Amnuay's own test level (1-99, cosmetic)
// ctrl + "+": bump Franky to Level 50 (hits much harder) · ctrl + "-": back to Level 1 (normal)
window.addEventListener('keydown', (e) => {
  if (e.key !== '+' && e.key !== '=' && e.key !== '-' && e.key !== '_') return;
  const isPlus = (e.key === '+' || e.key === '=');

  if (e.ctrlKey) {
    e.preventDefault(); // don't let the browser zoom on ctrl +/-
    state.enemy.level = isPlus ? 50 : 1;
    setMessage(isPlus
      ? 'ทดสอบ: Franky Level 50 — โจมตีแรงขึ้นมาก!'
      : 'ทดสอบ: Franky Level 1 — กลับมาปกติ');
    return;
  }

  const delta = isPlus ? 1 : -1;
  state.player.level = clamp(state.player.level + delta, 1, 99);
  dom.playerLevel.classList.remove('flash');
  void dom.playerLevel.offsetWidth;
  dom.playerLevel.classList.add('flash');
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
const idleLoop = {
  player: { frame: 1, timer: null, active: true },
  enemy: { frame: 1, timer: null, active: true },
};

function startIdle(who) {
  const loop = idleLoop[who];
  loop.active = true;
  stopIdle(who, false);
  loop.timer = setInterval(() => {
    if (!loop.active) return;
    loop.frame = loop.frame === 1 ? 2 : 1;
    if (who === 'player') dom.playerSprite.src = P_IMG(`IDLE-${loop.frame}`);
    else dom.enemySprite.src = E_IMG(`IDLE-${loop.frame}`);
  }, 650);
}
function stopIdle(who, markInactive = true) {
  const loop = idleLoop[who];
  if (markInactive) loop.active = false;
  if (loop.timer) clearInterval(loop.timer);
  loop.timer = null;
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
    const opts = POWER_MOVES.map((move) => ({
      label: `${move.label} (${move.cost} BE)`,
      cls: 'power-opt',
      disabled: state.player.be < move.cost,
      onClick: () => { clearChoices(); resolve(move); },
    }));
    setMessage('ท่าไม้ตาย! ไพ่ตรงราศีประจำตัว เลือกท่าที่ต้องการใช้');
    showChoices(opts);
  });
}

// ---------- sprite action helpers ----------
function setPlayerSprite(frame) { dom.playerSprite.src = P_IMG(frame); }
function setEnemySprite(frame) {
  dom.enemySprite.src = frame === 'CLAW' ? E_IMG('CLAW') : E_IMG(frame);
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

async function advance(fighterEl, dx, ms = 380) {
  fighterEl.style.setProperty('--dx', `${dx}px`);
  await wait(ms);
}

// launches the wave-ultimate fireball from Amnuay's hand to Franky, fast, flickering between
// its two fire frames, using the same real-pixel-edge measurement as the melee approach.
const FIREBALL_FRAMES = ['Image/Effect/Maeries/BALL FIRE/FIREBALL-1.png', 'Image/Effect/Maeries/BALL FIRE/FIREBALL-2.png'];
async function flyFireball() {
  const fb = dom.fireballFx;
  const playerRect = dom.playerFighter.getBoundingClientRect();
  const enemyRect = dom.enemyFighter.getBoundingClientRect();
  const scale = currentScale || 1;
  const fbWidthDesign = fb.getBoundingClientRect().width / scale || 170;

  const startX = (playerRect.left + visibleEdgeFraction(P_IMG('POWER-1'), 'right') * playerRect.width) / scale;
  const endX = (enemyRect.left + visibleEdgeFraction(E_IMG('IDLE-1'), 'left') * enemyRect.width) / scale;

  const launchX = startX - fbWidthDesign * 0.15; // emits just past the outstretched hands
  const impactX = endX - fbWidthDesign * 0.85;   // its bright leading tip sits near the right edge

  fb.style.transition = 'none';
  fb.style.left = `${launchX}px`;
  fb.style.setProperty('--fx', '0px');
  fb.style.opacity = '1';
  void fb.offsetWidth; // flush so the travel transition below actually animates
  fb.style.transition = '';

  let frame = 0;
  const flicker = setInterval(() => {
    frame = frame ? 0 : 1;
    fb.src = FIREBALL_FRAMES[frame];
  }, 70);

  fb.style.setProperty('--fx', `${impactX - launchX}px`);
  await wait(200); // fast - matches "พุ่งไปชนด้วยความเร็ว"

  clearInterval(flicker);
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

// strikes a bolt of lightning down onto Franky for the lightning ultimate - it doesn't
// travel like the fireball, it just cracks down on top of him and flickers briefly.
const LIGHTNING_FRAMES = ['Image/Effect/Maeries/ELECTRIC/LIGHTNING-1.png', 'Image/Effect/Maeries/ELECTRIC/LIGHTNING-2.png'];
async function strikeLightning() {
  const lf = dom.lightningFx;
  const enemyRect = dom.enemyFighter.getBoundingClientRect();
  const scale = currentScale || 1;
  const centerX = (enemyRect.left + enemyRect.width / 2) / scale;
  const lfWidthDesign = lf.getBoundingClientRect().width / scale || 320;

  lf.style.left = `${centerX - lfWidthDesign / 2 - 70}px`;

  flashScreen(); // runs concurrently with the bolt itself

  let frame = 0;
  lf.style.opacity = '1';
  const flicker = setInterval(() => {
    frame = frame ? 0 : 1;
    lf.src = LIGHTNING_FRAMES[frame];
  }, 60);

  await wait(380);

  clearInterval(flicker);
  lf.style.opacity = '0';
}

async function retreat(fighterEl, ms = 380) {
  fighterEl.style.setProperty('--dx', `0px`);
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
// test lever: at Level 50 Franky's attack value hits 3x as hard (see ctrl +/- above)
function enemyAttackValue(card) {
  const mult = state.enemy.level >= 50 ? 3 : 1;
  return card.atk * mult;
}
function computeNormalDamage(attackerAtk, defenderDef) {
  if (defenderDef >= attackerAtk) {
    return { damage: 0, defended: true };
  }
  return { damage: Math.max(1, attackerAtk - defenderDef), defended: false };
}
function computeUltimateDamage(attackerAtk, mult) {
  return Math.round(attackerAtk * mult);
}

// ---------- one side's attack sequence ----------
async function performPlayerAttack(card, move) {
  stopIdle('player');
  stopIdle('enemy'); // enemy is the defender here; keep its sprite under manual control too
  dom.playerFighter.classList.add('on-top');
  dom.enemyFighter.classList.remove('on-top');
  const isUltimate = move && move.type === 'ultimate';
  // ranged ultimates (wave / lightning) fire from a standstill, no windup/approach
  const stationary = isUltimate && (move.power.key === 'POWER-1' || move.power.key === 'POWER-2');
  // the charge ultimate (dash) uses only its own pose, no ATTACK windup, and moves fast
  const isDash = isUltimate && move.power.key === 'POWER-3';
  // the wave ultimate throws an actual fireball projectile instead of a generic impact beat
  const isFireball = isUltimate && move.power.key === 'POWER-1';
  // the lightning ultimate cracks a bolt down onto Franky instead of a generic impact beat
  const isLightning = isUltimate && move.power.key === 'POWER-2';
  const moveMs = isDash ? 150 : 380;

  if (!stationary) {
    if (isDash) dom.playerFighter.classList.add('fast-move');
    const moverFrame = isDash ? move.power.key : 'ATTACK';
    setPlayerSprite(moverFrame);
    const dx = computeApproachDx(
      dom.playerFighter, dom.enemyFighter, true,
      P_IMG(moverFrame), E_IMG('IDLE-1')
    );
    await advance(dom.playerFighter, dx, moveMs);
  }

  let damage, defended, animName;
  if (isUltimate) {
    setPlayerSprite(move.power.key);
    damage = computeUltimateDamage(card.atk, move.power.mult);
    defended = false;
    animName = 'ATTACKED';
    state.player.be = clamp(state.player.be - move.power.cost, 0, state.player.maxBe);
    setMessage(`Amnuay ใช้ท่าไม้ตาย "${move.power.label}"! โจมตี ${damage} แรง`);
  } else {
    const normalFrame = Math.random() < 0.5 ? 'PUNCH' : 'KICK';
    setPlayerSprite(normalFrame);
    const r = computeNormalDamage(card.atk, move.enemyDef);
    damage = r.damage; defended = r.defended;
    animName = defended ? 'GUARD' : 'ATTACKED';
    setMessage(defended ? `ศัตรูป้องกันได้! ไม่เสียพลัง` : `Amnuay โจมตีโดน! ศัตรูเสียพลัง ${damage}`);
  }

  if (isFireball) {
    await flyFireball(); // the fireball's flight *is* the travel/impact beat for this move
  } else if (isLightning) {
    await strikeLightning(); // the bolt's strike *is* the impact beat for this move
  } else {
    await wait(120);
  }

  state.enemy.hp = clamp(state.enemy.hp - damage, 0, state.enemy.maxHp);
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
    startIdle('player');
  })();

  // Franky reacts (ATTACKED/GUARD) right away, on its own normal hold - not delayed by Amnuay's pose
  await playHitReaction(dom.enemyFighter, setEnemySprite, animName);
  await attackerHome;

  if (state.enemy.hp <= 0) {
    setEnemySprite('DEAD');
    dom.enemyFighter.classList.add('dead');
    return true; // enemy defeated; player already back to idle
  }

  setEnemySprite('IDLE-1');
  startIdle('enemy');
  return false;
}

async function performEnemyAttack(enemyCard, playerDef) {
  stopIdle('enemy');
  stopIdle('player'); // player is the defender here; keep its sprite under manual control too
  dom.enemyFighter.classList.add('on-top');
  dom.playerFighter.classList.remove('on-top');
  setEnemySprite('ATTACK');
  const enemyDx = computeApproachDx(
    dom.enemyFighter, dom.playerFighter, false,
    E_IMG('ATTACK'), P_IMG('IDLE-1')
  );
  await advance(dom.enemyFighter, enemyDx);

  setEnemySprite('CLAW');
  const { damage, defended } = computeNormalDamage(enemyAttackValue(enemyCard), playerDef);
  setMessage(defended ? `Amnuay ป้องกันการโจมตีของ Franky ได้!` : `Franky โจมตีโดน! Amnuay เสียพลัง ${damage}`);
  await wait(120);

  state.player.hp = clamp(state.player.hp - damage, 0, state.player.maxHp);
  renderBars();

  // attacker snaps back to idle right away; the defender holds its reaction pose on its own clock
  setEnemySprite('IDLE-1');
  const attackerHome = (async () => {
    await retreat(dom.enemyFighter);
    startIdle('enemy');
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
  startIdle('player');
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

// shows each side's chosen card right under that character's own stat panel
function renderRevealInfo(playerCard, enemyCard) {
  closeAllHandCards();
  const mini = (card) => `
    <div class="reveal-card-mini">
      <img class="card-layer" src="${C_IMG('CARD')}">
      <img class="card-layer" src="${C_IMG(card.zodiac)}">
      <img class="card-layer" src="${numTopSrc(card.atk)}">
      <img class="card-layer" src="${numBotSrc(card.def)}">
    </div>`;
  dom.playerRevealSlot.innerHTML = mini(playerCard);
  dom.enemyRevealSlot.innerHTML = mini(enemyCard);
}
function clearRevealSlots() {
  dom.playerRevealSlot.innerHTML = '';
  dom.enemyRevealSlot.innerHTML = '';
}

// ---------- round orchestration ----------
async function resolveRound(playerCard, enemyCard, move) {
  renderRevealInfo(playerCard, enemyCard);
  const firstIsPlayer = playerCard.def === enemyCard.def
    ? Math.random() < 0.5
    : playerCard.def > enemyCard.def;

  setMessage(`เปิดไพ่! ${firstIsPlayer ? 'Amnuay' : 'Franky'} มีพลังรับสูงกว่า จะโจมตีก่อน`);
  await wait(1100);

  let gameOver = false, winner = null;

  if (firstIsPlayer) {
    const enemyDown = await performPlayerAttack(playerCard, { ...move, enemyDef: enemyCard.def });
    if (enemyDown) { gameOver = true; winner = 'player'; }
    else {
      const playerDown = await performEnemyAttack(enemyCard, playerCard.def);
      if (playerDown) { gameOver = true; winner = 'enemy'; }
    }
  } else {
    const playerDown = await performEnemyAttack(enemyCard, playerCard.def);
    if (playerDown) { gameOver = true; winner = 'enemy'; }
    else {
      const enemyDown = await performPlayerAttack(playerCard, { ...move, enemyDef: enemyCard.def });
      if (enemyDown) { gameOver = true; winner = 'player'; }
    }
  }

  return { gameOver, winner };
}

// ---------- main game loop ----------
async function showEncounter() {
  dom.encounterBanner.textContent = 'พบศัตรู Franky!';
  dom.encounterBanner.classList.add('show');
  setMessage('พบศัตรู Franky ต้องการจะทำอะไร?');
  renderFacedownDeck(6); // cards wait face-down until the player commits to fight
  await waitForIntroChoice();
  dom.encounterBanner.classList.remove('show');
}

async function battleLoop() {
  while (true) {
    clearRevealSlots();
    setMessage('เลือกไพ่เพื่อโจมตี!');
    const hand = generateHand(6);
    const enemyCard = generateCard(); // hidden until player chooses

    const chosen = await renderPlayerHand(hand);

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

    const { gameOver, winner } = await resolveRound(chosen, enemyCard, move);

    if (gameOver) {
      await wait(500);
      clearRevealSlots();
      setMessage(winner === 'player' ? 'คุณชนะ! Franky พ่ายแพ้' : 'คุณแพ้! Amnuay สิ้นสติ');
      showChoices([{
        label: 'เริ่มใหม่',
        onClick: () => { clearChoices(); resetGame(); },
      }]);
      return;
    }

    await wait(400);
  }
}

function restartMusic() {
  dom.bgMusic.currentTime = 0;
  dom.bgMusic.play().catch(() => {}); // ignored: browser may still be waiting on a user gesture
}

function resetGame() {
  restartMusic();
  state.player.hp = state.player.maxHp;
  state.player.be = state.player.maxBe;
  state.enemy.hp = state.enemy.maxHp;
  dom.playerFighter.classList.remove('dead', 'on-top');
  dom.enemyFighter.classList.remove('dead', 'on-top');
  dom.playerFighter.style.setProperty('--dx', '0px');
  dom.enemyFighter.style.setProperty('--dx', '0px');
  setPlayerSprite('IDLE-1');
  setEnemySprite('IDLE-1');
  renderBars();
  dom.cardRow.innerHTML = '';
  clearRevealSlots();
  startIdle('player');
  startIdle('enemy');
  runGame();
}

async function runGame() {
  renderBars();
  startIdle('player');
  startIdle('enemy');
  await showEncounter();
  await battleLoop();
}

runGame();
