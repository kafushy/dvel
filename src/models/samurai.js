// DVEL Fighter Model: "Samurai" — Japanese Samurai with Curved Katana
// Three.js r128 global THREE.* ONLY. Zero external assets, zero side effects on import.
// Canonical facing: local +Z forward, cape/haori on local -Z, feet strictly at y = 0.0, armless.

export const MODEL_META = { id: 'samurai', label: 'Samurai' };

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
  const bodyMats = []; // Managed by setOpacity(); visorMat/edgeMat/tipMat stay independent
  let disposed = false;

  const trackGeo = (g) => { geometries.push(g); return g; };
  const trackTex = (t) => { textures.push(t); return t; };
  const trackMat = (m, opacityManaged = true) => {
    materials.push(m);
    if (opacityManaged) bodyMats.push(m);
    return m;
  };

  // --- Distinct Role Palettes (mirror-match readability) ---
  const palette = isPlayer ? {
    armorHex: 0x26354c,       // dark blued-steel
    armorDarkHex: 0x1a2433,   // gunmetal trim
    armorRoughness: 0.34,
    armorMetalness: 0.66,
    lacquerBand: '#2e415c',
    lacquerSeam: '#18212f',
    lacingStr: '#dfd9cc',     // warm ivory lacing
    lacingHex: 0xdfd9cc,
    clothHex: 0x1d4757,       // deep indigo/teal cloth
    clothTrimHex: 0x2f6b7d,
    clothStr: '#1d4757',
    clothPleat: '#122c37',
    clothBorder: '#d2cbb9',
    metalTrimHex: 0xc8d4e0,   // silver/pewter crest & fittings
    tsubaHex: 0x29323e,
    visorHex: 0x7dd3fc,       // crisp cyan eye slits
    edgeHex: 0x9be2ff,
    tipHex: 0xe3f6ff,
    tipEmissive: 0x7dd3fc,
    trailColor: 0x7dd3fc,
    sashCordHex: 0xd9d2c4,
    tsukaCord: '#1f3646',
    samegawa: '#dcd6c8'
  } : {
    armorHex: 0x161419,       // glossy black urushi lacquer
    armorDarkHex: 0x871d22,   // deep crimson lacquer accent
    armorRoughness: 0.17,
    armorMetalness: 0.34,
    lacquerBand: '#241a20',
    lacquerSeam: '#0d0b0f',
    lacingStr: '#c99c47',     // antique brass/gold lacing
    lacingHex: 0xc99c47,
    clothHex: 0x2a181c,       // dark charcoal-crimson cloth
    clothTrimHex: 0x801f24,
    clothStr: '#2a181c',
    clothPleat: '#160c0f',
    clothBorder: '#c99c47',
    metalTrimHex: 0xd1a34b,   // antique brass/gold crest & fittings
    tsubaHex: 0x231d19,
    visorHex: 0xf5cc7a,       // amber eye slits
    edgeHex: 0xf8d288,
    tipHex: 0xfff0c8,
    tipEmissive: 0xf5cc7a,
    trailColor: 0xf5cc7a,
    sashCordHex: 0xb92b2f,
    tsukaCord: '#7a191e',
    samegawa: '#1d181a'
  };

  // --- Procedural Canvas Textures ---
  function createOdoshiTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = palette.lacquerBand;
    ctx.fillRect(0, 0, size, size);

    const rows = 8;
    const rh = size / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      // Subtle lacquer plate gradient
      const g = ctx.createLinearGradient(0, y, 0, y + rh);
      g.addColorStop(0.0, 'rgba(255,255,255,0.09)');
      g.addColorStop(0.65, 'rgba(0,0,0,0.06)');
      g.addColorStop(1.0, 'rgba(0,0,0,0.34)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y, size, rh);

      ctx.fillStyle = palette.lacquerSeam;
      ctx.fillRect(0, y + rh - 3, size, 3);

      // Vertical braided odoshi lacing cords
      const cols = 10;
      const cw = size / cols;
      for (let c = 0; c < cols; c++) {
        const x = c * cw + cw * 0.32;
        ctx.fillStyle = palette.lacingStr;
        ctx.fillRect(x, y + 4, cw * 0.34, rh - 6);
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(x + cw * 0.14, y + 4, 2, rh - 6);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 2;
    return trackTex(tex);
  }

  function createClothTexture(isCape) {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = isCape
      ? (isPlayer ? '#1f4f61' : '#731b20')
      : palette.clothStr;
    ctx.fillRect(0, 0, size, size);

    if (isCape) {
      // Subtle vertical silk sheen + woven lines
      for (let x = 0; x < size; x += 6) {
        ctx.fillStyle = x % 12 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
        ctx.fillRect(x, 0, 3, size);
      }
      // Subtle diamond hem trim band
      ctx.fillStyle = palette.clothBorder;
      ctx.fillRect(0, size - 26, size, 6);
      ctx.fillRect(0, size - 10, size, 3);
      for (let x = 0; x < size; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x + 16, size - 52);
        ctx.lineTo(x + 28, size - 40);
        ctx.lineTo(x + 16, size - 28);
        ctx.lineTo(x + 4, size - 40);
        ctx.closePath();
        ctx.strokeStyle = palette.clothBorder;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      // Side piping
      ctx.fillStyle = palette.clothBorder;
      ctx.fillRect(0, 0, 8, size);
      ctx.fillRect(size - 8, 0, 8, size);
    } else {
      // Pleated hakama cloth folds
      const pleats = 8;
      const pw = size / pleats;
      for (let p = 0; p < pleats; p++) {
        const x = p * pw;
        const g = ctx.createLinearGradient(x, 0, x + pw, 0);
        g.addColorStop(0.0, palette.clothPleat);
        g.addColorStop(0.28, palette.clothStr);
        g.addColorStop(0.76, 'rgba(255,255,255,0.06)');
        g.addColorStop(1.0, palette.clothPleat);
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, pw, size);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = isCape ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.anisotropy = 2;
    return trackTex(tex);
  }

  function createHamonTexture() {
    const w = 128;
    const h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    // Steel spine -> mirror bevel -> bright tempered hamon along +Z edge (u near 1)
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0.0, '#6e7782');
    grad.addColorStop(0.42, '#9ca6b3');
    grad.addColorStop(0.56, '#b8c3d0');
    grad.addColorStop(0.74, '#cfd8e2');
    grad.addColorStop(1.0, '#f3f7fb');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle folded steel hada grain lines along blade length
    for (let x = 2; x < w * 0.72; x += 3) {
      ctx.fillStyle = x % 6 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(20,26,34,0.05)';
      ctx.fillRect(x, 0, 1.5, h);
    }

    // Wavy tempered hamon line along cutting bevel
    ctx.beginPath();
    ctx.moveTo(w, 0);
    ctx.lineTo(w, h);
    for (let y = h; y >= 0; y -= 8) {
      const wave = w * 0.74 + Math.sin(y * 0.085) * 6.5 + Math.cos(y * 0.21) * 3.0;
      ctx.lineTo(wave, y);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(248, 252, 255, 0.56)';
    ctx.fill();

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    return trackTex(tex);
  }

  function createTsukaTexture() {
    const w = 128;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = palette.samegawa;
    ctx.fillRect(0, 0, w, h);

    // Fine pebble texture hinting rayskin
    ctx.fillStyle = isPlayer ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.10)';
    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 8) {
        ctx.beginPath();
        ctx.arc(x + ((y / 8) % 2) * 4, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Alternating hineri-maki diamond braid wrap
    ctx.strokeStyle = palette.tsukaCord;
    ctx.lineWidth = 10;
    const step = 28;
    for (let y = -step; y <= h + step; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + step);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(w, y);
      ctx.lineTo(0, y + step);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return trackTex(tex);
  }

  const odoshiTex = createOdoshiTexture();
  const hakamaTex = createClothTexture(false);
  const capeTex = createClothTexture(true);
  const hamonTex = createHamonTexture();
  const tsukaTex = createTsukaTexture();

  // --- Shared Materials ---
  const armorMat = trackMat(new THREE.MeshStandardMaterial({
    color: palette.armorHex,
    roughness: palette.armorRoughness,
    metalness: palette.armorMetalness
  }));
  const armorAccentMat = trackMat(new THREE.MeshStandardMaterial({
    color: palette.armorDarkHex,
    roughness: Math.min(0.45, palette.armorRoughness + 0.06),
    metalness: isPlayer ? 0.56 : 0.26
  }));
  const lacedArmorMat = trackMat(new THREE.MeshStandardMaterial({
    map: odoshiTex,
    roughness: palette.armorRoughness + 0.14,
    metalness: isPlayer ? 0.42 : 0.20
  }));
  const clothMat = trackMat(new THREE.MeshStandardMaterial({
    map: hakamaTex,
    roughness: 0.88,
    metalness: 0.02
  }));
  const sashMat = trackMat(new THREE.MeshStandardMaterial({
    color: palette.clothTrimHex,
    roughness: 0.82,
    metalness: 0.04
  }));
  const cordMat = trackMat(new THREE.MeshStandardMaterial({
    color: palette.lacingHex,
    roughness: 0.62,
    metalness: isPlayer ? 0.12 : 0.42
  }));
  const trimMetalMat = trackMat(new THREE.MeshStandardMaterial({
    color: palette.metalTrimHex,
    roughness: 0.25,
    metalness: 0.84
  }));
  const darkInnerMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x121318,
    roughness: 0.86,
    metalness: 0.06
  }));
  const capeMat = trackMat(new THREE.MeshStandardMaterial({
    map: capeTex,
    roughness: 0.78,
    metalness: 0.04,
    side: THREE.DoubleSide
  }));
  const tsukaMat = trackMat(new THREE.MeshStandardMaterial({
    map: tsukaTex,
    roughness: 0.76,
    metalness: 0.06
  }));
  const tsubaMat = trackMat(new THREE.MeshStandardMaterial({
    color: palette.tsubaHex,
    roughness: 0.34,
    metalness: 0.76
  }));

  // Blade steel (depthWrite stays TRUE even when player alpha < 1!)
  const bladeMat = trackMat(new THREE.MeshStandardMaterial({
    map: hamonTex,
    color: 0xffffff,
    roughness: 0.18,
    metalness: 0.90
  }));

  // Independent mats (NOT affected by setOpacity)
  const visorMat = trackMat(new THREE.MeshStandardMaterial({
    color: palette.visorHex,
    emissive: new THREE.Color(palette.visorHex),
    emissiveIntensity: 1.05,
    roughness: 0.2,
    metalness: 0.1
  }), false);

  const edgeMat = trackMat(new THREE.MeshBasicMaterial({
    color: palette.edgeHex,
    transparent: true,
    opacity: 0.30,
    depthWrite: false,
    side: THREE.DoubleSide
  }), false);

  const tipMat = trackMat(new THREE.MeshStandardMaterial({
    color: palette.tipHex,
    emissive: new THREE.Color(palette.tipEmissive),
    emissiveIntensity: 0.90,
    roughness: 0.25,
    metalness: 0.1
  }), false);

  // Small shadow helper
  const enableShadow = (mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  // --- Root & Exact Rig Hierarchy ---
  const root = new THREE.Group();
  root.name = `fighter-samurai-${role}`;

  // Hips @ (0, 0.94, 0)
  const hips = new THREE.Group();
  hips.name = 'hips';
  hips.position.set(0, 0.94, 0);
  root.add(hips);

  // Torso @ (0, 0.07, 0) inside hips -> world y = 1.01
  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.set(0, 0.07, 0);
  hips.add(torso);

  // Head @ (0, 0.69, 0) inside torso -> world y = 1.70
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.69, 0);
  torso.add(head);

  // --- Legs (strictly x = ±0.17, hip y = 0.90, knee y = 0.44, sandal soles strictly y = 0.0) ---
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

    // Wide pleated hakama thigh
    const thighGeo = trackGeo(new THREE.CylinderGeometry(0.132, 0.148, 0.47, 10));
    const thigh = enableShadow(new THREE.Mesh(thighGeo, clothMat));
    thigh.scale.set(1.06, 1.0, 1.12);
    thigh.position.set(0, -0.22, 0);
    hip.add(thigh);

    // Subtle knee tie gather (kyahan strap)
    const kneeWrapGeo = trackGeo(new THREE.CylinderGeometry(0.088, 0.095, 0.09, 10));
    const kneeWrap = enableShadow(new THREE.Mesh(kneeWrapGeo, darkInnerMat));
    kneeWrap.position.set(0, -0.02, 0);
    knee.add(kneeWrap);

    // Lower shin cloth core
    const calfGeo = trackGeo(new THREE.CylinderGeometry(0.084, 0.068, 0.36, 10));
    const calf = enableShadow(new THREE.Mesh(calfGeo, darkInnerMat));
    calf.position.set(0, -0.21, -0.008);
    knee.add(calf);

    // Armored suneate shin splint facing +Z
    const suneateGeo = trackGeo(new THREE.CylinderGeometry(
      0.092, 0.076, 0.33, 8, 1, false, -Math.PI * 0.42, Math.PI * 0.84
    ));
    const suneate = enableShadow(new THREE.Mesh(suneateGeo, armorMat));
    suneate.position.set(0, -0.21, 0.008);
    knee.add(suneate);

    // Two laced ties securing suneate
    const tieGeo = trackGeo(new THREE.TorusGeometry(0.082, 0.009, 6, 12));
    tieGeo.rotateX(Math.PI / 2);
    const tieTop = new THREE.Mesh(tieGeo, cordMat);
    tieTop.position.set(0, -0.13, 0.004);
    tieTop.scale.set(1.0, 1.0, 1.08);
    knee.add(tieTop);
    const tieBot = new THREE.Mesh(tieGeo, cordMat);
    tieBot.position.set(0, -0.30, 0.002);
    tieBot.scale.set(0.86, 1.0, 0.94);
    knee.add(tieBot);

    // Tabi sock & waraji sandal — bottom strictly at local y = -0.44 (world y = 0.000!)
    const soleThick = 0.025;
    const soleGeo = trackGeo(new THREE.BoxGeometry(0.118, soleThick, 0.25));
    const sole = enableShadow(new THREE.Mesh(soleGeo, cordMat));
    sole.position.set(0, -0.44 + soleThick * 0.5, 0.052);
    knee.add(sole);

    // Foot upper (dark tabi) resting on sole
    const footGeo = trackGeo(new THREE.BoxGeometry(0.104, 0.058, 0.22));
    const foot = enableShadow(new THREE.Mesh(footGeo, darkInnerMat));
    foot.position.set(0, -0.44 + soleThick + 0.029, 0.044);
    knee.add(foot);

    // Toe strap accent facing +Z
    const strapGeo = trackGeo(new THREE.BoxGeometry(0.114, 0.016, 0.024));
    const strap = new THREE.Mesh(strapGeo, sashMat);
    strap.position.set(0, -0.44 + soleThick + 0.052, 0.095);
    knee.add(strap);

    return { hip, knee };
  }

  const leftLeg = buildLeg('left');
  const rightLeg = buildLeg('right');

  // --- Pelvis, Obi Sash & Segmented Kusazuri Skirt (inside hips @ y=0.94) ---
  const pelvisGeo = trackGeo(new THREE.CylinderGeometry(0.215, 0.228, 0.16, 12));
  const pelvis = enableShadow(new THREE.Mesh(pelvisGeo, clothMat));
  pelvis.scale.set(1.16, 1.0, 0.84);
  pelvis.position.set(0, 0.03, 0);
  hips.add(pelvis);

  const obiGeo = trackGeo(new THREE.CylinderGeometry(0.232, 0.238, 0.105, 14));
  const obi = enableShadow(new THREE.Mesh(obiGeo, sashMat));
  obi.scale.set(1.16, 1.0, 0.86);
  obi.position.set(0, 0.065, 0);
  hips.add(obi);

  // Front waist sash knot accent (+Z)
  const knotGeo = trackGeo(new THREE.BoxGeometry(0.088, 0.056, 0.038));
  const frontKnot = enableShadow(new THREE.Mesh(knotGeo, cordMat));
  frontKnot.position.set(0, 0.055, 0.205);
  hips.add(frontKnot);

  // Segmented Kusazuri (4 trapezoidal laced skirt panels around waist)
  const tassetFBGeo = trackGeo(new THREE.BoxGeometry(0.29, 0.30, 0.026));
  const tassetSideGeo = trackGeo(new THREE.BoxGeometry(0.026, 0.28, 0.26));

  const frontTasset = enableShadow(new THREE.Mesh(tassetFBGeo, lacedArmorMat));
  frontTasset.position.set(0, -0.09, 0.205);
  frontTasset.rotation.x = -0.22;
  hips.add(frontTasset);

  const backTasset = enableShadow(new THREE.Mesh(tassetFBGeo, lacedArmorMat));
  backTasset.position.set(0, -0.09, -0.205);
  backTasset.rotation.x = 0.22;
  hips.add(backTasset);

  const leftTasset = enableShadow(new THREE.Mesh(tassetSideGeo, lacedArmorMat));
  leftTasset.position.set(-0.26, -0.085, 0);
  leftTasset.rotation.z = -0.24;
  hips.add(leftTasset);

  const rightTasset = enableShadow(new THREE.Mesh(tassetSideGeo, lacedArmorMat));
  rightTasset.position.set(0.26, -0.085, 0);
  rightTasset.rotation.z = 0.24;
  hips.add(rightTasset);

  // --- Torso: Laced Do Cuirass & Compact Angled Sode (inside torso @ world y = 1.01..1.55) ---
  // Tapered cuirass core
  const doCoreGeo = trackGeo(new THREE.CylinderGeometry(0.275, 0.215, 0.49, 10));
  const doCore = enableShadow(new THREE.Mesh(doCoreGeo, lacedArmorMat));
  doCore.scale.set(1.12, 1.0, 0.78);
  doCore.position.set(0, 0.26, 0);
  torso.add(doCore);

  // Sculpted upper chest breastplate facing +Z
  const chestGeo = trackGeo(new THREE.BoxGeometry(0.46, 0.22, 0.14));
  const chest = enableShadow(new THREE.Mesh(chestGeo, armorMat));
  chest.position.set(0, 0.37, 0.12);
  chest.rotation.x = -0.08;
  torso.add(chest);

  // Upper trim bar on chest (+Z)
  const chestTrimGeo = trackGeo(new THREE.BoxGeometry(0.48, 0.036, 0.156));
  const chestTrim = enableShadow(new THREE.Mesh(chestTrimGeo, armorAccentMat));
  chestTrim.position.set(0, 0.465, 0.11);
  torso.add(chestTrim);

  // Decorative chest cord emblem (+Z facing cue)
  const emblemGeo = trackGeo(new THREE.OctahedronGeometry(0.034, 0));
  const emblem = new THREE.Mesh(emblemGeo, trimMetalMat);
  emblem.position.set(0, 0.38, 0.205);
  emblem.scale.set(1.15, 1.15, 0.45);
  torso.add(emblem);

  // Back plate (-Z)
  const backPlateGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.32, 0.12));
  const backPlate = enableShadow(new THREE.Mesh(backPlateGeo, armorMat));
  backPlate.position.set(0, 0.34, -0.115);
  torso.add(backPlate);

  // Shoulder yoke straps (watagami) reaching world y ≈ 1.55 (local 0.54)
  const strapYokeGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.07, 0.30));
  const leftYoke = enableShadow(new THREE.Mesh(strapYokeGeo, armorAccentMat));
  leftYoke.position.set(-0.19, 0.515, 0);
  torso.add(leftYoke);
  const rightYoke = enableShadow(new THREE.Mesh(strapYokeGeo, armorAccentMat));
  rightYoke.position.set(0.19, 0.515, 0);
  torso.add(rightYoke);

  // Collar / Nodowa throat protection
  const collarGeo = trackGeo(new THREE.CylinderGeometry(0.122, 0.156, 0.095, 10));
  const collar = enableShadow(new THREE.Mesh(collarGeo, armorAccentMat));
  collar.position.set(0, 0.52, 0.01);
  torso.add(collar);

  // Compact angled Sode shoulder plates (snug profile preserves torso lean readability on 2/4/3/5!)
  const sodeMainGeo = trackGeo(new THREE.BoxGeometry(0.036, 0.25, 0.23));
  const sodeCapGeo = trackGeo(new THREE.BoxGeometry(0.056, 0.044, 0.245));
  const sodeTrimGeo = trackGeo(new THREE.BoxGeometry(0.044, 0.022, 0.238));

  [-1, 1].forEach((sign) => {
    const sodeGroup = new THREE.Group();
    sodeGroup.name = sign < 0 ? 'leftSode' : 'rightSode';
    sodeGroup.position.set(0.30 * sign, 0.455, 0);
    // Angled steeply outward-downward so silhouette stays compact & crisp
    sodeGroup.rotation.z = 0.30 * sign;

    const plate = enableShadow(new THREE.Mesh(sodeMainGeo, lacedArmorMat));
    plate.position.set(0.015 * sign, -0.09, 0);
    sodeGroup.add(plate);

    const cap = enableShadow(new THREE.Mesh(sodeCapGeo, armorMat));
    cap.position.set(0.008 * sign, 0.032, 0);
    sodeGroup.add(cap);

    const trim = new THREE.Mesh(sodeTrimGeo, trimMetalMat);
    trim.position.set(0.018 * sign, -0.04, 0);
    sodeGroup.add(trim);

    torso.add(sodeGroup);
  });

  // Subtle decorative shoulder cord tassels (animated gently in update)
  const tasselPivots = [];
  const tasselGeo = trackGeo(new THREE.ConeGeometry(0.018, 0.085, 6));
  [-1, 1].forEach((sign) => {
    const tp = new THREE.Group();
    tp.position.set(0.145 * sign, 0.49, 0.165);
    const tMesh = new THREE.Mesh(tasselGeo, cordMat);
    tMesh.position.y = -0.045;
    tp.add(tMesh);
    torso.add(tp);
    tasselPivots.push(tp);
  });

  // --- Head: Kabuto, Maedate Crest, Shikoro, Menpo & Glowing Eyes (world y = 1.70) ---
  // Dark shadowed head/neck core
  const headCoreGeo = trackGeo(new THREE.SphereGeometry(0.132, 12, 10));
  const headCore = enableShadow(new THREE.Mesh(headCoreGeo, darkInnerMat));
  head.add(headCore);

  // Menpo half-mask (chin/cheek armor facing +Z)
  const menpoGeo = trackGeo(new THREE.CylinderGeometry(
    0.128, 0.104, 0.105, 8, 1, false, -Math.PI * 0.42, Math.PI * 0.84
  ));
  const menpo = enableShadow(new THREE.Mesh(menpoGeo, armorAccentMat));
  menpo.position.set(0, -0.048, 0.025);
  head.add(menpo);

  // Menpo nose ridge / visor lip
  const noseGeo = trackGeo(new THREE.BoxGeometry(0.036, 0.042, 0.042));
  const nose = new THREE.Mesh(noseGeo, armorMat);
  nose.position.set(0, -0.008, 0.132);
  head.add(nose);

  // Glowing stylized eye slits (independent visorMat)
  const eyeGeo = trackGeo(new THREE.BoxGeometry(0.052, 0.017, 0.018));
  const leftEye = new THREE.Mesh(eyeGeo, visorMat);
  leftEye.position.set(-0.046, 0.028, 0.124);
  leftEye.rotation.z = -0.14;
  leftEye.rotation.y = -0.22;
  head.add(leftEye);

  const rightEye = new THREE.Mesh(eyeGeo, visorMat);
  rightEye.position.set(0.046, 0.028, 0.124);
  rightEye.rotation.z = 0.14;
  rightEye.rotation.y = 0.22;
  head.add(rightEye);

  // Kabuto dome (crown world y ≈ 1.70 + 0.178 = 1.878 ≈ 1.88)
  const domeGeo = trackGeo(new THREE.SphereGeometry(0.168, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.60));
  const dome = enableShadow(new THREE.Mesh(domeGeo, armorMat));
  dome.position.set(0, 0.012, -0.006);
  dome.scale.set(1.02, 0.99, 1.06);
  head.add(dome);

  // Top crown tehen-kanamono ring
  const tehenGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.034, 0.022, 10));
  const tehen = new THREE.Mesh(tehenGeo, trimMetalMat);
  tehen.position.set(0, 0.174, -0.008);
  head.add(tehen);

  // Mabizashi front visor brow (+Z)
  const browGeo = trackGeo(new THREE.CylinderGeometry(
    0.185, 0.196, 0.028, 10, 1, false, -Math.PI * 0.34, Math.PI * 0.68
  ));
  const brow = enableShadow(new THREE.Mesh(browGeo, armorMat));
  brow.position.set(0, 0.068, 0.018);
  brow.rotation.x = 0.24;
  head.add(brow);

  // Fukigaeshi turned cheek wings
  const earWingGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.092, 0.072));
  [-1, 1].forEach((sign) => {
    const wing = enableShadow(new THREE.Mesh(earWingGeo, armorAccentMat));
    wing.position.set(0.168 * sign, 0.012, 0.048);
    wing.rotation.y = -0.35 * sign;
    wing.rotation.z = 0.14 * sign;
    head.add(wing);

    const studGeo = trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.028, 8));
    studGeo.rotateZ(Math.PI / 2);
    const stud = new THREE.Mesh(studGeo, trimMetalMat);
    stud.position.set(0.174 * sign, 0.014, 0.052);
    stud.rotation.y = -0.35 * sign;
    head.add(stud);
  });

  // Shikoro flared 3-tier neck guard wrapping back (-Z) & sides (±X), open in +Z
  for (let i = 0; i < 3; i++) {
    const rTop = 0.166 + i * 0.026;
    const rBot = 0.198 + i * 0.030;
    const tierGeo = trackGeo(new THREE.CylinderGeometry(
      rTop, rBot, 0.058, 12, 1, true, Math.PI * 0.34, Math.PI * 1.32
    ));
    const tierMat = i === 1 ? armorAccentMat : lacedArmorMat;
    // Clone material double-sided view safely? Use separate DoubleSide-less thickness via slight cone lip:
    const tier = enableShadow(new THREE.Mesh(tierGeo, tierMat));
    tier.position.set(0, 0.016 - i * 0.048, -0.012 - i * 0.006);
    head.add(tier);
  }
  // Inner dark shadow backing under shikoro so rear never looks hollow
  const innerSkirtGeo = trackGeo(new THREE.CylinderGeometry(
    0.162, 0.252, 0.155, 10, 1, true, Math.PI * 0.35, Math.PI * 1.30
  ));
  const innerSkirtMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x0e0f13,
    roughness: 0.92,
    side: THREE.BackSide
  }));
  const innerSkirt = new THREE.Mesh(innerSkirtGeo, innerSkirtMat);
  innerSkirt.position.set(0, -0.032, -0.016);
  head.add(innerSkirt);

  // Maedate crest (+Z brow mount, peak <= 2.08 <= 2.10 world Y!)
  const crestShape = new THREE.Shape();
  if (isPlayer) {
    // Sleek twin kuwagata horns (height max 0.235 -> world 1.70 + 0.115 + 0.233 = 2.048 <= 2.10)
    crestShape.moveTo(-0.022, 0);
    crestShape.quadraticCurveTo(-0.145, 0.05, -0.175, 0.225);
    crestShape.quadraticCurveTo(-0.125, 0.16, -0.042, 0.055);
    crestShape.lineTo(0, 0.095);
    crestShape.lineTo(0.042, 0.055);
    crestShape.quadraticCurveTo(0.125, 0.16, 0.175, 0.225);
    crestShape.quadraticCurveTo(0.145, 0.05, 0.022, 0);
    crestShape.closePath();
  } else {
    // Bold sweeping brass crescent moon (height max 0.24 -> world 1.70 + 0.115 + 0.238 = 2.053 <= 2.10)
    crestShape.moveTo(-0.018, 0);
    crestShape.quadraticCurveTo(-0.16, 0.018, -0.205, 0.24);
    crestShape.quadraticCurveTo(-0.10, 0.088, 0, 0.068);
    crestShape.quadraticCurveTo(0.10, 0.088, 0.205, 0.24);
    crestShape.quadraticCurveTo(0.16, 0.018, 0.018, 0);
    crestShape.closePath();
  }
  const crestGeo = trackGeo(new THREE.ExtrudeGeometry(crestShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 1
  }));
  crestGeo.translate(0, 0, -0.009);
  const maedate = enableShadow(new THREE.Mesh(crestGeo, trimMetalMat));
  maedate.position.set(0, 0.115, 0.156);
  maedate.rotation.x = 0.12;
  head.add(maedate);

  // Small center boss on brow
  const bossGeo = trackGeo(new THREE.OctahedronGeometry(0.026, 0));
  const boss = new THREE.Mesh(bossGeo, isPlayer ? visorMat : armorAccentMat);
  boss.position.set(0, 0.122, 0.172);
  boss.scale.set(1.0, 1.0, 0.55);
  head.add(boss);

  // --- Trailing Sash / Haori Strip on local -Z (3 segments spaced 0.32 apart) ---
  const capePivot = new THREE.Group();
  capePivot.name = 'capePivot';
  capePivot.position.set(0, 0.50, -0.17);
  torso.add(capePivot);

  // Small mounting cord bar at back
  const mountBarGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.032, 0.032));
  const mountBar = enableShadow(new THREE.Mesh(mountBarGeo, armorAccentMat));
  capePivot.add(mountBar);

  function createClothPanelGeo(topW, botW, height, swallowTail) {
    const hwT = topW * 0.5;
    const hwB = botW * 0.5;
    const notch = swallowTail ? 0.055 : 0;
    const pts = swallowTail
      ? [
        -hwT, 0, 0,       hwT, 0, 0,      hwB, -height, -0.02,
        -hwT, 0, 0,       hwB, -height, -0.02,  0, -height + notch, -0.02,
        -hwT, 0, 0,       0, -height + notch, -0.02, -hwB, -height, -0.02
      ]
      : [
        -hwT, 0, 0,       hwT, 0, 0,      hwB, -height, -0.015,
        -hwT, 0, 0,       hwB, -height, -0.015, -hwB, -height, -0.015
      ];
    const uvArr = swallowTail
      ? [
        0, 1,  1, 1,  1, 0,
        0, 1,  1, 0,  0.5, 0.18,
        0, 1,  0.5, 0.18,  0, 0
      ]
      : [
        0, 1,  1, 1,  1, 0,
        0, 1,  1, 0,  0, 0
      ];
    const g = trackGeo(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    g.computeVertexNormals();
    return g;
  }

  const seg0 = new THREE.Group();
  seg0.name = 'capeSeg0';
  seg0.position.set(0, 0, 0);
  capePivot.add(seg0);
  seg0.add(enableShadow(new THREE.Mesh(createClothPanelGeo(0.24, 0.28, 0.34, false), capeMat)));

  const seg1 = new THREE.Group();
  seg1.name = 'capeSeg1';
  seg1.position.set(0, -0.32, 0);
  seg0.add(seg1);
  seg1.add(enableShadow(new THREE.Mesh(createClothPanelGeo(0.28, 0.32, 0.34, false), capeMat)));

  const seg2 = new THREE.Group();
  seg2.name = 'capeSeg2';
  seg2.position.set(0, -0.32, 0);
  seg1.add(seg2);
  seg2.add(enableShadow(new THREE.Mesh(createClothPanelGeo(0.32, 0.36, 0.30, true), capeMat)));

  // --- Curved Single-Edged Katana (grip 0,0,0 -> blade y=0.16..1.40 -> tip STRICTLY 0,1.40,0) ---
  const weaponPivot = new THREE.Group();
  weaponPivot.name = 'weaponPivot';
  root.add(weaponPivot);

  const weaponHilt = new THREE.Object3D();
  weaponHilt.name = 'weaponHilt';
  weaponHilt.position.set(0, 0, 0);
  weaponPivot.add(weaponHilt);

  // Tsuka hilt (oval cross-section y = -0.15 .. +0.13)
  const hiltGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.017, 0.28, 10));
  const hilt = enableShadow(new THREE.Mesh(hiltGeo, tsukaMat));
  hilt.scale.set(0.76, 1.0, 1.24);
  hilt.position.set(0, -0.01, 0);
  weaponPivot.add(hilt);

  // Kashira pommel strictly at (0, -0.15, 0)
  const kashiraGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.015, 0.024, 10));
  const kashira = new THREE.Mesh(kashiraGeo, trimMetalMat);
  kashira.scale.set(0.78, 1.0, 1.26);
  kashira.position.set(0, -0.15, 0);
  weaponPivot.add(kashira);

  // Fuchi collar right beneath guard
  const fuchiGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.017, 0.024, 10));
  const fuchi = new THREE.Mesh(fuchiGeo, trimMetalMat);
  fuchi.scale.set(0.80, 1.0, 1.28);
  fuchi.position.set(0, 0.125, 0);
  weaponPivot.add(fuchi);

  // Circular tsuba guard strictly at (0, 0.14, 0)
  const tsubaGeo = trackGeo(new THREE.CylinderGeometry(0.056, 0.056, 0.012, 20));
  const tsuba = enableShadow(new THREE.Mesh(tsubaGeo, tsubaMat));
  tsuba.position.set(0, 0.14, 0);
  weaponPivot.add(tsuba);

  const tsubaRimGeo = trackGeo(new THREE.TorusGeometry(0.056, 0.0045, 6, 20));
  tsubaRimGeo.rotateX(Math.PI / 2);
  const tsubaRim = new THREE.Mesh(tsubaRimGeo, trimMetalMat);
  tsubaRim.position.set(0, 0.14, 0);
  weaponPivot.add(tsubaRim);

  // Habaki blade collar (bridges tsuba to base of blade at y = 0.16)
  const habakiGeo = trackGeo(new THREE.BoxGeometry(0.015, 0.026, 0.042));
  const habaki = new THREE.Mesh(habakiGeo, trimMetalMat);
  habaki.position.set(0, 0.158, 0);
  weaponPivot.add(habaki);

  // Procedural shinogi-zukuri curved single-edged katana blade (y = 0.16 .. 1.40, tip EXACTLY 0,1.40,0)
  function createKatanaBladeGeometry() {
    const segs = 20;
    const yStart = 0.16;
    const yEnd = 1.40;
    const bladeLen = yEnd - yStart; // 1.24 exact

    const getProfile = (t) => {
      const y = yStart + bladeLen * t;
      // Classic sori curvature bowing spine toward -Z, returning strictly to 0 at t=0 and t=1
      const sori = -0.064 * Math.sin(Math.PI * t);
      let halfW;
      let halfT;
      if (t < 0.88) {
        const k = t / 0.88;
        halfW = 0.0195 - 0.0045 * k;
        halfT = 0.0062 - 0.0018 * k;
      } else {
        const k = (t - 0.88) / 0.12;
        const taper = Math.pow(Math.max(0, 1 - k), 0.72);
        halfW = 0.015 * taper;
        halfT = 0.0044 * taper;
      }
      const muneZ = t === 1 ? 0 : sori - halfW * 0.88;
      const shinogiZ = t === 1 ? 0 : sori - halfW * 0.12;
      const haZ = t === 1 ? 0 : sori + halfW * 1.12;
      return { y, muneZ, shinogiZ, haZ, halfT };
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

    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const p0 = getProfile(t0);
      const p1 = getProfile(t1);

      if (i < segs - 1) {
        const m0L = [-p0.halfT * 0.55, p0.y, p0.muneZ];
        const m0R = [ p0.halfT * 0.55, p0.y, p0.muneZ];
        const s0L = [-p0.halfT, p0.y, p0.shinogiZ];
        const s0R = [ p0.halfT, p0.y, p0.shinogiZ];
        const h0  = [0, p0.y, p0.haZ];

        const m1L = [-p1.halfT * 0.55, p1.y, p1.muneZ];
        const m1R = [ p1.halfT * 0.55, p1.y, p1.muneZ];
        const s1L = [-p1.halfT, p1.y, p1.shinogiZ];
        const s1R = [ p1.halfT, p1.y, p1.shinogiZ];
        const h1  = [0, p1.y, p1.haZ];

        // Spine flat (-Z)
        pushQuad(m0L, m0R, m1R, m1L, 0.0, 0.10, t0, t1);
        // Right shinogi-ji & bevel (+X)
        pushQuad(m0R, s0R, s1R, m1R, 0.10, 0.52, t0, t1);
        pushQuad(s0R, h0, h1, s1R, 0.52, 1.0, t0, t1);
        // Left shinogi-ji & bevel (-X)
        pushQuad(s0L, m0L, m1L, s1L, 0.52, 0.10, t0, t1);
        pushQuad(h0, s0L, s1L, h1, 1.0, 0.52, t0, t1);
      } else {
        // Kissaki tip terminates STRICTLY at (0, 1.40, 0)
        const tip = [0, 1.40, 0];
        const m0L = [-p0.halfT * 0.55, p0.y, p0.muneZ];
        const m0R = [ p0.halfT * 0.55, p0.y, p0.muneZ];
        const s0L = [-p0.halfT, p0.y, p0.shinogiZ];
        const s0R = [ p0.halfT, p0.y, p0.shinogiZ];
        const h0  = [0, p0.y, p0.haZ];

        pushTri(m0L, m0R, tip, 0.0, 0.10, 0.5, t0, t0, 1.0);
        pushTri(m0R, s0R, tip, 0.10, 0.52, 0.7, t0, t0, 1.0);
        pushTri(s0R, h0, tip, 0.52, 1.0, 1.0, t0, t0, 1.0);
        pushTri(s0L, m0L, tip, 0.52, 0.10, 0.5, t0, t0, 1.0);
        pushTri(h0, s0L, tip, 1.0, 0.52, 1.0, t0, t0, 1.0);
      }
    }

    const g = trackGeo(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  }

  const bladeMesh = enableShadow(new THREE.Mesh(createKatanaBladeGeometry(), bladeMat));
  bladeMesh.name = 'katanaBlade';
  weaponPivot.add(bladeMesh);

  // Glowing cutting-edge strip (independent edgeMat for per-frame glint/charge updates)
  function createBladeEdgeStripGeometry() {
    const segs = 16;
    const yStart = 0.175;
    const yEnd = 1.385;
    const pos = [];
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const y0 = yStart + (yEnd - yStart) * t0;
      const y1 = yStart + (yEnd - yStart) * t1;
      const nt0 = (y0 - 0.16) / 1.24;
      const nt1 = (y1 - 0.16) / 1.24;
      const w0 = nt0 < 0.88 ? (0.0195 - 0.0045 * (nt0 / 0.88)) : 0.015 * Math.pow(Math.max(0, 1 - (nt0 - 0.88) / 0.12), 0.72);
      const w1 = nt1 < 0.88 ? (0.0195 - 0.0045 * (nt1 / 0.88)) : 0.015 * Math.pow(Math.max(0, 1 - (nt1 - 0.88) / 0.12), 0.72);
      const z0 = -0.064 * Math.sin(Math.PI * nt0) + w0 * 1.12;
      const z1 = -0.064 * Math.sin(Math.PI * nt1) + w1 * 1.12;
      const strip = 0.011;

      pos.push(
        0, y0, z0 - strip,  0, y0, z0 + 0.003,  0, y1, z1 + 0.003,
        0, y0, z0 - strip,  0, y1, z1 + 0.003,  0, y1, z1 - strip
      );
    }
    const g = trackGeo(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }

  const bladeEdge = new THREE.Mesh(createBladeEdgeStripGeometry(), edgeMat);
  bladeEdge.name = 'bladeEdge';
  weaponPivot.add(bladeEdge);

  // Weapon tip marker STRICTLY at (0, 1.40, 0) inside weaponPivot
  const tipRadius = isPlayer ? 0.042 : 0.064;
  const weaponTip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(tipRadius, 12, 10)), tipMat);
  weaponTip.name = 'weaponTip';
  weaponTip.position.set(0, 1.40, 0);
  weaponPivot.add(weaponTip);

  // --- setOpacity(alpha): safe toggle <1 <-> 1.0 (bladeMat keeps depthWrite: true) ---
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

  // Apply initial opacity from options
  setOpacity(opacity);

  // --- Ambient secondary motion (cape drape + tassels + eye glow; never fights duel rig poses) ---
  function update(dt, elapsed, motionState) {
    if (disposed) return;
    const t = Number.isFinite(elapsed) ? elapsed : 0;
    const ms = motionState && typeof motionState === 'object' ? motionState : {};
    const speed = Number.isFinite(ms.speed) ? ms.speed : 0;
    const gust = Number.isFinite(ms.wind) ? ms.wind : 1.0;

    // Gentle breeze drape on trailing back strip (skip only if external driver flags control)
    if (!ms.externalCape) {
      const lift = 0.08 + Math.min(0.28, speed * 0.08);
      seg0.rotation.x = lift + Math.sin(t * 2.1) * 0.045 * gust;
      seg1.rotation.x = 0.06 + Math.sin(t * 2.1 - 0.95) * 0.075 * gust;
      seg2.rotation.x = 0.04 + Math.sin(t * 2.1 - 1.85) * 0.11 * gust;
      seg0.rotation.z = Math.sin(t * 1.4) * 0.025 * gust;
      seg1.rotation.z = Math.sin(t * 1.4 - 0.7) * 0.04 * gust;
      seg2.rotation.z = Math.sin(t * 1.4 - 1.4) * 0.055 * gust;
    }

    // Subtle shoulder tassel sway
    for (let i = 0; i < tasselPivots.length; i++) {
      tasselPivots[i].rotation.x = Math.sin(t * 2.4 + i * 0.8) * 0.08 * gust;
      tasselPivots[i].rotation.z = (i === 0 ? -0.06 : 0.06) + Math.cos(t * 1.9 + i) * 0.05 * gust;
    }

    // Calm living eye-slit glow pulse
    visorMat.emissiveIntensity = 0.98 + Math.sin(t * 2.3 + (isPlayer ? 0 : 1.6)) * 0.10;
  }

  // --- Full GPU Resource Disposal ---
  function dispose() {
    if (disposed) return;
    disposed = true;

    for (let i = 0; i < geometries.length; i++) {
      if (geometries[i] && typeof geometries[i].dispose === 'function') {
        geometries[i].dispose();
      }
    }
    for (let i = 0; i < materials.length; i++) {
      if (materials[i] && typeof materials[i].dispose === 'function') {
        materials[i].dispose();
      }
    }
    for (let i = 0; i < textures.length; i++) {
      if (textures[i] && typeof textures[i].dispose === 'function') {
        textures[i].dispose();
      }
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
