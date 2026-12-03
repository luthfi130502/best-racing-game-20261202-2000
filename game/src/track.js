// Sunset Ridge — the circuit. A closed loop built from a Catmull-Rom spline
// through hand-placed control points, sampled into a dense centerline so the
// game can measure lap progress, distance from the road, and racing line.
//
// World units: the track lives in a 1600 x 900 world; the renderer scales it
// to fit the 1280 x 720 canvas. Y grows downwards (canvas space).

export const WORLD_W = 1600;
export const WORLD_H = 900;
export const ROAD_HALF = 46;          // half the asphalt width
export const SAMPLES = 720;            // centerline samples around the loop
export const TOTAL_LAPS = 3;

// Control points, clockwise from the start straight (bottom of the map).
// The shape: a long start straight, a fast right kink, a hairpin at the top
// right, an S-bend across the hilltop, a sweeping left down the west side,
// then a tight hairpin back onto the straight.
const CONTROL = [
  [620, 700], [1000, 690], [1260, 640], [1430, 520],
  [1460, 360], [1380, 210], [1180, 150], [950, 145],
  [800, 210], [660, 160], [520, 230], [430, 350],
  [410, 500], [460, 610], [350, 690],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

// Dense centerline: points[i] is [x, y]; tangents[i] is the unit driving
// direction; normals[i] is the unit left-hand normal.
function buildCenterline() {
  const points = [];
  const n = CONTROL.length;
  const per = SAMPLES / n;
  for (let s = 0; s < n; s++) {
    const p0 = CONTROL[(s - 1 + n) % n];
    const p1 = CONTROL[s];
    const p2 = CONTROL[(s + 1) % n];
    const p3 = CONTROL[(s + 2) % n];
    for (let k = 0; k < per; k++) {
      points.push(catmullRom(p0, p1, p2, p3, k / per));
    }
  }
  const tangents = [];
  const normals = [];
  for (let i = 0; i < SAMPLES; i++) {
    const a = points[(i - 1 + SAMPLES) % SAMPLES];
    const b = points[(i + 1) % SAMPLES];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    tangents.push([dx / len, dy / len]);
    normals.push([-dy / len, dx / len]);
  }
  // Cumulative length along the loop, for speed / lap-time maths.
  const cum = [0];
  for (let i = 1; i <= SAMPLES; i++) {
    const a = points[i - 1], b = points[i % SAMPLES];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return { points, tangents, normals, length: cum[SAMPLES], cum };
}

export const TRACK = buildCenterline();

// Checkpoints at quarters of the loop; a lap only counts once the car has
// passed all four in order, so cutting the start line backwards cannot cheat.
export const CHECKPOINTS = [0.25, 0.5, 0.75].map((f) => Math.floor(f * SAMPLES));
export const START_INDEX = 0;

/** Nearest centerline sample to (x, y), searched in a window around `hint`. */
export function nearestSample(x, y, hint) {
  const W = 40; // search window; cars never teleport further than this per frame
  let best = hint, bestD = Infinity;
  for (let k = -W; k <= W; k++) {
    const i = (hint + k + SAMPLES) % SAMPLES;
    const p = TRACK.points[i];
    const d = (p[0] - x) * (p[0] - x) + (p[1] - y) * (p[1] - y);
    if (d < bestD) { bestD = d; best = i; }
  }
  return { index: best, dist: Math.sqrt(bestD) };
}

/** Signed lateral offset from the centerline at sample i: + = left of direction. */
export function lateralOffset(x, y, i) {
  const p = TRACK.points[i];
  const n = TRACK.normals[i];
  return (x - p[0]) * n[0] + (y - p[1]) * n[1];
}

/** Distance along the loop (0..length) for sample index i. */
export function distanceAt(i) {
  return TRACK.cum[((i % SAMPLES) + SAMPLES) % SAMPLES];
}

// ---- scenery: trees, tyre stacks and grandstands, placed once, deterministically ----

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildScenery() {
  const rand = mulberry32(20261202);
  const trees = [];
  const tyres = [];
  // Scatter trees on the grass, keeping them clear of the asphalt.
  let guard = 0;
  while (trees.length < 90 && guard++ < 4000) {
    const x = 40 + rand() * (WORLD_W - 80);
    const y = 40 + rand() * (WORLD_H - 80);
    const near = nearestSample(x, y, Math.floor(rand() * SAMPLES));
    if (near.dist < ROAD_HALF + 55) continue;
    // Keep the start straight's grandstand side clear.
    if (x > 220 && x < 1380 && y > 700 && y < 820) continue;
    trees.push({ x, y, r: 13 + rand() * 12, shade: rand() });
  }
  // Tyre stacks guard the outside of the two tightest corners.
  const cornerSamples = [Math.floor(SAMPLES * 0.30), Math.floor(SAMPLES * 0.62), Math.floor(SAMPLES * 0.86)];
  for (const c of cornerSamples) {
    for (let k = -2; k <= 2; k++) {
      const i = (c + k * 6 + SAMPLES) % SAMPLES;
      const p = TRACK.points[i];
      const n = TRACK.normals[i];
      const side = k % 2 === 0 ? 1 : -1;
      tyres.push({ x: p[0] + n[0] * (ROAD_HALF + 22) * side, y: p[1] + n[1] * (ROAD_HALF + 22) * side });
    }
  }
  return { trees, tyres };
}

export const SCENERY = buildScenery();
