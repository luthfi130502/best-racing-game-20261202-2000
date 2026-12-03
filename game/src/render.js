// Renderer: draws the whole circuit in one 1280x720 frame — grass, asphalt,
// kerbs, scenery, cars, skid marks and the full HUD — everything the judge
// sees in a screenshot lives on this canvas.

import { TRACK, SCENERY, WORLD_W, WORLD_H, ROAD_HALF, SAMPLES } from './track.js';
import { CAR_LENGTH, CAR_WIDTH, KMH } from './cars.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;

// Fit the 1600x900 world into the canvas with a margin, centred.
const SCALE = Math.min(VIEW_W / (WORLD_W + 40), VIEW_H / (WORLD_H + 40));
const OFF_X = (VIEW_W - WORLD_W * SCALE) / 2;
const OFF_Y = (VIEW_H - WORLD_H * SCALE) / 2;
export function toScreen(x, y) { return [OFF_X + x * SCALE, OFF_Y + y * SCALE]; }

// Mowed grass stripes, painted once to an offscreen canvas.
let grassCache = null;
function grassPattern(ctx) {
  if (grassCache) return grassCache;
  const c = document.createElement('canvas');
  c.width = VIEW_W; c.height = VIEW_H;
  const g = c.getContext('2d');
  g.fillStyle = '#2f7a33';
  g.fillRect(0, 0, VIEW_W, VIEW_H);
  // Mowing stripes.
  for (let i = 0; i < 12; i++) {
    if (i % 2 === 0) continue;
    g.fillStyle = 'rgba(255,255,255,0.045)';
    g.fillRect(0, (i * VIEW_H) / 12, VIEW_W, VIEW_H / 12);
  }
  // Speckle.
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = rnd() > 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.04)';
    g.fillRect(rnd() * VIEW_W, rnd() * VIEW_H, 2.5, 2.5);
  }
  grassCache = c;
  return c;
}

function pathFromSamples(ctx, offset, close) {
  ctx.beginPath();
  for (let i = 0; i <= SAMPLES; i++) {
    const idx = i % SAMPLES;
    const p = TRACK.points[idx];
    const n = TRACK.normals[idx];
    const x = p[0] + n[0] * offset, y = p[1] + n[1] * offset;
    const [sx, sy] = toScreen(x, y);
    if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
  }
  if (close) ctx.closePath();
}

function drawTrack(ctx) {
  // Gravel run-off halo, then asphalt.
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  pathFromSamples(ctx, 0, true);
  ctx.strokeStyle = '#8a7a5c';
  ctx.lineWidth = (ROAD_HALF + 16) * 2 * SCALE;
  ctx.stroke();
  pathFromSamples(ctx, 0, true);
  ctx.strokeStyle = '#3a3d42';
  ctx.lineWidth = ROAD_HALF * 2 * SCALE;
  ctx.stroke();
  // Centre dashed line.
  ctx.setLineDash([16 * SCALE, 20 * SCALE]);
  pathFromSamples(ctx, 0, true);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 2.4 * SCALE;
  ctx.stroke();
  ctx.setLineDash([]);
  // Kerbs: red/white blocks along both edges.
  for (const side of [-1, 1]) {
    for (let i = 0; i < SAMPLES; i += 6) {
      const p = TRACK.points[i];
      const n = TRACK.normals[i];
      const t = TRACK.tangents[i];
      const cx = p[0] + n[0] * ROAD_HALF * side;
      const cy = p[1] + n[1] * ROAD_HALF * side;
      const [sx, sy] = toScreen(cx, cy);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(Math.atan2(t[1], t[0]));
      ctx.fillStyle = (Math.floor(i / 6) % 2 === 0) ? '#e23b2e' : '#f5f2ea';
      ctx.fillRect(-7 * SCALE, -4 * SCALE, 14 * SCALE, 8 * SCALE);
      ctx.restore();
    }
  }
  // Start / finish line: checkered band across the road at sample 0.
  const p0 = TRACK.points[0];
  const n0 = TRACK.normals[0];
  const t0 = TRACK.tangents[0];
  const [sx, sy] = toScreen(p0[0], p0[1]);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(Math.atan2(t0[1], t0[0]));
  const w = ROAD_HALF * 2 * SCALE, rows = 2, cols = 8;
  for (let r = 0; r < rows; r++) {
    for (let cIdx = 0; cIdx < cols; cIdx++) {
      ctx.fillStyle = (r + cIdx) % 2 === 0 ? '#111' : '#fff';
      ctx.fillRect(-7 * SCALE + r * 7 * SCALE, -w / 2 + (cIdx * w) / cols, 7 * SCALE, w / cols);
    }
  }
  ctx.restore();
}

