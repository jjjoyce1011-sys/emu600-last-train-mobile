import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { cloneSkinnedHand } from '../core/assetLoader.js?v=v02p6e';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const easeOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

// Single drop-in asset constant: prioritizes teammate-authored crowbar GLB copied from Documents!
export const CROWBAR_MODEL_URL = './assets/props/crowbar_teammate.glb';
const HAND_MODEL_URL = './assets/props/black_giant_hand.glb?v=act5v2';

// Deterministic hash & 2D smooth value noise for repeatable realistic rusted-iron PBR textures
function hash2(ix, iy, seed = 1337) {
  let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function tileNoise2D(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % period) + period) % period;
  const y0 = ((iy % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2(x0, y0, seed);
  const b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed);
  const d = hash2(x1, y1, seed);
  return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
}

function tileFbm(u, v, basePeriod, seed) {
  let sum = 0;
  let amp = 0.52;
  let freq = basePeriod;
  let norm = 0;
  for (let o = 0; o < 4; o++) {
    sum += tileNoise2D(u, v, freq, seed + o * 79) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/**
 * Generates seamless PBR weathered red-paint + humid iron-rust texture maps
 * ("生鏽效果請AI輔助") faithful to teammate's crimson base color while reading crisply
 * under both Day C daylight and Night / Dark-Red carriage lighting.
 */
function createCrowbarRustMaps() {
  const size = 512;
  const cAlb = document.createElement('canvas');
  const cRgh = document.createElement('canvas');
  const cMet = document.createElement('canvas');
  const cBmp = document.createElement('canvas');
  cAlb.width = cAlb.height = cRgh.width = cRgh.height = cMet.width = cMet.height = cBmp.width = cBmp.height = size;

  const ctxAlb = cAlb.getContext('2d');
  const ctxRgh = cRgh.getContext('2d');
  const ctxMet = cMet.getContext('2d');
  const ctxBmp = cBmp.getContext('2d');

  const imgAlb = ctxAlb.createImageData(size, size);
  const imgRgh = ctxRgh.createImageData(size, size);
  const imgMet = ctxMet.createImageData(size, size);
  const imgBmp = ctxBmp.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      const macro = tileFbm(u, v, 6, 17);
      const mid = tileFbm(u, v, 14, 91);
      const streak = tileFbm(u * 0.65, v * 2.4, 8, 211);
      const grit = tileNoise2D(u, v, 64, 409);

      // Rust patch mask (concentrated organic patches + vertical water-rust streaks)
      const rustField = macro * 0.58 + mid * 0.27 + streak * 0.15;
      const rustMask = clamp((rustField - 0.45) / 0.24, 0, 1);
      const heavyRust = clamp((rustField - 0.58) / 0.18, 0, 1);

      // Scraped bare steel spots where old red paint flaked off at rust borders
      const chipBand = clamp(1 - Math.abs(rustField - 0.44) / 0.045, 0, 1) * (0.45 + 0.55 * mid);
      const scratch = clamp((tileNoise2D(u * 1.5, v * 6.0, 24, 701) - 0.78) / 0.18, 0, 1) * 0.55;
      const steelMask = clamp(chipBand * 0.72 + scratch * (1 - heavyRust), 0, 1);

      // 1) Base weathered crimson paint (honors teammate's deep red baseColorFactor)
      const paintVar = 0.84 + mid * 0.24 + (grit - 0.5) * 0.10;
      let r = 138 * paintVar;
      let g = 24 * paintVar;
      let b = 22 * paintVar;

      // 2) Blend scraped bare gunmetal steel
      const st = 104 + grit * 34;
      r = r * (1 - steelMask) + st * steelMask;
      g = g * (1 - steelMask) + (st + 3) * steelMask;
      b = b * (1 - steelMask) + (st + 7) * steelMask;

      // 3) Blend multi-tone humid iron oxide rust (deep brown scale -> burnt orange oxide)
      const rustTone = clamp(mid * 0.7 + grit * 0.3, 0, 1);
      const rRust = 68 + rustTone * 96 + heavyRust * 18;
      const gRust = 30 + rustTone * 44 + heavyRust * 10;
      const bRust = 18 + rustTone * 16;
      r = r * (1 - rustMask) + rRust * rustMask;
      g = g * (1 - rustMask) + gRust * rustMask;
      b = b * (1 - rustMask) + bRust * rustMask;

      // Subtle dark pitting pores inside heavy rust
      const pit = heavyRust * clamp((0.32 - grit) / 0.32, 0, 1);
      r *= 1 - pit * 0.45;
      g *= 1 - pit * 0.45;
      b *= 1 - pit * 0.45;

      imgAlb.data[idx] = clamp(Math.round(r), 0, 255);
      imgAlb.data[idx + 1] = clamp(Math.round(g), 0, 255);
      imgAlb.data[idx + 2] = clamp(Math.round(b), 0, 255);
      imgAlb.data[idx + 3] = 255;

      // Roughness: bare steel ~0.30, worn red paint ~0.50, oxidized rust ~0.90
      const rough = clamp(0.50 * (1 - steelMask) + 0.28 * steelMask + rustMask * 0.44 + (grit - 0.5) * 0.08, 0.22, 0.96);
      const rghByte = Math.round(rough * 255);
      imgRgh.data[idx] = imgRgh.data[idx + 1] = imgRgh.data[idx + 2] = rghByte;
      imgRgh.data[idx + 3] = 255;

      // Metalness: exposed steel ~0.86, painted iron ~0.38, oxide rust ~0.10
      const metal = clamp((0.38 * (1 - steelMask) + 0.86 * steelMask) * (1 - rustMask * 0.78), 0.08, 0.90);
      const metByte = Math.round(metal * 255);
      imgMet.data[idx] = imgMet.data[idx + 1] = imgMet.data[idx + 2] = metByte;
      imgMet.data[idx + 3] = 255;

      // Bump: flaking paint edge raised, pitted heavy rust recessed, metal grain fine
      const bumpVal = clamp(0.58 - rustMask * 0.18 - pit * 0.34 + chipBand * 0.20 + (grit - 0.5) * 0.14, 0, 1);
      const bmpByte = Math.round(bumpVal * 255);
      imgBmp.data[idx] = imgBmp.data[idx + 1] = imgBmp.data[idx + 2] = bmpByte;
      imgBmp.data[idx + 3] = 255;
    }
  }

  ctxAlb.putImageData(imgAlb, 0, 0);
  ctxRgh.putImageData(imgRgh, 0, 0);
  ctxMet.putImageData(imgMet, 0, 0);
  ctxBmp.putImageData(imgBmp, 0, 0);

  const setupTex = (canvas, isColor) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };

  return {
    map: setupTex(cAlb, true),
    roughnessMap: setupTex(cRgh, false),
    metalnessMap: setupTex(cMet, false),
    bumpMap: setupTex(cBmp, false)
  };
}

