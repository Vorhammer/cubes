// Bahnplaner für die Würfel-Testszene. Läuft als eigener Worker neben der Darstellung,
// damit die Suche nach überschneidungsfreien Flugbahnen die Animation nie ausbremst.
// Ohne externe Bibliothek, damit der Worker überall lädt: kleiner Vektor und Drehmatrix aus Achse und Winkel
class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  clone() { return new Vector3(this.x, this.y, this.z); }
  distanceTo(v) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
}
// Spalten der Drehmatrix (Rodrigues) in out[3..11]: x-Achse, y-Achse, z-Achse des gedrehten Würfels
function rotInto(out, a, ang) {
  const c = Math.cos(ang), s = Math.sin(ang), t = 1 - c, x = a.x, y = a.y, z = a.z;
  out[3] = t * x * x + c;     out[4] = t * x * y + s * z; out[5] = t * x * z - s * y;
  out[6] = t * x * y - s * z; out[7] = t * y * y + c;     out[8] = t * y * z + s * x;
  out[9] = t * x * z + s * y; out[10] = t * y * z - s * x; out[11] = t * z * z + c;
}

let G = 44, S = 1;
const LAND = 0.96, PER = 0.07, TMIN = 0.7, MAXTRIES = 20000;
const DT = 1 / 40, SKIP = 0.25, EPS0 = 0.03, EPS1 = 0.35, TMAX = 4.5, STEPS = Math.ceil(TMAX / DT);
let EPS = EPS0;

function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const sum = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };

// Zuordnung: wer unten lag, landet unten; je Lage kurze Wege zuerst
function assign(r, targets, start) {
  const free = start.map((p, i) => i).sort((a, b) => start[a].y - start[b].y + (r() - 0.5) * 0.01);
  const out = new Array(targets.length);
  let ti = 0;
  while (ti < targets.length) {
    let te = ti; while (te < targets.length && targets[te].y === targets[ti].y) te++;
    const pool = free.splice(0, te - ti), pairs = [];
    for (let t = ti; t < te; t++) for (const ci of pool) { const p = start[ci]; pairs.push([(p.x - targets[t].x) ** 2 + (p.z - targets[t].z) ** 2 + r() * 0.01, t, ci]); }
    pairs.sort((x, y) => x[0] - y[0]);
    const usedT = new Set(), usedC = new Set();
    for (const [, t, ci] of pairs) if (!usedT.has(t) && !usedC.has(ci)) { out[t] = ci; usedT.add(t); usedC.add(ci); }
    ti = te;
  }
  return out;
}

const AXES = [new Vector3(1, 0, 0), new Vector3(0, 0, 1), new Vector3(-1, 0, 0), new Vector3(0, 0, -1)];
const spin = r => ({ ax: Math.floor(r() * 4), quarters: Math.floor(r() * 3) });
function finish(j) {
  const { from, to } = j, T = j.T = j.land - j.s0;
  j.v = new Vector3((to.x - from.x) / T, (to.y - from.y + 0.5 * G * T * T) / T, (to.z - from.z) / T);
  j.A = Math.PI / 2 * j.quarters;
}
function enforceOrder(jobs) {
  for (const j of [...jobs].sort((a, b) => a.to.y - b.to.y)) if (j.below) j.land = Math.max(j.land, j.below.land + 0.05);
  jobs.forEach(finish);
}
const spinAngle = (j, ft) => { const u = Math.min(1, ft / (0.85 * j.T)); return j.A * u * u * (3 - 2 * u); };

