// DVEL Arena: "Vista" — Sunlit Open Grassy Plains & Valley
// Three.js r128 global THREE.* ONLY. Zero external assets, zero side effects on import.
// Fixes: (1) MeshBasicMaterial-only PMREM envScene (no r128 RGBE whiteout);
//        (2) Corrected terrainGeo CCW winding so normals face +Y.

export const ARENA_META = { id: 'vista', label: 'Vista' };

export function createArena(params = {}) {
  const {
    renderer = null,
    duelRadius = 1.85,
    cameraOrbitRadius = 3.88
  } = params;

  const s = duelRadius / 1.85;
  const clearRadius = Math.max(4.6, cameraOrbitRadius + 0.72); // >= 4.6 at default 3.88

  // --- Resource tracking for leak-free mobile disposal ---
  const geometries = [];
  const materials = [];
  const textures = [];
  const renderTargets = [];
  let disposed = false;

  const trackGeo = (g) => { geometries.push(g); return g; };
  const trackMat = (m) => { materials.push(m); return m; };
  const trackTex = (t) => { textures.push(t); return t; };
  const trackRT = (rt) => { renderTargets.push(rt); return rt; };

  const isSRGB = !!(renderer && renderer.outputEncoding === THREE.sRGBEncoding);
  const setupColorTex = (tex) => {
    if (isSRGB) tex.encoding = THREE.sRGBEncoding;
    return trackTex(tex);
  };

  // --- Seeded PRNG (deterministic art direction across loads) ---
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rng = mulberry32(0x56495354); // "VIST"

  function hash2(ix, iz) {
    let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
    n = (n ^ (n >>> 13)) | 0;
    n = Math.imul(n, 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  function smoothstep(edge0, edge1, x) {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  }

  function lerp(a, b, t) { return a + (b - a) * t; }

  function fbmAngle(ang) {
    return (
      Math.sin(ang * 3 + 0.7) * 0.42 +
      Math.sin(ang * 7 - 1.3) * 0.28 +
      Math.cos(ang * 13 + 2.1) * 0.18 +
      Math.sin(ang * 23 + 0.4) * 0.12
    );
  }

  function valleyNoise(x, z) {
    return (
      Math.sin(x * 0.14 + 0.5) * Math.cos(z * 0.13 - 0.3) * 0.55 +
      Math.sin(x * 0.29 - z * 0.22 + 1.1) * 0.28 +
      Math.cos(x * 0.52 + z * 0.47 - 0.8) * 0.17
    );
  }

  // --- Root groups ---
  const group = new THREE.Group();
  group.name = 'arena-vista';

  const lights = new THREE.Group();
  lights.name = 'vista-lights';

  // --- Sun key direction (distance ~11.51m: fits near=1, far=20 cleanly) ---
  const sunPos = new THREE.Vector3(-5.8, 8.6, 5.0);
  const sunDir = sunPos.clone().normalize();

  // --- Winding River Spine (water edge strictly r >= 6.85 > 5.5) ---
  const riverControlPts = [
    new THREE.Vector3(-34, 0, -16.5),
    new THREE.Vector3(-21, 0, -12.0),
    new THREE.Vector3(-10.5, 0, -8.8),
    new THREE.Vector3(-2.4, 0, -8.6),
    new THREE.Vector3(5.6, 0, -8.5),
    new THREE.Vector3(14.5, 0, -10.8),
    new THREE.Vector3(24.5, 0, -15.2),
    new THREE.Vector3(36, 0, -18.5)
  ];
  const riverCurve = new THREE.CatmullRomCurve3(riverControlPts, false, 'centripetal', 0.5);
  const riverSamples = riverCurve.getPoints(96);
  const riverHalfWidth = 1.65;

  function distToRiverSq(x, z) {
    let minSq = Infinity;
    for (let i = 0; i < riverSamples.length; i++) {
      const p = riverSamples[i];
      const dx = x - p.x;
      const dz = z - p.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < minSq) minSq = dSq;
    }
    return minSq;
  }

  // --- Terrain Heightfield (strictly y = 0.0 inside r <= 4.75) ---
  const flatZoneR = Math.max(4.75, clearRadius + 0.15);

  function getTerrainHeight(x, z) {
    const r = Math.hypot(x, z);
    if (r <= flatZoneR) return 0.0;

    const hillMask = smoothstep(flatZoneR, 14.5, r);
    const n = valleyNoise(x, z);
    let y = hillMask * (0.28 + Math.max(-0.18, n * 1.15));

    const foothillMask = smoothstep(10.5, 21.0, r);
    const ang = Math.atan2(z, x);
    const ridgeWave = 0.62 + 0.38 * Math.sin(ang * 5.0 + 1.2) + 0.18 * Math.cos(ang * 9.0 - 0.6);
    y += foothillMask * (1.85 + ridgeWave * 1.95);

    const apronMask = smoothstep(20.0, 44.0, r);
    y += apronMask * (3.2 + Math.max(0, Math.sin(ang * 6.0 - 0.8)) * 2.4);

    const rDist = Math.sqrt(distToRiverSq(x, z));
    if (rDist < riverHalfWidth + 1.5) {
      const trough = 1.0 - smoothstep(riverHalfWidth * 0.45, riverHalfWidth + 1.15, rDist);
      const bankFlatten = 1.0 - smoothstep(riverHalfWidth + 0.5, riverHalfWidth + 2.4, rDist);
      y = lerp(y, Math.min(y, 0.25), bankFlatten * 0.65);
      y = lerp(y, -0.34, trough);
    }

    return y;
  }

  // --- Procedural Canvas Textures ---
  function createGrassTexture() {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    // Lighter balanced sunlit meadow base (multiplied by vertex colors)
    ctx.fillStyle = '#7ea34d';
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 160; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = 18 + rng() * 52;
      const dark = rng() > 0.48;
      const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
      g.addColorStop(0, dark ? 'rgba(84, 118, 48, 0.22)' : 'rgba(148, 178, 86, 0.20)');
      g.addColorStop(1, 'rgba(126, 163, 77, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.lineCap = 'round';
    for (let i = 0; i < 2400; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 5 + rng() * 11;
      const tilt = (rng() - 0.5) * 0.9;
      const tone = rng();
      if (tone < 0.35) ctx.strokeStyle = 'rgba(78, 108, 44, 0.42)';
      else if (tone < 0.72) ctx.strokeStyle = 'rgba(116, 152, 64, 0.38)';
      else ctx.strokeStyle = 'rgba(164, 192, 96, 0.30)';
      ctx.lineWidth = 1.1 + rng() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.sin(tilt) * len, y - Math.cos(tilt) * len);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 1);
    tex.anisotropy = 4;
    return setupColorTex(tex);
  }

  function createDuelPathTexture() {
    const size = 1024;
    const half = size * 0.5;
    const worldSpan = 6.4 * s;
    const pxPerM = size / worldSpan;

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    const img = ctx.createImageData(size, size);
    const data = img.data;

    const rInnerBase = 1.63 * s;
    const rOuterBase = 2.41 * s;
    const rStance = 1.85 * s;
    const rCenterEnd = 0.46 * s;

    for (let py = 0; py < size; py++) {
      const wz = (py - half) / pxPerM;
      for (let px = 0; px < size; px++) {
        const wx = (px - half) / pxPerM;
        const r = Math.hypot(wx, wz);
        if (r > 3.05 * s) continue;

        const ang = Math.atan2(wz, wx);
        const rIn = rInnerBase + fbmAngle(ang + 0.35) * 0.105 * s;
        const rOut = rOuterBase + fbmAngle(ang - 1.1) * 0.125 * s;
        const grit = hash2(px, py) * 0.14 - 0.07;
        const midPatch =
          Math.sin(wx * 4.2 + wz * 3.1) * 0.5 +
          Math.cos(wx * 7.8 - wz * 6.5) * 0.5;

        let alpha = 0;
        let cr = 132, cg = 112, cb = 82;

        const inFeather = smoothstep(rIn - 0.22 * s, rIn + 0.13 * s, r);
        const outFeather = 1.0 - smoothstep(rOut - 0.12 * s, rOut + 0.28 * s, r);
        const band = inFeather * outFeather;

        const coreIn = smoothstep(rIn - 0.03 * s, rIn + 0.17 * s, r);
        const coreOut = 1.0 - smoothstep(rOut - 0.16 * s, rOut + 0.05 * s, r);
        const dirtCore = coreIn * coreOut;

        if (band > 0.002) {
          const grassR = 104, grassG = 122, grassB = 62;
          const dirtR = 148 + midPatch * 10 + grit * 90;
          const dirtG = 123 + midPatch * 8 + grit * 76;
          const dirtB = 88 + midPatch * 6 + grit * 60;

          cr = lerp(grassR, dirtR, dirtCore);
          cg = lerp(grassG, dirtG, dirtCore);
          cb = lerp(grassB, dirtB, dirtCore);

          const stanceDist = Math.abs(r - rStance);
          const stanceGroove = Math.exp(-(stanceDist * stanceDist) / (0.016 * s * s));
          cr -= stanceGroove * 22;
          cg -= stanceGroove * 19;
          cb -= stanceGroove * 15;

          const rimDist = Math.abs(r - (rOuterBase - 0.02 * s));
          const rimTrack = Math.exp(-(rimDist * rimDist) / (0.008 * s * s));
          cr -= rimTrack * 15;
          cg -= rimTrack * 13;
          cb -= rimTrack * 10;

          const arcVar = Math.sin(ang * 4 + 0.9) * Math.cos(ang * 2 - 0.4) * 7;
          cr += arcVar;
          cg += arcVar * 0.85;
          cb += arcVar * 0.6;

          alpha = Math.max(alpha, band * (0.48 + dirtCore * 0.48));
        }

        if (r < rCenterEnd + 0.14 * s) {
          const rc = r + fbmAngle(ang + 2.4) * 0.035 * s;
          const centerMask = 1.0 - smoothstep(rCenterEnd * 0.62, rCenterEnd + 0.06 * s, rc);
          if (centerMask > 0.002) {
            const cRing = Math.exp(-Math.pow((rc - 0.25 * s) / (0.035 * s), 2));
            const cDot = 1.0 - smoothstep(0.05 * s, 0.11 * s, rc);
            const cardinal = Math.max(
              Math.exp(-Math.pow(Math.abs(wx) / (0.032 * s), 2)),
              Math.exp(-Math.pow(Math.abs(wz) / (0.032 * s), 2))
            ) * smoothstep(0.14 * s, 0.20 * s, rc) * (1.0 - smoothstep(0.32 * s, 0.42 * s, rc));

            const sr = 132 + grit * 72 - cRing * 18 - cDot * 16 - cardinal * 14;
            const sg = 118 + grit * 66 - cRing * 15 - cDot * 15 - cardinal * 13;
            const sb = 96 + grit * 58 - cRing * 12 - cDot * 12 - cardinal * 10;

            const ca = centerMask * (0.58 + cRing * 0.22 + cDot * 0.15 + cardinal * 0.14);
            const inv = 1 - alpha;
            cr = lerp(cr, sr, ca / (alpha + ca * inv + 1e-5));
            cg = lerp(cg, sg, ca / (alpha + ca * inv + 1e-5));
            cb = lerp(cb, sb, ca / (alpha + ca * inv + 1e-5));
            alpha = Math.min(1, alpha + ca * inv);
          }
        }

        const idx = (py * size + px) * 4;
        data[idx] = Math.max(0, Math.min(255, cr));
        data[idx + 1] = Math.max(0, Math.min(255, cg));
        data[idx + 2] = Math.max(0, Math.min(255, cb));
        data[idx + 3] = Math.max(0, Math.min(255, alpha * 255));
      }
    }

    ctx.putImageData(img, 0, 0);

    for (let i = 0; i < 420; i++) {
      const ang = rng() * Math.PI * 2;
      const rad = (1.66 + rng() * 0.72) * s * pxPerM;
      const px = half + Math.cos(ang) * rad;
      const py = half + Math.sin(ang) * rad;
      const pr = 1.2 + rng() * 3.0;
      const tone = Math.floor(96 + rng() * 58);
      ctx.fillStyle = `rgba(${tone}, ${tone - 8}, ${tone - 22}, ${0.22 + rng() * 0.3})`;
      ctx.beginPath();
      ctx.ellipse(px, py, pr * 1.25, pr * 0.85, rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(84, 68, 48, 0.24)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 28; i++) {
      const ang = rng() * Math.PI * 2;
      const span = 0.08 + rng() * 0.16;
      const rad = (1.74 + rng() * 0.56) * s * pxPerM;
      ctx.lineWidth = 1.5 + rng() * 3.5;
      ctx.beginPath();
      ctx.arc(half, half, rad, ang, ang + span);
      ctx.stroke();
    }

    for (let i = 0; i < 110; i++) {
      const isInner = rng() < 0.45;
      const ang = rng() * Math.PI * 2;
      const baseR = isInner ? 1.62 * s : 2.39 * s;
      const jitter = (rng() - 0.5) * 0.16 * s;
      const px = half + Math.cos(ang) * (baseR + jitter) * pxPerM;
      const py = half + Math.sin(ang) * (baseR + jitter) * pxPerM;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(84, 120, 48, 0.46)' : 'rgba(104, 138, 60, 0.38)';
      ctx.beginPath();
      ctx.arc(px, py, 3 + rng() * 6, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    return setupColorTex(tex);
  }

  function createRiverTexture() {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0.0, '#628a94');
    grad.addColorStop(0.14, '#3b7388');
    grad.addColorStop(0.50, '#2a5f76');
    grad.addColorStop(0.86, '#3b7388');
    grad.addColorStop(1.0, '#628a94');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.lineCap = 'round';
    for (let i = 0; i < 160; i++) {
      const x = rng() * size;
      const y = (0.08 + rng() * 0.84) * size;
      const len = 34 + rng() * 96;
      const nearBank = Math.abs(y / size - 0.5) > 0.34;
      ctx.strokeStyle = nearBank
        ? `rgba(212, 236, 245, ${0.22 + rng() * 0.25})`
        : `rgba(148, 206, 224, ${0.14 + rng() * 0.20})`;
      ctx.lineWidth = nearBank ? 2.2 + rng() * 2.5 : 1.5 + rng() * 3.0;
      for (let off = -size; off <= size; off += size) {
        ctx.beginPath();
        ctx.moveTo(x + off, y);
        ctx.bezierCurveTo(
          x + off + len * 0.33, y + (rng() - 0.5) * 8,
          x + off + len * 0.66, y + (rng() - 0.5) * 8,
          x + off + len, y
        );
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(6, 1);
    tex.anisotropy = 4;
    return setupColorTex(tex);
  }

  function createRippleOverlayTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    ctx.lineCap = 'round';
    for (let i = 0; i < 95; i++) {
      const x = rng() * size;
      const y = (0.1 + rng() * 0.8) * size;
      const len = 18 + rng() * 48;
      ctx.strokeStyle = `rgba(224, 246, 255, ${0.12 + rng() * 0.22})`;
      ctx.lineWidth = 1.2 + rng() * 2.2;
      for (let off = -size; off <= size; off += size) {
        ctx.beginPath();
        ctx.moveTo(x + off, y);
        ctx.lineTo(x + off + len, y + (rng() - 0.5) * 4);
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(8, 1);
    return setupColorTex(tex);
  }

  function createPollenTexture() {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    g.addColorStop(0.0, 'rgba(255, 248, 214, 1.0)');
    g.addColorStop(0.35, 'rgba(255, 244, 198, 0.72)');
    g.addColorStop(1.0, 'rgba(255, 244, 198, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return trackTex(new THREE.CanvasTexture(canvas));
  }

  // --- 1. Bright Blue Sky Dome ---
  const skyGeo = trackGeo(new THREE.SphereGeometry(62, 32, 20));
  const skyMat = trackMat(new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenithColor: { value: new THREE.Color(0x2870c7) },
      uMidColor: { value: new THREE.Color(0x5fa7e2) },
      uHorizonColor: { value: new THREE.Color(0xcce7f5) },
      uGroundColor: { value: new THREE.Color(0x3e5938) },
      uSunDir: { value: sunDir.clone() },
      uSunColor: { value: new THREE.Color(0xfff4d6) }
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenithColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      varying vec3 vWorldDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
        sky = mix(sky, uZenithColor, smoothstep(0.24, 0.85, h));

        if (d.y < 0.0) {
          sky = mix(uHorizonColor, uGroundColor, smoothstep(0.0, -0.22, d.y));
        }

        if (d.y > 0.05) {
          vec2 uv = d.xz / (d.y + 0.24) * 1.45;
          float c = vnoise(uv) * 0.55 + vnoise(uv * 2.15 + 4.3) * 0.30 + vnoise(uv * 4.4 - 1.7) * 0.15;
          float cloudMask = smoothstep(0.56, 0.82, c) * smoothstep(0.05, 0.20, d.y) * smoothstep(0.95, 0.45, d.y);
          sky = mix(sky, vec3(0.95, 0.98, 1.0), cloudMask * 0.48);
        }

        float sunAmt = max(dot(d, uSunDir), 0.0);
        sky += uSunColor * pow(sunAmt, 14.0) * 0.20;
        sky += vec3(1.0, 0.98, 0.92) * smoothstep(0.9965, 0.9988, sunAmt) * 0.80;

        gl_FragColor = vec4(sky, 1.0);
      }
    `
  }));
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.name = 'vista-sky';
  group.add(skyMesh);

  // --- 2. Radial Meadow Terrain Mesh (flat y = 0 strictly inside r <= 4.75, +Y normals!) ---
  const radialRings = [
    0, 1.2, 2.4, 3.6, flatZoneR,
    5.6, 6.6, 7.6, 8.6, 9.6, 10.6, 11.8, 13.0, 14.5, 16.0,
    18.0, 20.5, 23.0, 26.0, 30.0, 34.5, 39.5, 45.0
  ];
  const angSegs = 80;
  const ringCount = radialRings.length;
  const vertCount = ringCount * angSegs;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const colors = new Float32Array(vertCount * 3);
  const indices = [];

  const cGrassFlat = new THREE.Color(0xc8d9b4);
  const cGrassHill = new THREE.Color(0x96b376);
  const cRidgeDark = new THREE.Color(0x3f5b48); // muted mid-dark ridge apron for blade trail contrast
  const cBankSand = new THREE.Color(0xb8ab88);
  const cRiverBed = new THREE.Color(0x3a5256);
  const cMountainApron = new THREE.Color(0x475e69);
  const tmpCol = new THREE.Color();

  for (let ri = 0; ri < ringCount; ri++) {
    const r = radialRings[ri];
    for (let ai = 0; ai < angSegs; ai++) {
      const theta = (ai / angSegs) * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const y = getTerrainHeight(x, z);

      const vi = ri * angSegs + ai;
      positions[vi * 3] = x;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = z;

      uvs[vi * 2] = x * 0.24;
      uvs[vi * 2 + 1] = z * 0.24;

      const rDist = Math.sqrt(distToRiverSq(x, z));
      const ridgeT = smoothstep(10.0, 19.5, r);
      const apronT = smoothstep(20.0, 38.0, r);
      const hillTint = smoothstep(4.8, 11.0, r);

      tmpCol.copy(cGrassFlat).lerp(cGrassHill, hillTint * 0.72);
      const patch = valleyNoise(x * 1.4, z * 1.4) * 0.05;
      tmpCol.offsetHSL(0, 0, patch);
      tmpCol.lerp(cRidgeDark, ridgeT * 0.86);
      tmpCol.lerp(cMountainApron, apronT * 0.65);

      if (rDist < riverHalfWidth + 1.1) {
        const sandT = 1.0 - smoothstep(riverHalfWidth - 0.15, riverHalfWidth + 0.95, rDist);
        tmpCol.lerp(cBankSand, sandT * 0.82);
        const bedT = 1.0 - smoothstep(riverHalfWidth * 0.35, riverHalfWidth + 0.05, rDist);
        tmpCol.lerp(cRiverBed, bedT * 0.72);
      }

      colors[vi * 3] = tmpCol.r;
      colors[vi * 3 + 1] = tmpCol.g;
      colors[vi * 3 + 2] = tmpCol.b;
    }
  }

  // CCW winding from above (+Y): (b - a) x (d - a) = +Y!
  for (let ri = 0; ri < ringCount - 1; ri++) {
    for (let ai = 0; ai < angSegs; ai++) {
      const nextA = (ai + 1) % angSegs;
      const a = ri * angSegs + ai;
      const b = ri * angSegs + nextA;
      const c = (ri + 1) * angSegs + nextA;
      const d = (ri + 1) * angSegs + ai;
      if (ri === 0) {
        // Center fan (a sits at origin 0,0,0)
        indices.push(a, c, d);
      } else {
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }
  }

  const terrainGeo = trackGeo(new THREE.BufferGeometry());
  terrainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  terrainGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.setIndex(indices);
  terrainGeo.computeVertexNormals();

  const grassTex = createGrassTexture();
  const terrainMat = trackMat(new THREE.MeshStandardMaterial({
    map: grassTex,
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0
  }));
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = 'vista-terrain';
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // --- 3. Mandatory Diegetic Organic Duel Circle (r ≈ 1.65–2.40 + center marker) ---
  const pathPlaneSize = 6.4 * s;
  const duelPathTex = createDuelPathTexture();
  const duelPathGeo = trackGeo(new THREE.PlaneGeometry(pathPlaneSize, pathPlaneSize));
  duelPathGeo.rotateX(-Math.PI / 2);
  const duelPathMat = trackMat(new THREE.MeshStandardMaterial({
    map: duelPathTex,
    transparent: true,
    depthWrite: false,
    roughness: 0.96,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2
  }));
  const duelPathMesh = new THREE.Mesh(duelPathGeo, duelPathMat);
  duelPathMesh.name = 'vista-duel-circle';
  duelPathMesh.position.y = 0.004;
  duelPathMesh.receiveShadow = true;
  group.add(duelPathMesh);

  // --- 4. Winding River Ribbon ---
  const riverSegs = 72;
  const rPos = [];
  const rUv = [];
  const rIdx = [];
  const upVec = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= riverSegs; i++) {
    const t = i / riverSegs;
    const pt = riverCurve.getPoint(t);
    const tan = riverCurve.getTangent(t).normalize();
    const right = new THREE.Vector3().crossVectors(tan, upVec).normalize();

    const pL = pt.clone().addScaledVector(right, -riverHalfWidth);
    const pR = pt.clone().addScaledVector(right, riverHalfWidth);

    rPos.push(pL.x, -0.06, pL.z, pR.x, -0.06, pR.z);
    rUv.push(t, 0, t, 1);

    if (i < riverSegs) {
      const k = i * 2;
      rIdx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }

  const riverGeo = trackGeo(new THREE.BufferGeometry());
  riverGeo.setAttribute('position', new THREE.Float32BufferAttribute(rPos, 3));
  riverGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rUv, 2));
  riverGeo.setIndex(rIdx);
  riverGeo.computeVertexNormals();

  const riverTex = createRiverTexture();
  const riverMat = trackMat(new THREE.MeshStandardMaterial({
    map: riverTex,
    roughness: 0.24,
    metalness: 0.16,
    emissive: new THREE.Color(0x163949),
    emissiveIntensity: 0.16,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  }));
  const riverMesh = new THREE.Mesh(riverGeo, riverMat);
  riverMesh.name = 'vista-river';
  riverMesh.receiveShadow = true;
  group.add(riverMesh);

  const rippleTex = createRippleOverlayTexture();
  const rippleMat = trackMat(new THREE.MeshBasicMaterial({
    map: rippleTex,
    transparent: true,
    opacity: 0.48,
    depthWrite: false
  }));
  const rippleMesh = new THREE.Mesh(riverGeo, rippleMat);
  rippleMesh.name = 'vista-river-ripples';
  rippleMesh.position.y = 0.015;
  group.add(rippleMesh);

  // --- 5. Faceted Encircling Ridge Band & Distant Mountain Range ---
  const midRidgeMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
    flatShading: true
  }));
  const farPeakMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.02,
    flatShading: true
  }));

  function createMountainPeakGeometry(radius, height, sides, jitter) {
    const g = trackGeo(new THREE.ConeGeometry(radius, height, sides, 2));
    const pos = g.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const cBase = new THREE.Color(0x2a4037);
    const cMid = new THREE.Color(0x3f5464);
    const cSnow = new THREE.Color(0xb8ccd9);
    const cWork = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      let vx = pos.getX(i);
      let vy = pos.getY(i);
      let vz = pos.getZ(i);
      const t = (vy + height * 0.5) / height;

      if (t > 0.05 && t < 0.98) {
        const ang = Math.atan2(vz, vx);
        const radScale = 1.0 + (rng() - 0.5) * jitter + Math.sin(ang * 3 + jitter) * 0.10;
        vx *= radScale;
        vz *= radScale;
        vy += (rng() - 0.5) * height * 0.05;
      }
      pos.setXYZ(i, vx, vy, vz);

      // Muted mid-dark slate/forest base preserves amber/cyan/white trail contrast
      cWork.copy(cBase).lerp(cMid, smoothstep(0.18, 0.62, t));
      if (height > 10.5 && t > 0.72) {
        cWork.lerp(cSnow, smoothstep(0.72, 0.90, t) * 0.86);
      }
      col[i * 3] = cWork.r;
      col[i * 3 + 1] = cWork.g;
      col[i * 3 + 2] = cWork.b;
    }

    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }

  const ridgeGroup = new THREE.Group();
  ridgeGroup.name = 'vista-mid-ridges';
  for (let i = 0; i < 20; i++) {
    const ang = (i / 20) * Math.PI * 2 + (rng() - 0.5) * 0.14;
    const dist = 17.5 + rng() * 5.2;
    const rx = Math.cos(ang) * dist;
    const rz = Math.sin(ang) * dist;
    if (Math.sqrt(distToRiverSq(rx, rz)) < riverHalfWidth + 1.8) continue;

    const pRadius = 4.6 + rng() * 2.8;
    const pHeight = 4.4 + rng() * 3.0;
    const g = createMountainPeakGeometry(pRadius, pHeight, 6, 0.28);
    const m = new THREE.Mesh(g, midRidgeMat);
    m.position.set(rx, pHeight * 0.34, rz);
    m.rotation.y = rng() * Math.PI * 2;
    m.scale.set(1.15 + rng() * 0.35, 1.0, 0.82 + rng() * 0.35);
    ridgeGroup.add(m);
  }
  group.add(ridgeGroup);

  const mountainGroup = new THREE.Group();
  mountainGroup.name = 'vista-mountains';
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2 + (rng() - 0.5) * 0.12;
    const dramaticArc = 0.72 + 0.58 * Math.max(0, Math.sin(ang - 0.5));
    const dist = 29.0 + rng() * 8.5;
    const pRadius = 6.8 + rng() * 3.8;
    const pHeight = (10.5 + rng() * 8.0) * dramaticArc;
    const g = createMountainPeakGeometry(pRadius, pHeight, 7, 0.32);
    const m = new THREE.Mesh(g, farPeakMat);
    m.position.set(Math.cos(ang) * dist, pHeight * 0.38, Math.sin(ang) * dist);
    m.rotation.y = rng() * Math.PI * 2;
    mountainGroup.add(m);
  }
  group.add(mountainGroup);

  // --- 6. Low Stylized Shrubs, Boulders & Distant Pines (centered r >= 5.5, inner edge >= 4.6) ---
  const shrubMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.90,
    metalness: 0.0,
    flatShading: true
  }));
  const shrubGeo = trackGeo(new THREE.DodecahedronGeometry(1.0, 0));
  const shrubInstances = [];

  function queueShrubCluster(cx, cz, baseScale) {
    const baseY = getTerrainHeight(cx, cz);
    const puffs = 2 + Math.floor(rng() * 3);
    for (let k = 0; k < puffs; k++) {
      const ang = (k / puffs) * Math.PI * 2 + rng() * 0.9;
      const off = k === 0 ? 0 : baseScale * (0.42 + rng() * 0.25);
      const sx = baseScale * (0.52 + rng() * 0.24);
      const sy = baseScale * (0.36 + rng() * 0.18);
      const sz = baseScale * (0.48 + rng() * 0.24);
      const px = cx + Math.cos(ang) * off;
      const pz = cz + Math.sin(ang) * off;
      if (Math.hypot(px, pz) - Math.max(sx, sz) < clearRadius) continue;
      if (Math.sqrt(distToRiverSq(px, pz)) < riverHalfWidth + 0.35) continue;
      const shade = rng();
      const col = shade < 0.34 ? 0x2f542f : (shade < 0.68 ? 0x3e6935 : 0x4f7d3d);
      shrubInstances.push({
        x: px, y: baseY + sy * 0.55 - 0.04, z: pz,
        sx, sy, sz, ry: rng() * Math.PI * 2, col
      });
    }
  }

  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2 + (rng() - 0.5) * 0.22;
    const rad = 5.5 + rng() * 6.8;
    const cx = Math.cos(ang) * rad;
    const cz = Math.sin(ang) * rad;
    if (Math.sqrt(distToRiverSq(cx, cz)) < riverHalfWidth + 0.75) continue;
    queueShrubCluster(cx, cz, 0.42 + rng() * 0.28);
  }

  const shrubMesh = new THREE.InstancedMesh(shrubGeo, shrubMat, Math.max(1, shrubInstances.length));
  shrubMesh.name = 'vista-shrubs';
  shrubMesh.castShadow = true;
  shrubMesh.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < shrubInstances.length; i++) {
    const it = shrubInstances[i];
    dummy.position.set(it.x, it.y, it.z);
    dummy.rotation.set(0, it.ry, 0);
    dummy.scale.set(it.sx, it.sy, it.sz);
    dummy.updateMatrix();
    shrubMesh.setMatrixAt(i, dummy.matrix);
    shrubMesh.setColorAt(i, tmpCol.setHex(it.col));
  }
  shrubMesh.instanceMatrix.needsUpdate = true;
  if (shrubMesh.instanceColor) shrubMesh.instanceColor.needsUpdate = true;
  group.add(shrubMesh);

  const rockGeo = trackGeo(new THREE.IcosahedronGeometry(1.0, 0));
  const rockPos = rockGeo.attributes.position;
  for (let i = 0; i < rockPos.count; i++) {
    const vx = rockPos.getX(i);
    const vy = rockPos.getY(i);
    const vz = rockPos.getZ(i);
    const f = 0.86 + Math.sin(vx * 3.1 + vy * 2.4 + vz * 1.9) * 0.14;
    rockPos.setXYZ(i, vx * f, vy * (vy < 0 ? 0.58 : f * 0.72), vz * f);
  }
  rockGeo.computeVertexNormals();

  const rockMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.90,
    metalness: 0.04,
    flatShading: true
  }));

  const rockInstances = [];
  for (let i = 0; i < 18; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = 5.8 + rng() * 6.5;
    const rx = Math.cos(ang) * rad;
    const rz = Math.sin(ang) * rad;
    const sc = 0.24 + rng() * 0.34;
    if (rad - sc * 1.2 < clearRadius) continue;
    const rDist = Math.sqrt(distToRiverSq(rx, rz));
    if (rDist < riverHalfWidth * 0.68) continue;
    const ry = getTerrainHeight(rx, rz);
    const col = rng() > 0.5 ? 0x626966 : 0x515858;
    rockInstances.push({ x: rx, y: ry + sc * 0.22, z: rz, sc, rotY: rng() * Math.PI * 2, rotZ: (rng() - 0.5) * 0.25, col });
  }
  for (let i = 0; i < 12; i++) {
    const t = 0.22 + (i / 12) * 0.56 + (rng() - 0.5) * 0.03;
    const pt = riverCurve.getPoint(t);
    const tan = riverCurve.getTangent(t).normalize();
    const right = new THREE.Vector3().crossVectors(tan, upVec).normalize();
    const side = rng() > 0.5 ? 1 : -1;
    const off = riverHalfWidth + (rng() - 0.25) * 0.65;
    const rx = pt.x + right.x * side * off;
    const rz = pt.z + right.z * side * off;
    const sc = 0.22 + rng() * 0.26;
    if (Math.hypot(rx, rz) - sc < clearRadius) continue;
    rockInstances.push({ x: rx, y: getTerrainHeight(rx, rz) + sc * 0.18, z: rz, sc, rotY: rng() * Math.PI * 2, rotZ: 0.08, col: 0x5d6460 });
  }

  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, Math.max(1, rockInstances.length));
  rockMesh.name = 'vista-boulders';
  rockMesh.castShadow = true;
  rockMesh.receiveShadow = true;
  for (let i = 0; i < rockInstances.length; i++) {
    const it = rockInstances[i];
    dummy.position.set(it.x, it.y, it.z);
    dummy.rotation.set(0, it.rotY, it.rotZ);
    dummy.scale.set(it.sc * 1.18, it.sc * 0.72, it.sc * 0.94);
    dummy.updateMatrix();
    rockMesh.setMatrixAt(i, dummy.matrix);
    rockMesh.setColorAt(i, tmpCol.setHex(it.col));
  }
  rockMesh.instanceMatrix.needsUpdate = true;
  if (rockMesh.instanceColor) rockMesh.instanceColor.needsUpdate = true;
  group.add(rockMesh);

  const pineTrunkGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 1.0, 6));
  const pineCrownGeo = trackGeo(new THREE.ConeGeometry(0.85, 1.65, 6));
  const pineTrunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x453528, roughness: 0.95 }));
  const pineCrownMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.90,
    metalness: 0.0,
    flatShading: true
  }));

  const treeCoords = [];
  for (let i = 0; i < 34; i++) {
    const ang = (i / 34) * Math.PI * 2 + (rng() - 0.5) * 0.18;
    const rad = 11.4 + rng() * 9.5;
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
    if (Math.sqrt(distToRiverSq(tx, tz)) < riverHalfWidth + 1.1) continue;
    treeCoords.push({
      x: tx, y: getTerrainHeight(tx, tz), z: tz,
      sc: 0.85 + rng() * 0.85, ry: rng() * Math.PI * 2,
      col: rng() > 0.5 ? 0x264432 : (rng() > 0.4 ? 0x2f523a : 0x385e3e)
    });
  }

  const trunkInst = new THREE.InstancedMesh(pineTrunkGeo, pineTrunkMat, treeCoords.length);
  const crownInst = new THREE.InstancedMesh(pineCrownGeo, pineCrownMat, treeCoords.length * 2);
  trunkInst.name = 'vista-pine-trunks';
  crownInst.name = 'vista-pine-crowns';
  for (let i = 0; i < treeCoords.length; i++) {
    const t = treeCoords[i];
    dummy.position.set(t.x, t.y + 0.45 * t.sc, t.z);
    dummy.rotation.set(0, t.ry, 0);
    dummy.scale.set(t.sc, t.sc * 1.1, t.sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(t.x, t.y + 1.38 * t.sc, t.z);
    dummy.scale.set(t.sc * 0.92, t.sc * 0.95, t.sc * 0.92);
    dummy.updateMatrix();
    crownInst.setMatrixAt(i * 2, dummy.matrix);
    crownInst.setColorAt(i * 2, tmpCol.setHex(t.col));

    dummy.position.set(t.x, t.y + 2.28 * t.sc, t.z);
    dummy.rotation.set(0, t.ry + 0.52, 0);
    dummy.scale.set(t.sc * 0.64, t.sc * 0.84, t.sc * 0.64);
    dummy.updateMatrix();
    crownInst.setMatrixAt(i * 2 + 1, dummy.matrix);
    crownInst.setColorAt(i * 2 + 1, tmpCol.setHex(t.col).offsetHSL(0, 0, 0.04));
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
  group.add(trunkInst, crownInst);

  // --- 7. Ring-Edge Ground Accents (low pebbles, flattened grass tufts, tiny wildflowers) ---
  const pebbleGeo = trackGeo(new THREE.DodecahedronGeometry(0.045, 0));
  const pebbleMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.02,
    flatShading: true
  }));
  const pebbleCount = 64;
  const pebbleMesh = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebbleCount);
  pebbleMesh.name = 'vista-ring-pebbles';
  pebbleMesh.receiveShadow = true;
  for (let i = 0; i < pebbleCount; i++) {
    const ang = rng() * Math.PI * 2;
    const band = rng() < 0.36 ? (1.50 + rng() * 0.22) : (2.28 + rng() * 0.42);
    const px = Math.cos(ang) * band * s;
    const pz = Math.sin(ang) * band * s;
    const sc = 0.65 + rng() * 0.85;
    dummy.position.set(px, 0.012 * sc, pz);
    dummy.rotation.set(rng() * 0.3, rng() * Math.PI * 2, rng() * 0.3);
    dummy.scale.set(sc * 1.25, sc * 0.42, sc * 0.92);
    dummy.updateMatrix();
    pebbleMesh.setMatrixAt(i, dummy.matrix);
    const tone = rng() > 0.5 ? 0x8e8677 : (rng() > 0.5 ? 0x746d60 : 0x9d9483);
    pebbleMesh.setColorAt(i, tmpCol.setHex(tone));
  }
  pebbleMesh.instanceMatrix.needsUpdate = true;
  if (pebbleMesh.instanceColor) pebbleMesh.instanceColor.needsUpdate = true;
  group.add(pebbleMesh);

  function createGrassTuftGeometry() {
    const verts = [];
    const blades = 3;
    for (let b = 0; b < blades; b++) {
      const a = (b / blades) * Math.PI * 2 + 0.2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const px = -sa;
      const pz = ca;
      const hw = 0.022;
      const h = 0.095 + (b === 1 ? 0.025 : 0);
      const lean = 0.038;
      verts.push(
        -px * hw, 0, -pz * hw,
         px * hw, 0,  pz * hw,
         ca * lean, h, sa * lean
      );
    }
    const g = trackGeo(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    g.computeVertexNormals();
    return g;
  }

  const tuftGeo = createGrassTuftGeometry();
  const tuftMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.90,
    metalness: 0.0,
    side: THREE.DoubleSide
  }));

  const tuftData = [];
  for (let i = 0; i < 130; i++) {
    const ang = rng() * Math.PI * 2;
    let rad;
    const zoneRoll = rng();
    if (zoneRoll < 0.22) rad = (1.38 + rng() * 0.26) * s;
    else if (zoneRoll < 0.56) rad = (2.40 + rng() * 0.55) * s;
    else rad = 2.95 + rng() * 2.05;
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
    const ty = getTerrainHeight(tx, tz);
    const sc = zoneRoll < 0.22 ? (0.55 + rng() * 0.35) : (0.72 + rng() * 0.45);
    const col = rng() > 0.5 ? 0x628e3d : (rng() > 0.5 ? 0x527c32 : 0x769f48);
    tuftData.push({
      x: tx, y: ty - 0.004, z: tz,
      ry: rng() * Math.PI * 2,
      sc, phase: rng() * Math.PI * 2,
      col
    });
  }
  const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftData.length);
  tuftMesh.name = 'vista-grass-tufts';
  tuftMesh.receiveShadow = true;
  for (let i = 0; i < tuftData.length; i++) {
    const td = tuftData[i];
    dummy.position.set(td.x, td.y, td.z);
    dummy.rotation.set(0, td.ry, 0);
    dummy.scale.set(td.sc, td.sc * 0.9, td.sc);
    dummy.updateMatrix();
    tuftMesh.setMatrixAt(i, dummy.matrix);
    tuftMesh.setColorAt(i, tmpCol.setHex(td.col));
  }
  tuftMesh.instanceMatrix.needsUpdate = true;
  if (tuftMesh.instanceColor) tuftMesh.instanceColor.needsUpdate = true;
  group.add(tuftMesh);

  const flowerGeo = trackGeo(new THREE.OctahedronGeometry(0.032, 0));
  const flowerMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.0
  }));
  const flowerCount = 64;
  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
  flowerMesh.name = 'vista-wildflowers';
  const flowerPalette = [0xf2efe4, 0xede6cf, 0xdfd38f, 0xc3b8d9];
  for (let i = 0; i < flowerCount; i++) {
    const clusterAng = ((i % 16) / 16) * Math.PI * 2 + 0.25;
    const isInner = (i % 5 === 0);
    const baseR = isInner ? (1.50 * s) : ((2.58 + (i % 3) * 0.42) * s + rng() * 0.7);
    const ang = clusterAng + (rng() - 0.5) * 0.24;
    const fx = Math.cos(ang) * baseR;
    const fz = Math.sin(ang) * baseR;
    const fy = getTerrainHeight(fx, fz);
    const sc = isInner ? (0.62 + rng() * 0.25) : (0.78 + rng() * 0.42);
    dummy.position.set(fx, fy + 0.048 * sc, fz);
    dummy.rotation.set(rng() * 0.4, rng() * Math.PI * 2, rng() * 0.4);
    dummy.scale.set(sc * 1.15, sc * 0.58, sc * 1.15);
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(i, dummy.matrix);
    flowerMesh.setColorAt(i, tmpCol.setHex(flowerPalette[i % flowerPalette.length]));
  }
  flowerMesh.instanceMatrix.needsUpdate = true;
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  group.add(flowerMesh);

  // --- 8. Subtle Drifting Pollen / Breeze Particles ---
  const pollenCount = 62;
  const pollenBase = new Float32Array(pollenCount * 3);
  const pollenPos = new Float32Array(pollenCount * 3);
  const pollenSeed = new Float32Array(pollenCount);

  for (let i = 0; i < pollenCount; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = 0.8 + rng() * 8.2;
    const px = Math.cos(ang) * rad;
    const py = 0.45 + rng() * 2.95;
    const pz = Math.sin(ang) * rad;
    pollenBase[i * 3] = px;
    pollenBase[i * 3 + 1] = py;
    pollenBase[i * 3 + 2] = pz;
    pollenPos[i * 3] = px;
    pollenPos[i * 3 + 1] = py;
    pollenPos[i * 3 + 2] = pz;
    pollenSeed[i] = rng() * Math.PI * 2;
  }

  const pollenGeo = trackGeo(new THREE.BufferGeometry());
  const pollenAttr = new THREE.BufferAttribute(pollenPos, 3);
  pollenGeo.setAttribute('position', pollenAttr);
  const pollenTex = createPollenTexture();
  const pollenMat = trackMat(new THREE.PointsMaterial({
    map: pollenTex,
    size: 0.068,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    color: 0xfff7dc
  }));
  const pollenPoints = new THREE.Points(pollenGeo, pollenMat);
  pollenPoints.name = 'vista-pollen';
  group.add(pollenPoints);

  // --- 9. Sunlit Key Light, Hemisphere Fill & Cool Rim ---
  const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.28);
  keyLight.name = 'vista-sun-key';
  keyLight.position.copy(sunPos);
  keyLight.target.position.set(0, 0, 0);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -5.5;
  keyLight.shadow.camera.right = 5.5;
  keyLight.shadow.camera.top = 5.5;
  keyLight.shadow.camera.bottom = -5.5;
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 20;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.02;
  lights.add(keyLight);
  lights.add(keyLight.target);

  const hemiLight = new THREE.HemisphereLight(0x8ec4f0, 0x465e32, 0.62);
  hemiLight.name = 'vista-hemi-fill';
  lights.add(hemiLight);

  const rimLight = new THREE.DirectionalLight(0xb8dbf7, 0.24);
  rimLight.name = 'vista-rim-fill';
  rimLight.position.set(6.5, 5.2, -5.5);
  lights.add(rimLight);

  // --- 10. Procedural PMREM Environment Map (MeshBasicMaterial ONLY — r128 RGBE safe!) ---
  let envMap = null;
  if (renderer && typeof THREE.PMREMGenerator === 'function') {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    const envSkyGeo = new THREE.SphereGeometry(20, 16, 12);
    const envSkyMat = new THREE.MeshBasicMaterial({ color: 0x6ba2d1, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(envSkyGeo, envSkyMat));

    const envGroundGeo = new THREE.SphereGeometry(19.5, 16, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
    const envGroundMat = new THREE.MeshBasicMaterial({ color: 0x3b5230, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(envGroundGeo, envGroundMat));

    const envBandGeo = new THREE.CylinderGeometry(19.0, 19.0, 5.0, 20, 1, true);
    const envBandMat = new THREE.MeshBasicMaterial({ color: 0x9ac0d4, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(envBandGeo, envBandMat));

    const envSunGeo = new THREE.CircleGeometry(2.6, 16);
    const envSunMat = new THREE.MeshBasicMaterial({ color: 0xfff0d4 });
    const envSun = new THREE.Mesh(envSunGeo, envSunMat);
    envSun.position.copy(sunDir).multiplyScalar(17.5);
    envSun.lookAt(0, 0, 0);
    envScene.add(envSun);

    const envRT = trackRT(pmrem.fromScene(envScene, 0.04));
    envMap = envRT.texture;

    envSkyGeo.dispose(); envSkyMat.dispose();
    envGroundGeo.dispose(); envGroundMat.dispose();
    envBandGeo.dispose(); envBandMat.dispose();
    envSunGeo.dispose(); envSunMat.dispose();
    pmrem.dispose();
  }

  const environment = {
    background: new THREE.Color(0x74b2e2),
    fog: new THREE.Fog(0x90b7cc, 22, 62),
    exposure: 1.0,
    envMap,
    isDaylight: true
  };

  function update(dt, elapsed) {
    if (disposed) return;
    const step = Number.isFinite(dt) ? dt : 0;
    const t = Number.isFinite(elapsed) ? elapsed : 0;

    riverTex.offset.x -= step * 0.14;
    rippleTex.offset.x -= step * 0.22;
    rippleTex.offset.y = Math.sin(t * 1.1) * 0.02;
    riverMat.emissiveIntensity = 0.14 + Math.sin(t * 1.8) * 0.04;

    for (let i = 0; i < tuftData.length; i++) {
      const td = tuftData[i];
      const sway = Math.sin(t * 1.9 + td.phase + td.x * 0.55) * 0.13;
      dummy.position.set(td.x, td.y, td.z);
      dummy.rotation.set(sway * 0.4, td.ry, sway);
      dummy.scale.set(td.sc, td.sc * 0.9, td.sc);
      dummy.updateMatrix();
      tuftMesh.setMatrixAt(i, dummy.matrix);
    }
    tuftMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < pollenCount; i++) {
      const sd = pollenSeed[i];
      const bx = pollenBase[i * 3];
      const by = pollenBase[i * 3 + 1];
      const bz = pollenBase[i * 3 + 2];

      let x = bx + ((t * 0.42 + sd * 2.0) % 14.0) - 7.0;
      const y = by + Math.sin(t * 0.85 + sd) * 0.24;
      const z = bz + Math.cos(t * 0.62 + sd * 1.3) * 0.32;
      if (x > 9.0) x -= 18.0;

      pollenPos[i * 3] = x;
      pollenPos[i * 3 + 1] = y;
      pollenPos[i * 3 + 2] = z;
    }
    pollenAttr.needsUpdate = true;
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
    for (let i = 0; i < renderTargets.length; i++) {
      if (renderTargets[i] && typeof renderTargets[i].dispose === 'function') renderTargets[i].dispose();
    }

    geometries.length = 0;
    materials.length = 0;
    textures.length = 0;
    renderTargets.length = 0;
    envMap = null;
  }

  return {
    group,
    lights,
    environment,
    update,
    dispose
  };
}
