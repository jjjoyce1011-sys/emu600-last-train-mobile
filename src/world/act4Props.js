import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Generates crisp, legible Taiwanese trail logbook page textures for Act 4's 4 hiking logs.
 */
function createHikingLogTexture(log, anisotropy) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext('2d');

  // Open weathered trail notebook spread
  ctx.fillStyle = '#d8d0be';
  ctx.fillRect(0, 0, 512, 384);

  // Dark spine fold down center
  const spine = ctx.createLinearGradient(236, 0, 276, 0);
  spine.addColorStop(0, 'rgba(30,26,20,0)');
  spine.addColorStop(0.5, 'rgba(30,26,20,0.42)');
  spine.addColorStop(1, 'rgba(30,26,20,0)');
  ctx.fillStyle = spine;
  ctx.fillRect(236, 0, 40, 384);

  // Ruled horizontal notebook lines
  ctx.strokeStyle = 'rgba(72,88,108,0.22)';
  ctx.lineWidth = 2;
  for (let y = 78; y < 355; y += 28) {
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(238, y);
    ctx.moveTo(274, y);
    ctx.lineTo(488, y);
    ctx.stroke();
  }

  // Water stain patina
  ctx.fillStyle = 'rgba(110,94,68,0.20)';
  ctx.beginPath();
  ctx.arc(410, 295, 62, 0, Math.PI * 2);
  ctx.fill();

  // Left page header
  ctx.fillStyle = '#25211c';
  ctx.font = 'bold 26px serif';
  ctx.fillText(`登山日誌  #${log.index}`, 34, 52);
  ctx.font = 'bold 22px serif';
  ctx.fillStyle = '#4a2b20';
  ctx.fillText(`【${log.title}】`, 34, 96);

  // Hand-jotted snippet lines on both pages
  ctx.fillStyle = '#282520';
  ctx.font = '18px serif';
  const body = log.text || '';
  const leftChunk = body.slice(0, 36);
  const rightChunk = body.slice(36, 86);
  for (let i = 0; i < 4; i++) {
    ctx.fillText(leftChunk.slice(i * 9, (i + 1) * 9), 34, 140 + i * 32);
  }
  for (let i = 0; i < 5; i++) {
    ctx.fillText(rightChunk.slice(i * 10, (i + 1) * 10), 282, 84 + i * 32);
  }

  // Red ink stamp mark in bottom-left corner so logbooks catch flashlight beams naturally
  ctx.strokeStyle = '#7d2820';
  ctx.lineWidth = 3;
  ctx.strokeRect(36, 292, 112, 40);
  ctx.fillStyle = '#7d2820';
  ctx.font = 'bold 17px sans-serif';
  ctx.fillText('望雲山線', 54, 319);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

/**
 * Generates a high-contrast transparent spiderweb shattered-glass texture for Car 4's
 * mandatory right-window yellow raincoat slam impact (crisp under both N2 dim & flashlight!).
 */
