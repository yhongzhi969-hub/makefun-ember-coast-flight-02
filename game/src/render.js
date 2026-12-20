// Renderer: chase view along a dusk coastline.
// Perspective is hand-rolled: world objects project by depth, the
// horizon tilts with bank and slides with pitch, and the aircraft
// sits in frame with lit instruments, HUD altitude/speed/heading,
// a sea-gust indicator and the next lighthouse beacon ahead.
import { PALETTE, MISSION, CONTROLS_TEXT } from './config.js';
import { fieldColor, ridgeHeight, groundFeatures, clouds } from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function project(f, W, H, wx, walt, wdist) {
  const depth = wdist - f.dist;
  if (depth < 12) return null;
  const horizon = H * 0.46 + f.pitch * H * 0.16;
  const scale = 620 / depth;
  return {
    x: W / 2 + (wx - f.x) * scale,
    y: horizon + (f.alt - walt) * scale * 0.62,
    scale, depth, horizon,
  };
}

function sky(ctx, f, W, H) {
  const horizon = H * 0.46 + f.pitch * H * 0.16;
  const g = ctx.createLinearGradient(0, 0, 0, horizon + 60);
  g.addColorStop(0, PALETTE.skyTop);
  g.addColorStop(0.62, PALETTE.skyMid);
  g.addColorStop(1, PALETTE.skyLow);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, horizon + 62);
  // Ember sun sinking toward the sea, with a soft halo.
  const sunX = W * 0.72 - f.x * 0.02, sunY = horizon - H * 0.17;
  const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
  halo.addColorStop(0, 'rgba(255,217,160,0.95)');
  halo.addColorStop(1, 'rgba(255,217,160,0)');
  ctx.fillStyle = halo; ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.fillStyle = PALETTE.sun;
  ctx.beginPath(); ctx.arc(sunX, sunY, 34, 0, 7); ctx.fill();
  return horizon;
}

function mountains(ctx, f, W, horizon, seed, colour, lift) {
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.moveTo(-40, horizon + 4);
  for (let x = -40; x <= W + 40; x += 26) {
    const off = x + f.x * (seed === 1 ? 0.05 : 0.11) + f.dist * 0.004;
    ctx.lineTo(x, horizon - ridgeHeight(off, seed) * lift
      + f.bank * (x - W / 2) * 0.12);
  }
  ctx.lineTo(W + 40, horizon + 4); ctx.closePath(); ctx.fill();
}

