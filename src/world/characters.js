import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Normalizes any GLB character so its feet rest cleanly on Y=0 at targetHeight meters,
 * enables PBR shadows, and strips horizontal XZ root motion from Mixamo walk clips
 * so walking animations loop seamlessly in place while gameplay controls world motion.
 */
function normalizeCharacterGLB(gltf, targetHeight) {
  const wrapper = new THREE.Group();
  const model = gltf.scene;
  wrapper.add(model);

  model.traverse((o) => {
    if (!o.isMesh) return;
    // Strip broken/NaN Tripo tangent attributes (e.g. 坐_女.glb has 7,679 NaN tangents) so Three.js uses clean shader dFdx/dFdy normal mapping!
    if (o.geometry?.attributes?.tangent) {
      o.geometry.deleteAttribute('tangent');
    }
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false; // Prevent skinned mesh disappearing when root moves
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      if (typeof m.roughness === 'number' && m.roughness < 0.35) m.roughness = 0.65;
      if (typeof m.envMapIntensity === 'number') m.envMapIntensity = 0.72;
    }
  });

  // Measure actual world bounds and scale uniformly to targetHeight
  wrapper.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  box.getSize(size);
  if (size.y > 0.001) {
    const scale = targetHeight / size.y;
    model.scale.multiplyScalar(scale);
  }
  wrapper.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(model);
  model.position.y -= box2.min.y;

  // Strip horizontal XZ root-motion drift on Mixamo Hips position track
  const clips = (gltf.animations || []).map((rawClip) => {
    const clip = rawClip.clone();
    for (const track of clip.tracks) {
      if (track.name.includes('Hips') && track.name.endsWith('.position')) {
        const vals = track.values;
        if (vals.length >= 3) {
          const x0 = vals[0];
          const z0 = vals[2];
          for (let i = 0; i < vals.length; i += 3) {
            vals[i] = x0;
            vals[i + 2] = z0;
          }
        }
      }
    }
    return clip;
  });

  return { wrapper, model, clips };
}

/**
 * Applies a realistic seated head-bowed posture directly onto Yellow Raincoat's Mixamo bones
 * after the player gives up their seat in Act 1 (conical hat/hood naturally conceals face).
 */
function applyYellowSeatedPose(model) {
  const bones = {};
  model.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
  });

  const setRot = (name, rx, ry, rz) => {
    const b = bones[name];
    if (b) b.rotation.set(rx, ry, rz);
  };

  // Lower pelvis slightly onto EMU600 seat cushion (0.44m)
  if (bones['mixamorig:Hips']) {
    bones['mixamorig:Hips'].position.y *= 0.56;
    bones['mixamorig:Hips'].rotation.set(0.06, 0, 0);
  }
  setRot('mixamorig:LeftUpLeg', -1.42, 0.06, 0.04);
  setRot('mixamorig:RightUpLeg', -1.42, -0.06, -0.04);
  setRot('mixamorig:LeftLeg', 1.48, 0, 0);
  setRot('mixamorig:RightLeg', 1.48, 0, 0);
  setRot('mixamorig:LeftFoot', -0.08, 0, 0);
  setRot('mixamorig:RightFoot', -0.08, 0, 0);

  // Quiet slumped torso & bowed head
  setRot('mixamorig:Spine', 0.14, 0, 0);
  setRot('mixamorig:Spine1', 0.10, 0, 0);
  setRot('mixamorig:Neck', 0.24, 0, 0);
  setRot('mixamorig:Head', 0.30, 0, 0);

  // Arms resting calmly over lap
  setRot('mixamorig:LeftArm', 0.72, 0.15, -0.88);
  setRot('mixamorig:RightArm', 0.72, -0.15, 0.88);
  setRot('mixamorig:LeftForeArm', 0.25, 0.55, 0.15);
  setRot('mixamorig:RightForeArm', 0.25, -0.55, -0.15);
}

/**
 * Normalizes a static teammate passenger GLB template ONCE so feet rest cleanly on Y=0
 * at baseHeight meters, PBR roughness/metalness looks natural (never glossy plastic),
 * and shadows are enabled. Clones share Geometry and Texture memory across instances.
 */