function createSpiderwebCrackTexture(anisotropy) {
  const w = 1024;
  const h = 768;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // Deterministic pseudo-random helper so shattered tempered-glass pattern is repeatable
  let seed = 817219;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967295;
  };

  // Off-center impact crater matching right-window slam silhouette
  const cx = 548;
  const cy = 382;

  // 1. Subtle crushed-glass frosty impact haze (restrained, never chalky!)
  const haze = ctx.createRadialGradient(cx, cy, 4, cx, cy, 155);
  haze.addColorStop(0, 'rgba(220, 232, 240, 0.62)');
  haze.addColorStop(0.14, 'rgba(195, 212, 224, 0.24)');
  haze.addColorStop(0.45, 'rgba(165, 185, 200, 0.06)');
  haze.addColorStop(1, 'rgba(160, 180, 195, 0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, w, h);

  // Helper: draw razor-thin double-edged glass fracture (dark refraction line + crisp specular highlight)
  const strokeGlassCrack = (pts, baseWidth, alpha) => {
    if (pts.length < 2) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'miter';

    // Dark internal refraction shadow
    ctx.beginPath();
    ctx.moveTo(pts[0].x + 1.0, pts[0].y + 1.0);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x + 1.0, pts[i].y + 1.0);
    ctx.strokeStyle = `rgba(6, 10, 14, ${alpha * 0.65})`;
    ctx.lineWidth = baseWidth + 1.1;
    ctx.stroke();

    // Fine bright glass fracture bevel
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.strokeStyle = `rgba(218, 234, 244, ${alpha})`;
    ctx.lineWidth = baseWidth;
    ctx.stroke();
  };

  // 2. 24 asymmetric jagged radial fracture rays (some short, some reaching near frame edges)
  const rayCount = 24;
  const rays = [];
  for (let i = 0; i < rayCount; i++) {
    const baseAngle = (i / rayCount) * Math.PI * 2 + (rand() - 0.5) * 0.22;
    const isMajor = i % 3 === 0 || rand() < 0.28;
    const maxLen = isMajor ? (260 + rand() * 210) : (105 + rand() * 165);
    const segs = isMajor ? 10 : 6;
    const pts = [{ x: cx, y: cy }];
    let curX = cx;
    let curY = cy;
    let ang = baseAngle;
    for (let s = 1; s <= segs; s++) {
      const step = (maxLen / segs) * (0.65 + rand() * 0.72);
      ang += (rand() - 0.5) * 0.26;
      curX += Math.cos(ang) * step;
      curY += Math.sin(ang) * step * 0.86;
      pts.push({ x: curX, y: curY });
    }
    rays.push({ angle: baseAngle, isMajor, pts });
  }

  // Draw radial rays & sharp secondary splinter forks
  for (let i = 0; i < rays.length; i++) {
    const r = rays[i];
    // Taper thickness from center outward
    for (let s = 0; s < r.pts.length - 1; s++) {
      const t = s / (r.pts.length - 1);
      const lw = (r.isMajor ? 1.85 : 1.15) * (1 - t * 0.62);
      const al = (r.isMajor ? 0.88 : 0.68) * (1 - t * 0.42);
      strokeGlassCrack([r.pts[s], r.pts[s + 1]], lw, al);
    }
    // Sharp irregular Y-splits along major rays
    if (r.pts.length > 5 && rand() < 0.72) {
      const fIdx = 2 + Math.floor(rand() * 3);
      const origin = r.pts[fIdx];
      const fAng = r.angle + (rand() > 0.5 ? 1 : -1) * (0.28 + rand() * 0.42);
      const len1 = 36 + rand() * 48;
      const len2 = 30 + rand() * 62;
      const p1 = { x: origin.x + Math.cos(fAng) * len1, y: origin.y + Math.sin(fAng) * len1 * 0.88 };
      const p2 = { x: p1.x + Math.cos(fAng + (rand() - 0.5) * 0.35) * len2, y: p1.y + Math.sin(fAng + (rand() - 0.5) * 0.35) * len2 * 0.88 };
      strokeGlassCrack([origin, p1, p2], 0.95, 0.64);
    }
  }

  // 3. Irregular staggered spiderweb cross-fractures (broken polygonal tempered-glass shards, NOT tidy circles!)
  const ringRadii = [28, 56, 98, 152, 218, 295];
  for (let ri = 0; ri < ringRadii.length; ri++) {
    const baseR = ringRadii[ri];
    const skipProb = ri < 2 ? 0.14 : ri < 4 ? 0.34 : 0.58;
    const width = Math.max(0.65, 1.35 - ri * 0.13);
    const alpha = Math.max(0.24, 0.78 - ri * 0.10);

    for (let i = 0; i < rays.length; i++) {
      if (rand() < skipProb) continue;
      const aRay = rays[i];
      const bRay = rays[(i + 1) % rays.length];
      // Find interpolated point near baseR along each adjacent ray
      const sampleAtDist = (ray, targetR) => {
        const jitterR = targetR * (0.84 + rand() * 0.32);
        let acc = 0;
        for (let s = 0; s < ray.pts.length - 1; s++) {
          const p0 = ray.pts[s];
          const p1 = ray.pts[s + 1];
          const seg = Math.hypot(p1.x - p0.x, p1.y - p0.y);
          if (acc + seg >= jitterR && seg > 0.001) {
            const u = (jitterR - acc) / seg;
            return { x: p0.x + (p1.x - p0.x) * u, y: p0.y + (p1.y - p0.y) * u };
          }
          acc += seg;
        }
        return null;
      };
      const pa = sampleAtDist(aRay, baseR);
      const pb = sampleAtDist(bRay, baseR);
      if (!pa || !pb) continue;
      const mid = {
        x: (pa.x + pb.x) * 0.5 + (rand() - 0.5) * 9,
        y: (pa.y + pb.y) * 0.5 + (rand() - 0.5) * 9
      };
      strokeGlassCrack([pa, mid, pb], width, alpha);
    }
  }

  // 4. Translucent pale shard reflections inside inner crater zone
  for (let i = 0; i < 14; i++) {
    const a1 = rand() * Math.PI * 2;
    const a2 = a1 + 0.18 + rand() * 0.25;
    const r1 = 10 + rand() * 44;
    const r2 = r1 + 14 + rand() * 38;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1);
    ctx.lineTo(cx + Math.cos(a1 + 0.06) * r2, cy + Math.sin(a1 + 0.06) * r2);
    ctx.lineTo(cx + Math.cos(a2) * (r2 * 0.92), cy + Math.sin(a2) * (r2 * 0.92));
    ctx.closePath();
    ctx.fillStyle = `rgba(210, 228, 240, ${0.07 + rand() * 0.11})`;
    ctx.fill();
  }

  // 5. Dense crushed-glass impact point
  ctx.fillStyle = 'rgba(235, 244, 250, 0.78)';
  ctx.beginPath();
  ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(10, 14, 18, 0.70)';
  ctx.beginPath();
  ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