function sample(j, t, out) {
  let st = 0, ang = 0;
  if (t >= j.land) { out[0] = j.to.x; out[1] = j.to.y; out[2] = j.to.z; }
  else if (t < j.s0) { out[0] = j.from.x; out[1] = j.from.y; out[2] = j.from.z; }
  else {
    const ft = t - j.s0; st = ft < SKIP ? 2 : 1;
    out[0] = j.from.x + j.v.x * ft; out[1] = j.from.y + j.v.y * ft - 0.5 * G * ft * ft; out[2] = j.from.z + j.v.z * ft;
    ang = spinAngle(j, ft);
  }
  rotInto(out, AXES[j.ax], ang);
  return st;
}
function proj(buf, o, x, y, z) { return 0.5 * (Math.abs(buf[o + 3] * x + buf[o + 4] * y + buf[o + 5] * z) + Math.abs(buf[o + 6] * x + buf[o + 7] * y + buf[o + 8] * z) + Math.abs(buf[o + 9] * x + buf[o + 10] * y + buf[o + 11] * z)); }
function separated(buf, a, b, x, y, z) {
  const l = Math.hypot(x, y, z); if (l < 1e-6) return false;
  x /= l; y /= l; z /= l;
  const d = Math.abs((buf[a] - buf[b]) * x + (buf[a + 1] - buf[b + 1]) * y + (buf[a + 2] - buf[b + 2]) * z);
  return d >= proj(buf, a, x, y, z) + proj(buf, b, x, y, z) - EPS;
}
function overlap(buf, a, b) {
  const dx = buf[a] - buf[b], dy = buf[a + 1] - buf[b + 1], dz = buf[a + 2] - buf[b + 2];
  if (dx * dx + dy * dy + dz * dz >= 3 * S * S) return false;
  for (let i = 0; i < 3; i++) {
    if (separated(buf, a, b, buf[a + 3 + i * 3], buf[a + 4 + i * 3], buf[a + 5 + i * 3])) return false;
    if (separated(buf, a, b, buf[b + 3 + i * 3], buf[b + 4 + i * 3], buf[b + 5 + i * 3])) return false;
  }
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) {
    const ax = buf[a + 3 + i * 3], ay = buf[a + 4 + i * 3], az = buf[a + 5 + i * 3];
    const bx = buf[b + 3 + k * 3], by = buf[b + 4 + k * 3], bz = buf[b + 5 + k * 3];
    if (separated(buf, a, b, ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx)) return false;
  }
  return true;
}
function sampleAll(j) {
  if (!j.buf) { j.buf = new Float32Array(STEPS * 12); j.st = new Uint8Array(STEPS); }
  const tmp = new Float32Array(12);
  for (let s = 0; s < STEPS; s++) { j.st[s] = sample(j, (s + 1) * DT, tmp); j.buf.set(tmp, s * 12); }
}
const pair = new Float32Array(24);
function touches(a, b) {
  for (let s = 0; s < STEPS; s++) {
    const sa = a.st[s], sb = b.st[s];
    if (!sa && !sb) continue;
    EPS = (sa === 2 || sb === 2) ? EPS1 : EPS0;
    pair.set(a.buf.subarray(s * 12, s * 12 + 12), 0); pair.set(b.buf.subarray(s * 12, s * 12 + 12), 12);
    if (overlap(pair, 0, 12)) return 1;
  }
  return 0;
}
function row(jobs, i) { const out = new Uint8Array(jobs.length); for (let k = 0; k < jobs.length; k++) if (k !== i) out[k] = touches(jobs[i], jobs[k]); return out; }

