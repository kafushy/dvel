// DVEL Fighter Model: "Knight" — Royal European Gothic Plate Knight
// Three.js r128 global THREE.* ONLY. Zero external assets, zero side effects on import.
// Canonical facing: local +Z forward, cape on local -Z, sabaton soles strictly at y = 0.0, armless.

export const MODEL_META = { id: 'knight', label: 'Knight' };

export function createFighterModel(options = {}) {
  const {
    role = 'player',
    opacity = 1.0
  } = options;

  const isPlayer = role !== 'opponent';

  // --- Resource tracking for leak-free mobile disposal ---
  const geometries = [];
  const materials = [];
  const textures = [];
  const bodyMats = []; // Managed by setOpacity(); visorMat/edgeMat/tipMat/jewelMat stay independent
  let disposed = false;

  const trackGeo = (g) => { geometries.push(g); return g; };
  const trackTex = (t) => { textures.push(t); return t; };
  const trackMat = (m, opacityManaged = true) => {
    materials.push(m);
    if (opacityManaged) bodyMats.push(m);
    return m;
  };

  // --- Distinct Royal Palettes ---
  const palette = isPlayer ? {
    plateHex: 0xc8d2de,       // gleaming tempered silver-steel
    plateDarkHex: 0x6f7e90,   // recessed blued-steel lame shadow
    plateRoughness: 0.25,
    plateMetalness: 0.86,
    steelLight: '#dce4ee',
    steelMid: '#aab6c4',
    steelDark: '#697788',
    goldHex: 0xd8b056,        // burnished royal gold trim & coronet
    velvetHex: 0x1a3564,      // deep royal sapphire velvet
    velvetStr: '#1a3564',
    velvetDeep: '#0f203d',
    trimStr: '#dbb45c',
    leatherHex: 0x2d241e,
    plumeHex: 0x224985,
    gripColor: '#1d3254',
    gripWire: '#d8b056',
    visorHex: 0x7dd3fc,       // cyan eye slit & trail
    edgeHex: 0xa4e6ff,
    tipHex: 0xe6f8ff,
    tipEmissive: 0x7dd3fc,
    trailColor: 0x7dd3fc
  } : {
    plateHex: 0x353c48,       // forged obsidian-gunmetal steel (cool neutral, never brown!)
    plateDarkHex: 0x1e222a,   // deep charcoal iron under-plates
    plateRoughness: 0.28,
    plateMetalness: 0.80,
    steelLight: '#626d7f',
    steelMid: '#3a4250',
    steelDark: '#1c2028',
    goldHex: 0xd9a846,        // sovereign antique gold filigree
    velvetHex: 0x7a141f,      // rich royal crimson velvet
    velvetStr: '#7a141f',
    velvetDeep: '#450910',
    trimStr: '#ddb054',
    leatherHex: 0x1e1817,
    plumeHex: 0x8f1824,
    gripColor: '#4e1218',
    gripWire: '#d9a846',
    visorHex: 0xf5cc7a,       // amber eye slit & trail
    edgeHex: 0xfae09c,
    tipHex: 0xfff3cf,
    tipEmissive: 0xf5cc7a,
    trailColor: 0xf5cc7a
  };

  // --- Procedural Canvas Textures (clean forged steel, chainmail, heraldic velvet) ---
  function createSteelPlateTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0.0, palette.steelLight);
    grad.addColorStop(0.5, palette.steelMid);
    grad.addColorStop(1.0, palette.steelDark);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle satin brushed metal grain
    for (let i = 0; i < 420; i++) {
      const y = (i * 19) % size;
      const x = (i * 47) % size;
      const w = 18 + (i % 34);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.045)';
      ctx.fillRect(x, y, w, 1.2);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 2;
    return trackTex(tex);
  }

  function createMailleTexture() {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#181c22';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = isPlayer ? '#5f6b7a' : '#404754';
    ctx.lineWidth = 2.2;

    const r = 6;
    for (let y = 0; y < size + r * 2; y += 9) {
      const off = ((y / 9) | 0) % 2 === 0 ? 0 : 7;
      for (let x = -r; x < size + r * 2; x += 14) {
        ctx.beginPath();
        ctx.arc(x + off, y, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    return trackTex(tex);
  }

  function createRoyalVelvetTexture(isCape) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0.0, palette.velvetDeep);
    grad.addColorStop(0.35, palette.velvetStr);
    grad.addColorStop(1.0, palette.velvetDeep);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle fabric fold shadows
    for (let x = 0; x < size; x += 28) {
      const fg = ctx.createLinearGradient(x, 0, x + 28, 0);
      fg.addColorStop(0.0, 'rgba(0,0,0,0.22)');
      fg.addColorStop(0.45, 'rgba(255,255,255,0.06)');
      fg.addColorStop(1.0, 'rgba(0,0,0,0.20)');
      ctx.fillStyle = fg;
      ctx.fillRect(x, 0, 28, size);
    }

    // Gold border embroidery
    ctx.fillStyle = palette.trimStr;
    ctx.fillRect(0, 0, 10, size);
    ctx.fillRect(size - 10, 0, 10, size);
    ctx.fillRect(0, size - 22, size, 7);
    ctx.fillRect(0, size - 9, size, 3);

    if (isCape) {
      // Diamond royal filigree along lower hem
      ctx.strokeStyle = palette.trimStr;
      ctx.lineWidth = 2.6;
      for (let x = 20; x < size - 20; x += 36) {
        ctx.beginPath();
        ctx.moveTo(x + 18, size - 54);
        ctx.lineTo(x + 30, size - 40);
        ctx.lineTo(x + 18, size - 26);
        ctx.lineTo(x + 6, size - 40);
        ctx.closePath();
        ctx.stroke();
      }
      // Center royal cross/star crest on cape back
      ctx.save();
      ctx.translate(size * 0.5, size * 0.42);
      ctx.fillStyle = palette.trimStr;
      ctx.fillRect(-5, -34, 10, 68);
      ctx.fillRect(-24, -10, 48, 9);
      ctx.beginPath();
      ctx.moveTo(0, -44); ctx.lineTo(10, -28); ctx.lineTo(-10, -28); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, 44); ctx.lineTo(10, 28); ctx.lineTo(-10, 28); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-34, -5.5); ctx.lineTo(-20, -14); ctx.lineTo(-20, 3); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(34, -5.5); ctx.lineTo(20, -14); ctx.lineTo(20, 3); ctx.closePath(); ctx.fill();
      ctx.restore();
    } else {
      // Narrow vertical gold centerpiece on front/rear tabard
      ctx.fillStyle = palette.trimStr;
      ctx.fillRect(size * 0.5 - 8, 22, 16, size - 54);
      ctx.beginPath();
      ctx.moveTo(size * 0.5, 42);
      ctx.lineTo(size * 0.5 + 34, 72);
      ctx.lineTo(size * 0.5, 102);
      ctx.lineTo(size * 0.5 - 34, 72);
      ctx.closePath();
      ctx.strokeStyle = palette.trimStr;
      ctx.lineWidth = 5;
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = 2;
    return trackTex(tex);
  }

  function createGripTexture() {
    const w = 128;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = palette.gripColor;
    ctx.fillRect(0, 0, w, h);

    // Subtle leather cord bands + diagonal metallic wire twist
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = 0; y < h; y += 22) {
      ctx.fillRect(0, y, w, 5);
    }
    ctx.strokeStyle = palette.gripWire;
    ctx.lineWidth = 3.2;
    for (let y = -28; y < h + 28; y += 28) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y + 28); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(w, y); ctx.lineTo(0, y + 28); ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return trackTex(tex);
  }

  function createBladeTexture() {
    const w = 128;
    const h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    // Mirror bevel edges -> subtle shaded center fuller
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0.0, '#f0f6fc');
    grad.addColorStop(0.28, '#c0ccd8');
    grad.addColorStop(0.45, '#8996a6');
    grad.addColorStop(0.50, '#eef4fa');
    grad.addColorStop(0.55, '#8996a6');
    grad.addColorStop(0.72, '#c0ccd8');
    grad.addColorStop(1.0, '#f0f6fc');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Delicate fuller channel along lower 72% of blade
    ctx.fillStyle = 'rgba(42, 52, 66, 0.30)';
    ctx.fillRect(w * 0.43, h * 0.26, w * 0.14, h * 0.72);

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  const steelTex = createSteelPlateTexture();
  const mailleTex = createMailleTexture();
  const capeTex = createRoyalVelvetTexture(true);
  const tabardTex = createRoyalVelvetTexture(false);
  const gripTex = createGripTexture();
  const bladeTex = createBladeTexture();

  // --- Shared Materials ---
  const plateMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: steelTex,
    roughness: palette.plateRoughness,
    metalness: palette.plateMetalness
  }));
  const plateDarkMat = trackMat(new THREE.MeshStandardMaterial({
    color: palette.plateDarkHex,
    roughness: palette.plateRoughness + 0.12,
    metalness: palette.plateMetalness - 0.14
  }));
  const goldMat = trackMat(new THREE.MeshStandardMaterial({
    color: palette.goldHex,
    roughness: 0.22,
    metalness: 0.90
  }));
  const mailleMat = trackMat(new THREE.MeshStandardMaterial({
    map: mailleTex,
    roughness: 0.62,
    metalness: 0.52
  }));
  const leatherMat = trackMat(new THREE.MeshStandardMaterial({
    color: palette.leatherHex,
    roughness: 0.80,
    metalness: 0.08
  }));
  const plumeMat = trackMat(new THREE.MeshStandardMaterial({
    color: palette.plumeHex,
    roughness: 0.74,
    metalness: 0.04,
    side: THREE.DoubleSide
  }));
  const capeMat = trackMat(new THREE.MeshStandardMaterial({
    map: capeTex,
    roughness: 0.82,
    metalness: 0.04,
    side: THREE.DoubleSide
  }));
  const tabardMat = trackMat(new THREE.MeshStandardMaterial({
    map: tabardTex,
    roughness: 0.80,
    metalness: 0.04,
    side: THREE.DoubleSide
  }));
  const gripMat = trackMat(new THREE.MeshStandardMaterial({
    map: gripTex,
    roughness: 0.72,
    metalness: 0.18
  }));
  const darkVoidMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x0b0d12,
    roughness: 0.92,
    metalness: 0.05
  }));

  // Blade steel (depthWrite remains TRUE even when player alpha < 1!)
  const bladeMat = trackMat(new THREE.MeshStandardMaterial({
    map: bladeTex,
    color: 0xffffff,
    roughness: 0.16,
    metalness: 0.92
  }));

  // Independent emissive materials (NOT faded by setOpacity)
  const visorMat = trackMat(new THREE.MeshStandardMaterial({
    color: palette.visorHex,
    emissive: new THREE.Color(palette.visorHex),
    emissiveIntensity: 1.08,
    roughness: 0.18,
    metalness: 0.12
  }), false);

  const edgeMat = trackMat(new THREE.MeshBasicMaterial({
    color: palette.edgeHex,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    side: THREE.DoubleSide
  }), false);

  const tipMat = trackMat(new THREE.MeshStandardMaterial({
    color: palette.tipHex,
    emissive: new THREE.Color(palette.tipEmissive),
    emissiveIntensity: 0.92,
    roughness: 0.22,
    metalness: 0.10
  }), false);

  const enableShadow = (m) => {
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  // --- Root & Exact Rig Hierarchy ---
  const root = new THREE.Group();
  root.name = `fighter-knight-${role}`;

  const hips = new THREE.Group();
  hips.name = 'hips';
  hips.position.set(0, 0.94, 0);
  root.add(hips);

  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.set(0, 0.07, 0); // world y = 1.01
  hips.add(torso);

  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.69, 0); // world y = 1.70
  torso.add(head);

  // --- Legs: Cuisses, Winged Poleyns, Contoured Greaves & Pointed Sabatons (sole y = 0.000) ---
  function buildLeg(side) {
    const sign = side === 'left' ? -1 : 1;
    const hip = new THREE.Group();
    hip.name = `${side}Hip`;
    hip.position.set(0.17 * sign, 0.90, 0);
    root.add(hip);

    const knee = new THREE.Group();
    knee.name = `${side}Knee`;
    knee.position.set(0, -0.46, 0); // world y = 0.44
    hip.add(knee);

    // Maille inner thigh core
    const thighCoreGeo = trackGeo(new THREE.CylinderGeometry(0.102, 0.082, 0.47, 10));
    const thighCore = enableShadow(new THREE.Mesh(thighCoreGeo, mailleMat));
    thighCore.position.set(0, -0.225, 0);
    hip.add(thighCore);

    // Sculpted armor cuisse wrap (tapered outer/front thigh plate)
    const cuisseGeo = trackGeo(new THREE.CylinderGeometry(
      0.118, 0.094, 0.40, 8, 1, false, -Math.PI * 0.48, Math.PI * 0.96
    ));
    const cuisse = enableShadow(new THREE.Mesh(cuisseGeo, plateMat));
    cuisse.position.set(0.006 * sign, -0.22, 0.008);
    cuisse.rotation.y = 0.20 * sign;
    hip.add(cuisse);

    // Raised vertical cuisse ridge facing +Z
    const thighRidgeGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.36, 0.028));
    const thighRidge = new THREE.Mesh(thighRidgeGeo, goldMat);
    thighRidge.position.set(0, -0.22, 0.11);
    hip.add(thighRidge);

    // Gold upper/lower cuisse straps
    const strapRingGeo = trackGeo(new THREE.TorusGeometry(0.096, 0.008, 6, 12));
    strapRingGeo.rotateX(Math.PI / 2);
    const cuisseBand = new THREE.Mesh(strapRingGeo, plateDarkMat);
    cuisseBand.position.set(0, -0.37, 0);
    hip.add(cuisseBand);

    // Knee cop (poleyn) — sculpted domed guard + pointed center diamond + outer fan wing!
    const kneeCoreGeo = trackGeo(new THREE.SphereGeometry(0.088, 10, 8));
    const kneeCore = enableShadow(new THREE.Mesh(kneeCoreGeo, mailleMat));
    kneeCore.position.set(0, -0.01, 0);
    knee.add(kneeCore);

    const poleynShellGeo = trackGeo(new THREE.ConeGeometry(0.082, 0.095, 4));
    poleynShellGeo.rotateX(Math.PI / 2);
    poleynShellGeo.rotateZ(Math.PI / 4);
    const poleyn = enableShadow(new THREE.Mesh(poleynShellGeo, plateMat));
    poleyn.position.set(0, -0.005, 0.086);
    poleyn.scale.set(1.06, 1.24, 0.85);
    knee.add(poleyn);

    // Outer wing fin on poleyn (classic royal Gothic armor detail)
    const wingGeo = trackGeo(new THREE.CylinderGeometry(0.056, 0.044, 0.022, 6));
    wingGeo.rotateZ(Math.PI / 2);
    const wing = enableShadow(new THREE.Mesh(wingGeo, goldMat));
    wing.position.set(0.094 * sign, -0.006, 0.012);
    wing.rotation.y = -0.22 * sign;
    wing.scale.set(1.0, 1.25, 1.38);
    knee.add(wing);

    // Poleyn upper/lower gold rim arcs
    const kRimGeo = trackGeo(new THREE.TorusGeometry(0.082, 0.009, 6, 12, Math.PI));
    const kRimTop = new THREE.Mesh(kRimGeo, goldMat);
    kRimTop.rotation.x = -Math.PI / 2;
    kRimTop.rotation.z = Math.PI;
    kRimTop.position.set(0, 0.044, 0.015);
    knee.add(kRimTop);
    const kRimBot = new THREE.Mesh(kRimGeo, goldMat);
    kRimBot.rotation.x = -Math.PI / 2;
    kRimBot.rotation.z = Math.PI;
    kRimBot.position.set(0, -0.058, 0.015);
    knee.add(kRimBot);

    // Anatomically contoured greave (calf swell tapering cleanly to ankle)
    const greavePts = [
      new THREE.Vector2(0.058, -0.37),
      new THREE.Vector2(0.068, -0.27),
      new THREE.Vector2(0.088, -0.15),
      new THREE.Vector2(0.084, -0.06),
      new THREE.Vector2(0.072, -0.02)
    ];
    const greaveGeo = trackGeo(new THREE.LatheGeometry(greavePts, 10));
    const greave = enableShadow(new THREE.Mesh(greaveGeo, plateMat));
    greave.scale.set(0.95, 1.0, 1.08);
    greave.position.set(0, 0, -0.004);
    knee.add(greave);

    // Sharp front shin ridge on greave (+Z)
    const shinRidgeGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.30, 0.028));
    const shinRidge = new THREE.Mesh(shinRidgeGeo, goldMat);
    shinRidge.position.set(0, -0.21, 0.078);
    shinRidge.rotation.x = -0.08;
    knee.add(shinRidge);

    // Armored Sabaton — sole bottom strictly at local y = -0.44 (world y = 0.000!)
    const soleThick = 0.028;
    const soleGeo = trackGeo(new THREE.BoxGeometry(0.118, soleThick, 0.27));
    const sole = enableShadow(new THREE.Mesh(soleGeo, leatherMat));
    sole.position.set(0, -0.44 + soleThick * 0.5, 0.055);
    knee.add(sole);

    // Main heel/arch steel shell
    const footShellGeo = trackGeo(new THREE.BoxGeometry(0.108, 0.074, 0.175));
    const footShell = enableShadow(new THREE.Mesh(footShellGeo, plateMat));
    footShell.position.set(0, -0.44 + soleThick + 0.036, 0.012);
    knee.add(footShell);

    // Tapered pointed medieval steel toe cap (+Z)
    const toeGeo = trackGeo(new THREE.ConeGeometry(0.072, 0.13, 4));
    toeGeo.rotateX(Math.PI / 2);
    toeGeo.rotateZ(Math.PI / 4);
    const toe = enableShadow(new THREE.Mesh(toeGeo, plateMat));
    toe.scale.set(1.06, 0.68, 1.0);
    toe.position.set(0, -0.44 + soleThick + 0.028, 0.155);
    knee.add(toe);

    // Gold anklet collar & heel spur (-Z)
    const ankleTrimGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.072, 0.026, 10));
    const ankleTrim = new THREE.Mesh(ankleTrimGeo, goldMat);
    ankleTrim.position.set(0, -0.355, 0);
    knee.add(ankleTrim);

    const spurGeo = trackGeo(new THREE.ConeGeometry(0.012, 0.048, 6));
    spurGeo.rotateX(-Math.PI / 2);
    const spur = new THREE.Mesh(spurGeo, goldMat);
    spur.position.set(0, -0.39, -0.095);
    knee.add(spur);

    return { hip, knee };
  }

  const leftLeg = buildLeg('left');
  const rightLeg = buildLeg('right');

  // --- Pelvis, Layered Faulds, Sword Belt, Pentagonal Tassets & Velvet Tabards ---
  const pelvisCoreGeo = trackGeo(new THREE.CylinderGeometry(0.178, 0.198, 0.18, 12));
  const pelvisCore = enableShadow(new THREE.Mesh(pelvisCoreGeo, mailleMat));
  pelvisCore.scale.set(1.16, 1.0, 0.80);
  pelvisCore.position.set(0, 0.01, 0);
  hips.add(pelvisCore);

  // 3 stepped articulated Gothic fauld hoops fanning outward cleanly
  for (let i = 0; i < 3; i++) {
    const rTop = 0.192 + i * 0.018;
    const rBot = 0.214 + i * 0.020;
    const fauldGeo = trackGeo(new THREE.CylinderGeometry(rTop, rBot, 0.058, 12));
    const fauld = enableShadow(new THREE.Mesh(fauldGeo, i === 1 ? plateDarkMat : plateMat));
    fauld.scale.set(1.18, 1.0, 0.80);
    fauld.position.set(0, 0.048 - i * 0.046, 0);
    hips.add(fauld);

    const fTrimGeo = trackGeo(new THREE.TorusGeometry(rBot, 0.006, 6, 16));
    fTrimGeo.rotateX(Math.PI / 2);
    const fTrim = new THREE.Mesh(fTrimGeo, goldMat);
    fTrim.scale.set(1.18, 0.80, 1.0);
    fTrim.position.set(0, 0.021 - i * 0.046, 0);
    hips.add(fTrim);
  }

  // Angled royal leather-and-gold sword belt with front buckle
  const beltGroup = new THREE.Group();
  beltGroup.position.set(0, 0.058, 0);
  beltGroup.rotation.z = -0.055; // subtle knightly angle
  hips.add(beltGroup);

  const beltGeo = trackGeo(new THREE.CylinderGeometry(0.216, 0.222, 0.046, 14));
  const belt = enableShadow(new THREE.Mesh(beltGeo, leatherMat));
  belt.scale.set(1.18, 1.0, 0.83);
  beltGroup.add(belt);

  const buckleGeo = trackGeo(new THREE.BoxGeometry(0.088, 0.064, 0.032));
  const buckle = new THREE.Mesh(buckleGeo, goldMat);
  buckle.position.set(0, 0, 0.188);
  beltGroup.add(buckle);
  const buckleCoreGeo = trackGeo(new THREE.BoxGeometry(0.048, 0.032, 0.036));
  const buckleCore = new THREE.Mesh(buckleCoreGeo, darkVoidMat);
  buckleCore.position.set(0, 0, 0.189);
  beltGroup.add(buckleCore);

  // Sculpted pentagonal tassets (pointed medieval hip plates with gold edge)
  function createTassetGeometry(width, height) {
    const hw = width * 0.5;
    const sh = new THREE.Shape();
    sh.moveTo(-hw, 0);
    sh.lineTo(hw, 0);
    sh.lineTo(hw * 0.92, -height * 0.68);
    sh.lineTo(0, -height);
    sh.lineTo(-hw * 0.92, -height * 0.68);
    sh.closePath();
    const g = trackGeo(new THREE.ExtrudeGeometry(sh, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 1
    }));
    g.translate(0, 0, -0.011);
    return g;
  }

  const frontTassetGeo = createTassetGeometry(0.155, 0.255);
  const sideTassetGeo = createTassetGeometry(0.21, 0.245);

  [-1, 1].forEach((sign) => {
    const fT = enableShadow(new THREE.Mesh(frontTassetGeo, plateMat));
    fT.position.set(0.135 * sign, -0.04, 0.186);
    fT.rotation.x = -0.22;
    fT.rotation.y = 0.24 * sign;
    hips.add(fT);

    const fBoss = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.016, 0)), goldMat);
    fBoss.position.set(0.135 * sign, -0.105, 0.212);
    fBoss.scale.set(1, 1, 0.5);
    hips.add(fBoss);

    const sT = enableShadow(new THREE.Mesh(sideTassetGeo, plateDarkMat));
    sT.position.set(0.258 * sign, -0.036, 0);
    sT.rotation.y = Math.PI / 2;
    sT.rotation.x = -0.26 * sign;
    hips.add(sT);
  });

  // Royal velvet heraldic tabard banner (front & rear between tassets)
  function createTabardGeo(topW, botW, len) {
    const hwT = topW * 0.5;
    const hwB = botW * 0.5;
    const pts = [
      -hwT, 0, 0,  hwT, 0, 0,  hwB, -len, 0.02,
      -hwT, 0, 0,  hwB, -len, 0.02, -hwB, -len, 0.02
    ];
    const uvArr = [0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0];
    const g = trackGeo(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    g.computeVertexNormals();
    return g;
  }

  const frontTabard = enableShadow(new THREE.Mesh(createTabardGeo(0.17, 0.21, 0.44), tabardMat));
  frontTabard.position.set(0, 0.02, 0.198);
  frontTabard.rotation.x = -0.08;
  hips.add(frontTabard);

  const rearTabard = enableShadow(new THREE.Mesh(createTabardGeo(0.18, 0.22, 0.42), tabardMat));
  rearTabard.position.set(0, 0.02, -0.192);
  rearTabard.rotation.y = Math.PI;
  rearTabard.rotation.x = -0.08;
  hips.add(rearTabard);

  // --- Heroic V-Tapered Gothic Cuirass (world y = 1.01..1.55) ---
  const cuirassProfile = [
    new THREE.Vector2(0.168, 0.00),
    new THREE.Vector2(0.160, 0.08), // cinched athletic waist
    new THREE.Vector2(0.198, 0.18), // lower ribcage
    new THREE.Vector2(0.242, 0.30), // expanding sternum
    new THREE.Vector2(0.252, 0.39), // broad hero chest
    new THREE.Vector2(0.232, 0.46), // shoulder slope
    new THREE.Vector2(0.145, 0.51)  // collar base
  ];
  const cuirassGeo = trackGeo(new THREE.LatheGeometry(cuirassProfile, 16));
  const cPos = cuirassGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    let vx = cPos.getX(i);
    const vy = cPos.getY(i);
    let vz = cPos.getZ(i);
    vx *= 1.15; // broad shoulders ~0.58 width
    vz *= 0.78;
    // Sculpt crisp central vertical tapul breastplate keel on +Z
    if (vz > 0.01) {
      const keelSpan = Math.max(0, 1.0 - Math.abs(vx) / 0.16);
      const heightBell = Math.sin(Math.max(0, Math.min(1, (vy - 0.06) / 0.42)) * Math.PI);
      vz += keelSpan * keelSpan * heightBell * 0.058;
    }
    // Slight central spine groove on back (-Z)
    if (vz < -0.01) {
      const spine = Math.max(0, 1.0 - Math.abs(vx) / 0.08);
      vz += spine * 0.014;
    }
    cPos.setXYZ(i, vx, vy, vz);
  }
  cuirassGeo.computeVertexNormals();

  const cuirass = enableShadow(new THREE.Mesh(cuirassGeo, plateMat));
  torso.add(cuirass);

  // Overlapping V-chevron plackart belly plate (+Z)
  const plackartShape = new THREE.Shape();
  plackartShape.moveTo(-0.18, 0.11);
  plackartShape.lineTo(0, 0.25);
  plackartShape.lineTo(0.18, 0.11);
  plackartShape.lineTo(0.155, 0.02);
  plackartShape.lineTo(0, 0.08);
  plackartShape.lineTo(-0.155, 0.02);
  plackartShape.closePath();
  const plackartGeo = trackGeo(new THREE.ExtrudeGeometry(plackartShape, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 1
  }));
  const plackart = enableShadow(new THREE.Mesh(plackartGeo, plateDarkMat));
  plackart.position.set(0, 0.05, 0.155);
  plackart.rotation.x = -0.10;
  torso.add(plackart);

  // Crisp royal gold V-trim edging the plackart peak
  const vTrimGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.020, 0.022));
  [-1, 1].forEach((sign) => {
    const trim = new THREE.Mesh(vTrimGeo, goldMat);
    trim.position.set(0.095 * sign, 0.23, 0.194);
    trim.rotation.z = -0.64 * sign;
    trim.rotation.y = -0.22 * sign;
    torso.add(trim);
  });

  // Subtle royal gold chest cross medallion (+Z facing landmark)
  const crossV = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.135, 0.022)), goldMat);
  crossV.position.set(0, 0.365, 0.228);
  crossV.rotation.x = -0.06;
  torso.add(crossV);
  const crossH = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.092, 0.026, 0.022)), goldMat);
  crossH.position.set(0, 0.382, 0.230);
  crossH.rotation.x = -0.06;
  torso.add(crossH);

  // Flared sculpted royal gorget (neck plate) rising seamlessly to head y = 1.70
  const gorgetGeo = trackGeo(new THREE.CylinderGeometry(0.118, 0.188, 0.12, 12));
  const gorget = enableShadow(new THREE.Mesh(gorgetGeo, plateMat));
  gorget.scale.set(1.06, 1.0, 0.94);
  gorget.position.set(0, 0.515, 0.008);
  torso.add(gorget);

  const gorgetTrimGeo = trackGeo(new THREE.TorusGeometry(0.126, 0.011, 6, 14));
  gorgetTrimGeo.rotateX(Math.PI / 2);
  const gorgetTrim = new THREE.Mesh(gorgetTrimGeo, goldMat);
  gorgetTrim.scale.set(1.06, 0.94, 1.0);
  gorgetTrim.position.set(0, 0.562, 0.008);
  torso.add(gorgetTrim);

  // --- Articulated Layered Plate Pauldrons (NO floating shiny spheres!) ---
  const pauldronDomeGeo = trackGeo(new THREE.SphereGeometry(0.148, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56));
  const pauldronInnerGeo = trackGeo(new THREE.SphereGeometry(0.142, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56));
  const pauldronInnerMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x101318,
    roughness: 0.90,
    side: THREE.BackSide
  }));
  const lameGeo = trackGeo(new THREE.CylinderGeometry(0.132, 0.148, 0.056, 8, 1, false, -Math.PI * 0.42, Math.PI * 0.84));
  const hauteGeo = trackGeo(new THREE.BoxGeometry(0.024, 0.135, 0.175));
  const rimArcGeo = trackGeo(new THREE.TorusGeometry(0.146, 0.010, 6, 12, Math.PI * 1.15));

  [-1, 1].forEach((sign) => {
    const pGroup = new THREE.Group();
    pGroup.name = sign < 0 ? 'leftPauldron' : 'rightPauldron';
    pGroup.position.set(0.285 * sign, 0.452, 0);

    // Arched upper cap hugging the shoulder cleanly (angled outward & down)
    const capWrap = new THREE.Group();
    capWrap.rotation.z = -0.68 * sign;
    capWrap.scale.set(0.96, 0.88, 1.15);
    const dome = enableShadow(new THREE.Mesh(pauldronDomeGeo, plateMat));
    capWrap.add(dome);
    const inner = new THREE.Mesh(pauldronInnerGeo, pauldronInnerMat);
    capWrap.add(inner);

    const goldEdge = new THREE.Mesh(rimArcGeo, goldMat);
    goldEdge.rotation.x = Math.PI / 2;
    goldEdge.rotation.z = -Math.PI * 0.075;
    goldEdge.position.y = -0.018;
    capWrap.add(goldEdge);
    pGroup.add(capWrap);

    // High standing Gothic haute-piece blade-breaker guarding neck
    const haute = enableShadow(new THREE.Mesh(hauteGeo, plateDarkMat));
    haute.position.set(-0.072 * sign, 0.095, -0.01);
    haute.rotation.z = 0.24 * sign;
    pGroup.add(haute);
    const hauteTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.030, 0.018, 0.182)), goldMat);
    hauteTrim.position.set(-0.088 * sign, 0.158, -0.01);
    hauteTrim.rotation.z = 0.24 * sign;
    pGroup.add(hauteTrim);

    // 3 cascading articulated lame plates wrapping outer shoulder
    for (let k = 0; k < 3; k++) {
      const lame = enableShadow(new THREE.Mesh(lameGeo, k === 1 ? plateDarkMat : plateMat));
      lame.position.set((0.056 + k * 0.004) * sign, -0.036 - k * 0.044, 0);
      lame.rotation.y = sign > 0 ? Math.PI / 2 : -Math.PI / 2;
      lame.rotation.x = -0.26 * sign;
      lame.scale.set(0.96 - k * 0.06, 1.0, 0.72);
      pGroup.add(lame);
    }

    // Rear gold cape clasp medallion anchoring the cloak visually
    const clasp = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.028, 0.028, 0.022, 10)), goldMat);
    clasp.rotation.x = Math.PI / 2;
    clasp.position.set(-0.105 * sign, 0.048, -0.152);
    pGroup.add(clasp);

    torso.add(pGroup);
  });

  // --- Head: Regal Closed Armet Helmet, Coronet Crown & Sweeping Plume (peak <= 2.05 <= 2.10) ---
  const neckShadow = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.095, 0.115, 0.12, 10)), darkVoidMat);
  neckShadow.position.set(0, -0.09, 0);
  head.add(neckShadow);

  // Armet skull dome with central comb crest
  const skullGeo = trackGeo(new THREE.SphereGeometry(0.156, 14, 10));
  const skull = enableShadow(new THREE.Mesh(skullGeo, plateMat));
  skull.scale.set(0.94, 1.12, 1.08);
  skull.position.set(0, 0.015, -0.008);
  head.add(skull);

  // Raised central helmet comb running front-to-back (classic knightly silhouette)
  const combShape = new THREE.Shape();
  combShape.moveTo(-0.145, 0.01);
  combShape.quadraticCurveTo(-0.08, 0.18, 0.0, 0.195);
  combShape.quadraticCurveTo(0.09, 0.18, 0.125, 0.09);
  combShape.lineTo(0.0, 0.12);
  combShape.closePath();
  const combGeo = trackGeo(new THREE.ExtrudeGeometry(combShape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 1
  }));
  combGeo.translate(0, 0, -0.012);
  combGeo.rotateY(Math.PI / 2);
  const comb = enableShadow(new THREE.Mesh(combGeo, goldMat));
  comb.position.set(0, 0.01, -0.012);
  head.add(comb);

  // Angled pointed visor / bevor wedge facing +Z (replaces round helmet face!)
  const visorGeo = trackGeo(new THREE.CylinderGeometry(0.132, 0.104, 0.145, 6, 1, false, -Math.PI * 0.45, Math.PI * 0.90));
  const visor = enableShadow(new THREE.Mesh(visorGeo, plateMat));
  visor.position.set(0, -0.036, 0.048);
  visor.rotation.x = 0.08;
  visor.scale.set(1.02, 1.0, 1.16);
  head.add(visor);

  // Sharp forward nasal / visor ridge
  const snoutGeo = trackGeo(new THREE.ConeGeometry(0.068, 0.14, 4));
  snoutGeo.rotateX(Math.PI / 2);
  snoutGeo.rotateZ(Math.PI / 4);
  const snout = enableShadow(new THREE.Mesh(snoutGeo, plateMat));
  snout.scale.set(1.30, 0.85, 0.92);
  snout.position.set(0, -0.028, 0.168);
  head.add(snout);

  // Deep recessed glowing eye-slit + gold brow band framing it
  const slitBacking = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.185, 0.034, 0.040)), darkVoidMat);
  slitBacking.position.set(0, 0.034, 0.142);
  head.add(slitBacking);

  const eyeSlit = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.168, 0.016, 0.018)), visorMat);
  eyeSlit.position.set(0, 0.034, 0.158);
  head.add(eyeSlit);

  const browRidgeGeo = trackGeo(new THREE.CylinderGeometry(0.152, 0.158, 0.024, 10, 1, false, -Math.PI * 0.42, Math.PI * 0.84));
  const browRidge = new THREE.Mesh(browRidgeGeo, goldMat);
  browRidge.position.set(0, 0.062, 0.022);
  browRidge.rotation.x = 0.18;
  head.add(browRidge);

  // Gold lower chin trim lip
  const chinTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.024, 0.095, 0.020)), goldMat);
  chinTrim.position.set(0, -0.052, 0.188);
  chinTrim.rotation.x = -0.22;
  head.add(chinTrim);

  // Rear flared neck skirt on helmet (-Z)
  const napeGeo = trackGeo(new THREE.CylinderGeometry(0.142, 0.182, 0.095, 10, 1, false, Math.PI * 0.42, Math.PI * 1.16));
  const nape = enableShadow(new THREE.Mesh(napeGeo, plateDarkMat));
  nape.position.set(0, -0.072, -0.016);
  head.add(nape);

  // Regal faceted Gold Coronet Crown hugging helmet temple!
  const crownBandGeo = trackGeo(new THREE.TorusGeometry(0.154, 0.014, 6, 18));
  crownBandGeo.rotateX(Math.PI / 2);
  const crownBand = new THREE.Mesh(crownBandGeo, goldMat);
  crownBand.scale.set(0.95, 1.08, 1.0);
  crownBand.position.set(0, 0.092, -0.004);
  head.add(crownBand);

  const fleuronGeo = trackGeo(new THREE.ConeGeometry(0.020, 0.068, 4));
  const crownAngles = [-1.15, -0.58, 0.0, 0.58, 1.15, Math.PI - 0.65, Math.PI + 0.65];
  for (let i = 0; i < crownAngles.length; i++) {
    const a = crownAngles[i];
    const isCenter = i === 2;
    const spike = new THREE.Mesh(fleuronGeo, goldMat);
    spike.position.set(Math.sin(a) * 0.146, 0.125 + (isCenter ? 0.012 : 0), Math.cos(a) * 0.166 - 0.004);
    spike.scale.set(isCenter ? 1.25 : 0.92, isCenter ? 1.22 : 0.88, 0.72);
    spike.rotation.y = a;
    spike.rotation.x = 0.12 * Math.cos(a);
    spike.rotation.z = -0.12 * Math.sin(a);
    head.add(spike);
  }

  // Sweeping sculpted Royal Plume (top world y ≈ 1.70 + 0.34 = 2.04 <= 2.10!)
  const plumeShape = new THREE.Shape();
  plumeShape.moveTo(0.02, 0.00);
  plumeShape.quadraticCurveTo(0.08, 0.15, -0.04, 0.185);
  plumeShape.quadraticCurveTo(-0.20, 0.19, -0.32, -0.06);
  plumeShape.quadraticCurveTo(-0.24, -0.01, -0.16, -0.11);
  plumeShape.quadraticCurveTo(-0.12, 0.04, 0.00, 0.07);
  plumeShape.closePath();

  const plumeGeo = trackGeo(new THREE.ExtrudeGeometry(plumeShape, {
    depth: 0.036,
    bevelEnabled: true,
    bevelThickness: 0.010,
    bevelSize: 0.008,
    bevelSegments: 2
  }));
  plumeGeo.translate(0, 0, -0.018);
  plumeGeo.rotateY(Math.PI / 2); // Align plume profile along YZ plane trailing -Z!
  const plumeMesh = enableShadow(new THREE.Mesh(plumeGeo, plumeMat));
  plumeMesh.position.set(0, 0.155, -0.04);
  head.add(plumeMesh);

  // Subtle plume socket finial
  const finial = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.030, 0.036, 8)), goldMat);
  finial.position.set(0, 0.165, -0.032);
  head.add(finial);

  // --- Royal Velvet Cape on local -Z (3 segments spaced 0.32 apart) ---
  const capePivot = new THREE.Group();
  capePivot.name = 'capePivot';
  capePivot.position.set(0, 0.50, -0.17);
  torso.add(capePivot);

  function createCapePanelGeo(topW, botW, height, flared) {
    const hwT = topW * 0.5;
    const hwB = botW * 0.5;
    const curveZ = -0.018;
    const pts = flared
      ? [
        -hwT, 0, 0,  hwT, 0, 0,  hwB, -height, curveZ,
        -hwT, 0, 0,  hwB, -height, curveZ,  0, -height - 0.045, curveZ - 0.008,
        -hwT, 0, 0,  0, -height - 0.045, curveZ - 0.008, -hwB, -height, curveZ
      ]
      : [
        -hwT, 0, 0,  hwT, 0, 0,  hwB, -height, curveZ,
        -hwT, 0, 0,  hwB, -height, curveZ, -hwB, -height, curveZ
      ];
    const uvArr = flared
      ? [
        0, 1, 1, 1, 1, 0.08,
        0, 1, 1, 0.08, 0.5, 0.0,
        0, 1, 0.5, 0.0, 0, 0.08
      ]
      : [
        0, 1, 1, 1, 1, 0,
        0, 1, 1, 0, 0, 0
      ];
    const g = trackGeo(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    g.computeVertexNormals();
    return g;
  }

  // Mantle shoulder bar draping across upper back
  const mantleBar = enableShadow(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.042, 0.048)), goldMat));
  capePivot.add(mantleBar);

  const seg0 = new THREE.Group();
  seg0.name = 'capeSeg0';
  capePivot.add(seg0);
  seg0.add(enableShadow(new THREE.Mesh(createCapePanelGeo(0.42, 0.48, 0.34, false), capeMat)));

  const seg1 = new THREE.Group();
  seg1.name = 'capeSeg1';
  seg1.position.set(0, -0.32, 0);
  seg0.add(seg1);
  seg1.add(enableShadow(new THREE.Mesh(createCapePanelGeo(0.48, 0.56, 0.34, false), capeMat)));

  const seg2 = new THREE.Group();
  seg2.name = 'capeSeg2';
  seg2.position.set(0, -0.32, 0);
  seg1.add(seg2);
  seg2.add(enableShadow(new THREE.Mesh(createCapePanelGeo(0.56, 0.64, 0.28, true), capeMat)));

  // --- Royal Longsword (grip 0,0,0 -> blade y=0.16..1.40 -> tip STRICTLY 0,1.40,0) ---
  const weaponPivot = new THREE.Group();
  weaponPivot.name = 'weaponPivot';
  root.add(weaponPivot);

  const weaponHilt = new THREE.Object3D();
  weaponHilt.name = 'weaponHilt';
  weaponPivot.add(weaponHilt);

  // Fluted leather-and-wire grip
  const hilt = enableShadow(new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.017, 0.019, 0.26, 10)), gripMat));
  hilt.scale.set(0.84, 1.0, 1.18);
  hilt.position.set(0, -0.005, 0);
  weaponPivot.add(hilt);

  // Royal faceted wheel pommel at (0, -0.15, 0) with inset jewel
  const pommelGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.026, 8));
  pommelGeo.rotateZ(Math.PI / 2);
  const pommel = enableShadow(new THREE.Mesh(pommelGeo, goldMat));
  pommel.position.set(0, -0.15, 0);
  weaponPivot.add(pommel);

  const jewelGeo = trackGeo(new THREE.OctahedronGeometry(0.018, 0));
  const jewel = new THREE.Mesh(jewelGeo, tipMat);
  jewel.position.set(0, -0.15, 0);
  jewel.scale.set(0.95, 1.0, 1.0);
  weaponPivot.add(jewel);

  // Sculpted flared royal cruciform crossguard strictly centered at (0, 0.14, 0)
  const ecusson = enableShadow(new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.062, 0.072)), goldMat));
  ecusson.position.set(0, 0.145, 0);
  weaponPivot.add(ecusson);

  const quillonGeo = trackGeo(new THREE.CylinderGeometry(0.010, 0.022, 0.145, 6));
  quillonGeo.rotateX(Math.PI / 2);
  [-1, 1].forEach((sign) => {
    const q = enableShadow(new THREE.Mesh(quillonGeo, goldMat));
    q.position.set(0, 0.148, 0.095 * sign);
    q.rotation.x = -0.16 * sign; // sweep gracefully up toward blade
    weaponPivot.add(q);

    const tipBall = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.020, 0)), goldMat);
    tipBall.position.set(0, 0.160, 0.168 * sign);
    weaponPivot.add(tipBall);
  });

  // Straight diamond-cross-section longsword blade (y = 0.16..1.40, tip EXACTLY 0,1.40,0)
  function createLongswordBladeGeometry() {
    const segs = 12;
    const yStart = 0.16;
    const yEnd = 1.40;
    const bladeLen = yEnd - yStart; // 1.24 exact

    const getDim = (t) => {
      if (t < 0.84) {
        const k = t / 0.84;
        return {
          y: yStart + bladeLen * t,
          halfW: 0.036 - 0.010 * k,
          halfT: 0.012 - 0.0032 * k
        };
      }
      const k = (t - 0.84) / 0.16;
      const taper = Math.pow(Math.max(0, 1 - k), 0.85);
      return {
        y: yStart + bladeLen * t,
        halfW: 0.026 * taper,
        halfT: 0.0088 * taper
      };
    };

    const pos = [];
    const uv = [];
    const pushQuad = (a, b, c, d, ua, ub, va, vb) => {
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      uv.push(ua, va, ub, va, ub, vb);
      pos.push(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
      uv.push(ua, va, ub, vb, ua, vb);
    };
    const pushTri = (a, b, c, ua, ub, uc, va, vb, vc) => {
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      uv.push(ua, va, ub, vb, uc, vc);
    };

    // CCW outward winding: F(+Z), R(+X), B(-Z), L(-X)
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const p0 = getDim(t0);
      const p1 = getDim(t1);

      const F0 = [0, p0.y, p0.halfW];
      const R0 = [p0.halfT, p0.y, 0];
      const B0 = [0, p0.y, -p0.halfW];
      const L0 = [-p0.halfT, p0.y, 0];

      if (i < segs - 1) {
        const F1 = [0, p1.y, p1.halfW];
        const R1 = [p1.halfT, p1.y, 0];
        const B1 = [0, p1.y, -p1.halfW];
        const L1 = [-p1.halfT, p1.y, 0];

        pushQuad(F0, R0, R1, F1, 1.0, 0.5, t0, t1);
        pushQuad(R0, B0, B1, R1, 0.5, 0.0, t0, t1);
        pushQuad(B0, L0, L1, B1, 0.0, 0.5, t0, t1);
        pushQuad(L0, F0, F1, L1, 0.5, 1.0, t0, t1);
      } else {
        const tip = [0, 1.40, 0];
        pushTri(F0, R0, tip, 1.0, 0.5, 0.5, t0, t0, 1.0);
        pushTri(R0, B0, tip, 0.5, 0.0, 0.5, t0, t0, 1.0);
        pushTri(B0, L0, tip, 0.0, 0.5, 0.5, t0, t0, 1.0);
        pushTri(L0, F0, tip, 0.5, 1.0, 0.5, t0, t0, 1.0);
      }
    }

    const g = trackGeo(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  }

  const bladeMesh = enableShadow(new THREE.Mesh(createLongswordBladeGeometry(), bladeMat));
  bladeMesh.name = 'longswordBlade';
  weaponPivot.add(bladeMesh);

  // Subtle glowing dual-edge ribbon along +/-Z cutting edges
  const edgeStripGeo = trackGeo(new THREE.PlaneGeometry(0.012, 1.20));
  edgeStripGeo.rotateY(Math.PI / 2);
  const bladeEdge = new THREE.Mesh(edgeStripGeo, edgeMat);
  bladeEdge.name = 'bladeEdge';
  bladeEdge.position.set(0, 0.77, 0.028);
  weaponPivot.add(bladeEdge);

  const tipRadius = isPlayer ? 0.042 : 0.064;
  const weaponTip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(tipRadius, 12, 10)), tipMat);
  weaponTip.name = 'weaponTip';
  weaponTip.position.set(0, 1.40, 0);
  weaponPivot.add(weaponTip);

  // --- setOpacity(alpha): clean toggle <1 <-> 1.0 (bladeMat preserves depthWrite: true) ---
  let lastTranslucent = null;
  function setOpacity(alpha) {
    if (disposed) return;
    const a = Math.max(0, Math.min(1, Number.isFinite(alpha) ? alpha : 1));
    const isTranslucent = a < 0.999;
    const modeChanged = lastTranslucent !== isTranslucent;

    for (let i = 0; i < bodyMats.length; i++) {
      const m = bodyMats[i];
      m.transparent = isTranslucent;
      m.opacity = a;
      m.depthWrite = (m === bladeMat) ? true : !isTranslucent;
      if (modeChanged) m.needsUpdate = true;
    }
    lastTranslucent = isTranslucent;
  }

  setOpacity(opacity);

  // --- Ambient secondary motion (cape drape + gentle plume & visor glow pulse) ---
  function update(dt, elapsed, motionState) {
    if (disposed) return;
    const t = Number.isFinite(elapsed) ? elapsed : 0;
    const ms = motionState && typeof motionState === 'object' ? motionState : {};
    const speed = Number.isFinite(ms.speed) ? ms.speed : 0;
    const gust = Number.isFinite(ms.wind) ? ms.wind : 1.0;

    if (!ms.externalCape) {
      const lift = 0.09 + Math.min(0.28, speed * 0.08);
      seg0.rotation.x = lift + Math.sin(t * 2.0) * 0.04 * gust;
      seg1.rotation.x = 0.06 + Math.sin(t * 2.0 - 0.9) * 0.07 * gust;
      seg2.rotation.x = 0.04 + Math.sin(t * 2.0 - 1.8) * 0.10 * gust;
      seg0.rotation.z = Math.sin(t * 1.35) * 0.025 * gust;
      seg1.rotation.z = Math.sin(t * 1.35 - 0.7) * 0.04 * gust;
      seg2.rotation.z = Math.sin(t * 1.35 - 1.4) * 0.055 * gust;
    }

    // Subtle regal plume bounce
    plumeMesh.rotation.z = Math.sin(t * 2.4 + (isPlayer ? 0 : 1.2)) * 0.035 * gust;

    // Steady glowing visor pulse
    visorMat.emissiveIntensity = 1.02 + Math.sin(t * 2.2 + (isPlayer ? 0 : 1.5)) * 0.09;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;

    for (let i = 0; i < geometries.length; i++) {
      if (geometries[i] && typeof geometries[i].dispose === 'function') geometries[i].dispose();
    }
    for (let i = 0; i < materials.length; i++) {
      if (materials[i] && typeof materials[i].dispose === 'function') materials[i].dispose();
    }
    for (let i = 0; i < textures.length; i++) {
      if (textures[i] && typeof textures[i].dispose === 'function') textures[i].dispose();
    }

    geometries.length = 0;
    materials.length = 0;
    textures.length = 0;
    bodyMats.length = 0;
  }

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
        segs: [seg0, seg1, seg2]
      }
    },
    weaponMeta: {
      bladeLength: 1.24,
      trailColor: palette.trailColor
    },
    setOpacity,
    update,
    dispose
  };
}
