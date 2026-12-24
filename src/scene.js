// Three.js r128 Dusk Citadel Courtyard, duelGroup orbit rig, v0.5 smooth 400ms/200ms interpolation,
// world-space blade ribbons, midpoint flip cues, and VFX
import { INNER_S, stanceMod } from './config.js';

const OPP_BASE_X = 0.0;
const OPP_BASE_Z = -1.85;
const PLY_BASE_X = -1.02;
const PLY_BASE_Z = 1.48;

// Camera sits strictly inside the arena brazier (r=5.0) and pillar (r=6.2) rings
const BASE_CAM_POS = { x: 0.46, y: 2.02, z: 3.85 };
const BASE_CAM_LOOK = { x: 0.0, y: 1.12, z: -1.75 };

// Single source of truth in duelGroup local coordinates (3 -> -X left, 5 -> +X right)
export function getSegmentDuelPos(seg, isPlayer) {
  const anchorX = isPlayer ? PLY_BASE_X : OPP_BASE_X;
  const anchorZ = isPlayer ? PLY_BASE_Z - 0.72 : OPP_BASE_Z + 1.02;
  const span = isPlayer ? 0.54 : 1.05;
  const yScale = isPlayer ? 0.56 : 1.0;

  if (!seg || seg === 'null') {
    // Lowered / undefended idle guard resting low beside outer hip
    return new THREE.Vector3(anchorX + (isPlayer ? 0.42 : 0.52), 0.50, anchorZ - (isPlayer ? -0.10 : 0.42));
  }
  if (seg === '3') return new THREE.Vector3(anchorX - span, 1.38, anchorZ); // screen-LEFT (-X)
  if (seg === '5') return new THREE.Vector3(anchorX + span, 1.38, anchorZ); // screen-RIGHT (+X)
  if (seg === '2') return new THREE.Vector3(anchorX, 1.38 + 0.80 * yScale, anchorZ); // UP / FRONT
  if (seg === '4') return new THREE.Vector3(anchorX, 1.38 - 0.76 * yScale, anchorZ); // DOWN / BACK
  return new THREE.Vector3(anchorX, 1.38, anchorZ + (isPlayer ? -0.14 : 0.18)); // MID (1)
}

function getStancePoseParams(st, isPlayer) {
  const dirZ = isPlayer ? -1 : 1;
  if (st === '3') return { dx: -0.82, dz: 0.0, pelY: 0.86, tiltX: 0.0, tiltZ: -0.22 };
  if (st === '5') return { dx: 0.82, dz: 0.0, pelY: 0.86, tiltX: 0.0, tiltZ: 0.22 };
  if (st === '2') return { dx: 0.0, dz: 0.62 * dirZ, pelY: 0.80, tiltX: 0.36 * dirZ, tiltZ: 0.0 };
  if (st === '4') return { dx: 0.0, dz: -0.54 * dirZ, pelY: 0.90, tiltX: -0.32 * dirZ, tiltZ: 0.0 };
  return { dx: 0.0, dz: 0.0, pelY: 0.94, tiltX: 0.0, tiltZ: 0.0 };
}

function easeInOutQuad(t) {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

function makeFlagstoneTextures() {
  const size = 512;
  const cDiff = document.createElement('canvas');
  cDiff.width = size;
  cDiff.height = size;
  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
  const d = cDiff.getContext('2d');
  const b = cBump.getContext('2d');

  d.fillStyle = '#181a1c';
  d.fillRect(0, 0, size, size);
  b.fillStyle = '#101010';
  b.fillRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  for (let r = 240; r >= 30; r -= 38) {
    const segs = Math.max(8, Math.floor((r / 30) * 6));
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2 + (r % 76 === 0 ? 0.12 : 0);
      const a1 = ((i + 1) / segs) * Math.PI * 2 - 0.015;
      const shade = 48 + Math.floor(Math.random() * 24);
      const warm = Math.floor(Math.random() * 10);
      d.fillStyle = `rgb(${shade + warm}, ${shade + 2}, ${shade + 12})`;
      d.beginPath();
      d.arc(cx, cy, r, a0, a1);
      d.arc(cx, cy, Math.max(4, r - 35), a1, a0, true);
      d.closePath();
      d.fill();

      const bv = 175 + Math.floor(Math.random() * 55);
      b.fillStyle = `rgb(${bv},${bv},${bv})`;
      b.beginPath();
      b.arc(cx, cy, r, a0, a1);
      b.arc(cx, cy, Math.max(4, r - 35), a1, a0, true);
      b.closePath();
      b.fill();
    }
  }

  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    d.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    d.fillRect(x, y, 2, 2);
  }

  // Inlaid golden-bronze duel circles
  d.strokeStyle = 'rgba(212, 166, 86, 0.72)';
  d.lineWidth = 4;
  d.beginPath();
  d.arc(cx, cy, 185, 0, Math.PI * 2);
  d.stroke();
  d.lineWidth = 2.5;
  d.beginPath();
  d.arc(cx, cy, 118, 0, Math.PI * 2);
  d.stroke();

  const map = new THREE.CanvasTexture(cDiff);
  map.encoding = THREE.sRGBEncoding;
  const bumpMap = new THREE.CanvasTexture(cBump);
  return { map, bumpMap };
}

