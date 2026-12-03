// Sunset Ridge Grand Prix — game entry point.
// States: menu -> countdown -> racing -> finished. Keyboard + mouse.
// ?shot=start|play|end stages the game for a screenshot (the same code path
// the player sees, driven by the autopilot so the shot shows a real race).

import { TRACK, SAMPLES, TOTAL_LAPS, WORLD_W, WORLD_H } from './track.js';
import { makeCar, stepCar, aiInput, racePosition, KMH } from './cars.js';
import { render, VIEW_W, VIEW_H } from './render.js';
import { unlockAudio, updateEngine, countdownBeeps, fanfare } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const DRIVERS = [
  { name: 'YOU', color: '#e63329', accent: '#ffffff', number: 7, isPlayer: true, aiSpeed: 1 },
  { name: 'MARA VOSS', color: '#2f7fe0', accent: '#bfe0ff', number: 12, aiSpeed: 0.965, aiOffset: -14 },
  { name: 'KITO REYES', color: '#f2b705', accent: '#fff3c0', number: 23, aiSpeed: 0.945, aiOffset: 12 },
  { name: 'LENA OKAFOR', color: '#8a4fd0', accent: '#e3c8ff', number: 41, aiSpeed: 0.925, aiOffset: -6 },
];

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot'); // start | play | end — null in normal play

const state = {
  phase: 'menu',           // menu | countdown | racing | finished
  cars: [],
  player: null,
  skids: [],
  now: 0,                  // wall clock since load (s)
  raceTime: 0,             // race clock (s), runs only while racing
  countdown: 0,            // seconds left in countdown
  countdownText: '3',
  lastBeep: 0,
  message: '',
  messageUntil: 0,
  position: 4,
  finishAt: 0,             // raceTime when the results screen opens
  autopilot: false,        // shot modes drive the player car with the AI
};

const keys = {};
let mouse = { down: false, x: VIEW_W / 2 };
let prevPlayerPos = null;

function gridSpot(i) {
  // Staggered grid behind the start line: two columns, rivals ahead,
  // the player last so there is a race to win.
  const back = [42, 6, 18, 30][i];
  const idx = (SAMPLES - back + SAMPLES) % SAMPLES;
  const p = TRACK.points[idx];
  const n = TRACK.normals[idx];
  const t = TRACK.tangents[idx];
  const lat = i % 2 === 0 ? -16 : 16;
  return {
    x: p[0] + n[0] * lat,
    y: p[1] + n[1] * lat,
    angle: Math.atan2(t[1], t[0]),
    sample: idx,
  };
}

function resetRace() {
  state.cars = DRIVERS.map((d, i) => {
    const spot = gridSpot(i);
    const car = makeCar({
      name: d.name, color: d.color, accent: d.accent, number: d.number,
      isPlayer: d.isPlayer, x: spot.x, y: spot.y, angle: spot.angle,
      sample: spot.sample, aiSpeed: d.aiSpeed, aiOffset: d.aiOffset || 0,
    });
    car.lapStart = 0;
    return car;
  });
  state.player = state.cars[0];
  state.skids = [];
  state.raceTime = 0;
  state.position = 4;
  state.message = '';
  state.finishAt = 0;
  prevPlayerPos = null;
}

function showMessage(text, seconds = 2.2) {
  state.message = text;
  state.messageUntil = state.now + seconds;
}

function startCountdown() {
  resetRace();
  state.phase = 'countdown';
  state.countdown = 3.2;
  state.countdownText = '3';
  state.lastBeep = 4;
  unlockAudio();
}

function onLap(car, lap) {
  // Every car can finish; only the player's finish drives the UI.
  if (car.finished) return;
  if (lap >= TOTAL_LAPS) {
    car.finished = true;
    car.finishTime = state.raceTime;
    if (!car.isPlayer) return;
    showMessage('FINISH!', 3);
    fanfare();
    state.finishAt = state.raceTime + 10; // rivals get a few seconds to finish
  } else if (car.isPlayer) {
    if (lap === TOTAL_LAPS - 1) showMessage('FINAL LAP');
    else showMessage(`LAP ${lap + 1}`);
  }
}

function playerInput() {
  const k = keys;
  const throttle = (k['KeyW'] || k['ArrowUp'] || mouse.down) ? 1 : 0;
  const brake = (k['KeyS'] || k['ArrowDown']) ? 1 : 0;
  let steer = 0;
  if (k['KeyA'] || k['ArrowLeft']) steer -= 1;
  if (k['KeyD'] || k['ArrowRight']) steer += 1;
  if (mouse.down && !k['KeyA'] && !k['KeyD'] && !k['ArrowLeft'] && !k['ArrowRight']) {
    // Mouse steering: steer toward where the pointer sits, relative to centre.
    steer = Math.max(-1, Math.min(1, (mouse.x - VIEW_W / 2) / (VIEW_W * 0.22)));
  }
  return { throttle, brake, steer };
}

