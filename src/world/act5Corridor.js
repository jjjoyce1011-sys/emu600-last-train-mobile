import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { cloneSkinnedHand } from '../core/assetLoader.js?v=v02p6e';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Act 5 V3 — Car 16 "黑手迴廊" (Black Hand Gauntlet Corridor):
 * Hybrid high-density, laptop-friendly 66-hand horror showcase reusing black_giant_hand.glb:
 *   - 58 dense wall / ceiling / floor-edge hands rendered via ONE shared GPU InstancedMesh (1 draw call!)
 *     with organic staggered swaying, proximity reaching, and smooth exit retraction.
 *   - 8 foreground independently-skinned 17-bone rigged hands (3 ceiling, 2 left, 2 right, 1 floor)
 *     playing real Open / Grab / Retract / Twitch skeletal finger animations right beside the crouched player!
 *   - Zero CPU/GPU cost outside Car 15/16 (strictly visibility-culled when far away).
 */
export async function loadAct5Corridor16(scene, gameplayConfig, loadCtx = null) {
  const loader = new GLTFLoader();
  const cCfg = gameplayConfig?.acts?.act5?.corridor16;
  const carCenters = gameplayConfig?.carriage?.carCenters || [];
  const carIdx = cCfg?.carIndex ?? 19;
  const centerZ = carCenters[carIdx] ?? -300.2;
  const worldZ = (localZ) => centerZ + localZ;

  const root = new THREE.Group();
  root.name = 'Act5_Corridor16_Group';
  root.visible = false;
  scene.add(root);

  // Shared charred dark obsidian material (matches act5Chase.js hands seamlessly!)
  const handMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#08070b'),
    emissive: new THREE.Color('#2c0505'),
    emissiveIntensity: 0.30,
    roughness: 0.34,
    metalness: 0.18
  });

  // Subtle dark-crimson floor guide strip along the narrow central safe crouch tunnel (X in [-0.22, +0.22])
  const tunnelLen = (cCfg?.tunnelStartLocalZ ?? 4.80) - (cCfg?.tunnelEndLocalZ ?? -4.60);
  const tunnelMidLocalZ = ((cCfg?.tunnelStartLocalZ ?? 4.80) + (cCfg?.tunnelEndLocalZ ?? -4.60)) * 0.5;
  const guideMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#9c1510'),
    transparent: true,
    opacity: 0.17,
    depthWrite: false
  });
  const centerGuide = new THREE.Mesh(new THREE.PlaneGeometry(0.44, tunnelLen), guideMat);
  centerGuide.name = 'Act5_Corridor16_SafeLaneGuide';
  centerGuide.rotation.x = -Math.PI / 2;
  centerGuide.position.set(0, 0.011, worldZ(tunnelMidLocalZ));
  root.add(centerGuide);

  // Subtle left/right boundary warning lines right along the fingertips (X = ±0.26)
  const edgeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ff2918'),
    transparent: true,
    opacity: 0.22,
    depthWrite: false
  });
  const edgeGeo = new THREE.PlaneGeometry(0.025, tunnelLen);
  for (const sx of [-1, 1]) {
    const edge = new THREE.Mesh(edgeGeo, edgeMat);
    edge.rotation.x = -Math.PI / 2;
    edge.position.set(sx * 0.255, 0.013, worldZ(tunnelMidLocalZ));
    root.add(edge);
  }

  // Share single black_giant_hand.glb template (zero duplicate network overhead)
  let handBuffer = null;
  let handTemplate = null;
  try {
    if (loadCtx && !loadCtx.legacyLoad) {
      handTemplate = await loadCtx.loadGiantHandTemplate({ priority: 35 });
    } else {
      const res = await fetch('./assets/props/black_giant_hand.glb?v=act5v3', { cache: 'no-store' });
      if (res.ok) handBuffer = await res.arrayBuffer();
    }
  } catch (err) {
    console.warn('[Act5Corridor16] Failed to fetch black_giant_hand.glb:', err);
  }

  // --- 1. Build 58-Hand Dense InstancedMesh Forest (1 single Draw Call!) ---
  const instSpecs = [];
  const zStart = (cCfg?.tunnelStartLocalZ ?? 4.80) - 0.15; // +4.65
  const zEnd = (cCfg?.tunnelEndLocalZ ?? -4.60) + 0.15;    // -4.45

  // 18 Left-wall hands & 18 Right-wall hands (staggered rows framing X ≈ ±0.30..±0.34)
  for (let i = 0; i < 18; i++) {
    const t = i / 17;
    const lz = zStart + (zEnd - zStart) * t;
    const row = i % 3;
    const baseY = row === 0 ? 0.56 : row === 1 ? 0.96 : 1.38;
    const scaleL = 0.88 + (i % 2) * 0.04;
    instSpecs.push({
      zone: 'left',
      basePos: new THREE.Vector3(-1.52, baseY, worldZ(lz)),
      retractDir: new THREE.Vector3(-1, 0, 0),
      baseRot: new THREE.Euler(0.06 * ((i % 3) - 1), -Math.PI / 2, -0.22 + (row - 1) * 0.16),
      scale: scaleL,
      phase: i * 1.13
    });

    const lzR = lz - 0.22;
    const rowR = (i + 1) % 3;
    const baseYR = rowR === 0 ? 0.58 : rowR === 1 ? 0.98 : 1.40;
    const scaleR = 0.88 + ((i + 1) % 2) * 0.04;
    instSpecs.push({
      zone: 'right',
      basePos: new THREE.Vector3(1.52, baseYR, worldZ(lzR)),
      retractDir: new THREE.Vector3(1, 0, 0),
      baseRot: new THREE.Euler(0.06 * (((i + 1) % 3) - 1), Math.PI / 2, 0.22 - (rowR - 1) * 0.16),
      scale: scaleR,
      phase: i * 1.37 + 2.1
    });
  }

  // 12 Overhead Ceiling Hanging Hands (fingertips reach down to Y ≈ 1.16..1.24m -> blocks standing, clears crouch!)
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    const lz = zStart + (zEnd - zStart) * t;
    const laneX = (i % 3 === 0 ? -0.26 : i % 3 === 1 ? 0.0 : 0.26);
    const scaleC = 0.92 + (i % 2) * 0.04;
    instSpecs.push({
      zone: 'ceiling',
      basePos: new THREE.Vector3(laneX, 2.48, worldZ(lz)),
      retractDir: new THREE.Vector3(0, 1, 0),
      baseRot: new THREE.Euler(-Math.PI / 2, 0, ((i % 3) - 1) * 0.18),
      scale: scaleC,
      phase: i * 1.71 + 0.8
    });
  }

  // 10 Floor-Edge Upward Clawing Hands (5 left edge, 5 right edge, fingers erupting upward along X = ±0.66)
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const lz = (zStart - 0.4) + ((zEnd + 0.4) - (zStart - 0.4)) * t;
    for (const sx of [-1, 1]) {
      instSpecs.push({
        zone: 'floor',
        basePos: new THREE.Vector3(sx * 0.68, -0.78, worldZ(lz + (sx > 0 ? -0.35 : 0))),
        retractDir: new THREE.Vector3(0, -1, 0),
        baseRot: new THREE.Euler(Math.PI / 2, 0, sx < 0 ? -0.24 : 0.24),
        scale: 0.94,
        phase: i * 1.9 + (sx > 0 ? 3.2 : 0.4)
      });
    }
  }

  let instancedHands = null;
  const dummy = new THREE.Object3D();

  if (handTemplate?.geometry) {
    instancedHands = new THREE.InstancedMesh(handTemplate.geometry, handMat, instSpecs.length);
    instancedHands.name = 'Act5_Corridor16_InstancedHands_58';
    instancedHands.frustumCulled = false;
    instancedHands.castShadow = false;
    instancedHands.receiveShadow = true;
    root.add(instancedHands);
  } else if (handBuffer) {
    try {
      const geoParsed = await loader.parseAsync(handBuffer.slice(0), '');
      let sharedGeo = null;
      geoParsed.scene.traverse((obj) => {
        if (obj.isMesh && !sharedGeo) {
          sharedGeo = obj.geometry;
        }
      });
      if (sharedGeo) {
        instancedHands = new THREE.InstancedMesh(sharedGeo, handMat, instSpecs.length);
        instancedHands.name = 'Act5_Corridor16_InstancedHands_58';
        instancedHands.frustumCulled = false;
        instancedHands.castShadow = false;
        instancedHands.receiveShadow = true;
        root.add(instancedHands);
      }
    } catch (err) {
      console.warn('[Act5Corridor16] Failed to create instanced hand mesh:', err);
    }
  }

  // --- 2. Build 8 Foreground 17-Bone Rigged Skeletal Hands (Real Bending/Clawing Fingers!) ---
  const riggedRoles = [
    { id: 'c16_ceil_1', zone: 'ceiling', offsetX: 0.0,  baseY: 2.46, localZ: 3.3,  rot: [-Math.PI / 2, 0, 0.05],  scale: 0.96, clip: 'Twitch' },
    { id: 'c16_ceil_2', zone: 'ceiling', offsetX: -0.14, baseY: 2.46, localZ: 0.1, rot: [-Math.PI / 2, 0, -0.10], scale: 0.96, clip: 'Twitch' },
    { id: 'c16_ceil_3', zone: 'ceiling', offsetX: 0.14,  baseY: 2.46, localZ: -2.9, rot: [-Math.PI / 2, 0, 0.08], scale: 0.96, clip: 'Twitch' },
    { id: 'c16_left_1', zone: 'left',    offsetX: -1.48, baseY: 0.94, localZ: 2.1,  rot: [0.05, -Math.PI / 2, -0.25], scale: 0.92, clip: 'Open' },
    { id: 'c16_left_2', zone: 'left',    offsetX: -1.48, baseY: 0.88, localZ: -1.6, rot: [0.04, -Math.PI / 2, -0.20], scale: 0.92, clip: 'Open' },
    { id: 'c16_right_1', zone: 'right',  offsetX: 1.48,  baseY: 0.94, localZ: 0.6,  rot: [0.05, Math.PI / 2, 0.25],  scale: 0.92, clip: 'Open' },
    { id: 'c16_right_2', zone: 'right',  offsetX: 1.48,  baseY: 0.88, localZ: -3.1, rot: [0.04, Math.PI / 2, 0.20],  scale: 0.92, clip: 'Open' },
    { id: 'c16_floor_1', zone: 'floor',  offsetX: -0.58, baseY: -0.76, localZ: -0.6, rot: [Math.PI / 2, 0, -0.28],  scale: 0.95, clip: 'Twitch' }
  ];

  const riggedHands = [];
  for (const role of riggedRoles) {
    const wrapper = new THREE.Group();
    wrapper.name = `Act5_Corridor16_Rig_${role.id}`;
    wrapper.position.set(role.offsetX, role.baseY, worldZ(role.localZ));
    wrapper.rotation.set(role.rot[0], role.rot[1], role.rot[2]);
    wrapper.scale.setScalar(role.scale);
    root.add(wrapper);

    let mixer = null;
    const actions = {};
    const fingerBones = {};
    if (handTemplate) {
      try {
        const model = cloneSkinnedHand(handTemplate, handMat);
        model.traverse((obj) => {
          if (obj.isBone && ['Index_1', 'Middle_1', 'Middle_2'].includes(obj.name)) {
            fingerBones[obj.name] = obj;
          }
        });
        wrapper.add(model);
        mixer = new THREE.AnimationMixer(model);
        for (const clip of handTemplate.animations || []) {
          actions[clip.name] = mixer.clipAction(clip);
        }
        if (actions[role.clip]) {
          actions[role.clip].setLoop(THREE.LoopRepeat);
          actions[role.clip].play();
        }
      } catch (err) {
        console.warn(`[Act5Corridor16] Failed to clone rigged hand ${role.id}:`, err);
      }
    } else if (handBuffer) {
      try {
        const parsed = await loader.parseAsync(handBuffer.slice(0), '');
        const model = parsed.scene;
        model.traverse((obj) => {
          if (obj.isMesh) {
            obj.material = handMat;
            obj.castShadow = false;
            obj.receiveShadow = true;
            obj.frustumCulled = false;
          }
          if (obj.isBone && ['Index_1', 'Middle_1', 'Middle_2'].includes(obj.name)) {
            fingerBones[obj.name] = obj;
          }
        });
        wrapper.add(model);
        mixer = new THREE.AnimationMixer(model);
        for (const clip of parsed.animations || []) {
          actions[clip.name] = mixer.clipAction(clip);
        }
        if (actions[role.clip]) {
          actions[role.clip].setLoop(THREE.LoopRepeat);
          actions[role.clip].play();
        }
      } catch (err) {
        console.warn(`[Act5Corridor16] Failed to parse rigged hand ${role.id}:`, err);
      }
    }

    riggedHands.push({
      role,
      wrapper,
      worldZ: worldZ(role.localZ),
      mixer,
      actions,
      fingerBones,
      activeClip: role.clip,
      grabActive: false
    });
  }

  function playRigClip(rh, clipName, loopMode = THREE.LoopRepeat, timeScale = 1.15) {
    if (!rh.mixer || !rh.actions[clipName]) return;
    if (rh.activeClip === clipName && rh.actions[clipName].isRunning()) {
      rh.actions[clipName].timeScale = timeScale;
      return;
    }
    const prev = rh.actions[rh.activeClip];
    const next = rh.actions[clipName];
    next.reset();
    next.setLoop(loopMode, loopMode === THREE.LoopOnce ? 1 : Infinity);
    next.clampWhenFinished = loopMode === THREE.LoopOnce;
    next.timeScale = timeScale;
    next.play();
    if (prev && prev !== next) prev.crossFadeTo(next, 0.14, false);
    rh.activeClip = clipName;
  }

  let calmProgress = 0; // 0 = full terrifying activity, 1 = retracted & stopped after player exits tunnel!
  let grabbingZone = null; // null | 'left' | 'right' | 'ceiling'

  function setGrabState(zone) {
    grabbingZone = zone; // 'left' | 'right' | 'ceiling' | null
    if (zone === null) {
      for (const rh of riggedHands) {
        if (rh.grabActive) {
          rh.grabActive = false;
          playRigClip(rh, 'Retract', THREE.LoopOnce, 1.3);
        }
      }
    }
  }

  function setCalmTarget(isCalm, dt) {
    const target = isCalm ? 1 : 0;
    calmProgress += (target - calmProgress) * Math.min(1, dt * 2.4);
    if (Math.abs(target - calmProgress) < 0.005) calmProgress = target;
  }

  function update(dt, totalTime, playerX, playerZ, activeChase, isCorridorCleared) {
    const distToCar16 = Math.abs(playerZ - centerZ);
    const shouldShow = activeChase && distToCar16 < 34;
    root.visible = shouldShow;
    if (!shouldShow) return;

    setCalmTarget(Boolean(isCorridorCleared), dt);
    const calmEase = calmProgress * calmProgress * (3 - 2 * calmProgress);
    const alive = 1 - calmEase;

    // Fade floor guide cleanly once corridor hands retract
    guideMat.opacity = 0.17 * alive;
    edgeMat.opacity = 0.22 * alive;

    // 1. Update all 58 instanced hands in one fast matrix pass
    if (instancedHands) {
      for (let i = 0; i < instSpecs.length; i++) {
        const sp = instSpecs[i];
        const dz = Math.abs(playerZ - sp.basePos.z);
        const prox = clamp(1 - dz / 3.4, 0, 1) * alive;
        const sway = Math.sin(totalTime * 3.8 + sp.phase) * 0.045 * alive;
        const reachIn = prox * (sp.zone === 'ceiling' ? 0.06 : 0.085);
        const retract = calmEase * 1.15;

        // Pull outward along retractDir when calmed, or lunge slightly inward (-retractDir) when player is close!
        const shift = retract - reachIn;
        dummy.position.set(
          sp.basePos.x + sp.retractDir.x * shift,
          sp.basePos.y + sp.retractDir.y * shift + (sp.zone === 'left' || sp.zone === 'right' ? sway * 0.6 : 0),
          sp.basePos.z + sway * 0.4
        );
        dummy.rotation.set(
          sp.baseRot.x + sway * 0.9,
          sp.baseRot.y,
          sp.baseRot.z + Math.cos(totalTime * 4.4 + sp.phase) * 0.11 * alive
        );
        dummy.scale.setScalar(sp.scale);
        dummy.updateMatrix();
        instancedHands.setMatrixAt(i, dummy.matrix);
      }
      instancedHands.instanceMatrix.needsUpdate = true;
    }

    // 2. Update 8 foreground 17-bone skeletal hands (reacting dynamically to player proximity & QTE grab!)
    let closestRigForGrab = null;
    if (grabbingZone) {
      let bestD = Infinity;
      for (const rh of riggedHands) {
        if (rh.role.zone !== grabbingZone) continue;
        const d = Math.abs(playerZ - rh.worldZ);
        if (d < bestD) {
          bestD = d;
          closestRigForGrab = rh;
        }
      }
    }

    for (const rh of riggedHands) {
      const r = rh.role;
      const dz = Math.abs(playerZ - rh.worldZ);
      const prox = clamp(1 - dz / 3.8, 0, 1) * alive;
      const isGrabber = closestRigForGrab === rh;
      rh.grabActive = isGrabber;

      if (calmEase > 0.55) {
        playRigClip(rh, 'Retract', THREE.LoopOnce, 1.1);
      } else if (isGrabber) {
        playRigClip(rh, 'Grab', THREE.LoopRepeat, 1.45);
      } else if (prox > 0.45) {
        playRigClip(rh, 'Open', THREE.LoopRepeat, 1.35);
      } else {
        playRigClip(rh, 'Twitch', THREE.LoopRepeat, 1.20);
      }

      // Dynamic position lunge when grabbing or reacting near player, smooth retraction when cleared
      let rx = r.offsetX;
      let ry = r.baseY;
      let rz = rh.worldZ;
      const retractAmt = calmEase * 1.25;
      const lungeAmt = isGrabber ? 0.24 : prox * 0.08;

      if (r.zone === 'left') {
        rx += lungeAmt - retractAmt;
        if (isGrabber) rz = playerZ - 0.15;
      } else if (r.zone === 'right') {
        rx -= lungeAmt - retractAmt;
        if (isGrabber) rz = playerZ - 0.15;
      } else if (r.zone === 'ceiling') {
        ry -= lungeAmt * 0.7 - retractAmt;
        if (isGrabber) rz = playerZ - 0.18;
      } else if (r.zone === 'floor') {
        ry += lungeAmt * 0.6 - retractAmt;
      }

      rh.wrapper.position.set(rx, ry, rz);
      if (rh.mixer && alive > 0.02) {
        rh.mixer.update(dt);
      }
    }
  }

  function reset() {
    calmProgress = 0;
    grabbingZone = null;
    root.visible = false;
    for (const rh of riggedHands) {
      rh.grabActive = false;
      playRigClip(rh, rh.role.clip, THREE.LoopRepeat, 1.15);
    }
  }

  function getDebugStats() {
    const sample = riggedHands[0];
    return {
      visible: root.visible,
      instancedCount: instSpecs.length,
      riggedCount: riggedHands.length,
      totalHands: instSpecs.length + riggedHands.length,
      calmProgress: Number(calmProgress.toFixed(2)),
      sampleClip: sample?.activeClip || 'none',
      sampleMid1: Number((sample?.fingerBones?.Middle_1?.rotation.x || 0).toFixed(3)),
      sampleIdx1: Number((sample?.fingerBones?.Index_1?.rotation.x || 0).toFixed(3))
    };
  }

  return {
    root,
    centerZ,
    setGrabState,
    update,
    reset,
    getDebugStats
  };
}
