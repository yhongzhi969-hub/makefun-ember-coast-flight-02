// Ember Coast — Beacon Run: chase-view canvas renderer.
//
// The camera sits behind and slightly above the monoplane, looking down
// the coast. World points are projected with a simple pinhole model:
// screen position spreads from the horizon by a perspective factor that
// shrinks with distance ahead. The whole world layer rolls gently
// against the bank so a turn feels like a turn, while the HUD stays put.

import { PALETTE, PLANE, MISSION, CONTROLS_TEXT } from './config.js';
import { fieldColor, ridgeHeight, groundFeatures, clouds } from './world.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

function hash01(a, b) {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
  return v - Math.floor(v);
}

function horizonY(f, H) {
  // Climbing tips the nose up, so the horizon sinks in the frame.
  return H * 0.4 - f.pitch * H * 0.36;
}

/**
 * Project a world point (x across, alt up, dist along the course)
 * into screen space. Returns { x, y, scale, depth } where scale is
 * the perspective factor (1 at the plane, →0 at the horizon).
 */
export function project(f, W, H, wx, walt, wdist) {
  const depth = wdist - f.dist;
  const effective = Math.max(depth, -260);
  const scale = 520 / (520 + Math.max(effective, 0) + Math.min(effective, 0) * 0.55);
  return {
    x: W / 2 + (wx - f.x) * scale * 1.12,
    y: horizonY(f, H) + (f.alt + 42 - walt) * scale * 0.92,
    scale,
    depth,
  };
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function poly(ctx, points) {
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}

// ---------------------------------------------------------------- sky ---

function drawSky(ctx, f, W, H) {
  const horizon = horizonY(f, H);
  const sky = ctx.createLinearGradient(0, 0, 0, horizon + H * 0.16);
  sky.addColorStop(0, PALETTE.skyTop);
  sky.addColorStop(0.52, PALETTE.skyMid);
  sky.addColorStop(0.86, PALETTE.skyLow);
  sky.addColorStop(1, '#ffb37a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Early stars fading in overhead.
  ctx.save();
  for (let i = 0; i < 90; i++) {
    const sx = hash01(i, 3) * W;
    const sy = hash01(i, 5) * H * 0.34;
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(f.time * 0.7 + i * 1.7));
    ctx.globalAlpha = (1 - sy / (H * 0.4)) * 0.75 * twinkle;
    ctx.fillStyle = '#ffe9c4';
    const r = hash01(i, 7) < 0.12 ? 1.8 : 1.05;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // The ember sun, low over the water, sliding with heading.
  const sunX = W * 0.7 - (f.heading - 90) * 3.2;
  const sunY = horizon - H * 0.125;
  const sunR = H * 0.056;
  const halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.4, sunX, sunY, sunR * 6.4);
  halo.addColorStop(0, 'rgba(255,190,120,0.55)');
  halo.addColorStop(0.35, 'rgba(255,140,90,0.22)');
  halo.addColorStop(1, 'rgba(255,140,90,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - sunR * 6.4, sunY - sunR * 6.4, sunR * 12.8, sunR * 12.8);

  const disc = ctx.createLinearGradient(0, sunY - sunR, 0, sunY + sunR);
  disc.addColorStop(0, '#ffe9bd');
  disc.addColorStop(0.65, PALETTE.sun);
  disc.addColorStop(1, '#ff9a5c');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
  ctx.fill();
  // Thin cloud bands slicing the disc — classic dusk poster.
  ctx.save();
  ctx.beginPath();
  ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = 'rgba(122,59,105,0.5)';
  ctx.fillRect(sunX - sunR, sunY + sunR * 0.18, sunR * 2, sunR * 0.1);
  ctx.fillRect(sunX - sunR, sunY + sunR * 0.52, sunR * 2, sunR * 0.14);
  ctx.restore();

  // A few homeward birds.
  ctx.strokeStyle = 'rgba(36,27,77,0.75)';
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const bx = ((hash01(i, 11) * W + f.time * (9 + i * 2)) % (W + 120)) - 60;
    const by = H * (0.16 + hash01(i, 13) * 0.13) + Math.sin(f.time * 2 + i * 2.4) * 3;
    const flap = 3 + Math.sin(f.time * 7 + i * 1.9) * 2.4;
    ctx.beginPath();
    ctx.moveTo(bx - 7, by - flap);
    ctx.quadraticCurveTo(bx - 2, by + 1.5, bx, by);
    ctx.quadraticCurveTo(bx + 2, by + 1.5, bx + 7, by - flap);
    ctx.stroke();
  }
}

function drawClouds(ctx, f, W, H) {
  const list = clouds(f.dist)
    .map((c) => ({ c, p: project(f, W, H, c.x, c.alt, c.dist) }))
    .filter(({ p }) => p.depth > 120 && p.depth < 7600)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { c, p } of list) {
    const w = c.puff * p.scale * 3.1;
    const h = w * 0.3;
    const alpha = clamp(p.scale * 1.5, 0.1, 0.62);
    ctx.save();
    // Violet underside first, then the lit tops.
    ctx.fillStyle = `rgba(90,52,110,${alpha * 0.75})`;
    for (let i = 0; i < 5; i++) {
      const ox = (hash01(c.dist, i) - 0.5) * w * 1.25;
      const oy = (hash01(c.dist, i + 9) - 0.5) * h * 0.7 + h * 0.22;
      ctx.beginPath();
      ctx.ellipse(p.x + ox, p.y + oy, w * (0.34 + hash01(c.dist, i + 4) * 0.2), h * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = `rgba(255,196,168,${alpha})`;
    for (let i = 0; i < 5; i++) {
      const ox = (hash01(c.dist, i) - 0.5) * w * 1.25;
      const oy = (hash01(c.dist, i + 9) - 0.5) * h * 0.7;
      ctx.beginPath();
      ctx.ellipse(p.x + ox, p.y + oy, w * (0.3 + hash01(c.dist, i + 4) * 0.18), h * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawRidge(ctx, f, W, H, baseLift, amp, color, seed, parallax) {
  const baseY = horizonY(f, H) + baseLift;
  const offset = f.dist * parallax - f.x * parallax * 1.6;
  ctx.beginPath();
  ctx.moveTo(-140, baseY + 90);
  for (let sx = -140; sx <= W + 140; sx += 14) {
    const h = ridgeHeight(offset + sx * 0.55, seed) * amp;
    ctx.lineTo(sx, baseY - h);
  }
  ctx.lineTo(W + 140, baseY + 90);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  // Ember rim light along the crest.
  ctx.beginPath();
  for (let sx = -140; sx <= W + 140; sx += 14) {
    const h = ridgeHeight(offset + sx * 0.55, seed) * amp;
    if (sx === -140) ctx.moveTo(sx, baseY - h);
    else ctx.lineTo(sx, baseY - h);
  }
  ctx.strokeStyle = 'rgba(255,164,110,0.38)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

// ------------------------------------------------------------- ground ---

function drawGround(ctx, f, W, H) {
  const horizon = horizonY(f, H);
  // Base wash so no sky ever peeks through below the horizon.
  const base = ctx.createLinearGradient(0, horizon, 0, H);
  base.addColorStop(0, '#5e4468');
  base.addColorStop(0.24, PALETTE.fieldD);
  base.addColorStop(1, '#123f42');
  ctx.fillStyle = base;
  ctx.fillRect(-W * 0.3, horizon - 2, W * 1.6, H - horizon + H * 0.3);

  // Patchwork fields: rows of cells marching to the horizon.
  const rowDepth = 240;
  const colWidth = 500;
  const firstRow = Math.floor((f.dist - rowDepth) / rowDepth);
  const rows = 31;
  for (let r = rows - 1; r >= 0; r--) {
    const row = firstRow + r;
    const nearDist = row * rowDepth;
    const farDist = nearDist + rowDepth;
    for (let col = -4; col < 4; col++) {
      const x0 = col * colWidth;
      const x1 = x0 + colWidth;
      const corners = [
        project(f, W, H, x0, 0, farDist),
        project(f, W, H, x1, 0, farDist),
        project(f, W, H, x1, 0, nearDist),
        project(f, W, H, x0, 0, nearDist),
      ];
      poly(ctx, corners);
      ctx.fillStyle = fieldColor(row, col);
      ctx.fill();
      // Aerial haze: distant fields melt toward the dusk violet.
      const haze = clamp(1 - corners[0].scale * 1.9, 0, 0.72);
      if (haze > 0.02) {
        ctx.fillStyle = `rgba(94,64,104,${haze})`;
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(20,38,44,0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  drawWater(ctx, f, W, H);
}

function waterStrip(ctx, f, W, H, centreAt, halfWidth, fill) {
  const step = 300;
  const start = Math.floor((f.dist - step) / step) * step;
  const left = [];
  const right = [];
  for (let i = 0; i <= 24; i++) {
    const d = start + i * step;
    const c = centreAt(d);
    left.push(project(f, W, H, c - halfWidth, 0, d));
    right.push(project(f, W, H, c + halfWidth, 0, d));
  }
  ctx.beginPath();
  left.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  right.reverse().forEach((p) => ctx.lineTo(p.x, p.y));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  return left;
}

function drawWater(ctx, f, W, H) {
  // The sea shouldering in from the left with a foam edge.
  const seaEdge = waterStrip(
    ctx, f, W, H,
    (d) => -2050 + Math.sin(d * 0.0011) * 190,
    760,
    'rgba(27,79,122,0.94)',
  );
  ctx.beginPath();
  seaEdge.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.strokeStyle = 'rgba(255,233,196,0.5)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // A tidal channel winding through the fields on the right,
  // catching the last of the sun down its centre.
  const channel = (d) => 660 + Math.sin(d * 0.00075 + 1.3) * 280;
  waterStrip(ctx, f, W, H, channel, 92, 'rgba(27,79,122,0.92)');
  waterStrip(ctx, f, W, H, channel, 26, 'rgba(255,164,110,0.34)');
}

function drawFeature(ctx, f, W, H, feature) {
  const p = project(f, W, H, feature.x, 0, feature.dist);
  if (p.depth < -40 || p.depth > 6800) return;
  const s = p.scale;
  const size = feature.size * s * 2.3;
  if (size < 1.6) return;

  // Soft contact shadow.
  ctx.fillStyle = 'rgba(16,30,36,0.35)';
  ctx.beginPath();
  ctx.ellipse(p.x + size * 0.16, p.y, size * 0.62, size * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();

  if (feature.kind === 'trees') {
    for (let i = 0; i < 4; i++) {
      const ox = (hash01(feature.dist, i) - 0.5) * size * 1.5;
      const th = size * (0.75 + hash01(feature.dist, i + 5) * 0.55);
      ctx.fillStyle = '#4a3226';
      ctx.fillRect(p.x + ox - size * 0.045, p.y - th * 0.34, size * 0.09, th * 0.34);
      const greens = ['#14532d', '#1c6b4a', '#0f4638'];
      ctx.fillStyle = greens[i % greens.length];
      ctx.beginPath();
      ctx.arc(p.x + ox, p.y - th * 0.62, th * 0.4, 0, Math.PI * 2);
      ctx.arc(p.x + ox - th * 0.26, p.y - th * 0.44, th * 0.27, 0, Math.PI * 2);
      ctx.arc(p.x + ox + th * 0.26, p.y - th * 0.44, th * 0.27, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,164,110,0.28)';
      ctx.beginPath();
      ctx.arc(p.x + ox + th * 0.16, p.y - th * 0.76, th * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (feature.kind === 'barn') {
    const bw = size * 1.35;
    const bh = size * 0.78;
    // Walls, lamplit window, and a steep roof.
    ctx.fillStyle = '#e8d7b8';
    ctx.fillRect(p.x - bw / 2, p.y - bh, bw, bh);
    ctx.fillStyle = 'rgba(42,31,71,0.28)';
    ctx.fillRect(p.x, p.y - bh, bw / 2, bh);
    ctx.fillStyle = '#7a3b3a';
    ctx.beginPath();
    ctx.moveTo(p.x - bw * 0.62, p.y - bh);
    ctx.lineTo(p.x, p.y - bh - size * 0.55);
    ctx.lineTo(p.x + bw * 0.62, p.y - bh);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#5a2c2c';
    ctx.fillRect(p.x - bw * 0.13, p.y - bh * 0.62, bw * 0.26, bh * 0.62);
    ctx.save();
    ctx.shadowColor = '#ffd9a0';
    ctx.shadowBlur = 9 * s + 2;
    ctx.fillStyle = '#ffd9a0';
    ctx.fillRect(p.x - bw * 0.38, p.y - bh * 0.72, bw * 0.15, bh * 0.2);
    ctx.fillRect(p.x + bw * 0.24, p.y - bh * 0.72, bw * 0.15, bh * 0.2);
    ctx.restore();
  } else {
    // Windmill: tapered tower, cap, and slow-turning sails.
    const th = size * 1.9;
    ctx.fillStyle = '#efe0c2';
    ctx.beginPath();
    ctx.moveTo(p.x - size * 0.34, p.y);
    ctx.lineTo(p.x - size * 0.17, p.y - th);
    ctx.lineTo(p.x + size * 0.17, p.y - th);
    ctx.lineTo(p.x + size * 0.34, p.y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(42,31,71,0.25)';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x, p.y - th);
    ctx.lineTo(p.x + size * 0.17, p.y - th);
    ctx.lineTo(p.x + size * 0.34, p.y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#7a3b3a';
    ctx.beginPath();
    ctx.moveTo(p.x - size * 0.26, p.y - th);
    ctx.lineTo(p.x, p.y - th - size * 0.34);
    ctx.lineTo(p.x + size * 0.26, p.y - th);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffd9a0';
    ctx.fillRect(p.x - size * 0.07, p.y - th * 0.55, size * 0.14, size * 0.18);

    const hubY = p.y - th - size * 0.08;
    const blade = size * 0.95;
    const angle = f.time * 0.85 + feature.dist * 0.01;
    ctx.save();
    ctx.translate(p.x, hubY);
    ctx.rotate(angle);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = 'rgba(242,227,198,0.92)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(blade * 0.16, -blade * 0.32);
      ctx.lineTo(blade * 0.2, -blade);
      ctx.lineTo(-blade * 0.02, -blade);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(36,27,77,0.55)';
      ctx.lineWidth = Math.max(1, size * 0.03);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(blade * 0.08, -blade);
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = PALETTE.trim;
    ctx.beginPath();
    ctx.arc(p.x, hubY, Math.max(1.6, size * 0.09), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFeatures(ctx, f, W, H) {
  groundFeatures(f.dist - 160, 30)
    .sort((a, b) => b.dist - a.dist)
    .forEach((feature) => drawFeature(ctx, f, W, H, feature));
}

// ------------------------------------------------------------- runway ---

function drawRunway(ctx, f, W, H, course) {
  const start = course.runwayDist;
  const end = start + MISSION.runwayLength;
  if (end < f.dist - 200 || start - f.dist > 7600) return;
  const half = 72;

  const corners = [
    project(f, W, H, -half, 0, end),
    project(f, W, H, half, 0, end),
    project(f, W, H, half, 0, start),
    project(f, W, H, -half, 0, start),
  ];
  poly(ctx, corners);
  const asphalt = ctx.createLinearGradient(0, corners[0].y, 0, corners[2].y);
  asphalt.addColorStop(0, '#4a4258');
  asphalt.addColorStop(1, PALETTE.runway);
  ctx.fillStyle = asphalt;
  ctx.fill();

  // Edge stripes.
  for (const side of [-1, 1]) {
    const a = project(f, W, H, side * (half - 4), 0, start);
    const b = project(f, W, H, side * (half - 4), 0, end);
    ctx.strokeStyle = 'rgba(255,233,196,0.85)';
    ctx.lineWidth = Math.max(1, 3.4 * a.scale);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // Centreline dashes.
  ctx.fillStyle = 'rgba(255,233,196,0.9)';
  for (let d = start + 170; d < end - 120; d += 210) {
    const a = project(f, W, H, -3.4, 0, d);
    const b = project(f, W, H, 3.4, 0, d);
    const c = project(f, W, H, 3.4, 0, d + 96);
    const e = project(f, W, H, -3.4, 0, d + 96);
    poly(ctx, [e, c, b, a]);
    ctx.fill();
  }

  // Threshold piano keys.
  for (let i = 0; i < 6; i++) {
    const x0 = -58 + i * 20.5;
    const a = project(f, W, H, x0, 0, start + 26);
    const b = project(f, W, H, x0 + 11, 0, start + 26);
    const c = project(f, W, H, x0 + 11, 0, start + 128);
    const e = project(f, W, H, x0, 0, start + 128);
    poly(ctx, [e, c, b, a]);
    ctx.fillStyle = 'rgba(255,246,224,0.95)';
    ctx.fill();
  }

  // Approach lights reaching out to meet the pilot, then edge lights
  // running the length of the strip like a string of harbour lamps.
  ctx.save();
  for (let d = start - 980; d < start - 60; d += 155) {
    const p = project(f, W, H, 0, 2, d);
    if (p.depth < -30) continue;
    ctx.shadowColor = '#9ff5d2';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#c9ffe9';
    ctx.beginPath();
    ctx.arc(p.x, p.y, clamp(5.5 * p.scale, 1.2, 5), 0, Math.PI * 2);
    ctx.fill();
  }
  for (let d = start; d <= end; d += 260) {
    for (const side of [-1, 1]) {
      const p = project(f, W, H, side * (half + 9), 2, d);
      if (p.depth < -30) continue;
      ctx.shadowColor = '#ffb37a';
      ctx.shadowBlur = 11;
      ctx.fillStyle = '#ffd9a0';
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(5 * p.scale, 1.1, 4.6), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // A little beacon tower beside the threshold, sweeping its lamp.
  const tower = project(f, W, H, 150, 0, start + 240);
  if (tower.depth > 0 && tower.depth < 5200) {
    const th = 120 * tower.scale;
    ctx.strokeStyle = 'rgba(36,27,77,0.9)';
    ctx.lineWidth = Math.max(1.4, 5 * tower.scale);
    ctx.beginPath();
    ctx.moveTo(tower.x, tower.y);
    ctx.lineTo(tower.x, tower.y - th);
    ctx.stroke();
    const sweep = Math.sin(f.time * 1.6) * 0.9;
    const beam = ctx.createRadialGradient(tower.x, tower.y - th, 0, tower.x, tower.y - th, 130 * tower.scale + 18);
    beam.addColorStop(0, 'rgba(255,228,94,0.5)');
    beam.addColorStop(1, 'rgba(255,228,94,0)');
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(tower.x, tower.y - th);
    ctx.arc(tower.x, tower.y - th, 130 * tower.scale + 18, sweep - 0.32, sweep + 0.32);
    ctx.closePath();
    ctx.fill();
    ctx.save();
    ctx.shadowColor = '#ffe45e';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath();
    ctx.arc(tower.x, tower.y - th, clamp(7 * tower.scale, 2, 6), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// -------------------------------------------------------------- rings ---

function drawRings(ctx, f, W, H, course) {
  const nextIndex = course.rings.findIndex((r) => !r.taken && !r.missed);
  // Far to near so a close gate overlaps the ones beyond it.
  for (let i = course.rings.length - 1; i >= 0; i--) {
    const ring = course.rings[i];
    if (ring.taken || ring.missed) continue;
    const p = project(f, W, H, ring.x, ring.alt, ring.dist);
    if (p.depth < -70 || p.depth > 7200) continue;
    const isNext = i === nextIndex;
    const colour = isNext ? PALETTE.ringNext : PALETTE.ring;
    const outerR = MISSION.ringRadius * 2.1 * p.scale * 1.12;
    const innerR = MISSION.ringRadius * p.scale * 1.12;
    const fade = clamp(1.15 - p.depth / 7200, 0.25, 1);

    // A pillar of light dropping to the fields, so the gate reads
    // against the ground as well as the sky.
    const foot = project(f, W, H, ring.x, 0, ring.dist);
    const pillar = ctx.createLinearGradient(0, p.y, 0, foot.y);
    pillar.addColorStop(0, isNext ? 'rgba(255,228,94,0.30)' : 'rgba(94,242,214,0.20)');
    pillar.addColorStop(1, 'rgba(255,228,94,0)');
    ctx.fillStyle = pillar;
    const pillarW = Math.max(2, outerR * 0.16);
    ctx.fillRect(p.x - pillarW / 2, p.y, pillarW, Math.max(0, foot.y - p.y));

    ctx.save();
    ctx.globalAlpha = fade;
    ctx.shadowColor = colour;
    ctx.shadowBlur = isNext ? 26 : 15;

    // The gate itself, breathing gently if it is the one to thread.
    const pulse = isNext ? 1 + Math.sin(f.time * 3.2) * 0.035 : 1;
    ctx.strokeStyle = colour;
    ctx.lineWidth = clamp(11 * p.scale, 2, 13);
    ctx.beginPath();
    ctx.arc(p.x, p.y, outerR * pulse, 0, Math.PI * 2);
    ctx.stroke();

    // Dead-centre circle: inside this ring pays the bonus.
    ctx.shadowBlur = 0;
    ctx.strokeStyle = isNext ? 'rgba(255,246,200,0.85)' : 'rgba(201,255,233,0.6)';
    ctx.lineWidth = clamp(2.6 * p.scale, 1, 3.4);
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, innerR * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Beacon lamps studding the rim.
    ctx.fillStyle = '#fff8dc';
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + f.time * (isNext ? 0.7 : 0.25);
      ctx.beginPath();
      ctx.arc(
        p.x + Math.cos(a) * outerR * pulse,
        p.y + Math.sin(a) * outerR * pulse,
        clamp(4.4 * p.scale, 1.1, 4.4),
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
    ctx.restore();

    if (isNext && outerR > 14 && f.state !== 'title') {
      // Chevrons above and below, nudging the eye to the centre.
      const bob = Math.sin(f.time * 3.2) * 5;
      ctx.fillStyle = PALETTE.ringNext;
      for (const dir of [-1, 1]) {
        const cy = p.y + dir * (outerR + 20 + bob * dir);
        ctx.beginPath();
        ctx.moveTo(p.x - 13, cy - dir * 8);
        ctx.lineTo(p.x, cy + dir * 7);
        ctx.lineTo(p.x + 13, cy - dir * 8);
        ctx.lineTo(p.x, cy - dir * 1);
        ctx.closePath();
        ctx.fill();
      }
      // Name plate.
      const label = `BEACON ${i + 1}`;
      ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
      const tw = ctx.measureText(label).width;
      const ly = p.y - outerR - 52 + bob;
      ctx.fillStyle = 'rgba(23,16,46,0.72)';
      roundedRect(ctx, p.x - tw / 2 - 10, ly - 14, tw + 20, 24, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,228,94,0.65)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = PALETTE.ringNext;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, p.x, ly - 1);
    }
  }
}

// -------------------------------------------------------------- plane ---

function drawPlane(ctx, f, W, H) {
  const u = Math.min(W, H) / 800;

  // Ground shadow, shrinking and sharpening as the plane descends.
  const shadowP = project(f, W, H, f.x, 0, f.dist + 70);
  const shadowScale = clamp(1 - f.alt / 1300, 0.18, 0.92);
  ctx.fillStyle = `rgba(14,26,34,${0.34 * shadowScale})`;
  ctx.beginPath();
  ctx.ellipse(shadowP.x, shadowP.y, 190 * u * shadowScale + 26, 20 * u * shadowScale + 4, 0, 0, Math.PI * 2);
  ctx.fill();

  const stalled = f.state === 'flying' && f.speed < PLANE.stallSpeed + 6;
  const buffet = stalled ? Math.sin(f.time * 39) * 2.6 : 0;
  const shakeX = Math.sin(f.time * 47) * f.shake * 7 * u + buffet * u;
  const shakeY = Math.cos(f.time * 53) * f.shake * 5 * u;
  const cx = W / 2 + shakeX;
  const cy = H * 0.695 - f.pitch * H * 0.09 + shakeY;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(f.bank * 0.88);
  ctx.scale(u, u);

  // Boost exhaust: a flickering ember teardrop behind the tail.
  if (f.boosting) {
    const flicker = 0.82 + Math.sin(f.time * 61) * 0.18;
    const flame = ctx.createLinearGradient(0, 108, 0, 108 + 118 * flicker);
    flame.addColorStop(0, 'rgba(255,240,190,0.95)');
    flame.addColorStop(0.35, 'rgba(255,150,70,0.8)');
    flame.addColorStop(1, 'rgba(255,90,60,0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-13, 106);
    ctx.quadraticCurveTo(0, 108 + 124 * flicker, 13, 106);
    ctx.quadraticCurveTo(0, 128, -13, 106);
    ctx.fill();
  }

  // Damage smoke trailing away below.
  if (f.damage > 42 && f.state === 'flying') {
    for (let i = 0; i < 7; i++) {
      const t = (f.time * 0.9 + i / 7) % 1;
      ctx.fillStyle = `rgba(70,64,84,${0.34 * (1 - t)})`;
      ctx.beginPath();
      ctx.arc(Math.sin(t * 9 + i) * 9, 40 + t * 150, 7 + t * 24, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Propeller blur: a translucent disc edge-on ahead of the canopy,
  // with two brighter blade ghosts sweeping through it.
  ctx.save();
  ctx.translate(0, -122);
  ctx.fillStyle = 'rgba(255,233,196,0.13)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 96, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,233,196,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(0, 0, 96, 17, 0, 0, Math.PI * 2);
  ctx.stroke();
  const bladeAngle = f.time * 43;
  ctx.strokeStyle = 'rgba(60,44,40,0.55)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (const flip of [0, Math.PI]) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(bladeAngle + flip) * 92, Math.sin(bladeAngle + flip) * 15);
    ctx.stroke();
  }
  ctx.restore();

  // Main wings with a touch of dihedral, cream tips and roundels.
  for (const side of [-1, 1]) {
    const wingGrad = ctx.createLinearGradient(side * 16, 0, side * 222, 0);
    wingGrad.addColorStop(0, '#a93430');
    wingGrad.addColorStop(0.72, PALETTE.wing);
    wingGrad.addColorStop(1, '#d95a4a');
    ctx.fillStyle = wingGrad;
    ctx.beginPath();
    ctx.moveTo(side * 14, -40);
    ctx.quadraticCurveTo(side * 128, -56, side * 218, -64);
    ctx.quadraticCurveTo(side * 230, -62, side * 226, -44);
    ctx.quadraticCurveTo(side * 222, -16, side * 206, -6);
    ctx.quadraticCurveTo(side * 110, 12, side * 22, 30);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(36,27,77,0.5)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Cream tip band.
    ctx.fillStyle = PALETTE.fuselage;
    ctx.beginPath();
    ctx.moveTo(side * 188, -60);
    ctx.quadraticCurveTo(side * 218, -64, side * 226, -44);
    ctx.quadraticCurveTo(side * 222, -16, side * 206, -6);
    ctx.quadraticCurveTo(side * 196, -10, side * 188, -16);
    ctx.closePath();
    ctx.fill();

    // Aileron hinge line and panel ribs.
    ctx.strokeStyle = 'rgba(36,27,77,0.42)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(side * 96, -2);
    ctx.quadraticCurveTo(side * 160, -14, side * 204, -12);
    ctx.stroke();
    for (let rib = 0; rib < 5; rib++) {
      const rx = side * (58 + rib * 34);
      ctx.beginPath();
      ctx.moveTo(rx, -44 + rib * -2.4);
      ctx.lineTo(rx + side * 4, 16 - rib * 4.6);
      ctx.stroke();
    }

    // Roundel: cream ring, teal field, ember core.
    const roundelX = side * 138;
    const roundelY = -26;
    ctx.fillStyle = PALETTE.fuselage;
    ctx.beginPath();
    ctx.ellipse(roundelX, roundelY, 21, 13.5, side * -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1f6f6b';
    ctx.beginPath();
    ctx.ellipse(roundelX, roundelY, 14.5, 9.2, side * -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff8c5a';
    ctx.beginPath();
    ctx.ellipse(roundelX, roundelY, 7, 4.6, side * -0.06, 0, Math.PI * 2);
    ctx.fill();

    // Wing strut down to the fuselage.
    ctx.strokeStyle = 'rgba(36,27,77,0.75)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(side * 104, -8);
    ctx.lineTo(side * 24, 58);
    ctx.stroke();

    // Fixed gear leg and wheel fairing.
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(side * 30, 34);
    ctx.lineTo(side * 62, 78);
    ctx.stroke();
    ctx.fillStyle = PALETTE.trim;
    ctx.beginPath();
    ctx.ellipse(side * 66, 88, 11, 17, side * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.fuselage;
    ctx.beginPath();
    ctx.ellipse(side * 66, 88, 5, 9, side * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fuselage: a cream teardrop from spinner to tail post.
  const bodyGrad = ctx.createLinearGradient(-36, 0, 36, 0);
  bodyGrad.addColorStop(0, '#c9ae84');
  bodyGrad.addColorStop(0.32, PALETTE.fuselage);
  bodyGrad.addColorStop(0.62, '#f7ecd2');
  bodyGrad.addColorStop(1, '#d9b98c');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(0, -132);
  ctx.bezierCurveTo(26, -124, 37, -78, 36, -28);
  ctx.bezierCurveTo(35, 26, 24, 82, 13, 116);
  ctx.quadraticCurveTo(0, 126, -13, 116);
  ctx.bezierCurveTo(-24, 82, -35, 26, -36, -28);
  ctx.bezierCurveTo(-37, -78, -26, -124, 0, -132);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(36,27,77,0.45)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Red cheatlines sweeping back from the cowling.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = PALETTE.wing;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(side * 30, -66);
    ctx.bezierCurveTo(side * 34, -6, side * 24, 56, side * 12, 104);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(36,27,77,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(side * 24, -70);
    ctx.bezierCurveTo(side * 28, -8, side * 19, 54, side * 9, 100);
    ctx.stroke();
  }

  // Cowling panel and exhaust stubs.
  ctx.strokeStyle = 'rgba(36,27,77,0.4)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, -104, 27, 15, 0, 0.15, Math.PI - 0.15);
  ctx.stroke();
  ctx.fillStyle = '#4a3a34';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * 33, -52, 5, 10, side * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Canopy glass with the pilot silhouetted inside.
  const glassGrad = ctx.createLinearGradient(-22, -96, 22, -18);
  glassGrad.addColorStop(0, '#ffe9bd');
  glassGrad.addColorStop(0.45, PALETTE.glass);
  glassGrad.addColorStop(1, '#8a4a6b');
  ctx.fillStyle = glassGrad;
  ctx.beginPath();
  ctx.moveTo(0, -100);
  ctx.bezierCurveTo(21, -96, 25, -62, 21, -34);
  ctx.quadraticCurveTo(0, -22, -21, -34);
  ctx.bezierCurveTo(-25, -62, -21, -96, 0, -100);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = PALETTE.trim;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  // Pilot: helmeted head and shoulders behind the glass.
  ctx.fillStyle = 'rgba(42,31,71,0.88)';
  ctx.beginPath();
  ctx.arc(0, -58, 11.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -38, 15, 10, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#f2e3c6';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, -59, 11.5, Math.PI * 1.08, Math.PI * 1.92);
  ctx.stroke();
  // Glass highlight and frame mullions.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-13, -88);
  ctx.quadraticCurveTo(-17, -62, -13, -42);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(36,27,77,0.7)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-22, -66);
  ctx.quadraticCurveTo(0, -60, 22, -66);
  ctx.moveTo(0, -100);
  ctx.lineTo(0, -26);
  ctx.stroke();

  // The pilot's scarf streaming in the slipstream.
  ctx.strokeStyle = '#c8433c';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(6, -44);
  for (let i = 1; i <= 4; i++) {
    ctx.lineTo(6 + Math.sin(f.time * 9 - i * 1.4) * 7 * i * 0.55, -44 + i * 13);
  }
  ctx.stroke();

  // Tailplane and fin.
  for (const side of [-1, 1]) {
    ctx.fillStyle = PALETTE.wing;
    ctx.beginPath();
    ctx.moveTo(side * 8, 92);
    ctx.quadraticCurveTo(side * 52, 84, side * 82, 82);
    ctx.quadraticCurveTo(side * 88, 90, side * 80, 102);
    ctx.quadraticCurveTo(side * 44, 112, side * 10, 114);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(36,27,77,0.5)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = PALETTE.fuselage;
    ctx.beginPath();
    ctx.moveTo(side * 64, 84);
    ctx.quadraticCurveTo(side * 82, 82, side * 80, 102);
    ctx.quadraticCurveTo(side * 72, 104, side * 64, 104);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = PALETTE.wing;
  ctx.beginPath();
  ctx.moveTo(-6, 118);
  ctx.quadraticCurveTo(-8, 66, -2, 44);
  ctx.quadraticCurveTo(4, 40, 7, 52);
  ctx.quadraticCurveTo(9, 84, 7, 118);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(36,27,77,0.55)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = PALETTE.fuselage;
  ctx.beginPath();
  ctx.ellipse(1, 58, 4.6, 10, 0.08, 0, Math.PI * 2);
  ctx.fill();

  // Navigation lights: port red, starboard green, tail white.
  const blink = Math.sin(f.time * 4.4) > -0.25 ? 1 : 0.18;
  const navLights = [
    { x: -228, y: -46, colour: '#ff5a4e' },
    { x: 228, y: -46, colour: '#52ffa8' },
    { x: 0, y: 122, colour: '#fff6e0' },
  ];
  for (const light of navLights) {
    ctx.save();
    ctx.globalAlpha = blink;
    ctx.shadowColor = light.colour;
    ctx.shadowBlur = 15;
    ctx.fillStyle = light.colour;
    ctx.beginPath();
    ctx.arc(light.x, light.y, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

// ---------------------------------------------------------------- HUD ---

function drawTopStrip(ctx, f, W) {
  const bar = ctx.createLinearGradient(0, 0, 0, 48);
  bar.addColorStop(0, 'rgba(23,16,46,0.88)');
  bar.addColorStop(1, 'rgba(23,16,46,0.62)');
  ctx.fillStyle = bar;
  ctx.fillRect(0, 0, W, 48);
  ctx.fillStyle = 'rgba(255,164,110,0.75)';
  ctx.fillRect(0, 48, W, 1.6);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.hud;
  ctx.font = '700 15px Georgia, "Times New Roman", serif';
  try { ctx.letterSpacing = '2.5px'; } catch { /* older canvas */ }
  ctx.fillText('EMBER COAST', 20, 25);
  try { ctx.letterSpacing = '0px'; } catch { /* older canvas */ }

  const stats = [
    ['ALT', `${Math.max(0, Math.round(f.alt))} m`],
    ['SPD', `${Math.round(f.speed)}`],
    ['HDG', `${String(Math.round(f.heading) % 360).padStart(3, '0')}°`],
    ['BEACONS', `${f.ringsTaken} / ${MISSION.rings}`],
    ['SCORE', `${f.score}`],
  ];
  const startX = W * 0.34;
  const step = (W * 0.62) / stats.length;
  stats.forEach(([label, value], i) => {
    const x = startX + step * i + step / 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '600 10px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(label, x, 14);
    ctx.fillStyle = label === 'BEACONS' ? PALETTE.ringNext : PALETTE.hud;
    ctx.font = '700 19px "SF Mono", Consolas, monospace';
    ctx.fillText(value, x, 33);
  });
}

function drawCompass(ctx, f, W) {
  const w = Math.min(430, W * 0.44);
  const x = W / 2 - w / 2;
  const y = 60;
  ctx.fillStyle = 'rgba(23,16,46,0.58)';
  roundedRect(ctx, x, y, w, 27, 13);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,233,196,0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.save();
  roundedRect(ctx, x, y, w, 27, 13);
  ctx.clip();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const pxPerDeg = w / 96;
  const firstTick = Math.floor((f.heading - 48) / 5) * 5;
  for (let deg = firstTick; deg <= f.heading + 48; deg += 5) {
    const tx = W / 2 + (deg - f.heading) * pxPerDeg;
    const norm = ((deg % 360) + 360) % 360;
    const major = norm % 30 === 0;
    ctx.strokeStyle = major ? PALETTE.hud : PALETTE.hudDim;
    ctx.lineWidth = major ? 1.8 : 1;
    ctx.beginPath();
    ctx.moveTo(tx, y + 19);
    ctx.lineTo(tx, y + (major ? 10 : 14));
    ctx.stroke();
    if (major) {
      const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
      ctx.fillStyle = names[norm] ? PALETTE.ringNext : PALETTE.hud;
      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillText(names[norm] || String(norm / 10), tx, y + 7.5);
    }
  }
  ctx.restore();

  // Centre caret.
  ctx.fillStyle = PALETTE.ringNext;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 6, y + 27);
  ctx.lineTo(W / 2 + 6, y + 27);
  ctx.lineTo(W / 2, y + 35);
  ctx.closePath();
  ctx.fill();
}

function objectiveText(f, course) {
  const next = course.rings.find((r) => !r.taken && !r.missed);
  if (next) {
    const metres = Math.max(0, Math.round(next.dist - f.dist));
    return `Next beacon ${metres} m — line up the golden gate`;
  }
  const toRunway = Math.round(course.runwayDist - f.dist);
  if (toRunway > 0) return `All beacons flown — runway ${toRunway} m ahead, bring her home`;
  if (f.dist < course.runwayDist + MISSION.runwayLength) return 'Over the strip — ease her down, wings level';
  return 'Past the strip — circle back and land';
}

function drawObjective(ctx, f, course, W) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
  const text = objectiveText(f, course);
  const tw = ctx.measureText(text).width;
  ctx.fillStyle = 'rgba(23,16,46,0.52)';
  roundedRect(ctx, W / 2 - tw / 2 - 16, 100, tw + 32, 30, 15);
  ctx.fill();
  ctx.fillStyle = PALETTE.hud;
  ctx.fillText(text, W / 2, 116);

  // Gust readout, top right under the strip.
  const gust = Math.round(f.gust);
  const arrows = gust > 3 ? '▶'.repeat(clamp(Math.ceil(gust / 9), 1, 3))
    : gust < -3 ? '◀'.repeat(clamp(Math.ceil(-gust / 9), 1, 3)) : '·';
  const gustText = `GUST ${arrows} ${Math.abs(gust)}`;
  ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
  const gw = ctx.measureText(gustText).width;
  const gx = W - gw - 52;
  ctx.fillStyle = 'rgba(23,16,46,0.58)';
  roundedRect(ctx, gx - 12, 60, gw + 24, 27, 13);
  ctx.fill();
  ctx.strokeStyle = Math.abs(gust) > 18 ? PALETTE.warn : 'rgba(255,233,196,0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = Math.abs(gust) > 18 ? PALETTE.warn : PALETTE.hud;
  ctx.textAlign = 'center';
  ctx.fillText(gustText, gx + gw / 2, 74);

  // Low-fuel whisper under the objective.
  if (f.state === 'flying' && f.fuel < 26 && Math.sin(f.time * 5) > -0.3) {
    ctx.fillStyle = PALETTE.warn;
    ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(f.fuel <= 0 ? 'TANK DRY — glide her in' : 'FUEL LOW', W / 2, 146);
  }
}

function drawGauge(ctx, cx, cy, r, label, value, fraction, colour) {
  ctx.save();
  ctx.fillStyle = 'rgba(23,16,46,0.82)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,233,196,0.4)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  const startAngle = Math.PI * 0.78;
  const sweep = Math.PI * 1.44;
  // Track, then the value arc.
  ctx.strokeStyle = 'rgba(255,233,196,0.18)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy, r - 8, startAngle, startAngle + sweep);
  ctx.stroke();
  ctx.strokeStyle = colour;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 8, startAngle, startAngle + sweep * clamp(fraction, 0, 1));
  ctx.stroke();

  // Ticks.
  ctx.strokeStyle = PALETTE.hudDim;
  ctx.lineWidth = 1.2;
  for (let i = 0; i <= 8; i++) {
    const a = startAngle + (sweep * i) / 8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 15), cy + Math.sin(a) * (r - 15));
    ctx.lineTo(cx + Math.cos(a) * (r - 19), cy + Math.sin(a) * (r - 19));
    ctx.stroke();
  }

  // Needle.
  const needle = startAngle + sweep * clamp(fraction, 0, 1);
  ctx.strokeStyle = PALETTE.hud;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(needle) * 6, cy - Math.sin(needle) * 6);
  ctx.lineTo(cx + Math.cos(needle) * (r - 17), cy + Math.sin(needle) * (r - 17));
  ctx.stroke();
  ctx.fillStyle = PALETTE.ringNext;
  ctx.beginPath();
  ctx.arc(cx, cy, 3.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.hud;
  ctx.font = '700 15px "SF Mono", Consolas, monospace';
  ctx.fillText(value, cx, cy + r * 0.42);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '600 9px "Segoe UI", system-ui, sans-serif';
  try { ctx.letterSpacing = '1.2px'; } catch { /* older canvas */ }
  ctx.fillText(label, cx, cy + r + 11);
  try { ctx.letterSpacing = '0px'; } catch { /* older canvas */ }
  ctx.restore();
}

function drawGauges(ctx, f, W, H) {
  const panelY = H - 134;
  // Left instrument panel.
  ctx.fillStyle = 'rgba(23,16,46,0.55)';
  roundedRect(ctx, 16, panelY, 486, 118, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,233,196,0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const cy = panelY + 52;
  const gauges = [
    ['AIRSPEED', `${Math.round(f.speed)}`, f.speed / 240, f.speed < PLANE.stallSpeed + 8 ? PALETTE.warn : '#5ef2d6'],
    ['ALTITUDE', `${Math.max(0, Math.round(f.alt))}`, f.alt / 1200, '#ffd9a0'],
    ['FUEL', `${Math.ceil(f.fuel)}s`, f.fuel / MISSION.fuelSeconds, f.fuel < 26 ? PALETTE.warn : '#ffb37a'],
    ['DAMAGE', `${Math.round(f.damage)}%`, f.damage / 100, f.damage > 55 ? PALETTE.warn : '#c9a0ff'],
  ];
  gauges.forEach(([label, value, fraction, colour], i) => {
    drawGauge(ctx, 76 + i * 118, cy, 42, label, value, fraction, colour);
  });

  // Right throttle panel.
  const tx = W - 252;
  ctx.fillStyle = 'rgba(23,16,46,0.55)';
  roundedRect(ctx, tx, panelY, 236, 118, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,233,196,0.22)';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '600 10px "Segoe UI", system-ui, sans-serif';
  try { ctx.letterSpacing = '1.6px'; } catch { /* older canvas */ }
  ctx.fillText('THROTTLE', tx + 18, panelY + 22);
  try { ctx.letterSpacing = '0px'; } catch { /* older canvas */ }
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.hud;
  ctx.font = '700 17px "SF Mono", Consolas, monospace';
  ctx.fillText(`${Math.round(f.throttle * 100)}%`, tx + 218, panelY + 22);

  // Segmented throttle bar; the last stretch lights up under boost.
  const barX = tx + 18;
  const barY = panelY + 40;
  const barW = 200;
  ctx.fillStyle = 'rgba(255,233,196,0.16)';
  roundedRect(ctx, barX, barY, barW, 14, 7);
  ctx.fill();
  const fillW = barW * clamp(f.throttle, 0, 1);
  if (fillW > 4) {
    const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    grad.addColorStop(0, '#1f6f6b');
    grad.addColorStop(0.65, '#ffb37a');
    grad.addColorStop(1, '#ff6b5e');
    ctx.fillStyle = grad;
    roundedRect(ctx, barX, barY, fillW, 14, 7);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(23,16,46,0.55)';
  for (let i = 1; i < 10; i++) ctx.fillRect(barX + (barW * i) / 10 - 0.75, barY + 2, 1.5, 10);

  ctx.textAlign = 'left';
  ctx.font = '700 12px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = f.boosting ? PALETTE.ringNext : PALETTE.hudDim;
  if (f.boosting) {
    ctx.save();
    ctx.shadowColor = PALETTE.ringNext;
    ctx.shadowBlur = 10;
    ctx.fillText('● BOOST', tx + 18, panelY + 76);
    ctx.restore();
  } else {
    ctx.fillText('○ BOOST', tx + 18, panelY + 76);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
  ctx.fillText('SHIFT / CTRL · SPACE', tx + 218, panelY + 76);
  ctx.textAlign = 'left';
  ctx.fillText(`TIME ${Math.floor(f.time / 60)}:${String(Math.floor(f.time % 60)).padStart(2, '0')}`, tx + 18, panelY + 98);
  ctx.textAlign = 'right';
  ctx.fillText(f.fuel > 0 ? 'ENGINE RUNNING' : 'ENGINE SILENT', tx + 218, panelY + 98);
}

function drawWarnings(ctx, f, W, H) {
  if (f.message && f.time < f.messageUntil) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 27px "Segoe UI", system-ui, sans-serif';
    try { ctx.letterSpacing = '2px'; } catch { /* older canvas */ }
    const tw = ctx.measureText(f.message).width;
    const fade = clamp((f.messageUntil - f.time) / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.fillStyle = 'rgba(23,16,46,0.62)';
    roundedRect(ctx, W / 2 - tw / 2 - 24, H * 0.205 - 25, tw + 48, 50, 25);
    ctx.fill();
    ctx.strokeStyle = f.message.includes('MISSED') ? PALETTE.warn : 'rgba(255,228,94,0.7)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = f.message.includes('MISSED') ? '#ffb3a8' : PALETTE.ringNext;
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 8;
    ctx.fillText(f.message, W / 2, H * 0.205 + 1);
    ctx.restore();
    try { ctx.letterSpacing = '0px'; } catch { /* older canvas */ }
  }

  if (f.state === 'flying' && f.speed < PLANE.stallSpeed + 8 && Math.sin(f.time * 7) > -0.35) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 19px "Segoe UI", system-ui, sans-serif';
    const text = 'STALL — NOSE DOWN · ADD POWER';
    const tw = ctx.measureText(text).width;
    ctx.fillStyle = 'rgba(120,24,24,0.78)';
    roundedRect(ctx, W / 2 - tw / 2 - 20, H * 0.3 - 20, tw + 40, 40, 12);
    ctx.fill();
    ctx.strokeStyle = PALETTE.warn;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#ffe3de';
    ctx.fillText(text, W / 2, H * 0.3 + 1);
  }
}

// ------------------------------------------------------------ overlays ---

function drawTitle(ctx, f, W, H) {
  const veil = ctx.createLinearGradient(0, 0, 0, H);
  veil.addColorStop(0, 'rgba(23,16,46,0.42)');
  veil.addColorStop(0.45, 'rgba(23,16,46,0.08)');
  veil.addColorStop(1, 'rgba(23,16,46,0.34)');
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, W, H);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.shadowColor = 'rgba(20,10,40,0.8)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = PALETTE.hud;
  ctx.font = `700 ${Math.round(clamp(W * 0.058, 40, 76))}px Georgia, "Times New Roman", serif`;
  try { ctx.letterSpacing = '7px'; } catch { /* older canvas */ }
  ctx.fillText('EMBER COAST', W / 2, H * 0.155);
  ctx.fillStyle = PALETTE.ringNext;
  ctx.font = `700 ${Math.round(clamp(W * 0.024, 18, 32))}px Georgia, "Times New Roman", serif`;
  try { ctx.letterSpacing = '10px'; } catch { /* older canvas */ }
  ctx.fillText('— BEACON RUN —', W / 2, H * 0.225);
  ctx.restore();
  try { ctx.letterSpacing = '0px'; } catch { /* older canvas */ }

  // A small golden gate emblem between title and controls.
  const emblemY = H * 0.272;
  ctx.save();
  ctx.shadowColor = PALETTE.ringNext;
  ctx.shadowBlur = 14;
  ctx.strokeStyle = PALETTE.ringNext;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(W / 2, emblemY, 13, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,233,196,0.7)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 120, emblemY);
  ctx.lineTo(W / 2 - 26, emblemY);
  ctx.moveTo(W / 2 + 26, emblemY);
  ctx.lineTo(W / 2 + 120, emblemY);
  ctx.stroke();
  ctx.restore();

  // Controls card.
  const cardW = Math.min(680, W * 0.86);
  const cardX = W / 2 - cardW / 2;
  const cardY = H * 0.305;
  ctx.fillStyle = 'rgba(23,16,46,0.66)';
  roundedRect(ctx, cardX, cardY, cardW, 104, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,233,196,0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.font = '600 16px "Segoe UI", system-ui, sans-serif';
  CONTROLS_TEXT.forEach((line, i) => {
    ctx.fillStyle = i === 2 ? PALETTE.ringNext : PALETTE.hud;
    ctx.fillText(line, W / 2, cardY + 26 + i * 27);
  });

  const pulse = 0.72 + Math.sin(f.time * 2.6) * 0.28;
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.shadowColor = 'rgba(255,180,90,0.8)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#ffe9c4';
  ctx.font = '800 20px "Segoe UI", system-ui, sans-serif';
  try { ctx.letterSpacing = '3px'; } catch { /* older canvas */ }
  ctx.fillText('PRESS ENTER OR CLICK TO TAKE OFF', W / 2, H * 0.925);
  ctx.restore();
  try { ctx.letterSpacing = '0px'; } catch { /* older canvas */ }
}

function drawEnd(ctx, f, W, H) {
  ctx.fillStyle = 'rgba(23,16,46,0.48)';
  ctx.fillRect(0, 0, W, H);

  const headings = {
    landed: ['TOUCHDOWN', 'The coast is lit, and so is the runway.'],
    ditched: ['DOWN IN ONE PIECE', 'A field landing is still a landing. Mostly.'],
    crashed: ['THE BEACONS GO DARK', 'The coast keeps its secrets tonight.'],
  };
  const [heading, sub] = headings[f.state] || headings.ditched;

  const cardW = Math.min(560, W * 0.88);
  const cardH = 330;
  const cardX = W / 2 - cardW / 2;
  const cardY = H * 0.5 - cardH / 2 - H * 0.06;
  ctx.fillStyle = 'rgba(23,16,46,0.82)';
  roundedRect(ctx, cardX, cardY, cardW, cardH, 20);
  ctx.fill();
  ctx.strokeStyle = f.state === 'landed' ? 'rgba(255,228,94,0.75)' : 'rgba(255,233,196,0.35)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = f.state === 'landed' ? PALETTE.ringNext : PALETTE.hud;
  ctx.font = `700 ${Math.round(clamp(W * 0.034, 26, 44))}px Georgia, "Times New Roman", serif`;
  try { ctx.letterSpacing = '4px'; } catch { /* older canvas */ }
  ctx.fillText(heading, W / 2, cardY + 52);
  try { ctx.letterSpacing = '0px'; } catch { /* older canvas */ }
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = 'italic 600 15px Georgia, "Times New Roman", serif';
  ctx.fillText(sub, W / 2, cardY + 88);

  const stats = [
    ['SCORE', `${f.score}`],
    ['BEACONS LIT', `${f.ringsTaken} / ${MISSION.rings}`],
    ['FLIGHT TIME', `${Math.floor(f.time / 60)}:${String(Math.floor(f.time % 60)).padStart(2, '0')}`],
    ['FUEL LEFT', `${Math.max(0, Math.ceil(f.fuel))}s`],
    ['DAMAGE', `${Math.round(f.damage)}%`],
  ];
  stats.forEach(([label, value], i) => {
    const y = cardY + 128 + i * 32;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '600 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillText(label, cardX + 56, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.hud;
    ctx.font = '700 18px "SF Mono", Consolas, monospace';
    ctx.fillText(value, cardX + cardW - 56, y);
    if (i < stats.length - 1) {
      ctx.strokeStyle = 'rgba(255,233,196,0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cardX + 56, y + 16);
      ctx.lineTo(cardX + cardW - 56, y + 16);
      ctx.stroke();
    }
  });

  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.ringNext;
  ctx.font = '800 16px "Segoe UI", system-ui, sans-serif';
  try { ctx.letterSpacing = '2.5px'; } catch { /* older canvas */ }
  ctx.fillText('PRESS R OR ENTER TO FLY AGAIN', W / 2, cardY + cardH - 28);
  try { ctx.letterSpacing = '0px'; } catch { /* older canvas */ }
}

// --------------------------------------------------------------- scene ---

/** Draw one complete frame: world, plane, HUD and any overlay. */
export function drawScene(ctx, f, course, W, H) {
  drawSky(ctx, f, W, H);

  // The world rolls against the bank; the sky and HUD do not.
  ctx.save();
  ctx.translate(W / 2, horizonY(f, H));
  ctx.rotate(-f.bank * 0.3);
  ctx.translate(-W / 2, -horizonY(f, H));

  drawClouds(ctx, f, W, H);
  drawRidge(ctx, f, W, H, 16, 0.92, PALETTE.farMountain, 1, 0.012);
  drawRidge(ctx, f, W, H, 34, 0.6, PALETTE.nearMountain, 7, 0.026);
  drawGround(ctx, f, W, H);
  drawFeatures(ctx, f, W, H);
  drawRunway(ctx, f, W, H, course);
  drawRings(ctx, f, W, H, course);
  ctx.restore();

  // Gust streaks whipping past the canopy when the crosswind bites.
  if (f.state === 'flying' && Math.abs(f.gust) > 13) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,233,196,0.4)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    const dir = Math.sign(f.gust);
    for (let i = 0; i < 9; i++) {
      const speed = 260 + hash01(i, 21) * 220;
      const sx = ((hash01(i, 23) * W + f.time * speed * dir) % (W + 160) + W + 160) % (W + 160) - 80;
      const sy = H * (0.3 + hash01(i, 27) * 0.42);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + dir * (26 + Math.abs(f.gust) * 1.5), sy + 3);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawPlane(ctx, f, W, H);

  // Gentle vignette to seat the scene.
  const vignette = ctx.createRadialGradient(W / 2, H * 0.52, H * 0.42, W / 2, H * 0.52, H * 0.95);
  vignette.addColorStop(0, 'rgba(16,10,36,0)');
  vignette.addColorStop(1, 'rgba(16,10,36,0.42)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);

  if (f.state === 'title') {
    drawTitle(ctx, f, W, H);
    return;
  }

  drawTopStrip(ctx, f, W);
  drawCompass(ctx, f, W);
  drawObjective(ctx, f, course, W);
  drawGauges(ctx, f, W, H);
  drawWarnings(ctx, f, W, H);

  if (f.state === 'landed' || f.state === 'ditched' || f.state === 'crashed') {
    drawEnd(ctx, f, W, H);
  }
}
