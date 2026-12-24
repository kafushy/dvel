// Thin Stage Manager (v0.6): renderer, camera, duelGroup orbit rig, ribbons, VFX, swap & dispose
import { INNER_S, stanceMod } from './config.js';
import { getArenaEntry } from './scenes/registry.js';
import { getModelEntry } from './models/registry.js';

export const DUEL_RADIUS = 1.85;
export const CAMERA_ORBIT_RADIUS = 3.88;

const OPP_BASE_X = 0.0;
const OPP_BASE_Z = -1.85;
const PLY_BASE_X = -1.02;
const PLY_BASE_Z = 1.48;

const BASE_CAM_POS = { x: 0.46, y: 2.02, z: 3.85 };
const BASE_CAM_LOOK = { x: 0.0, y: 1.12, z: -1.75 };

// Single source of truth in duelGroup local coordinates (3 -> -X left, 5 -> +X right)
export function getSegmentDuelPos(seg, isPlayer) {
  const anchorX = isPlayer ? PLY_BASE_X : OPP_BASE_X;
  const anchorZ = isPlayer ? PLY_BASE_Z - 0.72 : OPP_BASE_Z + 1.02;
  const span = isPlayer ? 0.54 : 1.05;
  const yScale = isPlayer ? 0.56 : 1.0;

  if (!seg || seg === 'null') {
    return new THREE.Vector3(anchorX + (isPlayer ? 0.42 : 0.52), 0.50, anchorZ - (isPlayer ? -0.10 : 0.42));
  }
  if (seg === '3') return new THREE.Vector3(anchorX - span, 1.38, anchorZ);
  if (seg === '5') return new THREE.Vector3(anchorX + span, 1.38, anchorZ);
  if (seg === '2') return new THREE.Vector3(anchorX, 1.38 + 0.80 * yScale, anchorZ);
  if (seg === '4') return new THREE.Vector3(anchorX, 1.38 - 0.76 * yScale, anchorZ);
  return new THREE.Vector3(anchorX, 1.38, anchorZ + (isPlayer ? -0.14 : 0.18));
}

// Unified +Z forward convention: tiltX > 0 leans toward local +Z on both models.
// tiltZ stores visual duel-rig counter-balance roll (-0.22 on stance 3, +0.22 on stance 5);
// player slot (root.rotation.y = Math.PI) negates tiltZ when applying torso.rotation.z.
function getStancePoseParams(st, isPlayer) {
  const dirZ = isPlayer ? -1 : 1;
  if (st === '3') return { dx: -0.82, dz: 0.0, pelY: 0.86, tiltX: 0.0, tiltZ: -0.22 };
  if (st === '5') return { dx: 0.82, dz: 0.0, pelY: 0.86, tiltX: 0.0, tiltZ: 0.22 };
  if (st === '2') return { dx: 0.0, dz: 0.62 * dirZ, pelY: 0.80, tiltX: 0.36, tiltZ: 0.0 };
  if (st === '4') return { dx: 0.0, dz: -0.54 * dirZ, pelY: 0.90, tiltX: -0.32, tiltZ: 0.0 };
  return { dx: 0.0, dz: 0.0, pelY: 0.94, tiltX: 0.0, tiltZ: 0.0 };
}

function easeInOutQuad(t) {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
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
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
  );
  sp.scale.set(0.28, 0.28, 1);
  return sp;
}