function prepareTeammateTemplate(gltf, baseHeight) {
  const wrapper = new THREE.Group();
  const model = gltf.scene;
  wrapper.add(model);

  model.traverse((o) => {
    if (!o.isMesh) return;
    // Strip broken/NaN Tripo tangent attributes (e.g. 坐_女.glb has 7,679 NaN tangents) so Three.js uses clean shader dFdx/dFdy normal mapping!
    if (o.geometry?.attributes?.tangent) {
      o.geometry.deleteAttribute('tangent');
    }
    o.castShadow = true;
    o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      if (typeof m.roughness === 'number') m.roughness = Math.max(m.roughness, 0.62);
      if (typeof m.metalness === 'number') m.metalness = Math.min(m.metalness, 0.14);
      if (typeof m.envMapIntensity === 'number') m.envMapIntensity = 0.68;
    }
  });

  wrapper.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  box.getSize(size);
  if (size.y > 0.001) {
    const scale = baseHeight / size.y;
    model.scale.multiplyScalar(scale);
  }
  wrapper.updateMatrixWorld(true);
  const box2 = new THREE.Box3().setFromObject(model);
  model.position.y -= box2.min.y;

  return wrapper;
}

/**
 * Spawns an individualized clone from a normalized teammate passenger template.
 * Shares GPU Geometry, Texture maps, and cached tinted Material variants (zero duplicate texture uploads)
 * while allowing per-passenger visibility, subtle build/posture variety, and optional floor bag prop.
 */
function spawnTeammatePassenger(
  template,
  {
    id,
    modelKey,
    posture,
    carIndex,
    localZ,
    x,
    y = 0,
    z,
    rotY,
    heightScale = 1.0,
    widthScale = 1.0,
    tintHex = null,
    roughnessBoost = 0,
    castShadow = true,
    bagType = null
  },
  materialVariantCache,
  sharedBagAssets
) {
  const clone = template.clone(true);
  clone.name = id;
  clone.scale.set(heightScale * widthScale, heightScale, heightScale);
  clone.position.set(x, y, z);
  clone.rotation.y = rotY;
  clone.userData = {
    passengerId: id,
    modelKey,
    posture,
    carIndex,
    localZ,
    baseY: y,
    phase: Math.random() * Math.PI * 2
  };

  clone.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    o.castShadow = castShadow;
    o.receiveShadow = true;
    if (!tintHex && !roughnessBoost) return;

    const getVariantMat = (baseMat, matIdx) => {
      const key = `${modelKey}:${matIdx}:${tintHex || 'base'}:${roughnessBoost.toFixed(2)}`;
      if (materialVariantCache.has(key)) return materialVariantCache.get(key);
      const cm = baseMat.clone();
      if (tintHex) cm.color.multiply(new THREE.Color(tintHex));
      if (roughnessBoost && typeof cm.roughness === 'number') {
        cm.roughness = Math.min(0.92, Math.max(0.55, cm.roughness + roughnessBoost));
      }
      materialVariantCache.set(key, cm);
      return cm;
    };

    if (Array.isArray(o.material)) {
      o.material = o.material.map((m, i) => getVariantMat(m, i));
    } else {
      o.material = getVariantMat(o.material, 0);
    }
  });

  // Optional tiny commuter floor bag tucked neatly beside outer foot (parented to clone -> vanishes cleanly at night!)
  if (bagType && sharedBagAssets?.[bagType]) {
    const bag = sharedBagAssets[bagType].clone(true);
    // Template faces +Z; +X/+Z sits neatly by calf/bench edge without overlapping legs or adjacent seat
    bag.position.set(0.24, 0, 0.16);
    bag.rotation.y = bagType === 'briefcase' ? 0.12 : -0.18;
    clone.add(bag);
  }

  return clone;
}

