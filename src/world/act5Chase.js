import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { cloneSkinnedHand } from '../core/assetLoader.js?v=v02p6e';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Builds Act 5 ("無限車廂" / Endless Carriage Chase) world entities with strict GPU pooling:
 *   1. Reusable pool of 6 independently-rigged Giant Black Hands (`assets/props/black_giant_hand.glb`)
 *      with real 17-bone Armature & 4 baked skeletal animations (`Open`, `Grab`, `Retract`, `Twitch`)
 *      sharing ONE material instance (zero per-frame allocations or shader recompiles!).
 *   2. Scripted shadowy pursuing entity (`Act5_Monster_Placeholder`) — intentionally NOT wearing
 *      Act 1's yellow raincoat, preserving the story's ambiguity.
 *   3. Two clearly named Crowbar Breach Barricades (`Act5_Barrier_1_Placeholder`, `Act5_Barrier_2_Placeholder`).
 */
export async function loadAct5ChaseAssets(scene, gameplayConfig, materialLib, loadCtx = null) {
  const loader = new GLTFLoader();
  const carCenters = gameplayConfig?.carriage?.carCenters || [];
  const carZ = (carIdx, localZ) => (carCenters[carIdx] ?? -63.2) + localZ;
  const act5Cfg = gameplayConfig.acts.act5;

  const root = new THREE.Group();
  root.name = 'Act5ChaseGroup';
  scene.add(root);

  // --- Shared Materials (created ONCE at startup — zero per-frame allocations!) ---
  const handMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#09080c'),
    emissive: new THREE.Color('#2a0505'),
    emissiveIntensity: 0.28,
    roughness: 0.34,
    metalness: 0.18
  });

  const telegraphMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff2216'),
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide
  });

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
  const debrisSeatMat = new THREE.MeshStandardMaterial({ color: '#2b3446', roughness: 0.85, metalness: 0.05 });

  // --- 1. Pooled Rigged Giant Black Hands (shared GLB template -> 8 independent Skeleton + AnimationMixer instances) ---
  const POOL_SIZE = 8;
  const handPool = [];
  let handBuffer = null;
  let handTemplate = null;
  let glbLoadMeta = { loaded: false, bonesPerHand: 0, clipNames: [] };

  try {
    if (loadCtx && !loadCtx.legacyLoad) {
      handTemplate = await loadCtx.loadGiantHandTemplate({ priority: 35 });
    } else {
      const res = await fetch('./assets/props/black_giant_hand.glb?v=act5v2', { cache: 'no-store' });
      if (res.ok) {
        handBuffer = await res.arrayBuffer();
      }
    }
  } catch (err) {
    console.warn('[Act5] Failed to fetch black_giant_hand.glb:', err);
  }

  const lowStripGeo = new THREE.BoxGeometry(1.42, 0.014, 0.24);
  const lowStripMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff2918'),
    transparent: true,
    opacity: 0.34,
    depthWrite: false
  });

  for (let i = 0; i < POOL_SIZE; i++) {
    const wrapper = new THREE.Group();
    wrapper.name = `Act5_GiantHand_Pool_${i + 1}`;
    wrapper.visible = false;
    root.add(wrapper);

    // Subtle pooled dark-red telegraph ring
    const telegraph = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.30, 18), telegraphMat);
    telegraph.name = `Act5_GiantHand_Telegraph_${i + 1}`;
    telegraph.visible = false;
    wrapper.add(telegraph);

    // Pooled floor danger-line strip for low sweeping hands (makes jump Z-timing crystal clear at pitch=0!)
    const floorStrip = new THREE.Mesh(lowStripGeo, lowStripMat);
    floorStrip.name = `Act5_GiantHand_LowStrip_${i + 1}`;
    floorStrip.visible = false;
    root.add(floorStrip);

    let mixer = null;
    const actions = {};
    const fingerBones = {};
    let boneCount = 0;

    if (handTemplate) {
      try {
        const model = cloneSkinnedHand(handTemplate, handMat);
        model.name = `Act5_GiantHand_Rig_${i + 1}`;
        model.traverse((obj) => {
          if (obj.isBone) {
            boneCount++;
            if (['Palm', 'Index_1', 'Index_2', 'Middle_1', 'Middle_2', 'Ring_1', 'Thumb_1'].includes(obj.name)) {
              fingerBones[obj.name] = obj;
            }
          }
        });
        wrapper.add(model);

        mixer = new THREE.AnimationMixer(model);
        for (const clip of handTemplate.animations || []) {
          const act = mixer.clipAction(clip);
          actions[clip.name] = act;
        }
        if (i === 0) {
          glbLoadMeta = {
            loaded: true,
            bonesPerHand: boneCount,
            clipNames: Object.keys(actions)
          };
        }
        if (actions.Twitch) {
          actions.Twitch.setLoop(THREE.LoopRepeat);
          actions.Twitch.play();
        }
      } catch (err) {
        console.warn(`[Act5] Failed to clone hand pool instance ${i}:`, err);
      }
    } else if (handBuffer) {
      try {
        const parsed = await loader.parseAsync(handBuffer.slice(0), '');
        const model = parsed.scene;
        model.name = `Act5_GiantHand_Rig_${i + 1}`;
        model.traverse((obj) => {
          if (obj.isMesh) {
            obj.material = handMat;
            obj.castShadow = false;
            obj.receiveShadow = true;
            obj.frustumCulled = false;
          }
          if (obj.isBone) {
            boneCount++;
            if (['Palm', 'Index_1', 'Index_2', 'Middle_1', 'Middle_2', 'Ring_1', 'Thumb_1'].includes(obj.name)) {
              fingerBones[obj.name] = obj;
            }
          }
        });
        wrapper.add(model);

        mixer = new THREE.AnimationMixer(model);
        for (const clip of parsed.animations || []) {
          const act = mixer.clipAction(clip);
          actions[clip.name] = act;
        }
        if (i === 0) {
          glbLoadMeta = {
            loaded: true,
            bonesPerHand: boneCount,
            clipNames: Object.keys(actions)
          };
        }
        // Start idle twitching so fingers are alive immediately when revealed
        if (actions.Twitch) {
          actions.Twitch.setLoop(THREE.LoopRepeat);
          actions.Twitch.play();
        }
      } catch (err) {
        console.warn(`[Act5] Failed to parse hand pool instance ${i}:`, err);
      }
    }

    handPool.push({
      index: i,
      wrapper,
      telegraph,
      floorStrip,
      mixer,
      actions,
      fingerBones,
      activeClip: 'Twitch',
      assignedSlotId: null
    });
  }

  function playHandClip(poolItem, clipName, loopMode = THREE.LoopRepeat, timeScale = 1.0) {
    if (!poolItem.mixer || !poolItem.actions[clipName]) return;
    if (poolItem.activeClip === clipName && poolItem.actions[clipName].isRunning()) {
      poolItem.actions[clipName].timeScale = timeScale;
      return;
    }
    const prev = poolItem.actions[poolItem.activeClip];
    const next = poolItem.actions[clipName];
    next.reset();
    next.setLoop(loopMode, loopMode === THREE.LoopOnce ? 1 : Infinity);
    next.clampWhenFinished = loopMode === THREE.LoopOnce;
    next.timeScale = timeScale;
    next.play();
    if (prev && prev !== next) {
      prev.crossFadeTo(next, 0.14, false);
    }
    poolItem.activeClip = clipName;
  }

  // Track per-encounter runtime state for all 40 configured Act 5 V2 hand slots
  const handSlots = (act5Cfg.hands || []).map((cfg) => ({
    cfg,
    worldZ: carZ(cfg.carIndex, cfg.localZ),
    extend: 0, // 0 = hidden/retracted, 1 = fully lunged into aisle
    state: 'idle', // 'idle' | 'lunging' | 'active' | 'grabbing' | 'retracted'
    retractTimer: 0,
    lungePlayed: false,
    passed: false,
    poolItem: null
  }));

  function positionHandForSlot(poolItem, slot, totalTime) {
    const { cfg, worldZ, extend } = slot;
    const w = poolItem.wrapper;
    const t = poolItem.telegraph;
    const fs = poolItem.floorStrip;
    const easeExt = extend * extend * (3 - 2 * extend);
    const sway = Math.sin(totalTime * 4.2 + worldZ) * 0.032;

    if (cfg.kind === 'low') {
      // BUG-09: Sweeps low at ankle height (Y = 0.22m) across full aisle -> natural 0.56m jump clears cleanly!
      const s = cfg.side < 0 ? -1 : 1;
      const startX = s * 2.42;
      const endX = s * 1.44;
      w.position.set(startX + (endX - startX) * easeExt, 0.22 + sway * 0.25, worldZ);
      w.rotation.set(0.06, s < 0 ? -Math.PI / 2 : Math.PI / 2, Math.PI + sway * 0.5);
      w.scale.setScalar(1.32);
      t.visible = false;
      fs.visible = extend > 0.12 && slot.state !== 'retracted';
      fs.position.set(0, 0.012, worldZ);
    } else if (cfg.kind === 'high') {
      // Reaches straight DOWN from ceiling (Y = 2.48 -> fingers down to Y ≈ 1.12m) -> Crouch (C / Ctrl)!
      const startY = 3.45;
      const endY = 2.48;
      w.position.set(sway * 1.1, startY + (endY - startY) * easeExt, worldZ);
      w.rotation.set(-Math.PI / 2, 0, sway * 0.8);
      w.scale.setScalar(1.06);
      t.visible = extend > 0.15 && slot.state !== 'retracted';
      t.position.set(0, 0.05, -1.15);
      t.rotation.set(0, 0, 0);
      fs.visible = false;
    } else if (cfg.kind === 'left' || cfg.kind === 'door_left') {
      // Lunges from left wall/doorway (-X) into left/center aisle at chest height -> Dodge Right (D)!
      const startX = -2.42;
      const endX = cfg.kind === 'door_left' ? -1.38 : -1.44;
      w.position.set(startX + (endX - startX) * easeExt, 1.32 + sway, worldZ);
      w.rotation.set(0.06, -Math.PI / 2, -0.35 + sway * 0.5);
      w.scale.setScalar(1.14);
      t.visible = extend > 0.15 && slot.state !== 'retracted';
      t.position.set(0, 0, -1.10);
      t.rotation.set(0, Math.PI / 2, 0);
      fs.visible = false;
    } else {
      // 'right' or 'door_right': Lunges from right wall/doorway (+X) into right/center aisle -> Dodge Left (A)!
      const startX = 2.42;
      const endX = cfg.kind === 'door_right' ? 1.38 : 1.44;
      w.position.set(startX + (endX - startX) * easeExt, 1.30 + sway, worldZ);
      w.rotation.set(0.06, Math.PI / 2, 0.35 + sway * 0.5);
      w.scale.setScalar(1.14);
      t.visible = extend > 0.15 && slot.state !== 'retracted';
      t.position.set(0, 0, -1.10);
      t.rotation.set(0, Math.PI / 2, 0);
      fs.visible = false;
    }
  }

  // --- 2. Act5_Monster_Placeholder (Towering shadowy silhouette — NOT Act 1's yellow raincoat!) ---
  const monsterGroup = new THREE.Group();
  monsterGroup.name = 'Act5_Monster_Placeholder';
  monsterGroup.visible = false;
  root.add(monsterGroup);

  const monsterCloakMat = new THREE.MeshStandardMaterial({
    color: '#030204',
    emissive: '#140203',
    emissiveIntensity: 0.22,
    roughness: 0.94,
    metalness: 0.02
  });
  const monsterLimbMat = new THREE.MeshStandardMaterial({
    color: '#020203',
    emissive: '#190203',
    emissiveIntensity: 0.26,
    roughness: 0.86,
    metalness: 0.04
  });
  const monsterEyeMat = new THREE.MeshBasicMaterial({ color: '#c4b8ae' });

  // Tall gaunt shadowy cloak silhouette (~2.08m tall — matte shadow apparition, NOT Act 1's yellow raincoat!)
  const cloakLower = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.44, 1.38, 12), monsterCloakMat);
  cloakLower.position.y = 0.69;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.18, 0.56, 10), monsterCloakMat);
  torso.position.y = 1.48;
  const shoulderBar = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8), monsterCloakMat);
  shoulderBar.scale.set(1.08, 0.48, 0.62);
  shoulderBar.position.set(0, 1.72, 0.0);

  // Hunched narrow shrouded head + faint uncanny pinprick eyes facing -Z
  const headGroup = new THREE.Group();
  headGroup.name = 'Act5_Monster_Head';
  headGroup.position.set(0, 1.94, -0.06);
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 10), monsterLimbMat);
  headMesh.scale.set(0.82, 1.24, 0.92);
  const eyeGeo = new THREE.SphereGeometry(0.011, 6, 6);
  const eyeL = new THREE.Mesh(eyeGeo, monsterEyeMat);
  eyeL.position.set(-0.042, 0.018, -0.122);
  const eyeR = new THREE.Mesh(eyeGeo, monsterEyeMat);
  eyeR.position.set(0.042, 0.018, -0.122);
  headGroup.add(headMesh, eyeL, eyeR);

  // Elongated gaunt swaying shadow arms reaching forward toward the fleeing player
  const makeArm = (sx) => {
    const arm = new THREE.Group();
    arm.position.set(sx * 0.36, 1.70, 0.0);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.032, 0.68, 8), monsterLimbMat);
    upper.position.set(0, -0.32, -0.14);
    upper.rotation.x = 0.42;
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.018, 0.64, 8), monsterLimbMat);
    fore.position.set(0, -0.68, -0.44);
    fore.rotation.x = 0.78;
    arm.add(upper, fore);
    return arm;
  };
  const monsterArmL = makeArm(-1);
  const monsterArmR = makeArm(1);

  monsterGroup.add(cloakLower, torso, shoulderBar, headGroup, monsterArmL, monsterArmR);

  // --- 3. Crowbar Breach Barricades (`Act5_Barrier_1_Placeholder`, `Act5_Barrier_2_Placeholder`) ---
  const barriers = (act5Cfg.barriers || []).map((bCfg, idx) => {
    const bz = carZ(bCfg.carIndex, bCfg.localZ);
    const group = new THREE.Group();
    group.name = `Act5_Barrier_${idx + 1}_Placeholder`;
    group.position.set(0, 0, bz);
    root.add(group);

    // Tall crisscrossed fallen metal frame + busted seat back spanning chest & eye height (Y = 0.2..1.72m)
    const crossA = new THREE.Group();
    crossA.position.set(0, 1.05, 0);
    crossA.rotation.set(0.12, 0.08, 0.52);
    const tubeGeo = new THREE.CylinderGeometry(0.018, 0.018, 2.08, 10);
    tubeGeo.rotateZ(Math.PI / 2);
    for (let t = 0; t < 4; t++) {
      const m = new THREE.Mesh(tubeGeo, metalMat);
      m.position.set(0, (t - 1.5) * 0.11, (t - 1.5) * 0.06);
      crossA.add(m);
    }
    const clampBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.50, 0.34), darkBracketMat);
    crossA.add(clampBar);
    group.add(crossA);

    const crossB = new THREE.Group();
    crossB.position.set(0.04, 1.46, 0.07);
    crossB.rotation.set(-0.08, -0.06, -0.26);
    for (let t = 0; t < 3; t++) {
      const m = new THREE.Mesh(tubeGeo, metalMat);
      m.scale.x = 0.88;
      m.position.set(0, (t - 1) * 0.09, 0);
      crossB.add(m);
    }
    // Bright amber warning strap across center so barricade reads instantly in dark-red fog!
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.07, 0.04), cautionTapeMat);
    stripe.position.set(0, 0, 0.05);
    crossB.add(stripe);
    group.add(crossB);

    const brokenSeat = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.56, 0.36), debrisSeatMat);
    brokenSeat.position.set(-0.16, 0.30, 0.05);
    brokenSeat.rotation.set(0.18, 0.35, -0.14);
    group.add(brokenSeat);

    return {
      cfg: bCfg,
      worldZ: bz,
      group,
      crossA,
      crossB,
      brokenSeat,
      cleared: false,
      clearing: false,
      clearTime: 0
    };
  });

  function setBarrierProgress(b, u, shake = 0) {
    const c = clamp(u, 0, 1);
    const e = c * c * (3 - 2 * c);
    b.group.position.set(-1.08 * e + shake, -0.12 * e, b.worldZ - 0.35 * e);
    b.group.rotation.y = e * 1.45;
    b.crossA.position.y = 1.05 - e * 0.68;
    b.crossA.rotation.z = 0.52 - e * 1.05;
    b.crossB.position.y = 1.46 - e * 1.08;
    b.crossB.rotation.z = -0.26 - e * 0.92;
    b.brokenSeat.position.x = -0.16 - e * 0.38;
  }

  function assignPoolSlots(playerZ) {
    // Release pool items whose slots are > 8m behind or > 28m ahead so dense 4-hand carriages always have fresh pooled rigs!
    for (const s of handSlots) {
      if (!s.poolItem) continue;
      const dz = playerZ - s.worldZ; // positive = slot ahead (-Z), negative = slot behind (+Z)
      if (s.state !== 'grabbing' && (dz < -7.5 || dz > 28)) {
        s.poolItem.wrapper.visible = false;
        s.poolItem.floorStrip.visible = false;
        s.poolItem.assignedSlotId = null;
        s.poolItem = null;
      }
    }

    // Assign free pool hands to upcoming slots within [-5m, +24m] prioritized by proximity
    const needing = handSlots
      .filter((s) => !s.poolItem && (playerZ - s.worldZ) > -5.0 && (playerZ - s.worldZ) < 24.0)
      .sort((a, b) => Math.abs(playerZ - a.worldZ) - Math.abs(playerZ - b.worldZ));

    for (const s of needing) {
      const free = handPool.find((p) => !p.assignedSlotId);
      if (!free) break;
      free.assignedSlotId = s.cfg.id;
      free.wrapper.visible = true;
      s.poolItem = free;
      playHandClip(free, s.state === 'retracted' ? 'Retract' : 'Twitch', THREE.LoopRepeat, 1.0);
    }
  }

  function updateMonsterVisual(visible, worldZ, faceMinusZ, totalTime, intensity = 0.6) {
    monsterGroup.visible = visible;
    if (!visible) return;
    const stride = Math.sin(totalTime * (5.5 + intensity * 3.5));
    const swayX = Math.sin(totalTime * 2.8) * 0.14;
    monsterGroup.position.set(swayX, Math.abs(stride) * 0.045, worldZ);
    // faceMinusZ=true means facing -Z (stalking player from behind); false means facing +Z (initial reveal ahead!)
    monsterGroup.rotation.y = faceMinusZ ? 0 : Math.PI;
    headGroup.rotation.z = Math.sin(totalTime * 3.6) * 0.16;
    monsterArmL.rotation.x = stride * 0.35;
    monsterArmR.rotation.x = -stride * 0.35;
  }

  function update(dt, totalTime, playerZ, activeChase) {
    if (activeChase) {
      assignPoolSlots(playerZ);
    }

    for (const s of handSlots) {
      if (s.retractTimer > 0) {
        s.retractTimer = Math.max(0, s.retractTimer - dt);
      }

      const dz = playerZ - s.worldZ; // >0 means hand is ahead (-Z)
      const inTelegraph = activeChase && s.state !== 'retracted' && dz < (s.cfg.telegraphDist || 7.2) && dz > -4.5;

      if (s.state === 'retracted') {
        s.extend = clamp(s.extend - dt * 2.8, 0, 1);
      } else if (s.state === 'grabbing') {
        s.extend = clamp(s.extend + dt * 5.0, 0, 1);
      } else if (inTelegraph) {
        s.extend = clamp(s.extend + dt * 3.2, 0, 1);
        if (s.extend > 0.65 && s.state === 'idle') {
          s.state = 'active';
        }
      } else {
        s.extend = clamp(s.extend - dt * 2.0, 0, 1);
      }

      if (s.poolItem) {
        if (s.state === 'grabbing') {
          playHandClip(s.poolItem, 'Grab', THREE.LoopRepeat, 1.35);
        } else if (s.state === 'retracted') {
          playHandClip(s.poolItem, 'Retract', THREE.LoopOnce, 1.25);
        } else if (inTelegraph && dz < 3.6) {
          playHandClip(s.poolItem, 'Open', THREE.LoopRepeat, 1.25);
        } else {
          playHandClip(s.poolItem, 'Twitch', THREE.LoopRepeat, 1.15);
        }
        positionHandForSlot(s.poolItem, s, totalTime);
        const vis = activeChase && s.extend > 0.02;
        s.poolItem.wrapper.visible = vis;
        if (!vis) s.poolItem.floorStrip.visible = false;
      }
    }

    for (const p of handPool) {
      if (p.mixer && p.wrapper.visible) {
        p.mixer.update(dt);
      }
    }
  }

  function setHandGrabbing(slot, isGrabbing) {
    if (!slot) return;
    slot.state = isGrabbing ? 'grabbing' : 'retracted';
    if (slot.poolItem) {
      playHandClip(
        slot.poolItem,
        isGrabbing ? 'Grab' : 'Retract',
        isGrabbing ? THREE.LoopRepeat : THREE.LoopOnce,
        1.35
      );
    }
  }

  function reset() {
    monsterGroup.visible = false;
    for (const b of barriers) {
      b.cleared = false;
      b.clearing = false;
      b.clearTime = 0;
      setBarrierProgress(b, 0, 0);
    }
    for (const s of handSlots) {
      s.extend = 0;
      s.state = 'idle';
      s.retractTimer = 0;
      s.lungePlayed = false;
      s.passed = false;
      if (s.poolItem) {
        s.poolItem.wrapper.visible = false;
        s.poolItem.floorStrip.visible = false;
        s.poolItem.assignedSlotId = null;
        s.poolItem = null;
      }
    }
    for (const p of handPool) {
      p.wrapper.visible = false;
      p.floorStrip.visible = false;
      p.assignedSlotId = null;
      p.activeClip = 'Twitch';
    }
  }

  function getDebugStats() {
    const activeHands = handPool
      .filter((p) => p.wrapper.visible)
      .map((p) => ({
        poolIndex: p.index,
        slotId: p.assignedSlotId,
        clip: p.activeClip,
        index1RotX: Number((p.fingerBones.Index_1?.rotation.x || 0).toFixed(3)),
        middle1RotX: Number((p.fingerBones.Middle_1?.rotation.x || 0).toFixed(3)),
        middle2RotX: Number((p.fingerBones.Middle_2?.rotation.x || 0).toFixed(3))
      }));
    return {
      glbLoaded: glbLoadMeta.loaded,
      bonesPerHand: glbLoadMeta.bonesPerHand,
      clipNames: glbLoadMeta.clipNames,
      poolSize: POOL_SIZE,
      activeHands,
      monsterVisible: monsterGroup.visible,
      monsterZ: Number(monsterGroup.position.z.toFixed(2)),
      barriersCleared: barriers.filter((b) => b.cleared).length
    };
  }

  return {
    root,
    handPool,
    handSlots,
    barriers,
    monsterGroup,
    setBarrierProgress,
    setHandGrabbing,
    updateMonsterVisual,
    update,
    reset,
    getDebugStats
  };
}
