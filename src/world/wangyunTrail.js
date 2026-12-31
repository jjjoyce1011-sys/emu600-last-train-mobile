import * as THREE from 'three';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function hash2(x, y) {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function smoothNoise2(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// --- Single-Source-of-Truth Spine for Wangyun Mountain Night Approach Trail ---
// Starts seamlessly flush at top of Act 7 Station's 18th step (X = -3.12, Y = 2.97m, localZ = -10.30)
// and ascends ~46.3 meters into dark misty subtropical forest up to the "望雲山步道" trailhead clearing (localZ = -56.60, Y = 11.08m).
export const STATION_STAIR_X = -3.12;
export const STATION_STAIR_START_LZ = -1.55;
export const STATION_STAIR_STEP_Z = 0.50;
export const STATION_STAIR_STEP_Y = 0.165;
export const STATION_STAIR_COUNT = 18;
export const TRAIL_START_LZ = -10.30; // -1.55 - 17 * 0.50 - 0.25 = -10.30 (exact flush back edge of step #18!)
export const TRAIL_START_Y = STATION_STAIR_COUNT * STATION_STAIR_STEP_Y; // 2.97m
export const TRAIL_END_LZ = -56.60;
export const TRAIL_WALK_MIN_LZ = -54.85;
export const TRAIL_TOP_Y = 11.08;

export function getTrailCenterX(lz) {
  if (lz >= TRAIL_START_LZ) return STATION_STAIR_X;
  const d = Math.max(0, TRAIL_START_LZ - lz); // 0 .. 46.5m
  const t = clamp(d / 6.0, 0, 1);
  const smoothIn = t * t * (3 - 2 * t);
  // Gentle natural Taiwanese mountain switchback-feel S-curve (clear single path, never a maze)
  const curve = smoothIn * (-1.75 * Math.sin(d * 0.105) + 0.55 * Math.sin(d * 0.048));
  return STATION_STAIR_X + curve;
}

export function getTrailHalfWidth(lz) {
  if (lz >= TRAIL_START_LZ) return 0.64;
  const d = Math.max(0, TRAIL_START_LZ - lz);
  if (d < 38.5) return 0.84;
  const u = clamp((d - 38.5) / 3.2, 0, 1);
  const e = u * u * (3 - 2 * u);
  return 0.84 + e * 1.05; // Widens cleanly to ±1.89m at the summit trailhead clearing
}

export function getTrailFloorY(lz) {
  if (lz >= -1.45) return 0;
  if (lz >= TRAIL_START_LZ) {
    const stepsUp = clamp((-1.45 - lz) / STATION_STAIR_STEP_Z, 0, STATION_STAIR_COUNT);
    return stepsUp * STATION_STAIR_STEP_Y;
  }
  const d = TRAIL_START_LZ - lz; // > 0
  if (d <= 2.4) return TRAIL_START_Y; // Lower stone landing (2.97m)
  if (d <= 18.0) {
    // Lower stone steps (28 steps, +4.06m -> 7.03m)
    return TRAIL_START_Y + ((d - 2.4) / 15.6) * 4.06;
  }
  if (d <= 22.5) return 7.03; // Mid-trail mossy landing (7.03m)
  if (d <= 39.5) {
    // Upper dark forest stone steps (30 steps, +4.05m -> 11.08m)
    return 7.03 + ((d - 22.5) / 17.0) * 4.05;
  }
  return TRAIL_TOP_Y; // Trailhead clearing (11.08m)
}

export function getTrailDepthFactor(lz) {
  return clamp((TRAIL_START_LZ - lz) / 26.0, 0, 1);
}

export function isOnMountainTrail(x, lz) {
  return lz < -14.5 || (lz <= -1.45 && x < -2.36);
}

/**
 * Unified walkable collision across Wangyun Station Platform -> Apron -> Existing 18 Steps -> 46m Mountain Trail -> Summit Clearing.
 * Guarantees zero falling off cliffs, zero terrain penetration, zero invisible walls, and seamless round-trip walking!
 */
export function clampAct7WalkPosition(nx, nlz, prevX, prevLz, a7Cfg) {
  const pb = a7Cfg?.platformBounds || { minX: -2.25, maxX: 1.28, minLocalZ: -14.2, maxLocalZ: 12.8 };
  const apronMaxLz = 0.85;
  const apronMinLz = -1.78;
  const splitX = -2.36; // Cheek retaining wall separates elevated stairs from far platform ONLY for prevLz >= -14.5

  let x = nx;
  let lz = nlz;

  // Anywhere beyond the platform end (prevLz < -14.5) is unconditionally on the mountain trail!
  const onStairsOrTrail = prevLz < -14.5 ? true : (prevLz < apronMinLz ? prevX < splitX : x < pb.minX);

  if (!onStairsOrTrail) {
    // Wangyun Station platform deck
    lz = clamp(lz, pb.minLocalZ, pb.maxLocalZ);
    const minXAllowed = lz >= apronMinLz && lz <= apronMaxLz ? -3.76 : pb.minX;
    x = clamp(x, minXAllowed, pb.maxX);
  } else if (lz >= apronMinLz) {
    // Platform-to-stair concrete apron (allows seamless stepping back onto platform or left onto stairs!)
    lz = clamp(lz, apronMinLz - 0.5, apronMaxLz);
    x = clamp(x, -3.76, pb.maxX);
  } else {
    // Ascending station staircase + 46m mountain trail + summit clearing
    lz = clamp(lz, TRAIL_WALK_MIN_LZ, apronMaxLz);
    const cx = getTrailCenterX(lz);
    const hw = getTrailHalfWidth(lz);
    x = clamp(x, cx - hw, cx + hw);
  }

  // Push smoothly around the 5 station shelter H-beam pillars on the platform
  if (lz > -10.0 && x > -2.1) {
    for (const pil of a7Cfg?.pillars || []) {
      const dx = x - pil.x;
      const dz = lz - pil.localZ;
      const dist = Math.hypot(dx, dz);
      const r = pil.radius || 0.22;
      if (dist < r && dist > 1e-4) {
        x = pil.x + (dx / dist) * r;
        lz = pil.localZ + (dz / dist) * r;
      }
    }
  }

  return { x, lz };
}

// --- Compact Procedural Taiwanese Mountain Textures ---

function createMossyStoneTextures(anisotropy) {
  const size = 256;
  const cA = document.createElement('canvas');
  const cR = document.createElement('canvas');
  const cB = document.createElement('canvas');
  cA.width = cR.width = cB.width = size;
  cA.height = cR.height = cB.height = size;
  const ctxA = cA.getContext('2d');
  const ctxR = cR.getContext('2d');
  const ctxB = cB.getContext('2d');
  const imgA = ctxA.createImageData(size, size);
  const imgR = ctxR.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const edgeMoss = Math.pow(clamp(Math.abs(v - 0.5) * 2 - 0.55, 0, 1) * 2.2, 1.3);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 = smoothNoise2(u * 8.0 + 3.1, v * 8.0 + 1.7);
      const n2 = smoothNoise2(u * 20.0 + 9.4, v * 20.0 + 5.2);
      const grit = hash2(x * 1.1, y * 1.3);
      // Stone slab mortar seams
      const seamX = x % 128 < 3 ? 0.45 : 1.0;
      const seamY = y % 64 < 2 ? 0.52 : 1.0;
      const seam = Math.min(seamX, seamY);

      const moss = clamp((edgeMoss * 0.85 + (n1 - 0.56) * 1.5) * (0.65 + 0.35 * n2), 0, 1);
      const wet = clamp((n1 - 0.42) * 2.4, 0, 1);

      const base = (58 + (n1 - 0.5) * 24 + (n2 - 0.5) * 14 + (grit - 0.5) * 12) * seam;
      const r = base * (1 - moss * 0.56) + moss * 24;
      const g = base * (1 - moss * 0.28) + moss * 44;
      const b = base * (1 - moss * 0.58) + moss * 20;

      const idx = (y * size + x) * 4;
      imgA.data[idx] = clamp(Math.round(r), 10, 220);
      imgA.data[idx + 1] = clamp(Math.round(g), 12, 220);
      imgA.data[idx + 2] = clamp(Math.round(b), 10, 220);
      imgA.data[idx + 3] = 255;

      // Wet slate catches dim warm lantern pools (~0.38) while mossy spots stay matte (~0.88)
      const rgh = clamp(0.68 - wet * 0.30 + moss * 0.28 + (grit - 0.5) * 0.08, 0.28, 0.94);
      const rc = Math.round(rgh * 255);
      imgR.data[idx] = imgR.data[idx + 1] = imgR.data[idx + 2] = rc;
      imgR.data[idx + 3] = 255;

      const bmp = clamp(Math.round((130 + (n2 - 0.5) * 60 + (grit - 0.5) * 42) * seam), 16, 245);
      imgB.data[idx] = imgB.data[idx + 1] = imgB.data[idx + 2] = bmp;
      imgB.data[idx + 3] = 255;
    }
  }
  ctxA.putImageData(imgA, 0, 0);
  ctxR.putImageData(imgR, 0, 0);
  ctxB.putImageData(imgB, 0, 0);

  const mk = (c, isColor) => {
    const t = new THREE.CanvasTexture(c);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1.4, 1.0);
    t.anisotropy = anisotropy;
    return t;
  };
  return { map: mk(cA, true), roughnessMap: mk(cR, false), bumpMap: mk(cB, false) };
}

