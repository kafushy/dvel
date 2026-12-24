// Fighter 1: European Knight (Rayman-style armless, +Z local forward) — Three.js r128 global THREE.*
export const MODEL_META = { id: 'knight', label: 'Knight' };

const PALETTES = {
  player: {
    primary: 0x94a3b8,
    primaryRough: 0.34,
    primaryMetal: 0.72,
    trim: 0x4cc9f0,
    cloth: 0x1e3a8a,
    visor: 0x4cc9f0,
    blade: 0xdbeafe,
    bladeEmissive: 0x0284c7,
    edge: 0x4cc9f0,
    tip: 0x7dd3fc,
    tipRadius: 0.042,
    trailColor: 0x4cc9f0,
    hasHorns: false
  },
  opponent: {
    primary: 0x242029,
    primaryRough: 0.32,
    primaryMetal: 0.65,
    trim: 0xd4a656,
    cloth: 0x8b1e2d,
    visor: 0xff7b3a,
    blade: 0xe2e8f0,
    bladeEmissive: 0x450a0a,
    edge: 0xff7b3a,
    tip: 0xffc86b,
    tipRadius: 0.064,
    trailColor: 0xf5cc7a,
    hasHorns: true
  }
};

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

function applyMatOpacity(mat, alpha, keepDepthWrite) {
  const clamped = Math.min(1, Math.max(0, alpha));
  const nextTrans = clamped < 0.999;
  const nextDepthWrite = keepDepthWrite ? true : !nextTrans;
  if (mat.transparent !== nextTrans || mat.depthWrite !== nextDepthWrite) {
    mat.transparent = nextTrans;
    mat.depthWrite = nextDepthWrite;
    mat.needsUpdate = true;
  }
  mat.opacity = clamped;
}

