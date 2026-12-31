import * as THREE from 'three';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Dedicated Cinematic Main Menu 3D Stage for《EMU600：末班》(EMU600: LAST TRAIN).
 *
 * Strictly matches the user's two Blender framing references:
 *   1. Ultra-low floor-level camera positioned on the left-center aisle of the EMU600 carriage,
 *      angled diagonally forward-right so the dark left wall frames the title/menu while the
 *      right longitudinal dark cyan-teal bench, doors, windows & straps sweep into deep shadow.
 *   2. A 3D cylindrical flashlight lying sideways on the floor in the bottom-right foreground,
 *      casting a soft-edged elliptical beam diagonally across the floor and right bench edge,
 *      with rare low-frequency irregular flickers (never rapid strobe).
 *   3. A 100% isolated, menu-only clone of the Car 8 shadow silhouette positioned deep at the far
 *      end of the carriage that briefly materializes for a few frames during rare flicker rebounds
 *      and vanishes immediately — NEVER touches gameplay AI, QTE, collision, or player F flashlight.
 */
export function createMainMenuStage(scene, renderer, { carriagePool, characters, act5Chase, lightingRig, audio }) {
  const menuGroup = new THREE.Group();
  menuGroup.name = 'MainMenuStage_EMU600_LastTrain';
  menuGroup.visible = false;
  scene.add(menuGroup);

  // Dedicated PerspectiveCamera (never mutates gameplay camera's FOV or player transform)
  const menuCamera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.04, 160);

  // --- 1. Fallen Cylindrical Flashlight Prop (Bottom-Right Foreground on Carriage Floor) ---
  // Matches the second Blender reference: metallic grey body lying diagonally on the floor at bottom-right.
  const flashlightGroup = new THREE.Group();
  flashlightGroup.name = 'Menu_FallenFlashlight';

  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#52595e',
    roughness: 0.44,
    metalness: 0.72,
    envMapIntensity: 0.85
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: '#2c3135',
    roughness: 0.72,
    metalness: 0.35
  });
  const bezelMat = new THREE.MeshStandardMaterial({
    color: '#6b7379',
    roughness: 0.34,
    metalness: 0.82
  });
  const lensMat = new THREE.MeshStandardMaterial({
    color: '#dbe6e1',
    emissive: '#e5f0ea',
    emissiveIntensity: 1.6,
    roughness: 0.18,
    metalness: 0.05
  });

  // Main barrel oriented along local -Z (radius 0.044m so it rests naturally at Y=0.044m)
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.038, 0.24, 24), bodyMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.castShadow = true;
  barrel.receiveShadow = true;

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.0415, 0.0415, 0.10, 24), gripMat);
  grip.rotation.x = Math.PI / 2;
  grip.position.z = 0.02;
  grip.receiveShadow = true;

  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.041, 0.075, 24), bezelMat);
  head.rotation.x = Math.PI / 2;
  head.position.z = -0.145;
  head.castShadow = true;
  head.receiveShadow = true;

  const tailCap = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.037, 0.028, 24), bezelMat);
  tailCap.rotation.x = Math.PI / 2;
  tailCap.position.z = 0.132;

  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.045, 20), lensMat);
  lens.position.z = -0.183;
  lens.rotation.y = Math.PI;

  flashlightGroup.add(barrel, grip, head, tailCap, lens);
  // Placed horizontally on the carriage floor in the bottom-right foreground (matching Blender shot 2)
  flashlightGroup.scale.setScalar(1.25);
  flashlightGroup.position.set(-0.08, 0.056, 4.02);
  // Angled diagonally forward-left across the aisle floor
  flashlightGroup.rotation.set(0, 0.56, 0);
  menuGroup.add(flashlightGroup);

  // --- 2. Menu-Only Fallen Flashlight SpotLight (Soft Elliptical Floor-to-Bench Beam, Blender Shot 2!) ---
  const spotTarget = new THREE.Object3D();
  spotTarget.position.set(-0.22, 0.04, 1.45);
  menuGroup.add(spotTarget);

  const menuSpot = new THREE.SpotLight('#eef1eb', 10.5, 11.5, 0.54, 0.78, 1.35);
  menuSpot.position.set(-0.18, 0.135, 3.84);
  menuSpot.target = spotTarget;
  menuSpot.castShadow = true;
  menuSpot.shadow.mapSize.set(1024, 1024);
  menuSpot.shadow.camera.near = 0.12;
  menuSpot.shadow.camera.far = 11.5;
  menuSpot.shadow.bias = -0.0005;
  menuSpot.shadow.normalBias = 0.022;
  menuGroup.add(menuSpot);

  // Secondary grazing beam catching the lower front edge of the right cyan-teal bench (just like Blender shot 2)
  const benchTarget = new THREE.Object3D();
  benchTarget.position.set(0.84, 0.34, 1.35);
  menuGroup.add(benchTarget);

  const menuBenchSpill = new THREE.SpotLight('#d8e6e2', 5.2, 8.5, 0.44, 0.84, 1.4);
  menuBenchSpill.position.set(-0.12, 0.15, 3.82);
  menuBenchSpill.target = benchTarget;
  menuBenchSpill.castShadow = false;
  menuGroup.add(menuBenchSpill);

  // Subtle rim light right on the fallen flashlight body so its metallic cylinder reads cleanly in bottom-right
  const bodyRimLight = new THREE.PointLight('#a8bcc4', 0.42, 1.8, 1.8);
  bodyRimLight.position.set(-0.26, 0.28, 4.18);
  menuGroup.add(bodyRimLight);

  // Dim cool-white overhead cabin fill (menu-only, reveals dark cyan-teal benches, poles & doors cleanly)
  const menuCabinFillFront = new THREE.PointLight('#b4d2dc', 2.35, 12.5, 1.65);
  menuCabinFillFront.position.set(0.05, 2.08, 1.65);
  menuGroup.add(menuCabinFillFront);

  const menuCabinFillRear = new THREE.PointLight('#90b2be', 1.65, 11.0, 1.7);
  menuCabinFillRear.position.set(0.10, 2.08, -3.2);
  menuGroup.add(menuCabinFillRear);

  // Distant cool backlight BEHIND the far-end silhouette during rare flicker rebounds (makes silhouette unmistakably readable!)
  const farSilhouetteLight = new THREE.PointLight('#cde4ee', 0.0, 8.5, 1.55);
  farSilhouetteLight.position.set(-0.08, 1.55, -5.45);
  menuGroup.add(farSilhouetteLight);

  // --- 3. Isolated Menu-Only Distant Monster Silhouette (Cloned ONCE, Zero Shared State!) ---
  let menuMonster = null;
  if (act5Chase?.monsterGroup) {
    menuMonster = act5Chase.monsterGroup.clone(true);
    menuMonster.name = 'MainMenu_IsolatedMonsterSilhouette';
    menuMonster.visible = false;
    // Standing motionless deep down the carriage in front of the far gangway glow, facing camera (+Z)
    menuMonster.position.set(-0.12, 0, -4.35);
    menuMonster.rotation.set(0, Math.PI, 0);
    menuMonster.scale.setScalar(1.06);
    menuGroup.add(menuMonster);
  }

  // Camera framing anchors strictly matching BOTH Blender screenshots:
  // Ultra-low on the LEFT side of the aisle, angled diagonally forward-right so the far gangway door sits
  // around 28-34% from left while the right longitudinal bench & fallen flashlight sweep across the right 70%!
  const camBasePos = new THREE.Vector3(-0.72, 0.21, 4.62);
  const camBaseLook = new THREE.Vector3(1.18, 0.66, -3.20);
  const tmpLook = new THREE.Vector3();

  let active = false;
  let effectsEnabled = true;
  let elapsed = 0;

  // Low-frequency irregular flicker state machine (calm steady -> occasional brief flutter -> optional rare apparition)
  let nextFlickerAt = 5.8;
  let flickerEvent = null; // { t, dur, showMonster, dips: [...], buzzPlayed }
  let flickerCounter = 0;
  let monsterAppearanceCount = 0;
  let lastIntensity = 1.0;

  function scheduleNextFlicker(nowSec) {
    // Low frequency: calm 5.5s ~ 11.5s intervals (never rapid strobe!)
    nextFlickerAt = nowSec + 5.5 + Math.random() * 6.0;
  }

  function startFlickerEvent(nowSec, { forceMonster = false } = {}) {
    flickerCounter++;
    // Rare apparition: ~every 3rd flicker (or forced for debug/verification), lasting only a few bright rebound frames
    const showMonster = Boolean(menuMonster) && (forceMonster || flickerCounter % 3 === 2);
    flickerEvent = {
      t: 0,
      dur: showMonster ? 0.78 : 0.56,
      showMonster,
      buzzPlayed: false,
      monsterCounted: false
    };
    scheduleNextFlicker(nowSec + flickerEvent.dur);
  }

  function enter() {
    if (active) return;
    active = true;
    elapsed = 0;
    flickerEvent = null;
    flickerCounter = 0;
    scheduleNextFlicker(0);
    lastIntensity = 1.0;

    // Show empty nocturnal Car 1 (NO daytime passengers, NO gameplay props/NPCs, NO player F-flashlight)
    carriagePool.updateActiveCarriage(0);
    characters.setNightMode(true);
    lightingRig.flashlight.setEnabled(false);
    lightingRig.setState('night_n2', { keepFlashlight: false });

    // Subtle cool-white dimmed overhead fluorescent strips (far end naturally dissolves into shadow)
    if (carriagePool.setCustomTubeIntensities) {
      const tubeVals = [0.06, 0.14, 0.24, 0.30, 0.34, 0.28, 0.18, 0.10, 0.06, 0.16, 0.26, 0.32, 0.36, 0.30, 0.18, 0.10];
      carriagePool.setCustomTubeIntensities(tubeVals, '#c8e0ea');
    }

    // Subtle deep nocturnal depth fog inside carriage so far end dissolves naturally into shadow
    scene.fog = new THREE.Fog('#04070b', 4.8, 22.0);
    scene.background = new THREE.Color('#030609');

    if (menuMonster) menuMonster.visible = false;
    menuGroup.visible = true;
    updateCamera(0);
    applyBeamIntensity(1.0, false);
  }

  function exit() {
    if (!active) return;
    active = false;
    flickerEvent = null;
    if (menuMonster) menuMonster.visible = false;
    menuGroup.visible = false;
    farSilhouetteLight.intensity = 0;
  }

  function setEffectsEnabled(flag) {
    effectsEnabled = Boolean(flag);
    if (!effectsEnabled) {
      flickerEvent = null;
      if (menuMonster) menuMonster.visible = false;
      applyBeamIntensity(1.0, false);
    }
  }

  function applyBeamIntensity(norm, showMonsterNow) {
    lastIntensity = norm;
    menuSpot.intensity = 10.5 * norm;
    menuBenchSpill.intensity = 5.2 * norm;
    lensMat.emissiveIntensity = 0.25 + 1.85 * norm;
    if (menuMonster) {
      menuMonster.visible = Boolean(showMonsterNow);
    }
    farSilhouetteLight.intensity = showMonsterNow ? 3.8 : 0.0;
  }

  function updateCamera(t) {
    // Ultra-subtle breathing micro-sway only (remains an anchored cinematic low-angle camera)
    const swayY = Math.sin(t * 0.48) * 0.0045;
    const swayX = Math.cos(t * 0.31) * 0.0035;
    menuCamera.position.set(camBasePos.x + swayX, camBasePos.y + swayY, camBasePos.z);
    tmpLook.set(
      camBaseLook.x + Math.sin(t * 0.27) * 0.018,
      camBaseLook.y + Math.sin(t * 0.42) * 0.012,
      camBaseLook.z
    );
    menuCamera.lookAt(tmpLook);
  }

  function update(dt, totalTime) {
    if (!active) return;
    elapsed += dt;
    updateCamera(totalTime);

    // Keep carriage & faint exterior darkness synced without running gameplay controllers
    if (lightingRig.update) {
      lightingRig.update(totalTime, dt, menuCamera);
    }

    if (!effectsEnabled) {
      applyBeamIntensity(1.0, false);
      return;
    }

    if (!flickerEvent && elapsed >= nextFlickerAt) {
      startFlickerEvent(elapsed);
    }

    if (flickerEvent) {
      flickerEvent.t += dt;
      const u = clamp(flickerEvent.t / flickerEvent.dur, 0, 1);

      if (!flickerEvent.buzzPlayed) {
        flickerEvent.buzzPlayed = true;
        // Soft electrical click/flicker sound ONLY if AudioContext is already running (zero autoplay error)
        if (audio?.ctx && audio.ctx.state === 'running') {
          audio.playMenuFlickerBuzz?.();
        }
      }

      // Natural irregular lamp/battery contact dip profile (gentle, never rapid strobe):
      // Dip 1 (0.00..0.22) -> Brief bright rebound (0.22..0.58, rare monster window!) -> Dip 2 (0.58..0.80) -> Recover (0.80..1.00)
      let norm = 1.0;
      let monsterNow = false;
      if (u < 0.22) {
        norm = 0.24 + 0.14 * Math.sin(u * Math.PI * 4.5);
      } else if (u < 0.58) {
        norm = 1.08;
        if (flickerEvent.showMonster && u >= 0.26 && u <= 0.54) {
          monsterNow = true;
          if (!flickerEvent.monsterCounted) {
            flickerEvent.monsterCounted = true;
            monsterAppearanceCount++;
          }
        }
      } else if (u < 0.80) {
        norm = 0.18;
      } else {
        const rec = (u - 0.80) / 0.20;
        norm = 0.18 + 0.82 * rec;
      }

      applyBeamIntensity(norm, monsterNow);

      if (flickerEvent.t >= flickerEvent.dur) {
        flickerEvent = null;
        applyBeamIntensity(1.0, false);
      }
    } else {
      // Very slight organic filament micro-drift (±2%)
      const micro = 0.98 + 0.02 * Math.sin(totalTime * 2.3 + Math.sin(totalTime * 0.7));
      applyBeamIntensity(micro, false);
    }
  }

  function handleResize(w, h) {
    menuCamera.aspect = w / Math.max(1, h);
    menuCamera.updateProjectionMatrix();
  }

  function setShadowResolution(size) {
    if (!menuSpot.shadow) return;
    const s = Math.min(1024, Math.max(256, size));
    if (menuSpot.shadow.mapSize.x !== s) {
      menuSpot.shadow.mapSize.set(s, s);
      if (menuSpot.shadow.map) {
        menuSpot.shadow.map.dispose();
        menuSpot.shadow.map = null;
      }
    }
  }

  function triggerFlickerNow(withMonster = false) {
    if (!active || !effectsEnabled) return false;
    startFlickerEvent(elapsed, { forceMonster: withMonster });
    return true;
  }

  return {
    menuGroup,
    menuCamera,
    enter,
    exit,
    update,
    handleResize,
    setEffectsEnabled,
    setShadowResolution,
    triggerFlickerNow,
    isActive: () => active,
    getDebugStats: () => ({
      active,
      effectsEnabled,
      beamIntensity: Number(lastIntensity.toFixed(2)),
      monsterVisible: Boolean(menuMonster?.visible),
      flickerCounter,
      monsterAppearanceCount
    })
  };
}