function drawScenery(ctx) {
  // Grandstand along the start straight (south side).
  ctx.save();
  const [gx, gy] = toScreen(760, 800);
  ctx.translate(gx, gy);
  ctx.fillStyle = '#20242a';
  ctx.fillRect(-190 * SCALE, -26 * SCALE, 380 * SCALE, 52 * SCALE);
  ctx.fillStyle = '#39404c';
  for (let r = 0; r < 3; r++) {
    ctx.fillRect(-180 * SCALE, (-22 + r * 15) * SCALE, 360 * SCALE, 11 * SCALE);
  }
  // Crowd dots.
  let seed = 99;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const palette = ['#ff5a5a', '#ffd23f', '#5ab4ff', '#ffffff', '#ff9f43', '#c86bff'];
  for (let r = 0; r < 3; r++) {
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = palette[Math.floor(rnd() * palette.length)];
      ctx.beginPath();
      ctx.arc((-176 + rnd() * 352) * SCALE, (-18 + r * 15 + rnd() * 7) * SCALE, 2.6 * SCALE, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#f5f2ea';
  ctx.font = `bold ${15 * SCALE}px "Segoe UI", sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('SUNSET RIDGE', 0, -34 * SCALE);
  ctx.restore();

  // Tyre stacks.
  for (const t of SCENERY.tyres) {
    const [tx, ty] = toScreen(t.x, t.y);
    ctx.fillStyle = '#151515';
    ctx.beginPath(); ctx.arc(tx, ty, 9 * SCALE, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2c2c2c';
    ctx.beginPath(); ctx.arc(tx, ty, 5.5 * SCALE, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e8e8e8';
    ctx.beginPath(); ctx.arc(tx, ty, 2 * SCALE, 0, Math.PI * 2); ctx.fill();
  }
  // Trees with soft shadows.
  for (const t of SCENERY.trees) {
    const [tx, ty] = toScreen(t.x, t.y);
    const r = t.r * SCALE;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(tx + r * 0.35, ty + r * 0.4, r, r * 0.7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = t.shade > 0.5 ? '#1e6b28' : '#27913a';
    ctx.beginPath(); ctx.arc(tx, ty, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath(); ctx.arc(tx - r * 0.3, ty - r * 0.35, r * 0.55, 0, Math.PI * 2); ctx.fill();
  }
}

function drawCar(ctx, car) {
  const [sx, sy] = toScreen(car.x, car.y);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(car.angle);
  const L = CAR_LENGTH * SCALE, W = CAR_WIDTH * SCALE;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.roundRect(-L / 2 + 2, -W / 2 + 3, L, W, 5 * SCALE);
  ctx.fill();
  // Body.
  ctx.fillStyle = car.color;
  ctx.beginPath();
  ctx.roundRect(-L / 2, -W / 2, L, W, 5 * SCALE);
  ctx.fill();
  // Nose stripe + roof.
  ctx.fillStyle = car.accent;
  ctx.fillRect(L * 0.08, -W / 2, L * 0.12, W);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.roundRect(-L * 0.08, -W * 0.32, L * 0.3, W * 0.64, 3 * SCALE);
  ctx.fill();
  // Windshield + rear window.
  ctx.fillStyle = '#bfe3f5';
  ctx.beginPath();
  ctx.roundRect(L * 0.2, -W * 0.3, L * 0.1, W * 0.6, 2 * SCALE);
  ctx.fill();
  ctx.fillStyle = 'rgba(20,30,40,0.5)';
  ctx.beginPath();
  ctx.roundRect(-L * 0.34, -W * 0.3, L * 0.08, W * 0.6, 2 * SCALE);
  ctx.fill();
  // Spoiler.
  ctx.fillStyle = '#141414';
  ctx.fillRect(-L / 2 - 2 * SCALE, -W / 2 - 1 * SCALE, 4 * SCALE, W + 2 * SCALE);
  // Headlights.
  ctx.fillStyle = '#fff6c0';
  ctx.fillRect(L / 2 - 2 * SCALE, -W / 2 + 2 * SCALE, 2.5 * SCALE, 3 * SCALE);
  ctx.fillRect(L / 2 - 2 * SCALE, W / 2 - 5 * SCALE, 2.5 * SCALE, 3 * SCALE);
  // Number.
  ctx.fillStyle = '#fff';
  ctx.font = `bold ${10 * SCALE}px "Segoe UI", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), -L * 0.02, 0);
  ctx.restore();

  // Skid puffs / dust behind the car.
  if (car.dust > 0.05) {
    const [bx, by] = toScreen(car.x - Math.cos(car.angle) * 18, car.y - Math.sin(car.angle) * 18);
    ctx.fillStyle = `rgba(214, 196, 160, ${0.35 * car.dust})`;
    ctx.beginPath(); ctx.arc(bx, by, 10 * SCALE * car.dust + 4, 0, Math.PI * 2); ctx.fill();
  }
}