export function createFighterModel(options = {}) {
  const role = options.role === 'player' ? 'player' : 'opponent';
  const pal = PALETTES[role];
  const initialOp = options.opacity ?? (role === 'player' ? 0.42 : 1.0);
  const castSh = role === 'opponent';

  const geos = [];
  const mats = [];
  const texs = [];
  let disposed = false;

  const trackGeo = g => { geos.push(g); return g; };
  const trackMat = m => { mats.push(m); return m; };
  const trackTex = t => { texs.push(t); return t; };

  const armorBump = trackTex(makeArmorBump());

  const primaryMat = trackMat(new THREE.MeshStandardMaterial({
    color: pal.primary,
    bumpMap: armorBump,
    bumpScale: 0.025,
    roughness: pal.primaryRough,
    metalness: pal.primaryMetal
  }));
  const trimMat = trackMat(new THREE.MeshStandardMaterial({
    color: pal.trim,
    emissive: 0x000000,
    emissiveIntensity: 0.0,
    roughness: 0.28,
    metalness: 0.82
  }));
  const clothMat = trackMat(new THREE.MeshStandardMaterial({
    color: pal.cloth,
    roughness: 0.85,
    metalness: 0.05,
    side: THREE.DoubleSide
  }));
  const visorMat = trackMat(new THREE.MeshBasicMaterial({
    color: pal.visor,
    transparent: role === 'player',
    opacity: role === 'player' ? 0.8 : 1.0
  }));
  const gripMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x261a16,
    roughness: 0.9
  }));
  const bladeMat = trackMat(new THREE.MeshStandardMaterial({
    color: pal.blade,
    emissive: pal.bladeEmissive,
    emissiveIntensity: 0.15,
    metalness: 0.9,
    roughness: 0.16
  }));
  const edgeMat = trackMat(new THREE.MeshBasicMaterial({
    color: pal.edge,
    transparent: true,
    opacity: 0.4
  }));
  const tipMat = trackMat(new THREE.MeshBasicMaterial({
    color: pal.tip
  }));

  const root = new THREE.Group();

  // Pelvis / Hips @ y = 0.94
  const hips = new THREE.Group();
  hips.position.set(0, 0.94, 0);
  hips.add(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.24, 0.14, 10)), trimMat));
  const tassetGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.28, 0.26));
  [-0.18, 0.18].forEach(tx => {
    const tasset = new THREE.Mesh(tassetGeo, primaryMat);
    tasset.position.set(tx, -0.14, 0);
    tasset.rotation.z = tx < 0 ? 0.12 : -0.12;
    tasset.castShadow = castSh;
    hips.add(tasset);
  });
  root.add(hips);

  // Torso @ y = 0.07 inside hips (world rest y = 1.01..1.55, facing +Z)
  const torso = new THREE.Group();
  torso.position.set(0, 0.07, 0);
  const cuirass = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.19, 0.54, 10)), primaryMat);
  cuirass.position.y = 0.27;
  cuirass.scale.set(1.12, 1.0, 0.78);
  cuirass.castShadow = castSh;
  torso.add(cuirass);

  const ridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.48, 0.22)), trimMat);
  ridge.position.set(0, 0.28, 0.10);
  torso.add(ridge);

  const gorget = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.18, 0.036, 8, 16)), trimMat);
  gorget.rotation.x = Math.PI / 2;
  gorget.position.y = 0.54;
  torso.add(gorget);

  const pdGeo = trackGeo(new THREE.SphereGeometry(0.16, 12, 10));
  const ptGeo = trackGeo(new THREE.TorusGeometry(0.145, 0.018, 6, 14));
  [-0.31, 0.31].forEach(px => {
    const pd = new THREE.Mesh(pdGeo, primaryMat);
    pd.position.set(px, 0.47, 0);
    pd.scale.set(1.15, 0.85, 1.08);
    pd.castShadow = castSh;
    torso.add(pd);
    const pt = new THREE.Mesh(ptGeo, trimMat);
    pt.position.set(px, 0.45, 0);
    pt.rotation.y = Math.PI / 2;
    torso.add(pt);
  });

  // Head @ y = 0.69 inside torso (crown ≈ 1.8782, visor facing +Z)
  const head = new THREE.Group();
  head.position.set(0, 0.69, 0);
  const dome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.165, 14, 12)), primaryMat);
  dome.scale.set(0.95, 1.08, 1.06);
  dome.castShadow = castSh;
  head.add(dome);
  const brim = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.20, 0.24, 0.07, 12)), primaryMat);
  brim.position.set(0, -0.06, -0.03);
  head.add(brim);
  const visor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 0.036, 0.07)), visorMat);
  visor.position.set(0, 0.01, 0.15);
  head.add(visor);

  if (pal.hasHorns) {
    const hornGeo = trackGeo(new THREE.ConeGeometry(0.035, 0.26, 6));
    [-0.12, 0.12].forEach(hx => {
      const horn = new THREE.Mesh(hornGeo, trimMat);
      horn.position.set(hx, 0.17, 0.04);
      horn.rotation.z = hx < 0 ? 0.42 : -0.42;
      horn.rotation.x = 0.25;
      head.add(horn);
    });
  }
  torso.add(head);

  // Cape mounted on local back (-Z = -0.17); hangs downward (-Y), positive rotation.x swings backward (-Z)
  const capePivot = new THREE.Group();
  capePivot.position.set(0, 0.50, -0.17);
  const capeSegs = [];
  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.42 + i * 0.06, 0.34)), clothMat);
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
  hips.add(torso);

  // Legs: hip @ y=0.90, knee @ y=-0.46 (world 0.44), boot box height 0.09 @ y=-0.395 -> sole = 0.000
  const thighGeo = trackGeo(new THREE.CylinderGeometry(0.088, 0.074, 0.46, 8));
  const kneeCapGeo = trackGeo(new THREE.SphereGeometry(0.082, 8, 8));
  const shinGeo = trackGeo(new THREE.CylinderGeometry(0.072, 0.056, 0.42, 8));
  const bootGeo = trackGeo(new THREE.BoxGeometry(0.13, 0.09, 0.25));

  function makeLeg(sx) {
    const hip = new THREE.Group();
    hip.position.set(sx, 0.90, 0);
    const thigh = new THREE.Mesh(thighGeo, primaryMat);
    thigh.position.y = -0.23;
    thigh.castShadow = castSh;
    hip.add(thigh);
    const knee = new THREE.Group();
    knee.position.set(0, -0.46, 0);
    knee.add(new THREE.Mesh(kneeCapGeo, trimMat));
    const shin = new THREE.Mesh(shinGeo, primaryMat);
    shin.position.y = -0.21;
    shin.castShadow = castSh;
    knee.add(shin);
    const boot = new THREE.Mesh(bootGeo, primaryMat);
    // Toe points forward toward local +Z; bottom strictly at 0.90 - 0.46 - 0.395 - 0.045 = 0.000
    boot.position.set(0, -0.395, 0.05);
    boot.castShadow = castSh;
    knee.add(boot);
    hip.add(knee);
    root.add(hip);
    return { hip, knee };
  }
  const leftLeg = makeLeg(-0.17);
  const rightLeg = makeLeg(0.17);

  // Detached longsword assembly (Stage Manager mounts weaponPivot as sibling of root in duelGroup)
  const weaponPivot = new THREE.Group();
  const hiltMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.26, 8)), gripMat);
  weaponPivot.add(hiltMesh);
  const weaponHilt = new THREE.Object3D();
  weaponHilt.position.set(0, 0, 0);
  weaponPivot.add(weaponHilt);

  const pommel = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.042, 0)), trimMat);
  pommel.position.y = -0.15;
  weaponPivot.add(pommel);
  const guard = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.036, 0.06)), trimMat);
  guard.position.y = 0.14;
  weaponPivot.add(guard);

  const bladeCore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.072, 1.24, 0.018)), bladeMat);
  bladeCore.position.y = 0.78;
  bladeCore.castShadow = castSh;
  weaponPivot.add(bladeCore);

  const bladeEdge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.092, 1.18, 0.008)), edgeMat);
  bladeEdge.position.y = 0.78;
  weaponPivot.add(bladeEdge);

  const weaponTip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(pal.tipRadius, 10, 8)), tipMat);
  weaponTip.position.set(0, 1.40, 0);
  weaponPivot.add(weaponTip);

  function setOpacity(alpha) {
    if (disposed) return;
    applyMatOpacity(primaryMat, alpha, false);
    applyMatOpacity(trimMat, alpha + 0.12, false);
    applyMatOpacity(clothMat, alpha + 0.08, false);
    applyMatOpacity(bladeMat, alpha + 0.35, true);
    applyMatOpacity(gripMat, alpha + 0.35, true);
    // visorMat, edgeMat, and weaponTip stay independent per contract
  }

  // Enforce initial opacity cleanly
  setOpacity(initialOp);

  return {
    root,
    anchors: {
      hips,
      torso,
      head,
      leftLeg,
      rightLeg,
      rightArm: null,
      leftArm: null,
      weaponPivot,
      weaponHilt,
      weaponTip,
      bladeEdge,
      cape: {
        pivot: capePivot,
        segs: capeSegs
      }
    },
    weaponMeta: {
      bladeLength: 1.24,
      trailColor: pal.trailColor
    },
    setOpacity,
    update(dt, elapsed, motionState = {}) {
      if (disposed) return;
      const localTiltZ = motionState.tiltZ ?? 0;
      const localOrbitOmega = motionState.orbitOmegaDeg ?? 0;
      for (let i = 0; i < capeSegs.length; i++) {
        // Positive rotation.x on a segment hanging along -Y swings backward toward local -Z (away from legs)
        const baseBackAngle = 0.14 + i * 0.02;
        const flutterAmp = 0.06 + i * 0.03;
        capeSegs[i].rotation.x = baseBackAngle + Math.sin(elapsed * 3.4 - i * 0.9) * flutterAmp;
        capeSegs[i].rotation.z =
          Math.sin(elapsed * 2.2 + i) * 0.05 - localTiltZ * 0.4 - (localOrbitOmega / 45) * 0.08;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      geos.forEach(g => g.dispose());
      mats.forEach(m => m.dispose());
      texs.forEach(t => t.dispose());
    }
  };
}
