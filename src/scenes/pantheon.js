// Arena 1: Pantheon (Dusk Citadel Courtyard) — Three.js r128 global THREE.*, zero external assets
export const ARENA_META = { id: 'pantheon', label: 'Pantheon' };

const DAIS_RADIUS = 4.8;
const OUTER_TRIM_RADIUS = 2.40;

function makeFlagstoneTextures(duelRadius) {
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

  // Painted stone seams & weathered bronze ticks synced to duelRadius (1.85 -> 98.67px, 2.40 -> 128px)
  const rDuelPx = (duelRadius / DAIS_RADIUS) * (size / 2);
  const rOuterPx = (OUTER_TRIM_RADIUS / DAIS_RADIUS) * (size / 2);

  d.strokeStyle = 'rgba(212, 166, 86, 0.28)';
  d.lineWidth = 2.0;
  d.beginPath();
  d.arc(cx, cy, rOuterPx, 0, Math.PI * 2);
  d.stroke();

  d.strokeStyle = 'rgba(212, 166, 86, 0.78)';
  d.lineWidth = 3.0;
  d.beginPath();
  d.arc(cx, cy, rDuelPx, 0, Math.PI * 2);
  d.stroke();

  // Radial rotational spin markers (8 compass seams, 4 cardinal longer)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const inner = rDuelPx - (i % 2 === 0 ? 12 : 6);
    const outer = rDuelPx + (i % 2 === 0 ? 14 : 7);
    d.strokeStyle = i % 2 === 0 ? 'rgba(212, 166, 86, 0.62)' : 'rgba(212, 166, 86, 0.36)';
    d.lineWidth = i % 2 === 0 ? 2.5 : 1.5;
    d.beginPath();
    d.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    d.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
    d.stroke();
  }

  // Subtle center crosshair mark for 2 vs 4 depth readability
  d.strokeStyle = 'rgba(212, 166, 86, 0.45)';
  d.lineWidth = 1.8;
  d.beginPath();
  d.arc(cx, cy, 8, 0, Math.PI * 2);
  d.stroke();

  const map = new THREE.CanvasTexture(cDiff);
  map.encoding = THREE.sRGBEncoding;
  const bumpMap = new THREE.CanvasTexture(cBump);
  return { map, bumpMap };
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