/**
 * Builds Act 4's clearly named placeholder props (designed for drop-in GLB replacement later):
 *   1. Act4_CollapsedLuggageRack_Placeholder — fallen metal luggage rack + debris blocking Car 4 aisle
 *   2. Act4_Log_1_Placeholder .. Act4_Log_4_Placeholder — 4 readable hiking logs flush on sloped seats
 *   3. Act4_WindowRaincoat_Placeholder — optional single-trigger right-window slam silhouette
 */
export async function loadAct4Props(scene, renderer, gameplayConfig, dialogueConfig, materialLib, loadCtx = null) {
  const loader = new GLTFLoader();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const carCenters = gameplayConfig?.carriage?.carCenters || [0.0, -15.8, -31.6, -47.4, -63.2];
  const car4Z = (localZ) => (carCenters[3] ?? -47.4) + localZ;

  const root = new THREE.Group();
  root.name = 'Act4PropsGroup';
  scene.add(root);

  // --- 1. Act4_CollapsedLuggageRack_Placeholder (blocks Car 4 aisle until cleared with crowbar) ---
  const rackCfg = gameplayConfig.acts.act4Rack;
  const rackBaseZ = car4Z(rackCfg.localZ);
  const rackGroup = new THREE.Group();
  rackGroup.name = 'Act4_CollapsedLuggageRack_Placeholder';
  rackGroup.position.set(0.0, 0.0, rackBaseZ);
  root.add(rackGroup);

  const rackMetalMat = materialLib?.materials?.mat_door_steel
    ? materialLib.materials.mat_door_steel.clone()
    : new THREE.MeshStandardMaterial({ color: '#9c9e9b', metalness: 0.78, roughness: 0.44 });
  rackMetalMat.color.set('#969894');

  const bracketMat = new THREE.MeshStandardMaterial({ color: '#393d40', metalness: 0.65, roughness: 0.58 });
  const duffelMat = new THREE.MeshStandardMaterial({ color: '#2b362f', roughness: 0.88, metalness: 0.04 });
  const strapMat = new THREE.MeshStandardMaterial({ color: '#1b1d1e', roughness: 0.9, metalness: 0.05 });
  const caseMat = new THREE.MeshStandardMaterial({ color: '#47362e', roughness: 0.68, metalness: 0.14 });

  // Fallen EMU600 tubular stainless luggage rack frame broken loose on the left & snagged overhead on the right
  // Spans diagonally across chest & eye height (Y ≈ 0.46m left -> 1.62m right) so it is unmistakably visible blocking the aisle!
  const framePivot = new THREE.Group();
  framePivot.name = 'Act4_CollapsedLuggageRack_Frame';
  framePivot.position.set(0.02, 1.04, 0.0);
  framePivot.rotation.set(0.18, 0.10, 0.56);
  rackGroup.add(framePivot);

  // 5 long parallel stainless tubes spanning diagonally across the entire aisle
  const tubeGeo = new THREE.CylinderGeometry(0.015, 0.015, 2.02, 12);
  tubeGeo.rotateZ(Math.PI / 2);
  for (let i = 0; i < 5; i++) {
    const bar = new THREE.Mesh(tubeGeo, rackMetalMat);
    bar.position.set(0, 0, -0.18 + i * 0.09);
    bar.castShadow = true;
    bar.receiveShadow = true;
    framePivot.add(bar);
  }
  // 3 torn dark cross-brackets along the fallen rack frame
  const brkGeo = new THREE.BoxGeometry(0.042, 0.050, 0.46);
  for (const bx of [-0.84, 0.0, 0.84]) {
    const brk = new THREE.Mesh(brkGeo, bracketMat);
    brk.position.set(bx, -0.01, 0);
    brk.castShadow = true;
    brk.receiveShadow = true;
    framePivot.add(brk);
  }

  // Secondary bent upper luggage rack rail hanging crookedly right across eye level (Y ≈ 1.42..1.66m)
  const upperBarGroup = new THREE.Group();
  upperBarGroup.name = 'Act4_CollapsedLuggageRack_UpperRail';
  upperBarGroup.position.set(-0.04, 1.54, 0.06);
  upperBarGroup.rotation.set(0.10, -0.08, -0.20);
  rackGroup.add(upperBarGroup);

  const upperTubeGeo = new THREE.CylinderGeometry(0.014, 0.014, 1.68, 12);
  upperTubeGeo.rotateZ(Math.PI / 2);
  for (let i = 0; i < 3; i++) {
    const uBar = new THREE.Mesh(upperTubeGeo, rackMetalMat);
    uBar.position.set(0, (i - 1) * 0.075, (i - 1) * 0.055);
    uBar.castShadow = true;
    uBar.receiveShadow = true;
    upperBarGroup.add(uBar);
  }
  const upperBrkGeo = new THREE.BoxGeometry(0.044, 0.22, 0.16);
  for (const ux of [-0.62, 0.56]) {
    const uBrk = new THREE.Mesh(upperBrkGeo, bracketMat);
    uBrk.position.set(ux, 0.02, 0);
    uBrk.castShadow = true;
    uBrk.receiveShadow = true;
    upperBarGroup.add(uBrk);
  }
  // Two dangling torn pack straps hanging from the upper snapped rail down into center vision
  const dangleGeo = new THREE.BoxGeometry(0.036, 0.42, 0.014);
  for (const [dx, dy, rz] of [[-0.24, -0.22, 0.14], [0.22, -0.26, -0.18]]) {
    const dStrap = new THREE.Mesh(dangleGeo, strapMat);
    dStrap.position.set(dx, dy, 0.04);
    dStrap.rotation.z = rz;
    upperBarGroup.add(dStrap);
  }

  // Fallen commuter duffel bag & hard case entangled beneath the collapsed rack
  const duffel = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.34), duffelMat);
  duffel.position.set(-0.26, 0.17, 0.10);
  duffel.rotation.y = 0.42;
  duffel.castShadow = true;
  duffel.receiveShadow = true;
  rackGroup.add(duffel);

  const hardCase = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.28, 0.36), caseMat);
  hardCase.position.set(0.30, 0.14, -0.06);
  hardCase.rotation.y = -0.35;
  hardCase.castShadow = true;
  hardCase.receiveShadow = true;
  rackGroup.add(hardCase);

  const tornStrap = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.022, 0.048), strapMat);
  tornStrap.position.set(0.04, 0.38, 0.14);
  tornStrap.rotation.set(0.1, 0.55, -0.35);
  rackGroup.add(tornStrap);

  // --- 2. Act4_Log_1_Placeholder .. Act4_Log_4_Placeholder (flush on sloped EMU600 seats!) ---
  const logsData = dialogueConfig?.act4?.logs || [];
  const logMeshes = [];
  const coverMat = new THREE.MeshStandardMaterial({ color: '#3b3328', roughness: 0.86, metalness: 0.04 });

  for (const log of logsData) {
    const logGroup = new THREE.Group();
    logGroup.name = `Act4_Log_${log.index}_Placeholder`;

    // Thin leather-bound cover + slightly raised open printed page spread
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.008, 0.20), coverMat);
    cover.position.y = 0.004;
    cover.castShadow = true;
    cover.receiveShadow = true;

    const pageTex = createHikingLogTexture(log, maxAniso);
    const pageMat = new THREE.MeshStandardMaterial({
      map: pageTex,
      color: new THREE.Color('#cfc8b8'),
      roughness: 0.88,
      metalness: 0.02
    });
    const page = new THREE.Mesh(new THREE.BoxGeometry(0.264, 0.006, 0.188), pageMat);
    page.position.y = 0.010;
    page.castShadow = true;
    page.receiveShadow = true;

    logGroup.add(cover, page);

    // Exact EMU600 sloped cushion alignment (left side tilts +0.054 rad, right side tilts -0.054 rad!)
    const isRight = log.side > 0;
    logGroup.rotation.order = 'ZXY';
    logGroup.position.set(log.x, 0.459, car4Z(log.localZ));
    logGroup.rotation.set(
      0,
      isRight ? -Math.PI / 2 - 0.18 : Math.PI / 2 + 0.18,
      isRight ? -0.054 : 0.054
    );

    root.add(logGroup);
    logMeshes.push({ log, group: logGroup, pageMat });
  }

  // --- 3. Act4_WindowRaincoat_Placeholder (optional single-trigger right-window slam scare) ---
  // Reuses yellow_raincoat_idle.glb without modifying any original file; easy to swap later!
  const winCfg = gameplayConfig.acts.act4WindowScare;
  const winZ = car4Z(winCfg.localZ);
  const windowRaincoat = new THREE.Group();
  windowRaincoat.name = 'Act4_WindowRaincoat_Placeholder';
  windowRaincoat.visible = false;
  root.add(windowRaincoat);

  try {
    const idleGltf = loadCtx && !loadCtx.legacyLoad
      ? await loadCtx.loadGltf('./assets/characters/yellow_raincoat_idle.glb', { priority: 48, weight: 0.5, stageLabel: '正在載入互動道具模型…' })
      : await loader.loadAsync('./assets/characters/yellow_raincoat_idle.glb');
    const actor = idleGltf.scene;
    actor.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      o.material = mats.length > 1 ? mats.map((m) => m.clone()) : mats[0].clone();
      const cloned = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of cloned) {
        if (!m) continue;
        // Subtle eerie yellow-amber self-visibility against pitch-black window (zero extra lights!)
        m.emissive = new THREE.Color('#6b5314');
        m.emissiveIntensity = 0.48;
        m.roughness = 0.58;
      }
    });
    // Normalize to 1.66m standing height cleanly
    actor.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(actor);
    const size = new THREE.Vector3();
    box.getSize(size);
    if (size.y > 0.001) {
      actor.scale.multiplyScalar(1.66 / size.y);
    }
    actor.updateMatrixWorld(true);
    const box2 = new THREE.Box3().setFromObject(actor);
    actor.position.y -= box2.min.y;
    // Face -X (directly peering through Car 4's right window into the carriage!)
    actor.rotation.y = -Math.PI / 2;
    windowRaincoat.add(actor);
  } catch {
    // Fallback yellow raincoat silhouette placeholder if GLB fails
    const fallbackCoat = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 1.55, 10),
      new THREE.MeshStandardMaterial({ color: '#caa02c', emissive: '#59420e', emissiveIntensity: 0.45 })
    );
    fallbackCoat.position.y = 0.85;
    windowRaincoat.add(fallbackCoat);
  }
  windowRaincoat.position.set(1.78, 0.14, winZ);

  // --- 4. Act4_WindowSpiderwebCrack (persistent shattered glass decal after mandatory slam!) ---
  const innerW = gameplayConfig?.carriage?.innerHalfWidth ?? 1.41;
  const crackTex = createSpiderwebCrackTexture(maxAniso);
  const crackMat = new THREE.MeshStandardMaterial({
    map: crackTex,
    transparent: true,
    opacity: 0.88,
    roughness: 0.18,
    metalness: 0.16,
    emissive: new THREE.Color('#4a6270'),
    emissiveIntensity: 0.18,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3
  });
  const windowCrackMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.26, 0.88), crackMat);
  windowCrackMesh.name = 'Act4_WindowSpiderwebCrack';
  windowCrackMesh.position.set(innerW + 0.036, 1.44, winZ);
  windowCrackMesh.rotation.y = -Math.PI / 2;
  windowCrackMesh.renderOrder = 6;
  windowCrackMesh.visible = false;
  root.add(windowCrackMesh);

  function setWindowCracked(cracked) {
    windowCrackMesh.visible = Boolean(cracked);
  }

  function setRackClearProgress(u, shake = 0) {
    const c = Math.max(0, Math.min(1, u));
    const ease = c * c * (3 - 2 * c);
    // Slide & collapse the entire rack assembly cleanly aside along the left side (X: 0 -> -1.04) so the aisle opens completely!
    rackGroup.position.set(-1.04 * ease + shake, -0.06 * ease, rackBaseZ - 0.18 * ease);
    rackGroup.rotation.y = ease * 1.48;
    framePivot.position.y = 1.04 - ease * 0.62;
    framePivot.rotation.z = 0.56 - ease * 0.92;
    upperBarGroup.position.set(-0.04 - ease * 0.18, 1.54 - ease * 1.12, 0.06 - ease * 0.12);
    upperBarGroup.rotation.z = -0.20 - ease * 0.98;
    duffel.position.set(-0.26 - ease * 0.12, 0.17, 0.10);
    hardCase.position.set(0.30 - ease * 0.52, 0.14, -0.06);
  }

  function updateWindowScare(stage, u) {
    if (stage === 'hidden' || stage === 'focus') {
      windowRaincoat.visible = false;
      return;
    }
    windowRaincoat.visible = true;
    const ease = (v) => {
      const cl = Math.max(0, Math.min(1, v));
      return cl * cl * (3 - 2 * cl);
    };
    if (stage === 'approach') {
      const t = ease(u);
      // Lunges swiftly from dark outside (+3.6m) right up against the right window glass (+1.66m)!
      windowRaincoat.position.set(3.6 - 1.94 * t, 0.08 + 0.08 * t, winZ + (1 - t) * 0.55);
      windowRaincoat.rotation.z = (1 - t) * 0.14;
    } else if (stage === 'pressed') {
      // Pressed eerily flush outside right window glass with subtle trembling shudder
      const jitter = Math.sin(u * Math.PI * 10) * 0.015;
      windowRaincoat.position.set(1.66 + jitter, 0.16, winZ);
      windowRaincoat.rotation.z = jitter * 1.5;
    } else if (stage === 'fly') {
      const t = ease(u);
      // Whipped backward & outward into the dark passing night
      windowRaincoat.position.set(1.66 + 2.3 * t, 0.16 + 0.35 * t, winZ + 3.2 * t);
      windowRaincoat.rotation.z = -0.25 * t;
    }
  }

  function reset() {
    setRackClearProgress(0, 0);
    updateWindowScare('hidden', 0);
    setWindowCracked(false);
  }

  return {
    root,
    rackGroup,
    logMeshes,
    windowRaincoat,
    windowCrackMesh,
    setRackClearProgress,
    updateWindowScare,
    setWindowCracked,
    reset
  };
}
