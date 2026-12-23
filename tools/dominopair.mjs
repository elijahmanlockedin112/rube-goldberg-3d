// Sweep: does a falling domino of height h topple one k times larger at gap g?
import R from '@dimforge/rapier3d-compat';
import { MATERIALS } from '../src/machine.js';
import { tiltOf } from '../src/math.js';
await R.init();

function trial({ h = 0.072, k = 1.5, gapF = 0.5, tr = 0.156, dens = 1150, fric = MATERIALS.domino.friction, rest = MATERIALS.domino.restitution, push = 2.0 }) {
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 240;
  world.integrationParameters.lengthUnit = 0.05;
  world.integrationParameters.numSolverIterations = 8;
  const g = world.createRigidBody(R.RigidBodyDesc.fixed());
  const mk = (desc, m) => desc.setFriction(m.f).setRestitution(m.r).setRestitutionCombineRule(R.CoefficientCombineRule.Multiply).setDensity(m.d || 1);
  world.createCollider(mk(R.ColliderDesc.cuboid(1, 0.03, 1).setTranslation(0, -0.03, 0), { f: MATERIALS.walnut.friction, r: MATERIALS.walnut.restitution }), g);
  const dom = (x, hh, tilt = 0) => {
    const t = hh * tr, w = hh / 2, br = Math.min(0.0009, t * 0.12);
    // tilt about the front-bottom edge at (x + t/2, 0)
    const ex = x + t / 2;
    const cx = ex + (-t / 2) * Math.cos(tilt) + (hh / 2) * Math.sin(tilt);
    const cy = (t / 2) * Math.sin(tilt) + (hh / 2) * Math.cos(tilt);
    const b = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(cx, cy + 1e-4, 0)
      .setRotation({ x: 0, y: 0, z: Math.sin(-tilt / 2), w: Math.cos(-tilt / 2) }));
    world.createCollider(mk(R.ColliderDesc.roundCuboid(t / 2 - br, hh / 2 - br, w / 2 - br, br), { f: fric, r: rest, d: dens }), b);
    return { b, t };
  };
  const A = dom(0, h, 0.25);
  const gap = gapF * h;
  const B = dom(A.t / 2 + gap + (h * k * tr) / 2, h * k);
  void push;
  let maxB = 0;
  for (let i = 0; i < 240 * 3; i++) { world.step(); maxB = Math.max(maxB, tiltOf(B.b.rotation())); }
  if (process.env.DBG) console.log('A', tiltOf(A.b.rotation()).toFixed(2), 'B', tiltOf(B.b.rotation()).toFixed(2), 'maxB', maxB.toFixed(2));
  return tiltOf(B.b.rotation());
}

const ks = [1.4, 1.5, 1.6];
const gaps = [0.45, 0.55, 0.65, 0.75, 0.85];
for (const tr of [0.156, 0.12, 0.1]) {
  console.log(`thickness/height ${tr}`);
  for (const k of ks) {
    console.log(` k ${k}: ` + gaps.map((gf) => `${gf}:${trial({ k, gapF: gf, tr }) > 1.2 ? 'Y' : 'n'}`).join(' '));
  }
}
