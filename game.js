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

// ---------- sound effects (real clips from Image/Audio/SFX) ----------
const SFX_DIR = 'Image/Audio/SFX/';
// one clip can back several cues - there are far fewer recorded clips than distinct moments
const SFX_FILES = {
  click: 'Select-Menu.mp3', // a command button (the combat-method gate, auto-play, "เลือกไพ่ใบอื่น"...)
  select: 'Select.mp3',     // picking a card - also still the ally-target pick for the heal ultimate
  selectEnemy: 'Select Enemy.mp3', // picking which enemy to attack
  changeCard: 'Change Card.mp3', // a fresh hand is dealt
  hit: 'ATTACKED.mp3',
  guard: 'FAIL.mp3',        // the attack is blocked/defended
  dodge: 'Punch and Kick.mp3', // Eye Flyer specifically: no guard pose, it dodges clear instead
  knockout: 'ATTACKED.mp3', // one fighter falls - same hit sound whether it's fatal or not
  chargeUp: 'ATTACK FIRE.mp3',
  explosion: 'Explode.mp3',
  thunder: 'Strom.mp3',
  dash: 'ATTACK FIRE.mp3',
  heal: 'flip card.mp3',
  powerUp: 'power-up.mp3',  // the ally on the receiving end of the heal, once its glow starts
  ultimateCast: 'ATTACK FIRE.mp3',
  enemyCast: 'ATTACK FIRE.mp3',
  victory: 'Winner.mp3',
  defeat: 'Lose.mp3',       // the whole party is down
};
const SFX_VOLUME = { guard: 0.9, chargeUp: 0.5, heal: 0.5, click: 0.5, select: 0.5, explosion: 0.5, thunder: 0.5 }; // default is 1 when not listed here

const sfxPool = {}; // one loaded <audio> per clip file, cloned on play so overlapping cues don't cut each other off
function sfxFor(name) {
  const file = SFX_FILES[name];
  if (!sfxPool[file]) {
    const audio = new Audio(SFX_DIR + file);
    audio.preload = 'auto';
    sfxPool[file] = audio;
  }
  return sfxPool[file];
}
const Sound = {};
Object.keys(SFX_FILES).forEach((name) => {
  Sound[name] = () => {
    const node = sfxFor(name).cloneNode();
    node.volume = SFX_VOLUME[name] ?? 1;
    node.play().catch(() => {}); // blocked until the page has had a user gesture - fails silently until then
  };
});

// ---------- background music - loops through the fight, stops the instant it's won or lost ----------
const bgm = new Audio('Image/Audio/Music/Midnight Pursuit.mp3');
bgm.loop = true;
bgm.volume = 0.3;
function playBgm() { bgm.play().catch(() => {}); }
function stopBgm() { bgm.pause(); bgm.currentTime = 0; }

// ---------- asset helpers ----------
const ZODIACS = [
  'ARIS', 'TAURUS', 'GEMINI', 'CANCER', 'LEO', 'VIRGO',
  'LIBRA', 'SCORPIO', 'SAGITTARIUS', 'CAPRICORN', 'AQUARIUS', 'PISCES'
];
const NUMBER_WORDS = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];

// every hero's frames live in Image/Character/<Name>/<FRAME>.png
const HERO_IMG = (dir) => (f) => `Image/Character/${dir}/${f}.png`;
const NAMU_IMG = HERO_IMG('Namu');
const KIERA_IMG = HERO_IMG('Kiera');
const VICHAN_IMG = HERO_IMG('Vichan');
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
// own zodiac card unlocks its ultimates (Namu: SAGITTARIUS, Kiera: VIRGO); a kind with no zodiac (Franky) never rolls one.
// TESTING ONLY: when true, every enemy kind that has ultimates (Eye Flyer) uses one on EVERY turn,
// whatever card it reveals. Off: Eye Flyer only fires an ultimate on its own zodiac card (CAPRICORN).
const DEBUG_ENEMY_ALWAYS_ULTIMATE = false;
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

// ---------- ultimate move definitions (one list per hero) ----------
// kind: how the move plays out - 'dash' (runs in on its own pose), 'wave' (charge glow + fireball
// from the hand/staff), 'lightning' (a bolt on the target), 'storm' (a bolt on every living enemy)
// pose: the hero frame held during the move (defaults to key)
const NAMU_MOVES = [
  { key: 'POWER-3', kind: 'dash', label: 'พุ่งชน', cost: 20, mult: 1.3 },
  { key: 'POWER-1', kind: 'wave', label: 'คลื่นพลัง', cost: 40, mult: 1.6 },
  { key: 'POWER-2', kind: 'lightning', label: 'สายฟ้า', cost: 60, mult: 2.0 },
  // hits every living Franky at once with its own bolt; uses the lightning pose (POWER-2)
  { key: 'STORM', kind: 'storm', pose: 'POWER-2', label: 'พายุสายฟ้า', cost: 90, mult: 1.5, aoe: true },
];
const KIERA_MOVES = [
  { key: 'POWER-1', kind: 'wave', label: 'คลื่นพลัง', cost: 40, mult: 1.6 },
  { key: 'POWER-2', kind: 'lightning', label: 'สายฟ้า', cost: 60, mult: 2.0 },
  // fires one fireball at every living enemy in turn, in the POWER-1 pose (no target pick: aoe)
  { key: 'VOLLEY', kind: 'volley', pose: 'POWER-1', label: 'บอลไฟ', cost: 80, mult: 1.4, aoe: true },
  // fills one living hero's HP back to full - herself or a teammate - in the POWER-2 pose
  { key: 'HEAL', kind: 'heal', pose: 'POWER-2', label: 'เติมพลัง', cost: 50, ally: true },
];
const VICHAN_MOVES = [
  { key: 'POWER-SOFT-KICK', kind: 'dash', label: 'เตะเบาพลัง', cost: 10, mult: 1.1 },
  { key: 'POWER-PUNCH', kind: 'dash', label: 'หมัดพลัง', cost: 40, mult: 1.5 },
  { key: 'POWER-KICK', kind: 'dash', label: 'เตะพลัง', cost: 40, mult: 1.6 },
  // a wave ultimate like Namu's: stands still in the Power Punch pose and throws a projectile from
  // its charge glow - just with its own SPIN-FIRE 1-3 frames standing in for the generic fireball.
  // Both the hand glow and the projectile are sized up from the defaults: SPIN-FIRE's own art is a
  // wide fire spiral (~1630x780 of its 2048 canvas, a ~2.08:1 aspect) that reads too small/thin at
  // the generic fireball's 170x113 box.
  {
    key: 'SPIN-FIRE', kind: 'wave', pose: 'POWER-PUNCH', label: 'หมุนเพลิง', cost: 60, mult: 2.0,
    projectile: ['SPIN-FIRE-1', 'SPIN-FIRE-2', 'SPIN-FIRE-3'],
    chargeSize: 210, projectileSize: { w: 340, h: 163 },
  },
];
const movePose = (power) => power.pose || power.key;
// a heal is only worth casting while some living hero is below full HP
function moveUsable(hero, move) {
  if (hero.be < move.cost) return false;
  if (move.kind === 'heal') return aliveHeroes().some((h) => h.hp < h.maxHp);
  return true;
}

