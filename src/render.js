// Visuals for the machine: materials, procedural textures, and one builder per
// descriptor type emitted by machine.js. Physics never depends on this file.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { rng } from './math.js';

// ---------- procedural textures ----------
function valueNoise(seed) {
  const r = rng(seed);
  const perm = new Uint8Array(512);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  const h = (i, j) => perm[(perm[i & 255] + j) & 511] / 255;
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

// Quarter-sawn style wood: long straight fibres along u with a soft figure.
// Returns a CanvasTexture (sRGB) and a matching bump texture.
function woodTextures({ w = 1024, h = 512, dark, light, rings = 9, warp = 0.5, seed = 3, pores = 0.12, fibre = 90 }) {
  const n = valueNoise(seed), n2 = valueNoise(seed + 11), n3 = valueNoise(seed + 29);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const b = document.createElement('canvas'); b.width = w; b.height = h;
  const ctx = c.getContext('2d'), btx = b.getContext('2d');
  const img = ctx.createImageData(w, h), bimg = btx.createImageData(w, h);
  const D = new THREE.Color(dark), Lc = new THREE.Color(light);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w, v = y / h;
      // fibres: stretched 30:1 along the grain
      const fib = n(u * 3, v * fibre) * 0.55 + n(u * 7, v * fibre * 2.3) * 0.3 + n(u * 13, v * fibre * 5) * 0.15;
      const drift = n2(u * 1.2, v * 3) * warp;
      const s = 0.5 + 0.5 * Math.sin((v * rings + drift) * Math.PI * 2);
      const figure = Math.pow(s, 6);
      const pore = n3(u * 700, v * 60) > 0.84 ? 1 : 0;
      const tone = n2(u * 0.7 + 3, v * 0.9) - 0.5;
      const k = Math.min(1, Math.max(0, 0.6 + (fib - 0.5) * 0.7 - figure * 0.28 + tone * 0.25 - pore * pores));
      const i = (y * w + x) * 4;
      img.data[i] = (D.r + (Lc.r - D.r) * k) * 255;
      img.data[i + 1] = (D.g + (Lc.g - D.g) * k) * 255;
      img.data[i + 2] = (D.b + (Lc.b - D.b) * k) * 255;
      img.data[i + 3] = 255;
      const bv = 255 * (0.62 + (fib - 0.5) * 0.25 - pore * 0.35);
      bimg.data[i] = bimg.data[i + 1] = bimg.data[i + 2] = bv; bimg.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0); btx.putImageData(bimg, 0, 0);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(b);
  // mirrored repeat: the procedural texture does not tile, so plain repeat left a seam
  for (const t of [map, bump]) { t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.anisotropy = 8; }
  return { map, bump };
}

// Domino face: ivory with black pips, an engraved centre line and a brass spinner.
const PIPS = {
  0: [], 1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]], 4: [[0, 0], [0, 2], [2, 0], [2, 2]],
  5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]], 6: [[0, 0], [0, 1], [0, 2], [2, 0], [2, 1], [2, 2]],
};
const faceCache = new Map();
function dominoFace(a, b) {
  const key = `${a}${b}`;
  if (faceCache.has(key)) return faceCache.get(key);
  const W = 128, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#efe8da'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#2a2723'; g.fillRect(14, H / 2 - 2, W - 28, 4);
  const drawHalf = (n, y0) => {
    for (const [r, col] of PIPS[n]) {
      const cx = 28 + col * 36, cy = y0 + 28 + r * 36;
      g.beginPath(); g.arc(cx, cy, 9.5, 0, Math.PI * 2); g.fillStyle = '#171513'; g.fill();
    }
  };
  drawHalf(a, 0); drawHalf(b, H / 2);
  g.beginPath(); g.arc(W / 2, H / 2, 6, 0, Math.PI * 2); g.fillStyle = '#b98d3c'; g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  faceCache.set(key, t);
  return t;
}

// Bowling pin: white with two red neck stripes (v runs base -> crown).
function pinTexture() {
  const c = document.createElement('canvas'); c.width = 8; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, 8, 256);
  g.fillStyle = '#c4231c';
  // LatheGeometry maps v = 0 at the first profile point (base) to 1 at the top
  for (const [a, b] of [[0.6, 0.635], [0.665, 0.70]]) g.fillRect(0, 256 * (1 - b), 8, 256 * (b - a));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// Maple lane boards with the seven targeting arrows and dots, like a real lane.