function ground(ctx, f, W, H, horizon) {
  // Base coat: dark coastal water-meadow meets the ridge line.
  ctx.fillStyle = '#1d5f63'; ctx.fillRect(0, horizon, W, H - horizon);
  const rows = 30;
  for (let r = rows - 1; r >= 0; r--) {
    const depthNear = 40 + Math.pow(r / rows, 2.4) * 26000;
    const depthFar = 40 + Math.pow((r + 1) / rows, 2.4) * 26000;
    const yNear = horizon + (f.alt + 130) * 620 / depthNear * 0.62;
    const yFar = horizon + (f.alt + 130) * 620 / depthFar * 0.62;
    if (yFar > H + 40) continue;
    const worldRow = Math.floor((f.dist + depthNear) / 260);
    const cols = 26;
    for (let c = -2; c < cols; c++) {
      const wx = (c - cols / 2) * 340;
      const x1 = W / 2 + (wx - f.x) * 620 / depthNear;
      const x2 = W / 2 + (wx + 340 - f.x) * 620 / depthNear;
      const x3 = W / 2 + (wx + 340 - f.x) * 620 / depthFar;
      const x4 = W / 2 + (wx - f.x) * 620 / depthFar;
      ctx.fillStyle = fieldColor(worldRow, c + Math.floor(f.x / 340));
      ctx.beginPath();
      ctx.moveTo(x1, yNear); ctx.lineTo(x2, yNear);
      ctx.lineTo(x3, yFar); ctx.lineTo(x4, yFar);
      ctx.closePath(); ctx.fill();
    }
  }
  // A tidal channel bends through the marsh toward the horizon.
  ctx.strokeStyle = PALETTE.river; ctx.lineCap = 'round';
  for (let d = 120; d < 5200; d += 160) {
    const a = project(f, W, H,
      Math.sin((f.dist + d) * 0.00045) * 900 - 500, 0, f.dist + d);
    const b = project(f, W, H,
      Math.sin((f.dist + d + 160) * 0.00045) * 900 - 500, 0, f.dist + d + 160);
    if (!a || !b) continue;
    ctx.lineWidth = Math.max(1, 26 * a.scale);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
}

function features(ctx, f, W, H) {
  for (const feat of groundFeatures(f.dist, 16).reverse()) {
    const p = project(f, W, H, feat.x, 0, feat.dist);
    if (!p || p.x < -160 || p.x > W + 160) continue;
    const s = p.scale * feat.size;
    if (feat.kind === 'trees') {
      for (let i = 0; i < 5; i++) {
        const tx = p.x + (i - 2) * 26 * s, th = (46 + (i % 3) * 16) * s;
        ctx.fillStyle = '#14423e';
        ctx.beginPath();
        ctx.moveTo(tx, p.y - th); ctx.lineTo(tx - 15 * s, p.y);
        ctx.lineTo(tx + 15 * s, p.y); ctx.fill();
      }
    } else if (feat.kind === 'barn') {
      // Coastguard cottage with a lit window.
      ctx.fillStyle = '#e8dcc4';
      ctx.fillRect(p.x - 34 * s, p.y - 34 * s, 68 * s, 34 * s);
      ctx.fillStyle = '#8a3b34';
      ctx.beginPath();
      ctx.moveTo(p.x - 40 * s, p.y - 34 * s); ctx.lineTo(p.x, p.y - 58 * s);
      ctx.lineTo(p.x + 40 * s, p.y - 34 * s); ctx.fill();
      ctx.fillStyle = '#ffd94d';
      ctx.fillRect(p.x - 8 * s, p.y - 24 * s, 16 * s, 16 * s);
    } else {
      ctx.strokeStyle = '#e8e2d4'; ctx.lineWidth = Math.max(1, 4 * s);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 92 * s); ctx.stroke();
      for (let i = 0; i < 3; i++) {
        const a = f.time * 1.4 + i * 2.09;
        ctx.beginPath(); ctx.moveTo(p.x, p.y - 92 * s);
        ctx.lineTo(p.x + Math.cos(a) * 40 * s,
          p.y - 92 * s + Math.sin(a) * 40 * s); ctx.stroke();
      }
    }
  }
}

function cloudLayer(ctx, f, W, H) {
  for (const c of clouds(f.dist).reverse()) {
    const p = project(f, W, H, c.x, c.alt, c.dist);
    if (!p) continue;
    ctx.fillStyle = 'rgba(255,224,196,0.82)';
    for (let i = 0; i < 5; i++) {
      const r = c.puff * p.scale * (0.55 + (i % 3) * 0.22);
      ctx.beginPath();
      ctx.ellipse(p.x + (i - 2) * r * 0.95, p.y + (i % 2) * r * 0.24,
        r, r * 0.42, 0, 0, 7);
      ctx.fill();
    }
  }
}

function runway(ctx, f, W, H, course) {
  const start = course.runwayDist, end = start + MISSION.runwayLength;
  const a = project(f, W, H, -95, 0, start), b = project(f, W, H, 95, 0, start);
  const c = project(f, W, H, 95, 0, end), d = project(f, W, H, -95, 0, end);
  if (!a || !b || !c || !d) return;
  ctx.fillStyle = PALETTE.runway;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  ctx.lineTo(c.x, c.y); ctx.lineTo(d.x, d.y);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#f5f2e6'; ctx.setLineDash([18, 22]); ctx.lineWidth = 4;
  const m1 = project(f, W, H, 0, 0, start), m2 = project(f, W, H, 0, 0, end);
  ctx.beginPath(); ctx.moveTo(m1.x, m1.y); ctx.lineTo(m2.x, m2.y); ctx.stroke();
  ctx.setLineDash([]);
  // Threshold bars and edge lights, lit for the dusk arrival.
  for (let i = -3; i <= 3; i++) {
    const p = project(f, W, H, i * 24, 0, start + 60);
    if (p) {
      ctx.fillStyle = '#f5f2e6';
      ctx.fillRect(p.x - 5 * p.scale, p.y - 3, 10 * p.scale, 5);
    }
  }
  for (let dist = start; dist < end; dist += 260) {
    for (const side of [-105, 105]) {
      const p = project(f, W, H, side, 0, dist);
      if (!p) continue;
      ctx.fillStyle = '#ffe9a3';
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(1.6, 5 * p.scale), 0, 7); ctx.fill();
    }
  }
}

