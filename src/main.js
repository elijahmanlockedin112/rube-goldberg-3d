// Live simulation + rendering. The physics world (machine.js) steps at a
// fixed 240 Hz; the renderer interpolates between the last two physics states.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import R from 'rapier';
import { buildMachine, DT } from './machine.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeMaterials, buildStatic, buildBody, mergeStatics } from './render.js';
import { Foley } from './audio.js';
import { tiltOf } from './math.js';

const params = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const isPhone = matchMedia('(max-width: 700px)').matches || /Mobi|Android|iPhone/.test(navigator.userAgent);

await R.init();

// ---------- three.js ----------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isPhone ? 2 : 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x11100e);
scene.fog = new THREE.Fog(0x11100e, 3.2, 7.5);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

const camera = new THREE.PerspectiveCamera(34, 1, 0.01, 30);
camera.position.set(0.3, 1.25, 2.4);

// Key: warm late-afternoon sun from the front-left with crisp shadows over
// the whole table; fill: sky/bounce hemisphere; rim: cool from behind.
const key = new THREE.DirectionalLight(0xffe9cf, 2.6);
key.position.set(-1.3, 2.9, 1.7);
key.target.position.set(0, 0, -0.05);
key.castShadow = true;
key.shadow.mapSize.set(isPhone ? 2048 : 4096, isPhone ? 2048 : 4096);
Object.assign(key.shadow.camera, { left: -1.9, right: 1.9, top: 1.3, bottom: -1.3, near: 0.5, far: 7 });
key.shadow.bias = -0.0002; key.shadow.normalBias = 0.003;
scene.add(key, key.target);
scene.add(new THREE.HemisphereLight(0xd6dcff, 0x3a2414, 0.45));
const rim = new THREE.DirectionalLight(0xbcd0ff, 0.9);
rim.position.set(1.8, 1.4, -2.4);
scene.add(rim);

const M = makeMaterials(isPhone);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 0.15; controls.maxDistance = 5;
controls.maxPolarAngle = Math.PI * 0.49;
controls.target.set(0, 0.1, 0);

// ---------- machine + visuals ----------
const foley = new Foley();
let machine = null;
let staticRoot = null, dynRoot = null;
let bodies = []; // { body, obj, prevP, prevQ, curP, curQ }

function buildWorld() {
  if (machine) { machine.world.free(); }
  machine = buildMachine(R, { events: true });
  if (staticRoot) scene.remove(staticRoot);
  if (dynRoot) scene.remove(dynRoot);
  staticRoot = new THREE.Group(); dynRoot = new THREE.Group();
  for (const d of machine.statics) { const o = buildStatic(d, M); if (o) staticRoot.add(o); }
  staticRoot = mergeStatics(staticRoot, mergeGeometries);
  bodies = machine.dynamics.map((e) => {
    const obj = buildBody(e, M);
    dynRoot.add(obj);
    const t = e.body.translation(), q = e.body.rotation();
    const cur = { p: new THREE.Vector3(t.x, t.y, t.z), q: new THREE.Quaternion(q.x, q.y, q.z, q.w) };
    return { e, body: e.body, obj, prevP: cur.p.clone(), prevQ: cur.q.clone(), curP: cur.p, curQ: cur.q };
  });
  scene.add(staticRoot, dynRoot);
  // collider handle -> size hint for sound pitch (bigger = lower)
  sizeOf = new Map();
  for (const e of machine.dynamics) {
    const h = e.size ? e.size.h / 0.048 : 1;
    for (let i = 0; i < e.body.numColliders(); i++) sizeOf.set(e.body.collider(i).handle, h);
  }
  syncVisuals(1);
  resetUI();
}
let sizeOf = new Map();

// Checkered flag cloth: a travelling wave that grows as the pole stands up.
let finished = false;
function waveFlags(t) {
  if (!machine) return;
  const up = Math.min(1, Math.max(0, -machine.flagAngle() / (Math.PI / 2)));
  dynRoot.traverse((m) => {
    const w = m.userData && m.userData.wave;
    if (!w) return;
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const bx = w.base[i * 3], by = w.base[i * 3 + 1];
      const f = Math.min(1, -by / w.len); // 0 at the hoist, 1 at the fly end
      pos.setZ(i, Math.sin(f * 7 - t * 8) * 0.004 * f * (0.25 + up) + Math.sin(bx * 90 + t * 5) * 0.0008 * f);
    }
    pos.needsUpdate = true;
    m.geometry.computeVertexNormals();
  });
}