// ---------- state ----------
const state = {
  // shared level for every Franky (ctrl +/-); each Franky's own HP lives in `enemies`,
  // each hero's own level/HP/BE lives in `heroes`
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
// layer stack (effects start at z 8):  back row 2 < heroes (3-6, see HERO_SLOTS) < front row 6
// A Franky running out to attack, while it is passing other Franky (see trackAttackerZ):
//  - front (lower) row runner: goes BEHIND its row-mates (B stays on top of D when D runs past it)
//  - back (upper) row runner: goes OVER its back-row mates (E runs over C and A) but still
//    behind the whole front row
// and only once it is clear of them all does it come up over a front-row hero.
const Z_BACK_ROW = 2;
const Z_FRONT_ROW = 6;
const Z_BACK_RUNNER = 5;   // back-row attacker passing Franky: over the back row, under the front row
const Z_FRONT_RUNNER = 5;  // front-row attacker passing Franky: under its row-mates, over the back row
const Z_ATTACKER_CLEAR = 7; // attacker clear of every Franky: over Namu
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

// ---------- our party: up to PARTY_MAX heroes fight together on the left half ----------
// Each hero has its own HP/BE/level, its own zodiac card (which unlocks its own ultimates) and picks
// its own card + target every round. Heroes stand in two rows like the enemies, mirrored: a `front`
// row (lower, drawn over) and a back row (higher, drawn behind), both z-wise between the enemy back
// row (2) and front row (6). `front` is the row used by all the movement/attack depth-tracking below
// (trackPlayerZ, trackEffectZ, chargeGlow...); within a row each slot still gets its OWN z, so two
// heroes standing at the same row never tie and need a DOM-order tiebreak - each slot's static rank
// (used once everyone is standing still, e.g. two overlapping corpses) is fixed top to bottom: Namu,
// Vichan, the reserved 4th spot, Kiera.
const PARTY_MAX = 4;
// slot 0 is Namu's original spot, so every effect tuned around it still lines up
const HERO_SLOTS = [
  { left: 430, bottom: 10, z: 6, front: true },   // Namu - lowered so he's clearly the frontmost/topmost
  { left: 330, bottom: 210, z: 2, front: false }, // Kiera - moved right, off of Vichan; bottommost of the four
  { left: 120, bottom: 109, z: 4, front: true },  // Vichan - raised 5% of the canvas height (54px)
  { left: -30, bottom: 210, z: 3, front: false }, // reserved for a future 4th hero
];
// box: the fighter's sprite box in design px; its aspect matches the art's own canvas, so the art
//   fills it exactly and SPRITE_BOUNDS fractions apply to the box directly
// castPoint: where the wave ultimate's charge glow sits in the POWER-1 pose - x as a fraction of the
//   box width from its left, y as a fraction of the box height from its bottom
// chestFrac: the height (fraction of the box, from its bottom) enemy beams aim at
// normalFrames: the strike pose(s) of a normal hit, picked at random; runFrame: the run-in pose
// idleFrames: the frames its idle loop cycles through, in order (IDLE-1, IDLE-2 if not set)
// frameClass: an extra class toggled on while a given frame shows (Namu's odd-sized ATTACK canvas)
const HERO_DEFS = {
  namu: {
    name: 'Namu', img: NAMU_IMG, zodiac: 'SAGITTARIUS', moves: NAMU_MOVES,
    fxColor: 'blue', // his wave / lightning / storm effects are blue
    box: { w: 384, h: 384 },
    castPoint: { x: 431 / 550, y: 237 / 384 },
    chestFrac: 170 / 384,
    runFrame: 'ATTACK', normalFrames: ['PUNCH', 'KICK'],
    frameClass: { ATTACK: 'frame-attack' },
    hitZone: { left: 31, right: 31, top: 17, bottom: 14 }, // % of the box: IDLE-1 body 170-380 x 93-471 of 550
  },
  kiera: {
    // 2048x2424 canvas; 425px tall puts her body (~250px) just under Namu's (~264px)
    name: 'Kiera', img: KIERA_IMG, zodiac: 'VIRGO', moves: KIERA_MOVES,
    box: { w: Math.round(425 * 2048 / 2424), h: 425 },
    // the ornament at the head of her staff, pointed forward in POWER-1: (1949, 1288) on the canvas
    castPoint: { x: 1949 / 2048, y: (2424 - 1288) / 2424 },
    chestFrac: (2424 - 1200) / 2424,
    // a normal hit: runs in on her lunge (ATTACK) and strikes in the staff-thrust pose (POWER-1)
    runFrame: 'ATTACK', normalFrames: ['POWER-1'],
    idleFrames: ['IDLE-1', 'IDLE-3'], // IDLE-2 is left out of her idle loop
    frameClass: {},
    hitZone: { left: 20, right: 34, top: 30, bottom: 11 }, // % of the box: IDLE-1 body 400-1345 x 724-2146
  },
  vichan: {
    // 2048x2048 canvas, same square aspect as Namu's - same box size
    name: 'Vichan', img: VICHAN_IMG, zodiac: 'LEO', moves: VICHAN_MOVES,
    box: { w: 384, h: 384 },
    // he stands raised above the others, but collapses lower when killed - 5% of the canvas height
    // lower than his own standing spot, not level with it
    deadDrop: 54,
    // the fist/flame origin in the POWER-PUNCH pose: (1300, 710) on the canvas
    castPoint: { x: 1300 / 2048, y: (2048 - 710) / 2048 },
    chestFrac: 170 / 384, // measured the same way as Namu's
    runFrame: 'ATTACK', normalFrames: ['PUNCH', 'KICK'],
    frameClass: {},
    hitZone: { left: 30, right: 31, top: 16, bottom: 14 }, // % of the box: IDLE-1 body 618-1407 x 321-1770 of 2048
  },
};
// who is in the party, in slot order (max PARTY_MAX)
const PARTY = ['namu', 'kiera', 'vichan'];
// HP/BE scale with level, Lv.1 -> Lv.99, linearly between the two endpoints below
const HERO_HP_LV1 = 80, HERO_HP_LV99 = 9999;
const HERO_BE_LV1 = 120, HERO_BE_LV99 = 9999;
function heroMaxHp(level) {
  return Math.round(HERO_HP_LV1 + (HERO_HP_LV99 - HERO_HP_LV1) * (level - 1) / 98);
}
function heroMaxBe(level) {
  return Math.round(HERO_BE_LV1 + (HERO_BE_LV99 - HERO_BE_LV1) * (level - 1) / 98);
}
let heroes = [];

function aliveHeroes() { return heroes.filter((h) => h.hp > 0); }

function buildHeroes() {
  heroes.forEach((h) => stopIdle(h));
  dom.heroLayer.innerHTML = '';
  // keep each hero's level across games (it's only changed by the +/- test keys)
  const prevLevels = Object.fromEntries(heroes.map((h) => [h.key, h.level]));
  heroes = PARTY.slice(0, PARTY_MAX).map((key, i) => {
    const def = HERO_DEFS[key];
    const level = prevLevels[key] || 1;
    const slot = HERO_SLOTS[i];
    const el = document.createElement('div');
    el.className = 'fighter hero-fighter';
    el.dataset.hero = key; // lets style.css target one hero's own dead pose (see .dead img scale rules)
    el.style.left = `${slot.left}px`;
    el.style.bottom = `${slot.bottom}px`;
    el.style.zIndex = String(slot.z);
    el.style.width = `${def.box.w}px`;
    el.style.height = `${def.box.h}px`;
    // the hit-zone is the hero's clickable body (only while picking a heal target), matched to its
    // idle silhouette so overlapping heroes never steal each other's clicks
    const hz = def.hitZone;
    el.innerHTML = `<div class="sprite-wrap"><img src="${def.img('IDLE-1')}" alt="${def.name}"></div>
      <div class="hit-zone" style="left:${hz.left}%;right:${hz.right}%;top:${hz.top}%;bottom:${hz.bottom}%"></div>`;
    dom.heroLayer.appendChild(el);
    const spriteImg = el.querySelector('img');
    // big frames: load up front so the first use doesn't flash an empty frame - each hero's own
    // ultimate poses (not always named POWER-1/POWER-2) plus any custom projectile frames (e.g.
    // Vichan's SPIN-FIRE 1-3, standing in for the generic fireball) come from its own move list
    // instead of a hardcoded guess
    const movePoses = def.moves.map((m) => movePose(m));
    const projectileFrames = def.moves.flatMap((m) => m.projectile || []);
    [...new Set(['ATTACK', ...movePoses, ...projectileFrames, ...(def.idleFrames || DEFAULT_IDLE_FRAMES)])]
      .forEach((f) => { new Image().src = def.img(f); });
    return {
      ...def,
      key,
      level,
      hp: heroMaxHp(level), maxHp: heroMaxHp(level),
      be: heroMaxBe(level), maxBe: heroMaxBe(level),
      size: def.box.h,
      slot, el,
      hitZone: el.querySelector('.hit-zone'),
      idleTimer: null, idleFrame: 1,
      setSprite(frame) {
        spriteImg.src = def.img(frame);
        Object.entries(def.frameClass).forEach(([f, cls]) => el.classList.toggle(cls, frame === f));
        // tied to the DEAD frame itself, not the later `dead` state class (added only once killHero
        // runs, after the fall finishes) - so the shrink in style.css starts the instant the DEAD
        // image appears mid-fall, instead of popping in once it lands
        el.classList.toggle('frame-dead', frame === 'DEAD');
      },
    };
  });
  buildPartyPanel();
}

// the top-left panel: one compact row per hero (name, level, HP, BE)
function buildPartyPanel() {
  dom.playerPanel.innerHTML = heroes.map((h) => `
    <div class="hero-row" data-hero="${h.key}">
      <div class="hero-id">
        <span class="hero-name">${h.name}</span>
        <span class="level-wrap">Lv. <span class="level-value">${h.level}</span></span>
      </div>
      <div class="hero-bars">
        <div class="bar-row">
          <span class="bar-label">HP</span>
          <div class="bar-track hp-track"><div class="bar-fill hp-fill"></div></div>
          <span class="bar-num hp-num"></span>
        </div>
        <div class="bar-row">
          <span class="bar-label">BE</span>
          <div class="bar-track be-track"><div class="bar-fill be-fill"></div></div>
          <span class="bar-num be-num"></span>
        </div>
      </div>
    </div>`).join('');
  heroes.forEach((h) => {
    const row = dom.playerPanel.querySelector(`[data-hero="${h.key}"]`);
    h.ui = {
      row,
      level: row.querySelector('.level-value'),
      hpFill: row.querySelector('.hp-fill'), hpNum: row.querySelector('.hp-num'),
      beFill: row.querySelector('.be-fill'), beNum: row.querySelector('.be-num'),
    };
  });
}

// the hero currently choosing (card / ultimate / target) gets highlighted in the panel
let activeHero = null;
function setActiveHero(hero) {
  activeHero = hero;
  heroes.forEach((h) => h.ui.row.classList.toggle('active', h === hero));
}

function killHero(hero) {
  stopIdle(hero);
  hero.setSprite('DEAD');
  hero.el.classList.add('dead');
  hero.ui.row.classList.add('down');
}

// ---------- dom refs ----------
const dom = {
  gameRoot: document.getElementById('gameRoot'),
  playerPanel: document.getElementById('playerPanel'),
  heroLayer: document.getElementById('heroLayer'),
  enemyLevel: document.getElementById('enemyLevel'),
  enemyName: document.getElementById('enemyName'),
  enemyLayer: document.getElementById('enemyLayer'),
  enemyHpFill: document.getElementById('enemyHpFill'),
  enemyHpNum: document.getElementById('enemyHpNum'),
  encounterBanner: document.getElementById('encounterBanner'),
  playerRevealSlot: document.getElementById('playerRevealSlot'),
  enemyRevealSlot: document.getElementById('enemyRevealSlot'),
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
  dom.enemyLevel.textContent = state.enemy.level;
  heroes.forEach((h) => {
    h.ui.level.textContent = h.level;
    h.ui.hpFill.style.width = `${(h.hp / h.maxHp) * 100}%`;
    h.ui.hpNum.textContent = `${Math.max(0, h.hp)}/${h.maxHp}`;
    h.ui.beFill.style.width = `${(h.be / h.maxBe) * 100}%`;
    h.ui.beNum.textContent = `${h.be}/${h.maxBe}`;
  });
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
// plain "+" / "-": every hero's level ±1 (1-99)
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

  heroes.forEach((h) => {
    h.level = clamp(h.level + (isPlus ? 1 : -1), 1, 99);
    // HP/BE caps move with level too - keep the same fill fraction rather than snapping to full/empty
    const newMaxHp = heroMaxHp(h.level);
    const newMaxBe = heroMaxBe(h.level);
    h.hp = Math.round(h.hp * (newMaxHp / h.maxHp));
    h.be = Math.round(h.be * (newMaxBe / h.maxBe));
    h.maxHp = newMaxHp;
    h.maxBe = newMaxBe;
    flashLevel(h.ui.level);
  });
  renderBars();
});