function rings(ctx, f, W, H, course) {
  for (let i = course.rings.length - 1; i >= f.ringsTaken; i--) {
    const ring = course.rings[i];
    const p = project(f, W, H, ring.x, ring.alt, ring.dist);
    if (!p) continue;
    const r = MISSION.ringRadius * 2.1 * p.scale;
    const next = i === f.ringsTaken;
    ctx.strokeStyle = next ? PALETTE.ringNext : PALETTE.ring;
    ctx.lineWidth = clamp(15 * p.scale, 2, 17);
    ctx.globalAlpha = next ? 1 : 0.55;
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.94, 0, 0, 7); ctx.stroke();
    ctx.globalAlpha = 0.35; ctx.lineWidth *= 2.1;
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.94, 0, 0, 7); ctx.stroke();
    ctx.globalAlpha = 1;
    if (next) {
      ctx.fillStyle = '#fff7dd';
      ctx.font = `700 ${clamp(30 * p.scale, 13, 30)}px system-ui`;
      ctx.textAlign = 'center';
      ctx.fillText(`BEACON ${i + 1}`, p.x, p.y - r - 14);
      // Guide chevrons point the pilot at the gate.
      ctx.fillStyle = PALETTE.ringNext;
      for (let k = 0; k < 3; k++) {
        const cy = p.y + r + 26 + k * 20 + Math.sin(f.time * 5 - k) * 4;
        ctx.beginPath();
        ctx.moveTo(p.x - 15, cy); ctx.lineTo(p.x + 15, cy);
        ctx.lineTo(p.x, cy + 13); ctx.fill();
      }
    }
  }
}

function aircraft(ctx, f, W, H) {
  const cx = W / 2, cy = H * 0.68 + Math.sin(f.time * 2.1) * 4;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(-f.bank * 0.72);
  // Shadow-side wing, fuselage, tail, near wing: a built monoplane.
  ctx.fillStyle = '#b8b0a0';
  ctx.beginPath();
  ctx.moveTo(-8, 6); ctx.lineTo(-252, 44); ctx.lineTo(-262, 66);
  ctx.lineTo(-16, 40); ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.fuselage;
  ctx.beginPath();
  ctx.moveTo(0, -118); ctx.quadraticCurveTo(30, -70, 27, 8);
  ctx.quadraticCurveTo(24, 66, 9, 96); ctx.lineTo(-9, 96);
  ctx.quadraticCurveTo(-24, 66, -27, 8);
  ctx.quadraticCurveTo(-30, -70, 0, -118);
  ctx.fill();
  ctx.fillStyle = PALETTE.trim; ctx.fillRect(-27, -6, 54, 13);
  // Canopy glass with an ember glint.
  ctx.fillStyle = PALETTE.glass;
  ctx.beginPath(); ctx.ellipse(0, -34, 17, 34, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-6, -48, 6, 17, -0.3, 0, 7); ctx.fill();
  // Tailplane and fin.
  ctx.fillStyle = PALETTE.wing;
  ctx.beginPath();
  ctx.moveTo(-8, 78); ctx.lineTo(-96, 104); ctx.lineTo(-92, 120);
  ctx.lineTo(-8, 100); ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(8, 78); ctx.lineTo(96, 104); ctx.lineTo(92, 120);
  ctx.lineTo(8, 100); ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.fuselage;
  ctx.beginPath();
  ctx.moveTo(0, 58); ctx.lineTo(7, 108); ctx.lineTo(-7, 108);
  ctx.closePath(); ctx.fill();
  // Near wing with cream tip and aileron line.
  ctx.fillStyle = PALETTE.wing;
  ctx.beginPath();
  ctx.moveTo(10, 2); ctx.lineTo(258, 40); ctx.lineTo(268, 64);
  ctx.lineTo(18, 40); ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.fuselage;
  ctx.beginPath();
  ctx.moveTo(222, 33); ctx.lineTo(258, 40); ctx.lineTo(268, 64);
  ctx.lineTo(230, 58); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(36,27,77,0.45)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(60, 30); ctx.lineTo(238, 58); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-60, 32); ctx.lineTo(-238, 58); ctx.stroke();
  // Propeller blur disc at the nose.
  ctx.fillStyle = 'rgba(240,240,235,0.20)';
  ctx.beginPath(); ctx.ellipse(0, -122, 74, 13, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(60,60,66,0.55)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, -122, 74, 13, 0, 0, 7); ctx.stroke();
  ctx.restore();
}

