/**
 * Home hero: a glass sphere filled with glowing liquid. The liquid level is today's progress,
 * so every workout minute, burned calorie and glass of water visibly raises it.
 */

const MIN_LEVEL = 0.05;
let shownLevel = MIN_LEVEL;
let shownPct = 0;
let current = null;

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) current?.resume();
});

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));
const levelFor = (p) => MIN_LEVEL + (1 - MIN_LEVEL) * clamp(p, 0, 1);

// Phone roll in radians, measured against gravity, so the liquid can stay level while the screen turns.
let deviceRoll = null;
let tiltAsked = false;
const MAX_TILT = 0.7;
function onOrientation(e) {
  if (e.gamma == null) return;
  const angle = screen.orientation?.angle ?? window.orientation ?? 0;
  if (angle === 0) deviceRoll = (e.gamma * Math.PI) / 180;
  else if (angle === 180 || angle === -180) deviceRoll = (-e.gamma * Math.PI) / 180;
  else deviceRoll = 0;
}
function listenTilt() {
  if (typeof DeviceOrientationEvent === 'undefined') return;
  addEventListener('deviceorientation', onOrientation);
}
listenTilt();
// iOS only delivers orientation after an explicit permission granted from a tap.
function askTiltPermission() {
  if (tiltAsked || typeof DeviceOrientationEvent?.requestPermission !== 'function') return;
  tiltAsked = true;
  DeviceOrientationEvent.requestPermission().catch(() => {});
}