function makeArmorBump() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 3 + Math.random() * 8;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.16)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeGlowSpriteTex(inner = 'rgba(255,235,170,1)', mid = 'rgba(255,120,40,0.45)') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner);
  gr.addColorStop(0.35, mid);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function makeTrapShape(seg, R, s) {
  const r = R * s;
  const sh = new THREE.Shape();
  if (seg === '2') { sh.moveTo(-R, -R); sh.lineTo(R, -R); sh.lineTo(r, -r); sh.lineTo(-r, -r); }
  else if (seg === '4') { sh.moveTo(-R, R); sh.lineTo(-r, r); sh.lineTo(r, r); sh.lineTo(R, R); }
  else if (seg === '3') { sh.moveTo(-R, -R); sh.lineTo(-r, -r); sh.lineTo(-r, r); sh.lineTo(-R, R); }
  else if (seg === '5') { sh.moveTo(R, -R); sh.lineTo(R, R); sh.lineTo(r, r); sh.lineTo(r, -r); }
  else { sh.moveTo(-r, -r); sh.lineTo(r, -r); sh.lineTo(r, r); sh.lineTo(-r, r); }
  sh.closePath();
  return sh;
}

function createNumSprite(txt, strokeHex) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d');
  g.beginPath();
  g.arc(32, 32, 26, 0, Math.PI * 2);
  g.fillStyle = '#0f0c18';
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = strokeHex;
  g.stroke();
  g.fillStyle = '#fff';
  g.font = '900 32px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(txt, 32, 34);
  const sp = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false })
  );
  sp.scale.set(0.28, 0.28, 1);
  return sp;
}