function laneTexture() {
  const W = 1024, H = 256; // u along the lane, v across
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const boards = 39;
  for (let i = 0; i < boards; i++) {
    const shade = 214 + ((i * 37) % 23) - 11;
    g.fillStyle = `rgb(${shade}, ${shade - 30}, ${shade - 78})`;
    g.fillRect(0, (i * H) / boards, W, H / boards + 1);
    g.fillStyle = 'rgba(90, 60, 30, 0.18)';
    g.fillRect(0, (i * H) / boards, W, 1);
  }
  g.fillStyle = '#5b3a21';
  // The ball travels toward u = 0 (the pins). Arrows sit about a quarter of
  // the way down from the start, in the classic chevron, with dots behind.
  for (let k = 0; k < 7; k++) {
    const v = H * (0.5 + (k - 3) * (5 / boards));
    const u = W * (0.72 - Math.abs(k - 3) * 0.022);
    g.beginPath(); g.moveTo(u + 26, v - 5); g.lineTo(u - 10, v); g.lineTo(u + 26, v + 5); g.closePath(); g.fill();
    g.beginPath(); g.arc(W * 0.9, v, 3, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function flagTexture() {
  const c = document.createElement('canvas'); c.width = 192; c.height = 128;
  const g = c.getContext('2d');
  const s = 32;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) {
    g.fillStyle = (x + y) % 2 ? '#141312' : '#f2efe8';
    g.fillRect(x * s, y * s, s, s);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- materials ----------
export function makeMaterials(lite = false) {
  const walnut = woodTextures({ dark: 0x3b200f, light: 0x86522c, rings: 5, seed: 5, fibre: 110, pores: 0.08 });
  const oak = woodTextures({ w: 512, h: 256, dark: 0x9c7a4f, light: 0xd9bf93, rings: 3, seed: 9, pores: 0.18, fibre: 70 });
  const maple = woodTextures({ w: 512, h: 256, dark: 0xc9a77a, light: 0xf0dcb8, rings: 2, seed: 21, pores: 0.05, fibre: 60 });
  walnut.map.repeat.set(2, 1); walnut.bump.repeat.set(2, 1);
  // Slabs stand upright: turn the oak so its grain runs up the face.
  const oakUp = { map: oak.map.clone(), bump: oak.bump.clone() };
  for (const t of [oakUp.map, oakUp.bump]) { t.center.set(0.5, 0.5); t.rotation = Math.PI / 2; t.needsUpdate = true; }
  const M = {
    walnut: new THREE.MeshPhysicalMaterial({ map: walnut.map, bumpMap: walnut.bump, bumpScale: 0.12, roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.35 }),
    walnutDark: new THREE.MeshStandardMaterial({ map: walnut.map, color: 0x8a7a70, roughness: 0.6 }),
    oak: new THREE.MeshStandardMaterial({ map: oak.map, bumpMap: oak.bump, bumpScale: 0.3, roughness: 0.5 }),
    oakUp: new THREE.MeshStandardMaterial({ map: oakUp.map, bumpMap: oakUp.bump, bumpScale: 0.3, roughness: 0.5 }),
    maple: new THREE.MeshStandardMaterial({ map: maple.map, bumpMap: maple.bump, bumpScale: 0.3, roughness: 0.4 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xd2a650, metalness: 1, roughness: 0.24 }),
    brassAged: new THREE.MeshStandardMaterial({ color: 0xa7843f, metalness: 1, roughness: 0.42 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xe4e7ea, metalness: 1, roughness: 0.09 }),
    blackSteel: new THREE.MeshStandardMaterial({ color: 0x232325, metalness: 0.7, roughness: 0.38 }),
    ivory: new THREE.MeshPhysicalMaterial({ color: 0xefe8da, roughness: 0.32, clearcoat: 0.7, clearcoatRoughness: 0.12 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x5b321d, roughness: 0.72 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xc9805a, metalness: 1, roughness: 0.26, side: THREE.DoubleSide }),
    tin: new THREE.MeshStandardMaterial({ color: 0xc7ccd2, metalness: 0.9, roughness: 0.35, side: THREE.DoubleSide }),
    paintBlack: new THREE.MeshStandardMaterial({ color: 0x1b1a19, roughness: 0.5 }),
    pin: new THREE.MeshPhysicalMaterial({ map: pinTexture(), roughness: 0.25, clearcoat: 0.9, clearcoatRoughness: 0.08 }),
    lane: new THREE.MeshPhysicalMaterial({ map: laneTexture(), roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.1 }),
    flag: new THREE.MeshStandardMaterial({ map: flagTexture(), roughness: 0.85, side: THREE.DoubleSide }),
    felt: new THREE.MeshStandardMaterial({ color: 0x2b3a30, roughness: 1 }),
    floor: new THREE.MeshStandardMaterial({ color: 0x15130f, roughness: 0.95 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.02, transmission: 1, thickness: 0.02, ior: 1.52, specularIntensity: 1, envMapIntensity: 1.2 }),
    vane: [0xe2471f, 0x2d6fd6, 0x1f9a6a, 0xe8b13a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35 })),
  };
  const faceMats = new Map();
  M.dominoFace = (a, b) => {
    const k = `${a}${b}`;
    if (!faceMats.has(k)) faceMats.set(k, new THREE.MeshPhysicalMaterial({ map: dominoFace(a, b), roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.12 }));
    return faceMats.get(k);
  };
  if (lite) {
    // Phones: transmission costs a second scene render; use a clear-coated,
    // slightly transparent glass instead.
    M.glass = new THREE.MeshPhysicalMaterial({ color: 0xeef4f7, roughness: 0.05, transparent: true, opacity: 0.42, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.4 });
  }
  return M;
}

// Merge every static mesh into one mesh per material (thousands of draw
// calls -> a few dozen). Meshes with material arrays are kept as they are.
export function mergeStatics(root, mergeGeometries) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  const keep = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material) || o.userData.noMerge) { keep.push(o); return; }
    let g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    if (g.index) g = g.toNonIndexed();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.clearGroups();
    if (!buckets.has(o.material)) buckets.set(o.material, []);
    buckets.get(o.material).push(g);
  });
  const out = new THREE.Group();
  for (const [mat, list] of buckets) {
    const mesh = new THREE.Mesh(mergeGeometries(list, false), mat);
    mesh.castShadow = true; mesh.receiveShadow = true;
    out.add(mesh);
  }
  for (const o of keep) {
    o.matrixWorld.decompose(o.position, o.quaternion, o.scale);
    out.add(o);
  }
  return out;
}