function capture() {
  for (const b of bodies) {
    b.prevP.copy(b.curP); b.prevQ.copy(b.curQ);
  }
}
function readBack() {
  for (const b of bodies) {
    const t = b.body.translation(), q = b.body.rotation();
    b.curP.set(t.x, t.y, t.z); b.curQ.set(q.x, q.y, q.z, q.w);
  }
}
const _q = new THREE.Quaternion();
function syncVisuals(alpha) {
  for (const b of bodies) {
    b.obj.position.lerpVectors(b.prevP, b.curP, alpha);
    _q.copy(b.prevQ).slerp(b.curQ, alpha);
    b.obj.quaternion.copy(_q);
  }
}

function stepOnce() {
  capture();
  machine.step();
  readBack();
  const eq = machine.eventQueue;
  if (eq) {
    eq.drainContactForceEvents((ev) => {
      const h1 = ev.collider1(), h2 = ev.collider2();
      const m1 = machine.colMat.get(h1), m2 = machine.colMat.get(h2);
      const f = ev.totalForceMagnitude() * DT; // impulse, N*s
      const hint = Math.max(sizeOf.get(h1) || 1, sizeOf.get(h2) || 1);
      foley.impact(machine.time, h1, h2, m1, m2, f * 60, hint);
    });
    eq.drainCollisionEvents(() => {});
  }
}

// ---------- stage copy ----------
function stageNotes() {
  const r = machine.refs, L = machine.layout;
  const slabs = r.growth.map((g) => Math.round(g.size.h * 1000));
  const last = r.growth[r.growth.length - 1];
  const lastMass = last.body.mass();
  return {
    ready: 'Every part is a rigid body in a live physics simulation at 1:1 scale. Press Run.',
    pendulum: `A ${(r.pend.body.mass()).toFixed(2)} kg brass bob drops from ${Math.round(L.pendAngle * 57.3)}° and strikes a 25 mm steel ball.`,
    rails: 'Three switchbacks of 5.6 mm brass rod. Each turn is banked 20°, which keeps the ball seated anywhere from 0 to 1.1 m/s.',
    dominoes: `${r.dominoes.length} dominoes, 48 mm tall, ${Math.round(L.dominoGap * 1000)} mm apart.`,
    growth: `Each slab is ${L.growth[0]}× the one before: ${slabs.join(', ')} mm. The last weighs ${lastMass.toFixed(2)} kg, ${Math.round(lastMass / r.dominoes[0].body.mass())}× the first domino.`,
    catapult: 'The slab tips a 0.49 kg brass counterweight past top-dead-centre. The arm swings 100° into its stop and throws a glass marble at about 2.2 m/s.',
    funnel: 'A hyperbolic funnel with a 13 cm rim. As the marble spirals inward it speeds up, then drains through the 20 mm spout.',
    helix: 'One and a half banked turns. Turning a rolling ball means swinging its spin axis around, and the friction that takes caps it near 0.25 m/s.',
    cradle: 'Four glass marbles, 2.5 mm apart on polished rails. Momentum hops ball to ball; the middle ones stop dead.',
    bowling: 'Ten pins at 1:8.7 scale: real pin profile, each 0.225× the marble’s mass, the same ratio as real bowling.',
    flag: 'Weight in the bucket swings the arm through 90°. The pole stands 3° past vertical, where its own weight locks it up.',
  };
}

