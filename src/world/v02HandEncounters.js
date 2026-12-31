import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { cloneSkinnedHand } from '../core/assetLoader.js?v=v02p6e';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const HAND_MODEL_URL = './assets/props/black_giant_hand.glb?v=act5v2';

/**
 * v0.2 Phase 2D — Official Giant Black Hand Combat Encounters for Cars 5, 6, and 7:
 *   - Car 5 (carIndex 4): 5 Left/Right 17-bone hands (repel safe window 11.5-12s, Lock 0817 safe pocket at localZ <= -5.2)
 *   - Car 6 (carIndex 5): 5 Up/Down Ceiling & Floor 17-bone hands (jump / crouch / crowbar, Lock 0821 safe pocket at localZ <= -5.3)
 *   - Car 7 (carIndex 6): 50 dense atmospheric InstancedMesh hands (1 Draw Call, non-blocking) + 7 foreground 17-bone
 *     combat hands to cleave through with the crowbar toward Car 8!
 * Shares the exact Phase 1 crowbar hit interface (`hitCenter`, `extend`, `state`, `applyHit`) and freezes cleanly
 * whenever `#reader` or `#lockModal` is open (`combatPaused = true`).
 */
export async function loadV02HandEncounters(scene, gameplayConfig, loadCtx = null) {
  const loader = new GLTFLoader();
  const carCenters = gameplayConfig?.carriage?.carCenters || [];
  const carZ = (carIdx, localZ) => (carCenters[carIdx] ?? 0) + localZ;

  const root = new THREE.Group();
  root.name = 'V02_OfficialHandEncounters_Group';
  root.visible = false;
  scene.add(root);

  // Car 7 atmospheric dense hand forest root (strictly culled outside Car 7)
  const car7BgRoot = new THREE.Group();
  car7BgRoot.name = 'V02_Car7_DenseBackdrop_Group';
  car7BgRoot.visible = false;
  root.add(car7BgRoot);

  // Hand specs across Car 5 (Left/Right), Car 6 (Up/Down), and Car 7 (Dense Foreground Climax)
  // Phase 4C: Uses minimal first-encounter hintType ('side' | 'low' | 'high' | 'block') instead of 17 long spoiler strings!
  const encounterSpecs = [
    // --- CAR 5 (carIndex 4): Left & Right Hands (5 hands, 11.5-12s repel window, hand-free lock pocket <= -5.2) ---
    { id: 'c5_left_1',  carIndex: 4, localZ:  2.55, kind: 'left',  side: -1, maxHp: 1, repelSeconds: 11.5, hitHalfZ: 0.34, safeXThreshold:  0.16, hintType: 'side' },
    { id: 'c5_right_1', carIndex: 4, localZ:  0.55, kind: 'right', side:  1, maxHp: 1, repelSeconds: 11.5, hitHalfZ: 0.34, safeXThreshold: -0.16, hintType: 'side' },
    { id: 'c5_left_2',  carIndex: 4, localZ: -1.05, kind: 'left',  side: -1, maxHp: 1, repelSeconds: 11.5, hitHalfZ: 0.34, safeXThreshold:  0.16, hintType: 'side' },
    { id: 'c5_right_2', carIndex: 4, localZ: -3.15, kind: 'right', side:  1, maxHp: 2, repelSeconds: 12.0, hitHalfZ: 0.34, safeXThreshold: -0.16, hintType: 'side' },
    { id: 'c5_left_3',  carIndex: 4, localZ: -4.45, kind: 'left',  side: -1, maxHp: 1, repelSeconds: 11.5, hitHalfZ: 0.34, safeXThreshold:  0.16, hintType: 'side' },

    // --- CAR 6 (carIndex 5): Up & Down Ceiling / Floor Hands (5 hands, bloodstained paper at -4.15 behind gauntlet) ---
    { id: 'c6_low_1',   carIndex: 5, localZ:  2.75, kind: 'low',   side: -1, maxHp: 1, repelSeconds: 11.0, hitHalfZ: 0.25, safeJumpY: 0.20, hintType: 'low' },
    { id: 'c6_high_1',  carIndex: 5, localZ:  0.55, kind: 'high',  side:  0, maxHp: 1, repelSeconds: 11.0, hitHalfZ: 0.30,                  hintType: 'high' },
    { id: 'c6_low_2',   carIndex: 5, localZ: -1.25, kind: 'low',   side:  1, maxHp: 1, repelSeconds: 11.0, hitHalfZ: 0.25, safeJumpY: 0.20, hintType: 'low' },
    { id: 'c6_high_2',  carIndex: 5, localZ: -2.95, kind: 'high',  side:  0, maxHp: 2, repelSeconds: 12.0, hitHalfZ: 0.30,                  hintType: 'high' },
    { id: 'c6_low_3',   carIndex: 5, localZ: -4.55, kind: 'low',   side: -1, maxHp: 1, repelSeconds: 11.5, hitHalfZ: 0.25, safeJumpY: 0.20, hintType: 'low' },

    // --- CAR 7 (carIndex 6): Dense Hand Climax — 7 Foreground Combat Hands to cleave through to Car 8 ---
    { id: 'c7_blk_1',   carIndex: 6, localZ:  3.85, kind: 'left',         side: -1, maxHp: 1, repelSeconds: 14.0, hitHalfZ: 0.34, safeXThreshold:  0.16, hintType: 'side' },
    { id: 'c7_blk_2',   carIndex: 6, localZ:  2.35, kind: 'right',        side:  1, maxHp: 1, repelSeconds: 14.0, hitHalfZ: 0.34, safeXThreshold: -0.16, hintType: 'side' },
    { id: 'c7_blk_3',   carIndex: 6, localZ:  0.85, kind: 'center_block', side: -1, maxHp: 2, repelSeconds: 15.0, hitHalfZ: 0.38, blocksPassage: true,   hintType: 'block' },
    { id: 'c7_blk_4',   carIndex: 6, localZ: -0.75, kind: 'high',         side:  0, maxHp: 1, repelSeconds: 14.0, hitHalfZ: 0.30,                        hintType: 'high' },
    { id: 'c7_blk_5',   carIndex: 6, localZ: -2.25, kind: 'right',        side:  1, maxHp: 2, repelSeconds: 15.0, hitHalfZ: 0.34, safeXThreshold: -0.16, hintType: 'side' },
    { id: 'c7_blk_6',   carIndex: 6, localZ: -3.65, kind: 'low',          side: -1, maxHp: 1, repelSeconds: 14.0, hitHalfZ: 0.25, safeJumpY: 0.20,       hintType: 'low' },
    { id: 'c7_blk_7',   carIndex: 6, localZ: -4.90, kind: 'center_block', side:  1, maxHp: 2, repelSeconds: 16.0, hitHalfZ: 0.38, blocksPassage: true,   hintType: 'block' }
  ];

  const lowStripGeo = new THREE.BoxGeometry(1.42, 0.014, 0.24);
  const lowStripMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff2918'),
    transparent: true,
    opacity: 0.34,
    depthWrite: false
  });

  // Share single 17-bone black_giant_hand.glb template (zero duplicate HTTP requests!)
  let handBuffer = null;
  let handTemplate = null;
  let bonesPerHand = 0;
  let clipNames = [];
  try {
    if (loadCtx && !loadCtx.legacyLoad) {
      handTemplate = await loadCtx.loadGiantHandTemplate({ priority: 35 });
    } else {
      const res = await fetch(HAND_MODEL_URL, { cache: 'no-store' });
      if (res.ok) handBuffer = await res.arrayBuffer();
    }
  } catch (err) {
    console.warn('[V02Hands] Failed to fetch black_giant_hand.glb:', err);
  }

  // --- 1. Build 17 Independently-Rigged Foreground Combat Hands (Car 5: 5, Car 6: 5, Car 7: 7) ---
  const hands = [];
  for (let i = 0; i < encounterSpecs.length; i++) {
    const cfg = encounterSpecs[i];
    const wrapper = new THREE.Group();
    wrapper.name = `V02_CombatHand_${cfg.id}`;
    wrapper.visible = false;
    root.add(wrapper);

    // Individual material per combat hand so crimson hit-flash highlights ONLY the struck hand!
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#09080c'),
      emissive: new THREE.Color('#2a0505'),
      emissiveIntensity: 0.28,
      roughness: 0.34,
      metalness: 0.18
    });

    const floorStrip = new THREE.Mesh(lowStripGeo, lowStripMat);
    floorStrip.visible = false;
    root.add(floorStrip);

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
        bonesPerHand = boneCount;
        clipNames = Object.keys(actions);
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
        bonesPerHand = boneCount;
        clipNames = Object.keys(actions);
      }
      if (actions.Twitch) {
        actions.Twitch.setLoop(THREE.LoopRepeat);
        actions.Twitch.play();
      }
    }

    hands.push({
      cfg,
      carIndex: cfg.carIndex,
      worldZ: carZ(cfg.carIndex, cfg.localZ),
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
      hitCenter: new THREE.Vector3(0, 1.2, carZ(cfg.carIndex, cfg.localZ))
    });
  }

  // --- 2. Build Car 7 Dense Atmospheric Background Hands (50 hands in ONE GPU InstancedMesh!) ---
  const bgHandMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#08070b'),
    emissive: new THREE.Color('#2c0505'),
    emissiveIntensity: 0.30,
    roughness: 0.34,
    metalness: 0.18
  });

  const bgSpecs = [];
  const c7Start = 5.1;
  const c7End = -5.1;
  // 16 Left-wall & 16 Right-wall flanking atmospheric hands (clear of central walk path)
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const lz = c7Start + (c7End - c7Start) * t;
    const row = i % 3;
    const yL = row === 0 ? 0.58 : row === 1 ? 1.02 : 1.48;
    bgSpecs.push({
      zone: 'left',
      basePos: new THREE.Vector3(-1.72, yL, carZ(6, lz)),
      retractDir: new THREE.Vector3(-1, 0, 0),
      baseRot: new THREE.Euler(0.08 * ((i % 3) - 1), -Math.PI / 2, -0.22 + (row - 1) * 0.14),
      scale: 0.86 + (i % 2) * 0.05,
      phase: i * 1.17
    });

    const rowR = (i + 1) % 3;
    const yR = rowR === 0 ? 0.60 : rowR === 1 ? 1.04 : 1.50;
    bgSpecs.push({
      zone: 'right',
      basePos: new THREE.Vector3(1.72, yR, carZ(6, lz - 0.18)),
      retractDir: new THREE.Vector3(1, 0, 0),
      baseRot: new THREE.Euler(0.08 * (((i + 1) % 3) - 1), Math.PI / 2, 0.22 - (rowR - 1) * 0.14),
      scale: 0.86 + ((i + 1) % 2) * 0.05,
      phase: i * 1.41 + 2.0
    });
  }
  // 10 High-ceiling overhead atmospheric hands (terrifying canopy high enough not to clip standing view!)
  for (let i = 0; i < 10; i++) {
    const t = i / 9;
    const lz = c7Start - 0.2 + (c7End - c7Start + 0.4) * t;
    const laneX = i % 2 === 0 ? -0.44 : 0.44;
    bgSpecs.push({
      zone: 'ceiling',
      basePos: new THREE.Vector3(laneX, 2.74, carZ(6, lz)),
      retractDir: new THREE.Vector3(0, 1, 0),
      baseRot: new THREE.Euler(-Math.PI / 2, 0, (i % 2 === 0 ? 0.22 : -0.22)),
      scale: 0.90,
      phase: i * 1.63 + 0.6
    });
  }
  // 8 Floor-edge upward clawing atmospheric hands along seat bases (X = ±0.76)
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    const lz = 4.2 + (-4.2 - 4.2) * t;
    for (const sx of [-1, 1]) {
      bgSpecs.push({
        zone: 'floor',
        basePos: new THREE.Vector3(sx * 0.78, -0.74, carZ(6, lz + (sx > 0 ? -0.35 : 0))),
        retractDir: new THREE.Vector3(0, -1, 0),
        baseRot: new THREE.Euler(Math.PI / 2, 0, sx < 0 ? -0.26 : 0.26),
        scale: 0.92,
        phase: i * 1.85 + (sx > 0 ? 2.8 : 0.5)
      });
    }
  }

  let bgInstancedHands = null;
  const dummy = new THREE.Object3D();
  if (handTemplate?.geometry) {
    bgInstancedHands = new THREE.InstancedMesh(handTemplate.geometry, bgHandMat, bgSpecs.length);
    bgInstancedHands.name = 'V02_Car7_DenseBgHands_50';
    bgInstancedHands.frustumCulled = false;
    bgInstancedHands.castShadow = false;
    bgInstancedHands.receiveShadow = true;
    car7BgRoot.add(bgInstancedHands);
  } else if (handBuffer) {
    try {
      const geoParsed = await loader.parseAsync(handBuffer.slice(0), '');
      let sharedGeo = null;
      geoParsed.scene.traverse((obj) => {
        if (obj.isMesh && !sharedGeo) sharedGeo = obj.geometry;
      });
      if (sharedGeo) {
        bgInstancedHands = new THREE.InstancedMesh(sharedGeo, bgHandMat, bgSpecs.length);
        bgInstancedHands.name = 'V02_Car7_DenseBgHands_50';
        bgInstancedHands.frustumCulled = false;
        bgInstancedHands.castShadow = false;
        bgInstancedHands.receiveShadow = true;
        car7BgRoot.add(bgInstancedHands);
      }
    } catch (err) {
      console.warn('[V02Hands] Failed to build Car 7 dense InstancedMesh:', err);
    }
  }

  let car7CalmProgress = 0;

  function playHandClip(hand, clipName, loopMode = THREE.LoopRepeat, timeScale = 1.0) {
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

  function positionHand(hand, totalTime) {
    const { cfg, worldZ, extend, staggerTimer } = hand;
    const w = hand.wrapper;
    const easeExt = extend * extend * (3 - 2 * extend);
    const sway = Math.sin(totalTime * 4.2 + worldZ) * 0.032;
    const recoilShake = staggerTimer > 0 ? Math.sin(totalTime * 68) * 0.08 * (staggerTimer / 0.40) : 0;
    const staggerPull = staggerTimer > 0 ? 0.34 * (staggerTimer / 0.40) : 0;
    const effExt = clamp(easeExt - staggerPull, 0, 1);

    if (cfg.kind === 'low') {
      const s = cfg.side < 0 ? -1 : 1;
      const startX = s * 2.42;
      const endX = s * 1.44;
      w.position.set(startX + (endX - startX) * effExt, 0.22 + sway * 0.25 + recoilShake, worldZ);
      w.rotation.set(0.06, s < 0 ? -Math.PI / 2 : Math.PI / 2, Math.PI + sway * 0.5 + recoilShake * 2.0);
      w.scale.setScalar(1.26);
      hand.floorStrip.visible = extend > 0.18 && hand.state !== 'repelled';
      hand.floorStrip.position.set(0, 0.012, worldZ);
      hand.hitCenter.set(s * (0.38 * effExt), 0.40, worldZ);
    } else if (cfg.kind === 'high') {
      const startY = 3.45;
      const endY = 2.48;
      w.position.set(sway * 1.1 + recoilShake, startY + (endY - startY) * effExt, worldZ);
      w.rotation.set(-Math.PI / 2 + recoilShake * 2.0, 0, sway * 0.8);
      w.scale.setScalar(1.06);
      hand.floorStrip.visible = false;
      hand.hitCenter.set(0, 1.48 + (1 - effExt) * 0.65, worldZ);
    } else if (cfg.kind === 'center_block') {
      const s = cfg.side < 0 ? -1 : 1;
      const startX = s * 2.45;
      const endX = s * 1.18; // Reaches deep across central aisle so player MUST smash with crowbar!
      w.position.set(startX + (endX - startX) * effExt, 1.24 + sway + recoilShake, worldZ);
      w.rotation.set(0.05 + recoilShake * 2.4, s < 0 ? -Math.PI / 2 : Math.PI / 2, s * 0.22 + sway * 0.5);
      w.scale.setScalar(1.28);
      hand.floorStrip.visible = false;
      hand.hitCenter.set(s * (0.14 + (1 - effExt) * 0.55), 1.24, worldZ);
    } else if (cfg.kind === 'left') {
      const startX = -2.42;
      const endX = -1.44;
      w.position.set(startX + (endX - startX) * effExt, 1.30 + sway + recoilShake, worldZ);
      w.rotation.set(0.06 + recoilShake * 2.4, -Math.PI / 2, -0.35 + sway * 0.5);
      w.scale.setScalar(1.14);
      hand.floorStrip.visible = false;
      hand.hitCenter.set(-0.46 + (1 - effExt) * -0.5, 1.28, worldZ);
    } else {
      const startX = 2.42;
      const endX = 1.44;
      w.position.set(startX + (endX - startX) * effExt, 1.28 + sway + recoilShake, worldZ);
      w.rotation.set(0.06 + recoilShake * 2.4, Math.PI / 2, 0.35 + sway * 0.5);
      w.scale.setScalar(1.14);
      hand.floorStrip.visible = false;
      hand.hitCenter.set(0.46 + (1 - effExt) * 0.5, 1.28, worldZ);
    }
  }

  function applyHandHit(hand) {
    if (!hand || hand.state === 'repelled') return null;
    hand.hp = Math.max(0, hand.hp - 1);
    hand.hitFlashTimer = 0.20;
    const repelled = hand.hp <= 0;
    if (repelled) {
      hand.state = 'repelled';
      hand.staggerTimer = 0;
      hand.repelTimer = hand.cfg.repelSeconds ?? 11.5;
      playHandClip(hand, 'Retract', THREE.LoopOnce, 1.55);
      return { repelled: true, label: `REPEL:${hand.cfg.id}` };
    }
    hand.state = 'staggered';
    hand.staggerTimer = 0.40;
    playHandClip(hand, 'Retract', THREE.LoopOnce, 1.35);
    return { repelled: false, label: `STAGGER:${hand.cfg.id}(hp=${hand.hp})` };
  }

  function setHandGrabbing(hand, isGrabbing) {
    if (!hand) return;
    if (isGrabbing) {
      hand.state = 'grabbing';
      playHandClip(hand, 'Grab', THREE.LoopRepeat, 1.35);
    } else {
      hand.hp = 0;
      hand.state = 'repelled';
      hand.repelTimer = hand.cfg.repelSeconds ?? 11.5;
      playHandClip(hand, 'Retract', THREE.LoopOnce, 1.55);
    }
  }

  function getActiveTargetsForCar(carIndex) {
    return hands.filter((h) => h.carIndex === carIndex && h.wrapper.visible && h.state !== 'repelled');
  }

  function update(dt, totalTime, {
    active = false,
    combatPaused = false,
    playerCarIndex = 0,
    playerZ = 0,
    hitstopScale = 1.0,
    audio = null
  } = {}) {
    root.visible = Boolean(active);
    if (!active) {
      car7BgRoot.visible = false;
      for (const h of hands) {
        h.wrapper.visible = false;
        h.floorStrip.visible = false;
      }
      return;
    }

    const animDt = dt * hitstopScale;

    // 1. Update Car 5 / Car 6 / Car 7 foreground 17-bone combat hands (strictly culled by distance!)
    for (const h of hands) {
      const distZ = Math.abs(playerZ - h.worldZ);
      const inActiveWindow = Math.abs(playerCarIndex - h.carIndex) <= 1 && distZ < 14.5;
      if (!inActiveWindow) {
        h.wrapper.visible = false;
        h.floorStrip.visible = false;
        continue;
      }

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

      // Safe modal pause (newspaper / padlock open): pause all lunges and gently pull extended hands back!
      if (combatPaused) {
        if (h.state !== 'repelled') {
          h.extend = Math.min(h.extend, Math.max(0.28, h.extend - dt * 2.4));
          playHandClip(h, 'Twitch', THREE.LoopRepeat, 0.65);
        } else {
          h.extend = clamp(h.extend - dt * 3.2, 0, 1);
        }
        positionHand(h, totalTime);
        h.wrapper.visible = h.extend > 0.02;
        if (!h.wrapper.visible) h.floorStrip.visible = false;
        if (h.mixer && h.wrapper.visible) h.mixer.update(dt * 0.45);
        continue;
      }

      if (h.staggerTimer > 0) {
        h.staggerTimer = Math.max(0, h.staggerTimer - animDt);
        if (h.staggerTimer <= 0 && h.state === 'staggered') {
          h.state = 'active';
          playHandClip(h, 'Open', THREE.LoopRepeat, 1.3);
        }
      }

      const nearZone = playerCarIndex === h.carIndex && distZ < 5.6;

      if (h.state === 'repelled') {
        h.extend = clamp(h.extend - animDt * 3.6, 0, 1);
        h.repelTimer -= dt;
        // Respawn only after full 10-16s safe window AND player is safely clear (> 2.2m away)
        if (h.repelTimer <= 0 && distZ > 2.2) {
          h.hp = h.cfg.maxHp;
          h.state = 'idle';
          h.lungePlayed = false;
          playHandClip(h, 'Twitch', THREE.LoopRepeat, 1.05);
        }
      } else if (h.state === 'grabbing') {
        h.extend = clamp(h.extend + animDt * 5.0, 0, 1);
        playHandClip(h, 'Grab', THREE.LoopRepeat, 1.35);
      } else if (h.state === 'staggered') {
        h.extend = clamp(h.extend, 0.45, 1);
      } else if (nearZone) {
        h.extend = clamp(h.extend + animDt * 3.0, 0, 1);
        if (h.extend > 0.68 && h.state === 'idle') {
          h.state = 'active';
        }
        if (!h.lungePlayed && h.extend > 0.26) {
          h.lungePlayed = true;
          const pan = h.cfg.side < 0 ? -0.68 : h.cfg.side > 0 ? 0.68 : 0;
          audio?.playHandLunge?.(pan);
        }
        if (distZ < 3.4) {
          playHandClip(h, 'Open', THREE.LoopRepeat, 1.25);
        } else {
          playHandClip(h, 'Twitch', THREE.LoopRepeat, 1.15);
        }
      } else {
        h.extend = clamp(h.extend - animDt * 2.0, 0, 1);
        playHandClip(h, 'Twitch', THREE.LoopRepeat, 1.0);
      }

      positionHand(h, totalTime);
      h.wrapper.visible = h.extend > 0.02;
      if (!h.wrapper.visible) h.floorStrip.visible = false;
      if (h.mixer && h.wrapper.visible) {
        h.mixer.update(animDt);
      }
    }

    // 2. Update Car 7 Dense Atmospheric Background Hands (1 Draw Call, strictly visible only near Car 7!)
    const showCar7Bg = Math.abs(playerZ - carZ(6, 0)) < 16.5;
    car7BgRoot.visible = showCar7Bg;
    if (showCar7Bg && bgInstancedHands) {
      const car7ExitCalm = playerZ <= carZ(6, -5.45);
      const targetCalm = car7ExitCalm ? 1 : 0;
      car7CalmProgress += (targetCalm - car7CalmProgress) * Math.min(1, dt * 3.0);
      const retractAmt = car7CalmProgress * 0.95;

      for (let i = 0; i < bgSpecs.length; i++) {
        const sp = bgSpecs[i];
        const dz = Math.abs(playerZ - sp.basePos.z);
        const prox = clamp(1 - dz / 4.2, 0, 1) * (1 - car7CalmProgress);
        const reach = (combatPaused ? 0.02 : prox * 0.14) + Math.sin(totalTime * 3.4 + sp.phase) * 0.026;
        const jitter = Math.sin(totalTime * 6.5 + sp.phase * 1.3) * 0.045 * (1 - car7CalmProgress);

        dummy.position.copy(sp.basePos);
        dummy.position.addScaledVector(sp.retractDir, retractAmt - reach);
        dummy.rotation.set(
          sp.baseRot.x + jitter,
          sp.baseRot.y + jitter * 0.5,
          sp.baseRot.z + Math.cos(totalTime * 4.4 + sp.phase) * 0.08 * (1 - car7CalmProgress)
        );
        dummy.scale.setScalar(sp.scale);
        dummy.updateMatrix();
        bgInstancedHands.setMatrixAt(i, dummy.matrix);
      }
      bgInstancedHands.instanceMatrix.needsUpdate = true;
    }
  }

  function reset() {
    car7CalmProgress = 0;
    car7BgRoot.visible = false;
    for (const h of hands) {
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
      playHandClip(h, 'Twitch', THREE.LoopRepeat, 1.0);
    }
  }

  function getDebugStats(carIndex) {
    const carHands = hands.filter((h) => h.carIndex === carIndex);
    const activeCount = carHands.filter((h) => h.wrapper.visible && h.state !== 'repelled').length;
    const repelledCount = carHands.filter((h) => h.state === 'repelled').length;
    return {
      bonesPerHand,
      clipNames,
      carTotal: carHands.length,
      carActive: activeCount,
      carRepelled: repelledCount,
      car7BgCount: bgSpecs.length,
      car7BgVisible: car7BgRoot.visible
    };
  }

  return {
    root,
    hands,
    applyHandHit,
    setHandGrabbing,
    getActiveTargetsForCar,
    update,
    reset,
    getDebugStats
  };
}
