// Operation Blackout - 3D lab scene (Voltaris HomeCharge AC22 on a lab wall, workbench in front).
//
//   const scene = await createChargerScene(container, { onPick, onHover, onProgress });
//   scene.update({ mains, coverOpen, pcbExtracted, uart, psu, pcbRunning, chargerOnline, rebooting, volts });
//   scene.setView('overview' | 'inside' | 'bench');
//   scene.flashShock(); scene.resize(); scene.dispose();
//
// Geometry comes from assets/models/charger.glb (OpenSCAD -> tools/build_models.sh), textures from
// assets/textures/ (PhotoCraft; opaque ones as JPEG). Wires / cables / ribbon / LEDs / sparks are generated here.
// World units are metres, y up, wall plane z = 0 facing +z.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const GLB_URL = new URL('../../assets/models/charger.glb', import.meta.url).href;
const TEX_URL = (n) => new URL(`../../assets/textures/${n}`, import.meta.url).href;

const VIEWS = {
  overview: { pos: [0.50, 1.42, 3.05], target: [0.02, 1.02, 0.30] },
  inside:   { pos: [0.04, 1.31, 0.92], target: [0.00, 1.265, 0.04] },
  bench:    { pos: [0.12, 1.20, 1.16], target: [0.12, 0.915, 0.73] },
};
const VIEW_TIME = 0.8;
const COVER_ANGLE = THREE.MathUtils.degToRad(110);
const LEVER_ANGLE = THREE.MathUtils.degToRad(35);
const BENCH_Y = 0.9015;

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const mm = (x, y, z) => new THREE.Vector3(x * 0.001, y * 0.001, z * 0.001);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const smoothRange = (a, b, x) => smooth((x - a) / (b - a));

/** value that glides towards a target with ease-in-out (re-targetable mid-flight) */
class Tween {
  constructor(v = 0, dur = 1) { this.x = v; this.to = v; this.dur = dur; }
  set(to, dur) { this.to = to; if (dur) this.dur = dur; }
  snap(v) { this.x = this.to = v; }
  step(dt) {
    if (this.x === this.to) return false;
    const d = dt / this.dur;
    this.x = this.x < this.to ? Math.min(this.to, this.x + d) : Math.max(this.to, this.x - d);
    return true;
  }
  get v() { return smooth(this.x); }
  get busy() { return this.x !== this.to; }
}

// ------------------------------------------------------------------ helpers --
async function fetchBuffer(url, cb) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Cannot load ${url} (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !total) { const b = await res.arrayBuffer(); cb(1); return b; }
  const reader = res.body.getReader();
  const chunks = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); got += value.length; cb(Math.min(1, got / total));
  }
  const out = new Uint8Array(got); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  cb(1);
  return out.buffer;
}

function glbJson(buf) {
  const dv = new DataView(buf);
  const len = dv.getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, len)));
}