// Collect unique MeshStandardMaterials so hit flashes & trim glow work on any Contract-B model
function collectModelMaterials(model) {
  const bodyStdMats = new Set();
  const weaponEmissiveMats = new Set();
  const tipObj = model.anchors?.weaponTip || null;

  model.root.traverse(obj => {
    if (obj.isMesh && obj.material && obj.material.isMeshStandardMaterial) {
      bodyStdMats.add(obj.material);
    }
  });
  if (model.anchors?.weaponPivot) {
    model.anchors.weaponPivot.traverse(obj => {
      if (obj === tipObj) return;
      if (obj.isMesh && obj.material && obj.material.isMeshStandardMaterial && obj.material.metalness >= 0.5) {
        weaponEmissiveMats.add(obj.material);
      }
    });
  }

  const bodyArr = Array.from(bodyStdMats).map(mat => ({
    mat,
    baseEmissive: mat.emissive.getHex(),
    baseIntensity: mat.emissiveIntensity
  }));
  const weaponArr = Array.from(weaponEmissiveMats);
  return { bodyArr, weaponArr };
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
  let currentPlayerOpacity = initialCfg.playerOpacity ?? 0.42;
  let isDaylightArena = false;

  let activeArena = null;
  let activeArenaId = null;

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

  // Carved 5-segment ground stance ring under opponent
  const oppRingGroup = new THREE.Group();
  oppRingGroup.position.set(OPP_BASE_X, 0.025, OPP_BASE_Z);
  const oppRingSegs = {};
  const oppRingGeos = [];
  const oppRingMats = [];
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
    const edgeGeo = new THREE.EdgesGeometry(geo);
    const edgeMat = new THREE.LineBasicMaterial({ color: 0xd4a656, transparent: true, opacity: 0.45 });
    m.add(new THREE.LineSegments(edgeGeo, edgeMat));
    oppRingGroup.add(m);
    oppRingSegs[id] = m;
    oppRingGeos.push(geo, edgeGeo);
    oppRingMats.push(mat, edgeMat);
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
      m.material.opacity = on ? (isDaylightArena ? 0.94 : 0.88) : (incoming ? 0.48 : 0.22);
      m.material.color.setHex(on ? activeCol : (incoming ? 0xf5cc7a : 0x262030));
      m.material.emissive.setHex(on ? activeCol : (incoming ? 0xd4a656 : 0x100c18));
      m.material.emissiveIntensity = on ? (0.95 + flipPulse * 0.55) : (incoming ? 0.42 : 0.06);
    });
  }

  // World-space blade ribbons, numbered waypoints, progress bead, and endpoint parry ring
  function createArcViz(isPlayer) {
    const grp = new THREE.Group();
    let tube = null;
    let outlineTube = null;
    let activeCurve = null;
    let lastKey = '';
    let daylight = false;
    const sprites = [];

    const beadGeo = new THREE.SphereGeometry(isPlayer ? 0.055 : 0.095, 12, 10);
    const beadMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const bead = new THREE.Mesh(beadGeo, beadMat);
    bead.visible = false;
    grp.add(bead);

    const beadOutlineGeo = new THREE.RingGeometry(isPlayer ? 0.055 : 0.092, isPlayer ? 0.078 : 0.125, 16);
    const beadOutlineMat = new THREE.MeshBasicMaterial({
      color: 0x0f0c18,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthTest: false
    });
    const beadOutline = new THREE.Mesh(beadOutlineGeo, beadOutlineMat);
    beadOutline.visible = false;
    grp.add(beadOutline);

    const endRingGeo = new THREE.RingGeometry(0.16, 0.23, 28);
    const endRingMat = new THREE.MeshBasicMaterial({
      color: 0xf5cc7a,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthTest: false
    });
    const endRing = new THREE.Mesh(endRingGeo, endRingMat);
    endRing.visible = false;
    grp.add(endRing);

    const endBackGeo = new THREE.RingGeometry(0.14, 0.252, 28);
    const endBackMat = new THREE.MeshBasicMaterial({
      color: 0x0f0c18,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthTest: false
    });
    const endBack = new THREE.Mesh(endBackGeo, endBackMat);
    endBack.visible = false;
    grp.add(endBack);

    duelGroup.add(grp);

    function clearDynamic() {
      if (tube) {
        tube.geometry.dispose();
        tube.material.dispose();
        grp.remove(tube);
        tube = null;
      }
      if (outlineTube) {
        outlineTube.geometry.dispose();
        outlineTube.material.dispose();
        grp.remove(outlineTube);
        outlineTube = null;
      }
      activeCurve = null;
      while (sprites.length) {
        const s = sprites.pop();
        s.material.map.dispose();
        s.material.dispose();
        grp.remove(s);
      }
      bead.visible = false;
      beadOutline.visible = false;
      endRing.visible = false;
      endBack.visible = false;
      lastKey = '';
    }

    return {
      setDaylight(next) {
        if (daylight !== Boolean(next)) {
          daylight = Boolean(next);
          clearDynamic();
        }
      },
      update(showArcs, seq, stage, progress, isStrikePhase, timeSec) {
        if (!showArcs || !seq || seq.length === 0 || (stage !== 'DRAWING' && stage !== 'LOCKED')) {
          if (lastKey !== '') clearDynamic();
          return;
        }
        const isLock = stage === 'LOCKED';
        const colHex = daylight
          ? (isPlayer ? (isLock ? '#0284c7' : '#0369a1') : (isLock ? '#b91c1c' : '#b45309'))
          : (isPlayer ? (isLock ? '#7dd3fc' : '#4cc9f0') : (isLock ? '#ff4d3d' : '#f5cc7a'));
        const key = `${seq.join('')}|${stage}|${isStrikePhase ? 1 : 0}|${daylight ? 1 : 0}`;

        if (key !== lastKey) {
          clearDynamic();
          lastKey = key;
          const pts = seq.map(s => getSegmentDuelPos(s, isPlayer));
          const rad = isPlayer ? 0.02 : 0.036;
          if (pts.length >= 2) {
            activeCurve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.22);
            const segs = Math.max(12, pts.length * 10);
            if (daylight) {
              outlineTube = new THREE.Mesh(
                new THREE.TubeGeometry(activeCurve, segs, rad + 0.012, 8, false),
                new THREE.MeshBasicMaterial({
                  color: 0x0f0c18,
                  transparent: true,
                  opacity: isStrikePhase ? 0.62 : 0.45
                })
              );
              grp.add(outlineTube);
            }
            tube = new THREE.Mesh(
              new THREE.TubeGeometry(activeCurve, segs, rad, 8, false),
              new THREE.MeshBasicMaterial({
                color: new THREE.Color(colHex),
                transparent: true,
                opacity: daylight
                  ? (isStrikePhase ? 0.98 : (isLock ? 0.86 : 0.68))
                  : (isStrikePhase ? 0.94 : (isLock ? 0.72 : 0.46))
              })
            );
            grp.add(tube);
          }
          if (!isPlayer) {
            const lastSpriteStroke = daylight ? '#f5cc7a' : '#f5cc7a';
            pts.forEach((p, idx) => {
              const sp = createNumSprite(String(idx + 1), idx === pts.length - 1 ? lastSpriteStroke : colHex);
              sp.position.copy(p);
              sp.position.z += 0.14;
              grp.add(sp);
              sprites.push(sp);
            });
          }
        }

        const lastPt = getSegmentDuelPos(seq[seq.length - 1], isPlayer);
        if (!isPlayer) {
          endRingMat.color.setHex(daylight ? 0xb45309 : 0xf5cc7a);
          endRing.visible = true;
          endRing.position.copy(lastPt);
          endRing.position.z += 0.12;
          endRing.lookAt(tmpCamWorld);
          const pulse = 1.0 + 0.18 * Math.sin(timeSec * 11);
          endRing.scale.set(pulse, pulse, 1);

          endBack.visible = daylight;
          if (daylight) {
            endBack.position.copy(endRing.position);
            endBack.lookAt(tmpCamWorld);
            endBack.scale.set(pulse, pulse, 1);
          }
        }

        if (isStrikePhase) {
          bead.visible = true;
          if (activeCurve) {
            bead.position.copy(activeCurve.getPoint(THREE.MathUtils.clamp(progress, 0, 1)));
          } else {
            bead.position.copy(lastPt);
          }
          beadOutline.visible = daylight;
          if (daylight) {
            beadOutline.position.copy(bead.position);
            beadOutline.lookAt(tmpCamWorld);
          }
        } else {
          bead.visible = false;
          beadOutline.visible = false;
        }
      },
      dispose() {
        clearDynamic();
        beadGeo.dispose();
        beadMat.dispose();
        beadOutlineGeo.dispose();
        beadOutlineMat.dispose();
        endRingGeo.dispose();
        endRingMat.dispose();
        endBackGeo.dispose();
        endBackMat.dispose();
      }
    };
  }

  const oppArc = createArcViz(false);
  const playerArc = createArcViz(true);

  // Arena mount & dispose
  function disposeActiveArena() {
    if (!activeArena) return;
    if (activeArena.group) scene.remove(activeArena.group);
    if (activeArena.lights) {
      if (Array.isArray(activeArena.lights)) {
        activeArena.lights.forEach(l => scene.remove(l));
      } else {
        scene.remove(activeArena.lights);
      }
    }
    if (activeArena.environment?.envMap && scene.environment === activeArena.environment.envMap) {
      scene.environment = null;
    }
    activeArena.dispose?.();
    activeArena = null;
    activeArenaId = null;
  }

  function setArena(id) {
    const entry = getArenaEntry(id);
    if (!entry) return false;
    if (activeArenaId === entry.id && activeArena) return true;

    disposeActiveArena();

    const next = entry.create({
      renderer,
      duelRadius: DUEL_RADIUS,
      cameraOrbitRadius: CAMERA_ORBIT_RADIUS
    });
    if (next.group) scene.add(next.group);
    if (next.lights) {
      if (Array.isArray(next.lights)) {
        next.lights.forEach(l => scene.add(l));
      } else {
        scene.add(next.lights);
      }
    }

    const env = next.environment || {};
    scene.background = env.background || null;
    scene.fog = env.fog || null;
    renderer.toneMappingExposure = typeof env.exposure === 'number' ? env.exposure : 1.15;
    scene.environment = env.envMap || null;

    isDaylightArena = Boolean(env.isDaylight);
    oppArc.setDaylight(isDaylightArena);
    playerArc.setDaylight(isDaylightArena);

    activeArena = next;
    activeArenaId = entry.id;
    return true;
  }

  // Fighter rig slot wrapper (root rotated: opponent 0, player Math.PI; weaponPivot sibling in duelGroup)
  function createRigSlot(isPlayer) {
    const baseX = isPlayer ? PLY_BASE_X : OPP_BASE_X;
    const baseZ = isPlayer ? PLY_BASE_Z : OPP_BASE_Z;
    return {
      isPlayer,
      baseX,
      baseZ,
      modelId: null,
      model: null,
      matCache: null,
      curPos: new THREE.Vector3(baseX, 0, baseZ),
      curTiltX: 0,
      curTiltZ: 0,
      curPelvisY: 0.94,
      curTipDuel: getSegmentDuelPos(null, isPlayer)
    };
  }

  const oppRig = createRigSlot(false);
  const playerRig = createRigSlot(true);

  function disposeRigModel(slot) {
    if (!slot.model) return;
    if (slot.model.root) duelGroup.remove(slot.model.root);
    if (slot.model.anchors?.weaponPivot) duelGroup.remove(slot.model.anchors.weaponPivot);
    slot.model.dispose?.();
    slot.model = null;
    slot.matCache = null;
    slot.modelId = null;
  }

  function setFighterModel(role, id) {
    if (role !== 'player' && role !== 'opponent') return false;
    const isPlayer = role === 'player';
    const slot = isPlayer ? playerRig : oppRig;
    const entry = getModelEntry(id);
    if (!entry) return false;
    if (slot.modelId === entry.id && slot.model) return true;

    disposeRigModel(slot);

    const model = entry.create({
      role,
      opacity: isPlayer ? currentPlayerOpacity : 1.0
    });
    model.root.rotation.set(0, isPlayer ? Math.PI : 0, 0);
    model.root.position.set(slot.curPos.x, 0, slot.curPos.z);
    duelGroup.add(model.root);

    if (model.anchors?.weaponPivot) {
      duelGroup.add(model.anchors.weaponPivot);
    }

    slot.model = model;
    slot.modelId = entry.id;
    slot.matCache = collectModelMaterials(model);
    model.setOpacity?.(isPlayer ? currentPlayerOpacity : 1.0);
    return true;
  }

  // Sparks and shockwave rings (parented to duelGroup so VFX orbit with fighters)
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
    const model = rig.model;
    if (!model) return;
    const anchors = model.anchors;

    // 1. Body posture tracks the 400ms moveTrans (zero instant snapping)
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

    // Canonical +Z forward: opponent yaw 0, player yaw PI (negate duel-rig tiltZ on player slot)
    const localTiltZ = rig.isPlayer ? -rig.curTiltZ : rig.curTiltZ;
    model.root.position.set(rig.curPos.x, 0, rig.curPos.z);
    model.root.rotation.y = rig.isPlayer ? Math.PI : 0;

    if (anchors.hips) anchors.hips.position.y = rig.curPelvisY;
    if (anchors.torso) anchors.torso.rotation.set(rig.curTiltX, 0, localTiltZ);

    const squat = (0.94 - rig.curPelvisY) * 2.7;
    const lStep = isPivoting ? stepSin * 0.19 * pivotAmp : 0;
    const rStep = -lStep;
    if (anchors.leftLeg) {
      anchors.leftLeg.hip.rotation.x = -squat * 0.65 + lStep;
      anchors.leftLeg.knee.rotation.x = Math.max(0, squat * 1.05 + Math.abs(lStep) * 0.55);
    }
    if (anchors.rightLeg) {
      anchors.rightLeg.hip.rotation.x = -squat * 0.50 + rStep;
      anchors.rightLeg.knee.rotation.x = Math.max(0, squat * 0.85 + Math.abs(rStep) * 0.55);
    }

    // Delegate cape / sash / cloth secondary motion to model.update()
    model.update?.(dt, timeSec, {
      tiltX: rig.curTiltX,
      tiltZ: localTiltZ,
      orbitOmegaDeg: rig.isPlayer ? -orbitOmegaDeg : orbitOmegaDeg,
      stance: f.stance,
      stage: f.stage
    });

    // Hit flash & midpoint move cue applied across standard materials
    const moveCue = f.moveFlipCue > 0 ? f.moveFlipCue / 0.22 : 0;
    const hitActive = f.hitFlash > 0;
    if (rig.matCache) {
      for (let i = 0; i < rig.matCache.bodyArr.length; i++) {
        const entry = rig.matCache.bodyArr[i];
        if (hitActive) {
          entry.mat.emissive.setHex(0xe63946);
          entry.mat.emissiveIntensity = 0.95;
        } else if (moveCue > 0 && entry.mat.metalness >= 0.78) {
          entry.mat.emissive.setHex(0xf5cc7a);
          entry.mat.emissiveIntensity = moveCue * 0.72;
        } else {
          entry.mat.emissive.setHex(entry.baseEmissive);
          entry.mat.emissiveIntensity = entry.baseIntensity;
        }
      }
    }

    // 2. Detached weapon target (Rayman-style in duelGroup space for 100% 3/5 screen parity)
    const drawCue = f.drawFlipCue > 0 ? f.drawFlipCue / 0.16 : 0;
    let targetBladeEmissive = 0.05;
    let targetEdgeOpacity = 0.14;

    if (f.stage === 'LOCKED' && f.activeAttack && f.activeAttack.phase === 'strike') {
      const seq = f.activeAttack.seq;
      const prog = THREE.MathUtils.clamp(1 - f.lockTimer / Math.max(0.01, f.activeAttack.stats.speed), 0, 1);
      if (seq.length === 1) {
        tmpTargetPos.copy(getSegmentDuelPos(seq[0], rig.isPlayer));
      } else {
        const curve = new THREE.CatmullRomCurve3(seq.map(s => getSegmentDuelPos(s, rig.isPlayer)), false, 'centripetal', 0.22);
        tmpTargetPos.copy(curve.getPoint(prog));
      }
      targetBladeEmissive = 0.88;
      targetEdgeOpacity = 0.96;
    } else if (f.drawTrans) {
      const dtObj = f.drawTrans;
      const t = easeInOutQuad(dtObj.elapsedMs / Math.max(1, dtObj.durMs));
      tmpFromPos.copy(getSegmentDuelPos(dtObj.from, rig.isPlayer));
      tmpToPos.copy(getSegmentDuelPos(dtObj.to, rig.isPlayer));
      tmpTargetPos.copy(tmpFromPos).lerp(tmpToPos, t);

      const guardActive = f.swordGuard !== null;
      targetBladeEmissive = (guardActive ? 0.44 : 0.14) + drawCue * 0.48;
      targetEdgeOpacity = (guardActive ? 0.68 : 0.24) + drawCue * 0.28;
    } else if (f.swordGuard !== null) {
      tmpTargetPos.copy(getSegmentDuelPos(f.swordGuard, rig.isPlayer));
      targetBladeEmissive = 0.48 + drawCue * 0.42;
      targetEdgeOpacity = 0.72 + drawCue * 0.22;
    } else {
      tmpTargetPos.copy(getSegmentDuelPos(null, rig.isPlayer));
    }

    if (rig.matCache && !hitActive) {
      for (let i = 0; i < rig.matCache.weaponArr.length; i++) {
        rig.matCache.weaponArr[i].emissiveIntensity = targetBladeEmissive;
      }
    }
    if (anchors.bladeEdge?.material) {
      anchors.bladeEdge.material.opacity = targetEdgeOpacity;
    }
    if (anchors.weaponTip) {
      const tipScale = 1.0 + drawCue * 0.65;
      anchors.weaponTip.scale.set(tipScale, tipScale, tipScale);
    }

    if (!rig.isPlayer) lastOppTargetX = tmpTargetPos.x;

    const bladeFollow = f.drawTrans || (f.stage === 'LOCKED' && f.activeAttack?.phase === 'strike')
      ? Math.min(1, dt * 36)
      : Math.min(1, dt * 20);
    rig.curTipDuel.lerp(tmpTargetPos, bladeFollow);

    tmpHandPos.set(
      rig.curPos.x + (rig.isPlayer ? 0.28 : 0.34),
      rig.curPelvisY + 0.34,
      rig.curPos.z + (rig.isPlayer ? -0.18 : 0.24)
    );
    if (anchors.weaponPivot) {
      anchors.weaponPivot.position.copy(tmpHandPos);
      tmpDir.copy(rig.curTipDuel).sub(tmpHandPos);
      if (tmpDir.lengthSq() > 0.0001) {
        tmpDir.normalize();
        anchors.weaponPivot.quaternion.setFromUnitVectors(UP_AXIS, tmpDir);
      }
    }
  }

  function render(state, cfg, dt, timeSec) {
    activeArena?.update?.(dt, timeSec);

    duelGroup.rotation.y = state.orbitAngle;
    lastOrbitDeg = ((state.orbitAngle * 180) / Math.PI) % 360;
    const anyMove = state.player.moveTrans !== null || state.opponent.moveTrans !== null;
    orbitStepPhase += dt * (Math.abs(state.orbitOmegaDeg) * 0.24 + (anyMove ? 6.2 : 0.01));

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
    const tipObj = oppRig.model?.anchors?.weaponTip;
    if (tipObj) {
      tipObj.getWorldPosition(tmpTipDuel);
      duelGroup.worldToLocal(tmpTipDuel);
    } else {
      tmpTipDuel.copy(oppRig.curTipDuel);
    }
    return {
      targetX: lastOppTargetX,
      tipX: tmpTipDuel.x,
      orbitDeg: lastOrbitDeg
    };
  }

  // Initial mount from config defaults
  setArena(initialCfg.defaultArena || 'pantheon');
  setFighterModel('opponent', initialCfg.defaultOppModel || 'knight');
  setFighterModel('player', initialCfg.defaultPlayerModel || 'knight');

  updateViewport();
  window.addEventListener('resize', updateViewport);

  return {
    render,
    setPlayerOpacity(op) {
      currentPlayerOpacity = op;
      playerRig.model?.setOpacity?.(op);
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
    setArena,
    setFighterModel,
    destroy() {
      window.removeEventListener('resize', updateViewport);
      disposeActiveArena();
      disposeRigModel(oppRig);
      disposeRigModel(playerRig);
      oppArc.dispose();
      playerArc.dispose();
      oppRingGeos.forEach(g => g.dispose());
      oppRingMats.forEach(m => m.dispose());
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
      sparkGeo.dispose();
    }
  };
}
