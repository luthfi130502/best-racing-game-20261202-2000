// Cars: arcade physics for the player, and racing-line AI for the rivals.
// One car is a plain state object; the same step function drives both, the
// only difference being where the throttle / steering inputs come from.

import { TRACK, SAMPLES, ROAD_HALF, nearestSample, lateralOffset } from './track.js';

export const CAR_LENGTH = 34;
export const CAR_WIDTH = 18;

const ENGINE_ACCEL = 460;     // world units / s^2 at full throttle
const BRAKE_DECEL = 720;
const DRAG = 0.55;            // quadratic-ish drag coefficient (per second)
const ROLLING = 26;           // rolling resistance
const MAX_SPEED = 540;        // ~195 km/h at the display scale
const MAX_REVERSE = 170;
const STEER_RATE = 2.9;       // rad / s at low speed
const GRASS_MAX = 185;        // speed cap on the grass
export const KMH = 0.36;      // world-units/s -> displayed km/h

export function makeCar(opts) {
  return {
    name: opts.name,
    color: opts.color,
    accent: opts.accent,
    number: opts.number,
    isPlayer: !!opts.isPlayer,
    x: opts.x, y: opts.y, angle: opts.angle,
    speed: 0,
    sample: opts.sample || 0,
    lap: 0,
    progress: TRACK.cum[opts.sample || 0], // distance along the loop this lap (0..TRACK.length)
    nextCheckpoint: 0,    // index into CHECKPOINTS we must hit next
    finished: false,
    finishTime: 0,
    lapTimes: [],
    lapStart: 0,
    bestLap: 0,
    // AI only
    aiOffset: opts.aiOffset || 0,
    aiSpeed: opts.aiSpeed || 0.92,
    aiTarget: 0,
    // fx
    skid: 0,              // 0..1 how hard the car is sliding right now
    offTrack: false,
    dust: 0,
  };
}

/**
 * Advance one car by dt seconds.
 * input: { throttle: 0..1, brake: 0..1, steer: -1..1 } (steer + = left).
 * now: race clock in seconds. onLap(car, lapNumber) fires on a valid lap.
 */
export function stepCar(car, input, dt, now, onLap) {
  const prevSample = car.sample;

  // --- steering: sharper at low speed, gentler flat-out ---
  const speedFactor = 1 / (1 + Math.abs(car.speed) / 320);
  const steer = input.steer * STEER_RATE * speedFactor;
  car.angle += steer * dt * Math.sign(car.speed || 1) * (car.speed < -1 ? -1 : 1);

  // --- longitudinal ---
  if (input.throttle > 0) car.speed += ENGINE_ACCEL * input.throttle * dt;
  if (input.brake > 0) {
    if (car.speed > 5) car.speed -= BRAKE_DECEL * input.brake * dt;
    else car.speed -= ENGINE_ACCEL * 0.55 * input.brake * dt; // reverse
  }
  car.speed -= car.speed * DRAG * dt * Math.abs(car.speed) / MAX_SPEED;
  car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), ROLLING * dt);
  if (car.speed > MAX_SPEED) car.speed = MAX_SPEED;
  if (car.speed < -MAX_REVERSE) car.speed = -MAX_REVERSE;

  // --- move ---
  car.x += Math.cos(car.angle) * car.speed * dt;
  car.y += Math.sin(car.angle) * car.speed * dt;

  // --- track position: nearest sample, lateral offset, grass slowdown ---
  const near = nearestSample(car.x, car.y, car.sample);
  car.sample = near.index;
  const lat = lateralOffset(car.x, car.y, car.sample);
  car.offTrack = Math.abs(lat) > ROAD_HALF + 6;
  if (car.offTrack) {
    if (car.speed > GRASS_MAX) car.speed = Math.max(GRASS_MAX, car.speed - 500 * dt);
    if (Math.abs(car.speed) > 60) car.dust = Math.min(1, car.dust + dt * 6);
  } else {
    car.dust = Math.max(0, car.dust - dt * 4);
  }
  // Soft wall: never let a car wander far from the asphalt.
  const maxLat = ROAD_HALF + 30;
  if (Math.abs(lat) > maxLat) {
    const n = TRACK.normals[car.sample];
    const push = Math.abs(lat) - maxLat;
    const side = Math.sign(lat);
    car.x -= n[0] * push * side;
    car.y -= n[1] * push * side;
    car.speed *= (1 - Math.min(0.5, 2.2 * dt));
  }

  // Skid: sliding sideways while fast.
  const forward = [Math.cos(car.angle), Math.sin(car.angle)];
  const toCenter = [TRACK.points[car.sample][0] - car.x, TRACK.points[car.sample][1] - car.y];
  const along = (toCenter[0] * forward[0] + toCenter[1] * forward[1]) / (Math.hypot(...toCenter) || 1);
  car.skid = Math.abs(car.speed) > 300 && Math.abs(steer) > 1.1 && along > -0.2 ? 1 : Math.max(0, car.skid - dt * 3);

  // --- lap / checkpoint logic ---
  const CHECKPOINTS = [0.25, 0.5, 0.75].map((f) => Math.floor(f * SAMPLES));
  car.progress = TRACK.cum[car.sample];
  const cp = CHECKPOINTS[car.nextCheckpoint];
  const crossedCp = prevSample < cp && car.sample >= cp && car.sample - prevSample < SAMPLES / 2;
  if (crossedCp) car.nextCheckpoint++;
  // Start line: sample wraps from the end of the loop back to the start.
  const crossedLine = prevSample > SAMPLES * 0.85 && car.sample < SAMPLES * 0.15;
  if (crossedLine && car.nextCheckpoint >= CHECKPOINTS.length) {
    car.nextCheckpoint = 0;
    const lapTime = now - car.lapStart;
    if (car.lap > 0 || lapTime > 5) {
      car.lapTimes.push(lapTime);
      if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
    }
    car.lap++;
    car.lapStart = now;
    if (onLap) onLap(car, car.lap);
  }
}

/** AI driver: chase a point ahead on the racing line with a personal offset. */
export function aiInput(car, dt) {
  const lookAhead = 26 + Math.abs(car.speed) * 0.055;
  const step = Math.max(1, Math.round(lookAhead / (TRACK.length / SAMPLES)));
  const target = (car.sample + step) % SAMPLES;
  const tp = TRACK.points[target];
  const n = TRACK.normals[target];
  const tx = tp[0] + n[0] * car.aiOffset;
  const ty = tp[1] + n[1] * car.aiOffset;
  const dx = tx - car.x, dy = ty - car.y;
  const want = Math.atan2(dy, dx);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  // Slow for the corner ahead: look further and brake if the line bends hard.
  const far = (car.sample + step * 3) % SAMPLES;
  const t0 = TRACK.tangents[car.sample], t1 = TRACK.tangents[far];
  const bend = Math.abs(t0[0] * t1[1] - t0[1] * t1[0]);
  const cornerSpeed = 540 - bend * 620;
  const targetSpeed = MAX_SPEED * car.aiSpeed * Math.min(1, cornerSpeed / 420 + 0.35);
  return {
    throttle: car.speed < targetSpeed ? 1 : 0,
    brake: car.speed > targetSpeed + 40 ? 1 : 0,
    steer: Math.max(-1, Math.min(1, diff * 2.4)),
  };
}

/** Race position of `car` among `cars`: laps first, then progress along the loop. */
export function racePosition(car, cars) {
  const score = (c) => c.lap * TRACK.length + c.progress + (c.finished ? 1e9 - c.finishTime : 0);
  const mine = score(car);
  return 1 + cars.filter((c) => c !== car && score(c) > mine).length;
}