/*
 * Koi living in the liquid. All positions are in sphere radii from the centre, so the fish keeps
 * its place, heading and mood when the home tab re-renders (for example after "+250 мл").
 */
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (c1, c2, t) => c1.map((v, i) => Math.round(lerp(v, c2[i], t)));
const rgba = (c, a) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${clamp(a, 0, 1).toFixed(3)})`;
const fish = { ready: false, x: 0, y: 0.5, f: 1, fs: 1, th: 0, v: 0, ph: 0, tx: 0, ty: 0.5, hover: 0, wait: 0, turnCd: 0, scare: 0, joy: 0, flop: 0, flopIn: 1, gasp: 1, party: 6, poke: null };
const fishFx = [];
const KOI = {
  back: [[118, 82, 84], [228, 62, 50]],
  body: [[152, 116, 112], [255, 118, 86]],
  belly: [[178, 162, 156], [255, 212, 184]],
  fin: [[176, 128, 124], [255, 128, 92]],
  patch: [[196, 190, 186], [255, 244, 232]],
};
const PATCHES = [
  { s: 0.4, dy: -0.25, rx: 0.13, ry: 0.6, rot: -0.25 },
  { s: 0.64, dy: 0.15, rx: 0.08, ry: 0.55, rot: 0.35 },
  { s: 0.27, dy: 0.55, rx: 0.08, ry: 0.35, rot: 0.2 },
  { s: 0.78, dy: -0.3, rx: 0.05, ry: 0.4, rot: -0.3 },
];

function koiSpec(streak) {
  const s = Math.min(10, Math.max(0, Math.floor(streak) || 0));
  return {
    L: 0.33 * (1 + 0.035 * s),
    fin: 1 + 0.06 * s,
    patches: 1 + Math.min(3, Math.floor(s / 2)),
    gold: s >= 7,
  };
}

function addFx(k, x, y, vx, vy, life, r) {
  if (fishFx.length > 40) fishFx.shift();
  fishFx.push({ k, x, y, vx, vy, life, max: life, r });
}

function updateFish(dt, env) {
  const { S, ri, L, H, m, full, inWater, top0, stranded } = env;
  const bottomY = Math.sqrt(Math.max(0, (ri - 0.03) ** 2 - (L * 0.62) ** 2)) - H * 0.95;
  const homeY = stranded ? bottomY : Math.max(top0, lerp(top0, bottomY, 0.5));
  if (!fish.ready) {
    Object.assign(fish, { ready: true, x: 0.12, y: homeY, tx: 0.12, ty: homeY, ph: Math.random() * 6 });
  }
  const pick = (side) => {
    for (let i = 0; i < 16; i++) {
      const x = side ? clamp(fish.x + side * (0.25 + Math.random() * 0.7), -0.85, 0.85) : (Math.random() * 2 - 1) * ri * 0.85;
      const top = S(x) + H * 1.3 + 0.02;
      const y = m < 0.35 && Math.random() < 0.6 ? top + 0.02 : lerp(top, ri, Math.random());
      if (!side && i < 12 && Math.abs(x - fish.x) < 0.15) continue;
      if (inWater(x, y)) { fish.tx = x; fish.ty = y; fish.wait = 2.5 + Math.random() * 3.5; return; }
    }
    fish.tx = 0; fish.ty = homeY; fish.wait = 1.5;
  };

  if (fish.poke) {
    const { x: px, y: py } = fish.poke;
    fish.poke = null;
    const side = fish.x >= px ? 1 : -1;
    fish.scare = Math.hypot(fish.x - px, fish.y - py) < 0.5 ? 1 : 0.6;
    if (stranded) {
      fish.flop = 1;
      fish.flopIn = 1.2 + Math.random();
      fish.f = side;
    } else {
      fish.f = side;
      fish.turnCd = 0.5;
      fish.hover = 0;
      pick(side);
      for (let i = 0; i < 4; i++) addFx('b', fish.x + (Math.random() - 0.5) * L * 0.4, fish.y, (Math.random() - 0.5) * 0.06, -0.2 - Math.random() * 0.15, 2.5, 0.012 + Math.random() * 0.016);
    }
  }
  fish.scare = Math.max(0, fish.scare - dt * 1.1);
  fish.joy = Math.max(0, fish.joy - dt * 0.45);
  fish.turnCd = Math.max(0, fish.turnCd - dt);

  if (stranded) {
    fish.flopIn -= dt;
    if (fish.flopIn <= 0) {
      fish.flop = 1;
      fish.flopIn = 1.3 + Math.random() * 1.9;
      if (Math.random() < 0.35) fish.f = -fish.f;
    }
    if (fish.flop > 0.97) {
      for (let i = 0; i < 3; i++) addFx('d', fish.x + (Math.random() - 0.5) * L * 0.6, fish.y - H, (Math.random() - 0.5) * 0.5, -0.5 - Math.random() * 0.4, 1.2, 0.008 + Math.random() * 0.008);
    }
    fish.flop = Math.max(0, fish.flop - dt * 2.2);
    const hop = Math.sin(fish.flop * Math.PI) * H * 1.3;
    fish.x = lerp(fish.x, clamp(fish.x, -0.12, 0.12), Math.min(1, dt * 2));
    fish.y = lerp(fish.y, bottomY - hop, Math.min(1, dt * 12));
    fish.th = -0.1 + 0.3 * Math.sin(fish.flop * Math.PI * 2) * fish.flop;
    fish.v = 0;
    fish.ph += dt * (1.5 + 20 * fish.flop);
  } else {
    if (full) {
      fish.party -= dt;
      if (fish.party <= 0) { fish.joy = 1; fish.party = 9 + Math.random() * 6; pick(fish.x > 0 ? -1 : 1); }
    }
    fish.wait -= dt;
    const dx = fish.tx - fish.x;
    const dy = fish.ty - fish.y;
    if (fish.hover > 0) {
      fish.hover -= dt;
      if (fish.hover <= 0) pick(0);
    } else if (Math.hypot(dx, dy) < 0.06 || fish.wait <= 0 || !inWater(fish.tx, fish.ty)) {
      fish.hover = (0.5 + Math.random() * 1.6) * (1.4 - m);
    }
    if (fish.turnCd <= 0 && Math.abs(dx) > 0.05 && Math.sign(dx) !== fish.f) { fish.f = Math.sign(dx); fish.turnCd = 0.9; }
    const want = fish.hover > 0 ? 0 : clamp(Math.atan2(dy, Math.max(0.05, Math.abs(dx))), -0.45, 0.45);
    fish.th = lerp(fish.th, want, Math.min(1, dt * 2.4));
    const cruise = (fish.hover > 0 ? 0.025 : 0.08 + 0.3 * m) * (1 + 2.4 * fish.scare) * (1 + 0.9 * fish.joy);
    fish.v = lerp(fish.v, cruise, Math.min(1, dt * (fish.scare > 0.5 ? 8 : 2.5)));
    fish.x += fish.v * fish.fs * Math.cos(fish.th) * dt;
    fish.y += fish.v * Math.sin(fish.th) * dt;
    if (!inWater(fish.x, fish.y)) {
      for (let i = 0; i < 14 && !inWater(fish.x, fish.y); i++) {
        fish.x = lerp(fish.x, 0, 0.12);
        fish.y = lerp(fish.y, homeY, 0.12);
      }
      fish.wait = Math.min(fish.wait, 0.2);
    }
    fish.ph += dt * (3 + fish.v * 16 + fish.scare * 8);
    if (m < 0.35 && fish.y - (S(fish.x) + H * 1.3) < 0.08) {
      fish.gasp -= dt;
      if (fish.gasp <= 0) {
        fish.gasp = 1 + Math.random() * 1.4;
        addFx('b', fish.x + fish.f * L * 0.45, fish.y - H * 0.2, 0, -0.18, 1.5, 0.012);
      }
    }
    if (fish.joy > 0.2 && Math.random() < dt * 14) {
      addFx('s', fish.x - fish.f * L * (0.3 + Math.random() * 0.4), fish.y + (Math.random() - 0.5) * H * 2, 0, -0.03, 0.9, 0.02 + Math.random() * 0.02);
    }
  }
  fish.fs = lerp(fish.fs, fish.f, Math.min(1, dt * 5));

  for (let i = fishFx.length - 1; i >= 0; i--) {
    const p = fishFx[i];
    p.life -= dt;
    if (p.k === 'd') p.vy += 2.4 * dt;
    if (p.k === 'b') p.vx = Math.sin(p.life * 6) * 0.03;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const gone = p.life <= 0 || (p.k === 'b' && p.y < S(p.x) + 0.01) || (p.k === 'd' && p.vy > 0 && p.y > S(p.x));
    if (gone) fishFx.splice(i, 1);
  }
}

function drawFishFx(ctx, cx, cy, R) {
  for (const p of fishFx) {
    const x = cx + p.x * R;
    const y = cy + p.y * R;
    const r = Math.max(1, p.r * R);
    const a = clamp(p.life / p.max, 0, 1);
    if (p.k === 'b') {
      ctx.strokeStyle = `rgba(225, 250, 255, ${(0.6 * a + 0.2).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 6.2832);
      ctx.stroke();
    } else if (p.k === 'd') {
      ctx.fillStyle = `rgba(170, 240, 255, ${(0.85 * a).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 6.2832);
      ctx.fill();
    } else {
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
      g.addColorStop(0, `rgba(255, 236, 170, ${(0.9 * a).toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 180, 120, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
}

/** Side-view koi in local space: head towards +x, origin mid-body; L and H are body length and half-height in px. */
function drawKoi(ctx, { L, H, ph, bendA, m, fin, patches, gold, glow, dpr }) {
  const xAt = (s) => L * (0.45 - s);
  const bend = (s) => bendA * s * s * Math.sin(ph - s * 2.4);
  const prof = (s) => (s < 0.12 ? 0.42 + 0.58 * Math.sin((s / 0.12) * Math.PI / 2) : 0.17 + 0.83 * Math.cos(Math.min(1, (s - 0.12) / 0.74) * Math.PI / 2) ** 1.15);
  const up = (s) => bend(s) - H * prof(s);
  const lo = (s) => bend(s) + H * prof(s) * 0.9;
  const finCol = mix(...KOI.fin, m);
  const finA = 0.55 + 0.3 * m;
  const shine = (on) => {
    ctx.shadowColor = on ? rgba([255, 112, 80], (0.35 + 0.55 * m) * Math.min(1.4, glow)) : 'transparent';
    ctx.shadowBlur = on ? H * (0.6 + 1.6 * m) * glow * dpr : 0;
  };
  const edge = `rgba(255, 226, 206, ${(0.12 + 0.3 * m).toFixed(3)})`;

  ctx.globalCompositeOperation = 'lighter';
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, L * 1.2);
  halo.addColorStop(0, rgba([255, 120, 90], (0.1 + 0.22 * m) * glow));
  halo.addColorStop(1, 'rgba(255, 120, 90, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(-L * 1.2, -L * 1.2, L * 2.4, L * 2.4);
  ctx.globalCompositeOperation = 'source-over';

  const sideFin = (s, alpha, flap, size) => {
    const bx = xAt(s);
    const by = lo(s) - H * 0.25;
    const len = H * 1.55 * fin * size;
    const a = 2.3 + 0.32 * flap;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const wd = len * 0.34;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx + ca * len * 0.55 - sa * wd, by + sa * len * 0.55 + ca * wd, bx + ca * len, by + sa * len);
    ctx.quadraticCurveTo(bx + ca * len * 0.4 + sa * wd * 0.35, by + sa * len * 0.4 - ca * wd * 0.35, bx, by);
    ctx.fillStyle = rgba(finCol, alpha);
    ctx.fill();
  };

  sideFin(0.3, finA * 0.55, Math.sin(ph * 0.6 + 1.4), 0.85);

  // Tail: two long lobes that flutter and foreshorten as the tail swings.
  const x0 = xAt(0.86);
  const y0 = bend(0.86);
  const hb = H * 0.17;
  const Lt = L * 0.55 * fin;
  const spread = 0.62 + 0.22 * Math.sin(ph);
  const len = 0.84 + 0.16 * Math.cos(ph);
  const w1 = H * 0.35 * Math.sin(ph * 0.9 - 1);
  const w2 = H * 0.4 * Math.sin(ph * 0.9 - 1.9);
  const w3 = H * 0.45 * Math.sin(ph * 0.9 - 2.5);
  const tipU = [x0 - Lt * len, y0 - Lt * spread * 0.62 + w2];
  const notch = [x0 - Lt * len * 0.5, y0 + w1 * 0.6];
  const tipL = [x0 - Lt * len * 0.94, y0 + Lt * spread * 0.56 + w3];
  ctx.beginPath();
  ctx.moveTo(x0 + H * 0.1, y0 - hb);
  ctx.quadraticCurveTo(x0 - Lt * 0.35, y0 - hb - Lt * 0.12 + w1 * 0.5, tipU[0], tipU[1]);
  ctx.quadraticCurveTo(x0 - Lt * len * 0.72, y0 - Lt * 0.1 + w1, notch[0], notch[1]);
  ctx.quadraticCurveTo(x0 - Lt * len * 0.72, y0 + Lt * 0.1 + w1, tipL[0], tipL[1]);
  ctx.quadraticCurveTo(x0 - Lt * 0.35, y0 + hb + Lt * 0.12 + w1 * 0.5, x0 + H * 0.1, y0 + hb);
  ctx.closePath();
  const tg = ctx.createLinearGradient(x0, 0, x0 - Lt, 0);
  tg.addColorStop(0, rgba(finCol, finA + 0.2));
  tg.addColorStop(1, rgba(finCol, finA * 0.3));
  ctx.fillStyle = tg;
  shine(true);
  ctx.fill();
  shine(false);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.beginPath();
  for (const tip of [tipU, notch, tipL]) {
    ctx.moveTo(x0, y0);
    ctx.lineTo(lerp(x0, tip[0], 0.8), lerp(y0, tip[1], 0.8));
  }
  ctx.strokeStyle = rgba([255, 214, 196], 0.12 + 0.12 * m);
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // Dorsal fin trailing along the back
  const dh = H * 0.8 * fin;
  const rip = H * 0.18 * Math.sin(ph * 0.7 - 1);
  ctx.beginPath();
  ctx.moveTo(xAt(0.2), up(0.2) + H * 0.1);
  ctx.quadraticCurveTo(xAt(0.3), up(0.3) - dh * 1.05, xAt(0.55) + rip, up(0.5) - dh * 0.85 + rip);
  ctx.quadraticCurveTo(xAt(0.62), up(0.62) - dh * 0.25, xAt(0.72), up(0.72) + H * 0.06);
  ctx.closePath();
  ctx.fillStyle = rgba(finCol, finA);
  shine(true);
  ctx.fill();
  shine(false);
  ctx.strokeStyle = edge;
  ctx.stroke();

  // Body
  ctx.beginPath();
  const N = 14;
  ctx.moveTo(xAt(0), up(0));
  for (let i = 1; i <= N; i++) ctx.lineTo(xAt((0.86 * i) / N), up((0.86 * i) / N));
  for (let i = N; i >= 0; i--) ctx.lineTo(xAt((0.86 * i) / N), lo((0.86 * i) / N));
  ctx.quadraticCurveTo(xAt(0) + H * 0.55, bend(0) + H * 0.05, xAt(0), up(0));
  ctx.closePath();
  const bg = ctx.createLinearGradient(0, -H, 0, H);
  bg.addColorStop(0, rgba(mix(...KOI.back, m), 1));
  bg.addColorStop(0.45, rgba(mix(...KOI.body, m), 1));
  bg.addColorStop(0.85, rgba(mix(...KOI.belly, m), 1));
  ctx.fillStyle = bg;
  shine(true);
  ctx.fill();
  shine(false);
  ctx.save();
  ctx.clip();
  const patchCol = mix(...KOI.patch, m);
  for (const p of PATCHES.slice(0, patches)) {
    ctx.fillStyle = rgba(patchCol, 0.9);
    ctx.beginPath();
    ctx.ellipse(xAt(p.s), bend(p.s) + H * p.dy, L * p.rx, H * p.ry, p.rot, 0, 6.2832);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'lighter';
  const sheen = ctx.createLinearGradient(0, -H, 0, H * 0.4);
  sheen.addColorStop(0, rgba(gold ? [255, 214, 120] : [255, 220, 200], (gold ? 0.45 : 0.18) * (0.4 + 0.6 * m)));
  sheen.addColorStop(1, 'rgba(255, 220, 200, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(-L, -H * 1.5, L * 2, H * 2);
  ctx.globalCompositeOperation = 'source-over';
  ctx.restore();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 0.8;
  ctx.stroke();

  sideFin(0.55, finA * 0.85, Math.sin(ph * 0.6 + 0.4), 0.5);
  sideFin(0.27, finA, Math.sin(ph * 0.6), 1);

  // Gill, eye and barbels
  ctx.strokeStyle = rgba([120, 34, 34], 0.25);
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(xAt(0.17), up(0.17) + H * 0.35);
  ctx.quadraticCurveTo(xAt(0.2), bend(0.17), xAt(0.17), lo(0.17) - H * 0.3);
  ctx.stroke();
  const er = Math.max(1.1, H * 0.16);
  const ex = xAt(0.075);
  const ey = bend(0.075) - H * 0.2;
  ctx.fillStyle = '#141a2c';
  ctx.beginPath();
  ctx.arc(ex, ey, er, 0, 6.2832);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(ex + er * 0.3, ey - er * 0.3, er * 0.38, 0, 6.2832);
  ctx.fill();
  ctx.strokeStyle = rgba([255, 214, 196], 0.55);
  ctx.lineWidth = Math.max(0.6, H * 0.07);
  ctx.beginPath();
  ctx.moveTo(xAt(0.02), bend(0.02) + H * 0.28);
  ctx.quadraticCurveTo(xAt(-0.02), bend(0) + H * 0.7, xAt(0.05) + H * 0.1 * Math.sin(ph * 0.8), bend(0) + H * 0.9);
  ctx.stroke();
}

export function mountHeroOrb(root, progress, opts = {}) {
  current?.stop();
  current = null;
  if (!root) return;
  const canvas = root.querySelector('.hero-fx');
  const orb = root.querySelector('.hero-orb');
  const num = root.querySelector('.hero-pct-num');
  const ctx = canvas?.getContext?.('2d');
  if (!ctx || !orb) return;

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const target = levelFor(progress);
  const koi = koiSpec(opts.streak);
  const targetPct = Math.round(clamp(progress, 0, 1) * 100);
  const fromLevel = reduce ? target : shownLevel;
  const fromPct = reduce ? targetPct : shownPct;
  if (num) num.textContent = String(fromPct);
  const t0 = performance.now();
  const FILL_MS = 1900;
  let w = 0;
  let h = 0;
  let dpr = 1;
  let raf = 0;
  let visible = true;
  let lastT = t0;
  let prevLevel = fromLevel;
  let slosh = 0;
  let tilt = 0;
  let tiltVel = 0;
  let pointerTilt = 0;
  const dust = [];
  const bubbles = [];

  const resize = () => {
    const r = canvas.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    w = r.width;
    h = r.height;
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    const want = w < 600 ? 40 : 80;
    while (dust.length < want) {
      dust.push({ x: Math.random() * w, y: Math.random() * h, r: 0.4 + Math.random() * 1.2, vy: -(3 + Math.random() * 9), vx: (Math.random() - 0.5) * 4, ph: Math.random() * 6.28 });
    }
    dust.length = want;
    if (reduce) draw(performance.now());
  };

  function spawnBubble(R, fresh) {
    return {
      u: (Math.random() - 0.5) * 1.5,
      y: fresh ? Math.random() : 0,
      r: R * (0.012 + Math.random() * 0.03),
      v: 0.1 + Math.random() * 0.16,
      ph: Math.random() * 6.28,
    };
  }

  function draw(now) {
    const t = now / 1000;
    const k = easeOutExpo(clamp((now - t0) / FILL_MS, 0, 1));
    const level = fromLevel + (target - fromLevel) * k;
    const dt = Math.min(0.05, (now - lastT) / 1000) || 0.016;
    lastT = now;
    slosh = Math.max(slosh * 0.985, Math.min(0.09, (Math.abs(level - prevLevel) / dt) * 0.05));
    prevLevel = level;
    if (!reduce) {
      const want = clamp(deviceRoll ?? pointerTilt, -MAX_TILT, MAX_TILT);
      tiltVel += (55 * (want - tilt) - 7 * tiltVel) * dt;
      tilt += tiltVel * dt;
      slosh = Math.max(slosh, Math.min(0.07, Math.abs(tiltVel) * 0.03));
    }
    shownLevel = level;
    const pct = Math.round(fromPct + (targetPct - fromPct) * k);
    if (num && pct !== shownPct) num.textContent = String(pct);
    shownPct = pct;

    const cr = canvas.getBoundingClientRect();
    const or = orb.getBoundingClientRect();
    const R = or.width / 2;
    if (R < 8 || w < 1) return;
    const cx = or.left - cr.left + R;
    const cy = or.top - cr.top + R;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'lighter';
    for (const p of dust) {
      if (!reduce) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y < -4) { p.y = h + 4; p.x = Math.random() * w; }
        if (p.x < -4) p.x = w + 4;
        if (p.x > w + 4) p.x = -4;
      }
      const a = 0.16 + 0.3 * (0.5 + 0.5 * Math.sin(t * 1.4 + p.ph));
      ctx.fillStyle = `rgba(150, 232, 255, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, 6.2832);
      ctx.fill();
    }
    const halo = ctx.createRadialGradient(cx, cy, R * 0.5, cx, cy, R * 1.6);
    halo.addColorStop(0, `rgba(0, 170, 235, ${(0.16 + 0.16 * level).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(0, 170, 235, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(cx - R * 1.7, cy - R * 1.7, R * 3.4, R * 3.4);
    ctx.globalCompositeOperation = 'source-over';

    // Glass body behind the liquid
    const body = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.1, cx, cy, R);
    body.addColorStop(0, 'rgba(255, 255, 255, 0.07)');
    body.addColorStop(0.72, 'rgba(120, 220, 255, 0.04)');
    body.addColorStop(1, 'rgba(150, 230, 255, 0.16)');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, 6.2832);
    ctx.fill();

    // Liquid
    const Ri = R * 0.955;
    const surf = cy + Ri - 2 * Ri * level;
    const A = R * (0.03 + slosh);
    const kx = 2.4 / R;
    const slope = Math.tan(tilt);
    const surfAt = (x) => surf - slope * (x - cx);
    const floor = cy + Ri + 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, Ri, 0, 6.2832);
    ctx.clip();
    const wave = (phase, speed, amp, mul) => {
      ctx.beginPath();
      ctx.moveTo(cx - Ri, cy + Ri);
      for (let x = cx - Ri; x <= cx + Ri + 1; x += 4) {
        const y = surfAt(x) + amp * Math.sin((x - cx) * kx * mul + t * speed + phase) + amp * 0.35 * Math.sin((x - cx) * kx * 2.3 - t * speed * 1.4);
        ctx.lineTo(x, Math.min(floor, y));
      }
      ctx.lineTo(cx + Ri, cy + Ri);
      ctx.closePath();
    };
    wave(1.7, 1.2, A * 1.1, 0.9);
    ctx.fillStyle = 'rgba(0, 120, 200, 0.55)';
    ctx.fill();
    wave(0, -1.7, A, 1.2);
    const liq = ctx.createLinearGradient(0, Math.min(surfAt(cx - Ri), surfAt(cx + Ri)) - A, 0, cy + Ri);
    liq.addColorStop(0, 'rgba(120, 242, 255, 0.95)');
    liq.addColorStop(0.35, 'rgba(20, 190, 245, 0.85)');
    liq.addColorStop(1, 'rgba(0, 70, 160, 0.92)');
    ctx.fillStyle = liq;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    const deep = ctx.createRadialGradient(cx, cy + Ri * 0.7, 0, cx, cy + Ri * 0.7, Ri);
    deep.addColorStop(0, 'rgba(60, 220, 255, 0.35)');
    deep.addColorStop(1, 'rgba(60, 220, 255, 0)');
    ctx.fillStyle = deep;
    ctx.fillRect(cx - Ri, cy - Ri, Ri * 2, Ri * 2);
    while (bubbles.length < 16) bubbles.push(spawnBubble(R, true));
    for (const b of bubbles) {
      if (!reduce) b.y += b.v * dt;
      const bx = cx + b.u * Ri * 0.6 + Math.sin(t * 2 + b.ph) * R * 0.02;
      const by = cy + Ri - b.y * (cy + Ri - surfAt(bx));
      if (by - b.r < surfAt(bx) + A) { Object.assign(b, spawnBubble(R, false)); continue; }
      ctx.strokeStyle = 'rgba(220, 250, 255, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(bx, by, b.r, 0, 6.2832);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.beginPath();
      ctx.arc(bx - b.r * 0.35, by - b.r * 0.35, b.r * 0.28, 0, 6.2832);
      ctx.fill();
    }
    ctx.restore();
    // Koi swims in the liquid, below the meniscus so the surface line stays in front of her.
    {
      const L = koi.L;
      const H = L * 0.2;
      const S = (x) => (surfAt(cx + x * R) - cy) / R;
      const ri = Ri / R;
      const inWater = (x, y) => y >= S(x) + H * 1.3 + 0.02 && (Math.abs(x) + L * 0.62) ** 2 + (Math.abs(y) + H) ** 2 <= (ri - 0.03) ** 2;
      const top0 = S(0) + H * 1.3 + 0.02;
      const env = { S, ri, L, H, inWater, top0, m: clamp((level - 0.1) / 0.55, 0, 1), full: level >= 0.999, stranded: !inWater(0, Math.max(top0, 0)) };
      if (!reduce) updateFish(dt, env);
      else if (!fish.ready) updateFish(0, env);
      drawFishFx(ctx, cx, cy, R);
      const flip = Math.sign(fish.fs || 1) * Math.max(0.12, Math.abs(fish.fs));
      ctx.save();
      ctx.translate(cx + fish.x * R, cy + fish.y * R);
      ctx.scale(flip, 1);
      ctx.rotate(fish.th);
      const v = clamp(fish.v / 0.3, 0, 1);
      drawKoi(ctx, {
        L: L * R,
        H: H * R,
        ph: fish.ph,
        bendA: H * R * (env.stranded ? 0.25 + 0.9 * fish.flop : 0.18 + 0.25 * v + 0.3 * fish.scare),
        m: env.m,
        fin: koi.fin,
        patches: koi.patches,
        gold: koi.gold,
        glow: 1 + fish.joy,
        dpr,
      });
      ctx.restore();
    }
    // bright meniscus along the surface    ctx.beginPath();
    for (let x = cx - Ri; x <= cx + Ri + 1; x += 4) {
      const y = Math.min(floor, surfAt(x) + A * Math.sin((x - cx) * kx * 1.2 - t * 1.7) + A * 0.35 * Math.sin((x - cx) * kx * 2.3 + t * 2.38));
      if (x === cx - Ri) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(225, 252, 255, 0.9)';
    ctx.lineWidth = 1.6;
    ctx.shadowColor = 'rgba(120, 240, 255, 0.9)';
    ctx.shadowBlur = 10;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.restore();

    // Glass front: rim, caustic and highlights
    const rim = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
    rim.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    rim.addColorStop(0.45, 'rgba(180, 235, 255, 0.18)');
    rim.addColorStop(1, 'rgba(90, 225, 255, 0.6)');
    ctx.strokeStyle = rim;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, R - 0.8, 0, 6.2832);
    ctx.stroke();
    // Fresnel: glass looks thicker and brighter towards the edge
    const fres = ctx.createRadialGradient(cx, cy, R * 0.78, cx, cy, R);
    fres.addColorStop(0, 'rgba(160, 235, 255, 0)');
    fres.addColorStop(1, 'rgba(160, 235, 255, 0.2)');
    ctx.fillStyle = fres;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, 6.2832);
    ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    // light from the liquid scattered along the lower rim
    const low = ctx.createLinearGradient(0, cy, 0, cy + R);
    low.addColorStop(0, 'rgba(90, 235, 255, 0)');
    low.addColorStop(1, 'rgba(90, 235, 255, 0.5)');
    ctx.strokeStyle = low;
    ctx.lineWidth = R * 0.02;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.975, Math.PI * 0.08, Math.PI * 0.92);
    ctx.stroke();
    // window-light crescent, top left
    const arcA = Math.PI * 1.08;
    const arcB = Math.PI * 1.42;
    const sx = (a) => cx + Math.cos(a) * R * 0.84;
    const sy = (a) => cy + Math.sin(a) * R * 0.84;
    const crest = ctx.createLinearGradient(sx(arcA), sy(arcA), sx(arcB), sy(arcB));
    crest.addColorStop(0, 'rgba(255, 255, 255, 0)');
    crest.addColorStop(0.55, 'rgba(255, 255, 255, 0.62)');
    crest.addColorStop(1, 'rgba(255, 255, 255, 0.05)');
    ctx.strokeStyle = crest;
    ctx.lineWidth = R * 0.055;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.84, arcA, arcB);
    ctx.stroke();
    const glint = ctx.createRadialGradient(cx + R * 0.5, cy - R * 0.55, 0, cx + R * 0.5, cy - R * 0.55, R * 0.08);
    glint.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
    glint.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = glint;
    ctx.fillRect(cx + R * 0.36, cy - R * 0.69, R * 0.28, R * 0.28);
    ctx.globalCompositeOperation = 'source-over';
  }

  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  if (reduce) {
    if (num) num.textContent = String(targetPct);
    shownLevel = target;
    shownPct = targetPct;
    current = { stop: () => ro.disconnect(), resume: () => {} };
    return;
  }
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
  });
  io.observe(root);
  if (fish.ready && target > fromLevel + 0.004) {
    fish.joy = 1;
    fish.party = 9;
    fish.flop = 1;
  }
  const onTap = (e) => {
    askTiltPermission();
    const o = orb.getBoundingClientRect();
    const r = o.width / 2;
    if (r < 8) return;
    const x = (e.clientX - o.left - r) / r;
    const y = (e.clientY - o.top - r) / r;
    if (x * x + y * y <= 1) fish.poke = { x, y };
  };
  const onMove = (e) => {
    if (e.pointerType !== 'mouse') return;
    const r = root.getBoundingClientRect();
    const o = orb.getBoundingClientRect();
    pointerTilt = clamp((e.clientX - (o.left + o.width / 2)) / r.width, -0.5, 0.5) * 0.5;
  };
  const onLeave = () => { pointerTilt = 0; };
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerleave', onLeave);
  root.addEventListener('pointerdown', onTap);

  function frame(now) {
    raf = 0;
    if (!root.isConnected) { stop(); return; }
    if (!visible || document.hidden) return;
    draw(now);
    raf = requestAnimationFrame(frame);
  }
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    ro.disconnect();
    io.disconnect();
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerleave', onLeave);
    root.removeEventListener('pointerdown', onTap);
    if (current?.stop === stop) current = null;
  };
  current = {
    stop,
    resume: () => {
      if (root.isConnected && !raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
    },
  };
  raf = requestAnimationFrame(frame);
}