function newPlan(seed, targetsIn, startIn) {
  const r = rng(seed * 977);
  const V = p => new Vector3(p[0], p[1], p[2]);
  const start = startIn.map(V), targets = targetsIn.map(V).sort((a, b) => a.y - b.y);
  const who = assign(r, targets, start);
  const jobs = targets.map((to, n) => {
    const ci = who[n], from = start[ci].clone();
    const par = (Math.round(from.x) + Math.round(from.z) + Math.round(from.y)) & 1;
    return { ci, from, to, s0: r() * 0.03, land: LAND + to.y * PER + par * 0.12 + r() * 0.06, ...spin(r) };
  });
  const key = (x, y, z) => x + ',' + y + ',' + z, at = new Map(jobs.map(j => [key(j.to.x, j.to.y, j.to.z), j]));
  for (const j of jobs) { j.below = at.get(key(j.to.x, j.to.y - S, j.to.z)); j.above = at.get(key(j.to.x, j.to.y + S, j.to.z)); }
  enforceOrder(jobs);
  const M = jobs.map(() => new Uint8Array(jobs.length));
  return { r, jobs, M, si: 0, ri: 0, total: Infinity, best: Infinity, bestState: snap(jobs), tries: 0, sent: -1 };
}
const snap = jobs => jobs.map(j => ({ ci: j.ci, from: j.from, s0: j.s0, land: j.land, ax: j.ax, quarters: j.quarters }));
function landRange(j) {
  const lo = Math.max(j.s0 + TMIN, j.below ? j.below.land + 0.05 : LAND - 0.12);
  const hi = j.above ? j.above.land - 0.05 : LAND + j.to.y * PER + 0.35;
  return [lo, hi];
}
function move(P) {
  const { r, jobs, M } = P, n = jobs.length;
  const bad = []; for (let i = 0; i < n; i++) if (sum(M[i])) bad.push(i);
  if (!bad.length) return;
  const i = bad[Math.floor(r() * bad.length)], kind = r();
  const temp = 0.6 * Math.max(0.02, 1 - P.tries / MAXTRIES);
  let k = -1;
  if (kind < 0.3) {
    const same = []; for (let m = 0; m < n; m++) if (m !== i && jobs[m].to.y === jobs[i].to.y && jobs[m].to.distanceTo(jobs[i].to) < 3.2) same.push(m);
    if (same.length) k = same[Math.floor(r() * same.length)];
  }
  const ids = k >= 0 ? [i, k] : [i];
  const old = ids.map(m => ({ ci: jobs[m].ci, from: jobs[m].from, s0: jobs[m].s0, land: jobs[m].land, ax: jobs[m].ax, quarters: jobs[m].quarters }));
  const before = ids.reduce((x, m) => x + sum(M[m]), 0) - (k >= 0 ? M[i][k] : 0);
  if (k >= 0) {
    const a = jobs[i], b = jobs[k];
    [a.ci, b.ci] = [b.ci, a.ci]; [a.from, b.from] = [b.from, a.from]; [a.s0, b.s0] = [b.s0, a.s0];
  } else if (kind < 0.85) {
    const j = jobs[i], [lo, hi] = landRange(j);
    if (hi > lo) j.land = lo + r() * (hi - lo);
    Object.assign(j, spin(r));
  } else {
    jobs[i].s0 = r() * 0.06; Object.assign(jobs[i], spin(r));
  }
  for (const m of ids) { const j = jobs[m]; const [lo, hi] = landRange(j); j.land = Math.min(Math.max(j.land, lo), Math.max(lo, hi)); finish(j); sampleAll(j); }
  const rows = ids.map(m => row(jobs, m));
  const after = rows.reduce((x, rw) => x + sum(rw), 0) - (k >= 0 ? rows[0][k] : 0);
  const delta = after - before;
  if (delta <= 0 || r() < Math.exp(-delta / temp)) {
    ids.forEach((m, q) => { M[m] = rows[q]; for (let o = 0; o < n; o++) M[o][m] = rows[q][o]; });
    P.total += delta;
    if (P.total < P.best) { P.best = P.total; P.bestState = snap(jobs); }
  } else {
    ids.forEach((m, q) => { Object.assign(jobs[m], old[q]); finish(jobs[m]); sampleAll(jobs[m]); });
  }
  P.tries++;
}
function prep(P) {
  const { jobs, M } = P, n = jobs.length;
  if (P.si < n) { sampleAll(jobs[P.si++]); return; }
  const i = P.ri++;
  for (let k = i + 1; k < n; k++) M[i][k] = M[k][i] = touches(jobs[i], jobs[k]);
  if (P.ri === n) { P.total = P.best = sum(M.map(sum)) / 2; P.bestState = snap(jobs); }
}

// Ergebnis an die Seite: je Zielfeld Würfel, Start, Ziel, Startmoment, Landezeit und Drehung
function send(key, P) {
  if (P.sent === P.best) return;
  P.sent = P.best;
  postMessage({ type: 'best', key, gen, best: P.best, tries: P.tries, jobs: P.bestState.map((s, n) => ({ ci: s.ci, from: [s.from.x, s.from.y, s.from.z], to: [P.jobs[n].to.x, P.jobs[n].to.y, P.jobs[n].to.z], s0: s.s0, land: s.land, ax: s.ax, quarters: s.quarters })) });
}

let gen = 0, plans = {};
let lastSend = 0;
function loop() {
  const t0 = performance.now();
  const list = Object.entries(plans);
  while (performance.now() - t0 < 25) {
    let busy = false;
    for (const [, P] of list) {
      if (P.best === 0 || P.tries >= MAXTRIES) continue;
      busy = true;
      if (P.ri < P.jobs.length) prep(P); else move(P);
    }
    if (!busy) break;
  }
  const now = performance.now();
  if (now - lastSend > 80) { lastSend = now; for (const [key, P] of list) if (P.ri === P.jobs.length) send(key, P); }
  setTimeout(loop, 0);
}

onmessage = e => {
  const m = e.data;
  if (m.type === 'plan') {
    G = m.G; S = m.S; gen = m.gen; plans = {};
    for (const p of m.plans) {
      const P = newPlan(p.seed, p.targets, m.start);
      plans[p.key] = P;
      send(p.key, P);   // sofort einen ersten, noch ungeprüften Plan schicken
    }
  }
};
loop();
