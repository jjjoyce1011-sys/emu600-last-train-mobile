import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

/**
 * Generates an interior nighttime PMREM cubemap with pitch-black window cutouts
 * and authentic ceiling light strips so stainless steel poles, doors, glass, and floor
 * reflect real nighttime train highlights instead of an outdoor sunset sky!
 */
function buildNightInteriorEnv(renderer, mode) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const isRed = mode === 'night_red';
  const isDark = mode === 'night_dark';
  const isBright = mode === 'night_bright';
  const isStation = mode === 'night_station';

  envScene.background = new THREE.Color(isRed ? '#0d0203' : isStation ? '#070f0e' : '#04070a');

  // Interior walls (dim cool slate, crimson, or misty greenish station night)
  const wallCol = isRed ? '#330b0a' : isStation ? '#1b2b27' : isBright ? '#3a5058' : isDark ? '#0c1317' : '#1f2f36';
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(14, 7, 22),
    new THREE.MeshBasicMaterial({ color: wallCol, side: THREE.BackSide })
  );
  envScene.add(box);

  // Pitch-black night windows along both sides (-X, +X)
  const blackWinMat = new THREE.MeshBasicMaterial({ color: '#010203' });
  for (const sx of [-6.9, 6.9]) {
    const winBand = new THREE.Mesh(new THREE.PlaneGeometry(19, 2.6), blackWinMat);
    winBand.position.set(sx, 0.2, 0);
    winBand.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
    envScene.add(winBand);
  }

  // Ceiling fluorescent or red emergency reflection strips (+Y)
  const stripScalar = isBright ? 6.0 : isStation ? 5.6 : isRed ? 4.2 : isDark ? 0.85 : 4.0;
  const stripColor = new THREE.Color(isRed ? '#ff2a1c' : isStation ? '#c2fae0' : '#dcf4fb').multiplyScalar(stripScalar);
  const stripMat = new THREE.MeshBasicMaterial({ color: stripColor });

  if (isDark) {
    // Only a dim distant reflection strip so chrome poles keep subtle rim glints
    const farStrip = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.2), stripMat);
    farStrip.position.set(0, 3.35, -8.5);
    farStrip.rotation.x = Math.PI / 2;
    envScene.add(farStrip);
  } else {
    for (const x of [-2.1, 2.1]) {
      const len = isBright ? 19 : 11;
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.48, len), stripMat);
      strip.position.set(x, 3.38, 0);
      strip.rotation.x = Math.PI / 2;
      envScene.add(strip);
    }
  }

  // Subtle floor bounce (-Y)
  const floorCol = isRed ? '#220606' : isBright ? '#283b40' : '#121b1f';
  const floorPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 21),
    new THREE.MeshBasicMaterial({ color: floorCol })
  );
  floorPlane.position.set(0, -3.38, 0);
  floorPlane.rotation.x = -Math.PI / 2;
  envScene.add(floorPlane);

  const envRT = pmrem.fromScene(envScene, 0.03);
  pmrem.dispose();
  return envRT;
}

/**
 * View-angle-feathered afternoon sunlight shafts distributed across all daytime carriages
 * so looking through gangway windows into the adjacent car shows IDENTICAL shafts before crossing!
 */