function gauge(ctx, x, y, r, label, value, frac, warn) {
  ctx.fillStyle = 'rgba(16,12,34,0.88)';
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = warn ? PALETTE.warn : PALETTE.hudDim; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + i * Math.PI * 1.5 / 10;
    ctx.strokeStyle = PALETTE.hudDim; ctx.lineWidth = i % 5 === 0 ? 3 : 1;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 9), y + Math.sin(a) * (r - 9));
    ctx.lineTo(x + Math.cos(a) * (r - 3), y + Math.sin(a) * (r - 3));
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = warn ? PALETTE.warn : '#ffd94d';
  ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(a) * (r - 13), y + Math.sin(a) * (r - 13));
  ctx.stroke();
  ctx.fillStyle = PALETTE.hud; ctx.textAlign = 'center';
  ctx.font = `700 ${Math.round(r * 0.34)}px system-ui`;
  ctx.fillText(value, x, y + r * 0.52);
  ctx.font = `600 ${Math.round(r * 0.22)}px system-ui`;
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText(label, x, y + r * 0.8);
}

function hud(ctx, f, W, H, course) {
  // Top strip: altitude, speed, heading — the pilot's three numbers.
  ctx.fillStyle = 'rgba(14,10,30,0.62)'; ctx.fillRect(0, 0, W, 58);
  ctx.textAlign = 'left'; ctx.fillStyle = PALETTE.hud;
  ctx.font = '700 27px ui-monospace, monospace';
  ctx.fillText(`ALT ${String(Math.round(f.alt)).padStart(4, '0')} FT`, 26, 39);
  ctx.fillText(`SPD ${Math.round(f.speed)} KT`, 300, 39);
  ctx.fillText(`HDG ${String(Math.round(f.heading)).padStart(3, '0')}°`, 540, 39);
  ctx.fillText(`BEACONS ${Math.min(f.ringsTaken, MISSION.rings)}/${MISSION.rings}`, 790, 39);
  ctx.fillText(`SCORE ${f.score}`, 1010, 39);
  // Compass tape under the strip.
  ctx.font = '600 15px ui-monospace, monospace'; ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 15) {
    const hdg = ((Math.round(f.heading / 15) * 15 + d) % 360 + 360) % 360;
    const x = W / 2 + d * 5.2;
    ctx.fillStyle = d === 0 ? '#ffd94d' : PALETTE.hudDim;
    ctx.fillText(hdg === 0 ? 'N' : hdg === 90 ? 'E' : hdg === 180 ? 'S'
      : hdg === 270 ? 'W' : String(Math.round(hdg / 10)), x, 82);
  }
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 8, 88); ctx.lineTo(W / 2 + 8, 88);
  ctx.lineTo(W / 2, 99); ctx.fill();
  // Objective line: next beacon, or the strip once all are lit.
  const ring = course.rings[f.ringsTaken];
  ctx.font = '700 21px system-ui'; ctx.fillStyle = '#fff7dd';
  const objective = ring
    ? `Next beacon ${Math.max(0, Math.round(ring.dist - f.dist))} m — line up the golden gate`
    : `All beacons lit — land on the strip ${Math.max(0, Math.round(course.runwayDist - f.dist))} m ahead`;
  ctx.fillText(objective, W / 2, 128);
  // Sea-gust indicator: arrow shows which way the wind is pushing.
  const gust = Math.round(f.gust || 0);
  ctx.font = '700 18px ui-monospace, monospace';
  ctx.fillStyle = Math.abs(gust) > 16 ? PALETTE.warn : PALETTE.hudDim;
  ctx.fillText(`GUST ${gust > 0 ? '>>>' : gust < 0 ? '<<<' : '---'} ${Math.abs(gust)}`,
    W / 2, 156);
  if (f.speed < 70 && f.alt > 30) {
    ctx.fillStyle = PALETTE.warn; ctx.font = '800 30px system-ui';
    if (Math.floor(f.time * 2) % 2 === 0) {
      ctx.fillText('STALL — nose down, add throttle', W / 2, 196);
    }
  }
  if (f.message && f.time < f.messageUntil) {
    ctx.fillStyle = '#ffd94d'; ctx.font = '800 34px system-ui';
    ctx.fillText(f.message, W / 2, H * 0.3);
  }
  // Instrument cluster, lit like a real panel at dusk.
  gauge(ctx, 92, H - 92, 66, 'AIRSPEED', String(Math.round(f.speed)),
    f.speed / 240, f.speed < 70);
  gauge(ctx, 244, H - 92, 66, 'ALTITUDE', String(Math.round(f.alt)),
    f.alt / 1400, false);
  gauge(ctx, W - 244, H - 92, 66, 'FUEL', `${Math.round(f.fuel)}s`,
    f.fuel / MISSION.fuelSeconds, f.fuel < 25);
  gauge(ctx, W - 92, H - 92, 66, 'DAMAGE', `${Math.round(f.damage)}%`,
    f.damage / 100, f.damage > 55);
  // Throttle bar between the clusters.
  ctx.fillStyle = 'rgba(16,12,34,0.8)';
  ctx.fillRect(W / 2 - 130, H - 44, 260, 20);
  ctx.fillStyle = '#ffd94d';
  ctx.fillRect(W / 2 - 126, H - 40, 252 * f.throttle, 12);
  ctx.fillStyle = PALETTE.hud; ctx.font = '600 14px system-ui';
  ctx.fillText('THROTTLE', W / 2, H - 52);
}

