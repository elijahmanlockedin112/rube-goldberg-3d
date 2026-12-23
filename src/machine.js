// The machine: every part is a real rigid body in Rapier at 1:1 scale (metres,
// kilograms, seconds, g = 9.81). This module builds the physics world and a
// list of visual descriptors; it never touches THREE, so the same file runs
// headless in Node (tools/sim.mjs) for tuning and in the browser for display.
import {
  rnd, add, sub, scale, cross, norm, len, qAxis, qMul, qRot, qYTo, qBasis, rq, rv, tiltOf, rng, dot,
} from './math.js';

export const DT = 1 / 240;

// Restitution combines by Multiply, friction by Average (set per collider).
export const MATERIALS = {
  // Dry contact values: steel/brass static friction is ~0.4.
  steel: { friction: 0.35, restitution: 0.92, density: 7850 },
  brass: { friction: 0.45, restitution: 0.62, density: 8500 },
  rail: { friction: 0.45, restitution: 0.3, density: 8500 },
  railPolished: { friction: 0.05, restitution: 0.3, density: 8500 },
  guard: { friction: 0.3, restitution: 0.3, density: 8500 },
  walnut: { friction: 0.5, restitution: 0.45, density: 640 },
  maple: { friction: 0.42, restitution: 0.5, density: 700 },
  domino: { friction: 0.32, restitution: 0.55, density: 1150 },
  oak: { friction: 0.45, restitution: 0.5, density: 720 },
  basswood: { friction: 0.45, restitution: 0.5, density: 420 },
  copper: { friction: 0.3, restitution: 0.35, density: 8900 },
  balsa: { friction: 0.4, restitution: 0.3, density: 150 },
  sheet: { friction: 0.6, restitution: 0.15, density: 150 },
  polished: { friction: 0.02, restitution: 0.1, density: 900 }, // thin brass shell: solid-equivalent density
  glass: { friction: 0.3, restitution: 0.93, density: 2500 },
  pin: { friction: 0.35, restitution: 0.75, density: 1100 },
  felt: { friction: 0.8, restitution: 0.05, density: 400 },
  leather: { friction: 0.7, restitution: 0.05, density: 900 },
};

export const BALL_R = 0.0125; // 25 mm steel ball bearings
const RAIL_R = 0.0028; // 5.6 mm brass rod
const RAIL_GAP = 0.016; // centre-to-centre
const SEAT = Math.sqrt((BALL_R + RAIL_R) ** 2 - (RAIL_GAP / 2) ** 2); // ball centre above rail centres
// Guard rail on the outside of curves: 8 mm above the ball's equator (so it
// holds the ball down, never levers it over) with 2.5 mm clearance.
const GUARD_UP = 0.008;
const GUARD_OUT = Math.sqrt((BALL_R + RAIL_R + 0.0025) ** 2 - GUARD_UP ** 2);

export const DEFAULT_LAYOUT = {
  trackStart: [-1.12, 0, -0.66],
  exitY: 0.034,
  arcRes: 0.04, // arc chord angle (rad) for rail polylines
  pendLen: 0.25,
  pendAngle: 0.4, // rad from vertical
  pendBobR: 0.025,
  legLen: 0.4,
  legGrade: 0.055,
  turnR: 0.1,
  turnGrade: 0.045,
  // 20 deg bank: the two-rail seat holds the ball for any speed 0-1.1 m/s
  // at r = 0.1 m (support cone is +-31.5 deg around the bank normal).
  turnBank: 0.35,
  dropGrade: 0.3,
  dominoGap: 0.028,
  // Domino amplifier: thin oak slabs (t/h = 0.10), each 1.45x the last. A
  // pair sweep (tools/dominopair.mjs) shows standard-proportion dominoes
  // (t/h 0.156) cannot topple a 1.5x neighbour at any gap; slabs at 0.10 can
  // over gaps of 0.45-0.85 h, so 0.65 sits in the middle of that window.
  growth: [1.45, 2.1, 3.05, 4.42, 6.4],
  growthT: 0.1,
  growthGap: 0.65, // face-to-face gap as a fraction of the smaller domino's height
  // Trebuchet (angles in degrees, measured in the x-y plane from +x)
  tbA1: 0.1, // axle to counterweight centre
  tbA2: 0.19, // axle to marble basket
  tbWeightR: 0.024, // brass ball weight radius (~0.49 kg)
  tbLean: 5, // weight leans this far past vertical, toward the slab
  tbRest: 250, // throwing arm at rest
  tbRelease: 150, // throwing arm at the stop bar (marble leaves 60 deg up)
  tbContact: 12, // slab angle from vertical when its face meets the weight
  tbCatch: 22, // slab angle when the felt bumper catches it
  tbReleaseLead: 0.5, // cup lets go when the next step would bring the arm within this of the stop
  seatR: 0.0085,
  // vortex funnel, helix, lane
  // The marble crosses rim height at x 0.726, z 0.259 (spread 2.5 mm over
  // jittered runs). The funnel sits a little off that line so the marble
  // enters off-axis and orbits the vortex before draining.
  funnelX: 0.705,
  funnelZ: 0.294,
  funnelTop: 0.4,
  funnelDepth: 0.07,
  helixDrop: 0.016, // spout bottom to the marble's centre on the catch rails
  helixR: 0.075,
  helixTurns: 1.5,
  // In a curve a rolling ball must keep swinging its spin axis round, and the
  // rails can only do that through slipping friction; the loss grows ~v^3,
  // so the helix settles near 0.2-0.25 m/s whatever the slope.
  helixGrade: 0.15,
  helixBank: 0.4,
  backRun: 0.62,
  backGrade: 0.035,
  laneLen: 0.55,
  laneGrade: 0.045,
  pinOffset: 0, // rack centred: the 7 and 10 pins clear the gutter walls by 3 mm
  pinMass: 0.0046, // 0.225 x the 20.4 g marble, the real pin/ball ratio
};