export async function loadCharacters(scene, gameplayConfig, loadCtx = null) {
  const carCenters = gameplayConfig?.carriage?.carCenters || [0.0, -15.8, -31.6, -47.4];
  const carZ = (carIdx, localZ) => (carCenters[carIdx] ?? 0) + localZ;
  const loader = new GLTFLoader();
  const loadChar = (url, priority = 60, weight = 1.5) =>
    loadCtx && !loadCtx.legacyLoad
      ? loadCtx.loadGltf(url, { priority, weight, stageLabel: '正在載入乘客角色模型…' })
      : loader.loadAsync(url);
  const [
    yellowWalkGltf,
    yellowIdleGltf,
    yellowSeatedGltf,
    grandmaGltf,
    officeWorkerGltf,
    collegeStudentGltf,
    seatedFemaleGltf,
    seatedMaleGltf,
    hikerGltf
  ] = await Promise.all([
    loadChar('./assets/characters/yellow_raincoat_walk.glb', 66, 1.5),
    loadChar('./assets/characters/yellow_raincoat_idle.glb', 65, 1.5),
    loadChar('./assets/characters/yellow_raincoat_seated.glb', 64, 1.5),
    loadChar('./assets/characters/grandma_idle.glb', 63, 1.5),
    loadChar('./assets/characters/teammate_office_worker.glb?v=p4d', 62, 1.5),
    loadChar('./assets/characters/teammate_college_student.glb?v=p4d', 61, 1.5),
    loadChar('./assets/characters/teammate_seated_female.glb?v=p4d', 60, 1.5),
    loadChar('./assets/characters/teammate_seated_male.glb?v=p4d', 59, 1.5),
    loadChar('./assets/characters/teammate_hiker.glb?v=p4d', 58, 1.5)
  ]);

  const dayPassengersGroup = new THREE.Group();
  dayPassengersGroup.name = 'DaytimePassengersGroup';
  scene.add(dayPassengersGroup);

  // Per-car sub-groups inside dayPassengersGroup keep Car 1 / Car 2 / Car 3 isolated cleanly
  // while ensuring setNightMode(true) hides 100% of Car 3 passengers & accessories simultaneously.
  const carGroups = [0, 1, 2].map((idx) => {
    const g = new THREE.Group();
    g.name = `DayPassengers_Car${idx + 1}`;
    dayPassengersGroup.add(g);
    return g;
  });

  // Shared material variant cache & lightweight commuter floor-bag templates (zero extra texture uploads)
  const materialVariantCache = new Map();
  const makeBagTemplate = (w, h, d, colorHex, handleColorHex) => {
    const grp = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.84, metalness: 0.04 })
    );
    body.position.y = h * 0.5;
    body.receiveShadow = true;
    grp.add(body);
    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.42, 0.035, d * 0.16),
      new THREE.MeshStandardMaterial({ color: handleColorHex, roughness: 0.72, metalness: 0.12 })
    );
    handle.position.y = h + 0.017;
    grp.add(handle);
    return grp;
  };
  const sharedBagAssets = {
    tote_dark: makeBagTemplate(0.11, 0.27, 0.26, '#2d343d', '#1c2026'),
    tote_warm: makeBagTemplate(0.11, 0.25, 0.24, '#6b5c4d', '#493e33'),
    briefcase: makeBagTemplate(0.09, 0.24, 0.32, '#24272c', '#3c4048')
  };

  // 1. RETAINED FORMAL GLB #1: Yellow Raincoat Passenger (Act 1 — Walk / Relaxed Idle / Seated Bowed)
  const yellowWalk = normalizeCharacterGLB(yellowWalkGltf, 1.66);
  const yellowIdle = normalizeCharacterGLB(yellowIdleGltf, 1.66);
  const yellowSeated = normalizeCharacterGLB(yellowSeatedGltf, 1.30);

  const yellowMixer = new THREE.AnimationMixer(yellowWalk.model);
  let yellowWalkAction = null;
  if (yellowWalk.clips.length > 0) {
    yellowWalkAction = yellowMixer.clipAction(yellowWalk.clips[0]);
    yellowWalkAction.play();
    yellowMixer.update(0.35); // Advance out of bind A-pose immediately!
  }

  const yellowGroup = new THREE.Group();
  yellowGroup.name = 'YellowRaincoatActor';
  yellowGroup.add(yellowWalk.wrapper, yellowIdle.wrapper, yellowSeated.wrapper);
  yellowWalk.wrapper.visible = true;
  yellowIdle.wrapper.visible = false;
  yellowSeated.wrapper.visible = false;
  yellowGroup.position.set(0.02, 0, 5.25);
  yellowGroup.rotation.y = Math.PI;
  carGroups[0].add(yellowGroup);

  const yellow = { wrapper: yellowGroup, model: yellowWalk.model };
  let yellowMode = 'approaching';
  let yellowSettleTime = 0;

  // 2. RETAINED FORMAL GLB #2: Taiwanese Grandma (Act 2 Talkable Rider #2, Car 2 localZ=+1.30)
  const grandma = normalizeCharacterGLB(grandmaGltf, 1.56);
  grandma.wrapper.name = 'rider_grandma';
  const grandmaMixer = new THREE.AnimationMixer(grandma.model);
  if (grandma.clips.length > 0) {
    const idleAction = grandmaMixer.clipAction(grandma.clips[0]);
    idleAction.play();
  }
  grandma.wrapper.position.set(0.76, 0, carZ(1, 1.30));
  grandma.wrapper.rotation.y = -Math.PI / 2; // Standing on right side, facing aisle (-X)
  carGroups[1].add(grandma.wrapper);

  // 3. Phase 4D Teammate Passenger Templates (loaded ONCE each, shared geometry/textures across clones!)
  // All 5 teammate models face +Z natively -> left side uses +PI/2 (faces +X aisle), right side uses -PI/2 (faces -X aisle).
  // Seated models (seated_female 1.26m, seated_male 1.32m) have buttocks at Y≈0.34*H (~0.43-0.44m, flush on EMU600 bench)
  // and feet cleanly grounded at Y=0 with shins forward of the |X|=0.881m bench edge.
  const templates = {
    office_worker: prepareTeammateTemplate(officeWorkerGltf, 1.72),
    college_student: prepareTeammateTemplate(collegeStudentGltf, 1.68),
    seated_female: prepareTeammateTemplate(seatedFemaleGltf, 1.26),
    seated_male: prepareTeammateTemplate(seatedMaleGltf, 1.32),
    hiker: prepareTeammateTemplate(hikerGltf, 1.72)
  };

  const standingBreatheNodes = [];
  const passengerRegistry = [
    { id: 'YellowRaincoatActor', modelKey: 'yellow_raincoat_formal', posture: 'animated_3state', carIndex: 0, node: yellowGroup },
    { id: 'rider_grandma', modelKey: 'grandma_idle_formal', posture: 'standing_animated', carIndex: 1, node: grandma.wrapper }
  ];

  const addTeammate = (modelKey, spec) => {
    const node = spawnTeammatePassenger(
      templates[modelKey],
      {
        ...spec,
        modelKey,
        z: carZ(spec.carIndex, spec.localZ)
      },
      materialVariantCache,
      sharedBagAssets
    );
    (carGroups[spec.carIndex] || dayPassengersGroup).add(node);
    if (spec.posture === 'standing') {
      standingBreatheNodes.push(node);
    }
    passengerRegistry.push({
      id: spec.id,
      modelKey,
      posture: spec.posture,
      carIndex: spec.carIndex,
      localZ: spec.localZ,
      node
    });
    return node;
  };

  // --- CAR 1 (carIdx=0): Rush-Hour Taiwanese Commuter Car (18 Seated + 4 Standing + Yellow Raincoat = 23 total) ---
  // EMU600 seat cushions: Rear Priority [+5.94,+6.51], Rear-Mid [+1.26,+1.83,+2.40,+2.97,+3.54],
  // Front-Mid [-1.26,-1.83,-2.40,-2.97,-3.54], Front Priority [-5.94,-6.51].
  // Player sits at Left (-0.98, +2.50); Yellow Raincoat approaches down X=+0.06 (Z=+5.35 -> +2.52) and sits at (-0.92, +2.50).
  // Left Rear Priority
  addTeammate('seated_male',     { id: 'car1_seat_l1',   posture: 'seated',   carIndex: 0, localZ:  5.96, x: -0.91, rotY:  Math.PI / 2 + 0.04, heightScale: 0.99, widthScale: 1.02, tintHex: '#eef1f5', castShadow: false });
  addTeammate('seated_female',   { id: 'car1_seat_lp2',  posture: 'seated',   carIndex: 0, localZ:  6.52, x: -0.90, rotY:  Math.PI / 2 - 0.05, heightScale: 0.96, widthScale: 0.98, tintHex: '#e4ddd6', castShadow: false });
  // Left Rear-Mid (leaves exact clearance around player/Yellow seat at Z=+2.50 with NO obvious empty seat!)
  addTeammate('seated_female',   { id: 'car1_seat_lm1',  posture: 'seated',   carIndex: 0, localZ:  3.24, x: -0.90, rotY:  Math.PI / 2 - 0.06, heightScale: 0.98, widthScale: 0.99, tintHex: '#e6e1dc', bagType: 'tote_warm', castShadow: false });
  addTeammate('seated_male',     { id: 'car1_seat_lm2',  posture: 'seated',   carIndex: 0, localZ:  1.84, x: -0.91, rotY:  Math.PI / 2 + 0.05, heightScale: 1.01, widthScale: 1.00, tintHex: '#dde3eb', castShadow: true });
  addTeammate('seated_female',   { id: 'car1_seat_lm3',  posture: 'seated',   carIndex: 0, localZ:  1.28, x: -0.90, rotY:  Math.PI / 2 - 0.04, heightScale: 0.95, widthScale: 0.97, tintHex: '#f1ebe4', castShadow: false });
  // Left Front-Mid (4 of 5 seats occupied, cleanly clear of vertical stanchion poles at Z=-0.98!)
  addTeammate('seated_male',     { id: 'car1_seat_lf1',  posture: 'seated',   carIndex: 0, localZ: -1.34, x: -0.91, rotY:  Math.PI / 2 + 0.05, heightScale: 0.98, widthScale: 0.98, tintHex: '#e2e6ec', castShadow: false });
  addTeammate('seated_female',   { id: 'car1_seat_l2',   posture: 'seated',   carIndex: 0, localZ: -1.94, x: -0.90, rotY:  Math.PI / 2 - 0.05, heightScale: 0.99, widthScale: 1.00, tintHex: '#f5f0ea', bagType: 'tote_dark', castShadow: true });
  addTeammate('seated_male',     { id: 'car1_seat_lf3',  posture: 'seated',   carIndex: 0, localZ: -2.54, x: -0.91, rotY:  Math.PI / 2 + 0.03, heightScale: 1.02, widthScale: 1.03, tintHex: '#d9dfe6', castShadow: false });
  addTeammate('seated_female',   { id: 'car1_seat_l3',   posture: 'seated',   carIndex: 0, localZ: -3.16, x: -0.90, rotY:  Math.PI / 2 - 0.06, heightScale: 0.96, widthScale: 0.97, tintHex: '#e8e2db', castShadow: false });
  // Left Front Priority
  addTeammate('seated_male',     { id: 'car1_seat_lfp1', posture: 'seated',   carIndex: 0, localZ: -6.00, x: -0.91, rotY:  Math.PI / 2 + 0.04, heightScale: 1.00, widthScale: 1.01, tintHex: '#e3e7ec', castShadow: false });

  // Right Rear Priority
  addTeammate('seated_male',     { id: 'car1_seat_rp1',  posture: 'seated',   carIndex: 0, localZ:  6.02, x:  0.91, rotY: -Math.PI / 2 - 0.05, heightScale: 1.01, widthScale: 1.01, tintHex: '#e0e5eb', castShadow: false });
  // Right Rear-Mid (ALL 5 seats directly across from seated player occupied -> zero empty seats in sight, clean stanchion clearance!)
  addTeammate('seated_female',   { id: 'car1_seat_r1',   posture: 'seated',   carIndex: 0, localZ:  3.52, x:  0.90, rotY: -Math.PI / 2 + 0.05, heightScale: 0.97, widthScale: 0.98, tintHex: '#f2eae7', castShadow: true });
  addTeammate('seated_male',     { id: 'car1_seat_rm2',  posture: 'seated',   carIndex: 0, localZ:  2.96, x:  0.91, rotY: -Math.PI / 2 - 0.04, heightScale: 1.02, widthScale: 1.02, tintHex: '#d8dfe8', bagType: 'briefcase', castShadow: true });
  addTeammate('seated_female',   { id: 'car1_seat_rm3',  posture: 'seated',   carIndex: 0, localZ:  2.40, x:  0.90, rotY: -Math.PI / 2 + 0.06, heightScale: 0.95, widthScale: 0.96, tintHex: '#e2dbd2', castShadow: true });
  addTeammate('seated_male',     { id: 'car1_seat_r2',   posture: 'seated',   carIndex: 0, localZ:  1.84, x:  0.91, rotY: -Math.PI / 2 - 0.05, heightScale: 0.99, widthScale: 1.00, tintHex: '#ebeef2', castShadow: true });
  addTeammate('seated_female',   { id: 'car1_seat_rm5',  posture: 'seated',   carIndex: 0, localZ:  1.28, x:  0.90, rotY: -Math.PI / 2 + 0.03, heightScale: 1.00, widthScale: 0.99, tintHex: '#dbd4cd', castShadow: false });
  // Right Front-Mid (4 seats occupied, shifted cleanly clear of vertical stanchion at Z=-0.98!)
  addTeammate('seated_female',   { id: 'car1_seat_rf1',  posture: 'seated',   carIndex: 0, localZ: -1.34, x:  0.90, rotY: -Math.PI / 2 - 0.05, heightScale: 0.98, widthScale: 0.98, tintHex: '#ede7e1', castShadow: false });
  addTeammate('seated_male',     { id: 'car1_seat_r3',   posture: 'seated',   carIndex: 0, localZ: -1.94, x:  0.91, rotY: -Math.PI / 2 + 0.04, heightScale: 1.01, widthScale: 1.02, tintHex: '#dde3e9', bagType: 'tote_dark', castShadow: false });
  addTeammate('seated_female',   { id: 'car1_seat_rf3',  posture: 'seated',   carIndex: 0, localZ: -2.54, x:  0.90, rotY: -Math.PI / 2 - 0.04, heightScale: 0.96, widthScale: 0.97, tintHex: '#f0ebe6', castShadow: false });
  addTeammate('seated_male',     { id: 'car1_seat_rf4',  posture: 'seated',   carIndex: 0, localZ: -3.16, x:  0.91, rotY: -Math.PI / 2 + 0.05, heightScale: 0.99, widthScale: 0.99, tintHex: '#e4e8ee', castShadow: false });
  // Right Front Priority
  addTeammate('seated_female',   { id: 'car1_seat_rfp1', posture: 'seated',   carIndex: 0, localZ: -6.02, x:  0.90, rotY: -Math.PI / 2 - 0.03, heightScale: 0.97, widthScale: 0.98, tintHex: '#e6e1db', castShadow: false });

  // Car 1 Standing Commuters centered inside Side-Door Bays (|X| = 0.96..0.98 -> arms stay inside door bay, zero stanchion/knee overlap!)
  addTeammate('college_student', { id: 'car1_stand_r0',  posture: 'standing', carIndex: 0, localZ:  4.80, x:  0.98, rotY: -Math.PI / 2 - 0.08, heightScale: 0.98, widthScale: 0.96, tintHex: '#e5e9ef', castShadow: false });
  addTeammate('office_worker',   { id: 'car1_stand_r1',  posture: 'standing', carIndex: 0, localZ:  0.02, x:  0.98, rotY: -Math.PI / 2 + 0.04, heightScale: 1.00, widthScale: 0.96, tintHex: '#ebeff2', castShadow: true });
  addTeammate('college_student', { id: 'car1_stand_l0',  posture: 'standing', carIndex: 0, localZ: -0.02, x: -0.98, rotY:  Math.PI / 2 - 0.06, heightScale: 0.96, widthScale: 0.96, tintHex: '#ece7e2', castShadow: false });
  addTeammate('office_worker',   { id: 'car1_stand_l1',  posture: 'standing', carIndex: 0, localZ: -4.80, x: -0.98, rotY:  Math.PI / 2 + 0.04, heightScale: 0.99, widthScale: 0.96, tintHex: '#e0e6ec', castShadow: false });

  // --- CAR 2 (carIdx=1): Moderate Daytime Commuter Car (4 Core Talkable NPCs incl. Grandma + 8 Background = 12 total) ---
  // 4 Core Interactive Talkable Riders (positions, IDs, and E-key dialogue 100% preserved & unobstructed!)
  addTeammate('seated_male',     { id: 'rider_weather',  posture: 'seated',   carIndex: 1, localZ:  3.30, x: -0.91, rotY:  Math.PI / 2, heightScale: 1.00, castShadow: true });
  addTeammate('college_student', { id: 'rider_mountain', posture: 'standing', carIndex: 1, localZ: -1.70, x: -0.78, rotY:  Math.PI / 2, heightScale: 1.00, castShadow: true });
  addTeammate('office_worker',   { id: 'rider_station',  posture: 'standing', carIndex: 1, localZ: -3.50, x:  0.72, rotY: -Math.PI / 2, heightScale: 1.00, castShadow: true });
  // 8 Moderate Background Riders (well-spaced from all 4 core NPCs and doorways)
  addTeammate('seated_male',     { id: 'car2_bg_lp1',    posture: 'seated',   carIndex: 1, localZ:  6.04, x: -0.91, rotY:  Math.PI / 2 + 0.05, heightScale: 0.98, widthScale: 0.99, tintHex: '#dfe5ec', castShadow: false });
  addTeammate('seated_female',   { id: 'car2_bg_r1',     posture: 'seated',   carIndex: 1, localZ:  3.55, x:  0.90, rotY: -Math.PI / 2 - 0.04, heightScale: 0.99, widthScale: 0.98, tintHex: '#f0ece8', bagType: 'tote_warm', castShadow: false });
  addTeammate('seated_male',     { id: 'car2_bg_r2',     posture: 'seated',   carIndex: 1, localZ:  2.42, x:  0.91, rotY: -Math.PI / 2 + 0.06, heightScale: 1.01, widthScale: 1.01, tintHex: '#e2e6eb', castShadow: false });
  addTeammate('seated_female',   { id: 'car2_bg_lm1',    posture: 'seated',   carIndex: 1, localZ:  1.42, x: -0.90, rotY:  Math.PI / 2 - 0.05, heightScale: 0.96, widthScale: 0.97, tintHex: '#e8e2dc', castShadow: false });
  addTeammate('seated_female',   { id: 'car2_bg_rf1',    posture: 'seated',   carIndex: 1, localZ: -1.48, x:  0.90, rotY: -Math.PI / 2 + 0.04, heightScale: 0.98, widthScale: 0.99, tintHex: '#ece8e4', bagType: 'tote_dark', castShadow: false });
  addTeammate('seated_male',     { id: 'car2_bg_l3',     posture: 'seated',   carIndex: 1, localZ: -3.32, x: -0.91, rotY:  Math.PI / 2 + 0.05, heightScale: 1.00, widthScale: 1.00, tintHex: '#dbe1e8', castShadow: false });
  addTeammate('seated_female',   { id: 'car2_bg_l2',     posture: 'seated',   carIndex: 1, localZ: -5.96, x: -0.90, rotY:  Math.PI / 2 - 0.04, heightScale: 0.97, widthScale: 0.98, tintHex: '#e8ebef', castShadow: false });
  addTeammate('college_student', { id: 'car2_bg_stand1', posture: 'standing', carIndex: 1, localZ:  4.80, x:  0.98, rotY: -Math.PI / 2 - 0.08, heightScale: 0.97, widthScale: 0.96, tintHex: '#e5e8ec', castShadow: false });

  // --- CAR 3 (carIdx=2): Sparse, Quiet Car leading to Empty Right-Window Seat (localZ=-1.80) (5 total, ALL vanish at night!) ---
  // Entire Front-Mid Right bench (-3.82..-0.98) stays completely empty so the player's target seat at -1.80 is immediately obvious!
  addTeammate('seated_male',     { id: 'car3_bg_rp1',     posture: 'seated',   carIndex: 2, localZ:  6.06, x:  0.91, rotY: -Math.PI / 2 + 0.05, heightScale: 0.98, widthScale: 0.99, tintHex: '#e2e6eb', castShadow: false });
  addTeammate('seated_female',   { id: 'car3_tote_owner', posture: 'seated',   carIndex: 2, localZ:  3.25, x: -0.90, rotY:  Math.PI / 2,        heightScale: 0.99, castShadow: true });
  addTeammate('hiker',           { id: 'car3_hiker',      posture: 'standing', carIndex: 2, localZ:  1.70, x:  0.76, rotY: -Math.PI / 2,        heightScale: 1.00, castShadow: true });
  addTeammate('seated_male',     { id: 'car3_seat_l2',    posture: 'seated',   carIndex: 2, localZ: -3.25, x: -0.91, rotY:  Math.PI / 2,        heightScale: 0.99, tintHex: '#edf0f2', castShadow: true });
  addTeammate('seated_female',   { id: 'car3_bg_lfp1',    posture: 'seated',   carIndex: 2, localZ: -6.04, x: -0.90, rotY:  Math.PI / 2 - 0.06, heightScale: 0.96, widthScale: 0.97, tintHex: '#e5e0da', castShadow: false });

  function setYellowState(mode, approachProgress = 0) {
    yellowMode = mode;
    if (mode === 'hidden') {
      yellowGroup.visible = false;
      return;
    }
    yellowGroup.visible = true;

    if (mode === 'approaching') {
      yellowWalk.wrapper.visible = true;
      yellowIdle.wrapper.visible = false;
      yellowSeated.wrapper.visible = false;
      const t = Math.max(0, Math.min(1, approachProgress));
      const walkT = Math.min(1, t / 0.84);
      const easeW = walkT * walkT * (3 - 2 * walkT);
      yellowGroup.position.set(0.06, 0, 5.35 + (2.52 - 5.35) * easeW);

      // Instantaneous speed derivative of smoothstep: sync Mixamo walk stride to real ground velocity!
      const speedFactor = walkT < 1 ? 6 * walkT * (1 - walkT) : 0;

      if (t > 0.78) {
        const turnT = (t - 0.78) / 0.22;
        const easeT = turnT * turnT * (3 - 2 * turnT);
        // BUG-05 FIX: Shortest +90° turn (180° -> 270° = facing -X player) instead of spinning -270°!
        yellowGroup.rotation.y = Math.PI + (Math.PI * 0.5) * easeT;
        if (yellowWalkAction) {
          yellowWalkAction.paused = false;
          yellowWalkAction.timeScale = Math.max(0.06, (1 - easeT) * 0.45);
        }
      } else {
        yellowGroup.rotation.y = Math.PI;
        if (yellowWalkAction) {
          yellowWalkAction.paused = false;
          yellowWalkAction.timeScale = Math.max(0.18, Math.min(1.02, 0.20 + speedFactor * 0.62));
        }
      }
    } else if (mode === 'standing_request') {
      // Relaxed arms-down standing pose at comfortable 1.04m viewing distance, facing -X (1.5*PI)
      yellowWalk.wrapper.visible = false;
      yellowIdle.wrapper.visible = true;
      yellowSeated.wrapper.visible = false;
      yellowGroup.position.set(0.06, 0, 2.52);
      yellowGroup.rotation.y = Math.PI * 1.5;
    } else if (mode === 'settling') {
      // BUG-05 FIX: Smooth 2.2s yield -> step toward seat -> shortest 180° turn -> gentle sit settle
      // (replaces abrupt instant teleport into seat while waiting for full skeletal Sit Down clip)
      yellowSettleTime = 0;
      yellowWalk.wrapper.visible = false;
      yellowIdle.wrapper.visible = true;
      yellowSeated.wrapper.visible = false;
      yellowGroup.position.set(0.06, 0, 2.52);
      yellowGroup.rotation.y = Math.PI * 1.5;
    } else if (mode === 'seated_bowed') {
      // Seated head-bowed Yellow Raincoat cleanly aligned on player's vacated left bench!
      yellowWalk.wrapper.visible = false;
      yellowIdle.wrapper.visible = false;
      yellowSeated.wrapper.visible = true;
      yellowGroup.position.set(-0.92, 0.0, 2.50);
      yellowGroup.rotation.y = Math.PI * 0.5;
    }
  }

  function setNightMode(isNight) {
    dayPassengersGroup.visible = !isNight;
  }

  const smoothstep = (u) => {
    const c = Math.max(0, Math.min(1, u));
    return c * c * (3 - 2 * c);
  };

  return {
    dayPassengersGroup,
    carGroups,
    passengerRegistry,
    yellow,
    grandma,
    setYellowState,
    setNightMode,
    update(dt, totalTime) {
      if (!dayPassengersGroup.visible) return;
      if (yellowMode === 'approaching') {
        yellowMixer.update(dt);
      } else if (yellowMode === 'standing_request') {
        // Subtle natural breathing sway while waiting for seat
        yellow.wrapper.position.y = Math.sin(totalTime * 1.9) * 0.004;
      } else if (yellowMode === 'settling') {
        yellowSettleTime += dt;
        const t = yellowSettleTime;
        if (t < 0.55) {
          // Wait politely while player rises and steps right out of seat
          yellowWalk.wrapper.visible = false;
          yellowIdle.wrapper.visible = true;
          yellowSeated.wrapper.visible = false;
          yellowGroup.position.set(0.06, Math.sin(totalTime * 2.0) * 0.004, 2.52);
          yellowGroup.rotation.y = Math.PI * 1.5;
        } else if (t < 1.25) {
          // Step smoothly toward vacated left bench
          const u = smoothstep((t - 0.55) / 0.70);
          yellowWalk.wrapper.visible = true;
          yellowIdle.wrapper.visible = false;
          yellowSeated.wrapper.visible = false;
          yellowGroup.position.set(0.06 + (-0.56 - 0.06) * u, 0, 2.52 + (2.50 - 2.52) * u);
          yellowGroup.rotation.y = Math.PI * 1.5;
          if (yellowWalkAction) {
            yellowWalkAction.paused = false;
            yellowWalkAction.timeScale = 0.62;
          }
          yellowMixer.update(dt);
        } else if (t < 1.85) {
          // Shortest-path 180° turn (1.5*PI -> 0.5*PI) while backing onto bench edge
          const u = smoothstep((t - 1.25) / 0.60);
          yellowWalk.wrapper.visible = true;
          yellowIdle.wrapper.visible = false;
          yellowSeated.wrapper.visible = false;
          yellowGroup.position.set(-0.56 + (-0.92 - -0.56) * u, 0, 2.50);
          yellowGroup.rotation.y = Math.PI * 1.5 - Math.PI * u;
          if (yellowWalkAction) {
            yellowWalkAction.paused = false;
            yellowWalkAction.timeScale = Math.max(0.08, (1 - u) * 0.42);
          }
          yellowMixer.update(dt);
        } else if (t < 2.20) {
          // Gentle sit-down vertical settle onto cushion
          const u = smoothstep((t - 1.85) / 0.35);
          yellowWalk.wrapper.visible = false;
          yellowIdle.wrapper.visible = false;
          yellowSeated.wrapper.visible = true;
          yellowGroup.position.set(-0.92, (1 - u) * 0.065, 2.50);
          yellowGroup.rotation.y = Math.PI * 0.5;
        } else {
          setYellowState('seated_bowed', 1);
        }
      } else if (yellowMode === 'seated_bowed') {
        yellow.wrapper.position.y = Math.sin(totalTime * 1.4) * 0.0025;
      }
      grandmaMixer.update(dt);

      // Keep seated static models rock-steady on seats (zero horizontal bench clipping),
      // and apply only an ultra-subtle vertical breath to standing static models.
      for (const n of standingBreatheNodes) {
        n.position.y = n.userData.baseY + Math.sin(totalTime * 1.5 + n.userData.phase) * 0.0022;
      }
    }
  };
}