function overlay(ctx, f, W, H) {
  if (f.state === 'flying') return;
  ctx.fillStyle = 'rgba(10,8,26,0.55)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  if (f.state === 'title') {
    ctx.fillStyle = '#fff7dd'; ctx.font = '900 84px system-ui';
    ctx.fillText('EMBER COAST', W / 2, H * 0.3);
    ctx.fillStyle = '#ffd94d'; ctx.font = '800 40px system-ui';
    ctx.fillText('— BEACON RUN —', W / 2, H * 0.3 + 58);
    ctx.fillStyle = PALETTE.hud; ctx.font = '600 24px system-ui';
    ctx.fillText('Ten lighthouse beacons along a dusk coast, one strip home.',
      W / 2, H * 0.3 + 112);
    ctx.font = '500 21px system-ui';
    CONTROLS_TEXT.forEach((line, i) =>
      ctx.fillText(line, W / 2, H * 0.62 + i * 34));
    ctx.fillStyle = '#ffd94d'; ctx.font = '800 30px system-ui';
    if (Math.floor(f.time * 1.6) % 2 === 0) {
      ctx.fillText('PRESS ENTER OR CLICK TO TAKE OFF', W / 2, H * 0.82);
    }
    return;
  }
  const titles = {
    landed: 'TOUCHDOWN — sortie complete',
    ditched: 'DOWN IN THE MARSH — walk home',
    crashed: 'AIRFRAME LOST',
  };
  ctx.fillStyle = f.state === 'landed' ? '#b8f7a3' : PALETTE.warn;
  ctx.font = '900 56px system-ui';
  ctx.fillText(titles[f.state] || f.state, W / 2, H * 0.38);
  ctx.fillStyle = '#fff7dd'; ctx.font = '700 30px system-ui';
  const ringsHit = Math.min(f.ringsTaken, MISSION.rings);
  ctx.fillText(`Beacons ${ringsHit}/${MISSION.rings}   Score ${f.score}   ` +
    `Fuel left ${Math.round(f.fuel)}s   Damage ${Math.round(f.damage)}%`,
    W / 2, H * 0.38 + 58);
  ctx.fillStyle = '#ffd94d'; ctx.font = '800 27px system-ui';
  ctx.fillText('PRESS R OR CLICK TO FLY AGAIN', W / 2, H * 0.38 + 122);
}

export function drawScene(ctx, f, course, W, H) {
  ctx.save();
  if (f.shake > 0) {
    ctx.translate((Math.random() - 0.5) * f.shake * 9,
      (Math.random() - 0.5) * f.shake * 9);
  }
  const horizon = sky(ctx, f, W, H);
  mountains(ctx, f, W, horizon, 1, PALETTE.farMountain, 1);
  mountains(ctx, f, W, horizon, 2, PALETTE.nearMountain, 0.62);
  ground(ctx, f, W, H, horizon);
  runway(ctx, f, W, H, course);
  features(ctx, f, W, H);
  rings(ctx, f, W, H, course);
  cloudLayer(ctx, f, W, H);
  aircraft(ctx, f, W, H);
  ctx.restore();
  hud(ctx, f, W, H, course);
  overlay(ctx, f, W, H);
}