function createRetainingWallTextures(anisotropy) {
  const size = 256;
  const cA = document.createElement('canvas');
  const cB = document.createElement('canvas');
  cA.width = cB.width = size;
  cA.height = cB.height = size;
  const ctxA = cA.getContext('2d');
  const ctxB = cB.getContext('2d');

  ctxA.fillStyle = '#474d49';
  ctxA.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, size, size);

  // Taiwanese poured-concrete retaining wall panels + dark rain streaks + moss rise
  for (let i = 0; i < 65; i++) {
    const x = hash2(i, 1.9) * size;
    const w = 4 + hash2(i, 4.3) * 12;
    const h = 70 + hash2(i, 7.1) * 185;
    ctxA.fillStyle = `rgba(18,24,19,${0.16 + hash2(i, 2.2) * 0.24})`;
    ctxA.fillRect(x, 0, w, h);
  }
  // Vertical formwork joints
  ctxA.fillStyle = 'rgba(14,17,15,0.65)';
  ctxB.fillStyle = '#282828';
  for (const jx of [0, 128]) {
    ctxA.fillRect(jx, 0, 3, size);
    ctxB.fillRect(jx, 0, 3, size);
  }
  // Moss gradient creeping up from damp bottom
  const mg = ctxA.createLinearGradient(0, size * 0.45, 0, size);
  mg.addColorStop(0, 'rgba(22,38,19,0)');
  mg.addColorStop(1, 'rgba(22,42,18,0.62)');
  ctxA.fillStyle = mg;
  ctxA.fillRect(0, size * 0.45, size, size * 0.55);

  // Iconic Taiwanese hillside retaining-wall PVC weep drainage holes (aspect-corrected for 1.38m x 3.5m panel!)
  for (const [hx, hy] of [[68, 174], [192, 168], [128, 96]]) {
    ctxA.fillStyle = '#121513';
    ctxA.beginPath();
    ctxA.ellipse(hx, hy, 5.5, 3.0, 0, 0, Math.PI * 2);
    ctxA.fill();
    ctxA.strokeStyle = '#585e5a';
    ctxA.lineWidth = 1.5;
    ctxA.stroke();
    const drip = ctxA.createLinearGradient(hx, hy + 3, hx, hy + 46);
    drip.addColorStop(0, 'rgba(16,24,14,0.62)');
    drip.addColorStop(1, 'rgba(16,24,14,0)');
    ctxA.fillStyle = drip;
    ctxA.fillRect(hx - 4, hy + 3, 8, 43);
  }

  const mk = (c, isColor) => {
    const t = new THREE.CanvasTexture(c);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(0.62, 1.15);
    t.anisotropy = anisotropy;
    return t;
  };
  return { map: mk(cA, true), bumpMap: mk(cB, false) };
}

function createJossPaperTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 160;
  const ctx = c.getContext('2d');

  // Authentic aged Taiwanese bamboo-pulp joss paper (刈金 / 壽金 muted ochre-yellow)
  ctx.fillStyle = '#c8a85c';
  ctx.fillRect(0, 0, 128, 160);

  // Subtle paper fibers & damp weathered smudges
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(145,112,48,0.22)' : 'rgba(225,204,136,0.18)';
    ctx.fillRect(hash2(i, 1.2) * 128, hash2(i, 3.7) * 160, 10 + hash2(i, 5.1) * 18, 2);
  }

  // Center brushed metallic gold-foil patch (金箔)
  const g = ctx.createLinearGradient(34, 42, 94, 118);
  g.addColorStop(0, '#c89228');
  g.addColorStop(0.5, '#e2b84c');
  g.addColorStop(1, '#a9741c');
  ctx.fillStyle = g;
  ctx.fillRect(34, 42, 60, 76);

  // Faint faded vermilion seal imprint in foil center
  ctx.strokeStyle = 'rgba(148,38,24,0.52)';
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 52, 44, 56);
  ctx.fillStyle = 'rgba(148,38,24,0.34)';
  ctx.fillRect(54, 66, 20, 28);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRedLanternTexture(lit) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = lit ? '#8e1c14' : '#321010';
  ctx.fillRect(0, 0, 128, 128);
  // Subtle horizontal bamboo lantern ribs
  ctx.fillStyle = 'rgba(18,6,6,0.42)';
  for (let y = 14; y < 120; y += 16) {
    ctx.fillRect(0, y, 128, 2);
  }
  // Damp weathered dirt at top/bottom
  const tg = ctx.createLinearGradient(0, 0, 0, 24);
  tg.addColorStop(0, 'rgba(10,8,8,0.72)');
  tg.addColorStop(1, 'rgba(10,8,8,0)');
  ctx.fillStyle = tg;
  ctx.fillRect(0, 0, 128, 24);

  const bg = ctx.createLinearGradient(0, 100, 0, 128);
  bg.addColorStop(0, 'rgba(10,8,8,0)');
  bg.addColorStop(1, 'rgba(10,8,8,0.75)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 100, 128, 28);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTrailSignTexture(title, subtitle, note, anisotropy, isLandmark = false) {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = isLandmark ? 320 : 256;
  const ctx = c.getContext('2d');

  // Weathered dark Taiwanese trail timber / rusted iron plaque
  ctx.fillStyle = isLandmark ? '#34261c' : '#2d332c';
  ctx.fillRect(0, 0, c.width, c.height);

  for (let i = 0; i < 85; i++) {
    ctx.fillStyle = i % 3 === 0 ? 'rgba(22,36,18,0.22)' : 'rgba(12,10,8,0.20)';
    ctx.fillRect(hash2(i, 2.3) * c.width, hash2(i, 6.7) * c.height, 26 + hash2(i, 1.4) * 54, 6 + hash2(i, 8.2) * 18);
  }

  ctx.strokeStyle = isLandmark ? '#8b7b63' : '#7b8274';
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, c.width - 24, c.height - 24);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#ddd6c5';
  ctx.font = `bold ${isLandmark ? 82 : 54}px "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
  ctx.fillText(title, c.width / 2, isLandmark ? 132 : 98);

  ctx.fillStyle = '#b4ad9d';
  ctx.font = `600 ${isLandmark ? 32 : 26}px system-ui, -apple-system, sans-serif`;
  ctx.fillText(subtitle, c.width / 2, isLandmark ? 190 : 148);

  if (note) {
    ctx.fillStyle = isLandmark ? '#9d9380' : '#c68a5c';
    ctx.font = '600 26px "PingFang TC", "Noto Sans TC", sans-serif';
    ctx.fillText(note, c.width / 2, isLandmark ? 256 : 208);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function createSoftGlowTexture(innerRgba, midRgba, outerRgba) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.35, midRgba);
  g.addColorStop(1, outerRgba);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds an authentic weathered Taiwanese mountain temple-approach Stone Lantern (石燈籠):
 * - Reference Image 1 silhouette (lattice firebox, flared carved eaves, plinth) + Reference Image 2 dark mossy mood!
 */
function buildTaiwaneseStoneLantern(stoneMat, darkStoneMat, warmCoreMat, warmHaloMat, { lit = true, addPointLight = false, lightIntensity = 2.5 } = {}) {
  const g = new THREE.Group();

  // Solid mossy stone base plinth (extends slightly below 0 so it never floats on sloped curbs!)
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.46), darkStoneMat);
  plinth.position.y = 0.04;
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.78, 0.24), stoneMat);
  shaft.position.y = 0.60;
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.10, 0.44), darkStoneMat);
  collar.position.y = 1.03;
  g.add(plinth, shaft, collar);

  // Open firebox chamber with 4 corner stone pillars + fine wooden/stone lattice bars
  const boxY = 1.24;
  for (const [cx, cz] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.34, 0.052), stoneMat);
    p.position.set(cx, boxY, cz);
    g.add(p);
  }
  // Subtle Taiwanese window lattice bars on front/back faces
  for (const lz of [-0.14, 0.14]) {
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.018, 0.018), darkStoneMat);
    hBar.position.set(0, boxY, lz);
    const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.30, 0.018), darkStoneMat);
    vBar.position.set(0, boxY, lz);
    g.add(hBar, vBar);
  }

  // Stepped hipped stone roof with pagoda-style finial
  const roofLower = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.20, 4), darkStoneMat);
  roofLower.rotation.y = Math.PI / 4;
  roofLower.position.y = 1.50;
  const roofUpper = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.14, 4), stoneMat);
  roofUpper.rotation.y = Math.PI / 4;
  roofUpper.position.y = 1.64;
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 6), stoneMat);
  finial.position.y = 1.73;
  g.add(roofLower, roofUpper, finial);

  let ptLight = null;
  let halo = null;
  if (lit) {
    // Warm amber candle / dim filament bulb inside stone lattice chamber
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.15, 0.11), warmCoreMat);
    core.position.y = boxY - 0.02;
    g.add(core);

    halo = new THREE.Sprite(warmHaloMat);
    halo.position.set(0, boxY, 0);
    halo.scale.set(1.45, 1.45, 1);
    g.add(halo);

    if (addPointLight) {
      ptLight = new THREE.PointLight('#e69840', lightIntensity, 12.0, 1.55);
      ptLight.castShadow = false; // Zero shadow map overhead!
      ptLight.position.set(0, boxY + 0.05, 0);
      g.add(ptLight);
    }
  }

  return { group: g, ptLight, halo, baseIntensity: lightIntensity };
}

/**
 * Builds the 46m Wangyun Mountain Night Approach Trail seamlessly extending Act 7's Wangyun Station staircase.
 * - Reuses Act 7 shared foliage/mist textures and InstancedMesh for silky 60 FPS on Mac & laptops.
 */
export function buildWangyunMountainTrail(parentRoot, { maxAniso, foliageCardMat, mistTex, originZ }) {
  const wz = (lz) => originZ + lz;
  const root = new THREE.Group();
  root.name = 'Act7_WangyunMountainTrail_Group';
  parentRoot.add(root);

  // --- Shared Trail Materials ---
  const stoneTex = createMossyStoneTextures(maxAniso);
  const stoneStepMat = new THREE.MeshStandardMaterial({
    map: stoneTex.map,
    roughnessMap: stoneTex.roughnessMap,
    bumpMap: stoneTex.bumpMap,
    bumpScale: 0.022,
    roughness: 1.0,
    metalness: 0.03
  });

  const stoneDarkMat = new THREE.MeshStandardMaterial({
    color: '#525951',
    map: stoneTex.map,
    bumpMap: stoneTex.bumpMap,
    bumpScale: 0.024,
    roughness: 0.90,
    metalness: 0.02
  });

  const retainTex = createRetainingWallTextures(maxAniso);
  const retainMat = new THREE.MeshStandardMaterial({
    map: retainTex.map,
    bumpMap: retainTex.bumpMap,
    bumpScale: 0.022,
    roughness: 0.92,
    metalness: 0.02
  });

  const forestSoilMat = new THREE.MeshStandardMaterial({
    color: '#111812',
    map: stoneTex.map,
    roughness: 0.98,
    metalness: 0.0
  });

  const barkDarkMat = new THREE.MeshStandardMaterial({
    color: '#171a15',
    roughness: 0.96,
    metalness: 0.01
  });

  const bambooMat = new THREE.MeshStandardMaterial({
    color: '#1d2d1d',
    roughness: 0.68,
    metalness: 0.04
  });

  const poleConcreteMat = new THREE.MeshStandardMaterial({
    color: '#595f5b',
    roughness: 0.88,
    metalness: 0.03
  });
  const poleStripeMat = new THREE.MeshStandardMaterial({
    color: '#7a6826',
    roughness: 0.78,
    metalness: 0.05
  });
  const rustIronMat = new THREE.MeshStandardMaterial({
    color: '#342c28',
    roughness: 0.78,
    metalness: 0.45
  });
  const wireMat = new THREE.LineBasicMaterial({ color: '#141816' });

  const warmCoreMat = new THREE.MeshBasicMaterial({ color: '#ffd07a' });
  const warmGlowTex = createSoftGlowTexture('rgba(255,190,92,0.52)', 'rgba(218,128,42,0.18)', 'rgba(80,32,8,0)');
  const warmHaloMat = new THREE.SpriteMaterial({
    map: warmGlowTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const redGlowTex = createSoftGlowTexture('rgba(235,58,36,0.44)', 'rgba(170,24,18,0.16)', 'rgba(60,8,6,0)');
  const redHaloMat = new THREE.SpriteMaterial({
    map: redGlowTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });

  const redLanternLitMat = new THREE.MeshStandardMaterial({
    map: createRedLanternTexture(true),
    emissive: new THREE.Color('#a61d14'),
    emissiveIntensity: 0.78,
    roughness: 0.76
  });
  const redLanternOffMat = new THREE.MeshStandardMaterial({
    map: createRedLanternTexture(false),
    roughness: 0.88
  });

  // --- 1. Continuous Grounded Stone Steps, Landings, Stone Curbs & Taiwanese Concrete Retaining Walls ---
  const stepWidth = 2.22;
  const curbGeo = new THREE.BoxGeometry(0.18, 0.34, 1.35);

  // Lower landing (d: 0.0 -> 2.4, Y = 2.97m) flush with Act 7 step #18!
  for (let i = 0; i < 3; i++) {
    const lz = TRAIL_START_LZ - 0.4 - i * 0.8;
    const cx = getTrailCenterX(lz);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(stepWidth + 0.16, 2.8, 0.92), stoneStepMat);
    slab.position.set(cx, TRAIL_START_Y - 1.4, wz(lz));
    slab.receiveShadow = true;
    root.add(slab);
  }

  // Lower 28 solid mossy stone steps (d: 2.4 -> 18.0, Y: 2.97 -> 7.03m)
  const lowerCount = 28;
  const lowerStepZ = 15.6 / lowerCount;
  const lowerStepY = 4.06 / lowerCount;
  for (let i = 0; i < lowerCount; i++) {
    const dMid = 2.4 + (i + 0.5) * lowerStepZ;
    const lz = TRAIL_START_LZ - dMid;
    const cx = getTrailCenterX(lz);
    const topY = TRAIL_START_Y + (i + 1) * lowerStepY;
    const yaw = Math.atan2(getTrailCenterX(lz - 0.5) - getTrailCenterX(lz + 0.5), -1.0);
    const step = new THREE.Mesh(new THREE.BoxGeometry(stepWidth, 2.6, lowerStepZ + 0.10), stoneStepMat);
    step.position.set(cx, topY - 1.3, wz(lz));
    step.rotation.y = yaw * 0.7;
    step.receiveShadow = true;
    root.add(step);
  }

  // Mid-trail mossy landing (d: 18.0 -> 22.5, Y = 7.03m)
  for (let i = 0; i < 5; i++) {
    const lz = TRAIL_START_LZ - (18.45 + i * 0.90);
    const cx = getTrailCenterX(lz);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(stepWidth + 0.42, 2.8, 1.02), stoneStepMat);
    slab.position.set(cx, 7.03 - 1.4, wz(lz));
    slab.receiveShadow = true;
    root.add(slab);
  }

  // Upper 30 solid weathered forest stone steps (d: 22.5 -> 39.5, Y: 7.03 -> 11.08m)
  const upperCount = 30;
  const upperStepZ = 17.0 / upperCount;
  const upperStepY = 4.05 / upperCount;
  for (let i = 0; i < upperCount; i++) {
    const dMid = 22.5 + (i + 0.5) * upperStepZ;
    const lz = TRAIL_START_LZ - dMid;
    const cx = getTrailCenterX(lz);
    const topY = 7.03 + (i + 1) * upperStepY;
    const yaw = Math.atan2(getTrailCenterX(lz - 0.5) - getTrailCenterX(lz + 0.5), -1.0);
    const step = new THREE.Mesh(new THREE.BoxGeometry(stepWidth, 2.6, upperStepZ + 0.10), stoneStepMat);
    step.position.set(cx, topY - 1.3, wz(lz));
    step.rotation.y = yaw * 0.7;
    step.receiveShadow = true;
    root.add(step);
  }

  // Trailhead summit flagstone clearing (d: 39.5 -> 48.0, Y = 11.08m)
  const clearingCenterLz = TRAIL_START_LZ - 43.8;
  const clearingCx = getTrailCenterX(clearingCenterLz);
  const clearingDeck = new THREE.Mesh(new THREE.BoxGeometry(4.8, 3.2, 8.8), stoneStepMat);
  clearingDeck.name = 'Act7_TrailheadClearing';
  clearingDeck.position.set(clearingCx, TRAIL_TOP_Y - 1.6, wz(clearingCenterLz));
  clearingDeck.receiveShadow = true;
  root.add(clearingDeck);

  // Stepped Taiwanese concrete retaining walls (left uphill side) + low weathered stone curbs (both sides)
  for (let d = 0.6; d <= 39.2; d += 1.25) {
    const lz = TRAIL_START_LZ - d;
    const cx = getTrailCenterX(lz);
    const fy = getTrailFloorY(lz);
    const yaw = Math.atan2(getTrailCenterX(lz - 0.8) - getTrailCenterX(lz + 0.8), -1.6);

    // Left uphill poured-concrete retaining wall (2.1m tall above steps, sunk 1.4m into ground)
    const wallH = 3.5;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.42, wallH, 1.38), retainMat);
    wall.position.set(cx - 1.32, fy + wallH * 0.5 - 1.35, wz(lz));
    wall.rotation.y = yaw * 0.85;
    root.add(wall);

    // Low weathered stone edge curb along right downhill side (clear visual path guide!)
    const curbR = new THREE.Mesh(curbGeo, stoneDarkMat);
    curbR.position.set(cx + 1.12, fy + 0.14, wz(lz));
    curbR.rotation.y = yaw * 0.85;
    root.add(curbR);

    // Low mossy curb lip along left edge
    const curbL = new THREE.Mesh(curbGeo, stoneDarkMat);
    curbL.position.set(cx - 1.08, fy + 0.10, wz(lz));
    curbL.rotation.y = yaw * 0.85;
    root.add(curbL);
  }

  // --- 2. Flanking Contoured Mountain Embankments (Never Clip Trail Steps!) ---
  const bankSegZ = 44;
  const bankSegX = 10;
  function buildFlankTerrain(side) {
    const geo = new THREE.PlaneGeometry(14.0, 56.0, bankSegX, bankSegZ);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const localX = pos.getX(i); // -7 .. +7
      const localZ = pos.getZ(i); // -28 .. +28
      const lz = TRAIL_START_LZ - 26.5 + localZ; // covers lz: -64.8 .. -8.8
      const cx = getTrailCenterX(lz);
      const fy = getTrailFloorY(lz);
      const hw = getTrailHalfWidth(lz) + 0.42;

      // Map plane across [hw .. hw + 14.0] outward on chosen side
      const distOut = side < 0 ? (7.0 - localX) : (localX + 7.0); // 0 at trail edge -> 14 far outward
      const worldX = cx + side * (hw + distOut);
      const noise = (smoothNoise2(worldX * 0.24 + 5.1, lz * 0.20 + 2.7) - 0.45) * 1.15;

      // Left (-1) rises steeply uphill behind concrete retaining wall; Right (+1) drops gently into dark wooded ravine
      let y;
      if (side < 0) {
        y = fy - 0.25 + Math.pow(distOut, 1.08) * 0.56 + noise;
      } else {
        y = fy - 0.35 - Math.pow(distOut, 0.92) * 0.26 + noise * 0.85;
      }
      pos.setXYZ(i, worldX, y, wz(lz));
    }
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, forestSoilMat);
    return mesh;
  }
  root.add(buildFlankTerrain(-1), buildFlankTerrain(1));

  // --- 3. Eight Weathered Taiwanese Stone Lanterns (Only 4 Strategic Non-Shadow PointLights!) ---
  const stoneLanterns = [];
  const lanternSpecs = [
    { d: 1.3,  side:  1, lit: true,  addLight: true,  intensity: 2.8, flicker: false },
    { d: 7.8,  side: -1, lit: true,  addLight: false, intensity: 0.0, flicker: false },
    { d: 14.4, side:  1, lit: true,  addLight: true,  intensity: 2.6, flicker: false },
    { d: 20.6, side: -1, lit: true,  addLight: false, intensity: 0.0, flicker: true  },
    { d: 27.2, side:  1, lit: true,  addLight: true,  intensity: 2.4, flicker: true  },
    { d: 34.0, side: -1, lit: true,  addLight: false, intensity: 0.0, flicker: false },
    { d: 41.2, side: -1, lit: true,  addLight: true,  intensity: 2.7, flicker: false }, // Trailhead left lit
    { d: 41.2, side:  1, lit: false, addLight: false, intensity: 0.0, flicker: false }  // Trailhead right extinguished!
  ];

  for (let i = 0; i < lanternSpecs.length; i++) {
    const sp = lanternSpecs[i];
    const lz = TRAIL_START_LZ - sp.d;
    const cx = getTrailCenterX(lz);
    const fy = getTrailFloorY(lz);
    const offsetX = sp.d >= 39.5 ? sp.side * 1.92 : sp.side * 1.18;
    const lan = buildTaiwaneseStoneLantern(stoneStepMat, stoneDarkMat, warmCoreMat, warmHaloMat, {
      lit: sp.lit,
      addPointLight: sp.addLight,
      lightIntensity: sp.intensity
    });
    lan.group.position.set(cx + offsetX, fy, wz(lz));
    lan.group.rotation.y = (hash2(i, 4.4) - 0.5) * 0.22;
    root.add(lan.group);
    stoneLanterns.push({ ...lan, flicker: sp.flicker, phase: i * 1.9 + 0.5 });
  }

  // --- 4. Sparse Hanging Red Lanterns (Mixed Faintly Lit & Extinguished — NOT a Bright Tourist Street!) ---
  const redLanternPivots = [];
  const lanternBodyGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.34, 10);
  const lanternCapGeo = new THREE.CylinderGeometry(0.085, 0.095, 0.045, 8);
  const tasselGeo = new THREE.CylinderGeometry(0.008, 0.016, 0.16, 5);
  const tasselMat = new THREE.MeshBasicMaterial({ color: '#4c100e' });

  const redCordDefs = [
    { d: 6.2,  height: 3.15, items: [{ u: 0.28, lit: true, addLight: false }, { u: 0.74, lit: false, addLight: false }] },
    { d: 15.8, height: 3.25, items: [{ u: 0.24, lit: false, addLight: false }, { u: 0.55, lit: true, addLight: true }, { u: 0.82, lit: false, addLight: false }] },
    { d: 25.4, height: 3.18, items: [{ u: 0.30, lit: true, addLight: true }, { u: 0.72, lit: false, addLight: false }] },
    { d: 35.2, height: 3.22, items: [{ u: 0.26, lit: false, addLight: false }, { u: 0.58, lit: true, addLight: false }, { u: 0.84, lit: false, addLight: false }] }
  ];

  for (let ci = 0; ci < redCordDefs.length; ci++) {
    const cd = redCordDefs[ci];
    const lz = TRAIL_START_LZ - cd.d;
    const cx = getTrailCenterX(lz);
    const fy = getTrailFloorY(lz);

    // Thin dark slack wire strung between left/right trees overhead
    const pts = [];
    for (let s = 0; s <= 12; s++) {
      const u = s / 12;
      const wx = cx - 2.2 + u * 4.4;
      const sag = Math.sin(u * Math.PI) * 0.34;
      pts.push(new THREE.Vector3(wx, fy + cd.height - sag, wz(lz)));
    }
    const wireLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat);
    root.add(wireLine);

    for (let li = 0; li < cd.items.length; li++) {
      const it = cd.items[li];
      const wx = cx - 2.2 + it.u * 4.4;
      const sag = Math.sin(it.u * Math.PI) * 0.34;
      const anchorY = fy + cd.height - sag;

      const pivot = new THREE.Group();
      pivot.position.set(wx, anchorY, wz(lz));

      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.22, 4), rustIronMat);
      cord.position.y = -0.11;
      const body = new THREE.Mesh(lanternBodyGeo, it.lit ? redLanternLitMat : redLanternOffMat);
      body.position.y = -0.39;
      const topCap = new THREE.Mesh(lanternCapGeo, rustIronMat);
      topCap.position.y = -0.21;
      const botCap = new THREE.Mesh(lanternCapGeo, rustIronMat);
      botCap.position.y = -0.57;
      const tassel = new THREE.Mesh(tasselGeo, tasselMat);
      tassel.position.y = -0.66;
      pivot.add(cord, body, topCap, botCap, tassel);

      if (it.lit) {
        const halo = new THREE.Sprite(redHaloMat);
        halo.position.set(0, -0.39, 0);
        halo.scale.set(1.15, 1.15, 1);
        pivot.add(halo);
        if (it.addLight) {
          const rLight = new THREE.PointLight('#b82418', 1.35, 8.2, 1.6);
          rLight.castShadow = false;
          rLight.position.set(0, -0.42, 0);
          pivot.add(rLight);
        }
      }
      root.add(pivot);
      redLanternPivots.push({ pivot, phase: ci * 2.1 + li * 1.4 });
    }
  }

  // --- 5. Three Taiwanese Concrete Utility Poles (電線桿) & Overhead Sagging Power Wires ---
  const poleTops = [];
  const poleDefs = [
    { d: 2.2,  side:  1, offset: 1.55 },
    { d: 20.4, side: -1, offset: 1.72 },
    { d: 38.6, side:  1, offset: 1.70 }
  ];
  for (const pd of poleDefs) {
    const lz = TRAIL_START_LZ - pd.d;
    const cx = getTrailCenterX(lz);
    const fy = getTrailFloorY(lz);
    const px = cx + pd.side * pd.offset;

    const poleG = new THREE.Group();
    poleG.position.set(px, fy, wz(lz));

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.145, 7.2, 8), poleConcreteMat);
    shaft.position.y = 3.1; // Sunk 0.5m into ground
    // Classic weathered yellow-black Taiwanese utility-pole warning band
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.132, 0.136, 0.72, 8), poleStripeMat);
    band.position.y = 1.15;
    // Steel crossarm & ceramic insulators
    const cross = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 0.09), rustIronMat);
    cross.position.y = 6.22;
    for (const ix of [-0.46, 0.0, 0.46]) {
      const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.09, 6), poleConcreteMat);
      ins.position.set(ix, 6.30, 0);
      poleG.add(ins);
    }
    poleG.add(shaft, band, cross);
    root.add(poleG);
    poleTops.push(new THREE.Vector3(px, fy + 6.32, wz(lz)));
  }

  // Twin sagging overhead black power cables connecting utility poles into the mountain mist
  for (let i = 0; i < poleTops.length - 1; i++) {
    const pA = poleTops[i];
    const pB = poleTops[i + 1];
    for (const dx of [-0.36, 0.36]) {
      const pts = [];
      for (let s = 0; s <= 16; s++) {
        const u = s / 16;
        const v = new THREE.Vector3().lerpVectors(pA, pB, u);
        v.x += dx;
        v.y -= Math.sin(u * Math.PI) * 0.95;
        pts.push(v);
      }
      root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
    }
  }

  // --- 6. Instanced Subtropical Forest Trees, Overhead Canopy, Bamboo Clumps & Ferns (Low Draw Calls!) ---
  const dummy = new THREE.Object3D();

  // 6A. Ancient Mossy Subtropical Tree Trunks (68 instances)
  const trunkCount = 68;
  const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.24, 9.2, 7), barkDarkMat, trunkCount);
  const canopyMatrices = [];
  let tIdx = 0;
  for (let i = 0; i < trunkCount; i++) {
    const d = 1.5 + (i / trunkCount) * 49.5 + (hash2(i, 1.3) - 0.5) * 1.4;
    const lz = TRAIL_START_LZ - d;
    const cx = getTrailCenterX(lz);
    const fy = getTrailFloorY(lz);
    const side = i % 2 === 0 ? -1 : 1;
    const clearingPad = d > 38.5 ? 1.15 : 0;
    // Denser, closer trunks in mid-to-upper forest (matching Reference Image 2's claustrophobic cedar corridor!)
    const midClose = d > 16.0 && d < 39.5 ? -0.25 : 0;
    const distOut = 2.05 + clearingPad + midClose + hash2(i, 3.7) * 4.4;
    const tx = cx + side * distOut;
    const groundY = side < 0 ? fy + (distOut - 1.3) * 0.45 : fy - (distOut - 1.3) * 0.16;
    const scaleH = 0.85 + hash2(i, 5.9) * 0.72;
    const scaleR = 0.72 + hash2(i, 7.2) * 0.88;

    dummy.position.set(tx, groundY + 3.4 * scaleH, wz(lz));
    dummy.rotation.set(
      (hash2(i, 8.1) - 0.5) * 0.10,
      hash2(i, 2.5) * Math.PI * 2,
      side * (-0.06 - hash2(i, 6.3) * 0.08) // Gently leans inward over the dark stone stairs!
    );
    dummy.scale.set(scaleR, scaleH, scaleR);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(tIdx++, dummy.matrix);

    // Add 2-3 lush overhanging canopy cards per trunk
    const cards = d > 16.0 && d < 41.0 ? 3 : 2;
    for (let c = 0; c < cards; c++) {
      const mObj = new THREE.Object3D();
      mObj.position.set(
        tx - side * (0.45 + c * 0.42),
        groundY + (4.2 + c * 0.95) * scaleH,
        wz(lz + (c - 1) * 0.55)
      );
      mObj.rotation.set(0.16 * (c - 1), (c * Math.PI) / 3 + i * 0.7, 0.10 * side);
      const cs = 1.15 + hash2(i + c * 17, 9.1) * 0.75;
      mObj.scale.set(cs, cs, cs);
      mObj.updateMatrix();
      canopyMatrices.push(mObj.matrix.clone());
    }
  }
  root.add(trunkInst);

  // 6B. Subtropical Canopy Leaf Cards (1 InstancedMesh)
  const canopyInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.8, 3.4), foliageCardMat, canopyMatrices.length);
  for (let i = 0; i < canopyMatrices.length; i++) {
    canopyInst.setMatrixAt(i, canopyMatrices[i]);
  }
  root.add(canopyInst);

  // 6C. Taiwanese Bamboo Clumps (竹叢, 1 InstancedMesh, 112 culms in 14 organic clumps!)
  const bambooCount = 112;
  const bambooInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.024, 0.036, 5.4, 5), bambooMat, bambooCount);
  let bIdx = 0;
  for (let clump = 0; clump < 14; clump++) {
    const d = 3.2 + clump * 3.15 + (hash2(clump, 4.1) - 0.5) * 1.1;
    const lz = TRAIL_START_LZ - d;
    const cx = getTrailCenterX(lz);
    const fy = getTrailFloorY(lz);
    const side = clump % 2 === 0 ? 1 : -1;
    const baseDist = d > 38.5 ? 2.65 : 1.72 + hash2(clump, 2.8) * 0.85;
    const bx = cx + side * baseDist;
    const by = side < 0 ? fy + 0.65 : fy - 0.25;

    for (let stalk = 0; stalk < 8; stalk++) {
      const a = (stalk / 8) * Math.PI * 2 + hash2(clump, stalk) * 0.5;
      const r = 0.14 + hash2(stalk, clump + 3) * 0.26;
      const sh = 0.78 + hash2(clump * 9 + stalk, 6.2) * 0.55;
      dummy.position.set(bx + Math.cos(a) * r, by + 2.2 * sh, wz(lz + Math.sin(a) * r));
      dummy.rotation.set(
        (hash2(stalk, clump + 7) - 0.5) * 0.22,
        a,
        side * (-0.14 - hash2(clump, stalk + 11) * 0.20) // Arches gracefully over the wet steps!
      );
      dummy.scale.set(1, sh, 1);
      dummy.updateMatrix();
      bambooInst.setMatrixAt(bIdx++, dummy.matrix);
    }
  }
  root.add(bambooInst);

  // 6D. Trailside Mossy Ferns & Weeds (1 InstancedMesh, 96 cards)
  const fernCount = 96;
  const fernInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.05, 0.78), foliageCardMat, fernCount);
  for (let i = 0; i < fernCount; i++) {
    const d = 0.8 + (i / fernCount) * 45.5;
    const lz = TRAIL_START_LZ - d;
    const cx = getTrailCenterX(lz);
    const fy = getTrailFloorY(lz);
    const side = i % 2 === 0 ? -1 : 1;
    const dist = d > 38.5 ? 2.05 : 1.18 + hash2(i, 3.1) * 0.36;
    const s = 0.65 + hash2(i, 8.7) * 0.65;
    dummy.position.set(cx + side * dist, fy + 0.32 * s, wz(lz));
    dummy.rotation.set(0.18, hash2(i, 5.4) * Math.PI * 2, 0);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    fernInst.setMatrixAt(i, dummy.matrix);
  }
  root.add(fernInst);

  // --- 7. Taiwanese Mountain Trail Caution Sign (Mid-Landing) & "望雲山步道" Trailhead Landmark ---
  // Mid-trail caution plaque (d = 20.6, right side of mid landing)
  const midLz = TRAIL_START_LZ - 20.6;
  const midCx = getTrailCenterX(midLz);
  const midSignG = new THREE.Group();
  midSignG.name = 'Act7_MidTrailCautionSign';
  midSignG.position.set(midCx + 1.14, 7.03, wz(midLz));
  midSignG.rotation.y = -0.34;
  const midPost = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 1.85, 6), rustIronMat);
  midPost.position.y = 0.92;
  const midBack = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.34, 0.032), rustIronMat);
  midBack.position.y = 1.66;
  const midFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.72, 0.30),
    new THREE.MeshStandardMaterial({
      map: createTrailSignTexture('望雲山步道', 'Wangyun Mountain Trail', '夜間霧濃・石階濕滑小心慢行', maxAniso, false),
      roughness: 0.68
    })
  );
  midFace.position.set(0, 1.66, 0.02);
  midSignG.add(midPost, midBack, midFace);
  root.add(midSignG);

  // Summit Trailhead Landmark Signboard ("望雲山步道 / Wangyun Mountain Trail") at d = 44.0 (lz = -54.3, Y = 11.08m)
  const summitSignLz = TRAIL_START_LZ - 44.2;
  const summitSignCx = getTrailCenterX(summitSignLz);
  const landmarkG = new THREE.Group();
  landmarkG.name = 'Act7_WangyunMountainLandmark';
  landmarkG.position.set(summitSignCx - 1.12, TRAIL_TOP_Y, wz(summitSignLz));
  landmarkG.rotation.y = 0.24;

  const timberMat = new THREE.MeshStandardMaterial({ color: '#2b2017', roughness: 0.92 });
  for (const px of [-0.62, 0.62]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 2.55, 0.11), timberMat);
    post.position.set(px, 1.24, 0);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.20, 0.24), stoneDarkMat);
    foot.position.set(px, 0.06, 0);
    landmarkG.add(post, foot);
  }
  const eavesRoof = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.10, 0.56), stoneDarkMat);
  eavesRoof.position.set(0, 2.52, 0);
  eavesRoof.rotation.x = 0.08;
  const boardBack = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.72, 0.06), timberMat);
  boardBack.position.set(0, 1.98, 0);
  const boardFace = new THREE.Mesh(
    new THREE.PlaneGeometry(1.28, 0.64),
    new THREE.MeshStandardMaterial({
      map: createTrailSignTexture('望雲山步道', 'Wangyun Mountain Trail', '登山口　海拔 418M', maxAniso, true),
      emissive: new THREE.Color('#241c12'),
      emissiveIntensity: 0.34,
      roughness: 0.62
    })
  );
  boardFace.position.set(0, 1.98, 0.034);
  landmarkG.add(eavesRoof, boardBack, boardFace);
  root.add(landmarkG);

  // --- 8. Low Ground Mountain Mist Sprites Along the Stone Steps & Clearing ---
  const trailMistSprites = [];
  for (let i = 0; i < 12; i++) {
    const d = 5.0 + i * 3.85;
    const lz = TRAIL_START_LZ - d;
    const cx = getTrailCenterX(lz);
    const fy = getTrailFloorY(lz);
    const op = i >= 9 ? 0.54 : 0.30 + (i / 12) * 0.16;
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: mistTex, transparent: true, opacity: op, depthWrite: false })
    );
    sp.position.set(cx + (i % 2 === 0 ? -0.45 : 0.45), fy + 1.15, wz(lz));
    sp.scale.set(6.2 + (i % 3) * 1.4, 2.6 + (i % 2) * 0.7, 1);
    root.add(sp);
    trailMistSprites.push({ sp, baseX: sp.position.x, phase: i * 1.1 });
  }

  // --- 9. Fluttering Taiwanese Joss Paper (金紙, 1 InstancedMesh — 42 Ambient + 8 Ending Sightline Sheets) ---
  const jossTex = createJossPaperTexture();
  const jossMat = new THREE.MeshStandardMaterial({
    map: jossTex,
    emissive: new THREE.Color('#6b5220'),
    emissiveIntensity: 0.24,
    roughness: 0.78,
    metalness: 0.08,
    side: THREE.DoubleSide
  });
  const JOSS_AMBIENT = 42;
  const JOSS_ENDING = 8;
  const JOSS_TOTAL = JOSS_AMBIENT + JOSS_ENDING;
  const jossInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.135, 0.175), jossMat, JOSS_TOTAL);
  jossInst.name = 'Act7_JossPaper_Instanced';
  jossInst.frustumCulled = false;
  root.add(jossInst);

  const jossData = [];
  for (let i = 0; i < JOSS_AMBIENT; i++) {
    // Spread across mid-trail (d = 17..39m) & trailhead clearing (d = 39..47.5m)
    const d = i < 28 ? 17.0 + hash2(i, 1.7) * 22.5 : 38.5 + hash2(i, 2.9) * 9.0;
    const lz = TRAIL_START_LZ - d;
    const cx = getTrailCenterX(lz);
    const fy = getTrailFloorY(lz);
    const upwind = i % 3 === 0; // ~33% eerily float AGAINST the wind (uphill & slightly upward!)
    jossData.push({
      isEnding: false,
      baseD: d,
      d,
      offsetX: (hash2(i, 4.1) - 0.5) * (d > 38.5 ? 3.8 : 2.3),
      yRel: 0.35 + hash2(i, 6.3) * 3.1,
      fallSpeed: upwind ? -(0.10 + hash2(i, 7.5) * 0.12) : (0.18 + hash2(i, 7.5) * 0.22),
      driftZ: upwind ? -(0.32 + hash2(i, 8.9) * 0.36) : (0.24 + hash2(i, 8.9) * 0.28),
      swayAmp: 0.35 + hash2(i, 3.3) * 0.45,
      swayFreq: 0.75 + hash2(i, 5.5) * 0.85,
      rotSpdX: (hash2(i, 9.1) - 0.5) * 2.4,
      rotSpdY: (hash2(i, 2.4) - 0.5) * 2.8,
      rotSpdZ: (hash2(i, 6.8) - 0.5) * 2.2,
      phase: hash2(i, 9.9) * Math.PI * 2,
      upwind,
      curX: cx,
      curY: fy + 1.5,
      curZ: wz(lz)
    });
  }
  for (let i = 0; i < JOSS_ENDING; i++) {
    jossData.push({
      isEnding: true,
      phase: i * 0.92 + 0.4,
      offsetX: (i / (JOSS_ENDING - 1) - 0.5) * 2.2,
      heightOffset: -0.15 + (i % 3) * 0.32,
      distAhead: 1.5 + (i % 4) * 0.55,
      rotSpdX: 1.4 + (i % 3) * 0.4,
      rotSpdY: 1.8 - (i % 2) * 0.6,
      rotSpdZ: 1.1 + (i % 4) * 0.3
    });
  }

  // Trailhead summit silhouette anchor coordinates (right behind the "望雲山步道" landmark in cold mist!)
  const summitSilLz = TRAIL_START_LZ - 46.0; // -56.30
  const summitSilPos = {
    x: getTrailCenterX(summitSilLz) + 0.32,
    y: TRAIL_TOP_Y,
    z: wz(summitSilLz),
    localZ: summitSilLz
  };

  function update(dt, totalTime, { playerX = 0, playerY = 1.5, playerZ = 0, silhouetteState = 'hidden', endingFade = 0 } = {}) {
    // 1. Subtle warm candle flicker on designated stone lanterns
    for (const lan of stoneLanterns) {
      if (lan.ptLight) {
        const flick = lan.flicker
          ? 0.78 + 0.22 * Math.sin(totalTime * 6.5 + lan.phase) * Math.sin(totalTime * 11.3 + lan.phase)
          : 0.93 + 0.07 * Math.sin(totalTime * 3.1 + lan.phase);
        lan.ptLight.intensity = lan.baseIntensity * flick;
      }
      if (lan.halo) {
        const sc = 1.38 + 0.10 * Math.sin(totalTime * 4.2 + lan.phase);
        lan.halo.scale.set(sc, sc, 1);
      }
    }

    // 2. Gentle night breeze sway on sparse hanging red lanterns
    for (const rl of redLanternPivots) {
      rl.pivot.rotation.z = Math.sin(totalTime * 1.15 + rl.phase) * 0.045;
      rl.pivot.rotation.x = Math.cos(totalTime * 0.85 + rl.phase) * 0.024;
    }

    // 3. Drifting mountain ground mist
    for (const m of trailMistSprites) {
      m.sp.position.x = m.baseX + Math.sin(totalTime * 0.22 + m.phase) * 0.65;
    }

    // 4. Fluttering Taiwanese joss paper (金紙 — natural tumble + occasional upwind eerie drift!)
    const showEndingFlurry = silhouetteState === 'vanishing' || silhouetteState === 'gone';
    for (let i = 0; i < JOSS_TOTAL; i++) {
      const p = jossData[i];
      if (!p.isEnding) {
        p.yRel -= p.fallSpeed * dt;
        p.d -= p.driftZ * dt; // upwind sheets drift uphill (increasing d -> -Z)
        if (p.yRel < 0.12) p.yRel = 3.45;
        if (p.yRel > 3.55) p.yRel = 0.25;
        if (p.d < 16.5 || p.d > 48.2) p.d = p.baseD;

        const lz = TRAIL_START_LZ - p.d;
        const cx = getTrailCenterX(lz);
        const fy = getTrailFloorY(lz);
        const swayX = Math.sin(totalTime * p.swayFreq + p.phase) * p.swayAmp;

        dummy.position.set(cx + p.offsetX + swayX, fy + p.yRel, wz(lz));
        dummy.rotation.set(
          totalTime * p.rotSpdX + p.phase,
          totalTime * p.rotSpdY + p.phase * 0.7,
          totalTime * p.rotSpdZ + Math.sin(totalTime * 2.1 + p.phase) * 0.5
        );
        dummy.scale.set(1, 1, 1);
      } else if (showEndingFlurry) {
        // Ending sightline flurry: joss paper slowly drifts across the player's view as silhouette vanishes!
        const driftX = p.offsetX + Math.sin(totalTime * 0.9 + p.phase) * 0.65 - (totalTime * 0.28 % 2.4) + 1.0;
        const driftY = playerY + p.heightOffset + Math.cos(totalTime * 0.75 + p.phase) * 0.22;
        const driftZ = playerZ - p.distAhead;
        dummy.position.set(playerX + driftX, driftY, driftZ);
        dummy.rotation.set(totalTime * p.rotSpdX, totalTime * p.rotSpdY, totalTime * p.rotSpdZ);
        const sc = Math.max(0.01, 1.15 * (1 - endingFade * 0.5));
        dummy.scale.set(sc, sc, sc);
      } else {
        // Park ending sheets invisibly scaled down until the finale triggers
        dummy.position.set(0, -50, wz(-55));
        dummy.scale.set(0.0001, 0.0001, 0.0001);
      }
      dummy.updateMatrix();
      jossInst.setMatrixAt(i, dummy.matrix);
    }
    jossInst.instanceMatrix.needsUpdate = true;
  }

  return {
    root,
    summitSilPos,
    jossCount: JOSS_TOTAL,
    stoneLanternCount: stoneLanterns.length,
    redLanternCount: redLanternPivots.length,
    update
  };
}
