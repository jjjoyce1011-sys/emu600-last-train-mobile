import * as THREE from 'three';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Builds visible 3D crossed iron chains + distinct padlock assemblies across locked gangway doors
 * (`door_5a` keypad steel lock `0817` & `door_6a` 4-wheel brass rotary padlock `0821`).
 * Plays a clean shackle-pop & chain-drop animation on unlock so doorways are never obstructed!
 */
export function buildChainLockProps(scene, gameplayConfig, puzzlesConfig) {
  const root = new THREE.Group();
  root.name = 'V02_ChainLockProps_Group';
  scene.add(root);

  const chainIronMat = new THREE.MeshStandardMaterial({
    color: '#34383d',
    emissive: '#140808',
    emissiveIntensity: 0.25,
    metalness: 0.84,
    roughness: 0.46
  });
  const keypadBodyMat = new THREE.MeshStandardMaterial({
    color: '#2c3238',
    emissive: '#120808',
    emissiveIntensity: 0.28,
    metalness: 0.72,
    roughness: 0.42
  });
  const keypadBtnMat = new THREE.MeshStandardMaterial({
    color: '#b8c0c8',
    emissive: '#22262b',
    emissiveIntensity: 0.22,
    metalness: 0.45,
    roughness: 0.35
  });
  const brassBodyMat = new THREE.MeshStandardMaterial({
    color: '#8f6b32',
    emissive: '#241406',
    emissiveIntensity: 0.28,
    metalness: 0.78,
    roughness: 0.38
  });
  const dialWheelMat = new THREE.MeshStandardMaterial({
    color: '#d4c49c',
    emissive: '#2c2212',
    emissiveIntensity: 0.25,
    metalness: 0.55,
    roughness: 0.42
  });
  const shackleMat = new THREE.MeshStandardMaterial({
    color: '#9ea5ac',
    metalness: 0.88,
    roughness: 0.30
  });

  // Shared reusable link geometry (low-poly torus link for crisp iron chain silhouette)
  const linkGeo = new THREE.TorusGeometry(0.026, 0.008, 6, 12);

  function buildDiagonalChainStrand(pStart, pEnd, linksCount) {
    const strand = new THREE.Group();
    const dir = new THREE.Vector3().subVectors(pEnd, pStart);
    const len = dir.length();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.clone().normalize());

    for (let i = 0; i < linksCount; i++) {
      const t = i / (linksCount - 1);
      const link = new THREE.Mesh(linkGeo, chainIronMat);
      link.position.lerpVectors(pStart, pEnd, t);
      // Slight realistic gravity sag along chain span
      link.position.y -= Math.sin(t * Math.PI) * 0.045;
      link.quaternion.copy(quat);
      // Alternate link twist by 90deg so links interlock realistically
      link.rotateX(i % 2 === 0 ? 0.25 : Math.PI / 2 + 0.25);
      link.scale.set(1.25, 0.82, 1.0);
      strand.add(link);
    }
    return strand;
  }

  const doorsById = new Map((gameplayConfig?.carriage?.doors || []).map((d) => [d.id, d]));
  const locksMap = new Map();

  for (const [lockId, cfg] of Object.entries(puzzlesConfig?.locks || {})) {
    const doorCfg = doorsById.get(cfg.doorId);
    if (!doorCfg) continue;

    // Mount cleanly on the +Z (interior approach) face of the gangway door!
    const doorFaceZ = (doorCfg.visualZ ?? doorCfg.atZ) + 0.145;
    const assembly = new THREE.Group();
    assembly.name = `ChainLock_${lockId}`;
    assembly.position.set(0, 0, doorFaceZ);
    root.add(assembly);

    // Two crossed heavy chains bolted across the sliding doorway opening
    const chainLeftGroup = new THREE.Group();
    const chainRightGroup = new THREE.Group();
    const strandA = buildDiagonalChainStrand(
      new THREE.Vector3(-0.46, 1.48, 0),
      new THREE.Vector3(0.46, 0.92, 0.012),
      20
    );
    const strandB = buildDiagonalChainStrand(
      new THREE.Vector3(-0.46, 0.92, 0.012),
      new THREE.Vector3(0.46, 1.48, 0),
      20
    );
    chainLeftGroup.add(strandA);
    chainRightGroup.add(strandB);
    assembly.add(chainLeftGroup, chainRightGroup);

    // Center padlock assembly (visually distinct between Keypad Lock #1 and 4-Wheel Dial Lock #2!)
    const lockPivot = new THREE.Group();
    lockPivot.position.set(0, 1.18, 0.035);
    assembly.add(lockPivot);

    const shackle = new THREE.Mesh(
      new THREE.TorusGeometry(0.046, 0.010, 8, 16, Math.PI),
      shackleMat
    );
    shackle.position.set(0, 0.068, 0);
    lockPivot.add(shackle);

    let ledMat = null;
    if (cfg.uiType === 'keypad') {
      // Steel 4-digit keypad box with 3x4 miniature metallic keys & status LED
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.165, 0.048), keypadBodyMat);
      lockPivot.add(body);

      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(0.098, 0.032, 0.010),
        new THREE.MeshBasicMaterial({ color: '#451210' })
      );
      screen.position.set(0, 0.046, 0.023);
      lockPivot.add(screen);

      ledMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3324') });
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.010, 8, 8), ledMat);
      led.position.set(0.046, 0.066, 0.025);
      lockPivot.add(led);

      const keyGeo = new THREE.BoxGeometry(0.018, 0.014, 0.010);
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 3; c++) {
          const k = new THREE.Mesh(keyGeo, keypadBtnMat);
          k.position.set(-0.028 + c * 0.028, 0.014 - r * 0.023, 0.024);
          lockPivot.add(k);
        }
      }
    } else {
      // Weathered brass 4-wheel rotary combination padlock
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.145, 0.052), brassBodyMat);
      lockPivot.add(body);

      ledMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#e89f2c') });
      const notch = new THREE.Mesh(new THREE.BoxGeometry(0.122, 0.008, 0.008), ledMat);
      notch.position.set(0, 0.038, 0.027);
      lockPivot.add(notch);

      // 4 distinct rotary number wheels along the brass body
      const wheelGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.022, 12);
      wheelGeo.rotateZ(Math.PI / 2);
      for (let d = 0; d < 4; d++) {
        const wheel = new THREE.Mesh(wheelGeo, dialWheelMat);
        wheel.position.set(-0.048 + d * 0.032, -0.006, 0.018);
        lockPivot.add(wheel);
      }
    }

    locksMap.set(lockId, {
      id: lockId,
      cfg,
      doorZ: doorCfg.atZ,
      assembly,
      chainLeftGroup,
      chainRightGroup,
      lockPivot,
      shackle,
      ledMat,
      state: 'locked', // 'locked' | 'unlocking' | 'unlocked'
      animT: 0
    });
  }

  function applyPose(entry, u) {
    const c = clamp(u, 0, 1);
    const e = c * c * (3 - 2 * c);
    // Shackle pops upward cleanly in first 25% of animation
    const pop = clamp(c / 0.25, 0, 1);
    entry.shackle.position.y = 0.068 + pop * 0.032;
    entry.shackle.rotation.y = pop * 0.55;

    // Padlock & chains drop to floor edges and clear doorway completely!
    const drop = clamp((c - 0.18) / 0.82, 0, 1);
    const dropEase = drop * drop;
    entry.lockPivot.position.set(dropEase * 0.44, 1.18 - dropEase * 1.10, 0.035 + dropEase * 0.14);
    entry.lockPivot.rotation.set(dropEase * 0.9, dropEase * 0.6, -dropEase * 1.4);

    entry.chainLeftGroup.position.set(-dropEase * 0.42, -dropEase * 0.92, dropEase * 0.12);
    entry.chainLeftGroup.rotation.z = dropEase * 0.48;
    entry.chainRightGroup.position.set(dropEase * 0.42, -dropEase * 0.92, dropEase * 0.12);
    entry.chainRightGroup.rotation.z = -dropEase * 0.48;

    if (entry.ledMat) {
      if (entry.state === 'locked') {
        entry.ledMat.color.set(entry.cfg.uiType === 'keypad' ? '#ff3324' : '#e89f2c');
      } else {
        entry.ledMat.color.set('#3be898');
      }
    }
    entry.assembly.visible = c < 0.99;
  }

  function triggerUnlock(lockId) {
    const entry = locksMap.get(lockId);
    if (!entry || entry.state !== 'locked') return false;
    entry.state = 'unlocking';
    entry.animT = 0;
    return true;
  }

  function setImmediateUnlocked(lockId) {
    const entry = locksMap.get(lockId);
    if (!entry) return;
    entry.state = 'unlocked';
    entry.animT = 1;
    applyPose(entry, 1);
  }

  function isUnlocked(lockId) {
    const entry = locksMap.get(lockId);
    return !entry || entry.state === 'unlocked' || entry.state === 'unlocking';
  }

  function update(dt, totalTime, playerZ, visibleInCampaign) {
    root.visible = Boolean(visibleInCampaign);
    if (!visibleInCampaign) return;

    for (const entry of locksMap.values()) {
      const near = Math.abs(playerZ - entry.doorZ) < 28;
      if (entry.state === 'unlocking') {
        entry.animT += dt / 0.92;
        if (entry.animT >= 1) {
          entry.animT = 1;
          entry.state = 'unlocked';
        }
        applyPose(entry, entry.animT);
      } else if (entry.state === 'locked') {
        entry.assembly.visible = near;
        // Subtle pulsing LED indicator on locked padlock so player spots it clearly in dark-red carriage
        if (entry.ledMat && near) {
          const pulse = 0.65 + 0.35 * Math.sin(totalTime * 4.2);
          if (entry.cfg.uiType === 'keypad') {
            entry.ledMat.color.setRGB(1.0 * pulse, 0.18 * pulse, 0.12 * pulse);
          } else {
            entry.ledMat.color.setRGB(0.92 * pulse, 0.64 * pulse, 0.18 * pulse);
          }
        }
      } else {
        entry.assembly.visible = false;
      }
    }
  }

  function reset() {
    for (const entry of locksMap.values()) {
      entry.state = 'locked';
      entry.animT = 0;
      applyPose(entry, 0);
      entry.assembly.visible = true;
    }
  }

  return {
    root,
    locksMap,
    triggerUnlock,
    setImmediateUnlocked,
    isUnlocked,
    update,
    reset
  };
}
