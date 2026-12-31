import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  createDoorCautionDecal,
  createNoSmokingDecal,
  createPriorityPlacard,
  createRouteMapTexture,
  createAdPosterTexture,
  createCarNumberTexture,
  createIntercomTexture,
  createMarqueeDisplay
} from './textures.js';

/**
 * Multi-Carriage Shared-GPU EMU600 Pool (Round 1A: Clean Native Car Tail/Mid + Dual-Door 1.40m Connector):
 * - Car 1 (Z=0.0): emu600_car_tail.glb with dedicated emu600_car_tail_ao.jpg (ZERO stub, ZERO Boolean!)
 * - Connector 1 (Z=-7.90, length=1.40m game-design param): emu600_connector.glb (rubber bellows + steel bridge plate)
 * - Car 2 (Z=-15.80) & Car 3/4: emu600_car_mid.glb with dedicated emu600_car_mid_ao.jpg (native open both ends!)
 * - Independent gangway doors driven cleanly from config/gameplay.json (Door 1A, Door 1B, Door 2, Door 3).
 */
export async function loadEMU600CarriagePool(scene, renderer, gameplayConfig, dialogueConfig, materialLib, loadCtx = null) {
  const gltfLoader = new GLTFLoader();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const matsTail = materialLib.materials;
  const matsMid = materialLib.midMaterials || materialLib.materials;
  const loadModel = (url, priority, weight) =>
    loadCtx && !loadCtx.legacyLoad
      ? loadCtx.loadGltf(url, { priority, weight, stageLabel: '正在載入 EMU600 車廂模型…' })
      : gltfLoader.loadAsync(url);

  const [carTailGltf, carMidGltf, doorGltf, strapGltf, connGltf] = await Promise.all([
    loadModel('./assets/models/emu600_car_tail.glb?v=bug08', 85, 3),
    loadModel('./assets/models/emu600_car_mid.glb?v=bug08', 85, 3),
    loadModel('./assets/models/emu600_gangway_door.glb?v=r1a', 78, 1),
    loadModel('./assets/models/emu600_strap_unit.glb?v=r1a', 78, 1),
    loadModel('./assets/models/emu600_connector.glb?v=r1a', 78, 1)
  ]);

  // Shared decal textures & materials
  const cautionTex = createDoorCautionDecal(maxAniso);
  const noSmokeTex = createNoSmokingDecal(maxAniso);
  const priorityTex = createPriorityPlacard(maxAniso);
  const routeTex = createRouteMapTexture(maxAniso);
  const intercomTex = createIntercomTexture(maxAniso);
  const adTextures = [
    createAdPosterTexture(0, maxAniso),
    createAdPosterTexture(1, maxAniso),
    createAdPosterTexture(2, maxAniso)
  ];

  const matCaution = new THREE.MeshStandardMaterial({ map: cautionTex, roughness: 0.44, polygonOffset: true, polygonOffsetFactor: -2 });
  const matNoSmoke = new THREE.MeshStandardMaterial({ map: noSmokeTex, roughness: 0.48, polygonOffset: true, polygonOffsetFactor: -2 });
  const matPriority = new THREE.MeshStandardMaterial({ map: priorityTex, roughness: 0.50, polygonOffset: true, polygonOffsetFactor: -2 });
  const matRoute = new THREE.MeshStandardMaterial({ map: routeTex, roughness: 0.44, polygonOffset: true, polygonOffsetFactor: -2 });
  const matIntercom = new THREE.MeshStandardMaterial({ map: intercomTex, roughness: 0.42, metalness: 0.25, polygonOffset: true, polygonOffsetFactor: -2 });
  const matAdBack = new THREE.MeshStandardMaterial({ color: '#1b1f22', roughness: 0.6, metalness: 0.3 });
  const matAds = adTextures.map((t) => new THREE.MeshStandardMaterial({ map: t, roughness: 0.54 }));

  let ringGeo = null;
  let beltGeo = null;
  strapGltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material?.name === 'mat_strap_plastic') ringGeo = o.geometry;
    else beltGeo = o.geometry;
  });

  // Shared 16 ceiling fluorescent diffusers
  const tubeGeo = new THREE.PlaneGeometry(0.118, 1.255);
  tubeGeo.rotateX(Math.PI / 2);
  const tubeZs = [-5.8, -4.14, -2.48, -0.82, 0.84, 2.50, 4.16, 5.82];

  const sharedTubeMats = [];
  const tubeBaseMultipliers = new Array(16).fill(1.0);
  for (let i = 0; i < 16; i++) {
    sharedTubeMats.push(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#282e30'),
        emissive: new THREE.Color('#eef4f1'),
        emissiveIntensity: 0.78,
        roughness: 0.28,
        metalness: 0.05
      })
    );
  }

  // Bind dedicated AO-matched PBR material libraries to tail (Car 1) and mid (Car 2+) templates
  const bindCarTemplate = (sceneRoot, matSet) => {
    sceneRoot.traverse((obj) => {
      if (!obj.isMesh) return;
      const matName = obj.material?.name || '';
      if (matSet[matName]) obj.material = matSet[matName];
      if (obj.geometry.attributes.uv1 && obj.material?.aoMap) {
        obj.material.aoMap.channel = 1;
      }
      const isLamp = matName === 'mat_lamp';
      obj.castShadow = !isLamp;
      obj.receiveShadow = !isLamp;
    });
  };
  bindCarTemplate(carTailGltf.scene, matsTail);
  bindCarTemplate(carMidGltf.scene, matsMid);

  // Bind PBR materials to dual-sided sliding gangway door template
  doorGltf.scene.traverse((obj) => {
    if (!obj.isMesh) return;
    const matName = obj.material?.name || '';
    obj.material = matName === 'mat_rubber' ? matsTail.mat_door_rubber : matsTail.mat_door_steel;
    obj.castShadow = true;
    obj.receiveShadow = true;
  });

  // Bind PBR materials to 1.40m inter-car connector template
  const connSteelDark = new THREE.MeshStandardMaterial({
    map: matsTail.mat_door_steel.map,
    color: new THREE.Color('#5c5e5e'),
    roughnessMap: matsTail.mat_door_steel.roughnessMap,
    roughness: 0.56,
    metalness: 0.74,
    envMapIntensity: 1.15
  });
  connGltf.scene.traverse((obj) => {
    if (!obj.isMesh) return;
    const matName = obj.material?.name || '';
    if (matName === 'mat_door_rubber') obj.material = matsTail.mat_door_rubber;
    else if (matName === 'mat_door_steel') obj.material = matsTail.mat_door_steel;
    else if (matName === 'mat_conn_lamp') obj.material = matsTail.mat_conn_lamp;
    else obj.material = connSteelDark;
    obj.castShadow = true;
    obj.receiveShadow = true;
  });

  const root = new THREE.Group();
  root.name = 'EMU600_MultiCarriagePool_R1A';
  scene.add(root);

  const innerW = gameplayConfig.carriage.innerHalfWidth;
  const halfLen = gameplayConfig.carriage.length * 0.5;
  const windows = [
    { z: 6.26, w: 1.06 }, { z: 3.22, w: 1.32 }, { z: 1.58, w: 1.32 },
    { z: -1.58, w: 1.32 }, { z: -3.22, w: 1.32 }, { z: -6.26, w: 1.06 }
  ];
  const doorCenters = [4.8, 0.0, -4.8];
  const strapZs = [];
  for (let z = -5.6; z <= 5.65; z += 0.62) {
    if (Math.abs(z - 4.8) < 0.22 || Math.abs(z) < 0.22 || Math.abs(z + 4.8) < 0.22) continue;
    strapZs.push(z);
  }

  const carCenters = gameplayConfig.carriage.carCenters;
  const connectorsCfg = gameplayConfig.carriage.connectors || [];
  const connectedFromCars = new Set(connectorsCfg.map((c) => c.fromCar));
  // Repeating EM601 plates across all 15 Act 5 endless carriages reinforce the eerie loop; final Car 6 restores ET602
  const carNumbers = carCenters.map((_, idx) => {
    if (idx === 0) return 'EMC601';
    if (idx === 1) return 'EP601';
    if (idx === 2) return 'ET601';
    if (idx === carCenters.length - 1) return 'ET602';
    return 'EM601';
  });
  const cars = [];
  const connectorGroups = [];
  const gangwayDoors = [];
  const emergencyStrips = [];
  const marquees = [];

  // Fallback compact seal ONLY for car joints not yet converted to dual-door connectors in 1A (Car 2-3, Car 3-4)
  const bellowsMat = new THREE.MeshStandardMaterial({ color: '#17191c', roughness: 0.9, metalness: 0.04 });
  const bellowsTopGeo = new THREE.BoxGeometry(1.06, 0.14, 0.30);
  const bellowsSideGeo = new THREE.BoxGeometry(0.12, 2.16, 0.30);

  const marqueeSetDay = dialogueConfig.marquee.dayNormal;
  const marqueeSetGlitch = dialogueConfig.marquee.dayGlitch;
  const marqueeSetNight = dialogueConfig.marquee.nightAnomaly;

  carCenters.forEach((centerZ, carIdx) => {
    const carGroup = new THREE.Group();
    carGroup.name = `EMU600_Car_${carIdx + 1}`;
    carGroup.position.set(0, 0, centerZ);
    root.add(carGroup);

    // 1. Clean native static car geometry (Car 1 solid rear; Car 2+ native open both ends!)
    const carClone = (carIdx === 0 ? carTailGltf.scene : carMidGltf.scene).clone(true);
    carGroup.add(carClone);

    // 2. 16 ceiling fluorescent diffusers
    let tIdx = 0;
    for (const lx of [-0.56, 0.56]) {
      for (const lz of tubeZs) {
        const m = new THREE.Mesh(tubeGeo, sharedTubeMats[tIdx++]);
        m.position.set(lx, 2.371, lz);
        carGroup.add(m);
      }
    }

    // 3. Reserved Act 5 red emergency strip above front gangway door
    const eStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.045, 0.03),
      new THREE.MeshBasicMaterial({ color: '#ff2418' })
    );
    eStrip.position.set(0, 2.045, -halfLen + 0.095);
    eStrip.visible = false;
    carGroup.add(eStrip);
    emergencyStrips.push(eStrip);

    // 4. Reflective window & side-door glass panes
    for (const side of [-1, 1]) {
      const rotY = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      for (const w of windows) {
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(w.w - 0.03, 0.91), matsTail.mat_glass);
        pane.rotation.y = rotY;
        pane.position.set(side * (innerW + 0.042), 1.44, w.z);
        carGroup.add(pane);
      }
      for (const dz of doorCenters) {
        for (const ls of [-1, 1]) {
          const dp = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.86), matsTail.mat_glass);
          dp.rotation.y = rotY;
          dp.position.set(side * (innerW + 0.042), 1.37, dz + ls * 0.308);
          carGroup.add(dp);
        }
      }
    }

    // 5. Instanced 3D hanging triangular straps
    if (ringGeo && beltGeo) {
      const count = strapZs.length * 2;
      const ringInst = new THREE.InstancedMesh(ringGeo, matsTail.mat_strap_plastic, count);
      const beltInst = new THREE.InstancedMesh(beltGeo, matsTail.mat_rubber, count);
      ringInst.castShadow = true;
      const dummy = new THREE.Object3D();
      let idx = 0;
      for (const side of [-1, 1]) {
        for (const sz of strapZs) {
          dummy.position.set(side * 0.80, 1.98, sz);
          dummy.rotation.set(0, Math.PI / 2, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          ringInst.setMatrixAt(idx, dummy.matrix);
          beltInst.setMatrixAt(idx, dummy.matrix);
          idx++;
        }
      }
      carGroup.add(ringInst, beltInst);
    }

    // 6. Taiwanese decals, route maps, intercom (left side, clear of +X sliding door!) & car number plate
    for (const side of [-1, 1]) {
      const faceIn = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      const wallX = side * (innerW - 0.015);
      for (const dz of doorCenters) {
        for (const ls of [-1, 1]) {
          const c = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.22), matCaution);
          c.position.set(side * (innerW + 0.018), 0.66, dz + ls * 0.308);
          c.rotation.y = faceIn;
          carGroup.add(c);
        }
        const rm = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.22), matRoute);
        rm.position.set(side * (innerW - 0.059), 2.025, dz);
        rm.rotation.y = faceIn;
        carGroup.add(rm);
      }
      for (const nz of [4.0, -4.0]) {
        const ns = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.21), matNoSmoke);
        ns.position.set(wallX, 1.48, nz);
        ns.rotation.y = faceIn;
        carGroup.add(ns);
      }
      for (const pz of [6.18, -6.18]) {
        const pr = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.16), matPriority);
        pr.position.set(wallX, 2.06, pz);
        pr.rotation.y = faceIn;
        carGroup.add(pr);
      }
      const adZones = [3.65, -0.85, -3.65];
      adZones.forEach((az, i) => {
        const adCard = new THREE.Group();
        // BUG-07 FIX: Use 'YXZ' Euler order so Y faces the aisle FIRST and X tilts cleanly downward
        // while keeping top/bottom edges 100% horizontally level; mounted cleanly clear of ±0.85 grab poles!
        adCard.rotation.order = 'YXZ';
        adCard.position.set(side * 1.05, 2.14, az);
        adCard.rotation.y = faceIn;
        adCard.rotation.x = 0.18;
        const back = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.25, 0.014), matAdBack);
        const front = new THREE.Mesh(new THREE.PlaneGeometry(0.60, 0.22), matAds[(i + carIdx) % matAds.length]);
        front.position.z = 0.009;
        adCard.add(back, front);
        carGroup.add(adCard);
      });
    }

    const numTex = createCarNumberTexture(carNumbers[carIdx] || 'EM601', maxAniso);
    const numMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.32, 0.088),
      new THREE.MeshStandardMaterial({ map: numTex, roughness: 0.42, metalness: 0.22, polygonOffset: true, polygonOffsetFactor: -2 })
    );
    numMesh.position.set(-0.62, 1.98, -halfLen + 0.070);
    carGroup.add(numMesh);

    const ic = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.21), matIntercom);
    ic.position.set(-0.64, 1.46, -halfLen + 0.070);
    carGroup.add(ic);

    // 7. LED Marquee above front gangway door
    const initialMsgs = carIdx === 1 ? marqueeSetGlitch : marqueeSetDay;
    const marquee = createMarqueeDisplay(initialMsgs, maxAniso);
    const mqMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.76, 0.118),
      new THREE.MeshBasicMaterial({ map: marquee.texture })
    );
    mqMesh.position.set(0, 2.135, -halfLen + 0.142);
    carGroup.add(mqMesh);
    marquees.push({ carIdx, api: marquee, mesh: mqMesh });

    // 8. Fallback compact seal on joints without dual-door connectors, plus closed end-door leaf on final Car 6 front bulkhead
    if (carIdx < carCenters.length - 1 && !connectedFromCars.has(carIdx)) {
      const bTop = new THREE.Mesh(bellowsTopGeo, bellowsMat);
      bTop.position.set(0, 2.10, -halfLen);
      const bLeft = new THREE.Mesh(bellowsSideGeo, bellowsMat);
      bLeft.position.set(-0.50, 1.08, -halfLen);
      const bRight = new THREE.Mesh(bellowsSideGeo, bellowsMat);
      bRight.position.set(0.50, 1.08, -halfLen);
      carGroup.add(bTop, bLeft, bRight);
    }
    if (carIdx === carCenters.length - 1) {
      // Closed stainless gangway door on Car 6 front wall so there is never an open void at the end of the corridor
      const endDoor = doorGltf.scene.clone(true);
      endDoor.position.set(0, 0, -halfLen + 0.105);
      const endGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.72), matsTail.mat_glass);
      endGlass.position.set(0, 1.42, -halfLen + 0.105);
      carGroup.add(endDoor, endGlass);
    }

    cars.push({ carIdx, centerZ, group: carGroup });
  });

  // 9. Mount dedicated 1.40m inter-car dual-door connector(s) (Round 1A: Car 1 <-> Car 2 at Z=-7.90!)
  for (const cCfg of connectorsCfg) {
    const connClone = connGltf.scene.clone(true);
    connClone.name = `InterCarConnector_${cCfg.id}`;
    connClone.position.set(0, 0, cCfg.centerZ);
    root.add(connClone);
    connectorGroups.push({ cfg: cCfg, group: connClone });
  }

  // 10. Mount independent sliding gangway doors from config/gameplay.json (Door 1A, Door 1B, Door 2, Door 3)
  (gameplayConfig.carriage.doors || []).forEach((dCfg, idx) => {
    const doorGroup = new THREE.Group();
    doorGroup.name = `GangwayDoor_${dCfg.id}`;
    doorGroup.position.set(0, 0, dCfg.visualZ);
    const doorClone = doorGltf.scene.clone(true);
    doorGroup.add(doorClone);

    const gdGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.72), matsTail.mat_glass);
    gdGlass.position.set(0, 1.42, 0);
    doorGroup.add(gdGlass);

    root.add(doorGroup);
    gangwayDoors.push({
      index: idx,
      id: dCfg.id,
      label: dCfg.label,
      fromPlusZLabel: dCfg.fromPlusZLabel,
      fromMinusZLabel: dCfg.fromMinusZLabel,
      atZ: dCfg.atZ,
      visualZ: dCfg.visualZ,
      isConnectorDoor: Boolean(dCfg.isConnectorDoor),
      isAct3JammedDoor: Boolean(dCfg.isAct3JammedDoor),
      isAct4EntryDoor: Boolean(dCfg.isAct4EntryDoor),
      isAct4ExitDoor: Boolean(dCfg.isAct4ExitDoor),
      isAct5EntryDoor: Boolean(dCfg.isAct5EntryDoor),
      isChaseDoor: Boolean(dCfg.isChaseDoor),
      isAct6EntryDoor: Boolean(dCfg.isAct6EntryDoor),
      padlockId: dCfg.padlockId || null,
      carIndex: dCfg.carIndex,
      group: doorGroup,
      slide: 0,
      open: false,
      closing: false,
      entry: 1
    });
  });

  function applyLampState(flCfg, showRedStrip = false) {
    for (const matSet of [matsTail, matsMid]) {
      matSet.mat_lamp.color.set('#222729');
      matSet.mat_lamp.emissive.set('#000000');
      matSet.mat_lamp.emissiveIntensity = 0;
    }
    const pattern = flCfg.tubePattern || new Array(16).fill(1);
    sharedTubeMats.forEach((mat, idx) => {
      const mult = pattern[idx] ?? 1.0;
      tubeBaseMultipliers[idx] = mult;
      mat.emissive.set(flCfg.emissiveColor);
      mat.emissiveIntensity = flCfg.emissiveIntensity * mult;
      mat.color.set(mult > 0.05 ? '#dde5e6' : '#1b2022');
    });

    for (const s of emergencyStrips) s.visible = Boolean(showRedStrip);
  }

  function setCustomTubeIntensities(intensities, emissiveColorHex = '#cde9f2') {
    sharedTubeMats.forEach((mat, idx) => {
      const val = Math.max(0, intensities[idx] ?? 0);
      mat.emissive.set(emissiveColorHex);
      mat.emissiveIntensity = val;
      mat.color.set(val > 0.08 ? '#d6e3e6' : '#1b2022');
    });
  }

  function updateLampFlicker(t, flCfg) {
    const indices = flCfg.flickerIndices || [];
    for (const idx of indices) {
      const mat = sharedTubeMats[idx];
      if (!mat) continue;
      const base = tubeBaseMultipliers[idx] * flCfg.emissiveIntensity;
      const wave = 0.72 + 0.28 * Math.sin(t * 13.0 + idx * 3.1) * Math.sin(t * 29.0 + idx * 1.7);
      const dip = Math.sin(t * 2.3 + idx * 4.7) > 0.92 ? 0.22 : 1.0;
      mat.emissiveIntensity = Math.max(0.02, base * wave * dip);
    }
  }

  let currentCarIndex = 0;
  function updateActiveCarriage(playerZ) {
    let nearest = 0;
    let bestDist = Infinity;
    for (let i = 0; i < carCenters.length; i++) {
      const d = Math.abs(playerZ - carCenters[i]);
      if (d < bestDist) {
        bestDist = d;
        nearest = i;
      }
    }
    currentCarIndex = nearest;
    // Keep 1 car behind (for looking back at monster!) + current + 2 cars ahead visible (zero horizon black-wall during endless Act 5!)
    for (const c of cars) {
      c.group.visible = c.carIdx >= nearest - 1 && c.carIdx <= nearest + 2;
    }
    for (const cg of connectorGroups) {
      const dz = playerZ - cg.cfg.centerZ; // positive = connector is ahead (-Z)
      cg.group.visible = dz > -26 && dz < 42;
    }
    for (const d of gangwayDoors) {
      const dz = playerZ - d.atZ;
      d.group.visible = dz > -26 && dz < 42;
    }
    return { carIndex: nearest, centerZ: carCenters[nearest] };
  }

  function setNightMarquee(isNight) {
    for (const m of marquees) {
      if (isNight) {
        m.api.setMessages?.(marqueeSetNight, '#ff4d3c');
      } else {
        m.api.setMessages?.(m.carIdx === 1 ? marqueeSetGlitch : marqueeSetDay, '#ff6835');
      }
    }
  }

  function setChaseMarquee(mode) {
    const chaseMsgs = ['不要回頭', '第 5 節　無限車廂', '無法停靠', '不要停下來'];
    const act6Msgs = ['下一站：望雲', '本次列車即將抵達終點站 望雲'];
    const act6StoppedMsgs = ['終點站：望雲站', '左側車門開啟　請下車'];
    for (const m of marquees) {
      if (mode === 'chase') {
        m.api.setMessages?.(chaseMsgs, '#ff2d1f');
      } else if (mode === 'act6') {
        m.api.setMessages?.(act6Msgs, '#7de6ff');
      } else if (mode === 'act6_stopped') {
        m.api.setMessages?.(act6StoppedMsgs, '#7dffb8');
      }
    }
  }

  function carWorldZ(carIdx, localZ) {
    return (carCenters[carIdx] ?? 0) + localZ;
  }

  updateActiveCarriage(0);

  return {
    root,
    cars,
    connectorGroups,
    gangwayDoors,
    carWorldZ,
    get currentCarIndex() {
      return currentCarIndex;
    },
    applyLampState,
    setCustomTubeIntensities,
    updateLampFlicker,
    updateActiveCarriage,
    setNightMarquee,
    setChaseMarquee,
    setAllVisibleForWarmup(flag) {
      for (const c of cars) c.group.visible = flag;
      for (const cg of connectorGroups) cg.group.visible = flag;
      for (const d of gangwayDoors) d.group.visible = flag;
    },
    update(dt) {
      for (const m of marquees) {
        if (cars[m.carIdx].group.visible) m.api.update(dt);
      }
    }
  };
}