function canvasTexture(w, h, draw, { repeat, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

function concreteTexture() {
  return canvasTexture(1024, 1024, (g, w, h) => {
    g.fillStyle = '#d6d4cd'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 140; i++) {                       // soft blotches
      const x = Math.random() * w, y = Math.random() * h, r = 40 + Math.random() * 160;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const dark = Math.random() < 0.5;
      gr.addColorStop(0, dark ? 'rgba(90,88,80,0.07)' : 'rgba(255,255,250,0.09)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const id = g.getImageData(0, 0, w, h), d = id.data;  // grain
    for (let i = 0; i < d.length; i += 4) {
      const n = (Math.random() - 0.5) * 16;
      d[i] += n; d[i + 1] += n; d[i + 2] += n;
    }
    g.putImageData(id, 0, 0);
    g.strokeStyle = 'rgba(60,58,52,0.35)'; g.lineWidth = 3;   // formwork seams + tie holes
    g.strokeRect(0, 0, w, h);
    g.fillStyle = 'rgba(60,58,52,0.45)';
    for (const [x, y] of [[170, 170], [854, 170], [170, 854], [854, 854]]) {
      g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.arc(x, y, 12, 0, 7); g.stroke();
    }
  }, { repeat: [3.4, 2.4] });
}

function floorTexture() {
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#5d6166'; g.fillRect(0, 0, w, h);
    const id = g.getImageData(0, 0, w, h), d = id.data;
    for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(id, 0, 0);
    g.strokeStyle = 'rgba(20,22,24,0.55)'; g.lineWidth = 4; g.strokeRect(0, 0, w, h);
  }, { repeat: [10, 8] });
}

function glowTexture() {
  return canvasTexture(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}

function stripeTexture(colors, n) {       // stripes along u (length of a TubeGeometry)
  return canvasTexture(256, 8, (g, w, h) => {
    const sw = w / n;
    for (let i = 0; i < n; i++) { g.fillStyle = colors[i % colors.length]; g.fillRect(i * sw, 0, sw + 1, h); }
  }, { repeat: [1, 1] });
}

function isVisible(o) { while (o) { if (!o.visible) return false; o = o.parent; } return true; }

// ------------------------------------------------------------------ wires ----
class Wire {
  constructor({ getPoints, radius, material, radial = 8, segs = 72, parent }) {
    this.getPoints = getPoints; this.radius = radius; this.radial = radial; this.segs = segs;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.mesh.castShadow = true; this.mesh.frustumCulled = false;
    this.progress = 1;
    parent.add(this.mesh);
    this.rebuild();
  }
  rebuild() {
    const pts = this.getPoints();
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const g = new THREE.TubeGeometry(curve, this.segs, this.radius, this.radial, false);
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
    this.curve = curve;
    this.setProgress(this.progress);
  }
  setProgress(p) {
    this.progress = p;
    this.mesh.geometry.setDrawRange(0, Math.round(clamp01(p) * this.segs) * this.radial * 6);
    this.mesh.visible = p > 0.001;
  }
  dispose() { this.mesh.geometry.dispose(); }
}

/** flat ribbon cable between two curves points (width along world x) */
function ribbonGeometry(points, width, segs = 24) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const pos = [], uv = [], idx = [];
  const side = V3(1, 0, 0);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, p = curve.getPoint(t);
    pos.push(p.x - width / 2, p.y, p.z, p.x + width / 2, p.y, p.z);
    uv.push(0, t, 1, t);
    if (i < segs) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  void side;
  return g;
}

// ===========================================================================
export async function createChargerScene(container, { onPick, onHover, onProgress } = {}) {
  const progress = (f) => { try { onProgress && onProgress(Math.min(1, Math.max(0, f))); } catch (e) { console.error(e); } };
  progress(0);

  // ---------------------------------------------------------- renderer ------
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  let pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;touch-action:none;';
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.appendChild(canvas);

  const flashOverlay = document.createElement('div');
  flashOverlay.style.cssText = 'position:absolute;inset:0;pointer-events:none;opacity:0;' +
    'background:radial-gradient(circle at 50% 45%, rgba(210,235,255,0.95), rgba(120,170,255,0.55) 55%, rgba(60,100,255,0.15));mix-blend-mode:screen;';
  container.appendChild(flashOverlay);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x12161b);
  scene.fog = new THREE.Fog(0x12161b, 7, 16);
  const camera = new THREE.PerspectiveCamera(40, 1.6, 0.03, 24);
  camera.position.fromArray(VIEWS.overview.pos);

  const controls = new OrbitControls(camera, canvas);
  controls.target.fromArray(VIEWS.overview.target);
  controls.enableDamping = true; controls.dampingFactor = 0.09;
  controls.minDistance = 0.12; controls.maxDistance = 6.5;
  controls.minPolarAngle = 0.15; controls.maxPolarAngle = Math.PI / 2 - 0.02;
  controls.minAzimuthAngle = -1.35; controls.maxAzimuthAngle = 1.35;
  controls.zoomToCursor = true;
  controls.screenSpacePanning = true;
  controls.update();

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.55;

  // lights
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8d8f93, 0.25));
  const key = new THREE.DirectionalLight(0xfff3e4, 2.6);
  key.position.set(1.3, 3.3, 3.2);
  key.target.position.set(0, 0.85, 0.55);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 1.5, bottom: -1.5, near: 0.5, far: 9 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.01; key.shadow.radius = 3;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xd9e6ff, 0.55);
  fill.position.set(-2.5, 1.8, 2.2);
  scene.add(fill);
  const lamp = new THREE.PointLight(0xfff1de, 0, 1.4, 2);      // lights the opened enclosure
  lamp.position.set(0.02, 1.30, 0.50);
  scene.add(lamp);

  // ------------------------------------------------------- room ------------
  const wallMat = new THREE.MeshStandardMaterial({ map: concreteTexture(), roughness: 0.95, color: 0xffffff });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(8, 3.4), wallMat);
  wall.position.set(0, 1.7, -0.001); wall.receiveShadow = true;
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.85, color: 0xffffff });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 6), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, 3); floor.receiveShadow = true;
  scene.add(wall, floor);

  // ------------------------------------------------------- assets -----------
  const texLoader = new THREE.TextureLoader();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const texNames = ['control_pcb.jpg', 'power_pcb.jpg', 'front_decal.png', 'type_plate.jpg'];
  const texFrac = [0, 0, 0, 0];
  const reportAssets = (glb) => progress(0.6 * glb + 0.35 * texFrac.reduce((a, b) => a + b, 0) / 4);
  let glbFrac = 0;
  const loadTexture = (name, i) => new Promise((resolve) => {
    texLoader.load(TEX_URL(name), (t) => {
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, maxAniso);
      texFrac[i] = 1; reportAssets(glbFrac); resolve(t);
    }, undefined, () => { console.warn('texture failed:', name); texFrac[i] = 1; resolve(null); });
  });
  const [glbBuf, ...texList] = await Promise.all([
    fetchBuffer(GLB_URL, (f) => { glbFrac = f; reportAssets(f); }),
    ...texNames.map(loadTexture),
  ]);
  const tex = { control: texList[0], power: texList[1], decal: texList[2], plate: texList[3] };
  const json = glbJson(glbBuf);
  const extras = json.scenes[0].extras;
  const nodeExtras = new Map(json.nodes.map((n) => [n.name, n.extras]));
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(glbBuf, '', res, rej));
  progress(0.97);

  // groups (pivot = shared node translation)
  const world = new THREE.Group(); world.name = 'world-root';
  scene.add(world);
  const groups = {};
  const partMesh = {};
  const meshes = [];
  const getGroup = (name) => {
    if (!groups[name]) {
      const g = new THREE.Group(); g.name = name;
      const p = extras.groups[name] || [0, 0, 0];
      g.position.fromArray(p);
      g.userData.home = g.position.clone();
      world.add(g); groups[name] = g;
    }
    return groups[name];
  };
  for (const node of [...gltf.scene.children]) {
    const ex = nodeExtras.get(node.name) || {};
    const g = getGroup(ex.group || 'world');
    node.userData.part = ex.part || node.name;
    node.userData.materialName = ex.material;
    g.add(node);
    node.position.set(0, 0, 0);
    if (node.isMesh) { meshes.push(node); partMesh[node.name] = node; }
  }
  world.updateMatrixWorld(true);

  // materials
  const mats = [];             // every material we own (for dispose / emissive handling)
  const ledMats = {};          // name -> material (emissive controlled)
  const screens = {};          // psu / laptop canvas textures
  const pcbMaterial = (map) => new THREE.MeshPhysicalMaterial({
    map, roughness: 0.42, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.28, color: 0xffffff });
  for (const m of meshes) {
    const name = m.userData.materialName;
    const part = m.userData.part;
    let mat;
    if (name === 'pcbControl') mat = pcbMaterial(tex.control);
    else if (name === 'pcbPower') mat = pcbMaterial(tex.power);
    else if (name === 'decal') {
      mat = new THREE.MeshStandardMaterial({ map: tex.decal, transparent: true, roughness: 0.38, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      m.renderOrder = 2;
    } else if (name === 'typePlate') mat = new THREE.MeshStandardMaterial({ map: tex.plate, roughness: 0.5 });
    else if (name === 'screenGlass') {
      mat = new THREE.MeshStandardMaterial({ color: 0x111418, roughness: 0.12, metalness: 0, emissive: 0xffffff, emissiveIntensity: 0.9 });
      screens[part] = { mat };
    } else mat = m.material.clone();
    m.material = mat; mats.push(mat);
    if (['ledGreen', 'ledAmber', 'ledRed', 'ledLens'].includes(name)) { ledMats[part] = mat; mat.emissive = new THREE.Color(0); mat.emissiveIntensity = 1; }
    m.castShadow = !['decal', 'ledLens', 'screenGlass', 'typePlate'].includes(name);
    m.receiveShadow = true;
    if (['ceramic', 'metalSilver', 'gold'].includes(name)) mat.envMapIntensity = 1.4;
  }
  gltf.scene.userData = {};

  // pick map
  const pickIdOf = new Map();
  for (const [id, names] of Object.entries(extras.pick)) {
    for (const n of names) { const m = partMesh[n]; if (m) { m.userData.pickId = id; pickIdOf.set(m, id); } }
  }
  const partsOf = (id) => meshes.filter((m) => m.userData.pickId === id);

  // anchors
  const A = extras.anchors;
  const anchorLocal = (key) => V3(...A[key].pos);
  const anchor = (key) => {
    const a = A[key]; if (!a) throw new Error('missing anchor ' + key);
    const g = groups[a.group]; g.updateWorldMatrix(true, false);
    return anchorLocal(key).applyMatrix4(g.matrixWorld);
  };
  const G = groups;
  ['cover', 'controlPcb', 'powerPcb', 'breakerLever', 'uartAdapter', 'psu', 'laptop'].forEach(getGroup);

  // ---------------------------------------------------- canvas screens ------
  const psuCanvas = document.createElement('canvas'); psuCanvas.width = 384; psuCanvas.height = 128;
  const psuTex = new THREE.CanvasTexture(psuCanvas); psuTex.colorSpace = THREE.SRGBColorSpace; psuTex.flipY = false; psuTex.anisotropy = 4;
  function drawPsu(volts, amps, on) {
    const g = psuCanvas.getContext('2d');
    g.fillStyle = '#04120a'; g.fillRect(0, 0, 384, 128);
    g.font = 'bold 54px "DejaVu Sans Mono","Courier New",monospace'; g.textBaseline = 'middle'; g.textAlign = 'center';
    if (!on) {
      g.fillStyle = '#2b3a30'; g.fillText('OFF', 192, 66);
    } else {
      g.shadowColor = '#3dff7a'; g.shadowBlur = 14; g.fillStyle = '#7dffa6';
      g.fillText(`${volts.toFixed(2)}V ${amps.toFixed(2)}A`, 192, 66);
      g.shadowBlur = 0;
    }
    g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(0, 0, 384, 40);
    psuTex.needsUpdate = true;
  }
  const lapCanvas = document.createElement('canvas'); lapCanvas.width = 640; lapCanvas.height = 408;
  const lapTex = new THREE.CanvasTexture(lapCanvas); lapTex.colorSpace = THREE.SRGBColorSpace; lapTex.flipY = false; lapTex.anisotropy = 4;
  let lapMode = '';
  function drawLaptop(mode) {
    if (mode === lapMode) return; lapMode = mode;
    const g = lapCanvas.getContext('2d'); const w = 640, h = 408;
    if (mode === 'desktop') {
      const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#0b3b4a'); gr.addColorStop(1, '#1b1f3f');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, h - 26, w, 26);
      g.fillStyle = '#e8eef2'; g.font = '14px sans-serif'; g.textBaseline = 'middle'; g.fillText('Activities', 10, h - 13);
      g.textAlign = 'right'; g.fillText('14:07', w - 10, h - 13); g.textAlign = 'left';
      g.fillStyle = 'rgba(255,255,255,0.8)'; g.font = '13px sans-serif';
      [['Terminal', 30, 40], ['Wireshark', 30, 110], ['Notes', 30, 180]].forEach(([t, x, y]) => {
        g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(x, y, 48, 48); g.fillStyle = '#e8eef2'; g.fillText(t, x - 4, y + 62);
      });
    } else {
      g.fillStyle = '#0c0f12'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#1d2329'; g.fillRect(0, 0, w, 24);
      g.fillStyle = '#9fb3c0'; g.font = '13px "DejaVu Sans Mono",monospace'; g.textBaseline = 'middle';
      g.fillText('picocom - /dev/ttyUSB0   115200 8N1', 10, 12);
      g.fillStyle = '#7dffa6'; g.font = '15px "DejaVu Sans Mono",monospace';
      const lines = mode === 'boot'
        ? ['U-Boot SPL 2020.04 (Mar 14 2024)', 'Trying to boot from MMC2', 'U-Boot 2020.04 (Mar 14 2024)', 'CPU:   Freescale i.MX6ULL rev1.1 528 MHz', 'Hit any key to stop autoboot:  0', 'Starting kernel ...']
        : ['picocom v3.1', '', 'port is        : /dev/ttyUSB0', 'baudrate is    : 115200', 'parity is      : none', '', 'Terminal ready', '_'];
      lines.forEach((l, i) => g.fillText(l, 12, 48 + i * 22));
    }
    lapTex.needsUpdate = true;
  }
  if (screens.psuDisplay) { screens.psuDisplay.mat.map = psuTex; screens.psuDisplay.mat.emissiveMap = psuTex; screens.psuDisplay.mat.color.set(0xffffff); screens.psuDisplay.mat.needsUpdate = true; }
  if (screens.laptopGlass) { screens.laptopGlass.mat.map = lapTex; screens.laptopGlass.mat.emissiveMap = lapTex; screens.laptopGlass.mat.color.set(0xffffff); screens.laptopGlass.mat.emissiveIntensity = 0.75; screens.laptopGlass.mat.needsUpdate = true; }
  drawPsu(0, 0, false); drawLaptop('desktop');

  // ---------------------------------------------------- small decor meshes ---
  const plasticMat = (c, r = 0.5, m = 0) => { const x = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }); mats.push(x); return x; };

  // main breaker legend stickers (decor)
  {
    const lab = canvasTexture(256, 64, (g, w, h) => {
      g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#16181b'; g.font = 'bold 26px "Roboto Condensed","Liberation Sans Narrow",sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center';
      g.fillText('MAINS  3P  32 A', w / 2, 24);
      g.font = '15px "Liberation Sans",sans-serif'; g.fillText('Voltaris HomeCharge supply', w / 2, 49);
    });
    lab.flipY = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.070, 0.0175), new THREE.MeshStandardMaterial({ map: lab, roughness: 0.6 }));
    m.position.copy(mm(-455, 1290, 63.2)); world.add(m);
    const io = canvasTexture(64, 256, (g, w, h) => {
      g.fillStyle = '#16181b'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff'; g.font = 'bold 54px "Liberation Sans",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('I', 32, 50); g.fillText('0', 32, 206);
      g.fillStyle = '#b6bcc2'; g.font = '16px sans-serif'; g.fillText('ON', 32, 86); g.fillText('OFF', 32, 170);
    });
    io.flipY = true;
    const m2 = new THREE.Mesh(new THREE.PlaneGeometry(0.014, 0.056), new THREE.MeshStandardMaterial({ map: io, roughness: 0.6 }));
    m2.position.copy(mm(-484, 1250, 63.2)); world.add(m2);
  }

  // RJ45 plug at the switch + ethernet cable
  const rj45 = new THREE.Mesh(new THREE.BoxGeometry(0.0125, 0.0085, 0.024), plasticMat(0xd5dbe0, 0.3));
  rj45.position.copy(anchor('world:switch.port0')).add(V3(0, 0, 0.0115)); rj45.castShadow = true; world.add(rj45);

  // ------------------------------------------------- static cabling ---------
  const wireMat = (c, r = 0.42) => { const x = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0 }); mats.push(x); return x; };
  const staticWires = [];
  const addWire = (opts) => { const w = new Wire({ parent: world, ...opts }); staticWires.push(w); return w; };

  // ethernet: switch port -> charger bottom gland
  {
    const a = anchor('world:switch.port0'), b = anchor('world:shell.netGland');
    addWire({ radius: 0.0027, material: wireMat(0x2c72e8, 0.35), radial: 8, segs: 90, getPoints: () => [
      a.clone().add(V3(0, 0, 0.022)), a.clone().add(V3(-0.002, -0.012, 0.050)), a.clone().add(V3(-0.030, -0.040, 0.050)),
      a.clone().add(V3(-0.080, -0.052, 0.040)), V3(0.170, a.y - 0.050, 0.060), V3(0.090, 1.012, 0.052),
      V3(b.x + 0.001, b.y - 0.020, b.z), b.clone()] });
  }
  // corrugated conduit: DIN enclosure -> charger left wall
  {
    const a = anchor('world:dinbox.conduitOut'), b = anchor('world:shell.conduitIn');
    const ctex = canvasTexture(128, 8, (g, w, h) => {
      for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#a7acb2' : '#c3c7cc'; g.fillRect(i * 16, 0, 16, h); }
    });
    ctex.wrapS = THREE.RepeatWrapping; ctex.repeat.set(9, 1);
    const m = new THREE.MeshStandardMaterial({ map: ctex, roughness: 0.6 }); mats.push(m);
    addWire({ radius: 0.0125, material: m, radial: 14, segs: 60, getPoints: () => [
      a.clone().add(V3(0.004, 0, 0)), a.clone().add(V3(0.030, -0.002, 0.001)), V3((a.x + b.x) / 2 - 0.010, a.y - 0.018, 0.046),
      V3((a.x + b.x) / 2 + 0.030, a.y - 0.016, 0.050), b.clone().add(V3(-0.028, 0.0, 0.0)), b.clone().add(V3(-0.002, 0, 0))] });
  }
  // mains wires inside the enclosure: conduit -> TB1 -> CT -> K1 -> socket
  const TB_NAMES = ['L1', 'L2', 'L3', 'N', 'PE'];
  const MAINS_COL = [0x6b3f22, 0x17181a, 0x8f9298, 0x2268d8, null];
  const peTex = stripeTexture(['#e6c61a', '#2f9e44'], 14); peTex.wrapS = THREE.RepeatWrapping; peTex.repeat.set(7, 1);
  const peMat = new THREE.MeshStandardMaterial({ map: peTex, roughness: 0.42 }); mats.push(peMat);
  {
    const wi = anchor('world:shell.wireIn');
    for (let i = 0; i < 5; i++) {
      const mat = i === 4 ? peMat : wireMat(MAINS_COL[i]);
      const tb = anchor('powerPcb:TB1.' + TB_NAMES[i]);          // supply side of the terminal
      const tbOut = tb.clone().add(V3(0, -0.023, 0));             // load side
      const off = (i - 2) * 0.0042;
      // incoming supply wire
      addWire({ radius: 0.0024, material: mat, segs: 60, getPoints: () => [
        wi.clone().add(V3(0, off, off)), wi.clone().add(V3(0.026, off * 0.8, off * 0.6 - 0.004)),
        V3(tb.x - 0.012, 1.326 - i * 0.0012, 0.032 + i * 0.0015), tb.clone().add(V3(0, 0.014, 0.006)), tb.clone()] });
      if (i < 3) {                                                // phases: through CT coil -> contactor input
        const ct = anchor('powerPcb:CT' + (i + 1)), kin = anchor('powerPcb:K1.in' + i);
        const cf = ct.clone().add(V3(0, 0.011, 0)), cb = ct.clone().add(V3(0, -0.011, 0));
        addWire({ radius: 0.0024, material: mat, segs: 80, getPoints: () => [
          tbOut, tbOut.clone().add(V3(0, -0.010, 0.002)), V3((tbOut.x + cf.x) / 2, (tbOut.y + cf.y) / 2, 0.028), cf, ct, cb,
          V3((cb.x + kin.x) / 2, cb.y - 0.010, ct.z + 0.012), kin.clone().add(V3(0, 0.008, 0.006)), kin.clone()] });
      } else if (i === 3) {                                       // neutral: bridges over the coils to K1 pole 4
        const kin = anchor('powerPcb:K1.in3');
        addWire({ radius: 0.0024, material: mat, segs: 70, getPoints: () => [
          tbOut, tbOut.clone().add(V3(0, -0.010, 0.014)), V3(tbOut.x + 0.004, 1.262, 0.054), V3(kin.x - 0.002, 1.241, 0.056),
          kin.clone().add(V3(0, 0.008, 0.006)), kin.clone()] });
      }
    }
    // contactor outputs L1 L2 L3 N -> socket
    for (let i = 0; i < 4; i++) {
      const kout = anchor('powerPcb:K1.out' + i), s = anchor('world:socket.wire' + i);
      addWire({ radius: 0.0024, material: i === 3 ? wireMat(MAINS_COL[3]) : wireMat(MAINS_COL[i]), segs: 70, getPoints: () => [
        kout, kout.clone().add(V3(0, -0.008, 0.008)), V3(kout.x + 0.020, 1.197, 0.050 - i * 0.003),
        V3(s.x - 0.012 + i * 0.002, 1.176, 0.040 - i * 0.002), s.clone().add(V3(0, 0.010, 0.004)), s.clone()] });
    }
    // PE: terminal -> socket
    {
      const tb = anchor('powerPcb:TB1.PE').add(V3(0, -0.023, 0)), s = anchor('world:socket.wire4');
      addWire({ radius: 0.0024, material: peMat, segs: 90, getPoints: () => [
        tb, tb.clone().add(V3(0.004, -0.012, 0.012)), V3(tb.x + 0.012, 1.276, 0.052), V3(-0.002, 1.245, 0.058),
        V3(0.014, 1.205, 0.052), V3(s.x + 0.004, 1.176, 0.040), s.clone().add(V3(0, 0.010, 0.004)), s.clone()] });
    }
  }

  // ribbon between control board J3 and power board J2
  const ribbonTex = canvasTexture(64, 8, (g, w, h) => {
    g.fillStyle = '#c9ced3'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#a3a9b0'; for (let x = 4; x < w; x += 4) g.fillRect(x, 0, 1, h);
    g.fillStyle = '#c03030'; g.fillRect(0, 0, 3, h);
  });
  ribbonTex.flipY = false;
  const ribbonMat = new THREE.MeshStandardMaterial({ map: ribbonTex, roughness: 0.6, side: THREE.DoubleSide }); mats.push(ribbonMat);
  const ribbon = new THREE.Mesh(new THREE.BufferGeometry(), ribbonMat); ribbon.castShadow = true; ribbon.frustumCulled = false;
  const ribbonStub = new THREE.Mesh(new THREE.BufferGeometry(), ribbonMat); ribbonStub.frustumCulled = false; ribbonStub.castShadow = true;
  world.add(ribbon, ribbonStub);
  function rebuildRibbon() {
    const j2 = anchor('powerPcb:J2.ribbon'), j3 = anchor('controlPcb:J3.ribbon');
    ribbon.geometry.dispose();
    const mid1 = j2.clone().lerp(j3, 0.35).add(V3(0, 0.002, 0.004));
    const mid2 = j2.clone().lerp(j3, 0.7).add(V3(0, 0.002, 0.002));
    ribbon.geometry = ribbonGeometry([j2, j2.clone().add(V3(0, 0.004, 0.003)), mid1, mid2, j3], 0.034, 24);
  }
  {
    const j2 = anchor('powerPcb:J2.ribbon');
    ribbonStub.geometry = ribbonGeometry([j2, j2.clone().add(V3(0, 0.008, 0.006)), j2.clone().add(V3(0.001, 0.016, 0.018)), j2.clone().add(V3(0.002, 0.022, 0.034))], 0.034, 12);
    ribbonStub.visible = false;
  }

  // ---------------------------------------- bench cables (dynamic) -----------
  const UART_COL = [0x15161a, 0xe3b91c, 0x2f9e4f, 0xd9322b];     // GND TX RX 3V3
  const dyn = { uart: [], usb: null, psu: [], parts: [] };
  const housing = (c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.0044, 0.010, 0.0044), plasticMat(c, 0.5)); m.castShadow = true; world.add(m); return m; };
  const uartWireGroup = new THREE.Group(); world.add(uartWireGroup);
  for (let i = 0; i < 4; i++) {
    const hA = housing(0x1a1b1e), hB = housing(0x1a1b1e);
    const w = new Wire({ parent: world, radius: 0.0011, material: wireMat(UART_COL[i], 0.5), radial: 6, segs: 60, getPoints: () => {
      const s = anchor('uartAdapter:pin' + i), e = anchor('controlPcb:J4.pin' + i);
      const h = 0.026 + i * 0.006;
      const mid = s.clone().lerp(e, 0.5).add(V3(0, h, (i - 1.5) * 0.004));
      return [s.clone().add(V3(0, 0.002, 0)), s.clone().add(V3(0, 0.014, 0)), s.clone().lerp(e, 0.22).add(V3(0, h * 0.85, 0)), mid,
        s.clone().lerp(e, 0.8).add(V3(0, h * 0.6, 0)), e.clone().add(V3(0, 0.012, 0)), e.clone().add(V3(0, 0.002, 0))];
    } });
    dyn.uart.push({ w, hA, hB, a: 'uartAdapter:pin' + i, b: 'controlPcb:J4.pin' + i });
    w.setProgress(0);
  }
  {   // USB cable laptop <-> adapter
    const plugL = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.007, 0.011), plasticMat(0xb9bec4, 0.35, 0.8));
    const plugA = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.0085, 0.0145), plasticMat(0x25282c, 0.45)); plugL.castShadow = plugA.castShadow = true;
    world.add(plugL, plugA);
    const w = new Wire({ parent: world, radius: 0.0021, material: wireMat(0x17181a, 0.55), radial: 8, segs: 80, getPoints: () => {
      const s = anchor('laptop:usbPort'), e = anchor('uartAdapter:usb.tip');
      return [s.clone().add(V3(0.012, 0, 0)), s.clone().add(V3(0.034, -0.002, -0.012)), V3(s.x + 0.12, BENCH_Y + 0.004, 0.655),
        V3((s.x + e.x) / 2, BENCH_Y + 0.003, 0.645), V3(e.x - 0.075, BENCH_Y + 0.003, 0.665), e.clone().add(V3(-0.030, 0.0, 0.0)), e.clone().add(V3(-0.014, 0, 0))];
    } });
    dyn.usb = { w, plugL, plugA };
    w.setProgress(0);
  }
  {   // bench PSU leads (banana plugs at the PSU, clips at J7)
    const defs = [['psu:jackRed', 'controlPcb:J7.pin0', 0xd11a1a, 0.020, 0.0], ['psu:jackBlack', 'controlPcb:J7.pin1', 0x16171a, 0.008, 0.0]];
    defs.forEach(([ja, jb, col, h], i) => {
      const banana = new THREE.Mesh(new THREE.CylinderGeometry(0.0047, 0.0047, 0.028, 14), plasticMat(col, 0.4));
      banana.rotation.x = Math.PI / 2; banana.castShadow = true;
      const bananaGrp = new THREE.Group(); bananaGrp.add(banana); world.add(bananaGrp);
      const hB = housing(col);
      const w = new Wire({ parent: world, radius: 0.0019, material: wireMat(col, 0.45), radial: 8, segs: 80, getPoints: () => {
        const s = anchor(ja), e = anchor(jb);
        const mid = s.clone().lerp(e, 0.55).add(V3(0, h + 0.012, 0.006 * (i ? 1 : -1)));
        return [s.clone().add(V3(0, 0, 0.026)), s.clone().add(V3(0, 0.001, 0.050)), s.clone().lerp(e, 0.25).add(V3(0, h * 0.8 + 0.004, 0.030)),
          mid, s.clone().lerp(e, 0.85).add(V3(0, h * 0.6 + 0.004, 0)), e.clone().add(V3(0.002, 0.012, 0)), e.clone().add(V3(0, 0.002, 0))];
      } });
      dyn.psu.push({ w, bananaGrp, hB, ja, jb });
      w.setProgress(0);
    });
  }

  // ------------------------------------------------------- LEDs ------------
  const glowTex = glowTexture();
  const makeGlow = (parent, pos, color, sx, sy) => {
    const m = new THREE.SpriteMaterial({ map: glowTex, color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, fog: false });
    const s = new THREE.Sprite(m); s.scale.set(sx, sy, 1); s.position.copy(pos); s.renderOrder = 5; parent.add(s);
    return s;
  };
  const barA = anchorLocal('cover:ledBar');
  const barGlow = makeGlow(G.cover, barA.clone().add(V3(0, 0, 0.006)), 0x44ff77, 0.20, 0.052);
  const barLight = new THREE.PointLight(0x44ff77, 0, 0.9, 2); barLight.position.copy(barA).add(V3(0, 0, 0.10)); G.cover.add(barLight);
  const pwrGlow = makeGlow(G.controlPcb, anchorLocal('controlPcb:ledPwr').add(V3(0, 0, 0.003)), 0x44ff77, 0.022, 0.022);
  const hbGlow = makeGlow(G.controlPcb, anchorLocal('controlPcb:ledHb').add(V3(0, 0, 0.003)), 0xffb62e, 0.022, 0.022);
  const pbGlow = makeGlow(G.powerPcb, anchorLocal('powerPcb:led').add(V3(0, 0, 0.003)), 0xff3b30, 0.028, 0.028);
  const COL_GREEN = new THREE.Color(0x44ff77), COL_BLUE = new THREE.Color(0x3a7bff);

  // --------------------------------------------- pick proxies for headers ---
  const proxies = [];
  for (const [key, id] of [['controlPcb:J4.box', 'uartHeader'], ['controlPcb:J7.box', 'powerHeader']]) {
    const a = A[key]; if (!a) continue;
    const m = new THREE.Mesh(new THREE.BoxGeometry(...a.size), new THREE.MeshBasicMaterial({ visible: false }));
    m.position.fromArray(a.pos); m.userData.pickId = id; m.userData.proxy = true;
    G.controlPcb.add(m); proxies.push(m);
  }

  // ----------------------------------------------- sparks / shock ----------
  const SPARKS = 56;
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(SPARKS * 3), 3));
  const sparkMat = new THREE.PointsMaterial({ map: glowTex, color: 0xcfe6ff, size: 0.028, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, sizeAttenuation: true, fog: false });
  const sparks = new THREE.Points(sparkGeo, sparkMat); sparks.frustumCulled = false; sparks.visible = false; scene.add(sparks);
  const sparkVel = Array.from({ length: SPARKS }, () => V3(0, 0, 0));
  const shockLight = new THREE.PointLight(0xbfe0ff, 0, 1.6, 2); scene.add(shockLight);
  let shockT = -1;
  const SHOCK_TIME = 0.6;

  // ---------------------------------------------------- state & anim --------
  const T = {
    cover: new Tween(0, 1.2), pcb: new Tween(0, 2.4), uart: new Tween(0, 1.0), psuLead: new Tween(0, 0.9),
    lever: new Tween(0, 0.4), psuOn: new Tween(0, 0.7), mainsLed: new Tween(0, 0.25),
  };
  let state = { mains: false, coverOpen: false, pcbExtracted: false, uart: false, psu: false, pcbRunning: false, chargerOnline: false, rebooting: false };
  let firstUpdate = true;
  const S0 = G.controlPcb.userData.home.clone();
  const BENCH_PCB = mm(0, 901.5, 740);

  function pcbPose(t) {
    const t1 = 0.2;
    const L = S0.clone().add(V3(0, 0, 0.075));
    if (t <= t1) {
      const u = 1 - Math.pow(1 - clamp01(t / t1), 2);
      return { pos: S0.clone().lerp(L, u), rx: 0 };
    }
    const u = smooth((t - t1) / (1 - t1));
    const C = V3(0.012, 1.18, 0.56), B = BENCH_PCB;
    const pos = L.clone().multiplyScalar((1 - u) * (1 - u)).add(C.clone().multiplyScalar(2 * (1 - u) * u)).add(B.clone().multiplyScalar(u * u));
    const phi = (Math.PI / 2) * smoothRange(0.05, 0.95, u);
    pos.y += 0.056 * Math.cos(phi) * smoothRange(0.4, 0.85, u);
    return { pos, rx: -phi };
  }

  function applyAnimation() {
    G.cover.rotation.y = -COVER_ANGLE * T.cover.v;
    const pose = pcbPose(T.pcb.x);
    G.controlPcb.position.copy(pose.pos);
    G.controlPcb.rotation.set(pose.rx, 0, 0);
    G.breakerLever.rotation.x = THREE.MathUtils.lerp(LEVER_ANGLE, -LEVER_ANGLE, T.lever.v);
    lamp.intensity = 0.8 * T.cover.v;
    world.updateMatrixWorld(true);
  }

  function updateBenchWires() {
    const pcbMoved = T.pcb.busy || dyn._lastPcb !== T.pcb.x;
    dyn._lastPcb = T.pcb.x;
    const lead = T.uart.v, pl = T.psuLead.v;
    dyn.uart.forEach(({ w, hA, hB, a, b }) => {
      if (lead > 0.001 || w.progress > 0) {
        if (pcbMoved || w.dirty !== false) { w.rebuild(); w.dirty = false; }
        w.setProgress(lead);
        const pa = anchor(a), pb = anchor(b);
        hA.visible = hB.visible = lead > 0.97;
        hA.position.copy(pa).add(V3(0, 0.004, 0)); hB.position.copy(pb).add(V3(0, 0.004, 0));
        hA.scale.setScalar(smoothRange(0.96, 1, lead)); hB.scale.setScalar(smoothRange(0.96, 1, lead));
      } else { hA.visible = hB.visible = false; w.dirty = true; }
    });
    {
      const { w, plugL, plugA } = dyn.usb;
      if (lead > 0.001 || w.progress > 0) {
        if (pcbMoved || w.dirty !== false) { w.rebuild(); w.dirty = false; }
        w.setProgress(lead);
        const pl2 = anchor('laptop:usbPort'), pa = anchor('uartAdapter:usb.tip');
        plugL.position.copy(pl2).add(V3(0.004, 0, 0)); plugA.position.copy(pa).add(V3(-0.001, 0.0005, 0));
        plugL.visible = plugA.visible = lead > 0.02;
        plugL.scale.setScalar(smoothRange(0, 0.2, lead)); plugA.scale.setScalar(smoothRange(0, 0.2, lead));
      } else { plugL.visible = plugA.visible = false; w.dirty = true; }
    }
    dyn.psu.forEach(({ w, bananaGrp, hB, ja, jb }) => {
      if (pl > 0.001 || w.progress > 0) {
        if (pcbMoved || w.dirty !== false) { w.rebuild(); w.dirty = false; }
        w.setProgress(pl);
        bananaGrp.position.copy(anchor(ja)).add(V3(0, 0, 0.014));
        bananaGrp.visible = pl > 0.02; bananaGrp.scale.setScalar(smoothRange(0, 0.2, pl));
        hB.position.copy(anchor(jb)).add(V3(0, 0.004, 0));
        hB.visible = pl > 0.97; hB.scale.setScalar(smoothRange(0.96, 1, pl));
      } else { bananaGrp.visible = false; hB.visible = false; w.dirty = true; }
    });
  }

  let lastPsuText = '';
  function updateLeds(time) {
    const s = state;
    // charger LED bar
    let col = null, k = 0;
    if (s.rebooting) { col = COL_BLUE; k = 0.35 + 0.65 * (Math.sin(time * 9) > 0 ? 1 : 0.1); }
    else if (s.chargerOnline) { col = COL_GREEN; k = 1; }
    const lens = ledMats.ledBar;
    if (lens) {
      if (col) { lens.emissive.copy(col); lens.emissiveIntensity = 2.4 * k; lens.color.set(0xbfd8c6); } else { lens.emissive.set(0x000000); lens.color.set(0x2b3034); }
    }
    barGlow.material.color.copy(col || COL_GREEN); barGlow.material.opacity = col ? 0.75 * k : 0;
    barLight.color.copy(col || COL_GREEN); barLight.intensity = col ? 0.016 * k : 0;
    // power board LED (red when mains)
    const pb = T.mainsLed.v;
    if (ledMats.pwrLed) { ledMats.pwrLed.emissive.set(0xff3030); ledMats.pwrLed.emissiveIntensity = 2.6 * pb; }
    pbGlow.material.opacity = 0.8 * pb;
    // control board LEDs
    const hasPower = (s.psu && s.pcbExtracted) || (s.mains && !s.pcbExtracted);
    if (ledMats.ctrlLedPwr) { ledMats.ctrlLedPwr.emissive.set(0x3fe05a); ledMats.ctrlLedPwr.emissiveIntensity = hasPower ? 2.6 : 0; }
    pwrGlow.material.opacity = hasPower ? 0.8 : 0;
    const hb = s.pcbRunning && hasPower ? (Math.sin(time * 6.28) > 0.2 ? 1 : 0.05) : 0;
    if (ledMats.ctrlLedHb) { ledMats.ctrlLedHb.emissive.set(0xffb020); ledMats.ctrlLedHb.emissiveIntensity = 2.8 * hb; }
    hbGlow.material.opacity = 0.85 * hb;
  }

  function updatePsuDisplay() {
    const on = T.psuOn.v;
    const lit = state.psu || on > 0.02;
    const volts = state.volts ?? 5;
    const amps = state.pcbRunning ? 0.18 : 0.02; // a board that does not start draws next to nothing
    const key = lit ? `${on.toFixed(2)}/${volts}/${amps}` : 'off';
    if (key !== lastPsuText) { lastPsuText = key; drawPsu(volts * on, amps * on, lit); }
    drawLaptop(state.uart && T.uart.v > 0.5 ? (state.psu && state.pcbRunning ? 'boot' : 'term') : 'desktop');
  }

  // ------------------------------------------------------ API: update -------
  function update(next) {
    const n = { ...state, ...next };
    const snap = firstUpdate; firstUpdate = false;
    const setT = (tw, to, dur) => { tw.set(to, dur); if (snap) tw.snap(to); };
    setT(T.cover, n.coverOpen ? 1 : 0, n.coverOpen ? 1.2 : 1.0);
    setT(T.pcb, n.pcbExtracted ? 1 : 0, 2.4);
    setT(T.uart, n.uart ? 1 : 0, 1.0);
    setT(T.psuLead, n.psu ? 1 : 0, 0.9);
    setT(T.lever, n.mains ? 1 : 0, 0.4);
    setT(T.psuOn, n.psu ? 1 : 0, 0.8);
    setT(T.mainsLed, n.mains ? 1 : 0, 0.25);
    state = n;
    if (snap) { applyAnimation(); }
    lastPsuText = '';
  }

  // ------------------------------------------------------ API: views --------
  let viewTween = null;
  function setView(name) {
    const v = VIEWS[name]; if (!v) { console.warn('unknown view', name); return; }
    viewTween = { t: 0, fromP: camera.position.clone(), fromT: controls.target.clone(), toP: V3(...v.pos), toT: V3(...v.target) };
    controls.enabled = false;
  }

  // ----------------------------------------------------- API: shock ---------
  function flashShock() {
    shockT = 0;
    const c = G.controlPcb.getWorldPosition(V3(0, 0, 0));
    const centre = V3(0, 0, 0.02).applyMatrix4(G.controlPcb.matrixWorld);
    void c;
    const p = sparkGeo.attributes.position;
    for (let i = 0; i < SPARKS; i++) {
      p.setXYZ(i, centre.x + (Math.random() - 0.5) * 0.06, centre.y + (Math.random() - 0.5) * 0.05, centre.z + 0.01);
      sparkVel[i].set((Math.random() - 0.5) * 0.9, Math.random() * 0.7 - 0.05, Math.random() * 0.7 + 0.1).multiplyScalar(0.7 + Math.random());
    }
    p.needsUpdate = true;
    shockLight.position.copy(centre).add(V3(0, 0, 0.12));
    sparks.visible = true;
  }
  function updateShock(dt) {
    if (shockT < 0) return;
    shockT += dt;
    const k = shockT / SHOCK_TIME;
    if (k >= 1) { shockT = -1; sparks.visible = false; shockLight.intensity = 0; flashOverlay.style.opacity = '0'; sparkMat.opacity = 0; return; }
    const env = Math.pow(1 - k, 1.6);
    const flick = Math.random() > 0.3 ? 1 : 0.35;
    shockLight.intensity = 14 * env * flick;
    flashOverlay.style.opacity = String(0.85 * Math.pow(1 - k, 2.4) * flick);
    sparkMat.opacity = Math.min(1, 1.4 * env);
    const p = sparkGeo.attributes.position;
    for (let i = 0; i < SPARKS; i++) {
      sparkVel[i].y -= 1.8 * dt;
      p.setXYZ(i, p.getX(i) + sparkVel[i].x * dt, p.getY(i) + sparkVel[i].y * dt, p.getZ(i) + sparkVel[i].z * dt);
    }
    p.needsUpdate = true;
    // brief shudder of the control board
    if (!T.pcb.busy) {
      const sh = 0.0016 * env;
      G.controlPcb.position.add(V3((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh, 0));
    }
  }

  // ------------------------------------------------------ picking -----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hitTargets = [...meshes, ...proxies, wall, floor];
  function isPickable(id) {
    const s = state, pcbVisible = s.coverOpen || s.pcbExtracted;
    switch (id) {
      case 'breaker': case 'cover': case 'socket': case 'uartAdapter': case 'psu': return true;
      case 'controlPcb': case 'uartHeader': case 'powerHeader': return pcbVisible;
      case 'powerPcb': return s.coverOpen;
      default: return false;
    }
  }
  function pickAt(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(hitTargets, false);
    for (const h of hits) {
      const o = h.object;
      if (!isVisible(o)) continue;
      if (o.userData.proxy) { if (isPickable(o.userData.pickId)) return o.userData.pickId; continue; }
      const id = o.userData.pickId;
      return id && isPickable(id) ? id : null;       // first solid hit decides (non-pickable parts occlude)
    }
    return null;
  }

  let hovered = null;
  const emissiveBackup = new Map();
  function setHighlight(id) {
    if (id === hovered) return;
    if (hovered) for (const m of partsOf(hovered)) {
      const b = emissiveBackup.get(m.material); if (b) { m.material.emissive.copy(b.c); m.material.emissiveIntensity = b.i; emissiveBackup.delete(m.material); }
      m.userData.hl = false;
    }
    hovered = id;
    if (id) for (const m of partsOf(id)) {
      const mat = m.material;
      if (ledMats[m.userData.part]) continue;
      if (!emissiveBackup.has(mat)) emissiveBackup.set(mat, { c: mat.emissive.clone(), i: mat.emissiveIntensity });
      mat.emissive.set(0x2f7dff); mat.emissiveIntensity = 0.45;
      m.userData.hl = true;
    }
    canvas.style.cursor = id ? 'pointer' : '';
  }

  let down = null, pointerBusy = false, hoverRaf = 0, lastPtr = null;
  const onPointerDown = (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; pointerBusy = true; setHighlight(null); onHover && onHover(null, e.clientX, e.clientY); };
  const onPointerUp = (e) => {
    pointerBusy = false;
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && performance.now() - down.t < 700 && e.button === 0) {
      const id = pickAt(e.clientX, e.clientY);
      if (id && onPick) { try { onPick(id); } catch (err) { console.error(err); } }
    }
    down = null;
  };
  const onPointerMove = (e) => {
    lastPtr = { x: e.clientX, y: e.clientY };
    if (pointerBusy || e.buttons) return;
    if (hoverRaf) return;
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = 0;
      if (!lastPtr || pointerBusy || disposed) return;
      const id = pickAt(lastPtr.x, lastPtr.y);
      setHighlight(id);
      onHover && onHover(id, lastPtr.x, lastPtr.y);
    });
  };
  const onPointerLeave = (e) => { lastPtr = null; setHighlight(null); onHover && onHover(null, e.clientX, e.clientY); };
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);

  // ------------------------------------------------------ sizing -----------
  let sized = false;
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) { sized = false; return; }
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    sized = true;
  }
  const ro = new ResizeObserver(() => resize());
  ro.observe(container);
  resize();

  // ------------------------------------------------------ main loop ---------
  let disposed = false, raf = 0;
  const clock = new THREE.Clock();
  let time = 0, frames = 0, frameAcc = 0;
  const TARGET_MIN = V3(-1.3, 0.55, 0), TARGET_MAX = V3(1.3, 1.9, 1.3);

  applyAnimation();
  rebuildRibbon();
  ribbon.visible = true;
  updatePsuDisplay();

  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.1);
    if (!sized) { if (container.clientWidth && container.clientHeight) resize(); if (!sized) return; }
    time += dt;

    let anim = false;
    for (const k of Object.keys(T)) anim = T[k].step(dt) || anim;
    if (anim || shockT >= 0 || firstFrame) applyAnimation();
    // ribbon: follows the board while it is lifted off, then drops to a loose stub
    {
      const p = T.pcb.x;
      const attached = p < 0.012;
      ribbon.visible = attached; ribbonStub.visible = !attached && true;
      if (attached && (anim || firstFrame)) rebuildRibbon();
    }
    updateBenchWires();
    updateLeds(time);
    updatePsuDisplay();
    updateShock(dt);

    if (viewTween) {
      viewTween.t += dt / VIEW_TIME;
      const k = smooth(viewTween.t);
      camera.position.lerpVectors(viewTween.fromP, viewTween.toP, k);
      controls.target.lerpVectors(viewTween.fromT, viewTween.toT, k);
      if (viewTween.t >= 1) { viewTween = null; controls.enabled = true; }
    }
    controls.target.clamp(TARGET_MIN, TARGET_MAX);
    controls.update();
    if (camera.position.y < 0.12) camera.position.y = 0.12;
    if (camera.position.z < 0.04) camera.position.z = 0.04;

    renderer.render(scene, camera);
    firstFrame = false;

    // adaptive resolution for slow GPUs
    frames++; frameAcc += dt;
    if (frames >= 45) {
      const avg = frameAcc / frames;
      if (avg > 0.036 && pixelRatio > 1) { pixelRatio = Math.max(1, pixelRatio - 0.5); resize(); }
      frames = 0; frameAcc = 0;
    }
  }
  let firstFrame = true;
  frame();
  progress(1);

  // ------------------------------------------------------ dispose -----------
  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf); if (hoverRaf) cancelAnimationFrame(hoverRaf);
    ro.disconnect();
    canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    controls.dispose();
    scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of ms) { for (const k of Object.keys(m)) { if (m[k] && m[k].isTexture) m[k].dispose(); } m.dispose(); }
    });
    for (const t of [psuTex, lapTex, glowTex, envTex]) t.dispose();
    pmrem.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove(); flashOverlay.remove();
  }

  return { update, setView, flashShock, resize, dispose };
}