// ---------- BE test control: "B" fills every hero's BE to max (BE no longer regenerates on its own) ----------
window.addEventListener('keydown', (e) => {
  if (e.key !== 'b' && e.key !== 'B') return;
  heroes.forEach((h) => { h.be = h.maxBe; });
  renderBars();
  setMessage('ทดสอบ: เติม BE เต็ม!');
});

// ---------- idle animation loop ----------
// an "actor" is a hero or one enemy: { el, setSprite(frame), idleTimer, idleFrame }
// (Namu's ATTACK artwork is framed smaller and higher on its own canvas than his other frames - his
// .frame-attack class scales/shifts it back to the same body size and foot line, see style.css)
const DEFAULT_IDLE_FRAMES = ['IDLE-1', 'IDLE-2'];
function startIdle(actor) {
  stopIdle(actor);
  actor.idleTimer = setInterval(() => {
    // steps through the actor's own idle frames in order (IDLE-1, IDLE-2 unless it lists others);
    // idleFrame counts from 1 = the first frame, which every actor starts on
    const frames = actor.idleFrames || DEFAULT_IDLE_FRAMES;
    actor.idleFrame = (actor.idleFrame % frames.length) + 1;
    actor.setSprite(frames[actor.idleFrame - 1]);
  }, actor.idleMs || 650); // each enemy kind can flicker its idle frames at its own rate
}
function stopIdle(actor) {
  if (actor.idleTimer) clearInterval(actor.idleTimer);
  actor.idleTimer = null;
}
function startAllIdle() {
  aliveHeroes().forEach(startIdle);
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
    btn.addEventListener('click', () => { Sound.click(); opt.onClick(); });
    dom.choiceRow.appendChild(btn);
  });
}
function clearChoices() { dom.choiceRow.innerHTML = ''; }

function waitForIntroChoice() {
  return new Promise((resolve) => {
    showChoices([
      { label: 'ต่อสู้', onClick: () => { clearChoices(); playBgm(); resolve(); } },
      { label: 'ใช้ Item', disabled: true, onClick: () => {} },
      { label: 'หนี', disabled: true, onClick: () => {} },
    ]);
  });
}

let currentHand = []; // the hand on the table this round (auto-play reads it to choose a card)
let currentTaken = new Map(); // cards in it already taken by an earlier hero this round (index -> name)
// One hand is dealt per round and the whole party picks from it: `taken` maps a card's index to
// the name of the hero who already took it this round - that card stays face-up but greyed out,
// labelled with the hero's name, and can't be picked again. Calling this again with the SAME hand
// (the next hero's turn, or backing out a step) keeps the cards face-up instead of re-dealing.
function renderPlayerHand(hand, taken = new Map()) {
  currentHand = hand;
  currentTaken = taken;
  let outers = [...dom.cardRow.children];
  const alreadyUp = dom.cardRow.dealtHand === hand && outers.length === hand.length
    && outers.every((o) => o.classList.contains('card-flip-outer') && o.querySelector('.card-flip-inner').classList.contains('flipped'));
  if (!alreadyUp) {
    // reuse the face-down deck already sitting on the table if it matches, otherwise deal a fresh one
    const reusable = outers.length === hand.length
      && outers.every((o) => o.classList.contains('card-flip-outer') && !o.querySelector('.card-flip-inner').classList.contains('flipped'));
    if (!reusable) {
      renderFacedownDeck(hand.length);
      outers = [...dom.cardRow.children];
    }
  }
  if (!alreadyUp) Sound.changeCard(); // a fresh hand for this round, not just redrawing the same one
  dom.cardRow.dealtHand = hand;

  return new Promise((resolve) => {
    outers.forEach((outer, i) => {
      outer.classList.remove('deck-wait', 'disabled', 'selected', 'taken'); // reset from the last pick / round
      delete outer.dataset.taken;
      const card = hand[i];
      const inner = outer.querySelector('.card-flip-inner');
      if (!alreadyUp) {
        outer.querySelector('.card-front').innerHTML = buildCardFaceContent(card);
        setTimeout(() => inner.classList.add('flipped'), 200 + i * 90);
      }
      if (taken.has(i)) {
        outer.classList.add('disabled', 'taken');
        outer.dataset.taken = taken.get(i);
      }

      // assigning (not addEventListener) so reused cards don't pile up stale handlers round after round
      outer.onclick = () => {
        if (outer.classList.contains('disabled')) return;
        if (!inner.classList.contains('flipped')) return;
        Sound.select();
        outers.forEach((o) => o.classList.remove('selected'));
        outer.classList.add('selected');
        outers.forEach((o) => o.classList.add('disabled'));
        resolve(card);
      };
    });
  });
}