/**
 * Recomputes distortion-free proportional box-projected UVs and tip/hook wear vertex colors
 * in memory on the loaded mesh (leaves the teammate's original .glb file 100% untouched!).
 */
function enhanceTeammateCrowbarGeometry(mesh) {
  const geom = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
  geom.computeVertexNormals();
  const pos = geom.attributes.position;
  const nrm = geom.attributes.normal;
  const sx = Math.abs(mesh.scale.x) || 1;
  const sy = Math.abs(mesh.scale.y) || 1;
  const sz = Math.abs(mesh.scale.z) || 1;

  const uvs = new Float32Array(pos.count * 2);
  const cols = new Float32Array(pos.count * 3);
  const uvScale = 0.28; // Balanced rust patch scale along the ~11.5-unit scaled crowbar

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * sx;
    const y = pos.getY(i) * sy;
    const z = pos.getZ(i) * sz;
    const nx = Math.abs(nrm.getX(i));
    const ny = Math.abs(nrm.getY(i));
    const nz = Math.abs(nrm.getZ(i));

    let u, v;
    if (nx >= ny && nx >= nz) {
      u = z * uvScale;
      v = y * uvScale;
    } else if (nz >= nx && nz >= ny) {
      u = x * uvScale;
      v = y * uvScale;
    } else {
      u = x * uvScale;
      v = z * uvScale;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;

    // Subtle forged wear gradient: slightly darker corroded iron near gooseneck hook & chisel ends
    const tipWear = y > 8.4 ? clamp((y - 8.4) / 1.4, 0, 1) : (y < -0.4 ? clamp((-0.4 - y) / 1.4, 0, 1) : 0);
    cols[i * 3] = 1.0 - tipWear * 0.14;
    cols[i * 3 + 1] = 1.0 - tipWear * 0.10;
    cols[i * 3 + 2] = 1.0 - tipWear * 0.08;
  }

  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  mesh.geometry = geom;
}

function createImpactSparkTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 3, 64, 64, 60);
  g.addColorStop(0, 'rgba(255,245,215,1)');
  g.addColorStop(0.28, 'rgba(255,145,56,0.85)');
  g.addColorStop(0.62, 'rgba(220,38,24,0.38)');
  g.addColorStop(1, 'rgba(120,10,8,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);

  // Crisp metallic spark streaks
  ctx.strokeStyle = 'rgba(255,235,190,0.92)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * 10, 64 + Math.sin(a) * 10);
    ctx.lineTo(64 + Math.cos(a) * 52, 64 + Math.sin(a) * 52);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * v0.2 Phase 1 — Standalone First-Person Crowbar Combat System & 1-Car Prototype Arena:
 *   1. Camera-parented First-Person Crowbar Viewmodel (reuses existing `assets/props/crowbar.glb`,
 *      ready for 1-line swap when teammate provides a newer crowbar model).
 *   2. 3-Phase alternating diagonal swing animation (Windup -> Active Hit Window -> Recovery),
 *      Hitstop freeze (45ms), camera recoil kick, 3D spark impact sprite, & crosshair hit flash.
 *   3. Isolated 1-Car Combat Sandbox (`carIndex = 6`) with 6 independently-rigged 17-bone
 *      Giant Black Hands (Left, Right, Low, Ceiling, 2-hit stagger test) + 1 E-clearable
 *      Crowbar Barricade, leaving the existing 16-car Act 5 chase & 7-act story 100% untouched!
 */
export async function loadCrowbarCombatSystem(scene, camera, gameplayConfig, materialLib, loadCtx = null) {
  const loader = new GLTFLoader();
  const carCenters = gameplayConfig?.carriage?.carCenters || [];
  const PROTO_CAR_IDX = 6; // Reuses Car 5-3 visual slot strictly when phase === 'combat_proto'
  const centerZ = carCenters[PROTO_CAR_IDX] ?? -94.8;
  const carZ = (lz) => centerZ + lz;

  // --- 1. First-Person Crowbar Viewmodel attached cleanly to Camera ---
  const vmRoot = new THREE.Group();
  vmRoot.name = 'FirstPerson_Crowbar_Viewmodel';
  vmRoot.visible = false;
  camera.add(vmRoot);

  const vmSwingPivot = new THREE.Group();
  vmSwingPivot.name = 'Crowbar_SwingPivot';
  vmRoot.add(vmSwingPivot);

  let crowbarLoaded = false;
  let crowbarMeshCount = 0;
  try {
    const cbGltf = loadCtx && !loadCtx.legacyLoad
      ? await loadCtx.loadGltf(`${CROWBAR_MODEL_URL}?v=tm1`, { priority: 45, weight: 0.5, stageLabel: '正在載入互動道具模型…' })
      : await loader.loadAsync(`${CROWBAR_MODEL_URL}?v=tm1`);
    const cbScene = cbGltf.scene;
    cbScene.name = 'Crowbar_Model_Instance';
    const rustMaps = createCrowbarRustMaps();
    cbScene.traverse((obj) => {
      if (!obj.isMesh) return;
      crowbarMeshCount++;
      obj.castShadow = false;
      obj.receiveShadow = true;
      obj.frustumCulled = false;

      // In-memory box-projected UVs + wear gradient (preserves teammate .glb untouched on disk!)
      enhanceTeammateCrowbarGeometry(obj);

      // Realistic rusted painted-steel PBR material ("生鏽效果請AI輔助") balanced for Day C & Night/Red lights
      const rustedMat = new THREE.MeshStandardMaterial({
        name: 'Crowbar_Teammate_RustedSteel',
        color: new THREE.Color('#ffffff'),
        map: rustMaps.map,
        roughnessMap: rustMaps.roughnessMap,
        roughness: 1.0,
        metalnessMap: rustMaps.metalnessMap,
        metalness: 1.0,
        bumpMap: rustMaps.bumpMap,
        bumpScale: 0.008,
        vertexColors: true,
        side: THREE.DoubleSide,
        emissive: new THREE.Color('#1f0e0a'),
        emissiveIntensity: 0.18
      });
      obj.material = rustedMat;
    });

    // Teammate GLB scaled bounds: X[-0.36..+0.36], Y[-1.75..+9.79] (H=11.54), Z[-0.57..+1.54]
    // Gooseneck hook sits at top (+Y) curling toward +Z; scale to ~0.51m real crowbar length,
    // rotate 180deg around Y so curved hook points UP (+Y) & FORWARD (-Z), and align lower-third shaft grip at pivot!
    cbScene.scale.setScalar(0.044);
    cbScene.rotation.set(0, Math.PI, 0);
    cbScene.position.set(0, -0.10, 0);
    vmSwingPivot.add(cbScene);
    crowbarLoaded = true;
  } catch (err) {
    console.warn('[CrowbarCombat] Failed to load teammate crowbar GLB:', err);
  }

  // Dedicated subtle viewmodel fill light (zero shadow, tiny 1.15m radius so rust & steel edges read cleanly in dark/red lighting!)
  const vmRimLight = new THREE.PointLight('#ffe0cf', 0.42, 1.15, 2.0);
  vmRimLight.position.set(0.18, -0.05, -0.22);
  vmRoot.add(vmRimLight);

  // Reusable 3D hit impact spark sprite in world space
  const sparkMat = new THREE.SpriteMaterial({
    map: createImpactSparkTexture(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const impactSpark = new THREE.Sprite(sparkMat);
  impactSpark.name = 'Crowbar_ImpactSpark';
  impactSpark.visible = false;
  impactSpark.scale.set(0.55, 0.55, 1);
  scene.add(impactSpark);

  // --- 2. Standalone 1-Car Combat Prototype Arena (6 Rigged 17-Bone Hands + 1 Test Barrier) ---
  const protoRoot = new THREE.Group();
  protoRoot.name = 'V02_CombatProto_Arena';
  protoRoot.visible = false;
  scene.add(protoRoot);

  // Shared materials for test barrier (preserves exact existing crowbar barricade visuals!)
  const metalMat = materialLib?.materials?.mat_door_steel
    ? materialLib.materials.mat_door_steel.clone()
    : new THREE.MeshStandardMaterial({ color: '#8e9290', metalness: 0.78, roughness: 0.44 });
  const darkBracketMat = new THREE.MeshStandardMaterial({ color: '#2b2e31', metalness: 0.6, roughness: 0.62 });
  const cautionTapeMat = new THREE.MeshStandardMaterial({
    color: '#c98e1a',
    emissive: '#3a1a04',
    emissiveIntensity: 0.35,
    roughness: 0.7
  });

  // Build 1 E-clearable crowbar barricade at far end of test car (`localZ = -5.45`)
  const protoBarrierGroup = new THREE.Group();
  protoBarrierGroup.name = 'CombatProto_Barrier_1';
  const barrierWorldZ = carZ(-5.45);
  protoBarrierGroup.position.set(0, 0, barrierWorldZ);
  protoRoot.add(protoBarrierGroup);

  const bPivot = new THREE.Group();
  bPivot.position.set(0, 1.02, 0);
  bPivot.rotation.set(0.12, 0.06, 0.38);
  protoBarrierGroup.add(bPivot);
  const railGeo = new THREE.CylinderGeometry(0.017, 0.017, 2.08, 10);
  railGeo.rotateZ(Math.PI / 2);
  for (let r = 0; r < 5; r++) {
    const bar = new THREE.Mesh(railGeo, metalMat);
    bar.position.set(0, 0, -0.18 + r * 0.09);
    bPivot.add(bar);
  }
  const brkGeo = new THREE.BoxGeometry(0.05, 0.06, 0.44);
  for (const bx of [-0.78, 0, 0.78]) {
    const brk = new THREE.Mesh(brkGeo, darkBracketMat);
    brk.position.set(bx, 0, 0);
    bPivot.add(brk);
  }
  const tape = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.06, 0.02), cautionTapeMat);
  tape.position.set(0, 0.96, 0.24);
  tape.rotation.z = -0.10;
  protoBarrierGroup.add(tape);

  const protoBarrier = {
    cfg: {
      id: 'cp_bar_1',
      carIndex: PROTO_CAR_IDX,
      localZ: -5.45,
      blockHalfZ: 0.50,
      interactReachZ: 1.95,
      clearSeconds: 0.75
    },
    worldZ: barrierWorldZ,
    group: protoBarrierGroup,
    pivot: bPivot,
    cleared: false,
    clearing: false,
    clearTime: 0
  };

  function setProtoBarrierProgress(u, shake = 0) {
    const c = clamp(u, 0, 1);
    const e = c * c * (3 - 2 * c);
    protoBarrier.pivot.position.set(e * 0.96 + shake, 1.02 - e * 0.48, -e * 0.22);
    protoBarrier.pivot.rotation.set(0.12 + e * 0.25, 0.06 + e * 0.55, 0.38 - e * 0.92);
    protoBarrier.group.visible = c < 0.99;
  }

  // Build 6 Rigged 17-Bone Combat Test Hands inside this single carriage
  const protoHandSpecs = [
    { id: 'cp_left_1',  localZ:  3.0, kind: 'left',  side: -1, maxHp: 1, safeXThreshold:  0.14, hint: '左鍵／V 揮撬棍擊退左側怪手（或按 D 閃避）' },
    { id: 'cp_right_1', localZ:  1.1, kind: 'right', side:  1, maxHp: 1, safeXThreshold: -0.14, hint: '左鍵／V 揮撬棍擊退右側怪手（或按 A 閃避）' },
    { id: 'cp_low_1',   localZ: -0.7, kind: 'low',   side: -1, maxHp: 1, safeJumpY: 0.22,       hint: '左鍵／V 向下擊退低處怪手（或 Space 跳躍）' },
    { id: 'cp_left_2',  localZ: -2.2, kind: 'left',  side: -1, maxHp: 2, safeXThreshold:  0.14, hint: '強化怪手（需連擊 2 下擊退！）' },
    { id: 'cp_high_1',  localZ: -3.5, kind: 'high',  side:  0, maxHp: 1,                        hint: '左鍵／V 向上擊退天花板怪手（或 C/Ctrl 蹲下）' },
    { id: 'cp_right_2', localZ: -4.5, kind: 'right', side:  1, maxHp: 1, safeXThreshold: -0.14, hint: '擊退門前最後一隻怪手，再按 E 破障！' }
  ];

  const lowStripGeo = new THREE.BoxGeometry(1.42, 0.014, 0.24);
  const lowStripMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff2918'),
    transparent: true,
    opacity: 0.34,
    depthWrite: false
  });

  let handBuffer = null;
  let handTemplate = null;
  let protoBonesPerHand = 0;
  let protoClipNames = [];
  try {
    if (loadCtx && !loadCtx.legacyLoad) {
      handTemplate = await loadCtx.loadGiantHandTemplate({ priority: 35 });
    } else {
      const res = await fetch(HAND_MODEL_URL, { cache: 'no-store' });
      if (res.ok) handBuffer = await res.arrayBuffer();
    }
  } catch (err) {
    console.warn('[CrowbarCombat] Failed to fetch black_giant_hand.glb:', err);
  }

  const protoHands = [];
  for (let i = 0; i < protoHandSpecs.length; i++) {
    const cfg = protoHandSpecs[i];
    const wrapper = new THREE.Group();
    wrapper.name = `CombatProto_Hand_${cfg.id}`;
    protoRoot.add(wrapper);

    // Individual material clone per hand so hit-flash highlights ONLY the struck hand!
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#09080c'),
      emissive: new THREE.Color('#2a0505'),
      emissiveIntensity: 0.28,
      roughness: 0.34,
      metalness: 0.18
    });

    const floorStrip = new THREE.Mesh(lowStripGeo, lowStripMat);
    floorStrip.visible = false;
    protoRoot.add(floorStrip);

    let mixer = null;
    const actions = {};
    let boneCount = 0;

    if (handTemplate) {
      const model = cloneSkinnedHand(handTemplate, mat);
      model.traverse((obj) => {
        if (obj.isBone) boneCount++;
      });
      wrapper.add(model);
      mixer = new THREE.AnimationMixer(model);
      for (const clip of handTemplate.animations || []) {
        actions[clip.name] = mixer.clipAction(clip);
      }
      if (i === 0) {
        protoBonesPerHand = boneCount;
        protoClipNames = Object.keys(actions);
      }
      if (actions.Twitch) {
        actions.Twitch.setLoop(THREE.LoopRepeat);
        actions.Twitch.play();
      }
    } else if (handBuffer) {
      const parsed = await loader.parseAsync(handBuffer.slice(0), '');
      const model = parsed.scene;
      model.traverse((obj) => {
        if (obj.isMesh) {
          obj.material = mat;
          obj.castShadow = false;
          obj.receiveShadow = true;
          obj.frustumCulled = false;
        }
        if (obj.isBone) boneCount++;
      });
      wrapper.add(model);
      mixer = new THREE.AnimationMixer(model);
      for (const clip of parsed.animations || []) {
        actions[clip.name] = mixer.clipAction(clip);
      }
      if (i === 0) {
        protoBonesPerHand = boneCount;
        protoClipNames = Object.keys(actions);
      }
      if (actions.Twitch) {
        actions.Twitch.setLoop(THREE.LoopRepeat);
        actions.Twitch.play();
      }
    }

    protoHands.push({
      cfg,
      worldZ: carZ(cfg.localZ),
      wrapper,
      mat,
      floorStrip,
      mixer,
      actions,
      activeClip: 'Twitch',
      extend: 0,
      hp: cfg.maxHp,
      state: 'idle', // 'idle' | 'active' | 'staggered' | 'grabbing' | 'repelled'
      staggerTimer: 0,
      hitFlashTimer: 0,
      repelTimer: 0,
      lungePlayed: false,
      hitCenter: new THREE.Vector3(0, 1.2, carZ(cfg.localZ))
    });
  }

  function playProtoClip(hand, clipName, loopMode = THREE.LoopRepeat, timeScale = 1.0) {
    if (!hand.mixer || !hand.actions[clipName]) return;
    if (hand.activeClip === clipName && hand.actions[clipName].isRunning()) {
      hand.actions[clipName].timeScale = timeScale;
      return;
    }
    const prev = hand.actions[hand.activeClip];
    const next = hand.actions[clipName];
    next.reset();
    next.setLoop(loopMode, loopMode === THREE.LoopOnce ? 1 : Infinity);
    next.clampWhenFinished = loopMode === THREE.LoopOnce;
    next.timeScale = timeScale;
    next.play();
    if (prev && prev !== next) prev.crossFadeTo(next, 0.12, false);
    hand.activeClip = clipName;
  }

  function positionProtoHand(hand, totalTime) {
    const { cfg, worldZ, extend, staggerTimer } = hand;
    const w = hand.wrapper;
    const easeExt = extend * extend * (3 - 2 * extend);
    const sway = Math.sin(totalTime * 4.2 + worldZ) * 0.032;
    const recoilShake = staggerTimer > 0 ? Math.sin(totalTime * 68) * 0.08 * (staggerTimer / 0.36) : 0;
    const staggerPull = staggerTimer > 0 ? 0.32 * (staggerTimer / 0.36) : 0;
    const effExt = clamp(easeExt - staggerPull, 0, 1);

    if (cfg.kind === 'low') {
      const s = cfg.side < 0 ? -1 : 1;
      const startX = s * 2.42;
      const endX = s * 1.44;
      w.position.set(startX + (endX - startX) * effExt, 0.22 + sway * 0.25 + recoilShake, worldZ);
      w.rotation.set(0.06, s < 0 ? -Math.PI / 2 : Math.PI / 2, Math.PI + sway * 0.5 + recoilShake * 2.0);
      w.scale.setScalar(1.28);
      hand.floorStrip.visible = extend > 0.15 && hand.state !== 'repelled';
      hand.floorStrip.position.set(0, 0.012, worldZ);
      hand.hitCenter.set(s * (0.42 * effExt), 0.36, worldZ);
    } else if (cfg.kind === 'high') {
      const startY = 3.45;
      const endY = 2.48;
      w.position.set(sway * 1.1 + recoilShake, startY + (endY - startY) * effExt, worldZ);
      w.rotation.set(-Math.PI / 2 + recoilShake * 2.0, 0, sway * 0.8);
      w.scale.setScalar(1.06);
      hand.floorStrip.visible = false;
      hand.hitCenter.set(0, 1.48 + (1 - effExt) * 0.65, worldZ);
    } else if (cfg.kind === 'left') {
      const startX = -2.42;
      const endX = -1.44;
      w.position.set(startX + (endX - startX) * effExt, 1.32 + sway + recoilShake, worldZ);
      w.rotation.set(0.06 + recoilShake * 2.4, -Math.PI / 2, -0.35 + sway * 0.5);
      w.scale.setScalar(1.14);
      hand.floorStrip.visible = false;
      hand.hitCenter.set(-0.48 + (1 - effExt) * -0.5, 1.28, worldZ);
    } else {
      const startX = 2.42;
      const endX = 1.44;
      w.position.set(startX + (endX - startX) * effExt, 1.30 + sway + recoilShake, worldZ);
      w.rotation.set(0.06 + recoilShake * 2.4, Math.PI / 2, 0.35 + sway * 0.5);
      w.scale.setScalar(1.14);
      hand.floorStrip.visible = false;
      hand.hitCenter.set(0.48 + (1 - effExt) * 0.5, 1.28, worldZ);
    }
  }

  // --- 3. Crowbar Swing State Machine & Hit Detection ---
  const SWING_WINDUP = 0.07;
  const SWING_ACTIVE = 0.13;
  const SWING_RECOVERY = 0.24;
  const SWING_TOTAL = SWING_WINDUP + SWING_ACTIVE + SWING_RECOVERY; // 0.44s

  const swingState = {
    active: false,
    t: 0,
    dir: 1, // Alternates +1 (right-to-left diagonal) and -1 (left-to-right backhand)
    hitTargetsThisSwing: new Set(),
    hitstopTimer: 0,
    hitConfirmTimer: 0,
    sparkTimer: 0,
    kickPitch: 0,
    kickYaw: 0,
    kickRoll: 0,
    totalSwings: 0,
    totalHits: 0,
    totalRepels: 0,
    lastResult: 'idle'
  };

  const tmpCamPos = new THREE.Vector3();
  const tmpCamDir = new THREE.Vector3();
  const tmpToTarget = new THREE.Vector3();

  function triggerSwing(audio) {
    if (swingState.active) return false;
    swingState.active = true;
    swingState.t = 0;
    swingState.dir = swingState.totalSwings % 2 === 0 ? 1 : -1;
    swingState.hitTargetsThisSwing.clear();
    swingState.totalSwings++;
    swingState.lastResult = 'swinging';
    audio?.playCrowbarSwing?.();
    return true;
  }

  function triggerImpactFeedback(hitPos, repelled, resultLabel, audio) {
    swingState.hitstopTimer = 0.048; // Crisp 48ms impact freeze-frame!
    swingState.hitConfirmTimer = 0.22;
    swingState.totalHits++;

    // Camera impact punch proportional to swing direction
    swingState.kickPitch = 0.028;
    swingState.kickYaw = -0.026 * swingState.dir;
    swingState.kickRoll = 0.042 * swingState.dir;

    // World-space spark flash right at the hand impact zone
    impactSpark.position.copy(hitPos);
    impactSpark.visible = true;
    sparkMat.opacity = 1.0;
    swingState.sparkTimer = 0.16;

    if (repelled) {
      swingState.totalRepels++;
    }
    swingState.lastResult = resultLabel;
    audio?.playCrowbarHitHand?.(repelled);
  }

  function applyHandHit(hand, audio) {
    hand.hp = Math.max(0, hand.hp - 1);
    hand.hitFlashTimer = 0.20;

    const repelled = hand.hp <= 0;
    let label;
    if (repelled) {
      hand.state = 'repelled';
      hand.staggerTimer = 0;
      hand.repelTimer = 7.5; // Auto-respawn in 1-car sandbox after 7.5s (or instant with R!)
      label = `REPEL:${hand.cfg.id}`;
      playProtoClip(hand, 'Retract', THREE.LoopOnce, 1.55);
    } else {
      hand.state = 'staggered';
      hand.staggerTimer = 0.40;
      label = `STAGGER:${hand.cfg.id}(hp=${hand.hp})`;
      playProtoClip(hand, 'Retract', THREE.LoopOnce, 1.35);
    }
    triggerImpactFeedback(hand.hitCenter, repelled, label, audio);
    return repelled;
  }

  function evaluateSwingHits(audio, targetList = protoHands, onExternalHit = null) {
    if (!targetList || targetList.length === 0) return;
    camera.getWorldPosition(tmpCamPos);
    camera.getWorldDirection(tmpCamDir);

    const REACH_MIN = 0.32;
    const REACH_MAX_BASE = 2.35; // Generous 2.35m melee reach inside narrow EMU600 aisle!
    const MIN_CONE_DOT_BASE = 0.56; // ~±56° wide horizontal melee arc
    const MIN_CONE_DOT_VERTICAL = 0.42; // Mobile-friendly wider vertical cone for ceiling/floor hands (no crouch/jump required!)

    for (const h of targetList) {
      const targetId = h.cfg?.id || h.id;
      if (!targetId || swingState.hitTargetsThisSwing.has(targetId)) continue;
      if (h.state === 'repelled' || h.extend < 0.28) continue;

      const isVerticalHand = h.cfg?.kind === 'high' || h.cfg?.kind === 'low';
      const maxReach = isVerticalHand ? 2.50 : REACH_MAX_BASE;
      const minDot = isVerticalHand ? MIN_CONE_DOT_VERTICAL : MIN_CONE_DOT_BASE;

      tmpToTarget.copy(h.hitCenter).sub(tmpCamPos);
      const dist = tmpToTarget.length();
      if (dist < REACH_MIN || dist > maxReach) continue;
      tmpToTarget.divideScalar(dist);
      const dot = tmpToTarget.dot(tmpCamDir);
      if (dot < minDot) continue;

      swingState.hitTargetsThisSwing.add(targetId);
      if (onExternalHit) {
        const res = onExternalHit(h);
        if (res) {
          triggerImpactFeedback(h.hitCenter, Boolean(res.repelled), res.label || `HIT:${targetId}`, audio);
        }
      } else {
        applyHandHit(h, audio);
      }
      break; // Crisp single primary target per frame (multi-hit still possible across active window if sweeping)
    }
  }

  function setProtoHandGrabbing(hand, isGrabbing) {
    if (!hand) return;
    if (isGrabbing) {
      hand.state = 'grabbing';
      playProtoClip(hand, 'Grab', THREE.LoopRepeat, 1.35);
    } else {
      hand.hp = 0;
      hand.state = 'repelled';
      hand.repelTimer = 7.5;
      playProtoClip(hand, 'Retract', THREE.LoopOnce, 1.55);
    }
  }

  function update(dt, totalTime, {
    showViewmodel = false,
    protoActive = false,
    externalTargets = null,
    onExternalHit = null,
    playerX = 0,
    playerZ = 0,
    isMoving = false,
    isSprinting = false,
    inQte = false,
    audio = null
  } = {}) {
    vmRoot.visible = Boolean(showViewmodel && crowbarLoaded);
    protoRoot.visible = Boolean(protoActive);

    // Decay impact spark & camera kick cleanly even during hitstop
    if (swingState.hitConfirmTimer > 0) {
      swingState.hitConfirmTimer = Math.max(0, swingState.hitConfirmTimer - dt);
    }
    if (swingState.sparkTimer > 0) {
      swingState.sparkTimer = Math.max(0, swingState.sparkTimer - dt);
      const u = swingState.sparkTimer / 0.16;
      sparkMat.opacity = u;
      impactSpark.scale.setScalar(0.45 + (1 - u) * 0.45);
      if (swingState.sparkTimer <= 0) impactSpark.visible = false;
    }
    const kickDecay = Math.exp(-16 * dt);
    swingState.kickPitch *= kickDecay;
    swingState.kickYaw *= kickDecay;
    swingState.kickRoll *= kickDecay;

    // Hitstop freeze frame (pauses weapon + hand motion for 48ms on impact for heavy steel crunch feel!)
    let animDt = dt;
    if (swingState.hitstopTimer > 0) {
      swingState.hitstopTimer = Math.max(0, swingState.hitstopTimer - dt);
      animDt = dt * 0.08;
    }

    // Update first-person crowbar viewmodel pose
    if (vmRoot.visible) {
      const bobFreq = isSprinting ? 11.5 : 7.8;
      const bobAmp = isMoving ? (isSprinting ? 0.022 : 0.013) : 0.003;
      const idleX = Math.cos(totalTime * (isMoving ? bobFreq * 0.5 : 1.7)) * bobAmp;
      const idleY = Math.abs(Math.sin(totalTime * (isMoving ? bobFreq : 1.7))) * bobAmp;

      // Base ready stance (lower-right viewport, curved hook angled naturally forward)
      let px = 0.28 + idleX;
      let py = -0.25 - idleY;
      let pz = -0.44;
      let rx = -0.24;
      let ry = 0.22;
      let rz = 0.14;

      if (swingState.active) {
        swingState.t += animDt;
        const t = swingState.t;
        const d = swingState.dir; // +1 right-to-left slash, -1 left-to-right backhand

        if (t < SWING_WINDUP) {
          const u = easeOut(t / SWING_WINDUP);
          px += 0.10 * d * u;
          py += 0.09 * u;
          pz += 0.05 * u;
          rx += 0.34 * u;
          ry -= 0.28 * d * u;
          rz -= 0.42 * d * u;
        } else if (t < SWING_WINDUP + SWING_ACTIVE) {
          const u = easeOut((t - SWING_WINDUP) / SWING_ACTIVE);
          // Fast diagonal slash across center of screen!
          px += (0.10 - 0.52 * u) * d;
          py += 0.09 - 0.16 * u;
          pz += 0.05 - 0.19 * Math.sin(u * Math.PI * 0.85);
          rx += 0.34 - 1.28 * u;
          ry += (-0.28 + 1.15 * u) * d;
          rz += (-0.42 + 1.55 * u) * d;

          // Active melee hit window! (Shared identically between Phase 1 prototype & official Car 5/6/7 hands!)
          if (!inQte) {
            if (protoActive) {
              evaluateSwingHits(audio, protoHands, null);
            } else if (externalTargets && externalTargets.length > 0) {
              evaluateSwingHits(audio, externalTargets, onExternalHit);
            }
          }
        } else if (t < SWING_TOTAL) {
          const u = easeOut((t - SWING_WINDUP - SWING_ACTIVE) / SWING_RECOVERY);
          px += (-0.42 * (1 - u)) * d;
          py += -0.07 * (1 - u);
          pz += -0.08 * (1 - u);
          rx += -0.94 * (1 - u);
          ry += (0.87 * (1 - u)) * d;
          rz += (1.13 * (1 - u)) * d;
        } else {
          swingState.active = false;
          swingState.t = 0;
          if (swingState.hitTargetsThisSwing.size === 0) {
            swingState.lastResult = 'whiff';
          }
        }
      }

      vmSwingPivot.position.set(px, py, pz);
      vmSwingPivot.rotation.set(rx, ry, rz);
    }

    // Update 1-car combat prototype arena hands
    if (!protoActive) return;

    for (const h of protoHands) {
      // Hit-flash emissive decay
      if (h.hitFlashTimer > 0) {
        h.hitFlashTimer = Math.max(0, h.hitFlashTimer - dt);
        const f = h.hitFlashTimer / 0.20;
        h.mat.emissive.setRGB(0.16 + f * 0.84, 0.02 + f * 0.30, 0.02 + f * 0.15);
        h.mat.emissiveIntensity = 0.28 + f * 2.1;
      } else {
        h.mat.emissive.set('#2a0505');
        h.mat.emissiveIntensity = 0.28;
      }

      if (h.staggerTimer > 0) {
        h.staggerTimer = Math.max(0, h.staggerTimer - animDt);
        if (h.staggerTimer <= 0 && h.state === 'staggered') {
          h.state = 'active';
          playProtoClip(h, 'Open', THREE.LoopRepeat, 1.3);
        }
      }

      const distZ = Math.abs(playerZ - h.worldZ);
      const nearZone = distZ < 5.6;

      if (h.state === 'repelled') {
        h.extend = clamp(h.extend - animDt * 3.6, 0, 1);
        h.repelTimer -= dt;
        if (h.repelTimer <= 0 && distZ > 2.2) {
          // Respawn hand cleanly when player steps back so single-car combat can be practiced endlessly
          h.hp = h.cfg.maxHp;
          h.state = 'idle';
          h.lungePlayed = false;
          playProtoClip(h, 'Twitch', THREE.LoopRepeat, 1.1);
        }
      } else if (h.state === 'grabbing') {
        h.extend = clamp(h.extend + animDt * 5.0, 0, 1);
        playProtoClip(h, 'Grab', THREE.LoopRepeat, 1.35);
      } else if (h.state === 'staggered') {
        h.extend = clamp(h.extend, 0.45, 1);
      } else if (nearZone) {
        h.extend = clamp(h.extend + animDt * 3.0, 0, 1);
        if (h.extend > 0.65 && h.state === 'idle') {
          h.state = 'active';
        }
        if (!h.lungePlayed && h.extend > 0.25) {
          h.lungePlayed = true;
          const pan = h.cfg.side < 0 ? -0.68 : h.cfg.side > 0 ? 0.68 : 0;
          audio?.playHandLunge?.(pan);
        }
        if (distZ < 3.4) {
          playProtoClip(h, 'Open', THREE.LoopRepeat, 1.25);
        } else {
          playProtoClip(h, 'Twitch', THREE.LoopRepeat, 1.15);
        }
      } else {
        h.extend = clamp(h.extend - animDt * 2.0, 0, 1);
        playProtoClip(h, 'Twitch', THREE.LoopRepeat, 1.0);
      }

      positionProtoHand(h, totalTime);
      h.wrapper.visible = h.extend > 0.02;
      if (!h.wrapper.visible) h.floorStrip.visible = false;
      if (h.mixer && h.wrapper.visible) {
        h.mixer.update(animDt);
      }
    }
  }

  function resetProtoArena() {
    protoBarrier.cleared = false;
    protoBarrier.clearing = false;
    protoBarrier.clearTime = 0;
    setProtoBarrierProgress(0, 0);

    for (const h of protoHands) {
      h.hp = h.cfg.maxHp;
      h.extend = 0;
      h.state = 'idle';
      h.staggerTimer = 0;
      h.hitFlashTimer = 0;
      h.repelTimer = 0;
      h.lungePlayed = false;
      h.wrapper.visible = false;
      h.floorStrip.visible = false;
      h.mat.emissive.set('#2a0505');
      h.mat.emissiveIntensity = 0.28;
      playProtoClip(h, 'Twitch', THREE.LoopRepeat, 1.0);
    }
    swingState.active = false;
    swingState.t = 0;
    swingState.hitstopTimer = 0;
    swingState.hitConfirmTimer = 0;
    swingState.sparkTimer = 0;
    swingState.kickPitch = 0;
    swingState.kickYaw = 0;
    swingState.kickRoll = 0;
    impactSpark.visible = false;
  }

  function getDebugStats() {
    const repelledCount = protoHands.filter((h) => h.state === 'repelled').length;
    const activeCount = protoHands.filter((h) => h.wrapper.visible && h.state !== 'repelled').length;
    return {
      crowbarModel: CROWBAR_MODEL_URL,
      crowbarLoaded,
      crowbarMeshCount,
      bonesPerHand: protoBonesPerHand,
      clipNames: protoClipNames,
      swings: swingState.totalSwings,
      hits: swingState.totalHits,
      repels: swingState.totalRepels,
      activeHands: activeCount,
      repelledHands: repelledCount,
      barrierCleared: protoBarrier.cleared,
      lastResult: swingState.lastResult
    };
  }

  return {
    protoCarIdx: PROTO_CAR_IDX,
    protoCenterZ: centerZ,
    protoHands,
    protoBarrier,
    setProtoBarrierProgress,
    setProtoHandGrabbing,
    triggerSwing,
    resetProtoArena,
    update,
    getCameraKick: () => ({
      pitch: swingState.kickPitch,
      yaw: swingState.kickYaw,
      roll: swingState.kickRoll
    }),
    isHitConfirmActive: () => swingState.hitConfirmTimer > 0,
    isSwinging: () => swingState.active,
    getHitstopScale: () => (swingState.hitstopTimer > 0 ? 0.08 : 1.0),
    getDebugStats
  };
}