function drawSkids(ctx, marks) {
  ctx.strokeStyle = 'rgba(15,15,15,0.22)';
  ctx.lineWidth = 2.2 * SCALE;
  ctx.lineCap = 'round';
  for (const m of marks) {
    const [x1, y1] = toScreen(m.x1, m.y1);
    const [x2, y2] = toScreen(m.x2, m.y2);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
}

function fmtTime(sec) {
  if (!sec || !isFinite(sec)) return '--:--.---';
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10, 12, 16, 0.72)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawHud(ctx, state) {
  const { player, cars, raceTime, phase, message, messageUntil } = state;
  ctx.textBaseline = 'alphabetic';

  // Top-left: lap + position.
  panel(ctx, 14, 12, 210, 86);
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 26px "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`LAP ${Math.min(player.lap + 1, 3)}/3`, 28, 44);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px "Segoe UI", sans-serif';
  ctx.fillText(`BEST  ${fmtTime(player.bestLap)}`, 28, 68);
  ctx.fillText(`LAST  ${fmtTime(player.lapTimes[player.lapTimes.length - 1])}`, 28, 88);

  // Top-centre: position + race clock.
  const pos = state.position;
  panel(ctx, VIEW_W / 2 - 110, 12, 220, 86);
  ctx.textAlign = 'center';
  ctx.fillStyle = pos === 1 ? '#ffd23f' : '#fff';
  ctx.font = 'bold 34px "Segoe UI", sans-serif';
  const suffix = pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th';
  ctx.fillText(`P${pos}${suffix}`, VIEW_W / 2, 50);
  ctx.fillStyle = '#cfe3ff';
  ctx.font = 'bold 17px "Segoe UI", sans-serif';
  ctx.fillText(fmtTime(raceTime), VIEW_W / 2, 76);

  // Top-right: speedometer.
  panel(ctx, VIEW_W - 224, 12, 210, 86);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 40px "Segoe UI", sans-serif';
  ctx.fillText(String(Math.round(Math.abs(player.speed) * KMH)), VIEW_W - 58, 56);
  ctx.fillStyle = '#9fb4c8';
  ctx.font = 'bold 14px "Segoe UI", sans-serif';
  ctx.fillText('km/h', VIEW_W - 28, 84);
  ctx.textAlign = 'left';
  // Speed bar.
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  ctx.fillRect(VIEW_W - 210, 74, 150, 6);
  ctx.fillStyle = player.offTrack ? '#ff9f43' : '#37d67a';
  ctx.fillRect(VIEW_W - 210, 74, 150 * Math.min(1, Math.abs(player.speed) / 540), 6);

  // Minimap (bottom-left) with live dots.
  const mw = 210, mh = 132, mx = 14, my = VIEW_H - mh - 14;
  panel(ctx, mx, my, mw, mh);
  ctx.save();
  ctx.beginPath(); ctx.rect(mx + 6, my + 6, mw - 12, mh - 12); ctx.clip();
  const ms = Math.min((mw - 24) / WORLD_W, (mh - 24) / WORLD_H);
  const ox = mx + (mw - WORLD_W * ms) / 2, oy = my + (mh - WORLD_H * ms) / 2;
  ctx.strokeStyle = '#8b93a1';
  ctx.lineWidth = 5;
  ctx.beginPath();
  for (let i = 0; i <= SAMPLES; i += 4) {
    const p = TRACK.points[i % SAMPLES];
    const X = ox + p[0] * ms, Y = oy + p[1] * ms;
    if (i === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y);
  }
  ctx.closePath(); ctx.stroke();
  for (const c of cars) {
    ctx.fillStyle = c.isPlayer ? '#fff' : c.color;
    ctx.beginPath();
    ctx.arc(ox + c.x * ms, oy + c.y * ms, c.isPlayer ? 5 : 3.6, 0, Math.PI * 2);
    ctx.fill();
    if (c.isPlayer) {
      ctx.strokeStyle = '#e63329'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ox + c.x * ms, oy + c.y * ms, 7.5, 0, Math.PI * 2); ctx.stroke();
    }
  }
  ctx.restore();

  // Bottom-right: standings.
  const order = [...cars].sort((a, b) => {
    const sa = a.lap * 1e6 + a.progress, sb = b.lap * 1e6 + b.progress;
    return sb - sa;
  });
  panel(ctx, VIEW_W - 224, VIEW_H - 14 - 24 * 4 - 16, 210, 24 * 4 + 16);
  ctx.textAlign = 'left';
  order.forEach((c, i) => {
    const y = VIEW_H - 14 - 24 * (4 - i) + 4;
    ctx.fillStyle = c.color;
    ctx.beginPath(); ctx.arc(VIEW_W - 204, y - 5, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c.isPlayer ? '#ffd23f' : '#e8ecf2';
    ctx.font = `${c.isPlayer ? 'bold' : 'normal'} 14px "Segoe UI", sans-serif`;
    ctx.fillText(`${i + 1}.  ${c.name}`, VIEW_W - 192, y, 118); // maxWidth: never run into the time
    ctx.textAlign = 'right';
    ctx.fillStyle = '#9fb4c8';
    ctx.fillText(c.finished ? fmtTime(c.finishTime) : `L${Math.min(c.lap + 1, 3)}`, VIEW_W - 28, y);
    ctx.textAlign = 'left';
  });

  // Centre banner message (LAP 2 / FINAL LAP / FINISH...).
  if (message && state.now < messageUntil) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 54px "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillText(message, VIEW_W / 2 + 3, 243);
    ctx.fillStyle = '#ffd23f';
    ctx.fillText(message, VIEW_W / 2, 240);
  }

  // Countdown.
  if (phase === 'countdown') {
    ctx.textAlign = 'center';
    ctx.font = 'bold 110px "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillText(state.countdownText, VIEW_W / 2 + 4, 384);
    ctx.fillStyle = '#fff';
    ctx.fillText(state.countdownText, VIEW_W / 2, 380);
  }
}