// ---------- UI ----------
let playing = false, started = false, speedIdx = 0, camMode = params.get('free') ? 'free' : 'director';
const speeds = [1, 0.5, 0.25, 0.1];
function resetUI() {
  $('track').innerHTML = machine.stages.map(() => '<i></i>').join('');
  setStage(null);
  $('clock').textContent = '0.00 s';
  $('finish').textContent = '';
  finished = false;
  shownStage = undefined;
  setStage(null);
  setPlayButton();
}
let shownStage = undefined;
function setStage(s) {
  if (s === shownStage) return;
  shownStage = s;
  const notes = stageNotes();
  const i = s ? machine.stages.indexOf(s) + 1 : 0;
  $('stageNum').textContent = String(i).padStart(2, '0');
  $('stageName').textContent = s ? s.name : 'Ready';
  $('stageNote').textContent = s ? notes[s.key] || '' : notes.ready;
  [...$('track').children].forEach((el, k) => {
    el.className = k < i - 1 ? 'done' : k === i - 1 ? 'now' : '';
  });
}
function setPlayButton() {
  const b = $('play');
  const label = !started ? 'Run' : playing ? 'Pause' : 'Resume';
  b.querySelector('.label').textContent = label;
  b.querySelector('svg').innerHTML = playing ? '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>' : '<path d="M7 5v14l12-7z"/>';
  b.setAttribute('aria-label', label);
}
$('play').addEventListener('click', () => {
  foley.unlock();
  if (!started) { machine.start(); started = true; playing = true; }
  else playing = !playing;
  setPlayButton();
});
$('reset').addEventListener('click', () => {
  started = false; playing = false; acc = 0;
  buildWorld();
  director.reset();
});
$('speed').addEventListener('click', () => {
  speedIdx = (speedIdx + 1) % speeds.length;
  $('speedBtn').textContent = `${speeds[speedIdx]}×`.replace('0.', '.');
  $('speedTxt').textContent = speeds[speedIdx] === 1 ? 'real time' : `slow motion ${speeds[speedIdx]}×`;
});
$('cam').addEventListener('click', () => setCam(camMode === 'director' ? 'free' : 'director'));
$('sound').addEventListener('click', () => {
  foley.unlock();
  foley.setEnabled(!foley.enabled);
  $('soundWave').style.opacity = foley.enabled ? 1 : 0.15;
});
function setCam(mode) {
  camMode = mode;
  $('camTxt').textContent = mode === 'director' ? 'Director' : 'Free';
  if (mode === 'director') director.reset(true);
}
controls.addEventListener('start', () => { if (camMode === 'director') setCam('free'); });
addEventListener('keydown', (e) => {
  if (e.code === 'Space') { e.preventDefault(); $('play').click(); }
  if (e.key === 'r' || e.key === 'R') $('reset').click();
});

// ---------- camera director ----------
// Each stage has a shot: a target to look at (often a moving body) and an
// offset for the camera. Position and target ease toward the shot.
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const bodyPos = (b) => { const t = b.translation(); return v3(t.x, t.y, t.z); };
const director = {
  pos: camera.position.clone(), tgt: v3(0, 0.1, 0), orbit: 0, wave: 0,
  reset(keepPose) {
    this.wave = 0;
    if (keepPose) { this.pos.copy(camera.position); this.tgt.copy(controls.target); return; }
    this.orbit = 0;
    const s = this.shot(0); // start exactly on the opening shot
    this.pos.copy(s.pos); this.tgt.copy(s.tgt);
  },
  shot(dt) {
    const r = machine.refs;
    const s = machine.current();
    const k = s ? s.key : 'ready';
    if (k === 'ready') {
      // slow drift across the front of the table, never behind it
      this.orbit += dt * 0.05;
      const c = v3(-0.05, 0.1, -0.16);
      if (innerWidth / innerHeight < 0.8) {
        // portrait: look down the machine's long diagonal so it fits the frame
        const a = 0.95 + Math.sin(this.orbit) * 0.18;
        return { tgt: c, pos: c.clone().add(v3(Math.sin(a) * 2.5, 1.9, Math.cos(a) * 2.5)), ease: 1.5 };
      }
      const a = Math.sin(this.orbit) * 0.5;
      return { tgt: c, pos: c.clone().add(v3(Math.sin(a) * 1.85, 0.82, Math.cos(a) * 1.85)), ease: 1.5 };
    }
    if (k === 'pendulum') {
      const p = bodyPos(r.ballA.body);
      return { tgt: p.clone().add(v3(-0.02, 0.06, 0)), pos: p.clone().add(v3(0.12, 0.16, 0.42)), ease: 2.2 };
    }
    if (k === 'rails') {
      const p = bodyPos(r.ballA.body);
      return { tgt: p, pos: p.clone().add(v3(0.32, 0.26, 0.62)), ease: 1.6 };
    }
    if (k === 'dominoes') {
      while (this.wave < r.dominoes.length - 1 && tiltOf(r.dominoes[this.wave + 1].body.rotation()) > 0.25) this.wave++;
      const p = bodyPos(r.dominoes[Math.min(r.dominoes.length - 1, this.wave + 2)].body);
      return { tgt: p.clone().setY(0.03), pos: p.clone().add(v3(0.05, 0.22, 0.48)), ease: 1.8 };
    }
    if (k === 'growth') {
      const a = bodyPos(r.growth[0].body), b = bodyPos(r.growth[r.growth.length - 1].body);
      const c = a.clone().lerp(b, 0.6).setY(0.1);
      return { tgt: c, pos: c.clone().add(v3(-0.05, 0.2, 0.85)), ease: 1.4 };
    }
    if (k === 'catapult') {
      const p = bodyPos(r.ballB.body);
      const c = v3(Math.max(p.x, r.trebPivot[0]), Math.max(0.15, p.y * 0.8), r.trebPivot[2]);
      return { tgt: c, pos: c.clone().add(v3(-0.1, 0.12, 1.15)), ease: 1.6 };
    }
    if (k === 'funnel') {
      const f = r.funnel;
      const c = v3(f.x, f.top - 0.03, f.z);
      return { tgt: c, pos: c.clone().add(v3(-0.08, 0.3, 0.42)), ease: 1.8 };
    }
    if (k === 'helix') {
      const p = bodyPos(r.ballB.body);
      const c = v3(r.funnel.x + 0.075, p.y, r.funnel.z + 0.015);
      return { tgt: c.clone().lerp(p, 0.5), pos: c.clone().add(v3(0.12, 0.14, 0.5)), ease: 1.5 };
    }
    if (k === 'cradle') {
      const a = bodyPos(r.row[0].body), b = bodyPos(r.row[r.row.length - 1].body);
      const c = a.clone().lerp(b, 0.5);
      return { tgt: c, pos: c.clone().add(v3(0.02, 0.07, 0.3)), ease: 2 };
    }
    if (k === 'bowling') {
      const p = bodyPos(r.row[r.row.length - 1].body);
      const pinsAt = v3(r.laneMid[0] - 0.22, r.deckTop, r.laneMid[2]);
      const c = p.clone().lerp(pinsAt, 0.6);
      return { tgt: c, pos: c.clone().add(v3(0.32, 0.12, 0.26)), ease: 1.6 };
    }
    if (k === 'flag' || k === 'done') {
      const f = r.flagPivot;
      const c = v3(f[0] - 0.02, f[1] + 0.12, f[2]);
      return { tgt: c, pos: c.clone().add(v3(0.22, 0.06, 0.62)), ease: 1.2 };
    }
    return { tgt: this.tgt, pos: this.pos, ease: 1 };
  },
  update(dt) {
    const s = this.shot(dt);
    const a = 1 - Math.exp(-dt * s.ease);
    this.pos.lerp(s.pos, a);
    this.tgt.lerp(s.tgt, Math.min(1, a * 1.6));
    camera.position.copy(this.pos);
    controls.target.copy(this.tgt);
    camera.lookAt(this.tgt);
  },
};