function step(dt) {
  state.now += dt;
  if (state.phase === 'countdown') {
    if (!SHOT) state.countdown -= dt; // frozen in shot mode: stable screenshot
    const c = Math.ceil(state.countdown - 0.2);
    const text = state.countdown <= 0.2 ? 'GO!' : String(Math.max(1, c));
    if (text !== state.countdownText) {
      state.countdownText = text;
      countdownBeeps(state.countdown <= 0.2 ? 4 : c);
    }
    if (state.countdown <= 0 && !SHOT) {
      state.phase = 'racing';
      for (const car of state.cars) car.lapStart = 0;
      showMessage('GO!', 1.2);
    }
    return;
  }
  if (state.phase !== 'racing') return;

  state.raceTime += dt;
  for (const car of state.cars) {
    const input = car.isPlayer && !state.autopilot ? playerInput() : aiInput(car, dt);
    stepCar(car, input, dt, state.raceTime, onLap);
  }
  // Skid marks behind sliding cars (thin: one segment per few units moved).
  for (const car of state.cars) {
    if (car.skid > 0.5) {
      const px = car.x - Math.cos(car.angle) * 16;
      const py = car.y - Math.sin(car.angle) * 16;
      if (car._lastSkid) {
        const moved = Math.hypot(px - car._lastSkid[0], py - car._lastSkid[1]);
        if (moved > 6) {
          state.skids.push({ x1: car._lastSkid[0], y1: car._lastSkid[1], x2: px, y2: py });
          if (state.skids.length > 300) state.skids.splice(0, state.skids.length - 300);
          car._lastSkid = [px, py];
        }
      } else {
        car._lastSkid = [px, py];
      }
    } else {
      car._lastSkid = null;
    }
  }
  state.position = racePosition(state.player, state.cars);
  updateEngine(state.player.speed, state.player.skid);

  // Results screen: once the player finishes, give rivals a few seconds;
  // open early once everybody is home.
  if (state.player.finished) {
    if (state.cars.every((c) => c.finished) && state.finishAt > state.raceTime + 1.5) {
      state.finishAt = state.raceTime + 1.5;
    }
    if (state.finishAt && state.raceTime >= state.finishAt) {
      state.phase = 'finished';
      state.message = '';
    }
  }
}

let last = performance.now();
function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - last) / 1000 || 0.016);
  last = nowMs;
  step(dt);
  render(ctx, state);
  requestAnimationFrame(frame);
}

// ---- input ----
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  unlockAudio();
  if (e.code === 'Enter' && (state.phase === 'menu' || state.phase === 'finished')) startCountdown();
  if (e.code === 'KeyR' && state.phase !== 'menu') startCountdown();
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (VIEW_W / r.width), y: (e.clientY - r.top) * (VIEW_H / r.height) };
}
canvas.addEventListener('pointerdown', (e) => {
  const p = canvasPos(e);
  mouse.down = true; mouse.x = p.x;
  unlockAudio();
  if (state.phase === 'menu' || state.phase === 'finished') startCountdown();
});
canvas.addEventListener('pointermove', (e) => { mouse.x = canvasPos(e).x; });
window.addEventListener('pointerup', () => { mouse.down = false; });

// ---- screenshot staging: run the real simulation to the requested moment ----
function stageShot() {
  state.autopilot = true;
  if (SHOT === 'start') {
    resetRace();
    state.phase = 'countdown';
    state.countdown = 2.4; // shows "3" with the grid set
    state.countdownText = '3';
    return;
  }
  if (SHOT === 'play') {
    resetRace();
    state.phase = 'racing';
    for (const car of state.cars) car.lapStart = 0;
    // Drive ~13 s of race: player mid-pack, flat out on the back straight.
    state.player.aiSpeed = 0.95;
    for (let i = 0; i < 13 * 60; i++) step(1 / 60);
    state.message = '';
    return;
  }
  if (SHOT === 'end') {
    resetRace();
    state.phase = 'racing';
    for (const car of state.cars) car.lapStart = 0;
    // Drive the whole race until the player finishes, let the rivals
    // come home too, then open the results.
    let guard = 0;
    while (!state.player.finished && guard++ < 60 * 300) step(1 / 60);
    guard = 0;
    while (!state.cars.every((c) => c.finished) && guard++ < 12 * 60) step(1 / 60);
    state.finishAt = state.raceTime; // open results on the next frame
    step(1 / 60);
    return;
  }
}

resetRace();
if (SHOT) stageShot();
window.__sunsetRidge = state; // play-test handle: lap, position, speed, phase
requestAnimationFrame(frame);