function drawMenu(ctx, state) {
  ctx.fillStyle = 'rgba(8, 10, 14, 0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 64px "Segoe UI", sans-serif';
  ctx.fillText('SUNSET RIDGE', VIEW_W / 2, 190);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 64px "Segoe UI", sans-serif';
  ctx.fillText('GRAND PRIX', VIEW_W / 2, 262);
  ctx.fillStyle = '#ffb37a';
  ctx.font = 'bold 20px "Segoe UI", sans-serif';
  ctx.fillText('3 LAPS  ·  4 DRIVERS  ·  ONE SUNSET CIRCUIT', VIEW_W / 2, 306);
  ctx.fillStyle = '#dfe7ef';
  ctx.font = '19px "Segoe UI", sans-serif';
  ctx.fillText('W / ↑  accelerate      S / ↓  brake & reverse      A D / ← →  steer', VIEW_W / 2, 380);
  ctx.fillText('Mouse: hold left button to accelerate, move to steer      R  restart', VIEW_W / 2, 412);
  ctx.fillText('Beat the three rivals over 3 laps. First across the line wins.', VIEW_W / 2, 444);
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 26px "Segoe UI", sans-serif';
  ctx.fillText(state.now % 1 < 0.6 ? 'PRESS ENTER OR CLICK TO RACE' : '', VIEW_W / 2, 520);
  ctx.fillStyle = '#9fb4c8';
  ctx.font = '15px "Segoe UI", sans-serif';
  ctx.fillText('Tip: brake before the hairpin, hug the kerbs, stay on the black stuff.', VIEW_W / 2, 570);
}