function waitForUltimateChoice(hero) {
  return new Promise((resolve) => {
    const pick = (move) => {
      pendingAuto = null;
      clearChoices();
      dom.choiceRow.classList.remove('power-grid');
      showAutoBtn(true);
      resolve(move);
    };
    const opts = hero.moves.map((move) => ({
      label: `${move.label} (${move.cost} BE)`,
      disabled: !moveUsable(hero, move),
      onClick: () => pick(move),
    }));
    setMessage(`${hero.name}: ท่าไม้ตาย! เลือกท่าที่จะใช้`);
    showAutoBtn(false); // keep the box to message + moves so the column fits
    // two columns, scrolling once there are enough moves to need it - future-proofing against a
    // longer move list without growing the (fixed-height) message box taller
    dom.choiceRow.classList.add('power-grid');
    showChoices(opts);
    // auto-play: a random ultimate among the ones this hero can afford (and that would do something)
    pendingAuto = () => {
      const affordable = hero.moves.filter((m) => moveUsable(hero, m));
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
  Sound.click();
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
// 2. If the hero can afford an ultimate and holds a card of its own zodiac, it prefers that card, to
//    use the ultimate - UNLESS that card is beaten on BOTH attack and defence by another card in
//    the hand; then the ultimate isn't worth it and rule 1 applies.
function cardScore(c) { return c.atk + c.def; }
function betterCard(a, b) {
  if (cardScore(a) !== cardScore(b)) return cardScore(a) > cardScore(b);
  if (a.atk !== b.atk) return a.atk > b.atk;
  return a.def > b.def;
}
// taken: indexes of cards an earlier hero already used this round - never chosen
function chooseAutoCardIndex(hand, hero, taken = new Map()) {
  const free = hand.map((c, i) => i).filter((i) => !taken.has(i));
  let best = free[0];
  free.forEach((i) => { if (betterCard(hand[i], hand[best])) best = i; });

  const canUltimate = hero.moves.some((m) => hero.be >= m.cost);
  if (canUltimate) {
    let bestZodiac = -1;
    free.forEach((i) => {
      const c = hand[i];
      if (c.zodiac === hero.zodiac && (bestZodiac < 0 || betterCard(c, hand[bestZodiac]))) bestZodiac = i;
    });
    if (bestZodiac >= 0) {
      const z = hand[bestZodiac];
      const outclassed = free.some((i) => hand[i].atk > z.atk && hand[i].def > z.def);
      if (!outclassed) return bestZodiac;
    }
  }
  return best;
}

// picks a card from the hand (see chooseAutoCardIndex) once the cards have finished flipping face-up
function autoPickCard() {
  const outers = [...dom.cardRow.children];
  if (outers.some((o) => o.classList.contains('selected'))) return; // already chosen
  if (outers.some((o) => !o.querySelector('.card-flip-inner').classList.contains('flipped'))) {
    setTimeout(() => { if (autoPlay && pendingAuto === autoPickCard) autoPickCard(); }, 200);
    return;
  }
  outers[chooseAutoCardIndex(currentHand, activeHero, currentTaken)].onclick();
}

// ---------- target selection: click a living enemy (auto-picks when only one is left) ----------
// clicking a target is the confirmation that this card is the one being played - so Esc/Backspace
// here un-confirms it instead, resolving GO_BACK so the caller returns to picking a card
function waitForTarget(hero) {
  const alive = aliveEnemies();
  if (alive.length === 1) return Promise.resolve(alive[0]);
  setMessage(`${hero.name}: เลือกศัตรูที่จะโจมตี (คลิกที่ตัวศัตรู)`);
  return new Promise((resolve) => {
    const stop = () => {
      pendingAuto = null;
      backHandler = null;
      clearChoices();
      alive.forEach((x) => { x.el.classList.remove('targetable'); x.hitZone.onclick = null; });
    };
    const pick = (e) => { Sound.selectEnemy(); stop(); resolve(e); };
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

// ---------- ally selection: click a living hero to receive a heal ----------
// same flow as waitForTarget (auto-picks when only one hero is left; Esc/Backspace or the
// "เลือกไพ่ใบอื่น" choice backs out with GO_BACK). Auto-play heals the most hurt hero.
function waitForAllyTarget(hero) {
  const alive = aliveHeroes();
  if (alive.length === 1) return Promise.resolve(alive[0]);
  setMessage(`${hero.name}: เลือกเพื่อนที่จะเติมพลังให้ (คลิกที่ตัวละคร)`);
  return new Promise((resolve) => {
    const stop = () => {
      pendingAuto = null;
      backHandler = null;
      clearChoices();
      alive.forEach((x) => { x.el.classList.remove('targetable'); x.hitZone.onclick = null; });
    };
    const pick = (h) => { Sound.select(); stop(); resolve(h); };
    alive.forEach((h) => {
      h.el.classList.add('targetable');
      h.hitZone.onclick = () => pick(h);
    });
    pendingAuto = () => pick(alive.reduce((a, b) => (b.hp / b.maxHp < a.hp / a.maxHp ? b : a)));
    if (autoPlay) scheduleAuto(600);
    const goBack = () => { stop(); resolve(GO_BACK); };
    backHandler = goBack;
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
  [NAMU_IMG('ATTACK')]: { width: 2048, left: 287, right: 1418 },
  [NAMU_IMG('POWER-1')]: { width: 550, left: 114, right: 431 },
  [NAMU_IMG('POWER-3')]: { width: 550, left: 33, right: 510 },
  [NAMU_IMG('IDLE-1')]: { width: 550, left: 170, right: 380 },
  // Kiera's 2048x2424 canvas; IDLE-1 is her body (cape edge to forward hand), leaving out the staff
  // tip that pokes out either side, so enemies close in on her and not on thin air
  [KIERA_IMG('IDLE-1')]: { width: 2048, left: 400, right: 1345 },
  [KIERA_IMG('ATTACK')]: { width: 2048, left: 207, right: 1808 },
  [KIERA_IMG('POWER-1')]: { width: 2048, left: 295, right: 2039 },
  // Vichan's 2048x2048 canvas, same square aspect as Namu's (no CSS scale hack needed - every frame
  // shares this one canvas size)
  [VICHAN_IMG('IDLE-1')]: { width: 2048, left: 618, right: 1407 },
  [VICHAN_IMG('ATTACK')]: { width: 2048, left: 432, right: 1566 },
  [VICHAN_IMG('POWER-SOFT-KICK')]: { width: 2048, left: 498, right: 1488 },
  [VICHAN_IMG('POWER-PUNCH')]: { width: 2048, left: 534, right: 1749 },
  [VICHAN_IMG('POWER-KICK')]: { width: 2048, left: 498, right: 1581 },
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

// launches the wave-ultimate fireball from a hero's hand / staff head to its target, fast, flickering between
// its two fire frames, using the same real-pixel-edge measurement as the melee approach.
// each hero's effects come in its own colour (HERO_DEFS' fxColor): 'orange' (the default) or 'blue'.
// Each colour has its own image folders; the matching CSS class (.fx-blue) recolours the glows.
const FX_DIRS = {
  orange: { fireball: 'BALL FIRE', lightning: 'ELECTRIC' },
  blue: { fireball: 'BALL FIRE BLUE', lightning: 'ELECTRIC BLUE' },
};
const fxFrames = (kind, prefix, color = 'orange') =>
  [1, 2].map((n) => `Image/Effect/Maeries/${FX_DIRS[color][kind]}/${prefix}-${n}.png`);
// tags an effect element with the caster's colour class (and clears any other colour)
function setFxColor(el, color = 'orange') {
  Object.keys(FX_DIRS).forEach((c) => el.classList.toggle(`fx-${c}`, c === color));
}
Object.keys(FX_DIRS).forEach((c) => [...fxFrames('fireball', 'FIREBALL', c), ...fxFrames('lightning', 'LIGHTNING', c)]
  .forEach((src) => { new Image().src = src; }));
const FIREBALL_WRAP_W = 170;         // .fireball-wrap's own base size - a move can grow this
const FIREBALL_WRAP_H = 113;        // (move.power.projectileSize), e.g. for a bigger custom projectile

// charges a glow at Namu's outstretched hand before the wave ultimate fires: it grows in place
// over FIREBALL_CHARGE_MS, and only once it's grown to size does flyFireball below launch the shot.
// Two overlapping layers (a soft outer halo + a tighter bright core, like the fireball's own
// glow/core pair) scale up concentrically about the already-centred point, with the core
// outgrowing the halo slightly less, so they read as one deepening ball of energy rather than a
// single flat circle.
const FIREBALL_CHARGE_MS = 550;
const FIREBALL_CHARGE_SIZE = 150; // .fireball-charge's own base width/height
// the fireball sprite's own bottom edge sits this far below the charge glow's centre (the hand /
// staff head), so the ball comes out of the glow
const FIREBALL_CHARGE_HAND_LIFT = 67;
// the hero's cast point (hand / staff head in the POWER-1 pose), in design space
function heroCastPoint(hero) {
  const r = hero.el.getBoundingClientRect();
  return {
    x: toDesignX(r.left + hero.castPoint.x * r.width),
    bottom: hero.slot.bottom + hero.castPoint.y * hero.box.h,
  };
}
// sizePx: a move can grow the glow beyond its default 150px (move.power.chargeSize), e.g. to match
// a bigger projectile
async function chargeFireballGlow(hero, sizePx) {
  const p = heroCastPoint(hero);
  // a back-row hero's glow stays behind the front-row heroes (it is drawn after the heroes, so an
  // equal z still puts it over its own caster)
  await chargeGlow(p.x, p.bottom, !hero.slot.front ? hero.slot.z : 7, hero.fxColor, sizePx);
}
// the charge-up glow itself, centred on any design-space point (Namu's hand, Eye Flyer's eye),
// drawn at the given z-index; resolves once it has grown to full size and starts fading
async function chargeGlow(centerX, centerBottom, zIndex, color = 'orange', sizePx = FIREBALL_CHARGE_SIZE) {
  Sound.chargeUp();
  const charge = dom.fireballCharge;
  setFxColor(charge, color);
  const layers = [
    { el: dom.fireballChargeOuter, fromScale: 0.15, toScale: 1.3, fromOpacity: 0.3, toOpacity: 0.85 },
    // the core is fully opaque throughout the charge, not translucent like the outer halo - only
    // its size grows
    { el: dom.fireballChargeCore, fromScale: 0.3, toScale: 1.05, fromOpacity: 1, toOpacity: 1 },
  ];
  const half = sizePx / 2;
  charge.style.width = `${sizePx}px`;
  charge.style.height = `${sizePx}px`;
  charge.style.left = `${centerX - half}px`;
  charge.style.bottom = `${centerBottom - half}px`;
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
  Sound.explosion();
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

// customFrames: a hero's own move can swap in its own frames (e.g. Vichan's SPIN-FIRE 1-3) in place
// of the generic fireball art - any number of frames, cycled in order instead of just flickering 0/1.
// size: that move can also grow the projectile box itself (move.power.projectileSize) to suit art
// with different proportions - object-fit: contain (.fireball-fx) keeps it undistorted either way.
async function flyFireball(hero, target, customFrames, size) {
  const wrap = dom.fireballWrap;
  const fb = dom.fireballFx;
  const enemyRect = target.el.getBoundingClientRect();
  const scale = currentScale || 1;
  wrap.style.width = `${(size && size.w) || FIREBALL_WRAP_W}px`;
  wrap.style.height = `${(size && size.h) || FIREBALL_WRAP_H}px`;
  const fbWidthDesign = wrap.getBoundingClientRect().width / scale || FIREBALL_WRAP_W;
  const fbHeightDesign = wrap.getBoundingClientRect().height / scale || FIREBALL_WRAP_H;

  const cast = heroCastPoint(hero);
  const startX = cast.x;
  const launchBottom = cast.bottom - FIREBALL_CHARGE_HAND_LIFT;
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
  wrap.style.bottom = `${launchBottom}px`;
  wrap.style.setProperty('--fx', '0px');
  wrap.style.setProperty('--fy', '0px');
  wrap.style.opacity = '1';
  void wrap.offsetWidth; // flush so the travel transition below actually animates
  wrap.style.transition = '';

  const frames = customFrames || fxFrames('fireball', 'FIREBALL', hero.fxColor);
  setFxColor(wrap, hero.fxColor);
  fb.src = frames[0];
  let frame = 0;
  const flicker = setInterval(() => {
    frame = (frame + 1) % frames.length;
    fb.src = frames[frame];
  }, 70);

  const stopZ = trackEffectZ(wrap, target, hero); // flies behind any Franky standing in front of its path
  const fx = impactX - launchX;
  const fy = launchBottom - impactBottom;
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
  playBomb(impactX + fbWidthDesign * 0.5, impactBottom + fbHeightDesign / 2, target.slot.z + 1);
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
// color: the caster's effect colour (see FX_DIRS)
async function strikeLightning(targets, color = 'orange') {
  Sound.thunder();
  targets = [].concat(targets);
  const frames = fxFrames('lightning', 'LIGHTNING', color);
  const base = dom.lightningFx;
  setFxColor(base, color);
  base.src = frames[0];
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
    bolts.forEach((lf) => { lf.src = frames[frame]; });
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
// same glow, same size, that Namu's wave ultimate charges at his hand - and then a laser bolt
// (BEAM-LASER.png, drawn at the same scale as Eye Flyer's own art, never rotated) shoots out of the
// eye and travels to Namu. It moves at a fixed speed (px per ms), so a farther cast takes longer.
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

async function fireBeam(attacker, hero) {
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
  // sticking out in front of it, turned to point straight at Namu, and flies along that line until
  // its front tip touches him
  const targetRect = hero.el.getBoundingClientRect();
  const targetEdgeX = toDesignX(targetRect.left + visibleEdgeFraction(hero.img('IDLE-1'), 'right') * targetRect.width);
  const targetBottom = hero.slot.bottom + hero.chestFrac * hero.box.h; // the hero's chest height
  // eye -> target, in screen directions (x right, y DOWN)
  const vx = targetEdgeX - eyeX;      // negative: Namu is to the left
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

  // it has reached Namu: gone on impact, blowing up where its tip hit, and Eye Flyer may move again
  laser.style.transition = 'opacity 0.08s linear';
  laser.style.opacity = '0';
  playBomb(eyeX + vx, eyeBottom - vy, Math.max(hero.slot.z, attacker.slot.z) + 1);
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
// playSound: false when the caller already played one shared hit sound for a whole group of targets
// hit at once (storm), so it doesn't stack a copy of the same clip per target
async function playHitReaction(el, sprite, anim, holdMs = 350, fatal = false, deadDropPx = 0, playSound = true) {
  const hit = anim === 'ATTACKED';
  if (playSound) {
    if (hit) { if (fatal) Sound.knockout(); else Sound.hit(); }
    else if (anim === 'GUARD') Sound.guard();
  }
  if (hit && fatal && el.classList.contains('floating')) {
    await fallDown(el, sprite);
    return;
  }
  if (hit && fatal) {
    // player / Franky killing blow: no ground knockback first - thrown straight into the hop
    // a fighter that stands raised above its own ground (deadDropPx) collapses all the way down to
    // it - set before the hop so the whole fall plays out against that lower baseline, landing
    // exactly there instead of jumping down after
    if (deadDropPx) el.style.bottom = `${parseFloat(el.style.bottom) - deadDropPx}px`;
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
// a floating enemy (Eye Flyer) is light: knocked farther back (level, no lift), then flies home slowly
const FLOAT_KNOCKBACK_FRAC = 0.4;    // of its box width, backwards
// of its box height, upwards - no longer used by a landed hit (that now pushes it straight back,
// level), only as the unit for its dodge's lift below
const FLOAT_KNOCKBACK_UP_FRAC = 0.15;
const FLOAT_KNOCKBACK_OUT_MS = 80;   // knocked away - fast
const FLOAT_TILT_DELAY_MS = 30;      // the nose starts tipping up this long into the knockback
const FLOAT_TILT_IN_MS = 130;        // and tips up slowly over this long
const FLOAT_ATTACKED_HOLD_MS = 550;  // then holds on its ATTACKED (eyes shut) pose this much longer before idle
const FLOAT_TILT_OUT_MS = 650;       // levels out again during the flight home
const FLOAT_KNOCKBACK_BACK_MS = 1100; // flies home - much slower than the knock away
function knockOut(el) {
  const floating = el.classList.contains('floating');
  const dir = el.classList.contains('hero-fighter') ? -1 : 1;
  const dx = Math.round(dir * el.offsetWidth * (floating ? FLOAT_KNOCKBACK_FRAC : KNOCKBACK_FRAC));
  const dy = 0; // every hit knocks straight back - a floating enemy stays at its hover height too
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
  // heroes are knocked back to the LEFT: one standing far left (back row) stops at the screen's left
  // edge instead of leaving it; Namu's front-row spot leaves room for the full hop
  const isPlayer = el.classList.contains('hero-fighter');
  const dir = isPlayer ? -1 : 1;
  const x0 = parseFloat(el.style.translate) || 0; // normally 0 - it starts from where it stands
  const edgeRoom = isPlayer ? Math.max(0, Math.round(el.offsetLeft + el.offsetWidth * 0.08)) : rightEdgeRoom(el);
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
// it should already be clear of the spot this long before Namu's run-in reaches it
const EYEFLYER_DODGE_LEAD_MS = 60;
// split in two so the dart away can start DURING Namu's run-in (it reads the incoming blow and is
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
// after a melee strike lands (or whiffs), the hero keeps its strike pose this long before running home
const PLAYER_STRIKE_HOLD_MS = 300;
async function performPlayerAttack(hero, card, move, target) {
  stopIdle(hero);
  stopIdle(target); // the defender's sprite is under manual control too
  const isUltimate = move && move.type === 'ultimate';
  const kind = isUltimate ? move.power.kind : null;
  // ranged ultimates (wave / lightning / spin) fire from a standstill, no windup/approach
  const stationary = kind === 'wave' || kind === 'lightning';
  // a running hero goes BEHIND every Franky it passes (e.g. behind B on the way to D or F) and is
  // drawn just in front of the Franky it is hitting; standing still it keeps its own row's depth
  const stopZ = stationary ? () => {} : trackPlayerZ(hero, target);
  // the charge ultimate (dash) uses only its own pose, no run-in windup, and moves fast
  const isDash = kind === 'dash';
  // the wave ultimate throws an actual fireball projectile instead of a generic impact beat - a move
  // can swap in its own frames for that projectile (move.power.projectile, e.g. Vichan's SPIN-FIRE)
  const isFireball = kind === 'wave';
  // the lightning ultimate cracks a bolt down onto the target instead of a generic impact beat
  const isLightning = kind === 'lightning';
  const moveSpeed = isDash ? DASH_SPEED : RUN_SPEED;
  // a normal hit's outcome is rolled up front: a kind with no guard pose (Eye Flyer) that is going
  // to avoid it has to start dodging while the hero is still running in, not after the swing lands
  const normalRoll = isUltimate ? null
    : computeNormalDamage(card.atk, hero.level, move.enemyDef, state.enemy.level);
  const willDodge = !!normalRoll && normalRoll.defended && !ENEMY_KINDS[target.kind].hasGuardPose;
  let dodgeOutDone = Promise.resolve();
  // picked up front so the run-in can swap to it before the hero actually arrives
  const normalFrame = hero.normalFrames[rand(0, hero.normalFrames.length - 1)];

  if (!stationary) {
    const moverFrame = isDash ? movePose(move.power) : hero.runFrame;
    hero.setSprite(moverFrame);
    // run all the way to this Franky's real spot: horizontally into its body, vertically to its row
    const dx = computeApproachDx(
      hero.el, target.el, true,
      hero.img(moverFrame), target.img('IDLE-1')
    );
    const dy = computeApproachDy(hero.el, target.el);
    if (willDodge) {
      // time the dart away to finish just before the hero arrives at the spot it was hovering in
      const approachMs = moveMs(Math.hypot(dx, dy), moveSpeed);
      startIdle(target);
      dodgeOutDone = (async () => {
        await wait(Math.max(0, approachMs - EYEFLYER_DODGE_OUT_MS - EYEFLYER_DODGE_LEAD_MS));
        await dodgeOut(target.el);
      })();
    }
    if (isUltimate) {
      await advance(hero.el, dx, dy, moveSpeed);
    } else {
      // swap off the run-in pose onto the real strike frame a beat before landing, instead
      // of only once the hero has fully arrived
      await advanceToStrike(hero.el, dx, dy, moveSpeed, () => hero.setSprite(normalFrame));
    }
  }

  let damage, defended, animName;
  if (isUltimate) {
    hero.setSprite(movePose(move.power));
    if (kind === 'dash') Sound.dash(); else Sound.ultimateCast();
    damage = computeUltimateDamage(card.atk, hero.level, state.enemy.level, move.power.mult);
    defended = false;
    animName = 'ATTACKED';
    hero.be = clamp(hero.be - move.power.cost, 0, hero.maxBe);
    renderBars();
    setMessage(`${hero.name} ใช้ท่าไม้ตาย "${move.power.label}" ใส่ ${target.name}! โจมตี ${damage} แรง`);
  } else {
    const r = normalRoll;
    damage = r.damage; defended = r.defended;
    // Eye Flyer has no dedicated guard/dodge frame - a miss just leaves it floating in its own idle
    animName = defended ? (ENEMY_KINDS[target.kind].hasGuardPose ? 'GUARD' : null) : 'ATTACKED';
    setMessage(defended ? `${target.name} ป้องกันได้! ไม่เสียพลัง` : `${hero.name} โจมตีโดน! ${target.name} เสียพลัง ${damage}`);
  }

  if (isFireball) {
    await chargeFireballGlow(hero, move.power.chargeSize); // glow builds at the hand/staff first; the shot fires once it's grown
    const customFrames = move.power.projectile && move.power.projectile.map((f) => hero.img(f));
    await flyFireball(hero, target, customFrames, move.power.projectileSize); // the fireball's flight *is* the travel/impact beat for this move
  } else if (isLightning) {
    await strikeLightning(target, hero.fxColor); // the bolt's strike *is* the impact beat for this move
  }
  // otherwise (normal hit / dash) the punch/kick/charge already landed on arrival - the defender
  // reacts immediately on contact instead of waiting a beat after the swing connects

  target.hp = clamp(target.hp - damage, 0, target.maxHp);
  renderBars();

  // the hero's own return-to-idle runs independently of the defender's reaction:
  // ranged ultimates (wave / lightning) linger on their pose a bit longer, everything else snaps back fast.
  const attackerHome = (async () => {
    if (stationary) {
      await wait(700);
      hero.setSprite('IDLE-1');
    } else {
      await wait(PLAYER_STRIKE_HOLD_MS); // holds the strike/dash pose a beat before heading home
      hero.setSprite('IDLE-1');
      await retreat(hero.el, moveSpeed);
    }
    stopZ();
    hero.el.style.zIndex = String(hero.slot.z);
    startIdle(hero);
  })();

  if (!animName) {
    // no dedicated guard/dodge pose for this kind - it already flew off up and to the right during
    // the hero's run-in (see willDodge above); now that the swing has missed, it glides back
    Sound.dodge();
    await dodgeOutDone;
    await dodgeBack(target.el);
  } else {
    // the target reacts (ATTACKED/GUARD) right away, on its own normal hold - not delayed by the hero's pose
    await playHitReaction(target.el, (f) => target.setSprite(f), animName, 350, target.hp <= 0);
  }
  await attackerHome;

  if (target.hp <= 0) {
    killEnemy(target);
    return true; // this Franky is down; the hero is already back to idle
  }

  target.setSprite('IDLE-1');
  startIdle(target);
  return false;
}

// storm ultimate: the hero stays put and a bolt hits every living Franky simultaneously.
// Returns the Franky knocked out by it.
// fireball volley: the hero holds its cast pose and fires one fireball after another, one at each
// living enemy (nearest first), each with its own charge-up. Every target reacts as its own ball
// lands while the next one is already charging; anyone it finishes off falls right there.
async function performVolleyAttack(hero, card, move) {
  const targets = aliveEnemies().sort((a, b) => a.slot.left - b.slot.left);
  stopIdle(hero);
  targets.forEach(stopIdle);
  hero.setSprite(movePose(move.power));
  Sound.ultimateCast();

  const damage = computeUltimateDamage(card.atk, hero.level, state.enemy.level, move.power.mult);
  hero.be = clamp(hero.be - move.power.cost, 0, hero.maxBe);
  renderBars();
  setMessage(`${hero.name} ใช้ท่าไม้ตาย "${move.power.label}"! ยิงศัตรูทีละตัวครบ ${targets.length} ตัว ตัวละ ${damage}`);

  const downed = [];
  const reactions = [];
  for (const t of targets) {
    await chargeFireballGlow(hero);
    await flyFireball(hero, t);
    t.hp = clamp(t.hp - damage, 0, t.maxHp);
    renderBars();
    reactions.push((async () => {
      await playHitReaction(t.el, (f) => t.setSprite(f), 'ATTACKED', 350, t.hp <= 0);
      if (t.hp <= 0) {
        killEnemy(t);
        downed.push(t);
      } else {
        t.setSprite('IDLE-1');
        startIdle(t);
      }
    })());
  }

  await wait(500); // lingers on the cast pose after the last shot, like the other ranged ultimates
  hero.setSprite('IDLE-1');
  startIdle(hero);
  await Promise.all(reactions);
  return downed;
}

async function performStormAttack(hero, card, move) {
  const targets = aliveEnemies();
  stopIdle(hero);
  targets.forEach(stopIdle);
  hero.setSprite(movePose(move.power));
  Sound.ultimateCast();

  const damage = computeUltimateDamage(card.atk, hero.level, state.enemy.level, move.power.mult);
  hero.be = clamp(hero.be - move.power.cost, 0, hero.maxBe);
  renderBars();
  setMessage(`${hero.name} ใช้ท่าไม้ตาย "${move.power.label}"! ฟาดศัตรูทั้ง ${targets.length} ตัว ตัวละ ${damage}`);

  await strikeLightning(targets, hero.fxColor);

  targets.forEach((t) => { t.hp = clamp(t.hp - damage, 0, t.maxHp); });
  renderBars();

  const attackerHome = (async () => {
    await wait(700); // ranged ultimate: linger on the pose like the single lightning does
    hero.setSprite('IDLE-1');
    startIdle(hero);
  })();

  Sound.hit(); // one shared impact sound for the whole strike, not one per target - all land at once
  await Promise.all(targets.map((t) => playHitReaction(t.el, (f) => t.setSprite(f), 'ATTACKED', 350, t.hp <= 0, 0, false)));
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

// heal ultimate: the caster holds its pose (POWER-2) while the chosen hero blinks with light and its
// HP fills back to full
const HEAL_GLOW_MS = 1000; // how long the healed hero blinks (matches .heal-glow's 5 x 0.2s)
async function performHeal(hero, move, ally) {
  stopIdle(hero);
  hero.setSprite(movePose(move.power));
  Sound.heal();
  hero.be = clamp(hero.be - move.power.cost, 0, hero.maxBe);
  renderBars();
  const who = ally === hero ? 'ตัวเอง' : ally.name;
  setMessage(`${hero.name} ใช้ท่าไม้ตาย "${move.power.label}" ให้${ally === hero ? '' : ' '}${who}! HP เต็ม`);

  ally.el.classList.remove('heal-glow');
  void ally.el.offsetWidth; // restart the blink even if it is somehow still running
  ally.el.classList.add('heal-glow');
  Sound.powerUp();
  await wait(300);
  ally.hp = ally.maxHp; // the HP bar fills while it is still blinking
  renderBars();
  await wait(HEAL_GLOW_MS - 300);
  ally.el.classList.remove('heal-glow');

  await wait(200);
  hero.setSprite('IDLE-1');
  startIdle(hero);
}

// Layering for a Franky on the move: every frame, if its drawn pixels overlap any other Franky
// still on the field it sits underneath them (keeping front row over back row), otherwise it is
// lifted over Namu. Returns a stop function.
function visibleSpan(el) {
  const r = el.getBoundingClientRect();
  // each enemy's own body silhouette (idle frame); claws/arms/wings poking out are ignored,
  // otherwise unknown frames would count as the whole 384px box and an attacker could never be
  // "clear" at Namu
  const enemy = enemies.find((e) => e.el === el);
  const src = enemy ? enemy.img('IDLE-1') : E_IMG('IDLE-1');
  return { left: r.left + visibleEdgeFraction(src, 'left') * r.width, right: r.left + visibleEdgeFraction(src, 'right') * r.width };
}
// hero: the hero being attacked. Once clear of the other enemies the attacker comes up to just over
// that hero's OWN depth (hero.slot.z + 1), not a single shared height - a shallower front-row hero
// (Vichan) still stays under a deeper one (Namu) it has to cross. Going for a back-row hero it stays
// at that hero's own depth, under the whole front row either way.
function trackAttackerZ(attacker, hero) {
  const low = attacker.slot.z === Z_FRONT_ROW ? Z_FRONT_RUNNER : Z_BACK_RUNNER;
  const clear = hero ? (hero.slot.front ? hero.slot.z + 1 : hero.slot.z) : Z_ATTACKER_CLEAR;
  let running = true;
  const tick = () => {
    if (!running) return;
    const me = visibleSpan(attacker.el);
    const passing = enemies.some((e) => {
      if (e === attacker || e.el.classList.contains('faded')) return false;
      const o = visibleSpan(e.el);
      return me.left < o.right && me.right > o.left;
    });
    attacker.el.style.zIndex = String(passing ? low : clear);
    requestAnimationFrame(tick);
  };
  tick();
  return () => { running = false; };
}

// Same idea for a hero's run: while its body overlaps the Franky being hit it is drawn just in
// front of it; while it is passing any other Franky it goes by depth (see below); elsewhere it keeps
// the target's layer + 1 (so there is no flicker when it reaches it).
// Any hero also passes BEHIND another hero that stands further forward (a higher static z) if their
// bodies cross on its way out - not just a back-row hero ducking the front row, but also Vichan
// ducking behind Namu, who stands deeper still within that same front row.
function heroSpan(hero) {
  const r = hero.el.getBoundingClientRect();
  const src = hero.img('IDLE-1');
  return { left: r.left + visibleEdgeFraction(src, 'left') * r.width, right: r.left + visibleEdgeFraction(src, 'right') * r.width };
}
function trackPlayerZ(hero, target) {
  const onTarget = String(target.slot.z + 1);
  // running to a front-row target it is at front-row depth: under the front row, over the back row;
  // running to a back-row target it is ALWAYS over every back-row Franky and under every
  // front-row Franky (z 3, the same as onTarget for a back-row target)
  const under = String(target.slot.z === Z_FRONT_ROW ? Z_FRONT_ROW - 1 : Z_BACK_ROW + 1);
  const overlaps = (a, b) => a.left < b.right && a.right > b.left;
  const frontMates = heroes.filter((h) => h !== hero && h.slot.z > hero.slot.z);
  let running = true;
  const tick = () => {
    if (!running) return;
    const me = heroSpan(hero);
    let z = onTarget;
    if (!overlaps(me, visibleSpan(target.el))) {
      const passing = enemies.some((e) => e !== target && !e.el.classList.contains('faded') && overlaps(me, visibleSpan(e.el)));
      if (passing) z = under;
      // judged on its whole box, not just its body: its weapon pokes out ahead of it while running
      else if (frontMates.some((h) => overlaps(hero.el.getBoundingClientRect(), heroSpan(h)))) z = String(hero.slot.z);
    }
    hero.el.style.zIndex = z;
    requestAnimationFrame(tick);
  };
  tick();
  return () => { running = false; };
}

// Layering for a projectile (the wave ultimate's fireball) on its way to `target`: while it
// overlaps any other Franky it goes under it by depth (front-row target: under the front row but
// over the back row; back-row target: over the back row, under the front row); on the target itself it sits right in
// front of that Franky; in open air it is drawn over everything.
// shooter: its shot also passes BEHIND any other hero standing further forward (a higher static z)
// until it is clear of them - a back-row hero's shot behind the whole front row, same as Vichan's
// own shot behind Namu, who stands deeper still within that same front row.
function trackEffectZ(el, target, shooter) {
  const frontMates = shooter
    ? heroes.filter((h) => h !== shooter && h.slot.z > shooter.slot.z) : [];
  // same depth rule as Namu: aimed at the back row it flies over back-row Franky, under the front row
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
    const behindMate = !onTarget && frontMates.some((h) => overlaps(me, heroSpan(h)));
    el.style.zIndex = passing ? under : (onTarget ? String(target.slot.z + 1) : (behindMate ? String(shooter.slot.z) : '8'));
    requestAnimationFrame(tick);
  };
  tick();
  return () => { running = false; }; // keeps its last layer while it fades out
}

// how deep Franky's body goes into Namu's visible width when it lands a claw
const ENEMY_BODY_OVERLAP = 0.5;

// Eye Flyer's two zodiac-triggered ultimates: FIRE is the same crash-in motion as its normal
// attack, just stronger and (like every ultimate in this game) guard-proof; BEAM is a ranged,
// stand-still shot (see fireBeam above).
const EYEFLYER_FIRE_MULT = 1.35;
const EYEFLYER_BEAM_MULT = 1.7;

// hero: the hero this enemy goes for; heroDef: the DEF on that hero's card this round
// returns true if the hit knocks that hero out
async function performEnemyAttack(attacker, enemyCard, hero, heroDef, move = { type: 'normal' }) {
  stopIdle(attacker);
  stopIdle(hero); // the hero is the defender here; keep its sprite under manual control too

  const kind = ENEMY_KINDS[attacker.kind];
  const isUltimate = move.type === 'ultimate';
  const isBeam = isUltimate && move.power === 'BEAM';       // ranged - Eye Flyer stays put
  const isFireAttack = isUltimate && move.power === 'FIRE'; // same crash-in motion as normal, just stronger
  const heroSprite = (f) => hero.setSprite(f);

  if (isBeam) {
    // freeze in place first (bob paused, hover height kept), so the LASER-SHOOT swap below doesn't
    // drop it and the eye stays put while it charges and fires (fireBeam removes .casting)
    attacker.el.classList.add('casting');
    attacker.setSprite(kind.attackFrame); // LASER-SHOOT: holds this pose while its eye charges, then fires
    Sound.enemyCast();
    const damage = computeUltimateDamage(enemyCard.atk, state.enemy.level, hero.level, EYEFLYER_BEAM_MULT);
    setMessage(`${attacker.name} ใช้ท่าไม้ตาย "ยิงลำแสง"! ยิงใส่ ${hero.name} แรง ${damage}`);

    await fireBeam(attacker, hero); // the beam's own travel *is* the impact beat for this move

    hero.hp = clamp(hero.hp - damage, 0, hero.maxHp);
    renderBars();

    const attackerHome = (async () => {
      await wait(500); // ranged ultimate: linger on its pose a bit, like the heroes' own wave/lightning do
      attacker.setSprite('IDLE-1');
      startIdle(attacker);
    })();

    await playHitReaction(hero.el, heroSprite, 'ATTACKED', 350, hero.hp <= 0, hero.deadDrop || 0);
    await attackerHome;

    if (hero.hp <= 0) {
      killHero(hero);
      return true;
    }
    hero.setSprite('IDLE-1');
    startIdle(hero);
    return false;
  }

  // normal attack, and the FIRE ultimate: both crash straight into the hero, just with a different
  // pose and (for the ultimate) stronger, guard-proof damage
  const stopZ = trackAttackerZ(attacker, hero); // behind the other enemies while passing them, over the hero once clear
  const moveFrame = isFireAttack ? 'FIRE ATTACK' : kind.attackFrame;
  attacker.setSprite(moveFrame);
  if (isFireAttack) Sound.enemyCast();
  // constant speed either way (see RUN_SPEED/DASH_SPEED): a flying drone just has a faster one
  const moveSpeed = attacker.fastMove ? EYEFLYER_SPEED : RUN_SPEED;
  // measured from the attacker's own BODY (idle silhouette), not its attack frame's reach: it has
  // to walk right into the hero and visibly cover it on the hit
  const enemyDx = computeApproachDx(
    attacker.el, hero.el, false,
    attacker.img('IDLE-1'), hero.img('IDLE-1'), ENEMY_BODY_OVERLAP
  );
  const enemyDy = computeApproachDy(attacker.el, hero.el);
  // Franky swaps to its dedicated claw frame a beat before impact, instead of only once it has
  // fully arrived; Eye Flyer only has the one frame, so it just keeps running in on it
  if (kind.hasClaw) {
    await advanceToStrike(attacker.el, enemyDx, enemyDy, moveSpeed, () => attacker.setSprite('CLAW'));
  } else {
    await advance(attacker.el, enemyDx, enemyDy, moveSpeed);
  }

  let damage, defended;
  if (isFireAttack) {
    damage = computeUltimateDamage(enemyCard.atk, state.enemy.level, hero.level, EYEFLYER_FIRE_MULT);
    defended = false;
    setMessage(`${attacker.name} ใช้ท่าไม้ตาย "พุ่งชนเพลิง"! โจมตีโดน ${hero.name} เสียพลัง ${damage}`);
  } else {
    const r = computeNormalDamage(enemyCard.atk, state.enemy.level, heroDef, hero.level);
    damage = r.damage; defended = r.defended;
    setMessage(defended ? `${hero.name} ป้องกันการโจมตีของ ${attacker.name} ได้!` : `${attacker.name} โจมตีโดน! ${hero.name} เสียพลัง ${damage}`);
  }
  // the hero reacts immediately on contact instead of waiting a beat after the charge/claw connects

  hero.hp = clamp(hero.hp - damage, 0, hero.maxHp);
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
  await playHitReaction(hero.el, heroSprite, animName, 350, hero.hp <= 0, hero.deadDrop || 0);
  await attackerHome;

  if (hero.hp <= 0) {
    killHero(hero);
    return true; // hero defeated; enemy already back to idle
  }

  hero.setSprite('IDLE-1');
  startIdle(hero);
  return false;
}

// ---------- reveal cards ----------
// once a card is picked, all 6 hand cards close back face-down for the rest of the fight
function closeAllHandCards() {
  [...dom.cardRow.children].forEach((outer) => {
    const inner = outer.querySelector('.card-flip-inner');
    if (inner) inner.classList.remove('flipped');
    outer.classList.remove('selected', 'taken');
    delete outer.dataset.taken;
    outer.classList.add('disabled', 'deck-wait');
  });
}

// shows each side's chosen card beside that side's own stat panel: every hero's card,
// captioned with its name; the enemy slot shows whichever enemy is acting right now
const miniCard = (card, width) => `
  <div class="reveal-card-mini"${width ? ` style="width:${width}px;height:${Math.round(width * 219 / 150)}px"` : ''}>
    <img class="card-layer" src="${C_IMG('CARD')}">
    <img class="card-layer" src="${C_IMG(card.zodiac)}">
    <img class="card-layer" src="${numTopSrc(card.atk)}">
    <img class="card-layer" src="${numBotSrc(card.def)}">
  </div>`;
// one size for every revealed card: small enough that a full party of 4 still fits beside its panel
const REVEAL_CARD_W = 100;
function renderPlayerReveal(picks) {
  dom.playerRevealSlot.innerHTML = picks.map((p) => `
    <div class="reveal-wrap hero-reveal">
      <div class="reveal-caption">${p.hero.name}</div>
      ${miniCard(p.card, REVEAL_CARD_W)}
    </div>`).join('');
}
function renderEnemyReveal(enemy, card) {
  dom.enemyRevealSlot.innerHTML = `
    <div class="reveal-wrap">
      <div class="reveal-caption">${enemy.name}</div>
      ${miniCard(card, REVEAL_CARD_W)}
    </div>`;
}
function clearRevealSlots() {
  dom.playerRevealSlot.innerHTML = '';
  dom.enemyRevealSlot.innerHTML = '';
}

// ---------- round orchestration ----------
// Every living hero has picked a card (+ ultimate + target); every living enemy draws its own card
// and attacks a random living hero this round. Turn order is by card DEF, highest first (ties broken
// randomly), heroes and enemies mixed together.
// picks: [{ hero, card, move, target }] (target is null for the storm ultimate - it hits everyone)
// Returns { partyDown, downed: [enemies knocked out] }
async function resolveRound(picks) {
  closeAllHandCards();
  renderPlayerReveal(picks);

  const turns = [
    ...picks.map((p) => ({ who: 'hero', pick: p, def: p.card.def, tie: Math.random() })),
    ...aliveEnemies().map((e) => {
      const card = generateCard();
      e.roundCard = card;
      return { who: e, card, def: card.def, tie: Math.random() };
    }),
  ].sort((a, b) => (b.def - a.def) || (b.tie - a.tie));

  const firstPick = picks.find((p) => p.target && !(p.move.power && p.move.power.ally));
  const shown = firstPick ? firstPick.target : aliveEnemies()[0];
  renderEnemyReveal(shown, shown.roundCard);
  const order = turns.map((t) => (t.who === 'hero' ? t.pick.hero.name : t.who.name)).join(' → ');
  setMessage(`เปิดไพ่! ศัตรูทุกตัวจะโจมตีด้วย\nลำดับ (DEF สูงก่อน): ${order}`);
  await wait(1800);

  const downed = [];
  for (const turn of turns) {
    if (turn.who === 'hero') {
      const { hero, card, move } = turn.pick;
      if (hero.hp <= 0) continue;              // knocked out earlier this round, loses its turn
      if (aliveEnemies().length === 0) break;  // nothing left to hit
      if (move.power && move.power.ally) {
        // its chosen teammate fell earlier this round: the heal goes to the most hurt living hero
        let ally = turn.pick.target;
        if (!ally || ally.hp <= 0) ally = aliveHeroes().reduce((a, b) => (b.hp / b.maxHp < a.hp / a.maxHp ? b : a));
        await performHeal(hero, move, ally);
      } else if (move.power && move.power.kind === 'volley') {
        downed.push(...await performVolleyAttack(hero, card, move));
      } else if (move.power && move.power.aoe) {
        downed.push(...await performStormAttack(hero, card, move));
      } else {
        let target = turn.pick.target;
        // its chosen enemy already fell earlier this round: it goes for another living one instead
        if (!target || target.hp <= 0) {
          const alive = aliveEnemies();
          target = alive[rand(0, alive.length - 1)];
        }
        currentTarget = target;
        renderBars();
        renderEnemyReveal(target, target.roundCard);
        if (await performPlayerAttack(hero, card, { ...move, enemyDef: target.roundCard.def }, target)) downed.push(target);
      }
    } else {
      const enemy = turn.who;
      if (enemy.hp <= 0) continue; // knocked out earlier this round, loses its turn
      const living = aliveHeroes();
      if (living.length === 0) break;
      const hero = living[rand(0, living.length - 1)]; // each enemy goes for a random living hero
      const heroPick = picks.find((p) => p.hero === hero);
      renderEnemyReveal(enemy, turn.card);
      // a zodiac-matching card (e.g. Eye Flyer's own CAPRICORN) unlocks a random pick among that
      // kind's own ultimates, the same way a hero's own zodiac card unlocks its ultimates
      const enemyKind = ENEMY_KINDS[enemy.kind];
      let enemyMove = { type: 'normal' };
      const zodiacMatch = enemyKind.zodiac && turn.card.zodiac === enemyKind.zodiac;
      if ((zodiacMatch || DEBUG_ENEMY_ALWAYS_ULTIMATE) && enemyKind.ultimates.length) {
        enemyMove = { type: 'ultimate', power: enemyKind.ultimates[rand(0, enemyKind.ultimates.length - 1)] };
      }
      const heroDown = await performEnemyAttack(enemy, turn.card, hero, heroPick.card.def, enemyMove);
      if (heroDown) {
        if (aliveHeroes().length === 0) return { partyDown: true, downed };
        setMessage(`${hero.name} สิ้นสติ!`);
        await wait(900);
      }
    }
    await wait(250);
  }
  return { partyDown: aliveHeroes().length === 0, downed };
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

// one hero's choices for this round: a card, then (on its own zodiac, BE allowing) an ultimate,
// then a target (skipped for the storm ultimate, which hits everyone).
// hand: the round's one shared hand; taken: its cards already used by earlier heroes this round.
// Returns { hero, card, cardIndex, move, target }, or GO_BACK if the player backs out of the card
// pick. Backing out of the target select returns to this hero's card pick, same hand.
async function chooseHeroAction(hero, hand, taken) {
  setActiveHero(hero);
  while (true) {
    setMessage(`${hero.name}: เลือกไพ่เพื่อโจมตี!`);
    const handPicked = renderPlayerHand(hand, taken);
    pendingAuto = autoPickCard;
    if (autoPlay) {
      scheduleAuto(900);
    } else {
      // a clickable stand-in for the Esc/Backspace shortcut, in case the player doesn't know it
      showChoices([{ label: 'ย้อนกลับ', onClick: () => { if (backHandler) backHandler(); } }]);
    }
    const backRequested = new Promise((resolve) => { backHandler = () => resolve(GO_BACK); });
    const picked = await Promise.race([handPicked, backRequested]);
    clearChoices();
    backHandler = null;
    pendingAuto = null;
    if (picked === GO_BACK) return GO_BACK;
    const card = picked;

    let move = { type: 'normal' };
    if (card.zodiac === hero.zodiac) {
      if (!hero.moves.some((m) => moveUsable(hero, m))) {
        setMessage(`ไพ่ตรงราศี ${hero.zodiac} แต่ BE ของ ${hero.name} ไม่พอ! ใช้โจมตีปกติแทน`);
        await wait(1200);
      } else {
        const power = await waitForUltimateChoice(hero);
        move = { type: 'ultimate', power };
      }
    }

    const isStorm = !!(move.power && move.power.aoe);
    const isAlly = !!(move.power && move.power.ally);
    const target = isStorm ? null : await (isAlly ? waitForAllyTarget(hero) : waitForTarget(hero));
    if (target === GO_BACK) continue; // un-confirm this card - back to this hero's card pick, same hand
    if (target && !isAlly) currentTarget = target;
    renderBars();
    return { hero, card, cardIndex: hand.indexOf(card), move, target };
  }
}

async function battleLoop() {
  // the round's hand: dealt once, kept if the player backs out to the gate, cleared after the round
  let hand = null;
  outer: while (true) {
    clearRevealSlots();
    showAutoBtn(false);
    setActiveHero(null);
    renderFacedownDeck(6); // cards wait face-down until a method is chosen below
    if (!hand) hand = generateHand(6);

    if (!autoPlay) {
      const method = await waitForCombatMethod();
      if (method === 'back') { await showEncounter(); continue; }
      if (method === 'auto') autoPlay = true;
    }

    // every living hero picks in turn from the same hand, one card each. Backing out of a hero's card
    // pick returns to the hero before it (undoing that hero's pick, so its card is free again), or -
    // for the first hero - to the "เลือกวิธีต่อสู้!" gate above
    const picks = [];
    const party = aliveHeroes();
    for (let i = 0; i < party.length;) {
      const taken = new Map(picks.map((p) => [p.cardIndex, p.hero.name]));
      const pick = await chooseHeroAction(party[i], hand, taken);
      if (pick === GO_BACK) {
        if (i === 0) { dom.cardRow.innerHTML = ''; continue outer; }
        picks.pop();
        i -= 1;
        renderPlayerReveal(picks);
        continue;
      }
      picks.push(pick);
      renderPlayerReveal(picks); // each hero's chosen card shows under the panel as it is picked
      i += 1;
    }
    setActiveHero(null);

    const { partyDown, downed } = await resolveRound(picks);
    hand = null; // a fresh hand is dealt for the next round

    if (currentTarget.hp <= 0 && aliveEnemies().length > 0) currentTarget = aliveEnemies()[0];
    if (downed.length && !partyDown && aliveEnemies().length > 0) {
      setMessage(`${downed.map((e) => e.name).join(', ')} พ่ายแพ้! เหลือศัตรูอีก ${aliveEnemies().length} ตัว`);
      await wait(1100);
    }
    renderBars();

    const won = aliveEnemies().length === 0;
    if (partyDown || won) {
      await wait(500);
      clearRevealSlots();
      // the game is over: auto-play always switches off; the player has to turn it on again next game
      autoPlay = false;
      pendingAuto = null;
      showAutoBtn(false);
      stopBgm(); // the win/lose jingle plays out on its own, not under the battle music
      if (won) Sound.victory(); else Sound.defeat();
      setMessage(won ? 'คุณชนะ! ศัตรูทั้งหมดพ่ายแพ้' : 'คุณแพ้! ทีมของเราสิ้นสติทั้งหมด');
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
  dom.cardRow.innerHTML = '';
  clearRevealSlots();
  runGame(); // rebuilds the party (full HP/BE, back home, alive) and a fresh enemy squad
}

async function runGame() {
  buildHeroes();
  buildEnemies();
  renderBars();
  startAllIdle();
  await showEncounter();
  await battleLoop();
}

runGame();