export function createSceneController(canvas, initialCfg) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b1526);
  scene.fog = new THREE.FogExp2(0x281e30, 0.032);

  // Procedural dusk reflection map
  try {
    const envC = document.createElement('canvas');
    envC.width = 256;
    envC.height = 128;
    const eg = envC.getContext('2d');
    const gr = eg.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0.0, '#141936');
    gr.addColorStop(0.45, '#4c3252');
    gr.addColorStop(0.58, '#e88b48');
    gr.addColorStop(0.75, '#2b1e28');
    gr.addColorStop(1.0, '#120d16');
    eg.fillStyle = gr;
    eg.fillRect(0, 0, 256, 128);
    const envTex = new THREE.CanvasTexture(envC);
    envTex.mapping = THREE.EquirectangularReflectionMapping;
    envTex.encoding = THREE.sRGBEncoding;
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromEquirectangular(envTex).texture;
    envTex.dispose();
    pmrem.dispose();
  } catch (_) {
    // Reflection map is optional if PMREM is unavailable
  }

  // GLSL dusk sunset sky dome
  const skyGeo = new THREE.SphereGeometry(30, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(0x0f1530) },
      uMid: { value: new THREE.Color(0x4b2f4d) },
      uHoriz: { value: new THREE.Color(0xe68a4d) },
      uSunDir: { value: new THREE.Vector3(0, 0.14, -1).normalize() }
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHoriz;
      uniform vec3 uSunDir;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y * 1.1 + 0.08, 0.0, 1.0);
        vec3 col = mix(uHoriz, uMid, smoothstep(0.0, 0.34, h));
        col = mix(col, uZenith, smoothstep(0.28, 0.88, h));
        float sunDot = max(dot(dir, uSunDir), 0.0);
        col += vec3(1.0, 0.72, 0.38) * pow(sunDot, 16.0) * 0.55;
        col += vec3(1.0, 0.92, 0.76) * smoothstep(0.9965, 0.9985, sunDot) * 1.25;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  // World lighting rig
  scene.add(new THREE.HemisphereLight(0x7088bb, 0x2b1d1c, 0.70));

  const keyLight = new THREE.DirectionalLight(0xffcf86, 1.48);
  keyLight.position.set(-4.5, 6.8, 3.2);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 20;
  keyLight.shadow.camera.left = -5.5;
  keyLight.shadow.camera.right = 5.5;
  keyLight.shadow.camera.top = 5.5;
  keyLight.shadow.camera.bottom = -5.5;
  keyLight.shadow.bias = -0.0004;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x7bdfff, 1.15);
  rimLight.position.set(1.2, 3.1, -6.5);
  scene.add(rimLight);

  const bounceLight = new THREE.PointLight(0xff9b52, 0.65, 9);
  bounceLight.position.set(0, 0.45, 0);
  scene.add(bounceLight);

  // Procedural textures
  const flagTex = makeFlagstoneTextures();
  const armorBump = makeArmorBump();
  const glowTex = makeGlowSpriteTex();

  // Symmetric elevated dueling dais centered at (0, 0, 0) for seamless 360° orbiting
  const dais = new THREE.Mesh(
    new THREE.CylinderGeometry(4.8, 5.1, 0.42, 48),
    new THREE.MeshStandardMaterial({
      map: flagTex.map,
      bumpMap: flagTex.bumpMap,
      bumpScale: 0.04,
      roughness: 0.78,
      metalness: 0.14
    })
  );
  dais.position.set(0, -0.21, 0);
  dais.receiveShadow = true;
  scene.add(dais);

  const outerStep = new THREE.Mesh(
    new THREE.CylinderGeometry(6.4, 6.8, 0.35, 36),
    new THREE.MeshStandardMaterial({ color: 0x262230, roughness: 0.9, metalness: 0.1 })
  );
  outerStep.position.set(0, -0.42, 0);
  outerStep.receiveShadow = true;
  scene.add(outerStep);

  // 8 symmetric stone obelisk pillars outside the camera orbit radius (r = 6.2)
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x221d2d, roughness: 0.92, metalness: 0.08 });
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const px = Math.cos(ang) * 6.2;
    const pz = Math.sin(ang) * 6.2;
    const h = 3.8 + (i % 2) * 0.6;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, h, 6), stoneMat);
    pillar.position.set(px, h * 0.5 - 0.15, pz);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    scene.add(pillar);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.68), stoneMat);
    cap.position.set(px, h - 0.08, pz);
    scene.add(cap);
  }

  // Distant twin-pillar sunset gate
  const gateGroup = new THREE.Group();
  gateGroup.position.set(0, 0, -10.2);
  [-2.7, 2.7].forEach(gx => {
    const gp = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 6.2, 8), stoneMat);
    gp.position.set(gx, 2.9, 0);
    gateGroup.add(gp);
  });
  const beamTop = new THREE.Mesh(new THREE.BoxGeometry(7.4, 0.44, 0.56), stoneMat);
  beamTop.position.set(0, 5.6, 0);
  gateGroup.add(beamTop);
  const beamLow = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.28, 0.38), stoneMat);
  beamLow.position.set(0, 4.7, 0);
  gateGroup.add(beamLow);
  scene.add(gateGroup);

  // Distant 360° mountain silhouette ring
  const mtnMat = new THREE.MeshBasicMaterial({ color: 0x161124, fog: true });
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2;
    const mh = 3.6 + Math.abs(Math.sin(i * 1.4)) * 3.8;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(3.2 + (i % 2) * 1.1, mh, 5), mtnMat);
    cone.position.set(Math.cos(ang) * 17.5, mh * 0.4 - 0.9, Math.sin(ang) * 17.5);
    scene.add(cone);
  }

  // 4 symmetric flickering iron fire braziers outside the camera orbit radius (r = 5.0)
  const brazierFlames = [];
  const brazierLights = [];
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x1a1720, roughness: 0.55, metalness: 0.72 });
  for (let idx = 0; idx < 4; idx++) {
    const ang = (idx / 4) * Math.PI * 2 + Math.PI / 4;
    const bx = Math.cos(ang) * 5.0;
    const bz = Math.sin(ang) * 5.0;
    const bg = new THREE.Group();
    bg.position.set(bx, 0, bz);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.18, 1.05, 6), ironMat);
    stand.position.y = 0.52;
    bg.add(stand);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.16, 0.24, 8), ironMat);
    bowl.position.y = 1.08;
    bg.add(bowl);
    const coal = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff5a1f }));
    coal.scale.set(1, 0.45, 1);
    coal.position.y = 1.18;
    bg.add(coal);

    const flameSp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xff9b38,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.9,
        depthWrite: false
      })
    );
    flameSp.position.y = 1.48;
    flameSp.scale.set(0.95, 1.25, 1);
    bg.add(flameSp);
    brazierFlames.push({ sp: flameSp, phase: idx * 1.7 });

    if (idx < 2) {
      const pl = new THREE.PointLight(0xff7d29, 2.1, 10.5, 1.7);
      pl.position.set(bx, 1.75, bz);
      scene.add(pl);
      brazierLights.push({ pl, phase: idx * 2.1 });
    }
    scene.add(bg);
  }

  // Ambient floating embers
  const EMBER_COUNT = 64;
  const emberPos = new Float32Array(EMBER_COUNT * 3);
  for (let i = 0; i < EMBER_COUNT; i++) {
    emberPos[i * 3] = (Math.random() - 0.5) * 10.5;
    emberPos[i * 3 + 1] = Math.random() * 4.4;
    emberPos[i * 3 + 2] = (Math.random() - 0.5) * 10.5;
  }
  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  scene.add(
    new THREE.Points(
      emberGeo,
      new THREE.PointsMaterial({
        map: glowTex,
        color: 0xffb85c,
        size: 0.14,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    )
  );

  // Shared orbiting combat rig (keeps 3 = screen-left, 5 = screen-right invariant through 360°)
  const duelGroup = new THREE.Group();
  scene.add(duelGroup);

  const camera = new THREE.PerspectiveCamera(48, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 70);
  duelGroup.add(camera);

  let baseFov = 48;
  let shake = 0;
  let fovKick = 0;
  let orbitStepPhase = 0;
  let lastOppTargetX = 0;
  let lastOrbitDeg = 0;

  const tmpCamWorld = new THREE.Vector3();
  const tmpLookWorld = new THREE.Vector3();
  const tmpTipDuel = new THREE.Vector3();
  const tmpHandPos = new THREE.Vector3();
  const tmpTargetPos = new THREE.Vector3();
  const tmpFromPos = new THREE.Vector3();
  const tmpToPos = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const UP_AXIS = new THREE.Vector3(0, 1, 0);

  function updateViewport() {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    const aspect = w / h;
    camera.aspect = aspect;
    baseFov = aspect < 0.72 ? THREE.MathUtils.clamp(48 + (0.72 - aspect) * 38, 48, 66) : 48;
    camera.fov = baseFov;
    camera.position.set(BASE_CAM_POS.x, BASE_CAM_POS.y, BASE_CAM_POS.z);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  // Carved 5-segment ground stance ring under opponent (highlights active & mid-transition goal)
  const oppRingGroup = new THREE.Group();
  oppRingGroup.position.set(OPP_BASE_X, 0.025, OPP_BASE_Z);
  const oppRingSegs = {};
  ['1', '2', '3', '4', '5'].forEach(id => {
    const geo = new THREE.ExtrudeGeometry(makeTrapShape(id, 1.18, INNER_S), { depth: 0.028, bevelEnabled: false });
    const mat = new THREE.MeshStandardMaterial({
      color: 0x2a2434,
      emissive: 0x1a1420,
      emissiveIntensity: 0.1,
      transparent: true,
      opacity: 0.35,
      roughness: 0.35
    });
    const m = new THREE.Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.scale.set(0.96, 0.96, 1);
    const edge = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: 0xd4a656, transparent: true, opacity: 0.45 })
    );
    m.add(edge);
    oppRingGroup.add(m);
    oppRingSegs[id] = m;
  });
  duelGroup.add(oppRingGroup);

  function updateOppRing(opp, plySt) {
    const mod = stanceMod(plySt, opp.stance);
    const activeCol = mod > 0 ? 0x4cc9f0 : (mod < 0 ? 0x34d399 : 0xe63946);
    const moveGoal = opp.moveTrans && !opp.moveTrans.flipped ? opp.moveTrans.to : null;
    const flipPulse = opp.moveFlipCue > 0 ? opp.moveFlipCue / 0.22 : 0;

    ['1', '2', '3', '4', '5'].forEach(id => {
      const m = oppRingSegs[id];
      const on = id === opp.stance;
      const incoming = id === moveGoal;
      m.position.y = on ? 0.036 + flipPulse * 0.018 : (incoming ? 0.016 : 0.0);
      m.material.opacity = on ? 0.88 : (incoming ? 0.48 : 0.22);
      m.material.color.setHex(on ? activeCol : (incoming ? 0xf5cc7a : 0x262030));
      m.material.emissive.setHex(on ? activeCol : (incoming ? 0xd4a656 : 0x100c18));
      m.material.emissiveIntensity = on ? (0.95 + flipPulse * 0.55) : (incoming ? 0.42 : 0.06);
    });
  }

  // Heroic armored duelists
  function createArmoredDuelist(isPlayer) {
    const root = new THREE.Group();
    const baseX = isPlayer ? PLY_BASE_X : OPP_BASE_X;
    const baseZ = isPlayer ? PLY_BASE_Z : OPP_BASE_Z;
    root.position.set(baseX, 0, baseZ);

    const op = initialCfg.playerOpacity;
    const primaryMat = new THREE.MeshStandardMaterial({
      color: isPlayer ? 0x94a3b8 : 0x242029,
      bumpMap: armorBump,
      bumpScale: 0.025,
      roughness: isPlayer ? 0.34 : 0.32,
      metalness: isPlayer ? 0.72 : 0.65,
      transparent: isPlayer,
      opacity: isPlayer ? op : 1.0,
      depthWrite: !isPlayer
    });
    const trimBaseHex = isPlayer ? 0x4cc9f0 : 0xd4a656;
    const trimMat = new THREE.MeshStandardMaterial({
      color: trimBaseHex,
      emissive: 0x000000,
      emissiveIntensity: 0.0,
      roughness: 0.28,
      metalness: 0.82,
      transparent: isPlayer,
      opacity: isPlayer ? Math.min(1, op + 0.10) : 1.0,
      depthWrite: !isPlayer
    });
    const clothMat = new THREE.MeshStandardMaterial({
      color: isPlayer ? 0x1e3a8a : 0x8b1e2d,
      roughness: 0.85,
      metalness: 0.05,
      side: THREE.DoubleSide,
      transparent: isPlayer,
      opacity: isPlayer ? Math.min(1, op + 0.08) : 1.0,
      depthWrite: !isPlayer
    });
    const visorMat = new THREE.MeshBasicMaterial({
      color: isPlayer ? 0x4cc9f0 : 0xff7b3a,
      transparent: isPlayer,
      opacity: isPlayer ? 0.8 : 1.0
    });

    const pelvis = new THREE.Group();
    pelvis.position.set(0, 0.94, 0);
    pelvis.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.14, 10), trimMat));
    [-0.18, 0.18].forEach(tx => {
      const tasset = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, 0.26), primaryMat);
      tasset.position.set(tx, -0.14, 0);
      tasset.rotation.z = tx < 0 ? 0.12 : -0.12;
      tasset.castShadow = !isPlayer;
      pelvis.add(tasset);
    });
    root.add(pelvis);

    const torso = new THREE.Group();
    torso.position.set(0, 0.07, 0);
    const cuirass = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.19, 0.54, 10), primaryMat);
    cuirass.position.y = 0.27;
    cuirass.scale.set(1.12, 1.0, 0.78);
    cuirass.castShadow = !isPlayer;
    torso.add(cuirass);

    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.48, 0.22), trimMat);
    ridge.position.set(0, 0.28, isPlayer ? -0.1 : 0.1);
    torso.add(ridge);

    const gorget = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.036, 8, 16), trimMat);
    gorget.rotation.x = Math.PI / 2;
    gorget.position.y = 0.54;
    torso.add(gorget);

    [-0.31, 0.31].forEach(px => {
      const pd = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), primaryMat);
      pd.position.set(px, 0.47, 0);
      pd.scale.set(1.15, 0.85, 1.08);
      pd.castShadow = !isPlayer;
      torso.add(pd);
      const pt = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.018, 6, 14), trimMat);
      pt.position.set(px, 0.45, 0);
      pt.rotation.y = Math.PI / 2;
      torso.add(pt);
    });

    const head = new THREE.Group();
    head.position.set(0, 0.69, 0);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 12), primaryMat);
    dome.scale.set(0.95, 1.08, 1.06);
    dome.castShadow = !isPlayer;
    head.add(dome);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.24, 0.07, 12), primaryMat);
    brim.position.set(0, -0.06, isPlayer ? 0.03 : -0.03);
    head.add(brim);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.036, 0.07), visorMat);
    visor.position.set(0, 0.01, isPlayer ? -0.15 : 0.15);
    head.add(visor);

    if (!isPlayer) {
      [-0.12, 0.12].forEach(hx => {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.26, 6), trimMat);
        horn.position.set(hx, 0.17, 0.04);
        horn.rotation.z = hx < 0 ? 0.42 : -0.42;
        horn.rotation.x = 0.25;
        head.add(horn);
      });
    }
    torso.add(head);

    const capePivot = new THREE.Group();
    capePivot.position.set(0, 0.50, isPlayer ? 0.17 : -0.17);
    const capeSegs = [];
    for (let i = 0; i < 3; i++) {
      const seg = new THREE.Mesh(new THREE.PlaneGeometry(0.42 + i * 0.06, 0.34), clothMat);
      seg.position.y = -0.17;
      const grp = new THREE.Group();
      grp.add(seg);
      if (i === 0) capePivot.add(grp);
      else {
        grp.position.y = -0.32;
        capeSegs[i - 1].add(grp);
      }
      capeSegs.push(grp);
    }
    torso.add(capePivot);
    pelvis.add(torso);

    function makeLeg(sx) {
      const hip = new THREE.Group();
      hip.position.set(sx, 0.90, 0);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.074, 0.46, 8), primaryMat);
      thigh.position.y = -0.23;
      thigh.castShadow = !isPlayer;
      hip.add(thigh);
      const knee = new THREE.Group();
      knee.position.set(0, -0.46, 0);
      knee.add(new THREE.Mesh(new THREE.SphereGeometry(0.082, 8, 8), trimMat));
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.056, 0.42, 8), primaryMat);
      shin.position.y = -0.21;
      shin.castShadow = !isPlayer;
      knee.add(shin);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.25), primaryMat);
      boot.position.set(0, -0.41, isPlayer ? -0.05 : 0.05);
      boot.castShadow = !isPlayer;
      knee.add(boot);
      hip.add(knee);
      root.add(hip);
      return { hip, knee };
    }
    const leftLeg = makeLeg(-0.17);
    const rightLeg = makeLeg(0.17);
    duelGroup.add(root);

    // Weapon assembly decoupled inside duelGroup for exact screen-space parity (3 -> -X, 5 -> +X)
    const weaponGroup = new THREE.Group();
    weaponGroup.add(
      new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.024, 0.26, 8),
        new THREE.MeshStandardMaterial({ color: 0x261a16, roughness: 0.9 })
      )
    );
    const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), trimMat);
    pommel.position.y = -0.15;
    weaponGroup.add(pommel);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.036, 0.06), trimMat);
    guard.position.y = 0.14;
    weaponGroup.add(guard);

    const bladeMat = new THREE.MeshStandardMaterial({
      color: isPlayer ? 0xdbeafe : 0xe2e8f0,
      emissive: isPlayer ? 0x0284c7 : 0x450a0a,
      emissiveIntensity: 0.15,
      metalness: 0.9,
      roughness: 0.16,
      transparent: isPlayer,
      opacity: isPlayer ? Math.min(1, op + 0.35) : 1.0
    });
    const bladeCore = new THREE.Mesh(new THREE.BoxGeometry(0.072, 1.24, 0.018), bladeMat);
    bladeCore.position.y = 0.78;
    bladeCore.castShadow = !isPlayer;
    weaponGroup.add(bladeCore);

    const edgeMat = new THREE.MeshBasicMaterial({
      color: isPlayer ? 0x4cc9f0 : 0xff7b3a,
      transparent: true,
      opacity: 0.4
    });
    const bladeEdge = new THREE.Mesh(new THREE.BoxGeometry(0.092, 1.18, 0.008), edgeMat);
    bladeEdge.position.y = 0.78;
    weaponGroup.add(bladeEdge);

    const tipMarker = new THREE.Mesh(
      new THREE.SphereGeometry(isPlayer ? 0.042 : 0.064, 10, 8),
      new THREE.MeshBasicMaterial({ color: isPlayer ? 0x7dd3fc : 0xffc86b })
    );
    tipMarker.position.y = 1.40;
    weaponGroup.add(tipMarker);
    duelGroup.add(weaponGroup);

    return {
      root,
      pelvis,
      torso,
      head,
      capeSegs,
      leftLeg,
      rightLeg,
      weaponGroup,
      tipMarker,
      bladeMat,
      edgeMat,
      primaryMat,
      trimMat,
      clothMat,
      baseX,
      baseZ,
      isPlayer,
      curPos: new THREE.Vector3(baseX, 0, baseZ),
      curTiltX: 0,
      curTiltZ: 0,
      curPelvisY: 0.94,
      curTipDuel: getSegmentDuelPos(null, isPlayer),
      flash(hex, intensity) {
        primaryMat.emissive.setHex(hex);
        primaryMat.emissiveIntensity = intensity;
      },
      setOpacity(nextOp) {
        if (!isPlayer) return;
        primaryMat.opacity = nextOp;
        trimMat.opacity = Math.min(1, nextOp + 0.12);
        clothMat.opacity = Math.min(1, nextOp + 0.08);
        bladeMat.opacity = Math.min(1, nextOp + 0.35);
      }
    };
  }

  const oppRig = createArmoredDuelist(false);
  const playerRig = createArmoredDuelist(true);

  // World-space blade ribbons, numbered waypoints, progress bead, and endpoint parry ring
  function createArcViz(isPlayer) {
    const grp = new THREE.Group();
    let tube = null;
    let activeCurve = null;
    let lastKey = '';
    const sprites = [];

    const bead = new THREE.Mesh(
      new THREE.SphereGeometry(isPlayer ? 0.055 : 0.095, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    bead.visible = false;
    grp.add(bead);

    const endRing = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.23, 28),
      new THREE.MeshBasicMaterial({
        color: 0xf5cc7a,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthTest: false
      })
    );
    endRing.visible = false;
    grp.add(endRing);
    duelGroup.add(grp);

    function clear() {
      if (tube) {
        tube.geometry.dispose();
        tube.material.dispose();
        grp.remove(tube);
        tube = null;
      }
      activeCurve = null;
      while (sprites.length) {
        const s = sprites.pop();
        s.material.map.dispose();
        s.material.dispose();
        grp.remove(s);
      }
      bead.visible = false;
      endRing.visible = false;
      lastKey = '';
    }

    return {
      update(showArcs, seq, stage, progress, isStrikePhase, timeSec) {
        if (!showArcs || !seq || seq.length === 0 || (stage !== 'DRAWING' && stage !== 'LOCKED')) {
          if (lastKey !== '') clear();
          return;
        }
        const isLock = stage === 'LOCKED';
        const colHex = isPlayer ? (isLock ? '#7dd3fc' : '#4cc9f0') : (isLock ? '#ff4d3d' : '#f5cc7a');
        const key = `${seq.join('')}|${stage}|${isStrikePhase ? 1 : 0}`;

        if (key !== lastKey) {
          clear();
          lastKey = key;
          const pts = seq.map(s => getSegmentDuelPos(s, isPlayer));
          if (pts.length >= 2) {
            activeCurve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.22);
            tube = new THREE.Mesh(
              new THREE.TubeGeometry(activeCurve, Math.max(12, pts.length * 10), isPlayer ? 0.02 : 0.036, 8, false),
              new THREE.MeshBasicMaterial({
                color: new THREE.Color(colHex),
                transparent: true,
                opacity: isStrikePhase ? 0.94 : (isLock ? 0.72 : 0.46)
              })
            );
            grp.add(tube);
          }
          if (!isPlayer) {
            pts.forEach((p, idx) => {
              const sp = createNumSprite(String(idx + 1), idx === pts.length - 1 ? '#f5cc7a' : colHex);
              sp.position.copy(p);
              sp.position.z += 0.14;
              grp.add(sp);
              sprites.push(sp);
            });
          }
        }

        const lastPt = getSegmentDuelPos(seq[seq.length - 1], isPlayer);
        if (!isPlayer) {
          endRing.visible = true;
          endRing.position.copy(lastPt);
          endRing.position.z += 0.12;
          endRing.lookAt(tmpCamWorld);
          const pulse = 1.0 + 0.18 * Math.sin(timeSec * 11);
          endRing.scale.set(pulse, pulse, 1);
        }

        if (isStrikePhase) {
          bead.visible = true;
          if (activeCurve) {
            bead.position.copy(activeCurve.getPoint(THREE.MathUtils.clamp(progress, 0, 1)));
          } else {
            bead.position.copy(lastPt);
          }
        } else {
          bead.visible = false;
        }
      }
    };
  }

  const oppArc = createArcViz(false);
  const playerArc = createArcViz(true);

  // Sparks and shockwave rings (parented to duelGroup so VFX orbit with the fighters)
  const sparks = [];
  const rings = [];
  const sparkGeo = new THREE.SphereGeometry(0.036, 6, 5);

  function spawnBurst(duelPos, colorHex, count = 20, scale = 1.7) {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(
        sparkGeo,
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 })
      );
      m.position.copy(duelPos);
      const v = new THREE.Vector3(
        (Math.random() - 0.5) * 4.8,
        Math.random() * 3.2 + 0.5,
        (Math.random() - 0.5) * 3.2
      );
      duelGroup.add(m);
      sparks.push({ m, v, life: 0.45 + Math.random() * 0.28, maxLife: 0.72 });
    }
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.12, 0.22, 32),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide
      })
    );
    ring.position.copy(duelPos);
    ring.lookAt(tmpCamWorld);
    duelGroup.add(ring);
    rings.push({ m: ring, life: 0.38, maxLife: 0.38, scale });
  }

  function updateRig(rig, f, orbitOmegaDeg, dt, timeSec) {
    // 1. Body posture strictly tracks the 400ms moveTrans (zero instant snapping)
    let pose;
    if (f.moveTrans) {
      const pFrom = getStancePoseParams(f.moveTrans.from, rig.isPlayer);
      const pTo = getStancePoseParams(f.moveTrans.to, rig.isPlayer);
      const t = easeInOutQuad(f.moveTrans.elapsedMs / Math.max(1, f.moveTrans.durMs));
      pose = {
        dx: THREE.MathUtils.lerp(pFrom.dx, pTo.dx, t),
        dz: THREE.MathUtils.lerp(pFrom.dz, pTo.dz, t),
        pelY: THREE.MathUtils.lerp(pFrom.pelY, pTo.pelY, t),
        tiltX: THREE.MathUtils.lerp(pFrom.tiltX, pTo.tiltX, t),
        tiltZ: THREE.MathUtils.lerp(pFrom.tiltZ, pTo.tiltZ, t)
      };
    } else {
      pose = getStancePoseParams(f.stance, rig.isPlayer);
    }

    // Subtle pivoting footwork when orbiting OR stepping through a 400ms stance move
    const isStepping = f.moveTrans !== null;
    const isPivoting = isStepping || (Math.abs(orbitOmegaDeg) > 0.5 && (f.stance === '1' || f.stance === '2' || f.stance === '4' || f.stage === 'LOCKED'));
    const pivotAmp = isStepping ? 0.9 : (isPivoting ? Math.min(1, Math.abs(orbitOmegaDeg) / 20) : 0);
    const stepSin = Math.sin(orbitStepPhase + (rig.isPlayer ? 0 : Math.PI));
    const bob = isPivoting ? Math.abs(stepSin) * 0.028 * pivotAmp : 0;
    const breath = Math.sin(timeSec * 2.1 + (rig.isPlayer ? 0 : 1.5)) * 0.018;

    const bodyFollow = f.moveTrans ? Math.min(1, dt * 28) : Math.min(1, dt * 16);
    rig.curPos.x = THREE.MathUtils.lerp(rig.curPos.x, rig.baseX + pose.dx, bodyFollow);
    rig.curPos.z = THREE.MathUtils.lerp(rig.curPos.z, rig.baseZ + pose.dz, bodyFollow);
    rig.curPelvisY = THREE.MathUtils.lerp(rig.curPelvisY, pose.pelY + breath + bob, bodyFollow);
    rig.curTiltX = THREE.MathUtils.lerp(rig.curTiltX, pose.tiltX, bodyFollow);
    rig.curTiltZ = THREE.MathUtils.lerp(rig.curTiltZ, pose.tiltZ, bodyFollow);

    rig.root.position.set(rig.curPos.x, 0, rig.curPos.z);
    rig.pelvis.position.y = rig.curPelvisY;
    rig.torso.rotation.set(rig.curTiltX, 0, rig.curTiltZ);

    const squat = (0.94 - rig.curPelvisY) * 2.7;
    const lStep = isPivoting ? stepSin * 0.19 * pivotAmp : 0;
    const rStep = isPivoting ? -stepSin * 0.19 * pivotAmp : 0;
    rig.leftLeg.hip.rotation.x = -squat * 0.65 + lStep;
    rig.leftLeg.knee.rotation.x = Math.max(0, squat * 1.05 + Math.abs(lStep) * 0.55);
    rig.rightLeg.hip.rotation.x = -squat * 0.50 + rStep;
    rig.rightLeg.knee.rotation.x = Math.max(0, squat * 0.85 + Math.abs(rStep) * 0.55);

    rig.capeSegs.forEach((sg, i) => {
      sg.rotation.x = (rig.isPlayer ? 0.12 : -0.14) + Math.sin(timeSec * 3.4 - i * 0.9) * (0.08 + i * 0.04);
      sg.rotation.z = Math.sin(timeSec * 2.2 + i) * 0.05 - rig.curTiltZ * 0.4 - (orbitOmegaDeg / 45) * 0.08;
    });

    // Midpoint stance flip visual cue on armor trim
    const moveCue = f.moveFlipCue > 0 ? f.moveFlipCue / 0.22 : 0;
    rig.trimMat.emissive.setHex(moveCue > 0 ? 0xf5cc7a : 0x000000);
    rig.trimMat.emissiveIntensity = moveCue * 0.72;
    rig.flash(f.hitFlash > 0 ? 0xe63946 : 0x000000, f.hitFlash > 0 ? 0.95 : 0.0);

    // 2. Blade target strictly respects 200ms drawTrans (raise / draw / lower) & sequential strike phase
    const drawCue = f.drawFlipCue > 0 ? f.drawFlipCue / 0.16 : 0;
    if (f.stage === 'LOCKED' && f.activeAttack && f.activeAttack.phase === 'strike') {
      const seq = f.activeAttack.seq;
      const prog = THREE.MathUtils.clamp(1 - f.lockTimer / Math.max(0.01, f.activeAttack.stats.speed), 0, 1);
      if (seq.length === 1) {
        tmpTargetPos.copy(getSegmentDuelPos(seq[0], rig.isPlayer));
      } else {
        const curve = new THREE.CatmullRomCurve3(seq.map(s => getSegmentDuelPos(s, rig.isPlayer)), false, 'centripetal', 0.22);
        tmpTargetPos.copy(curve.getPoint(prog));
      }
      rig.bladeMat.emissiveIntensity = 0.88;
      rig.edgeMat.opacity = 0.96;
    } else if (f.drawTrans) {
      const dtObj = f.drawTrans;
      const t = easeInOutQuad(dtObj.elapsedMs / Math.max(1, dtObj.durMs));
      tmpFromPos.copy(getSegmentDuelPos(dtObj.from, rig.isPlayer));
      tmpToPos.copy(getSegmentDuelPos(dtObj.to, rig.isPlayer));
      tmpTargetPos.copy(tmpFromPos).lerp(tmpToPos, t);

      const guardActive = f.swordGuard !== null;
      rig.bladeMat.emissiveIntensity = (guardActive ? 0.44 : 0.14) + drawCue * 0.48;
      rig.edgeMat.opacity = (guardActive ? 0.68 : 0.24) + drawCue * 0.28;
    } else if (f.swordGuard !== null) {
      tmpTargetPos.copy(getSegmentDuelPos(f.swordGuard, rig.isPlayer));
      rig.bladeMat.emissiveIntensity = 0.48 + drawCue * 0.42;
      rig.edgeMat.opacity = 0.72 + drawCue * 0.22;
    } else {
      tmpTargetPos.copy(getSegmentDuelPos(null, rig.isPlayer));
      rig.bladeMat.emissiveIntensity = 0.05;
      rig.edgeMat.opacity = 0.14;
    }

    const tipScale = 1.0 + drawCue * 0.65;
    rig.tipMarker.scale.set(tipScale, tipScale, tipScale);

    if (!rig.isPlayer) lastOppTargetX = tmpTargetPos.x;

    // Tight tracking so visual blade matches 200ms midpoint timings and X-Check stays OK
    const bladeFollow = f.drawTrans || (f.stage === 'LOCKED' && f.activeAttack?.phase === 'strike')
      ? Math.min(1, dt * 36)
      : Math.min(1, dt * 20);
    rig.curTipDuel.lerp(tmpTargetPos, bladeFollow);

    tmpHandPos.set(
      rig.curPos.x + (rig.isPlayer ? 0.28 : 0.34),
      rig.curPelvisY + 0.34,
      rig.curPos.z + (rig.isPlayer ? -0.18 : 0.24)
    );
    rig.weaponGroup.position.copy(tmpHandPos);
    tmpDir.copy(rig.curTipDuel).sub(tmpHandPos);
    if (tmpDir.lengthSq() > 0.0001) {
      tmpDir.normalize();
      rig.weaponGroup.quaternion.setFromUnitVectors(UP_AXIS, tmpDir);
    }
  }

  function render(state, cfg, dt, timeSec) {
    // Flicker braziers
    brazierFlames.forEach(bf => {
      const sc = 0.88 + Math.sin(timeSec * 9.5 + bf.phase) * 0.14 + Math.cos(timeSec * 15 + bf.phase) * 0.07;
      bf.sp.scale.set(0.9 * sc, 1.25 * sc, 1);
    });
    brazierLights.forEach(bl => {
      bl.pl.intensity = 2.0 + Math.sin(timeSec * 11 + bl.phase) * 0.38;
    });

    // Drift embers
    const ep = emberGeo.attributes.position.array;
    for (let i = 0; i < EMBER_COUNT; i++) {
      ep[i * 3 + 1] += dt * (0.28 + (i % 5) * 0.06);
      ep[i * 3] += Math.sin(timeSec + i) * dt * 0.14;
      if (ep[i * 3 + 1] > 4.4) ep[i * 3 + 1] = 0.1;
    }
    emberGeo.attributes.position.needsUpdate = true;

    // Advance common-center orbit rig and refresh camera world vectors
    duelGroup.rotation.y = state.orbitAngle;
    lastOrbitDeg = ((state.orbitAngle * 180) / Math.PI) % 360;
    const anyMove = state.player.moveTrans !== null || state.opponent.moveTrans !== null;
    orbitStepPhase += dt * (Math.abs(state.orbitOmegaDeg) * 0.24 + (anyMove ? 6.2 : 0.01));

    // Camera shake & FOV kick in duelGroup local frame
    camera.position.set(BASE_CAM_POS.x, BASE_CAM_POS.y, BASE_CAM_POS.z);
    if (shake > 0.002) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      shake *= 0.84;
    } else {
      shake = 0;
    }
    if (fovKick > 0.05) {
      camera.fov = baseFov - fovKick;
      camera.updateProjectionMatrix();
      fovKick *= 0.85;
    } else if (camera.fov !== baseFov) {
      camera.fov = baseFov;
      camera.updateProjectionMatrix();
    }

    duelGroup.updateMatrixWorld(true);
    tmpLookWorld.set(BASE_CAM_LOOK.x, BASE_CAM_LOOK.y, BASE_CAM_LOOK.z);
    duelGroup.localToWorld(tmpLookWorld);
    camera.lookAt(tmpLookWorld);
    camera.getWorldPosition(tmpCamWorld);

    updateOppRing(state.opponent, state.player.stance);
    updateRig(oppRig, state.opponent, state.orbitOmegaDeg, dt, timeSec);
    updateRig(playerRig, state.player, state.orbitOmegaDeg, dt, timeSec);

    const oAtk = state.opponent.activeAttack;
    const oSeq = state.opponent.stage === 'LOCKED' && oAtk ? oAtk.seq : state.opponent.buffer;
    const oStrike = state.opponent.stage === 'LOCKED' && oAtk?.phase === 'strike';
    const oProg = oStrike ? 1 - state.opponent.lockTimer / Math.max(0.01, oAtk.stats.speed) : 0;
    oppArc.update(cfg.showArcs, oSeq, state.opponent.stage, oProg, oStrike, timeSec);

    const pAtk = state.player.activeAttack;
    const pSeq = state.player.stage === 'LOCKED' && pAtk ? pAtk.seq : state.player.buffer;
    const pStrike = state.player.stage === 'LOCKED' && pAtk?.phase === 'strike';
    const pProg = pStrike ? 1 - state.player.lockTimer / Math.max(0.01, pAtk.stats.speed) : 0;
    playerArc.update(cfg.showArcs, pSeq, state.player.stage, pProg, pStrike, timeSec);

    // Update sparks & shockwave rings
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        s.m.material.dispose();
        duelGroup.remove(s.m);
        sparks.splice(i, 1);
        continue;
      }
      s.m.position.addScaledVector(s.v, dt);
      s.v.y -= 9.5 * dt;
      if (s.m.position.y < 0.03) {
        s.m.position.y = 0.03;
        s.v.y *= -0.4;
      }
      s.m.material.opacity = s.life / s.maxLife;
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        r.m.geometry.dispose();
        r.m.material.dispose();
        duelGroup.remove(r.m);
        rings.splice(i, 1);
        continue;
      }
      const sc = 1 + (1 - r.life / r.maxLife) * r.scale;
      r.m.scale.set(sc, sc, 1);
      r.m.material.opacity = r.life / r.maxLife;
    }

    renderer.render(scene, camera);
  }

  function getTelemetry() {
    duelGroup.updateMatrixWorld(true);
    oppRig.tipMarker.getWorldPosition(tmpTipDuel);
    duelGroup.worldToLocal(tmpTipDuel);
    return {
      targetX: lastOppTargetX,
      tipX: tmpTipDuel.x,
      orbitDeg: lastOrbitDeg
    };
  }

  updateViewport();
  window.addEventListener('resize', updateViewport);

  return {
    render,
    setPlayerOpacity(op) {
      playerRig.setOpacity(op);
    },
    addImpulse(nextShake = 0, nextFov = 0) {
      shake = Math.max(shake, nextShake);
      fovKick = Math.max(fovKick, nextFov);
    },
    spawnClashBurst(colorHex, count, scale) {
      spawnBurst(new THREE.Vector3(-0.34, 1.38, -0.32), colorHex, count, scale);
    },
    spawnHitBurst(isPlayerTarget, colorHex, count, scale) {
      const pos = isPlayerTarget
        ? new THREE.Vector3(PLY_BASE_X + 0.1, 1.32, PLY_BASE_Z - 0.35)
        : new THREE.Vector3(OPP_BASE_X, 1.32, OPP_BASE_Z + 0.35);
      spawnBurst(pos, colorHex, count, scale);
    },
    resetVfx() {
      shake = 0;
      fovKick = 0;
      orbitStepPhase = 0;
      while (sparks.length) {
        const s = sparks.pop();
        s.m.material.dispose();
        duelGroup.remove(s.m);
      }
      while (rings.length) {
        const r = rings.pop();
        r.m.geometry.dispose();
        r.m.material.dispose();
        duelGroup.remove(r.m);
      }
    },
    getTelemetry,
    destroy() {
      window.removeEventListener('resize', updateViewport);
    }
  };
}
