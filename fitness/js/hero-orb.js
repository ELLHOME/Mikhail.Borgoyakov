/**
 * Home hero: a glass sphere that is the hamster's home. A soft light rising from the floor shows
 * today's progress; the hamster inside reacts to the day (see hamster.js).
 */
import { FLOOR, configurePet, pokePet, updatePet, drawPetScene, drawPetBubble, petHasBubble, clearPetBubble } from './hamster.js?v=20261124-47';

let shownLevel = 0;
let shownPct = 0;
let current = null;

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) current?.resume();
});

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - 2 ** (-10 * t));

// Wood-shavings bedding: fixed flecks so the floor does not shimmer between frames.
const FLECKS = Array.from({ length: 46 }, (_, i) => ({
  u: ((i * 73) % 97) / 97 * 2 - 1,
  v: ((i * 41) % 53) / 53,
  a: ((i * 29) % 31) / 31 * Math.PI,
  l: 0.02 + ((i * 17) % 11) / 11 * 0.03,
  c: i % 3,
}));

export function mountHeroOrb(root, progress, opts = {}) {
  current?.stop();
  current = null;
  if (!root) return;
  const canvas = root.querySelector('.hero-fx');
  const orb = root.querySelector('.hero-orb');
  const num = root.querySelector('.hero-pct-num');
  const ctx = canvas?.getContext?.('2d');
  if (!ctx || !orb) return;

  configurePet(opts.pet);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const target = clamp(progress, 0, 1);
  const targetPct = Math.round(target * 100);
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
  const dust = [];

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

  function draw(now) {
    const t = now / 1000;
    const k = easeOutExpo(clamp((now - t0) / FILL_MS, 0, 1));
    const level = fromLevel + (target - fromLevel) * k;
    const dt = Math.min(0.05, (now - lastT) / 1000) || 0.016;
    lastT = now;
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
    updatePet(reduce ? 0 : dt, reduce);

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
    halo.addColorStop(0, `rgba(0, 170, 235, ${(0.14 + 0.18 * level).toFixed(3)})`);
    halo.addColorStop(1, 'rgba(0, 170, 235, 0)');
    ctx.fillStyle = halo;
    ctx.fillRect(cx - R * 1.7, cy - R * 1.7, R * 3.4, R * 3.4);
    ctx.globalCompositeOperation = 'source-over';

    // Glass body
    const body = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.1, cx, cy, R);
    body.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
    body.addColorStop(0.72, 'rgba(120, 220, 255, 0.05)');
    body.addColorStop(1, 'rgba(150, 230, 255, 0.18)');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, 6.2832);
    ctx.fill();

    const Ri = R * 0.955;
    const floorY = cy + FLOOR * R;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, Ri, 0, 6.2832);
    ctx.clip();

    // Bedding
    const fg = ctx.createLinearGradient(0, floorY, 0, cy + Ri);
    fg.addColorStop(0, 'rgba(236, 206, 156, 0.95)');
    fg.addColorStop(1, 'rgba(176, 134, 90, 0.95)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.moveTo(cx - Ri, floorY + R * 0.02);
    for (let i = 0; i <= 16; i++) {
      const x = cx - Ri + (i / 16) * Ri * 2;
      ctx.lineTo(x, floorY + R * 0.012 * Math.sin(i * 2.7));
    }
    ctx.lineTo(cx + Ri, cy + Ri);
    ctx.lineTo(cx - Ri, cy + Ri);
    ctx.closePath();
    ctx.fill();
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1, R * 0.012);
    for (const f of FLECKS) {
      const fx = cx + f.u * Ri * 0.85;
      const fy = floorY + R * 0.03 + f.v * (cy + Ri - floorY - R * 0.03);
      ctx.strokeStyle = ['rgba(255, 236, 200, 0.7)', 'rgba(170, 120, 70, 0.55)', 'rgba(220, 180, 120, 0.7)'][f.c];
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + Math.cos(f.a) * f.l * R, fy + Math.sin(f.a) * f.l * R * 0.4);
      ctx.stroke();
    }

    drawPetScene(ctx, cx, cy, R);
    ctx.restore();

    // Day progress: a glowing band climbing the rim from the bottom on both sides
    if (level > 0.002) {
      const span = Math.PI * level;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(70, 220, 255, 0.95)';
      ctx.shadowColor = 'rgba(70, 220, 255, 0.9)';
      ctx.shadowBlur = 14;
      ctx.lineWidth = Math.max(3, R * 0.035);
      ctx.beginPath();
      ctx.arc(cx, cy, R - Math.max(1.5, R * 0.018), Math.PI / 2 - span, Math.PI / 2 + span);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(230, 252, 255, 0.85)';
      ctx.lineWidth = Math.max(1, R * 0.009);
      ctx.stroke();
    }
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
    const fres = ctx.createRadialGradient(cx, cy, R * 0.78, cx, cy, R);
    fres.addColorStop(0, 'rgba(160, 235, 255, 0)');
    fres.addColorStop(1, 'rgba(160, 235, 255, 0.2)');
    ctx.fillStyle = fres;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, 6.2832);
    ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    const low = ctx.createLinearGradient(0, cy, 0, cy + R);
    low.addColorStop(0, 'rgba(90, 235, 255, 0)');
    low.addColorStop(1, 'rgba(90, 235, 255, 0.4)');
    ctx.strokeStyle = low;
    ctx.lineWidth = R * 0.02;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.975, Math.PI * 0.08, Math.PI * 0.92);
    ctx.stroke();
    const arcA = Math.PI * 1.08;
    const arcB = Math.PI * 1.42;
    const sx = (a) => cx + Math.cos(a) * R * 0.84;
    const sy = (a) => cy + Math.sin(a) * R * 0.84;
    const crest = ctx.createLinearGradient(sx(arcA), sy(arcA), sx(arcB), sy(arcB));
    crest.addColorStop(0, 'rgba(255, 255, 255, 0)');
    crest.addColorStop(0.55, 'rgba(255, 255, 255, 0.55)');
    crest.addColorStop(1, 'rgba(255, 255, 255, 0.05)');
    ctx.strokeStyle = crest;
    ctx.lineWidth = R * 0.05;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.84, arcA, arcB);
    ctx.stroke();
    const glint = ctx.createRadialGradient(cx + R * 0.5, cy - R * 0.55, 0, cx + R * 0.5, cy - R * 0.55, R * 0.08);
    glint.addColorStop(0, 'rgba(255, 255, 255, 0.5)');
    glint.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = glint;
    ctx.fillRect(cx + R * 0.36, cy - R * 0.69, R * 0.28, R * 0.28);
    ctx.globalCompositeOperation = 'source-over';

    drawPetBubble(ctx, w, R);
  }

  let bubbleTimer = 0;
  const onTap = (e) => {
    const o = orb.getBoundingClientRect();
    const r = o.width / 2;
    if (r < 8) return;
    const x = (e.clientX - o.left - r) / r;
    const y = (e.clientY - o.top - r) / r;
    if (x * x + y * y > 1) return;
    pokePet();
    if (reduce) {
      draw(performance.now());
      clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(() => { clearPetBubble(); if (root.isConnected) draw(performance.now()); }, 2400);
    }
  };

  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  root.addEventListener('pointerdown', onTap);
  if (reduce) {
    if (num) num.textContent = String(targetPct);
    shownLevel = target;
    shownPct = targetPct;
    current = {
      stop: () => {
        ro.disconnect();
        clearTimeout(bubbleTimer);
        root.removeEventListener('pointerdown', onTap);
        if (petHasBubble()) clearPetBubble();
      },
      resume: () => {},
    };
    return;
  }
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible && !raf) { lastT = performance.now(); raf = requestAnimationFrame(frame); }
  });
  io.observe(root);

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