export function createArena(params = {}) {
  const duelRadius = params.duelRadius ?? 1.85;
  const cameraOrbitRadius = params.cameraOrbitRadius ?? 3.88;
  const renderer = params.renderer || null;

  const propMinRadius = Math.max(5.0, cameraOrbitRadius + 1.12);
  const pillarRadius = Math.max(6.2, cameraOrbitRadius + 2.32);

  const group = new THREE.Group();
  const lights = [];
  const geos = [];
  const mats = [];
  const texs = [];
  let pmremRT = null;
  let disposed = false;

  const trackGeo = g => { geos.push(g); return g; };
  const trackMat = m => { mats.push(m); return m; };
  const trackTex = t => { texs.push(t); return t; };

  // Procedural dusk reflection map (tracks PMREM render target so dispose frees GPU memory)
  let envMap = null;
  if (renderer) {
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
      pmremRT = pmrem.fromEquirectangular(envTex);
      envMap = pmremRT.texture;
      envTex.dispose();
      pmrem.dispose();
    } catch (_) {
      envMap = null;
    }
  }

  // GLSL dusk sunset sky dome
  const skyGeo = trackGeo(new THREE.SphereGeometry(30, 32, 20));
  const skyMat = trackMat(new THREE.ShaderMaterial({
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
  }));
  group.add(new THREE.Mesh(skyGeo, skyMat));

  // World lighting rig
  lights.push(new THREE.HemisphereLight(0x7088bb, 0x2b1d1c, 0.70));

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
  lights.push(keyLight);

  const rimLight = new THREE.DirectionalLight(0x7bdfff, 1.15);
  rimLight.position.set(1.2, 3.1, -6.5);
  lights.push(rimLight);

  const bounceLight = new THREE.PointLight(0xff9b52, 0.65, 9);
  bounceLight.position.set(0, 0.45, 0);
  lights.push(bounceLight);

  // Procedural textures
  const flagTex = makeFlagstoneTextures(duelRadius);
  trackTex(flagTex.map);
  trackTex(flagTex.bumpMap);
  const glowTex = trackTex(makeGlowSpriteTex());

  // Elevated dueling dais (top strictly at y = 0.0)
  const dais = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(DAIS_RADIUS, 5.1, 0.42, 48)),
    trackMat(new THREE.MeshStandardMaterial({
      map: flagTex.map,
      bumpMap: flagTex.bumpMap,
      bumpScale: 0.04,
      roughness: 0.78,
      metalness: 0.14
    }))
  );
  dais.position.set(0, -0.21, 0);
  dais.receiveShadow = true;
  group.add(dais);

  // Thin 3D inlaid bronze duel circle at r = duelRadius (1.85) + faint outer trim at r = 2.40
  const bronzeMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0xd4a656,
    emissive: 0x3b2a10,
    emissiveIntensity: 0.25,
    roughness: 0.38,
    metalness: 0.78
  }));
  const faintBronzeMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x8d6e38,
    roughness: 0.55,
    metalness: 0.62,
    transparent: true,
    opacity: 0.45,
    depthWrite: false
  }));

  const primaryRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(duelRadius - 0.022, duelRadius + 0.022, 96)),
    bronzeMat
  );
  primaryRing.rotation.x = -Math.PI / 2;
  primaryRing.position.y = 0.004;
  primaryRing.receiveShadow = true;
  group.add(primaryRing);

  const outerTrimRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(OUTER_TRIM_RADIUS - 0.015, OUTER_TRIM_RADIUS + 0.015, 96)),
    faintBronzeMat
  );
  outerTrimRing.rotation.x = -Math.PI / 2;
  outerTrimRing.position.y = 0.003;
  group.add(outerTrimRing);

  // Subtle center medallion anchoring (0,0,0) for forward/back (2 vs 4) depth reading
  const centerMedallion = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(0.08, 0.13, 24)),
    faintBronzeMat
  );
  centerMedallion.rotation.x = -Math.PI / 2;
  centerMedallion.position.y = 0.004;
  group.add(centerMedallion);

  const tickGeo = trackGeo(new THREE.PlaneGeometry(0.032, 0.18));
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const isCard = i % 2 === 0;
    const tick = new THREE.Mesh(tickGeo, isCard ? bronzeMat : faintBronzeMat);
    tick.rotation.order = 'YXZ';
    tick.rotation.x = -Math.PI / 2;
    tick.rotation.y = -ang + Math.PI / 2;
    tick.scale.set(isCard ? 1.0 : 0.7, isCard ? 1.0 : 0.55, 1);
    tick.position.set(Math.cos(ang) * duelRadius, 0.005, Math.sin(ang) * duelRadius);
    group.add(tick);
  }

  const outerStep = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(6.4, 6.8, 0.35, 36)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x262230, roughness: 0.9, metalness: 0.1 }))
  );
  outerStep.position.set(0, -0.42, 0);
  outerStep.receiveShadow = true;
  group.add(outerStep);

  // 8 symmetric stone obelisk pillars strictly outside orbit radius (r = 6.2)
  const stoneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x221d2d, roughness: 0.92, metalness: 0.08 }));
  const capGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.18, 0.68));
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const px = Math.cos(ang) * pillarRadius;
    const pz = Math.sin(ang) * pillarRadius;
    const h = 3.8 + (i % 2) * 0.6;
    const pillar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.32, h, 6)), stoneMat);
    pillar.position.set(px, h * 0.5 - 0.15, pz);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    group.add(pillar);
    const cap = new THREE.Mesh(capGeo, stoneMat);
    cap.position.set(px, h - 0.08, pz);
    group.add(cap);
  }

  // Distant classical citadel colonnade archway at z = -10.2 (r ≈ 10.55)
  const gateGroup = new THREE.Group();
  gateGroup.position.set(0, 0, -10.2);
  const gatePillarGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.42, 6.2, 8));
  [-2.7, 2.7].forEach(gx => {
    const gp = new THREE.Mesh(gatePillarGeo, stoneMat);
    gp.position.set(gx, 2.9, 0);
    gateGroup.add(gp);
  });
  const archTop = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(2.7, 0.34, 8, 24, Math.PI)),
    stoneMat
  );
  archTop.position.set(0, 3.8, 0);
  gateGroup.add(archTop);
  const entablature = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.0, 0.48, 0.64)), stoneMat);
  entablature.position.set(0, 6.0, 0);
  gateGroup.add(entablature);
  group.add(gateGroup);

  // Distant 360° mountain silhouette ring (r = 17.5)
  const mtnMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x161124, fog: true }));
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2;
    const mh = 3.6 + Math.abs(Math.sin(i * 1.4)) * 3.8;
    const cone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(3.2 + (i % 2) * 1.1, mh, 5)), mtnMat);
    cone.position.set(Math.cos(ang) * 17.5, mh * 0.4 - 0.9, Math.sin(ang) * 17.5);
    group.add(cone);
  }

  // 4 symmetric iron fire braziers strictly outside camera orbit (r = 5.0, hard inner edge 4.68)
  const brazierFlames = [];
  const brazierLights = [];
  const ironMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x1a1720, roughness: 0.55, metalness: 0.72 }));
  const standGeo = trackGeo(new THREE.CylinderGeometry(0.10, 0.18, 1.05, 6));
  const bowlGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.16, 0.24, 8));
  const coalGeo = trackGeo(new THREE.SphereGeometry(0.22, 8, 6));
  const coalMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xff5a1f }));

  for (let idx = 0; idx < 4; idx++) {
    const ang = (idx / 4) * Math.PI * 2 + Math.PI / 4;
    const bx = Math.cos(ang) * propMinRadius;
    const bz = Math.sin(ang) * propMinRadius;
    const bg = new THREE.Group();
    bg.position.set(bx, 0, bz);
    const stand = new THREE.Mesh(standGeo, ironMat);
    stand.position.y = 0.52;
    bg.add(stand);
    const bowl = new THREE.Mesh(bowlGeo, ironMat);
    bowl.position.y = 1.08;
    bg.add(bowl);
    const coal = new THREE.Mesh(coalGeo, coalMat);
    coal.scale.set(1, 0.45, 1);
    coal.position.y = 1.18;
    bg.add(coal);

    const flameMat = trackMat(new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xff9b38,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.9,
      depthWrite: false
    }));
    const flameSp = new THREE.Sprite(flameMat);
    flameSp.position.y = 1.48;
    flameSp.scale.set(0.95, 1.25, 1);
    bg.add(flameSp);
    brazierFlames.push({ sp: flameSp, phase: idx * 1.7 });

    if (idx < 2) {
      const pl = new THREE.PointLight(0xff7d29, 2.1, 10.5, 1.7);
      pl.position.set(bx, 1.75, bz);
      lights.push(pl);
      brazierLights.push({ pl, phase: idx * 2.1 });
    }
    group.add(bg);
  }

  // Ambient floating embers
  const EMBER_COUNT = 64;
  const emberPos = new Float32Array(EMBER_COUNT * 3);
  for (let i = 0; i < EMBER_COUNT; i++) {
    emberPos[i * 3] = (Math.random() - 0.5) * 10.5;
    emberPos[i * 3 + 1] = Math.random() * 4.4;
    emberPos[i * 3 + 2] = (Math.random() - 0.5) * 10.5;
  }
  const emberGeo = trackGeo(new THREE.BufferGeometry());
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const emberMat = trackMat(new THREE.PointsMaterial({
    map: glowTex,
    color: 0xffb85c,
    size: 0.14,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  }));
  group.add(new THREE.Points(emberGeo, emberMat));

  return {
    group,
    lights,
    environment: {
      background: new THREE.Color(0x1b1526),
      fog: new THREE.FogExp2(0x281e30, 0.032),
      exposure: 1.15,
      envMap,
      isDaylight: false
    },
    update(dt, elapsed) {
      if (disposed) return;
      for (let i = 0; i < brazierFlames.length; i++) {
        const bf = brazierFlames[i];
        const sc = 0.88 + Math.sin(elapsed * 9.5 + bf.phase) * 0.14 + Math.cos(elapsed * 15 + bf.phase) * 0.07;
        bf.sp.scale.set(0.9 * sc, 1.25 * sc, 1);
      }
      for (let i = 0; i < brazierLights.length; i++) {
        const bl = brazierLights[i];
        bl.pl.intensity = 2.0 + Math.sin(elapsed * 11 + bl.phase) * 0.38;
      }
      const ep = emberGeo.attributes.position.array;
      for (let i = 0; i < EMBER_COUNT; i++) {
        ep[i * 3 + 1] += dt * (0.28 + (i % 5) * 0.06);
        ep[i * 3] += Math.sin(elapsed + i) * dt * 0.14;
        if (ep[i * 3 + 1] > 4.4) ep[i * 3 + 1] = 0.1;
      }
      emberGeo.attributes.position.needsUpdate = true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (let i = 0; i < lights.length; i++) {
        lights[i].shadow?.map?.dispose?.();
      }
      geos.forEach(g => g.dispose());
      mats.forEach(m => m.dispose());
      texs.forEach(t => t.dispose());
      if (pmremRT) {
        pmremRT.dispose();
        pmremRT = null;
      }
    }
  };
}