function buildSunShaftsAndDust(sunDir, cfg, carCenters = [0]) {
  const group = new THREE.Group();
  group.name = 'SunShaftsGroup';

  const shaftMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(cfg.color) },
      uOpacity: { value: cfg.opacity }
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      void main() {
        float edgeX = smoothstep(0.0, 0.34, vUv.x) * (1.0 - smoothstep(0.66, 1.0, vUv.x));
        float along = smoothstep(0.0, 0.22, 1.0 - vUv.y) * pow(vUv.y, 1.65);
        float viewFade = pow(abs(dot(normalize(vNormalW), normalize(vViewDirW))), 1.25);
        float alpha = edgeX * along * viewFade * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `
  });

  const inDir = sunDir.clone().normalize().negate();
  const windowZs = [6.26, 3.22, 1.58, -1.58, -3.22, -6.26];
  const shaftGeo = new THREE.PlaneGeometry(1.12, 2.85);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), sunDir.clone().normalize());

  for (const cz of carCenters) {
    for (const wz of windowZs) {
      const origin = new THREE.Vector3(-1.35, 1.48, cz + wz);
      const mid = origin.clone().addScaledVector(inDir, 1.25);
      const mesh = new THREE.Mesh(shaftGeo, shaftMat);
      mesh.position.copy(mid);
      mesh.quaternion.copy(q);
      group.add(mesh);
    }
  }

  const moteC = document.createElement('canvas');
  moteC.width = 64;
  moteC.height = 64;
  const mctx = moteC.getContext('2d');
  const mg = mctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  mg.addColorStop(0, 'rgba(255,244,218,1)');
  mg.addColorStop(0.35, 'rgba(255,226,180,0.45)');
  mg.addColorStop(1, 'rgba(255,212,155,0)');
  mctx.fillStyle = mg;
  mctx.fillRect(0, 0, 64, 64);
  const moteTex = new THREE.CanvasTexture(moteC);

  const moteCount = 54;
  const positions = new Float32Array(moteCount * 3);
  const phases = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    positions[i * 3] = -1.18 + Math.random() * 1.95;
    positions[i * 3 + 1] = 0.45 + Math.random() * 1.65;
    positions[i * 3 + 2] = -6.4 + Math.random() * 12.8;
    phases[i] = Math.random() * Math.PI * 2;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const moteMat = new THREE.PointsMaterial({
    color: '#ffe8c2',
    map: moteTex,
    size: 0.015,
    transparent: true,
    opacity: 0.20,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  group.add(motes);

  return {
    group,
    shaftMat,
    motes,
    setMotesCenterZ(zVal) {
      motes.position.z = zVal;
    },
    update(t, dt = 0.0167) {
      if (!group.visible) return;
      const stepScale = dt * 60;
      const pos = moteGeo.attributes.position;
      for (let i = 0; i < moteCount; i++) {
        pos.array[i * 3 + 1] += Math.sin(t * 0.42 + phases[i]) * 0.0002 * stepScale;
        pos.array[i * 3] += Math.cos(t * 0.28 + phases[i]) * 0.00014 * stepScale;
      }
      pos.needsUpdate = true;
    }
  };
}

// Active seconds. Two eased drops separated by a brief return to full light.
const faultProfiles = {
  5: { first: [0.14, 0.22], interval: [5, 9], depth: 0.55 },
  6: { first: [0.10, 0.18], interval: [4, 7], depth: 0.65 },
  7: { first: [0.06, 0.12], interval: [3, 5], depth: 0.75 },
  8: { first: [0.18, 0.26], interval: [2.6, 3.2], depth: 0.78 }
};
function dimPulse(t) {
  if (t <= 0 || t >= 0.46) return 0;
  return THREE.MathUtils.smoothstep(t, 0, 0.13) *
    (1 - THREE.MathUtils.smoothstep(t, 0.21, 0.46));
}
const sampleSeconds = ([min, max]) => min + Math.random() * (max - min);

function needsSteadyLight(player, car) {
  if (player.activeQte || player.qteImmunity > 0 || player.isCombatPaused() ||
      player.crowbarCombat.isSwinging() || player.crowbarCombat.isHitConfirmActive() ||
      player.jumpActive || player.crouchBlend > 0.05 ||
      player.getActiveConnector()) return true;
  if (car === 8) {
    const exit = player.cfg.acts.act6.exitDoor;
    return player.act6ExitScene || player.act6DoorUnlocked || player.car8MonsterState !== 'hidden' ||
      Math.abs(player.z - player.carZ(7, exit.localZ)) <= exit.reachZ;
  }
  if (player.getNearDoor() || player.getNearNewspaper()) return true;
  for (const hand of player.v02Hands.hands) {
    if (hand.carIndex === car - 1 && hand.state !== 'repelled' &&
        Math.abs(player.z - hand.worldZ) < 1.4) return true;
  }
  return false;
}

/**
 * First-person shadow-casting handheld flashlight with realistic core beam + wide soft spill.
 * Tracks camera orientation with subtle handheld offset so poles & seats cast dramatic side shadows.
 */
function createFlashlight(scene, cfg) {
  const group = new THREE.Group();
  group.name = 'FirstPersonFlashlight';

  // Primary shadow-casting LED core beam
  const spot = new THREE.SpotLight(
    cfg.color,
    cfg.intensity,
    cfg.distance,
    cfg.angle,
    cfg.penumbra,
    cfg.decay
  );
  spot.castShadow = true;
  const smSize = cfg.shadowMapSize || 1024;
  spot.shadow.mapSize.set(smSize, smSize);
  spot.shadow.camera.near = 0.18;
  spot.shadow.camera.far = cfg.distance;
  spot.shadow.bias = -0.00038;
  spot.shadow.normalBias = 0.018;

  // Soft wide outer spill beam (no shadow, simulates lens periphery & subtle close floor bounce)
  const spill = new THREE.SpotLight(
    cfg.color,
    cfg.spillIntensity,
    cfg.spillDistance,
    cfg.spillAngle,
    0.90,
    1.35
  );
  spill.castShadow = false;

  const target = new THREE.Object3D();
  const spillTarget = new THREE.Object3D();
  scene.add(spot, spill, target, spillTarget);
  spot.target = target;
  spill.target = spillTarget;

  let enabled = false;
  const offset = new THREE.Vector3(...(cfg.offset || [0.16, -0.18, -0.06]));
  const pitchDown = cfg.pitchDown ?? -0.075;
  const tmpPos = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpUp = new THREE.Vector3();
  const tmpTarget = new THREE.Vector3();
  const coreDir = new THREE.Vector3();
  const spillDir = new THREE.Vector3();
  const smoothDir = new THREE.Vector3(0, 0, -1);
  let initialized = false;
  let baseCore = cfg.intensity;
  let baseSpill = cfg.spillIntensity;
  let faultCar = 0;
  let wait = 0;
  let elapsed = 0;
  let secondAt = 0;

  function clearFault() {
    faultCar = 0;
    wait = elapsed = secondAt = 0;
    spot.intensity = baseCore;
    spill.intensity = baseSpill;
  }

  function updateFault(dt, player) {
    // Read gameplay state only. Leaving the train must not inherit Car 8's nearest Z.
    const car = player?.hasFlashlight && player.night && player.active
      ? player.getCurrentCarNumber() : 0;
    const profile = faultProfiles[car];
    const eligible = car === 8
      ? player.phase === 'act6' && player.act6Elapsed < 5.5
      : profile && player.phase === 'anomaly' && player.inRedZone;
    if (!eligible) {
      if (faultCar) clearFault();
      return;
    }
    if (car !== faultCar) {
      clearFault();
      faultCar = car;
      wait = sampleSeconds(profile.first);
    }
    // Let the timer run during interactions, but light threats and prompts steadily.
    wait = Math.max(0, wait - dt);
    if (needsSteadyLight(player, car)) {
      if (secondAt) {
        spot.intensity = baseCore;
        spill.intensity = baseSpill;
        secondAt = 0;
        wait = sampleSeconds(profile.interval);
      }
      return;
    }
    if (!secondAt) {
      if (wait > 0) return;
      secondAt = sampleSeconds([0.56, 0.76]);
      elapsed = 0;
    }
    elapsed += dt;
    const loss = profile.depth * (dimPulse(elapsed) + 0.8 * dimPulse(elapsed - secondAt));
    spot.intensity = baseCore * (1 - loss);
    spill.intensity = baseSpill * (1 - loss * 0.5);
    if (elapsed >= secondAt + 0.46) {
      secondAt = 0;
      wait = sampleSeconds(profile.interval);
    }
  }

  function setEnabled(flag) {
    enabled = Boolean(flag);
    spot.visible = enabled;
    spill.visible = enabled;
    if (!enabled) {
      initialized = false;
      clearFault();
    }
  }
  setEnabled(false);

  return {
    spot,
    spill,
    target,
    isEnabled: () => enabled,
    setEnabled,
    clearFault,
    toggle: () => {
      setEnabled(!enabled);
      return enabled;
    },
    setIntensity(v) {
      baseCore = spot.intensity = v;
      baseSpill = spill.intensity = cfg.intensity > 0 ? v * (cfg.spillIntensity / cfg.intensity) : 0;
    },
    update(camera, dt, player) {
      if (!enabled) return;
      updateFault(dt, player);
      // Place flashlight slightly lower-right of player's eye (handheld position!)
      tmpPos.copy(offset).applyQuaternion(camera.quaternion).add(camera.position);
      camera.getWorldDirection(tmpDir);

      if (!initialized) {
        smoothDir.copy(tmpDir);
        initialized = true;
      } else {
        // Frame-rate-independent exponential smoothing (identical feel at 30, 60, and 120 FPS!)
        const lerpAmt = 1 - Math.exp(-24 * dt);
        smoothDir.lerp(tmpDir, lerpAmt).normalize();
      }

      // Tilt handheld flashlight beam slightly down so aisle floor, poles & seats catch a crisp beam pool
      tmpUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
      tmpRight.crossVectors(smoothDir, tmpUp).normalize();
      coreDir.copy(smoothDir).applyAxisAngle(tmpRight, pitchDown).normalize();
      spillDir.copy(smoothDir).applyAxisAngle(tmpRight, pitchDown - 0.05).normalize();

      tmpTarget.copy(tmpPos).addScaledVector(coreDir, 9.0);
      spot.position.copy(tmpPos);
      spill.position.copy(tmpPos);
      target.position.copy(tmpTarget);
      target.updateMatrixWorld();

      spillTarget.position.copy(tmpPos).addScaledVector(spillDir, 7.0);
      spillTarget.updateMatrixWorld();
    }
  };
}

/**
 * Story-ready LightingStateManager supporting seamless in-place transitions between:
 *   - day_c       (Act 1, Act 2, early Act 3 — accepted 2.1 C daylight)
 *   - night_n1    (Act 3 post-shift, early Act 4 — moody cool partial night lighting)
 *   - night_n2    (Late Act 4, Act 5 base — blackout carriage + player flashlight)
 *   - night_n3    (Act 6 post-pursuit — bright uncanny cold-white fluorescent restoration)
 *   - night_n2_red (Reserved Act 5 — crimson emergency pursuit preset + reveal flash hook)
 */
export async function createLightingRig(scene, renderer, lightingConfig, gameplayConfig = null, loadCtx = null) {
  const activeId = lightingConfig.activeState || 'day_c';
  const dayCfg = lightingConfig.states.day_c;
  const carCenters = gameplayConfig?.carriage?.carCenters || [0.0];
  const connectors = gameplayConfig?.carriage?.connectors || [];

  // 1. Load daytime CC0 2K HDRI + bake specialized nighttime interior PMREM maps once at startup
  const hdrLoader = new HDRLoader();
  const dayHdrTex = loadCtx && !loadCtx.legacyLoad
    ? await loadCtx.loadHdr(hdrLoader, dayCfg.hdri.path, { priority: 100, weight: 5, stageLabel: '正在載入環境光影與材質…' })
    : await hdrLoader.loadAsync(dayCfg.hdri.path);
  dayHdrTex.mapping = THREE.EquirectangularReflectionMapping;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const dayEnvRT = pmrem.fromEquirectangular(dayHdrTex);
  pmrem.dispose();

  const envMaps = {
    day: dayEnvRT,
    night_cool: buildNightInteriorEnv(renderer, 'night_cool'),
    night_dark: buildNightInteriorEnv(renderer, 'night_dark'),
    night_bright: buildNightInteriorEnv(renderer, 'night_bright'),
    night_red: buildNightInteriorEnv(renderer, 'night_red'),
    night_station: buildNightInteriorEnv(renderer, 'night_station')
  };

  // 2. Primary Daytime Shadow-Casting Sun (BUG-02 FIX: wide 33m frustum smoothly follows camera Z!)
  const sunDir = new THREE.Vector3(...dayCfg.sun.direction).normalize();
  const sunLight = new THREE.DirectionalLight(dayCfg.sun.color, dayCfg.sun.intensity);
  sunLight.position.copy(sunDir).multiplyScalar(18);
  sunLight.target.position.set(0.2, 0.7, 0);
  sunLight.castShadow = true;

  let currentShadowSize = lightingConfig.renderer.shadowMapSize || 2048;
  const shadowFrustumHalf = 16.5; // 33m span covers Car A + 1.40m Connector + Car B simultaneously!
  sunLight.shadow.mapSize.set(currentShadowSize, currentShadowSize);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 42;
  sunLight.shadow.camera.left = -shadowFrustumHalf;
  sunLight.shadow.camera.right = shadowFrustumHalf;
  sunLight.shadow.camera.top = 5.4;
  sunLight.shadow.camera.bottom = -5.0;
  sunLight.shadow.bias = dayCfg.sun.shadowBias;
  sunLight.shadow.normalBias = dayCfg.sun.shadowNormalBias;
  scene.add(sunLight, sunLight.target);

  // 3. Hemisphere Indirect Light (respects Cycles 2K AO!)
  const hemiLight = new THREE.HemisphereLight(
    dayCfg.hemi.skyColor,
    dayCfg.hemi.groundColor,
    dayCfg.hemi.intensity
  );
  scene.add(hemiLight);

  // 4. Interior zone lights (smooth continuous coverage around player Z — ZERO discrete jump!)
  const zoneLights = [];
  for (let i = 0; i < 4; i++) {
    const zCfg = dayCfg.fluorescent.zoneLights[i];
    const pt = new THREE.PointLight(zCfg.color, zCfg.intensity, zCfg.distance, 1.9);
    pt.position.set(0, 2.24, zCfg.z);
    pt.castShadow = false;
    scene.add(pt);
    zoneLights.push(pt);
  }

  // 4b. Fixed pool of 4 dim vestibule lights snapped to the 4 closest inter-car connectors (ZERO extra shader cost across endless Act 5!)
  const connectorLightPoolSize = Math.min(4, Math.max(1, connectors.length));
  const connectorLights = [];
  for (let i = 0; i < connectorLightPoolSize; i++) {
    const c = connectors[i];
    const pt = new THREE.PointLight('#e8e2d4', 0.22, 3.6, 1.3);
    pt.position.set(0, 1.92, c ? c.centerZ : -7.9);
    pt.castShadow = false;
    scene.add(pt);
    connectorLights.push(pt);
  }

  // 5. Daytime sun shafts ONLY across daytime carriages (Cars 1–4) so endless night cars add zero wasted geometry!
  const dayCarCenters = carCenters.slice(0, 4);
  const shafts = buildSunShaftsAndDust(sunDir, dayCfg.sunShafts, dayCarCenters);
  scene.add(shafts.group);

  // 6. First-person handheld shadow-casting flashlight
  const flashlight = createFlashlight(scene, lightingConfig.flashlight);

  // 7. Act 5 monster reveal flash & intro anomaly flicker + BUG-04 Car 4 N1->N2 fluorescent failure (~2.0s)
  let flashTimer = 0;
  let flashDuration = 0.42;
  let flashBoost = 1.65;
  let act5IntroFlicker = null;
  let n1ToN2Transition = null;
  let reduceFlashes = false;
  let currentState = dayCfg;
  let anchorZ = 0;
  let camFollowZ = 0;
  let boundCarriage = null;
  let boundExterior = null;
  let boundMaterialLib = null;

  const _tmpSunDir = new THREE.Vector3();

  function updateSunAndLightsForZ(zVal, snapToTexel = true) {
    // Snap sun target to shadow-texel grid so walking NEVER shimmers shadows while covering adjacent cars seamlessly!
    const texelStep = (shadowFrustumHalf * 2) / Math.max(512, currentShadowSize);
    const snappedZ = snapToTexel ? Math.round(zVal / texelStep) * texelStep : zVal;
    camFollowZ = zVal;

    const st = currentState;
    if (st?.sun?.direction) {
      _tmpSunDir.set(st.sun.direction[0], st.sun.direction[1], st.sun.direction[2]).normalize();
      sunLight.position.set(_tmpSunDir.x * 18, _tmpSunDir.y * 18, snappedZ + _tmpSunDir.z * 18);
      sunLight.target.position.set(0.2, 0.7, snappedZ);
      sunLight.target.updateMatrixWorld();
    }
    // Smoothly distribute 4 zone lights centered around player's continuous Z in Day (zero crossing jump!)
    // and anchored to current carriage in Night (preserves N1/N2 dark-end asymmetry!).
    if (st?.fluorescent?.zoneLights) {
      const baseZ = st.isNight ? anchorZ : zVal;
      st.fluorescent.zoneLights.forEach((zCfg, i) => {
        const pt = zoneLights[i];
        if (pt) pt.position.z = baseZ + zCfg.z;
      });
    }
    // Snap pooled 4 connector lights to the 4 nearest connectors around playerZ (seamless endless Act 5 coverage!)
    if (connectors.length > 0 && connectorLights.length > 0) {
      const sorted = connectors
        .map((c) => ({ centerZ: c.centerZ, dist: Math.abs(c.centerZ - zVal) }))
        .sort((a, b) => a.dist - b.dist);
      for (let i = 0; i < connectorLights.length; i++) {
        const target = sorted[i];
        if (target) {
          connectorLights[i].position.z = target.centerZ;
        }
      }
    }
    shafts.setMotesCenterZ(zVal);
    if (boundExterior?.setAnchorZ) {
      boundExterior.setAnchorZ(zVal);
    }
  }

  function applyAnchorZ(zVal) {
    anchorZ = zVal;
    updateSunAndLightsForZ(camFollowZ, true);
  }

  function bindWorld({ carriage, exterior, materialLib }) {
    boundCarriage = carriage;
    boundExterior = exterior;
    boundMaterialLib = materialLib;
    setState(activeId, { keepFlashlight: false });
  }

  function setState(stateId, { keepFlashlight = true } = {}) {
    const st = lightingConfig.states[stateId];
    if (!st) return null;
    n1ToN2Transition = null;
    currentState = st;
    lightingConfig.activeState = stateId;

    // Renderer exposure
    renderer.toneMappingExposure = st.exposure;
    lightingConfig.renderer.exposure = st.exposure;

    // Environment & Background (instant swap, ZERO scene reload!)
    const envRT = envMaps[st.envMode] || envMaps.day;
    scene.environment = envRT.texture;
    scene.environmentIntensity = st.hdri.envIntensity;

    if (st.isNight) {
      scene.environmentRotation = new THREE.Euler(0, 0, 0);
      scene.background = new THREE.Color(st.backgroundColor || '#030508');
      scene.backgroundIntensity = 1.0;
    } else {
      scene.environmentRotation = new THREE.Euler(0, st.hdri.rotationY || 0, 0);
      scene.background = dayHdrTex;
      scene.backgroundIntensity = st.hdri.bgIntensity ?? 0.82;
      scene.backgroundRotation = new THREE.Euler(0, st.hdri.rotationY || 0, 0);
    }

    // Fog
    scene.fog = new THREE.Fog(st.fog.color, st.fog.near, st.fog.far);

    // Sun (only active & casting shadows in Day — keeps 1 shadow-caster max for laptop FPS!)
    sunLight.visible = Boolean(st.sun.enabled);
    sunLight.castShadow = Boolean(st.sun.enabled);
    sunLight.color.set(st.sun.color);
    sunLight.intensity = st.sun.intensity;
    if (st.sun.direction) {
      const d = new THREE.Vector3(...st.sun.direction).normalize();
      sunLight.position.set(d.x * 18, d.y * 18, anchorZ + d.z * 18);
      sunLight.target.position.set(0.2, 0.7, anchorZ);
      sunLight.target.updateMatrixWorld();
    }

    // Hemisphere indirect light
    hemiLight.color.set(st.hemi.skyColor);
    hemiLight.groundColor.set(st.hemi.groundColor);
    hemiLight.intensity = st.hemi.intensity;

    // 4-zone interior/station lights (higher 3.1m mounting on open platform; 1.90m inside night carriage; 2.24m day)
    const lightBaseZ = st.isNight ? anchorZ : camFollowZ;
    const isStationState = st.id === 'night_wangyun_station';
    st.fluorescent.zoneLights.forEach((zCfg, i) => {
      const pt = zoneLights[i];
      if (!pt) return;
      const lx = isStationState ? (zCfg.x ?? -1.25) : 0;
      const ly = isStationState ? (zCfg.y ?? 3.05) : st.isNight ? 1.90 : 2.24;
      pt.position.set(lx, ly, lightBaseZ + zCfg.z);
      pt.decay = isStationState ? 1.50 : st.isNight ? 1.05 : 1.9;
      pt.color.set(zCfg.color);
      pt.intensity = zCfg.intensity;
      pt.distance = zCfg.distance;
    });

    // Update dedicated inter-car connector lights cleanly per state
    for (const cpt of connectorLights) {
      if (st.id === 'night_n2') {
        cpt.color.set('#7a949c');
        cpt.intensity = 0.06;
      } else if (st.id === 'night_n2_red') {
        cpt.color.set('#c41a12');
        cpt.intensity = 0.45;
      } else if (st.id === 'night_n3') {
        cpt.color.set('#dff5fb');
        cpt.intensity = 1.05;
      } else if (st.isNight) {
        cpt.color.set('#c8e4ec');
        cpt.intensity = 0.45;
      } else {
        cpt.color.set('#e8e1d4');
        cpt.intensity = 0.24;
      }
    }

    // Sun shafts (static across all cars — no snapping!)
    shafts.group.visible = Boolean(st.sunShafts.enabled);
    shafts.shaftMat.uniforms.uColor.value.set(st.sunShafts.color);
    shafts.shaftMat.uniforms.uOpacity.value = st.sunShafts.opacity;

    // Per-tube ceiling fluorescent pattern & red emergency strip
    if (boundCarriage) {
      boundCarriage.applyLampState(st.fluorescent, st.emergencyRedStrip);
    }

    // Exterior daytime panorama hide / night silhouette
    if (boundExterior) {
      boundExterior.setNightMode(st.isNight);
    }

    // Material glass reflection, floor sheen & Cycles AO intensity
    if (boundMaterialLib) {
      boundMaterialLib.applyLightingState(st);
    }

    // Flashlight default state (user can still toggle with F anytime!)
    if (!keepFlashlight) {
      flashlight.setEnabled(Boolean(st.defaultFlashlight));
    }

    return st;
  }

  function triggerRevealFlash(duration = 0.42, boost = 1.65) {
    if (reduceFlashes) return;
    act5IntroFlicker = null;
    flashDuration = Math.max(0.15, duration);
    flashBoost = boost;
    flashTimer = flashDuration;
  }

  function startAct5IntroFlicker(duration = 1.35) {
    if (reduceFlashes) return;
    act5IntroFlicker = { elapsed: 0, duration: Math.max(0.4, duration) };
  }

  function startN1ToN2FailureTransition(duration = 2.0) {
    // BUG-04: 2.0s irregular fluorescent failure transition from N1 -> N2 without touching manual flashlight!
    n1ToN2Transition = { elapsed: 0, duration: Math.max(0.8, duration) };
  }

  function cancelFailureTransition() {
    n1ToN2Transition = null;
    act5IntroFlicker = null;
  }

  function isTransitioningToN2() {
    return Boolean(n1ToN2Transition);
  }

  // Settings updates also run for volume and captions. Keep unchanged targets alive.
  function resizeShadow(shadow, size) {
    if (shadow.mapSize.x === size && shadow.mapSize.y === size) return;
    shadow.mapSize.set(size, size);
    shadow.map?.dispose();
    shadow.map = null;
  }

  function setShadowResolution(size, flashlightSize = null) {
    currentShadowSize = size;
    resizeShadow(sunLight.shadow, size);
    const flSize = flashlightSize ? Math.min(1024, flashlightSize) : Math.min(1024, size);
    resizeShadow(flashlight.spot.shadow, flSize);
  }

  function setSunElevation(yVal) {
    dayCfg.sun.direction[1] = yVal;
    updateSunAndLightsForZ(camFollowZ, true);
  }

  return {
    get state() {
      return currentState;
    },
    get preset() {
      return currentState;
    },
    sunLight,
    hemiLight,
    zoneLights,
    connectorLights,
    shafts,
    flashlight,
    bindWorld,
    setAnchorZ: applyAnchorZ,
    followCameraZ: (z) => updateSunAndLightsForZ(z, true),
    setState,
    startN1ToN2FailureTransition,
    startAct5IntroFlicker,
    cancelFailureTransition,
    isTransitioningToN2,
    triggerRevealFlash,
    setShadowResolution,
    setSunElevation,
    get reduceFlashes() {
      return reduceFlashes;
    },
    setReduceFlashes(flag, inMenu) {
      if (reduceFlashes === flag) return;
      reduceFlashes = flag;
      if (!flag) return;
      flashlight.clearFault();
      flashTimer = 0;
      act5IntroFlicker = null;
      renderer.toneMappingExposure = currentState.exposure;
      if (!inMenu && !n1ToN2Transition) {
        boundCarriage?.applyLampState(currentState.fluorescent, currentState.emergencyRedStrip);
      }
    },
    setTransientFlicker(amount) {
      if (reduceFlashes) return;
      renderer.toneMappingExposure = Math.max(0.18, currentState.exposure * (1 - amount));
    },
    update(t, dt, camera, player) {
      shafts.update(t, dt);
      flashlight.update(camera, dt, reduceFlashes ? null : player);

      // BUG-04: Car 4 N1 -> N2 irregular fluorescent failure choreography (~2.0s)
      if (n1ToN2Transition) {
        n1ToN2Transition.elapsed += dt;
        const u = Math.min(1, n1ToN2Transition.elapsed / n1ToN2Transition.duration);
        if (u >= 1) {
          n1ToN2Transition = null;
          setState('night_n2', { keepFlashlight: true });
        } else {
          const n1 = lightingConfig.states.night_n1;
          const n2 = lightingConfig.states.night_n2;
          const decay = 1 - Math.pow(u, 1.35);
          const fastNoise = 0.5 + 0.5 * Math.sin(t * 47.0) * Math.sin(t * 23.0 + 1.3);
          const dip1 = u > 0.10 && u < 0.18 ? 0.18 : 1.0;
          const dip2 = u > 0.30 && u < 0.40 ? 0.12 : 1.0;
          const dip3 = u > 0.54 && u < 0.66 ? 0.08 : 1.0;
          const gasp = u > 0.78 && u < 0.86 ? 0.44 * fastNoise : 0.0;
          const alive = reduceFlashes
            ? 1 - u * u * (3 - 2 * u)
            : Math.max(0, Math.min(1, decay * dip1 * dip2 * dip3 * (0.65 + 0.35 * fastNoise) + gasp));

          hemiLight.intensity = n2.hemi.intensity + (n1.hemi.intensity - n2.hemi.intensity) * alive;
          scene.environmentIntensity = n2.hdri.envIntensity + (n1.hdri.envIntensity - n2.hdri.envIntensity) * alive;

          for (const cpt of connectorLights) {
            cpt.intensity = 0.06 + (0.45 - 0.06) * alive;
          }

          for (let i = 0; i < zoneLights.length; i++) {
            const pt = zoneLights[i];
            const z1 = n1.fluorescent.zoneLights[i];
            const z2 = n2.fluorescent.zoneLights[i];
            if (!pt || !z1 || !z2) continue;
            // Rear/mid zones fail earlier than the far-end flickering tube
            const zoneFail = i >= 2 ? Math.max(0, 1 - Math.max(0, (u - 0.22) * 1.9)) : 1.0;
            const zAlive = alive * zoneFail;
            pt.intensity = z2.intensity + (z1.intensity - z2.intensity) * zAlive;
          }

          if (boundCarriage?.setCustomTubeIntensities) {
            const p1 = n1.fluorescent.tubePattern;
            const p2 = n2.fluorescent.tubePattern;
            const tubeVals = new Array(16);
            for (let i = 0; i < 16; i++) {
              const cutoff = 0.28 + ((i * 7) % 16) * 0.042;
              const base1 = (p1[i] ?? 0) * n1.fluorescent.emissiveIntensity;
              const base2 = (p2[i] ?? 0) * n2.fluorescent.emissiveIntensity;
              if (reduceFlashes) {
                tubeVals[i] = base2 + (base1 - base2) * alive;
              } else if (u < cutoff) {
                const sputter = u > cutoff - 0.14 ? (Math.sin(t * 58 + i * 2.1) > 0 ? 1.0 : 0.08) : 1.0;
                tubeVals[i] = base2 + (base1 - base2) * alive * sputter;
              } else {
                const residual = u < cutoff + 0.08 && Math.sin(t * 64 + i) > 0.72 ? base1 * 0.45 : 0;
                tubeVals[i] = Math.max(base2, residual);
              }
            }
            boundCarriage.setCustomTubeIntensities(tubeVals, '#cde8f2');
          }
        }
      } else if (!reduceFlashes && boundCarriage && currentState.fluorescent.flickerIndices?.length) {
        // Subtle electrical flicker on marked failing tubes (N1 / N2 / N2_red)
        boundCarriage.updateLampFlicker(t, currentState.fluorescent);
      }

      // Act 5 pre-reveal anomalous ceiling light stutter before Monster flash
      if (act5IntroFlicker) {
        act5IntroFlicker.elapsed += dt;
        const u = Math.min(1, act5IntroFlicker.elapsed / act5IntroFlicker.duration);
        const pulse = Math.sin(t * 48) * Math.sin(t * 21 + 0.7) > 0.15 ? 1.0 : 0.12;
        renderer.toneMappingExposure = currentState.exposure * (0.45 + 0.85 * pulse);
        if (boundCarriage?.setCustomTubeIntensities) {
          const vals = new Array(16).fill(0);
          for (let i = 0; i < 16; i++) {
            vals[i] = (i % 3 === 0 && pulse > 0.5) ? (0.4 + 0.8 * u) : 0.03;
          }
          boundCarriage.setCustomTubeIntensities(vals, u > 0.65 ? '#ff7c6e' : '#cde8f2');
        }
        if (u >= 1) {
          act5IntroFlicker = null;
          renderer.toneMappingExposure = currentState.exposure;
        }
      }

      // Act 5 monster reveal flash pulse (brief bright strobe -> instant dark-red chase!)
      if (flashTimer > 0) {
        flashTimer = Math.max(0, flashTimer - dt);
        const pulse = Math.pow(flashTimer / flashDuration, 1.35);
        renderer.toneMappingExposure = currentState.exposure + pulse * flashBoost;
        if (flashTimer === 0) {
          renderer.toneMappingExposure = currentState.exposure;
        }
      }
    }
  };
}