// One shared geometry per domino size, with its six box groups collapsed to
// two (pip faces, ivory sides): 2 draw calls per domino instead of 6.
const dominoGeoCache = new Map();
function dominoGeo(t, h, w) {
  const key = `${t},${h},${w}`;
  if (dominoGeoCache.has(key)) return dominoGeoCache.get(key);
  const geo = new RoundedBoxGeometry(t, h, w, 2, Math.min(0.0012, t * 0.16));
  const gr = geo.groups; // px, nx, py, ny, pz, nz
  const faceCount = gr[0].count + gr[1].count;
  const total = gr.reduce((a, g) => a + g.count, 0);
  geo.clearGroups();
  geo.addGroup(gr[0].start, faceCount, 0);
  geo.addGroup(gr[0].start + faceCount, total - faceCount, 1);
  dominoGeoCache.set(key, geo);
  return geo;
}

// ---------- helpers ----------
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
function shadowy(o) { o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; }
function cylBetween(a, b, r, mat, seg = 12) {
  const A = V(a), B = V(b), d = B.clone().sub(A), l = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, seg), mat);
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}
function box(size, mat, pos) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
  if (pos) m.position.set(pos[0], pos[1], pos[2]);
  return m;
}
const matFor = (M, key) => ({ steel: M.steel, brass: M.brass, oak: M.oak, leather: M.leather }[key] || M.brass);