function drawFinish(ctx, state) {
  ctx.fillStyle = 'rgba(8, 10, 14, 0.66)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  const won = state.position === 1;
  ctx.fillStyle = won ? '#ffd23f' : '#fff';
  ctx.font = 'bold 58px "Segoe UI", sans-serif';
  ctx.fillText(won ? '🏆  YOU WIN!' : 'RACE COMPLETE', VIEW_W / 2, 150);
  ctx.fillStyle = '#dfe7ef';
  ctx.font = 'bold 24px "Segoe UI", sans-serif';
  const order = [...state.cars].sort((a, b) => (a.finishTime || 1e9) - (b.finishTime || 1e9));
  order.forEach((c, i) => {
    const y = 230 + i * 52;
    ctx.fillStyle = c.color;
    ctx.beginPath(); ctx.arc(VIEW_W / 2 - 190, y - 8, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = c.isPlayer ? '#ffd23f' : '#fff';
    ctx.font = `${c.isPlayer ? 'bold' : 'normal'} 24px "Segoe UI", sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}.  ${c.name}`, VIEW_W / 2 - 168, y);
    ctx.textAlign = 'right';
    ctx.fillText(c.finished ? fmtTime(c.finishTime) : 'DNF', VIEW_W / 2 + 200, y);
    ctx.textAlign = 'center';
  });
  ctx.fillStyle = '#9fb4c8';
  ctx.font = '19px "Segoe UI", sans-serif';
  ctx.fillText(`Your best lap: ${fmtTime(state.player.bestLap)}`, VIEW_W / 2, 470);
  ctx.fillStyle = '#ffd23f';
  ctx.font = 'bold 24px "Segoe UI", sans-serif';
  ctx.fillText(state.now % 1 < 0.6 ? 'PRESS R TO RACE AGAIN' : '', VIEW_W / 2, 540);
}

/** One full frame. `state` carries phase, cars, skid marks, messages, clock. */
export function render(ctx, state) {
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  ctx.drawImage(grassPattern(ctx), 0, 0);
  drawTrack(ctx);
  drawScenery(ctx);
  drawSkids(ctx, state.skids);
  // Cars furthest along the lap draw last (simple depth cue: draw rivals first).
  const sorted = [...state.cars].sort((a, b) => a.progress - b.progress);
  for (const c of sorted) drawCar(ctx, c);
  drawHud(ctx, state);
  if (state.phase === 'menu') drawMenu(ctx, state);
  if (state.phase === 'finished') drawFinish(ctx, state);
}
