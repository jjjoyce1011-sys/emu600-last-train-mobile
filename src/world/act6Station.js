import * as THREE from 'three';

function createExitSignTexture(anisotropy) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#122026';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#6ec9b0';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 176);

  ctx.fillStyle = '#d7f3ec';
  ctx.font = 'bold 42px "PingFang TC", "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('← 左側下車車門', 256, 82);

  ctx.fillStyle = '#8fd3c2';
  ctx.font = 'bold 28px "PingFang TC", "Noto Sans TC", sans-serif';
  ctx.fillText('終點站：望雲站月台', 256, 140);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function createWangyunSignTexture(anisotropy) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');

  // Classic Taiwanese TRA night station signboard (deep blue upper bar + crisp white lower field)
  ctx.fillStyle = '#123154';
  ctx.fillRect(0, 0, 512, 86);
  ctx.fillStyle = '#d6e3ea';
  ctx.fillRect(0, 86, 512, 170);

  ctx.fillStyle = '#e7f1f6';
  ctx.font = 'bold 34px "PingFang TC", "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('臺灣鐵路　南線（夜間終點）', 256, 56);

  ctx.fillStyle = '#102438';
  ctx.font = 'bold 84px "PingFang TC", "Noto Sans TC", sans-serif';
  ctx.fillText('望  雲', 256, 184);

  ctx.fillStyle = '#2d465c';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText('WANGYUN STATION', 256, 232);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

/**
 * Lightweight, zero-extra-light Act 6 Station Arrival & Designated Exit Door module:
 * - Mounted ONLY in Car 6 (carIndex = 20, centerZ = -316.0), strictly visibility-culled outside Car 6!
 * - Overhead EMU600 door indicator lamp (amber while decelerating -> breathing emerald-cyan when unlocked).
 * - Crisp Left Center Exit Door placard (`← 左側下車車門｜終點站：望雲站月台`).
 * - Subtle night exterior platform edge + distant `望雲` signboard gliding gently to a halt outside the left windows
 *   (uses emissive/standard meshes only — ZERO extra Three.js lights, preserving approved N3 lighting & 60 FPS!).
 */