// ---------- static descriptors ----------
export function buildStatic(d, M) {
  const g = new THREE.Group();
  switch (d.geo) {
    case 'table': {
      const top = new THREE.Mesh(new RoundedBoxGeometry(d.size[0], d.size[1], d.size[2], 3, 0.012), M.walnut);
      top.position.set(d.pos[0], d.pos[1], d.pos[2]);
      g.add(top);
      const apronY = d.pos[1] - d.size[1] / 2 - 0.05;
      const zc = d.pos[2];
      g.add(box([d.size[0] - 0.12, 0.1, 0.04], M.walnutDark, [0, apronY, zc + d.size[2] / 2 - 0.08]));
      g.add(box([d.size[0] - 0.12, 0.1, 0.04], M.walnutDark, [0, apronY, zc - d.size[2] / 2 + 0.08]));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        g.add(box([0.07, 0.72, 0.07], M.walnutDark, [sx * (d.size[0] / 2 - 0.1), d.pos[1] - d.size[1] / 2 - 0.36, zc + sz * (d.size[2] / 2 - 0.1)]));
      }
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), M.floor);
      floor.rotation.x = -Math.PI / 2; floor.position.y = d.pos[1] - d.size[1] / 2 - 0.72;
      floor.receiveShadow = true;
      floor.userData.noMerge = true;
      g.add(floor);
      g.traverse((m) => { if (m.isMesh && m !== floor) { m.castShadow = true; m.receiveShadow = true; } });
      return g;
    }
    case 'rail': {
      const pts = d.points.map(V);
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(8, pts.length * 2), d.radius, 10, false), M.brass);
      g.add(m);
      for (const end of [pts[0], pts[pts.length - 1]]) {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(d.radius, 10, 8), M.brass);
        cap.position.copy(end); g.add(cap);
      }
      return shadowy(g);
    }
    case 'tie': {
      g.add(cylBetween(d.a, d.b, 0.0016, M.brassAged, 8));
      const down = d.U.map((v) => -v * 0.0075);
      g.add(cylBetween(d.a, [d.a[0] + down[0], d.a[1] + down[1], d.a[2] + down[2]], 0.0013, M.brassAged, 6));
      g.add(cylBetween(d.b, [d.b[0] + down[0], d.b[1] + down[1], d.b[2] + down[2]], 0.0013, M.brassAged, 6));
      g.add(cylBetween([d.a[0] + down[0], d.a[1] + down[1], d.a[2] + down[2]], [d.b[0] + down[0], d.b[1] + down[1], d.b[2] + down[2]], 0.0016, M.brassAged, 8));
      return shadowy(g);
    }
    case 'post': {
      g.add(cylBetween(d.bottom, d.top, 0.0024, M.blackSteel, 8));
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.004, 16), M.blackSteel);
      foot.position.set(d.bottom[0], 0.002, d.bottom[2]);
      g.add(foot);
      return shadowy(g);
    }
    case 'gantry': {
      const [x, y, z] = d.pivot, s = d.span / 2;
      for (const sz of [-1, 1]) {
        g.add(cylBetween([x, 0, z + sz * s], [x, y + 0.012, z + sz * s], 0.005, M.brass, 14));
        const foot = new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.012, 0.03, 2, 0.003), M.walnut);
        foot.position.set(x, 0.006, z + sz * s); g.add(foot);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 14, 10), M.brass);
        cap.position.set(x, y + 0.014, z + sz * s); g.add(cap);
      }
      g.add(cylBetween([x, y, z - s], [x, y, z + s], 0.003, M.steel, 10));
      return shadowy(g);
    }
    case 'trebuchetFrame': {
      const [x, y] = d.pivot;
      for (const z of [d.zFrom, d.zTo]) {
        for (const sx of [-1, 1]) {
          const leg = cylBetween([x + sx * 0.085, 0.004, z], [x, y + 0.008, z], 0.0055, M.oak, 10);
          g.add(leg);
        }
        g.add(cylBetween([x - 0.06, 0.06, z], [x + 0.06, 0.06, z], 0.004, M.oak, 8));
        const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 20), M.brass);
        boss.rotation.x = Math.PI / 2; boss.position.set(x, y, z); g.add(boss);
      }
      g.add(cylBetween([x, y, d.zFrom], [x, y, d.zTo], 0.003, M.steel, 10));
      g.add(box([0.2, 0.008, 0.016], M.oak, [x, 0.004, d.zFrom]));
      g.add(box([0.2, 0.008, 0.016], M.oak, [x, 0.004, d.zTo]));
      return shadowy(g);
    }
    case 'stopbar': {
      // leather-wrapped crossbar spanning the two A-frames, on brass brackets
      // rising from the axle bosses
      const [x, y, z] = d.pos;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(d.r, d.r, d.zTo - d.zFrom, 14), M.leather);
      m.rotation.x = Math.PI / 2; m.position.set(x, y, (d.zFrom + d.zTo) / 2);
      g.add(m);
      for (const zz of [d.zFrom, d.zTo]) g.add(cylBetween([d.pivot[0], d.pivot[1], zz], [x, y, zz], 0.0035, M.brass, 10));
      void z;
      return shadowy(g);
    }
    case 'funnel': {
      const pts = d.profile.map(([r, y]) => new THREE.Vector2(r, y));
      const shell = new THREE.Mesh(new THREE.LatheGeometry(pts, 72), M.copper);
      shell.position.set(d.pos[0], d.pos[1], d.pos[2]);
      g.add(shell);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(d.R1, 0.0025, 10, 72), M.copper);
      lip.rotation.x = Math.PI / 2; lip.position.set(d.pos[0], d.top + 0.018, d.pos[2]);
      g.add(lip);
      // three brass legs and a ring under the rim, clear of the helix (+x)
      const ringY = d.top - 0.006;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(d.R1 - 0.004, 0.0022, 8, 64), M.brassAged);
      ring.rotation.x = Math.PI / 2; ring.position.set(d.pos[0], ringY, d.pos[2]);
      g.add(ring);
      for (const a of [Math.PI / 2, (160 * Math.PI) / 180, -Math.PI / 2]) {
        const x = d.pos[0] + (d.R1 - 0.004) * Math.cos(a), z = d.pos[2] + (d.R1 - 0.004) * Math.sin(a);
        g.add(cylBetween([x, 0, z], [x, ringY, z], 0.003, M.brassAged, 10));
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.004, 16), M.brassAged);
        foot.position.set(x, 0.002, z); g.add(foot);
      }
      return shadowy(g);
    }
    case 'helixColumn': {
      const [cx, , cz] = d.centre;
      g.add(cylBetween([cx, 0, cz], [cx, d.top, cz], 0.006, M.blackSteel, 16));
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.008, 16, 12), M.brass);
      cap.position.set(cx, d.top, cz); g.add(cap);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.034, 0.008, 32), M.walnut);
      base.position.set(cx, 0.004, cz); g.add(base);
      for (const s of d.spokes) {
        g.add(cylBetween([cx, s[1], cz], s, 0.0018, M.blackSteel, 8));
        const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.005, 16), M.brass);
        collar.position.set(cx, s[1], cz); g.add(collar);
      }
      return shadowy(g);
    }
    case 'catchBox': {
      const box2 = (size, pos) => { const m = new THREE.Mesh(new THREE.BoxGeometry(...size), M.brass); m.position.set(...pos); return m; };
      const inner = new THREE.Group();
      for (const sd of [1, -1]) inner.add(box2([d.len, d.wallH, d.th], [d.len / 2 - 0.016, d.wallH / 2, sd * (d.half + d.th / 2)]));
      inner.add(box2([d.th, d.wallH, 2 * (d.half + d.th)], [d.back - d.th / 2, d.wallH / 2, 0]));
      inner.position.set(...d.base);
      inner.quaternion.set(d.quat.x, d.quat.y, d.quat.z, d.quat.w);
      g.add(inner);
      return shadowy(g);
    }
    case 'lane': {
      const deck = new THREE.Group();
      const top = new THREE.Mesh(new THREE.BoxGeometry(d.len, 0.012, d.w), [M.walnut, M.walnut, M.lane, M.walnut, M.walnut, M.walnut]);
      top.position.y = -0.006;
      deck.add(top);
      for (const sd of [1, -1]) {
        const b = new THREE.Mesh(new RoundedBoxGeometry(d.len, 0.014, 0.01, 2, 0.002), M.walnut);
        b.position.set(0, 0.007, sd * (d.w / 2 + 0.005));
        deck.add(b);
      }
      deck.position.set(...d.mid);
      deck.quaternion.set(d.quat.x, d.quat.y, d.quat.z, d.quat.w);
      g.add(deck);
      // walnut trestles under the deck
      const dir = [d.end[0] - d.start[0], 0, d.end[2] - d.start[2]];
      const L2 = Math.hypot(dir[0], dir[2]);
      for (const f of [0.08, 0.36, 0.64, 0.92]) {
        const x = d.start[0] + dir[0] * f, z = d.start[2] + dir[2] * f;
        const yTop = d.topStart + (d.topEnd - d.topStart) * f - 0.012;
        g.add(box([0.018, yTop, d.w + 0.02], M.walnutDark, [x, yTop / 2, z]));
      }
      void L2;
      return shadowy(g);
    }
    case 'flagStand': {
      const [x, y, z] = d.pivot;
      g.add(cylBetween([x, 0, z + 0.009], [x, y + 0.004, z + 0.009], 0.0035, M.brass, 12));
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.005, 20), M.brass);
      foot.position.set(x, 0.0025, z + 0.009); g.add(foot);
      const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.008, 20), M.brass);
      boss.rotation.x = Math.PI / 2; boss.position.set(x, y, z + 0.009); g.add(boss);
      // pole rest: walnut post with a felt notch
      g.add(box([0.008, d.restH, 0.008], M.walnut, [d.rest[0], d.restH / 2, d.rest[2]]));
      g.add(box([0.012, 0.004, 0.012], M.felt, [d.rest[0], d.restH - 0.002, d.rest[2]]));
      // bell on a small brass gallows behind where the pole comes to rest
      const [bx, by, bz] = d.bellAt;
      const postZ = bz - 0.075;
      g.add(cylBetween([bx, 0, postZ], [bx, by + 0.03, postZ], 0.0025, M.brassAged, 10));
      g.add(cylBetween([bx, by + 0.03, postZ], [bx, by + 0.03, bz], 0.0025, M.brassAged, 10));
      const pf = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.004, 16), M.brassAged);
      pf.position.set(bx, 0.002, postZ); g.add(pf);
      const bellPts = [[0.0, 0.0], [0.004, 0.0], [0.006, -0.004], [0.007, -0.012], [0.009, -0.019], [0.0125, -0.024], [0.0128, -0.026], [0.0, -0.026]]
        .map(([r, yy]) => new THREE.Vector2(r, yy));
      const bell = new THREE.Mesh(new THREE.LatheGeometry(bellPts, 40), M.brass);
      bell.position.set(bx, by + 0.03, bz);
      g.add(bell);
      return shadowy(g);
    }
    case 'bumper': {
      const post = new THREE.Mesh(new RoundedBoxGeometry(d.size[0], d.size[1], d.size[2], 2, 0.002), M.walnut);
      post.position.set(d.pos[0], d.pos[1], d.pos[2]); g.add(post);
      const pad = box([d.size[0] + 0.002, 0.03, d.size[2] + 0.002], M.felt, [d.pos[0], d.pos[1] + d.size[1] / 2 - 0.015, d.pos[2]]);
      g.add(pad);
      return shadowy(g);
    }
    default:
      return null;
  }
}