// ---------- sizing ----------
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 0.8 ? 52 : 34; // portrait phones need a wider lens
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------- boot ----------
buildWorld();
director.reset();
const ff = Number(params.get('t') || 0);
if (ff > 0) {
  machine.start(); started = true;
  while (machine.time < ff) stepOnce();
  playing = !params.get('pause');
  setPlayButton();
}
const camParam = params.get('cam');
if (camParam) {
  const [x, y, z, tx, ty, tz] = camParam.split(',').map(Number);
  camera.position.set(x, y, z); controls.target.set(tx, ty, tz); setCam('free');
}
if (camMode === 'free' && !camParam) setCam('free');
$('loading').classList.add('gone');

// ---------- loop ----------
let acc = 0, last = performance.now();
function frame(now) {
  // rAF timestamps can precede the performance.now() taken at boot, so clamp
  // at 0 as well (a negative dt flung the director camera kilometres out).
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
  last = now;
  if (playing) {
    acc += dt * speeds[speedIdx];
    let n = 0;
    while (acc >= DT && n < 24) { stepOnce(); acc -= DT; n++; }
    if (n === 24) acc = 0; // device can't keep up: slow down rather than spiral
  }
  syncVisuals(playing ? acc / DT : 1);
  if (started) {
    const fs = machine.stages[machine.stages.length - 1];
    $('clock').textContent = `${(fs.t ?? machine.time).toFixed(2)} s`;
    setStage(machine.current());
    if (fs.t != null && !finished) {
      finished = true;
      foley.play('bell', 0.9);
      $('finish').textContent = `complete in ${fs.t.toFixed(2)} s`;
    }
  }
  waveFlags(now / 1000);
  if (camMode === 'director') director.update(dt);
  else controls.update();
  renderer.render(scene, camera);
  window.__frames = (window.__frames || 0) + 1;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__machine = () => machine; // for headless checks
window.__foley = foley;
window.__dbg = () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, cam: camera.position.toArray().map((v) => +v.toFixed(3)), tgt: controls.target.toArray().map((v) => +v.toFixed(3)), meshes: scene.children.length, programs: renderer.info.programs?.length, camMode, stage: machine.current() && machine.current().key, dpos: director.pos.toArray().map((v) => +v.toFixed(3)), orbit: director.orbit, stages: machine.stages.map((s) => (s.t == null ? null : +s.t.toFixed(2))) });
