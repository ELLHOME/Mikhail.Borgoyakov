/**
 * Hamster living in the home sphere. Positions are in sphere radii from the centre and the state is
 * module-level, so he keeps his place, mood and weight animation when the home tab re-renders.
 */

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (cur, goal, rate, dt) => cur + (goal - cur) * Math.min(1, dt * rate);
const rgb = (c, a = 1) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${clamp(a, 0, 1).toFixed(3)})`;
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const TAU = Math.PI * 2;

export const FLOOR = 0.6;
const U = 0.35;
const WHEEL = { x: 0.3, y: FLOOR - 0.37, r: 0.35 };
const SPOT = { idle: -0.12, bed: -0.04, eat: -0.15, drink: -0.33, lift: -0.06, cheer: -0.08 };
const BOWL_X = -0.42;
const BOTTLE = { x: -0.6, top: FLOOR - 0.92, bottom: FLOOR - 0.56, tipX: -0.48, tipY: FLOOR - 0.36 };

const FUR = [238, 166, 98];
const FUR_D = [204, 120, 66];
const FUR_L = [250, 196, 138];
const CREAM = [255, 243, 228];
const PINK = [255, 170, 172];
const PINK_D = [232, 128, 140];
const EAR_IN = [255, 146, 156];
const INK = [30, 20, 28];

const LINES = {
  poke: ['Пи!', 'Ой!', 'Эй, щекотно!', 'Пи-пи!', 'Я тут!'],
  pokeFat: ['Я не толстый, я пушистый!', 'Пи… тяжело прыгать'],
  run: ['Не мешай, я бегу!', 'Пых-пых!'],
  eat: ['Ням, не отдам!', 'Щёки полные!'],
  lift: ['Ещё подход!', 'Смотри, какие мышцы!'],
  sleep: ['Ещё пять минуточек…', 'Хр-р… пи…'],
  lazy: ['Лень…', 'Может, завтра побегаем?'],
};
const SCENE_HELLO = {
  workout: 'Вот это тренировка!',
  eat: 'Ням-ням!',
  champion: 'Ура! Все цели!',
  morning: 'Доброе утро!',
};

const pet = {
  ready: false,
  t: 0,
  x: SPOT.idle,
  y: 0,
  vy: 0,
  lift: 0,
  face: 1,
  fs: 1,
  fat: 1,
  fatGoal: 1,
  scene: 'active',
  kind: 'strength',
  act: 'idle',
  actT: 0,
  phase: 0,
  loopT: 0,
  idleX: SPOT.idle,
  idleFace: 1,
  legPh: 0,
  speed: 0,
  wheelA: 0,
  wheelV: 0,
  blinkIn: 2,
  blink: 0,
  yawnIn: 4,
  yawn: 0,
  startle: 0,
  squash: 0,
  pokes: [],
  sulk: 0,
  peek: 0,
  say: null,
  cheek: 0,
  chew: 0,
  liftPh: 0,
  drinkT: 0,
  sipIn: 0,
  water: 0.85,
  fxIn: 0,
  hopIn: 0,
  pose: { up: 0, curl: 0, flop: 0, legAmp: 0, lean: 0, pawUp: 0, pawMouth: 0, pawCross: 0, earBack: 0, headDx: 0, headDy: 0, mouth: 0 },
  props: { wheel: 0, bowl: 0, bed: 0, bottle: 0, dumbbell: 0, medal: 0, band: 0 },
  fx: [],
  head: null,
};

let audio = null;
function squeak(pitch = 1) {
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)();
    const t = audio.currentTime;
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(1600 * pitch, t);
    o.frequency.exponentialRampToValueAtTime(2700 * pitch, t + 0.05);
    o.frequency.exponentialRampToValueAtTime(1900 * pitch, t + 0.12);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.045, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + 0.16);
  } catch { /* sound is optional */ }
}

function say(text, life = 2.6) {
  pet.say = { text, life, max: life };
}

function addFx(k, x, y, vx, vy, life, size = 1, text = '') {
  if (pet.fx.length > 48) pet.fx.shift();
  pet.fx.push({ k, x, y, vx, vy, life, max: life, size, text });
}

/** scene: sleep | workout | eat | champion | morning | active | lazy; fat: 0 sporty … 4 round. */
export function configurePet({ scene = 'active', kind = 'strength', fat = 1, event = null } = {}) {
  const f = clamp(Number(fat) || 0, 0, 4);
  if (!pet.ready) {
    pet.fat = f;
    pet.fatGoal = f;
  } else {
    if (f < pet.fatGoal - 0.01) say('Я похудел!');
    else if (f > pet.fatGoal + 0.01) say('Ой, я поправился…');
    else if (scene !== pet.scene && SCENE_HELLO[scene]) say(SCENE_HELLO[scene]);
  }
  pet.fatGoal = f;
  if (scene !== pet.scene || !pet.ready) {
    pet.phase = 0;
    pet.loopT = scene === 'morning' ? 4.5 : 6 + Math.random() * 4;
  }
  pet.scene = scene;
  pet.kind = kind;
  if (event === 'drink') {
    pet.drinkT = 6.5;
    pet.water = Math.max(pet.water, 0.85);
    if (pet.ready) say('Буль-буль, спасибо!', 2.2);
  }
  pet.ready = true;
}

export function pokePet() {
  const now = pet.t;
  pet.pokes = pet.pokes.filter((t) => now - t < 4);
  pet.pokes.push(now);
  if (pet.act === 'sleep') {
    pet.peek = 1.8;
    say(pick(LINES.sleep));
    squeak(0.8);
    return;
  }
  if (pet.sulk > 0) {
    say('Я обиделся');
    return;
  }
  if (pet.pokes.length >= 5) {
    pet.sulk = 5;
    pet.pokes = [];
    say('Хмф! Хватит тыкать', 3);
    squeak(0.7);
    return;
  }
  pet.startle = 1;
  if (pet.y > -0.002 && pet.act !== 'lazy') pet.vy = -0.95 * (1 - 0.13 * pet.fat);
  squeak(1 + Math.random() * 0.2);
  const lines = pet.act === 'run' ? LINES.run
    : pet.act === 'eat' ? LINES.eat
      : pet.act === 'lift' ? LINES.lift
        : pet.act === 'lazy' ? LINES.lazy
          : pet.fat >= 2.5 && Math.random() < 0.5 ? LINES.pokeFat : LINES.poke;
  say(pick(lines), 2);
}

function goal() {
  if (pet.sulk > 0) return { act: 'sulk', x: pet.x };
  if (pet.drinkT > 0) return { act: 'drink', x: SPOT.drink, face: -1 };
  switch (pet.scene) {
    case 'sleep': return { act: 'sleep', x: SPOT.bed, face: 1 };
    case 'workout':
      return pet.kind === 'cardio' ? { act: 'run', x: WHEEL.x, speed: 1, face: 1 } : { act: 'lift', x: SPOT.lift, face: 1 };
    case 'eat': return { act: 'eat', x: SPOT.eat, face: -1 };
    case 'lazy': return { act: 'lazy', x: SPOT.idle, face: 1 };
    case 'champion':
      return pet.phase === 0 ? { act: 'cheer', x: SPOT.cheer, face: 1 } : { act: 'run', x: WHEEL.x, speed: 0.8, face: 1 };
    case 'morning':
      if (pet.phase === 0) return { act: 'stretch', x: SPOT.idle, face: 1 };
    // falls through: after the stretch he behaves as on an ordinary active day
    default:
      return pet.phase === 0 ? { act: 'run', x: WHEEL.x, speed: 0.55, face: 1 } : { act: 'idle', x: pet.idleX, face: pet.idleFace };
  }
}

function nextPhase() {
  pet.phase = pet.phase === 0 ? 1 : 0;
  if (pet.scene === 'morning') pet.scene = 'active';
  const running = goal().act === 'run';
  pet.loopT = running ? 8 + Math.random() * 5 : pet.scene === 'champion' ? 4.5 : 5 + Math.random() * 4;
  pet.idleX = lerp(-0.28, 0.0, Math.random());
  pet.idleFace = Math.random() < 0.5 ? -1 : 1;
}

export function updatePet(dt, snap = false) {
  pet.t += dt;
  const P = pet.pose;
  pet.loopT -= dt;
  if (['active', 'champion', 'morning'].includes(pet.scene) && pet.loopT <= 0) nextPhase();

  const g = goal();
  const dx = g.x - pet.x;
  let act = g.act;
  const walkSpeed = 0.32 * (1 - 0.12 * pet.fat);
  if (snap) {
    pet.x = g.x;
    if (g.face) pet.face = g.face;
  } else if (Math.abs(dx) > 0.02 && act !== 'sulk') {
    act = 'walk';
    pet.face = Math.sign(dx);
    pet.x += Math.sign(dx) * Math.min(Math.abs(dx), walkSpeed * dt);
  } else if (g.face) {
    pet.face = g.face;
  }
  if (act !== pet.act) { pet.act = act; pet.actT = 0; } else pet.actT += dt;

  pet.fat = ease(pet.fat, pet.fatGoal, 0.9, dt);
  pet.fs = ease(pet.fs, pet.face, 9, dt);
  pet.startle = Math.max(0, pet.startle - dt * 1.6);
  pet.squash = Math.max(0, pet.squash - dt * 4);
  pet.sulk = Math.max(0, pet.sulk - dt);
  pet.peek = Math.max(0, pet.peek - dt);
  pet.drinkT = Math.max(0, pet.drinkT - dt);
  if (pet.say) { pet.say.life -= dt; if (pet.say.life <= 0) pet.say = null; }

  // hop
  if (pet.vy !== 0 || pet.y < 0) {
    pet.vy += 6 * dt;
    pet.y += pet.vy * dt;
    if (pet.y >= 0) {
      if (pet.vy > 0.45) pet.squash = 1;
      pet.y = 0;
      pet.vy = 0;
    }
  }
  pet.blinkIn -= dt;
  if (pet.blinkIn <= 0) { pet.blink = 0.14; pet.blinkIn = 2.4 + Math.random() * 3.2; }
  pet.blink = Math.max(0, pet.blink - dt);

  const inWheel = Math.abs(pet.x - WHEEL.x) < 0.03;
  pet.lift = ease(pet.lift, act === 'run' && inWheel ? -0.035 : 0, 8, dt);
  const speedGoal = act === 'run' ? (g.speed || 0.6) * (1 - 0.14 * pet.fat) : 0;
  pet.speed = ease(pet.speed, speedGoal, 3, dt);
  pet.wheelV = act === 'run' && inWheel ? pet.speed * 7 : pet.wheelV * Math.exp(-dt * 1.4);
  pet.wheelA += pet.wheelV * dt;

  const T = { up: 0, curl: 0, flop: 0, legAmp: 0, lean: 0, pawUp: 0, pawMouth: 0, pawCross: 0, earBack: 0, headDx: 0, headDy: 0, mouth: 0 };
  pet.fxIn -= dt;
  switch (act) {
    case 'walk':
      T.legAmp = 0.55;
      pet.legPh += dt * 11;
      break;
    case 'run':
      T.legAmp = 1;
      T.lean = 0.14;
      T.earBack = 0.8;
      T.mouth = pet.fat >= 2.5 ? 0.35 : 0;
      pet.legPh += dt * (9 + 15 * pet.speed);
      if ((pet.scene === 'workout' || pet.fat >= 2) && pet.fxIn <= 0) {
        pet.fxIn = 0.55;
        addFx('sweat', pet.x + 0.02, FLOOR - 0.33, -0.15 - Math.random() * 0.2, -0.35, 0.8);
      }
      break;
    case 'lift': {
      T.up = 1;
      const prev = Math.cos(pet.liftPh);
      pet.liftPh += dt * 3.6;
      T.pawUp = 0.5 - 0.5 * Math.cos(pet.liftPh);
      if (prev < 0.99 && Math.cos(pet.liftPh) >= 0.99) {
        addFx('plus', pet.x + 0.05, FLOOR - 0.5, 0, -0.12, 1.1, 1, '+1');
      }
      if (pet.fxIn <= 0) { pet.fxIn = 0.9; addFx('sweat', pet.x - 0.05, FLOOR - 0.42, -0.2, -0.3, 0.8); }
      break;
    }
    case 'eat':
      T.up = 0.85;
      T.pawMouth = 1;
      pet.chew += dt * 11;
      T.headDy = 0.015 * Math.sin(pet.chew);
      pet.cheek = ease(pet.cheek, 1, 0.35, dt);
      if (pet.fxIn <= 0) {
        pet.fxIn = 1.1 + Math.random();
        addFx('crumb', pet.x - 0.17, FLOOR - 0.2, -0.1 + Math.random() * 0.2, -0.2, 1.2);
      }
      break;
    case 'drink':
      T.up = 1;
      T.headDx = 0.1;
      T.headDy = -0.12;
      pet.sipIn -= dt;
      if (pet.actT > 0.5 && pet.sipIn <= 0) {
        pet.sipIn = 0.45;
        pet.water = Math.max(0.3, pet.water - 0.02);
        addFx('bub', BOTTLE.x + (Math.random() - 0.5) * 0.04, BOTTLE.bottom - 0.02, 0, -0.25, 1.3);
      }
      break;
    case 'sleep':
      T.curl = 1;
      if (pet.fxIn <= 0) { pet.fxIn = 1.7; addFx('z', pet.x + 0.12, FLOOR - 0.3, 0.06, -0.12, 2.6, 0.8 + Math.random() * 0.5, 'z'); }
      break;
    case 'lazy':
      T.flop = 1;
      pet.yawnIn -= dt;
      if (pet.yawnIn <= 0) { pet.yawn = 1.5; pet.yawnIn = 5 + Math.random() * 5; }
      break;
    case 'stretch':
      T.up = 1;
      T.pawUp = 0.65 + 0.35 * Math.sin(pet.actT * 2.2);
      if (pet.actT < 0.2) pet.yawn = 1.6;
      break;
    case 'cheer':
      T.up = 0.9;
      T.pawUp = 1;
      T.mouth = 0.35;
      pet.hopIn -= dt;
      if (pet.hopIn <= 0 && pet.y >= 0) {
        pet.hopIn = 0.85;
        pet.vy = -0.85 * (1 - 0.12 * pet.fat);
        for (let i = 0; i < 3; i++) addFx('spark', pet.x + (Math.random() - 0.5) * 0.4, FLOOR - 0.2 - Math.random() * 0.4, 0, -0.05, 0.9, 0.7 + Math.random() * 0.6);
      }
      break;
    case 'sulk':
      T.up = 0.9;
      T.pawCross = 1;
      T.headDy = -0.04;
      T.earBack = 0.6;
      break;
    default:
      if (Math.sin(pet.t * 0.7) > 0.97) T.headDy = -0.03;
  }
  if (act !== 'eat') pet.cheek = ease(pet.cheek, 0, 0.12, dt);
  pet.yawn = Math.max(0, pet.yawn - dt);
  if (pet.yawn > 0) T.mouth = Math.max(T.mouth, Math.sin(clamp(pet.yawn / 1.5, 0, 1) * Math.PI));
  if (pet.startle > 0.3) { T.earBack = -0.4; T.mouth = Math.max(T.mouth, 0.4 * pet.startle); }
  const rate = snap ? 1e3 : 6;
  for (const k of Object.keys(P)) P[k] = ease(P[k], T[k], k === 'pawUp' || k === 'mouth' || k === 'headDy' ? rate * 2 : rate, dt || 1);

  const want = {
    wheel: ['active', 'lazy', 'champion', 'morning'].includes(pet.scene) || (pet.scene === 'workout' && pet.kind === 'cardio') ? 1 : 0,
    bowl: pet.scene === 'eat' ? 1 : 0,
    bed: pet.scene === 'sleep' ? 1 : 0,
    bottle: pet.drinkT > 0 ? 1 : 0,
    dumbbell: act === 'lift' ? 1 : 0,
    medal: pet.scene === 'champion' ? 1 : 0,
    band: pet.scene === 'workout' || pet.fat < 0.5 ? 1 : 0,
  };
  for (const k of Object.keys(pet.props)) pet.props[k] = snap ? want[k] : ease(pet.props[k], want[k], 3, dt);

  for (let i = pet.fx.length - 1; i >= 0; i--) {
    const p = pet.fx[i];
    p.life -= dt;
    if (p.k === 'sweat' || p.k === 'crumb') p.vy += 1.6 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.life <= 0 || (p.k === 'bub' && p.y < BOTTLE.top + 0.15 * (1 - pet.water))) pet.fx.splice(i, 1);
  }
}

export function petScene() {
  return pet.props.bed;
}

/** Side-view hamster in local px: facing +x, origin on the floor under the body. */
function drawHamster(ctx, u, k, P, o) {
  const rx0 = u * (0.58 + 0.26 * k);
  const ry0 = u * (0.45 + 0.15 * k);
  let brx = lerp(rx0, ry0 * 1.08 + 0.05 * u * k, P.up);
  let bry = lerp(ry0, rx0 * 0.9, P.up);
  const cr = (rx0 + ry0) * 0.5;
  brx = lerp(brx, cr * 1.06, P.curl);
  bry = lerp(bry, cr * 0.88, P.curl);
  brx = lerp(brx, rx0 * 1.12, P.flop);
  bry = lerp(bry, ry0 * 0.72, P.flop);
  bry *= (1 - 0.16 * o.squash) * (1 + o.breathe);
  brx *= 1 + 0.1 * o.squash;
  const bob = P.legAmp * 0.05 * u * Math.abs(Math.sin(o.legPh));
  const bx = lerp(-0.04 * u, 0.02 * u, P.up);
  const by = -bry - bob;
  const hr = u * (0.33 + 0.035 * k);
  let hx = lerp(bx + brx * 0.66, bx + brx * 0.3, P.up);
  let hy = lerp(by - bry * 0.4 + k * 0.08 * u, by - bry * 0.95, P.up);
  hx = lerp(hx, bx + brx * 0.55, P.curl);
  hy = lerp(hy, by + bry * 0.22, P.curl);
  hx = lerp(hx, bx + brx * 0.82, P.flop);
  hy = lerp(hy, -hr * 0.92, P.flop);
  hx += P.headDx * u;
  hy += P.headDy * u;

  const ellipse = (x, y, rx, ry, rot, fill) => {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, TAU);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const shown = 1 - P.curl;

  // tail
  ellipse(bx - brx * 0.96, by + bry * 0.15, u * 0.07, u * 0.06, 0, rgb(FUR_L));

  // body
  ctx.beginPath();
  ctx.ellipse(bx, by, brx, bry, 0, 0, TAU);
  const bg = ctx.createLinearGradient(0, by - bry, 0, by + bry);
  bg.addColorStop(0, rgb(FUR_D));
  bg.addColorStop(0.45, rgb(FUR));
  bg.addColorStop(0.8, rgb(FUR_L));
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ellipse(bx + brx * lerp(0.3, 0.32, P.up), by + bry * lerp(0.62, 0.25, P.up), brx * lerp(0.75, 0.62, P.up), bry * lerp(0.55, 0.82, P.up), 0, rgb(CREAM));
  ctx.restore();

  // rear feet and front paws
  const feet = [];
  for (let i = 0; i < 2; i++) {
    const ph = o.legPh + i * Math.PI;
    const sx = P.legAmp * 0.17 * u * Math.cos(ph);
    const sy = -P.legAmp * 0.09 * u * Math.max(0, Math.sin(ph));
    const flatX = lerp(bx - brx * 0.42, bx - 0.16 * u + i * 0.3 * u, P.up);
    feet.push([lerp(flatX + (i ? 0.16 * u : 0), bx - brx * 1.02, P.flop) + sx, lerp(sy, -0.06 * u, P.flop)]);
  }
  feet.forEach(([x, y], i) => ellipse(x, y - u * 0.03, u * lerp(0.11, 0.14, P.up), u * 0.065, 0, rgb(i ? PINK : PINK_D, shown)));

  const ground = [bx + brx * 0.62, 0];
  const chest = [bx + brx * 0.75, by - bry * 0.05];
  const base = [lerp(lerp(ground[0], chest[0], P.up), hx + hr * 0.5, P.flop), lerp(lerp(ground[1], chest[1], P.up), -0.04 * u, P.flop)];
  const tUp = [hx + hr * 1.15, hy - hr * 0.95];
  const tMouth = [hx + hr * 0.72, hy + hr * 0.62];
  const tCross = [bx + brx * 0.38, by - bry * 0.25];
  const paw = (off) => {
    let x = base[0] + P.pawUp * (tUp[0] - base[0]) + P.pawMouth * (tMouth[0] - base[0]) + P.pawCross * (tCross[0] - base[0]);
    let y = base[1] + P.pawUp * (tUp[1] - base[1]) + P.pawMouth * (tMouth[1] - base[1]) + P.pawCross * (tCross[1] - base[1]);
    const runX = P.legAmp * (1 - P.up) * 0.15 * u * Math.cos(o.legPh + off * 2);
    x += runX + off * u * lerp(0.12, 0.06, P.up) * (1 - 2 * P.pawCross);
    y += -P.legAmp * (1 - P.up) * 0.08 * u * Math.max(0, Math.sin(o.legPh + off * 2)) - off * 0.03 * u;
    return [x, y];
  };
  const pawFar = paw(-1);
  const pawNear = paw(1);
  const reach = Math.min(1, P.pawUp + P.pawMouth + P.pawCross) * P.up;
  const shoulder = [bx + brx * 0.5, by - bry * 0.32];
  const arm = (p, col) => {
    if (reach < 0.05) return;
    ctx.strokeStyle = rgb(col, reach);
    ctx.lineCap = 'round';
    ctx.lineWidth = u * 0.15;
    ctx.beginPath();
    ctx.moveTo(shoulder[0], shoulder[1]);
    ctx.quadraticCurveTo(lerp(shoulder[0], p[0], 0.5) + u * 0.08, lerp(shoulder[1], p[1], 0.5), p[0], p[1] - u * 0.03);
    ctx.stroke();
  };
  arm(pawFar, FUR_D);
  ellipse(pawFar[0], pawFar[1] - u * 0.03, u * 0.08, u * 0.065, 0, rgb(PINK_D, shown));

  // head
  const earRot = -0.25 - P.earBack * 0.6;
  ellipse(hx - hr * 0.62, hy - hr * 0.66, hr * 0.32, hr * 0.38, earRot - 0.3, rgb(FUR_D));
  ellipse(hx - hr * 0.6, hy - hr * 0.64, hr * 0.18, hr * 0.24, earRot - 0.3, rgb(EAR_IN, 0.85));
  ctx.beginPath();
  ctx.ellipse(hx, hy, hr * 1.04, hr * 0.96, 0, 0, TAU);
  const hg = ctx.createLinearGradient(0, hy - hr, 0, hy + hr);
  hg.addColorStop(0, rgb(FUR_D));
  hg.addColorStop(0.5, rgb(FUR));
  hg.addColorStop(1, rgb(FUR_L));
  ctx.fillStyle = hg;
  ctx.fill();
  const puff = o.cheek * (1 + 0.06 * Math.sin(o.chew * 2));
  ellipse(hx + hr * (0.38 - 0.12 * puff), hy + hr * 0.38, hr * (0.58 + 0.34 * puff), hr * (0.42 + 0.3 * puff), 0.1, rgb(CREAM));
  ellipse(hx + hr * 0.1, hy + hr * 0.36, hr * 0.2, hr * 0.13, 0, rgb(PINK, 0.5));
  ellipse(hx - hr * 0.2, hy - hr * 0.9, hr * 0.3, hr * 0.36, earRot, rgb(FUR));
  ellipse(hx - hr * 0.18, hy - hr * 0.88, hr * 0.17, hr * 0.23, earRot, rgb(EAR_IN));

  // eye
  const ex = hx + hr * 0.42;
  const ey = hy - hr * 0.12;
  const wide = o.eyes === 'wide';
  const er = hr * (wide ? 0.24 : 0.19);
  ctx.lineCap = 'round';
  ctx.strokeStyle = rgb(INK);
  ctx.lineWidth = Math.max(0.8, hr * 0.09);
  if (o.eyes === 'open' || wide || o.eyes === 'half') {
    ellipse(ex, ey, er, er * 1.08, 0, rgb(INK));
    ellipse(ex + er * 0.35, ey - er * 0.4, er * 0.38, er * 0.38, 0, 'rgba(255, 255, 255, 0.95)');
    if (wide) ellipse(ex - er * 0.35, ey + er * 0.4, er * 0.16, er * 0.16, 0, 'rgba(255, 255, 255, 0.8)');
    if (o.eyes === 'half') {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(ex, ey, er * 1.15, er * 1.2, 0, 0, TAU);
      ctx.clip();
      ctx.fillStyle = rgb(FUR);
      ctx.fillRect(ex - er * 1.3, ey - er * 1.4, er * 2.6, er * 1.35);
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(ex - er, ey - er * 0.05);
      ctx.lineTo(ex + er, ey - er * 0.05);
      ctx.stroke();
    }
  } else if (o.eyes === 'happy') {
    ctx.beginPath();
    ctx.arc(ex, ey + er * 0.5, er * 0.9, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  } else if (o.eyes === 'squint') {
    ctx.beginPath();
    ctx.moveTo(ex - er * 0.8, ey - er * 0.8);
    ctx.lineTo(ex + er * 0.6, ey);
    ctx.lineTo(ex - er * 0.8, ey + er * 0.8);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(ex, ey - er * 0.4, er * 0.85, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  }

  // nose, mouth, whiskers
  ellipse(hx + hr * 0.97, hy + hr * 0.12, hr * 0.11, hr * 0.09, 0, rgb(PINK_D));
  const mx = hx + hr * 0.84;
  const my = hy + hr * 0.4;
  if (P.mouth > 0.06) {
    ellipse(mx, my + hr * 0.06 * P.mouth, hr * 0.12 * (0.7 + P.mouth * 0.5), hr * 0.2 * P.mouth, 0, rgb([96, 32, 44]));
    ellipse(mx - hr * 0.02, my + hr * 0.14 * P.mouth, hr * 0.08 * P.mouth, hr * 0.06 * P.mouth, 0, rgb(PINK));
  } else {
    ctx.strokeStyle = rgb([130, 70, 60], 0.8);
    ctx.lineWidth = Math.max(0.6, hr * 0.06);
    ctx.beginPath();
    ctx.arc(mx - hr * 0.06, my - hr * 0.02, hr * 0.07, 0.2, Math.PI - 0.2);
    ctx.arc(mx + hr * 0.08, my - hr * 0.02, hr * 0.07, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = Math.max(0.5, hr * 0.035);
  ctx.beginPath();
  for (let i = -1; i <= 1; i++) {
    ctx.moveTo(hx + hr * 0.9, hy + hr * 0.24);
    ctx.lineTo(hx + hr * 1.55, hy + hr * (0.12 + i * 0.2));
  }
  ctx.stroke();

  // accessories on the head
  if (o.band > 0.02) {
    ctx.strokeStyle = rgb([255, 70, 96], o.band);
    ctx.lineWidth = hr * 0.24;
    ctx.beginPath();
    ctx.arc(hx, hy, hr * 0.86, -2.55, -0.5);
    ctx.stroke();
    ctx.strokeStyle = rgb([255, 255, 255], 0.7 * o.band);
    ctx.lineWidth = hr * 0.06;
    ctx.beginPath();
    ctx.arc(hx, hy, hr * 0.86, -2.55, -0.5);
    ctx.stroke();
    ctx.strokeStyle = rgb([255, 70, 96], o.band);
    ctx.lineWidth = hr * 0.12;
    const kx = hx + Math.cos(-2.55) * hr * 0.86;
    const ky = hy + Math.sin(-2.55) * hr * 0.86;
    ctx.beginPath();
    ctx.moveTo(kx, ky);
    ctx.lineTo(kx - hr * 0.45, ky + hr * 0.1 + Math.sin(o.t * 9) * hr * 0.08);
    ctx.moveTo(kx, ky);
    ctx.lineTo(kx - hr * 0.38, ky + hr * 0.35);
    ctx.stroke();
  }
  if (o.medal > 0.02) {
    const mxm = hx - hr * 0.05;
    const mym = hy + hr * 1.45;
    ctx.strokeStyle = rgb([80, 150, 255], o.medal);
    ctx.lineWidth = hr * 0.16;
    ctx.beginPath();
    ctx.moveTo(hx - hr * 0.55, hy + hr * 0.75);
    ctx.lineTo(mxm, mym);
    ctx.lineTo(hx + hr * 0.35, hy + hr * 0.85);
    ctx.stroke();
    const mg = ctx.createRadialGradient(mxm - hr * 0.08, mym - hr * 0.08, 0, mxm, mym, hr * 0.36);
    mg.addColorStop(0, rgb([255, 245, 180], o.medal));
    mg.addColorStop(1, rgb([230, 170, 40], o.medal));
    ellipse(mxm, mym, hr * 0.34, hr * 0.34, 0, mg);
  }

  // near arm, the dumbbell, then the near paw over it
  arm(pawNear, FUR);
  if (o.dumbbell > 0.02) {
    const [px, py] = pawNear;
    ctx.strokeStyle = rgb([150, 166, 190], o.dumbbell);
    ctx.lineWidth = u * 0.05;
    ctx.beginPath();
    ctx.moveTo(px - u * 0.24, py);
    ctx.lineTo(px + u * 0.24, py);
    ctx.stroke();
    ctx.fillStyle = rgb([58, 70, 96], o.dumbbell);
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.roundRect(px + s * u * 0.24 - u * 0.05, py - u * 0.12, u * 0.1, u * 0.24, u * 0.03);
      ctx.fill();
    }
  }
  ellipse(pawNear[0], pawNear[1] - u * 0.03, u * 0.085, u * 0.07, 0, rgb(PINK, shown));

  if (o.anger > 0.02) {
    const ax = hx - hr * 0.3;
    const ay = hy - hr * 1.35;
    ctx.strokeStyle = rgb([255, 80, 80], o.anger);
    ctx.lineWidth = Math.max(1, hr * 0.12);
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const cxA = ax + Math.cos(a) * hr * 0.3;
      const cyA = ay + Math.sin(a) * hr * 0.3;
      ctx.moveTo(cxA + Math.cos(a + 1.2) * hr * 0.18, cyA + Math.sin(a + 1.2) * hr * 0.18);
      ctx.quadraticCurveTo(ax, ay, cxA + Math.cos(a - 1.2) * hr * 0.18, cyA + Math.sin(a - 1.2) * hr * 0.18);
    }
    ctx.stroke();
  }
  return { hx, hy, hr };
}

function drawWheel(ctx, cx, cy, R, front) {
  const a = pet.props.wheel;
  if (a < 0.02) return;
  const x = cx + WHEEL.x * R;
  const y = cy + WHEEL.y * R;
  const r = WHEEL.r * R;
  ctx.lineCap = 'round';
  if (!front) {
    ctx.strokeStyle = rgb([150, 200, 230], 0.55 * a);
    ctx.lineWidth = R * 0.03;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - r * 0.55, cy + FLOOR * R + R * 0.01);
    ctx.moveTo(x, y);
    ctx.lineTo(x + r * 0.55, cy + FLOOR * R + R * 0.01);
    ctx.stroke();
    ctx.strokeStyle = rgb([200, 236, 255], 0.35 * a);
    ctx.lineWidth = R * 0.012;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const s = pet.wheelA + (i * TAU) / 6;
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(s) * r, y + Math.sin(s) * r);
    }
    ctx.stroke();
    ctx.strokeStyle = rgb([190, 234, 255], 0.45 * a);
    ctx.lineWidth = R * 0.028;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = rgb([220, 244, 255], 0.75 * a);
    for (let i = 0; i < 20; i++) {
      const s = pet.wheelA + (i * TAU) / 20;
      ctx.beginPath();
      ctx.arc(x + Math.cos(s) * r * 0.965, y + Math.sin(s) * r * 0.965, R * 0.011, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = rgb([120, 200, 240], a);
    ctx.beginPath();
    ctx.arc(x, y, R * 0.035, 0, TAU);
    ctx.fill();
  } else {
    ctx.strokeStyle = rgb([210, 242, 255], 0.55 * a);
    ctx.lineWidth = R * 0.03;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.0, Math.PI * 0.12, Math.PI * 0.88);
    ctx.stroke();
  }
}

function drawBottle(ctx, cx, cy, R) {
  const a = pet.props.bottle;
  if (a < 0.02) return;
  const x = cx + BOTTLE.x * R;
  const top = cy + BOTTLE.top * R;
  const bot = cy + BOTTLE.bottom * R;
  const w = R * 0.13;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.strokeStyle = 'rgba(190, 210, 230, 0.9)';
  ctx.lineWidth = R * 0.022;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, bot);
  ctx.lineTo(cx + BOTTLE.tipX * R, cy + BOTTLE.tipY * R);
  ctx.stroke();
  ctx.fillStyle = 'rgba(220, 235, 250, 0.95)';
  ctx.beginPath();
  ctx.arc(cx + BOTTLE.tipX * R, cy + BOTTLE.tipY * R, R * 0.018, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(x - w / 2, top, w, bot - top, w * 0.35);
  ctx.fillStyle = 'rgba(230, 248, 255, 0.18)';
  ctx.fill();
  ctx.save();
  ctx.clip();
  const wl = lerp(bot, top, pet.water);
  const wg = ctx.createLinearGradient(0, wl, 0, bot);
  wg.addColorStop(0, 'rgba(120, 230, 255, 0.85)');
  wg.addColorStop(1, 'rgba(30, 150, 230, 0.9)');
  ctx.fillStyle = wg;
  ctx.fillRect(x - w, wl, w * 2, bot - wl);
  ctx.restore();
  ctx.strokeStyle = 'rgba(230, 248, 255, 0.7)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#ff5a78';
  ctx.beginPath();
  ctx.roundRect(x - w * 0.42, top - R * 0.05, w * 0.84, R * 0.06, R * 0.015);
  ctx.fill();
  ctx.restore();
}

function drawBowl(ctx, cx, cy, R) {
  const a = pet.props.bowl;
  if (a < 0.02) return;
  const x = cx + BOWL_X * R;
  const y = cy + FLOOR * R;
  const w = R * 0.13;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = '#c99a5b';
  for (let i = 0; i < 9; i++) {
    ctx.beginPath();
    ctx.ellipse(x + (((i * 37) % 17) / 17 - 0.5) * w * 1.5, y - R * 0.075 - ((i * 13) % 5) * R * 0.006, R * 0.018, R * 0.011, (i % 3) - 1, 0, TAU);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(x - w, y - R * 0.07);
  ctx.quadraticCurveTo(x - w * 0.95, y, x - w * 0.5, y);
  ctx.lineTo(x + w * 0.5, y);
  ctx.quadraticCurveTo(x + w * 0.95, y, x + w, y - R * 0.07);
  ctx.closePath();
  const bg = ctx.createLinearGradient(0, y - R * 0.07, 0, y);
  bg.addColorStop(0, '#ff8a7a');
  bg.addColorStop(1, '#d9566b');
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.fillRect(x - w * 0.95, y - R * 0.072, w * 1.9, R * 0.012);
  ctx.restore();
}

function drawBed(ctx, cx, cy, R, front) {
  const a = pet.props.bed;
  if (a < 0.02) return;
  const x = cx + SPOT.bed * R;
  const y = cy + FLOOR * R;
  ctx.save();
  ctx.globalAlpha = a;
  if (!front) {
    ctx.beginPath();
    ctx.ellipse(x, y - R * 0.02, R * 0.3, R * 0.07, 0, 0, TAU);
    const g = ctx.createLinearGradient(0, y - R * 0.09, 0, y + R * 0.05);
    g.addColorStop(0, '#b9b0f5');
    g.addColorStop(1, '#6f63c9');
    ctx.fillStyle = g;
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(x - R * 0.26, y - R * 0.03);
    ctx.quadraticCurveTo(x - R * 0.24, y - R * 0.24, x - R * 0.02, y - R * 0.22);
    ctx.quadraticCurveTo(x + R * 0.06, y - R * 0.12, x + R * 0.04, y - R * 0.03);
    ctx.closePath();
    ctx.fillStyle = '#4d8fe8';
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(x - R * (0.2 - (i % 3) * 0.07), y - R * (0.07 + Math.floor(i / 3) * 0.07), R * 0.012, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawFx(ctx, cx, cy, R) {
  for (const p of pet.fx) {
    const x = cx + p.x * R;
    const y = cy + p.y * R;
    const a = clamp(p.life / p.max, 0, 1);
    if (p.k === 'z' || p.k === 'plus') {
      ctx.font = `700 ${Math.round(R * 0.1 * p.size)}px system-ui, sans-serif`;
      ctx.fillStyle = p.k === 'z' ? `rgba(210, 225, 255, ${a.toFixed(3)})` : `rgba(130, 255, 180, ${a.toFixed(3)})`;
      ctx.fillText(p.text, x, y);
    } else if (p.k === 'sweat') {
      ctx.fillStyle = `rgba(160, 235, 255, ${(0.9 * a).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(x, y, R * 0.012, R * 0.018, 0, 0, TAU);
      ctx.fill();
    } else if (p.k === 'crumb') {
      ctx.fillStyle = `rgba(214, 170, 110, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, R * 0.01, 0, TAU);
      ctx.fill();
    } else if (p.k === 'bub') {
      ctx.strokeStyle = `rgba(230, 250, 255, ${(0.8 * a).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, R * 0.013, 0, TAU);
      ctx.stroke();
    } else {
      ctx.globalCompositeOperation = 'lighter';
      const r = R * 0.035 * p.size;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(255, 236, 160, ${a.toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 190, 90, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
}

/** Everything inside the glass: night tint, props, the hamster and his particles. */
export function drawPetScene(ctx, cx, cy, R) {
  const night = pet.props.bed;
  if (night > 0.02) {
    ctx.fillStyle = `rgba(6, 10, 40, ${(0.35 * night).toFixed(3)})`;
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    ctx.fillStyle = `rgba(255, 244, 200, ${(0.9 * night).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(cx - R * 0.32, cy - R * 0.48, R * 0.09, 0, TAU);
    ctx.fill();
    ctx.fillStyle = `rgba(6, 14, 44, ${night.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(cx - R * 0.28, cy - R * 0.51, R * 0.08, 0, TAU);
    ctx.fill();
  }
  drawBottle(ctx, cx, cy, R);
  drawWheel(ctx, cx, cy, R, false);
  drawBed(ctx, cx, cy, R, false);
  drawBowl(ctx, cx, cy, R);

  const u = U * R;
  const k = pet.fat / 4;
  const gx = cx + pet.x * R;
  const gy = cy + (FLOOR + pet.lift) * R;
  ctx.fillStyle = 'rgba(40, 20, 10, 0.22)';
  ctx.beginPath();
  ctx.ellipse(gx, gy + 1, u * (0.62 + 0.25 * k) * (1 + pet.y * 2), u * 0.07, 0, 0, TAU);
  ctx.fill();

  const P = pet.pose;
  let eyes = 'open';
  if (pet.act === 'sleep') eyes = pet.peek > 0 ? 'half' : 'closed';
  else if (pet.act === 'sulk') eyes = 'closed';
  else if (pet.act === 'cheer' || pet.act === 'drink') eyes = 'happy';
  else if (pet.act === 'lift') eyes = P.pawUp > 0.7 ? 'squint' : 'open';
  else if (pet.act === 'lazy') eyes = 'half';
  if (pet.yawn > 0.2 && pet.act !== 'sleep') eyes = 'closed';
  if (pet.startle > 0.3 && pet.act !== 'sleep') eyes = 'wide';
  else if (pet.blink > 0 && (eyes === 'open' || eyes === 'half')) eyes = 'blink';

  const flip = Math.sign(pet.fs || 1) * Math.max(0.2, Math.abs(pet.fs));
  ctx.save();
  ctx.translate(gx, gy + pet.y * R);
  ctx.scale(flip, 1);
  ctx.rotate(P.lean);
  const head = drawHamster(ctx, u, k, P, {
    eyes,
    legPh: pet.legPh,
    squash: pet.squash,
    breathe: (P.curl > 0.5 ? 0.04 : 0.02) * Math.sin(pet.t * (P.curl > 0.5 ? 1.6 : 2.6)),
    cheek: pet.cheek,
    chew: pet.chew,
    band: pet.props.band,
    medal: pet.props.medal,
    dumbbell: pet.props.dumbbell,
    anger: pet.sulk > 0 ? Math.min(1, pet.sulk) : 0,
    t: pet.t,
  });
  ctx.restore();
  pet.head = { x: gx + flip * head.hx, y: gy + pet.y * R + head.hy - head.hr, r: head.hr };

  drawBed(ctx, cx, cy, R, true);
  if (Math.abs(pet.x - WHEEL.x) < 0.2) drawWheel(ctx, cx, cy, R, true);
  drawFx(ctx, cx, cy, R);
}

/** Speech bubble above his head; drawn outside the glass clip so it can overflow the sphere. */
export function drawPetBubble(ctx, w, R) {
  const s = pet.say;
  if (!s || !pet.head) return;
  const a = clamp(Math.min(s.life, s.max - s.life) * 5, 0, 1);
  const fs = Math.round(clamp(R * 0.12, 11, 15));
  ctx.font = `600 ${fs}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  const tw = ctx.measureText(s.text).width;
  const bw = tw + fs * 1.3;
  const bh = fs * 2;
  const ax = pet.head.x;
  const ay = pet.head.y - pet.head.r * 0.4;
  const bx = clamp(ax - bw * 0.5, 6, w - bw - 6);
  const by = Math.max(4, ay - bh - fs * 0.8);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.3)';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, bh / 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  const tx = clamp(ax, bx + bh * 0.5, bx + bw - bh * 0.5);
  ctx.beginPath();
  ctx.moveTo(tx - fs * 0.4, by + bh - 1);
  ctx.lineTo(tx + fs * 0.4, by + bh - 1);
  ctx.lineTo(tx, by + bh + fs * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1b2436';
  ctx.textBaseline = 'middle';
  ctx.fillText(s.text, bx + fs * 0.65, by + bh / 2 + 0.5);
  ctx.restore();
}

export function petHasBubble() {
  return !!pet.say;
}

export function clearPetBubble() {
  pet.say = null;
}