export function buildAct6StationProps(scene, renderer, gameplayConfig) {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const carCenters = gameplayConfig?.carriage?.carCenters || [];
  const a6 = gameplayConfig?.acts?.act6 || {};
  const carIdx = a6.carIndex ?? Math.max(0, carCenters.length - 1);
  const centerZ = carCenters[carIdx] ?? -110.6;
  const doorLocalZ = a6.exitDoor?.localZ ?? 0.0;
  const doorWorldZ = centerZ + doorLocalZ;

  const root = new THREE.Group();
  root.name = 'Act6_StationArrival_Group';
  root.visible = false;
  scene.add(root);

  // 1. Designated Left Center Door Overhead Status Indicator Lamp (amber decelerating -> soft green ready)
  const lampHousingMat = new THREE.MeshStandardMaterial({ color: '#262b2e', metalness: 0.6, roughness: 0.45 });
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#d89228') });

  const lampHousing = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.075, 0.36), lampHousingMat);
  lampHousing.position.set(-1.35, 1.97, doorWorldZ);
  const lampLens = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.042, 0.28), lampGlowMat);
  lampLens.position.set(-1.32, 1.97, doorWorldZ);
  root.add(lampHousing, lampLens);

  // 2. Left Center Exit Door Placard (cleanly mounted on wall beside designated door, facing +X into aisle)
  const signTex = createExitSignTexture(maxAniso);
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissive: new THREE.Color('#1d443b'),
    emissiveIntensity: 0.35,
    roughness: 0.48
  });
  const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.16), signMat);
  signMesh.name = 'Act6_ExitDoor_Sign';
  signMesh.position.set(-1.385, 1.72, doorWorldZ + 0.86);
  signMesh.rotation.y = Math.PI / 2;
  root.add(signMesh);

  // 3. Subtle Floor Threshold Marker right in front of the Left Center Exit Door (visible once unlocked)
  const floorMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#6fe6c0'),
    transparent: true,
    opacity: 0.0,
    depthWrite: false
  });
  const floorStrip = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 1.38), floorMat);
  floorStrip.name = 'Act6_ExitDoor_FloorCue';
  floorStrip.rotation.x = -Math.PI / 2;
  floorStrip.position.set(-1.10, 0.012, doorWorldZ);
  root.add(floorStrip);

  // 3b. Bright Open-Doorway Escape Frame Cue on Left Center Exit Door (clearly signals open escape path during monster rush!)
  const openDoorMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#7cf0d2'),
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const openDoorGlow = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 1.92), openDoorMat);
  openDoorGlow.name = 'Act6_ExitDoor_OpenGlow';
  openDoorGlow.rotation.y = Math.PI / 2;
  openDoorGlow.position.set(-1.385, 0.98, doorWorldZ);
  root.add(openDoorGlow);

  // 4. Exterior Night Platform Silhouette outside Left Windows (-X) — slides smoothly to a stop with the train!
  const platformGroup = new THREE.Group();
  platformGroup.name = 'Act6_WangyunPlatform_Preview';
  root.add(platformGroup);

  const concreteMat = new THREE.MeshStandardMaterial({
    color: '#2c3338',
    emissive: '#0e171c',
    emissiveIntensity: 0.55,
    roughness: 0.92
  });
  const yellowLineMat = new THREE.MeshBasicMaterial({ color: '#9c8628' });
  const canopyMat = new THREE.MeshStandardMaterial({ color: '#1b2228', roughness: 0.85 });

  // Quiet weathered concrete station platform right outside the left doors (-X)
  const platDeck = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.85, 22.0), concreteMat);
  platDeck.position.set(-3.35, -0.45, doorWorldZ);
  const yellowLine = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.015, 22.0), yellowLineMat);
  yellowLine.position.set(-1.90, -0.015, doorWorldZ);
  const canopyBeam = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.16, 22.0), canopyMat);
  canopyBeam.position.set(-3.45, 2.85, doorWorldZ);
  platformGroup.add(platDeck, yellowLine, canopyBeam);

  // Dim glowing Taiwanese `望雲` station signboard clearly visible outside the left window when halted!
  const stationTex = createWangyunSignTexture(maxAniso);
  const stationSignMat = new THREE.MeshBasicMaterial({ map: stationTex, color: new THREE.Color('#9db7c4') });
  const stationSign = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.71), stationSignMat);
  stationSign.name = 'Act6_WangyunStation_Signboard';
  stationSign.position.set(-3.45, 1.56, doorWorldZ - 1.55);
  stationSign.rotation.y = Math.PI / 2;
  platformGroup.add(stationSign);

  const postMat = new THREE.MeshStandardMaterial({ color: '#262d32', roughness: 0.7 });
  const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 2.85, 8), postMat);
  signPost.position.set(-3.55, 1.40, doorWorldZ - 1.55);
  platformGroup.add(signPost);

  // Cool dim fluorescent platform canopy strip (emissive only, 0 extra lights!)
  const platLamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.04, 16.0),
    new THREE.MeshBasicMaterial({ color: '#8ab8c4' })
  );
  platLamp.position.set(-3.2, 2.74, doorWorldZ);
  platformGroup.add(platLamp);

  const amberColor = new THREE.Color('#d89228');
  const readyColor = new THREE.Color('#42e3a4');

  function update(dt, totalTime, playerZ, activeAct6, speedRatio, doorUnlocked, reduceFlashes = false) {
    const show = activeAct6 && Math.abs(playerZ - centerZ) < 28;
    root.visible = show;
    if (!show) return;

    // Platform glides smoothly into alignment along Z as speedRatio decays 1 -> 0!
    const approachShift = Math.min(1, speedRatio) * 14.0;
    platformGroup.visible = speedRatio < 0.78;
    platformGroup.position.z = -approachShift;

    if (doorUnlocked) {
      const pulse = reduceFlashes ? 1 : 0.72 + 0.28 * Math.sin(totalTime * 5.2);
      lampGlowMat.color.copy(readyColor).multiplyScalar(pulse);
      floorMat.opacity = 0.42 * pulse;
      openDoorMat.opacity = 0.16 + 0.10 * pulse;
      signMat.emissiveIntensity = 0.72;
    } else {
      const blink = reduceFlashes || Math.sin(totalTime * 5.0) > 0 ? 1.0 : 0.45;
      lampGlowMat.color.copy(amberColor).multiplyScalar(blink);
      floorMat.opacity = 0.0;
      openDoorMat.opacity = 0.0;
      signMat.emissiveIntensity = 0.25;
    }
  }

  function reset() {
    root.visible = false;
    platformGroup.visible = false;
    platformGroup.position.z = 0;
    floorMat.opacity = 0;
    openDoorMat.opacity = 0;
    lampGlowMat.color.copy(amberColor);
  }

  return {
    root,
    centerZ,
    doorWorldZ,
    update,
    reset
  };
}