// ---------- dynamic body parts (local to the body) ----------
export function buildPart(p, M) {
  switch (p.geo) {
    case 'rod': return cylBetween(p.a, p.b, p.r, matFor(M, p.mat), 10);
    case 'bob': {
      const m = new THREE.Mesh(new THREE.SphereGeometry(p.r, 40, 28), M.brass);
      m.position.set(p.pos[0], p.pos[1], p.pos[2]);
      return m;
    }
    case 'hub': {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, p.depth, 20), M.brass);
      m.rotation.x = Math.PI / 2; m.position.set(p.pos[0], p.pos[1], p.pos[2]);
      return m;
    }
    case 'ball': return new THREE.Mesh(new THREE.SphereGeometry(p.r, 40, 28), M.steel);
    case 'marble': {
      const g = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.SphereGeometry(p.r, 40, 28), M.glass);
      shell.castShadow = true;
      g.add(shell);
      // cat's-eye vane: two crossed, twisted ribbons inside the glass
      for (let k = 0; k < 2; k++) {
        const geo = new THREE.PlaneGeometry(p.r * 1.55, p.r * 1.7, 10, 16);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i), x = pos.getX(i);
          const tw = (y / (p.r * 1.7)) * 1.6;
          const scaleX = Math.sqrt(Math.max(0, 1 - (y / (p.r * 0.86)) ** 2));
          pos.setX(i, x * Math.cos(tw) * scaleX);
          pos.setZ(i, x * Math.sin(tw) * scaleX);
        }
        geo.computeVertexNormals();
        const vane = new THREE.Mesh(geo, M.vane[p.tint || 0]);
        vane.material.side = THREE.DoubleSide;
        vane.rotation.y = k * Math.PI / 2;
        g.add(vane);
      }
      return g;
    }
    case 'domino': {
      const [t, h, w] = p.size;
      const geo = dominoGeo(t, h, w);
      return new THREE.Mesh(geo, [M.dominoFace(p.pips[0], p.pips[1]), M.ivory]);
    }
    case 'slab': {
      const [t, h, w] = p.size;
      return new THREE.Mesh(new RoundedBoxGeometry(t, h, w, 2, Math.min(0.003, t * 0.12)), M.oakUp);
    }
    case 'plank': {
      const m = new THREE.Mesh(new RoundedBoxGeometry(p.size[0], p.size[1], p.size[2], 2, 0.0015), M.oak);
      m.position.set(p.pos[0], p.pos[1], p.pos[2]);
      if (p.quat) m.quaternion.set(p.quat.x, p.quat.y, p.quat.z, p.quat.w);
      return m;
    }
    case 'cupBasket': {
      const g = new THREE.Group();
      const wall = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, p.h, 24, 1, true), M.copper);
      wall.position.y = p.h / 2;
      const floor = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, 0.002, 24), M.copper);
      floor.position.y = 0.001;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(p.r, 0.0016, 8, 28), M.brass);
      rim.rotation.x = Math.PI / 2; rim.position.y = p.h;
      g.add(wall, floor, rim);
      g.position.set(p.pos[0], p.pos[1], p.pos[2]);
      g.quaternion.set(p.quat.x, p.quat.y, p.quat.z, p.quat.w);
      return g;
    }
    case 'pin': {
      const pts = p.profile.map(([r, y]) => new THREE.Vector2(r, y));
      const curve = new THREE.SplineCurve(pts);
      const smooth = curve.getPoints(48);
      smooth[0].x = p.profile[0][0]; smooth[smooth.length - 1].x = 0;
      return new THREE.Mesh(new THREE.LatheGeometry(smooth, 32), M.pin);
    }
    case 'pole': {
      const g = new THREE.Group();
      g.add(cylBetween(p.a, p.b, p.r, M.maple, 10));
      const fin = new THREE.Mesh(new THREE.SphereGeometry(p.r * 1.8, 14, 10), M.brass);
      fin.position.set(p.b[0], p.b[1], p.b[2]);
      g.add(fin);
      return g;
    }
    case 'flagCloth': {
      // hoist edge along the pole near its tip; fly hangs along local -y
      const geo = new THREE.PlaneGeometry(p.h, p.len, 6, 12);
      geo.translate(0, -p.len / 2, 0);
      const m = new THREE.Mesh(geo, M.flag);
      m.position.set(p.at[0] + (-p.dir) * (p.h / 2 + 0.004) * -1, p.at[1], p.at[2]);
      m.position.x = p.at[0] - p.dir * (p.h / 2 + 0.004);
      m.userData.wave = { base: Float32Array.from(geo.attributes.position.array), len: p.len };
      return m;
    }
    case 'flagWeight': {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, p.h, 20), M.brass);
      m.position.set(p.pos[0], p.pos[1], p.pos[2]);
      return m;
    }
    case 'bucket': {
      const g = new THREE.Group();
      const b2 = (size, pos) => { const m = new THREE.Mesh(new THREE.BoxGeometry(...size), M.tin); m.position.set(...pos); g.add(m); };
      const { floorY, zc, w, wz, wall, back, sx } = p;
      b2([w + 2 * wall, wall, wz + 2 * wall], [0, floorY - wall / 2, zc]);
      const top = -0.004;
      b2([wall, top - floorY, wz], [sx * (w / 2 + wall / 2), (floorY + top) / 2, zc]);
      b2([wall, top + back - floorY, wz], [-sx * (w / 2 + wall / 2), (floorY + top + back) / 2, zc]);
      for (const sd of [1, -1]) b2([w, top - floorY, wall], [0, (floorY + top) / 2, zc + sd * (wz / 2 + wall / 2)]);
      const pinM = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.012, 12), M.brass);
      pinM.rotation.x = Math.PI / 2; g.add(pinM);
      return g;
    }
    case 'weightBall': {
      const m = new THREE.Mesh(new THREE.SphereGeometry(p.r, 40, 28), M.brass);
      m.position.set(p.pos[0], p.pos[1], p.pos[2]);
      return m;
    }
    default:
      return null;
  }
}

export function buildBody(entry, M) {
  const g = new THREE.Group();
  for (const p of entry.parts) {
    const o = buildPart(p, M);
    if (o) g.add(o);
  }
  return shadowy(g);
}