export function buildMachine(R, opts = {}) {
  const L = { ...DEFAULT_LAYOUT, ...(opts.layout || {}) };
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = DT;
  world.integrationParameters.lengthUnit = 0.05;
  world.integrationParameters.numSolverIterations = L.iters || 8;

  const ground = world.createRigidBody(R.RigidBodyDesc.fixed());
  const statics = []; // visual descriptors in world space
  const dynamics = []; // { body, parts: [...local visual descriptors], name }
  const colMat = new Map(); // collider handle -> material key (sound)
  const named = {};

  function col(desc, body, mat, { groups, sensor } = {}) {
    const m = MATERIALS[mat];
    desc.setFriction(m.friction).setRestitution(m.restitution)
      .setRestitutionCombineRule(R.CoefficientCombineRule.Multiply)
      .setFrictionCombineRule(R.CoefficientCombineRule.Average);
    if (body !== ground) desc.setDensity(m.density);
    if (groups !== undefined) desc.setCollisionGroups(groups);
    if (sensor) desc.setSensor(true);
    if (opts.events && body !== ground) {
      desc.setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(0.02);
    }
    const c = world.createCollider(desc, body);
    colMat.set(c.handle, mat);
    return c;
  }
  const at = (desc, p, q) => { desc.setTranslation(rnd(p[0]), rnd(p[1]), rnd(p[2])); if (q) desc.setRotation(rq(q)); return desc; };

  function capsuleBetween(a, b, r) {
    const d = sub(b, a), l = len(d);
    return at(R.ColliderDesc.capsule(l / 2, r), scale(add(a, b), 0.5), qYTo(d));
  }
  function dynBody(p, q, name, extra = {}) {
    let d = R.RigidBodyDesc.dynamic().setTranslation(rnd(p[0]), rnd(p[1]), rnd(p[2]));
    if (q) d = d.setRotation(rq(q));
    if (extra.ccd) d = d.setCcdEnabled(true);
    if (extra.softCcd) d = d.setSoftCcdPrediction(extra.softCcd);
    // Balls carry the chain: a momentary stop (landing in the helix catch)
    // must never let the solver put one to sleep on a slope.
    if (extra.noSleep) d = d.setCanSleep(false);
    if (extra.asleep) d = d.setSleeping(true);
    if (extra.angDamp) d = d.setAngularDamping(extra.angDamp);
    if (extra.linDamp) d = d.setLinearDamping(extra.linDamp);
    const body = world.createRigidBody(d);
    const entry = { body, parts: [], name };
    dynamics.push(entry);
    if (name) named[name] = entry;
    return entry;
  }

  // ---------- the table ----------
  // 2.8 x 1.34 m walnut top; the machine runs from z -0.66 to +0.42
  col(at(R.ColliderDesc.cuboid(1.4, 0.03, 0.67), [0, -0.03, -0.12]), ground, 'walnut');
  statics.push({ geo: 'table', size: [2.8, 0.06, 1.34], pos: [0, -0.03, -0.12] });

  // ---------- rail track builder ----------
  // A path is built from straight and arc segments; samples are ball-centre
  // positions. heading h: direction (cos h, 0, sin h). Positive arc angle
  // turns from +x toward +z.
  function buildPath(start, heading, segs, ds = 0.01) {
    const pts = [];
    let [x, y, z] = start; let h = heading; let s = 0;
    pts.push({ p: [x, y, z], h, s, turn: 0, bank: 0, guard: 0 });
    for (const sg of segs) {
      const arc = sg.r != null;
      const length = arc ? Math.abs(sg.angle) * sg.r : sg.len;
      const n = Math.max(1, Math.round(length / (arc ? Math.min(ds, sg.r * L.arcRes) : ds)));
      const st = length / n;
      const sgn = arc ? Math.sign(sg.angle) : 0;
      for (let i = 0; i < n; i++) {
        const dh = arc ? (sgn * st) / sg.r : 0;
        const chord = arc ? 2 * sg.r * Math.sin(Math.abs(dh) / 2) : st;
        const hm = h + dh / 2;
        x += Math.cos(hm) * chord; z += Math.sin(hm) * chord; y -= (sg.grade || 0) * st;
        h += dh; s += st;
        pts.push({ p: [x, y, z], h, s, turn: sgn, bank: (sg.bank || 0) * sgn, guard: sg.guard ? -sgn || sg.guardSide || 0 : 0 });
      }
    }
    // Ease banking in and out: box-filter the bank over +-6 cm of track,
    // weighted by length (sample spacing differs between lines and arcs).
    const W = 0.06;
    const bank = pts.map((pi) => {
      let a = 0, n = 0;
      for (let j = 1; j < pts.length; j++) {
        const lo = Math.max(pts[j - 1].s, pi.s - W), hi = Math.min(pts[j].s, pi.s + W);
        if (hi > lo) { a += pts[j].bank * (hi - lo); n += hi - lo; }
      }
      return n > 0 ? a / n : 0;
    });
    const guard = pts.map((pi) => {
      for (const pj of pts) if (pj.guard && Math.abs(pj.s - pi.s) <= 0.05) return pj.guard;
      return 0;
    });
    pts.forEach((p, i) => { p.bankS = bank[i]; p.guardS = guard[i]; });
    return pts;
  }

  function frames(pts) {
    return pts.map((pt, i) => {
      const a = pts[Math.max(0, i - 1)].p, b = pts[Math.min(pts.length - 1, i + 1)].p;
      const T = norm(sub(b, a));
      const U0 = norm(sub([0, 1, 0], scale(T, T[1])));
      const S0 = norm(cross(T, U0));
      const bk = pt.bankS;
      const U = norm(add(scale(U0, Math.cos(bk)), scale(S0, Math.sin(bk))));
      const S = norm(cross(T, U));
      return { T, U, S };
    });
  }

  // Builds rails (capsule chains) for a path. Returns rail point lists.
  function rails(pts, { from = 0, to = pts.length - 1, supports = true, name = 'track', postEvery = 12, polishFrom = null } = {}) {
    const F = frames(pts);
    const left = [], right = [], guards = [];
    for (let i = from; i <= to; i++) {
      const { U, S } = F[i]; const P = pts[i].p;
      left.push(add(add(P, scale(S, RAIL_GAP / 2)), scale(U, -SEAT)));
      right.push(add(add(P, scale(S, -RAIL_GAP / 2)), scale(U, -SEAT)));
    }
    // Guard runs: contiguous samples with the same side. Each end flares out
    // 6 mm over 4 cm so a ball can never meet the rod end-on.
    for (let i = from; i <= to;) {
      const gs = pts[i].guardS;
      if (!gs) { i++; continue; }
      let j = i;
      while (j + 1 <= to && pts[j + 1].guardS === gs) j++;
      const s0 = pts[i].s, s1 = pts[j].s;
      const g = { side: gs, pts: [] };
      for (let k = i; k <= j; k++) {
        const { U, S } = F[k]; const P = pts[k].p;
        const edge = Math.min(pts[k].s - s0, s1 - pts[k].s);
        const flare = edge < 0.04 ? 0.006 * (1 - edge / 0.04) ** 2 : 0;
        g.pts.push(add(add(P, scale(S, gs * (GUARD_OUT + flare))), scale(U, GUARD_UP + flare * 0.5)));
      }
      guards.push(g);
      i = j + 1;
    }
    // Straight runs become one long capsule (no joints for the ball to chatter
    // over); curves stay as short chords.
    const lines = [[left, 'rail'], [right, 'rail'], ...guards.map((x) => [x.pts, 'guard'])];
    for (const [line, kind] of lines) {
      let i = 0;
      while (i + 1 < line.length) {
        let j = i + 1;
        while (j + 1 < line.length && maxDev(line, i, j + 1) < 2e-5) j++;
        // samples past `polishFrom` use polished rail (the Newton row's run)
        const k = kind === 'rail' && polishFrom != null && from + i >= polishFrom ? 'railPolished' : kind;
        col(capsuleBetween(line[i], line[j], RAIL_R), ground, k);
        i = j;
      }
    }
    statics.push({ geo: 'rail', points: left, radius: RAIL_R, name });
    statics.push({ geo: 'rail', points: right, radius: RAIL_R, name });
    for (const gd of guards) statics.push({ geo: 'rail', points: gd.pts, radius: RAIL_R, name });
    if (supports) {
      for (let i = from + 3; i <= to - 2; i += postEvery) {
        const { U, S } = F[i]; const P = pts[i].p;
        const l = add(add(P, scale(S, RAIL_GAP / 2)), scale(U, -SEAT));
        const r = add(add(P, scale(S, -RAIL_GAP / 2)), scale(U, -SEAT));
        const mid = add(scale(add(l, r), 0.5), scale(U, -0.0075));
        statics.push({ geo: 'tie', a: l, b: r, mid, U });
        statics.push({ geo: 'post', top: mid, bottom: [mid[0], 0, mid[2]] });
      }
    }
    return { left, right, guards, F };
  }

  const pointAt = (pts, s) => {
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].s >= s) {
        const a = pts[i - 1], b = pts[i]; const t = (s - a.s) / (b.s - a.s);
        return { p: add(a.p, scale(sub(b.p, a.p), t)), h: a.h + (b.h - a.h) * t };
      }
    }
    const e = pts[pts.length - 1];
    return { p: e.p, h: e.h };
  };

  function steelBall(p, name) {
    const e = dynBody(p, null, name, { ccd: true, angDamp: 0.04, linDamp: 0.01, noSleep: true });
    col(R.ColliderDesc.ball(BALL_R), e.body, 'steel');
    e.parts.push({ geo: 'ball', r: BALL_R, mat: 'steel' });
    return e;
  }
  // A horizontal ring of short capsules (in the body's local frame) that a
  // 25 mm ball nests in. Returns the ball-centre seat position (local).
  function ringSeat(entry, centre, ringR, rodR, mat, n = 14) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      pts.push([centre[0] + ringR * Math.cos(a), centre[1], centre[2] + ringR * Math.sin(a)]);
    }
    for (let i = 0; i < n; i++) col(capsuleBetween(pts[i], pts[i + 1], rodR), entry.body, mat);
    entry.parts.push({ geo: 'ring', pos: centre, r: ringR, rod: rodR });
    const lift = Math.sqrt((BALL_R + rodR) ** 2 - ringR ** 2);
    return { seat: [centre[0], centre[1] + lift, centre[2]] };
  }
  // Same, but the ring lies in the plane normal to `axis` (body-local).
  function ringAt(entry, centre, axis, ringR, rodR, mat, n = 14) {
    const q = qYTo(axis);
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      pts.push(add(centre, qRot(q, [ringR * Math.cos(a), 0, ringR * Math.sin(a)])));
    }
    for (let i = 0; i < n; i++) col(capsuleBetween(pts[i], pts[i + 1], rodR), entry.body, mat);
    entry.parts.push({ geo: 'ring', pos: centre, quat: q, r: ringR, rod: rodR });
    return { lift: Math.sqrt((BALL_R + rodR) ** 2 - ringR ** 2) };
  }
  // 25 mm glass shooter marble; `tint` picks the colour of its inner vane.
  // Soft CCD (predicted contacts), not hard CCD: hard CCD clamps the ball's
  // motion while a carrier (basket, cup) rotates into it, burying it 2-4 mm
  // in the rods until it squeezes out.
  function marble(p, name, tint, { asleep = false } = {}) {
    // Waiting marbles start asleep (contact wakes them); awake ones never
    // sleep. Awake-at-rest marbles crept ~4 mm/s on level rails from solver
    // residue and closed the Newton row's gaps before it was struck.
    const ccd = L.marbleCcd === 'hard' ? { ccd: true } : L.marbleCcd === 'none' ? {} : { softCcd: 0.02 };
    const e = dynBody(p, null, name, { ...ccd, angDamp: 0.04, linDamp: 0.01, noSleep: !asleep, asleep });
    col(R.ColliderDesc.ball(BALL_R), e.body, 'glass');
    e.parts.push({ geo: 'marble', r: BALL_R, tint });
    return e;
  }

  // =====================================================================
  // 1. Pendulum + 2. switchback rails
  // =====================================================================
  const turnLen = Math.PI * L.turnR;
  const trackSegs = [
    { len: 0.07 },
    { len: L.legLen, grade: L.legGrade },
    { r: L.turnR, angle: Math.PI, grade: L.turnGrade, bank: L.turnBank, guard: true },
    { len: L.legLen, grade: L.legGrade },
    { r: L.turnR, angle: -Math.PI, grade: L.turnGrade, bank: L.turnBank, guard: true },
    { len: L.legLen, grade: L.legGrade },
    { r: L.turnR, angle: Math.PI, grade: L.turnGrade, bank: L.turnBank, guard: true },
    { len: 0.26, grade: L.legGrade },
    { r: 0.1, angle: -Math.PI / 2, grade: L.legGrade, bank: 0.35, guard: true },
    { len: 0.1, grade: L.dropGrade },
    { len: 0.04, grade: 0.02 },
  ];
  void turnLen;
  // Start height is chosen so the rails release the ball 34 mm above the table.
  const drop = buildPath([0, 0, 0], 0, trackSegs);
  const startY = L.exitY - drop[drop.length - 1].p[1];
  const track = buildPath([L.trackStart[0], startY, L.trackStart[2]], 0, trackSegs);
  const trackRails = rails(track, { name: 'switchback' });
  const trackEnd = track[track.length - 1];

  // Ball A rests on the flat ledge at the top.
  const ballAPos = pointAt(track, 0.04).p;
  const ballA = steelBall(ballAPos, 'ballA');

  // Pendulum: steel bob on a steel rod, pivoting about z. Its lowest point
  // clears the rails by ~3 mm and strikes the upper half of ball A.
  const bobLift = 0.018;
  const dx = Math.sqrt((L.pendBobR + BALL_R) ** 2 - bobLift ** 2);
  const pivot = [ballAPos[0] - dx, ballAPos[1] + bobLift + L.pendLen, ballAPos[2]];
  const pend = dynBody(pivot, qAxis([0, 0, 1], -L.pendAngle), 'pendulum');
  col(at(R.ColliderDesc.ball(L.pendBobR), [0, -L.pendLen, 0]), pend.body, 'steel');
  col(at(R.ColliderDesc.capsule((L.pendLen - L.pendBobR) / 2, 0.003), [0, -(L.pendLen - L.pendBobR) / 2, 0]), pend.body, 'steel', { groups: 0 });
  pend.parts.push(
    { geo: 'rod', a: [0, 0, 0], b: [0, -L.pendLen + L.pendBobR * 0.5, 0], r: 0.003, mat: 'steel' },
    { geo: 'bob', pos: [0, -L.pendLen, 0], r: L.pendBobR },
    { geo: 'hub', pos: [0, 0, 0], r: 0.009, depth: 0.03 },
  );
  pend.body.setBodyType(R.RigidBodyType.Fixed, false);
  {
    const jd = R.JointData.revolute(rv(pivot), { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    const j = world.createImpulseJoint(jd, ground, pend.body, true);
    j.configureMotorVelocity(0, 0.0004);
  }
  statics.push({ geo: 'gantry', pivot, span: 0.13, height: pivot[1] });
  named.pivot = pivot;

  // =====================================================================
  // 3. Domino run
  // =====================================================================
  const domStart = add(trackEnd.p, [0, -trackEnd.p[1], 0.03]);
  const domPath = buildPath([domStart[0], 0, domStart[2]], Math.PI / 2, [
    { len: 0.02 },
    { r: 0.18, angle: -Math.PI / 2 },
    { r: 0.3, angle: -0.75 },
    { r: 0.3, angle: 0.75 },
    { r: 0.35, angle: -0.55 },
    { r: 0.35, angle: 0.55 },
    { len: 0.03 },
  ], 0.002);
  const pathLen = domPath[domPath.length - 1].s;
  const DOM = { t: 0.0075, h: 0.048, w: 0.024 };
  const dominoes = [];
  const pipRand = rng(7);
  function domino(p, h, size, name, mat = 'domino') {
    const q = qAxis([0, 1, 0], -h);
    const e = dynBody([p[0], size.h / 2, p[2]], q, name);
    const br = Math.min(0.0009, size.t * 0.12);
    col(R.ColliderDesc.roundCuboid(size.t / 2 - br, size.h / 2 - br, size.w / 2 - br, br), e.body, mat);
    e.parts.push({ geo: mat === 'domino' ? 'domino' : 'slab', size: [size.t, size.h, size.w], pips: [Math.floor(pipRand() * 7), Math.floor(pipRand() * 7)] });
    e.size = size;
    return e;
  }
  // opts.jitter (metres) nudges each domino by a seeded random offset; the
  // robustness test uses it to show the chain is not tuned to a knife edge.
  const jit = rng(opts.seed || 1);
  const J = opts.jitter || 0;
  for (let s = 0.004; s <= pathLen - 0.002; s += L.dominoGap) {
    const { p, h } = pointAt(domPath, s);
    const q = J ? [p[0] + (jit() - 0.5) * 2 * J, 0, p[2] + (jit() - 0.5) * 2 * J] : p;
    dominoes.push(domino(q, h + (J ? (jit() - 0.5) * 2 * J * 10 : 0), DOM, `domino${dominoes.length}`));
  }

  // =====================================================================
  // 4. Domino amplifier: each slab 1.45x the last
  // =====================================================================
  const lastDom = domPath[domPath.length - 1];
  const hd = lastDom.h;
  const dirD = [Math.cos(hd), 0, Math.sin(hd)];
  const growth = [];
  {
    let prevPos = pointAt(domPath, 0.004 + (dominoes.length - 1) * L.dominoGap).p;
    let prev = DOM;
    for (const k of L.growth) {
      const h = DOM.h * k;
      const size = { t: h * L.growthT, h, w: h / 2 };
      const gap = L.growthGap * prev.h;
      const c = prev.t / 2 + gap + size.t / 2;
      const p = add(prevPos, scale(dirD, c));
      growth.push(domino(p, hd, size, `grow${growth.length}`, 'oak'));
      prevPos = p; prev = size;
    }
  }

  // =====================================================================
  // 5. Catapult lever (runs along +z, perpendicular to the dominoes)
  // =====================================================================
  // A small trebuchet on an axle running along z. Its brass counterweight
  // sits on a short arm just past top-dead-centre, leaning 10 deg toward the
  // slab, so its own weight presses the throwing arm's tip onto the table.
  // The slab's face only has to nudge the weight over the top: gravity then
  // drops it through 100 deg, the throwing arm sweeps up from 250 to 150 deg
  // and meets a stop bar, and the marble leaves its basket 60 deg up,
  // travelling +x. The energy comes from the weight, not the strike.
  // (Earlier tries: a slab striking a bare lever tops out near 1.6 m/s; a
  // bouncy seat scattered launches by +-0.4 m/s; props and posts jammed under
  // the slab. The over-centre trigger has nothing to jam.)
  const big = growth[growth.length - 1];
  const bigPos = big.body.translation();
  const nearZ = bigPos.z; // the run's centre line
  const xe = bigPos.x + big.size.t / 2; // the slab's pivot edge
  const deg = Math.PI / 180;
  const a1 = L.tbA1, a2 = L.tbA2, rw = L.tbWeightR;
  const angW = (90 + L.tbLean) * deg; // weight arm at rest
  const angT = L.tbRest * deg; // throwing arm at rest
  const angS = L.tbRelease * deg; // throwing arm at the stop
  const dT = [Math.cos(angT), Math.sin(angT), 0];
  const nT = [Math.sin(angT), -Math.cos(angT), 0]; // basket's open side = tip velocity direction
  const hy = 0.0045, armLen = a2 + 0.012;
  const H = -(armLen * dT[1] - hy * Math.abs(nT[1])) + 0.0005; // arm tip just touches the table
  const zA = nearZ + big.size.w / 2 + 0.02; // weight-arm plane, just outside the slab
  const zW = nearZ + big.size.w / 2 - 0.028; // weight reaches into the slab's sweep
  const zT = zA + 0.016; // throwing-arm plane
  // Put the weight where the slab's face meets it with the slab ~30 deg over.
  const wy = H + a1 * Math.sin(angW);
  const th = L.tbContact * deg;
  const xw = xe + (rw + wy * Math.sin(th)) / Math.cos(th);
  const P = [xw - a1 * Math.cos(angW), H, zA];
  const lever = dynBody(P, null, 'lever');
  const wTop = [a1 * Math.cos(angW), a1 * Math.sin(angW), 0];
  const wPos = add(wTop, [0, 0, zW - zA]);
  const zt = zT - zA;
  // throwing arm (oak) and its leather basket
  col(at(R.ColliderDesc.cuboid(armLen / 2, hy, 0.008), add(scale(dT, armLen / 2), [0, 0, zt]), qAxis([0, 0, 1], angT)), lever.body, 'oak');
  lever.parts.push({ geo: 'plank', size: [armLen, hy * 2, 0.016], pos: add(scale(dT, armLen / 2), [0, 0, zt]), quat: qAxis([0, 0, 1], angT) });
  // Launch tube: a polished brass cup, flat floor plus eight staves standing
  // 12 mm proud of the marble, so it can only leave once the arm stops, along
  // the tube axis. The bore is polished (near-frictionless): with a grippy
  // lining the marble rolled up the outer wall under centrifugal load and its
  // spin dragged on release, giving bimodal throws (1.3 or 2.1 m/s for the
  // same arm speed).
  const base = add(add(scale(dT, a2), scale(nT, hy)), [0, 0, zt]);
  const cupQ = qYTo(nT);
  const floorT = 0.002, wallR = BALL_R + 0.0008 + 0.0015, wallH = 2 * BALL_R + 0.012;
  col(at(R.ColliderDesc.cylinder(floorT / 2, wallR + 0.0015), add(base, scale(nT, floorT / 2)), cupQ), lever.body, 'polished');
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const sq = qMul(cupQ, qAxis([0, 1, 0], -a));
    const off = qRot(cupQ, [wallR * Math.cos(a), floorT + wallH / 2, wallR * Math.sin(a)]);
    col(at(R.ColliderDesc.cuboid(0.0015, wallH / 2, wallR * Math.tan(Math.PI / 8) + 0.0005), add(base, off), sq), lever.body, 'polished');
  }
  lever.parts.push({ geo: 'cupBasket', pos: base, quat: cupQ, r: wallR + 0.0015, h: floorT + wallH });
  const seat = { lift: floorT + BALL_R };
  // weight arm, crossbar and brass ball weight
  col(capsuleBetween([0, 0, 0], wTop, 0.004), lever.body, 'steel');
  col(capsuleBetween(wTop, wPos, 0.004), lever.body, 'steel');
  col(at(R.ColliderDesc.ball(rw), wPos), lever.body, 'brass');
  col(capsuleBetween([0, 0, -0.004], [0, 0, zt + 0.008], 0.006), lever.body, 'steel');
  lever.parts.push(
    { geo: 'rod', a: [0, 0, 0], b: wTop, r: 0.004, mat: 'steel' },
    { geo: 'rod', a: wTop, b: wPos, r: 0.004, mat: 'steel' },
    { geo: 'weightBall', pos: wPos, r: rw },
    { geo: 'hub', pos: [0, 0, zt / 2], r: 0.006, depth: zt + 0.016, axis: 'z' },
  );
  // The swing ends at a hard stop. It is modelled as the axle's revolute
  // limit (an inelastic constraint): a small collider bar near the axle let
  // the solver overshoot and fling the arm back faster than it arrived.
  {
    const jd = R.JointData.revolute(rv(P), { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    const j = world.createImpulseJoint(jd, ground, lever.body, true);
    j.setLimits(rnd(angS - angT), rnd(10 * deg));
    j.configureMotorVelocity(0, 0.0003);
  }
  // Leather-padded stop bar drawn where the arm comes to rest at the limit.
  {
    const ds = 0.06, br = 0.005;
    const dS = [Math.cos(angS), Math.sin(angS), 0], nS = [Math.sin(angS), -Math.cos(angS), 0];
    const p = add(add(add(P, scale(dS, ds)), scale(nS, hy + br)), [0, 0, zt]);
    statics.push({ geo: 'stopbar', pos: p, r: br, zFrom: zA - 0.01, zTo: zT + 0.03, pivot: P });
  }
  statics.push({ geo: 'trebuchetFrame', pivot: P, zFrom: zA - 0.01, zTo: zT + 0.03 });
  // Felt bumper: catches the slab a few degrees after it has nudged the
  // weight, so the slab's full 1 kg never slams into the trebuchet.
  {
    const hc = 0.17, th2 = L.tbCatch * deg;
    const p = [xe + hc * Math.tan(th2) + 0.01, hc / 2, nearZ - 0.03];
    col(at(R.ColliderDesc.cuboid(0.01, hc / 2, 0.01), p), ground, 'felt');
    statics.push({ geo: 'bumper', pos: p, size: [0.02, hc, 0.02] });
  }
  const ballBPos = add(P, add(base, scale(nT, seat.lift)));
  const ballB = marble(ballBPos, 'ballB', 0);
  // The cup holds the marble with a ball-and-socket constraint at its seat
  // (it still spins freely) and lets go as the arm reaches the stop, which is
  // what a cup does. Thin-walled cup colliders could not hold a 20 g ball
  // against the swing's 20-30 m/s^2: the marble sank 3-5 mm into a stave and
  // squeezed through, scattering the throw between 1.3 and 2.1 m/s.
  const seatLocal = add(base, scale(nT, seat.lift));
  let cupJoint = world.createImpulseJoint(R.JointData.spherical(rv(seatLocal), { x: 0, y: 0, z: 0 }), lever.body, ballB.body, true);
  cupJoint.setContactsEnabled(false);
  // Let go on the step before the arm would reach the stop. (At 11.8 rad/s
  // the arm turns ~2.8 deg per step, so a fixed angle threshold sometimes
  // fired only after the stop had already halted arm and marble together.)
  const stopAngle = angS - angT; // relative rotation (negative)
  const leverAngle = () => angleZ(lever.body.rotation());
  const releaseCup = () => {
    if (!cupJoint) return;
    const next = leverAngle() + lever.body.angvel().z * DT;
    if (next <= stopAngle + L.tbReleaseLead * deg) { world.removeImpulseJoint(cupJoint, true); cupJoint = null; }
  };

  // =====================================================================
  // 6. Vortex funnel (hyperbolic profile: y = top - k (1/r - 1/R1))
  // =====================================================================
  const FN = { x: L.funnelX, z: L.funnelZ, top: L.funnelTop, R1: 0.13, R2: 0.02, depth: L.funnelDepth };
  const kF = FN.depth / (1 / FN.R2 - 1 / FN.R1);
  const spoutBottom = FN.top - FN.depth - 0.03; // 30 mm spout straightens the drain
  const fProfile = [[FN.R2, spoutBottom]];
  for (let i = 0; i <= 24; i++) {
    const r = FN.R2 * Math.pow(FN.R1 / FN.R2, i / 24);
    fProfile.push([r, FN.top - kF * (1 / r - 1 / FN.R1)]);
  }
  fProfile.push([FN.R1, FN.top + 0.018]); // rolled lip
  {
    const { vertices, indices } = latheMesh(fProfile, 56);
    col(at(R.ColliderDesc.trimesh(vertices, indices), [FN.x, 0, FN.z]), ground, 'copper');
    statics.push({ geo: 'funnel', pos: [FN.x, 0, FN.z], profile: fProfile, R1: FN.R1, top: FN.top });
  }

  // =====================================================================
  // 7. Helix, return rail and 8. Newton row
  // =====================================================================
  // 2.5 mm gaps: each impact happens in its own time steps, so momentum hops
  // ball to ball as in a real cradle. With 1 mm gaps the solver handled all
  // four contacts at once and the row just shuffled forward together. The run
  // under the row is polished so struck (not yet rolling) marbles skid
  // across each gap without bleeding speed.
  const rowN = 4, rowPitch = 2 * BALL_R + 0.0025;
  const rowLen = 0.03 + rowN * rowPitch + 0.01;
  const hStart = [FN.x, spoutBottom - L.helixDrop, FN.z - 0.03];
  const route = buildPath(hStart, Math.PI / 2, [
    // Catch zone under the spout, 10 % down: the helix's banking eases in
    // over +-6 cm and lifts the outer rail; at 3 % that left a flat spot
    // where a drained marble could come to rest.
    { len: 0.045, grade: 0.1 },
    { r: L.helixR, angle: -2 * Math.PI * L.helixTurns, grade: L.helixGrade, bank: L.helixBank, guard: true },
    { len: L.backRun, grade: L.backGrade },
    { r: 0.15, angle: -Math.PI / 2, grade: 0.03, bank: 0.3, guard: true },
    { len: 0.06, grade: 0.07 },
    { len: rowLen, grade: 0 },
  ]);
  const helixEndS = 0.045 + L.helixR * 2 * Math.PI * L.helixTurns;
  const helixEndIdx = route.findIndex((p) => p.s >= helixEndS);
  const rowRunIdx = route.findIndex((p) => p.s >= route[route.length - 1].s - rowLen - 0.001);
  const routeRails = rails(route, { name: 'helix', supports: false, polishFrom: rowRunIdx });
  // posts only where the route runs over open table
  for (let i = helixEndIdx + 6; i < route.length - 2; i += 12) {
    const { U, S } = routeRails.F[i]; const P0 = route[i].p;
    const l = add(add(P0, scale(S, RAIL_GAP / 2)), scale(U, -SEAT));
    const r2 = add(add(P0, scale(S, -RAIL_GAP / 2)), scale(U, -SEAT));
    const mid = add(scale(add(l, r2), 0.5), scale(U, -0.0075));
    statics.push({ geo: 'tie', a: l, b: r2, mid, U });
    statics.push({ geo: 'post', top: mid, bottom: [mid[0], 0, mid[2]] });
  }
  // helix column and spokes
  {
    const centre = [FN.x + L.helixR, 0, FN.z - 0.03 + 0.045];
    const spokes = [];
    for (let i = 4; i < helixEndIdx; i += 9) {
      const { U } = routeRails.F[i]; const P0 = route[i].p;
      const under = add(P0, scale(U, -SEAT - 0.006));
      spokes.push(under);
    }
    statics.push({ geo: 'helixColumn', centre, top: hStart[1] + 0.03, spokes });
  }
  // Catch box under the spout: a back wall and two tall side walls (open
  // toward the helix). The marble leaves the spout spinning at up to 1.3 m/s;
  // on open rails it sometimes bounced straight out.
  {
    const F0 = routeRails.F[0];
    const q = qBasis(F0.T, F0.U, F0.S); // local x along the track, y up, z across
    const len = 0.06, wallH = 0.045, th = 0.0015, half = BALL_R + 0.003;
    const base = add(route[0].p, scale(F0.U, -SEAT - RAIL_R)); // rail-top plane
    for (const sd of [1, -1]) {
      const c = add(add(add(base, scale(F0.T, len / 2 - 0.016)), scale(F0.S, sd * (half + th / 2))), scale(F0.U, wallH / 2));
      col(at(R.ColliderDesc.cuboid(len / 2, wallH / 2, th / 2), c, q), ground, 'brass');
    }
    const bc = add(add(base, scale(F0.T, -0.016 - th / 2)), scale(F0.U, wallH / 2));
    col(at(R.ColliderDesc.cuboid(th / 2, wallH / 2, half + th), bc, q), ground, 'brass');
    statics.push({ geo: 'catchBox', base, quat: q, len, wallH, th, half, back: -0.016 });
  }
  // Newton row: four glass marbles 1 mm apart on the level run
  const rowStartS = route[route.length - 1].s - rowLen + 0.03;
  const row = [];
  for (let i = 0; i < rowN; i++) {
    row.push(marble(pointAt(route, rowStartS + i * rowPitch).p, `row${i}`, [1, 2, 3, 1][i], { asleep: true }));
  }
  const routeEnd = route[route.length - 1];

  // =====================================================================
  // 9. Bowling lane and ten pins (real pin profile at ball-matched scale)
  // =====================================================================
  const laneDir = [Math.cos(routeEnd.h), 0, Math.sin(routeEnd.h)]; // -x
  const laneW = 0.126, laneLen = L.laneLen; // real lane 41.5 in = 121 mm at this scale, plus gutter clearance
  // The deck falls 3 % toward the pins so the light marble arrives with
  // enough pace to carry through them into the pit.
  const deckTop0 = routeEnd.p[1] - BALL_R - 0.008;
  const laneG = L.laneGrade;
  const deckAt = (dist) => deckTop0 - laneG * dist;
  const deckTop = deckAt(laneLen); // at the pit end
  const laneStart = add(routeEnd.p, scale(laneDir, 0.004));
  const laneMid = add(laneStart, scale(laneDir, laneLen / 2));
  const laneEnd = add(laneStart, scale(laneDir, laneLen));
  const laneTh = Math.atan(laneG);
  const laneQ = qAxis([0, 0, 1], laneTh * -laneDir[0]); // raise the start end
  const deckN = qRot(laneQ, [0, 1, 0]);
  const midTop = [laneMid[0], deckAt(laneLen / 2), laneMid[2]];
  col(at(R.ColliderDesc.cuboid(laneLen / 2 / Math.cos(laneTh), 0.006, laneW / 2), add(midTop, scale(deckN, -0.006)), laneQ), ground, 'maple');
  for (const sd of [1, -1]) {
    const p = add(add(midTop, scale(deckN, 0.007)), [0, 0, sd * (laneW / 2 + 0.005)]);
    col(at(R.ColliderDesc.cuboid(laneLen / 2 / Math.cos(laneTh), 0.007, 0.005), p, laneQ), ground, 'walnut');
  }
  statics.push({ geo: 'lane', mid: midTop, quat: laneQ, len: laneLen / Math.cos(laneTh), w: laneW, start: laneStart, end: laneEnd, topStart: deckTop0, topEnd: deckTop });
  // pin: real profile (inches: height, radius) scaled so a 25 mm ball is a
  // 218 mm bowling ball (x0.1147); mass 0.225x the ball, as in real bowling
  const S_PIN = 0.1147 * 0.0254;
  const pinProfile = [[0, 0.95], [0.75, 1.5], [2.25, 2.1], [4.5, 2.383], [6, 2.25], [7.5, 1.8], [9, 1.15], [10, 0.9], [11, 0.95], [12.3, 1.27], [13.5, 1.24], [14.4, 0.9], [15, 0.2]]
    .map(([hh, rr]) => [rr * S_PIN, hh * S_PIN]);
  const pinHull = [];
  for (const [rr, yy] of pinProfile) for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    pinHull.push(rnd(rr * Math.cos(a)), rnd(yy), rnd(rr * Math.sin(a)));
  }
  const pins = [];
  const headX = laneEnd[0] + 0.02 + 3 * 0.0303; // back row 20 mm from the pit
  for (let k = 0; k < 4; k++) {
    for (let j = 0; j <= k; j++) {
      const px = headX - k * 0.0303 * -laneDir[0];
      const p = [px, deckAt(Math.abs(laneStart[0] - px)) + 0.0001, laneMid[2] + L.pinOffset + (j - k / 2) * 0.035];
      // Square to the sloped deck: standing plumb on the slope they rocked on
      // their 5.6 mm bases. Not created asleep: a pin woken mid-settle fell
      // through its placement gap before the deck contact engaged.
      const e = dynBody(p, laneQ, `pin${pins.length}`);
      const d = R.ColliderDesc.convexHull(new Float32Array(pinHull));
      col(d, e.body, 'pin');
      e.body.collider(0).setMass(L.pinMass);
      e.parts.push({ geo: 'pin', profile: pinProfile });
      pins.push(e);
    }
  }

  // =====================================================================
  // 10. Finish: bucket lever raises the flag
  // =====================================================================
  // A bent lever on a z axle beside the lane end. Its short arm starts 45 deg
  // up and carries, on a hinge, a tinplate bucket that hangs level (like a
  // gondola) just past the deck; its long arm is a light balsa flag pole
  // lying toward -x on a rest. Weight in the bucket swings the short arm down
  // to -45 deg: the load's torque stays positive the whole way, the bucket
  // stays upright and clear of the table, and the pole stands up 3 deg past
  // vertical against the axle's limit, where its own weight holds it.
  // (A rigid bucket tipped its contents out and hit the table at 49 deg.)
  const sx = -laneDir[0]; // +1: toward the lane
  const FL = { arm: 0.04, pole: 0.24 };
  // bucket spans the whole lane width so pins falling off the deck count too
  const bw = 0.06, bwz = laneW + 0.004, bd = 0.024, wallT = 0.0015, bail = 0.004;
  const bucketX = laneEnd[0] - sx * (0.004 + bw / 2);
  const rimY = deckTop - 0.006;
  const hinge = [bucketX, rimY + bail, laneMid[2] + (bwz / 2 + 0.004)]; // on the bucket's side
  const r45 = FL.arm * Math.SQRT1_2;
  const flagP = [hinge[0] - sx * r45, hinge[1] - r45, laneMid[2] + bwz / 2 + 0.024];
  const flag = dynBody(flagP, null, 'flag');
  const bucket = dynBody(hinge, null, 'bucket');
  {
    const armEnd = [sx * r45, r45, 0];
    const hingeLocal = [hinge[0] - flagP[0], hinge[1] - flagP[1], hinge[2] - flagP[2]];
    // thin wire arm and a short crossbar along z to the hinge
    col(capsuleBetween([0, 0, 0], armEnd, 0.0022), flag.body, 'sheet');
    col(capsuleBetween(armEnd, hingeLocal, 0.0022), flag.body, 'sheet');
    // balsa pole toward -x, and an 8 g brass counterweight near the axle so
    // the empty lever rests on the pole stand
    const tip = [-sx * FL.pole, 0, 0];
    col(capsuleBetween([0, 0, 0], tip, 0.0025), flag.body, 'balsa');
    const cwLocal = [-sx * 0.03, 0.006, 0];
    col(at(R.ColliderDesc.cylinder(0.006, 0.0052), cwLocal), flag.body, 'brass');
    flag.parts.push(
      { geo: 'rod', a: [0, 0, 0], b: armEnd, r: 0.0022, mat: 'brass' },
      { geo: 'rod', a: armEnd, b: hingeLocal, r: 0.0022, mat: 'brass' },
      { geo: 'pole', a: [0, 0, 0], b: tip, r: 0.0025 },
      { geo: 'flagCloth', at: tip, len: 0.065, h: 0.042, dir: -sx },
      { geo: 'flagWeight', pos: cwLocal, r: 0.0052, h: 0.012 },
      { geo: 'hub', pos: [0, 0, 0], r: 0.006, depth: 0.014 },
    );
    // the bucket (own body, hinge at its origin)
    const zc = laneMid[2] - hinge[2]; // bucket centre relative to the hinge
    const floorY = -bail - bd;
    col(at(R.ColliderDesc.cuboid(bw / 2 + wallT, wallT / 2, bwz / 2 + wallT), [0, floorY - wallT / 2, zc]), bucket.body, 'sheet');
    const back = 0.03; // backboard rises above the rim on the far side
    for (const [x, z, hx, hz, h0, h1] of [
      [sx * (bw / 2 + wallT / 2), zc, wallT / 2, bwz / 2, floorY, -bail],
      [-sx * (bw / 2 + wallT / 2), zc, wallT / 2, bwz / 2, floorY, -bail + back],
      [0, zc + (bwz / 2 + wallT / 2), bw / 2, wallT / 2, floorY, -bail],
      [0, zc - (bwz / 2 + wallT / 2), bw / 2, wallT / 2, floorY, -bail],
    ]) {
      col(at(R.ColliderDesc.cuboid(hx, (h1 - h0) / 2, hz), [x, (h0 + h1) / 2, z]), bucket.body, 'sheet');
    }
    bucket.parts.push({ geo: 'bucket', floorY, zc, w: bw, wz: bwz, d: bd, wall: wallT, back, sx });
    const jb = world.createImpulseJoint(R.JointData.revolute(rv(hingeLocal), { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }), flag.body, bucket.body, true);
    jb.setContactsEnabled(false);
    const jd = R.JointData.revolute(rv(flagP), { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    const j = world.createImpulseJoint(jd, ground, flag.body, true);
    // pole swings from -x (180 deg) up to 3 deg past vertical
    j.setLimits(rnd(-sx * 93 * deg), rnd(sx * 2 * deg));
    j.configureMotorVelocity(0, 0.00002);
    // rest under the pole, near its tip
    const restH = flagP[1] - 0.0025;
    const restP = [flagP[0] + tip[0] * 0.8, restH / 2, flagP[2]];
    col(at(R.ColliderDesc.cuboid(0.004, restH / 2, 0.004), restP), ground, 'walnut');
    statics.push({ geo: 'flagStand', pivot: flagP, rest: restP, restH, bellAt: [flagP[0] + sx * 0.035, flagP[1] + FL.pole - 0.01, flagP[2] + 0.028] });
  }

  // =====================================================================
  // stage tracking
  // =====================================================================
  const stages = [
    { key: 'pendulum', name: 'Pendulum release', t: null },
    { key: 'rails', name: 'Switchback rails', t: null },
    { key: 'dominoes', name: 'Domino run', t: null },
    { key: 'growth', name: 'Domino amplifier', t: null },
    { key: 'catapult', name: 'Trebuchet', t: null },
    { key: 'funnel', name: 'Vortex funnel', t: null },
    { key: 'helix', name: 'Helix', t: null },
    { key: 'cradle', name: 'Newton row', t: null },
    { key: 'bowling', name: 'Bowling', t: null },
    { key: 'flag', name: 'Flag', t: null },
  ];
  const stageByKey = Object.fromEntries(stages.map((s) => [s.key, s]));
  const flagAngle = () => angleZ(flag.body.rotation());
  const checks = {
    rails: () => ballA.body.translation().x > ballAPos[0] + 0.03,
    dominoes: () => tiltOf(dominoes[0].body.rotation()) > 0.15,
    growth: () => tiltOf(growth[0].body.rotation()) > 0.12,
    catapult: () => Math.abs(lever.body.angvel().z) > 0.5,
    funnel: () => {
      const p = ballB.body.translation();
      return Math.hypot(p.x - FN.x, p.z - FN.z) < FN.R1 && p.y < FN.top + 0.03 && p.y > spoutBottom;
    },
    helix: () => stageByKey.funnel.t != null && ballB.body.translation().y < spoutBottom - 0.01,
    cradle: () => { const v = row[rowN - 1].body.linvel(); return Math.hypot(v.x, v.y, v.z) > 0.05; },
    bowling: () => pins.some((p) => tiltOf(p.body.rotation()) > 0.3),
    flag: () => flagAngle() < -80 * deg,
  };

  const m = {
    R, world, ground, statics, dynamics, named, colMat, stages, layout: L,
    time: 0, running: false, steps: 0,
    eventQueue: opts.events ? new R.EventQueue(true) : null,
    refs: { ballA, ballB, pend, lever, dominoes, growth, track, trackRails, domPath, pivot, trebPivot: P, funnel: FN, route, row, pins, flag, flagPivot: flagP, laneMid, deckTop },
    flagAngle,
    start() {
      if (m.running) return;
      pend.body.setBodyType(R.RigidBodyType.Dynamic, true);
      m.running = true;
      stageByKey.pendulum.t = 0;
    },
    step() {
      world.step(m.eventQueue || undefined);
      m.steps++;
      releaseCup();
      if (!m.running) return;
      m.time += DT;
      for (const s of stages) {
        if (s.t == null && checks[s.key] && checks[s.key]()) s.t = m.time;
      }
    },
    current() {
      let cur = null;
      for (const s of stages) if (s.t != null) cur = s;
      return cur;
    },
  };

  // Let every resting body settle into contact before the clock starts.
  for (let i = 0; i < (opts.settleSteps ?? 120); i++) m.step();
  return m;
}

// Rotation angle about z of a pure-z quaternion, wrapped to (-pi, pi]. q and
// -q are the same rotation; without the wrap, -100 deg could read as +260.
function angleZ(q) {
  let a = 2 * Math.atan2(q.z, q.w);
  if (a > Math.PI) a -= 2 * Math.PI;
  if (a <= -Math.PI) a += 2 * Math.PI;
  return a;
}

// Surface of revolution about +y from a [radius, y] profile.
function latheMesh(profile, seg) {
  const verts = [], idx = [];
  for (const [r, y] of profile) {
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      verts.push(rnd(r * Math.cos(a)), rnd(y), rnd(r * Math.sin(a)));
    }
  }
  for (let i = 0; i + 1 < profile.length; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * seg + j, b = i * seg + ((j + 1) % seg), c = (i + 1) * seg + j, d = (i + 1) * seg + ((j + 1) % seg);
      idx.push(a, c, b, b, c, d);
    }
  }
  return { vertices: new Float32Array(verts), indices: new Uint32Array(idx) };
}

// Largest distance of line[i+1..j-1] from the segment line[i]-line[j].
function maxDev(line, i, j) {
  const a = line[i], ab = sub(line[j], a); const l2 = dot(ab, ab);
  let worst = 0;
  for (let k = i + 1; k < j; k++) {
    const ap = sub(line[k], a);
    const t = dot(ap, ab) / l2;
    worst = Math.max(worst, len(sub(ap, scale(ab, t))));
  }
  return worst;
}

// Spherical bowl (inside surface) of radius r opening upward, polar angle up to `open`.
function bowlMesh(r, open, seg, rings) {
  const verts = [0, -r, 0];
  for (let i = 1; i <= rings; i++) {
    const th = (open * i) / rings;
    for (let j = 0; j < seg; j++) {
      const ph = (j / seg) * Math.PI * 2;
      verts.push(r * Math.sin(th) * Math.cos(ph), -r * Math.cos(th), r * Math.sin(th) * Math.sin(ph));
    }
  }
  const idx = [];
  for (let j = 0; j < seg; j++) idx.push(0, 1 + ((j + 1) % seg), 1 + j);
  for (let i = 1; i < rings; i++) {
    const a = 1 + (i - 1) * seg, b = 1 + i * seg;
    for (let j = 0; j < seg; j++) {
      const j1 = (j + 1) % seg;
      idx.push(a + j, a + j1, b + j1, a + j, b + j1, b + j);
    }
  }
  return { vertices: new Float32Array(verts.map(rnd)), indices: new Uint32Array(idx) };
}
export { bowlMesh };
