import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  buildWangyunMountainTrail,
  clampAct7WalkPosition,
  getTrailCenterX,
  getTrailDepthFactor,
  getTrailFloorY,
  isOnMountainTrail,
  TRAIL_START_LZ
} from './wangyunTrail.js?v=v02p3b';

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

function fbmTileable(u, v, freqX, freqY, octaves = 4) {
  let sum = 0;
  let amp = 0.52;
  let fx = freqX;
  let fy = freqY;
  for (let o = 0; o < octaves; o++) {
    const ax = u * Math.PI * 2;
    const ay = v * Math.PI * 2;
    const n = smoothNoise2(
      Math.cos(ax) * fx * 0.65 + Math.sin(ay) * fy * 0.25 + 17.3 + o * 5.1,
      Math.sin(ax) * fx * 0.65 + Math.cos(ay) * fy * 0.65 + 31.7 + o * 7.3
    );
    sum += n * amp;
    fx *= 2.0;
    fy *= 2.0;
    amp *= 0.5;
  }
  return sum;
}

/**
 * 1. High-Realism Taiwanese Rural Concrete Platform Deck (Albedo + Bump + Localized Rain-Puddle Roughness).
 *    - Dielectric concrete (metalness ~0.02): damp matte aggregate (0.68-0.86) with crisp localized rain puddles (0.14-0.24),
 *      eliminating giant smeared white washout blobs!
 */
function createWetPlatformTextures(anisotropy) {
  const size = 512;
  const cAlb = document.createElement('canvas');
  const cRgh = document.createElement('canvas');
  const cBmp = document.createElement('canvas');
  cAlb.width = cRgh.width = cBmp.width = size;
  cAlb.height = cRgh.height = cBmp.height = size;
  const ctxA = cAlb.getContext('2d');
  const ctxR = cRgh.getContext('2d');
  const ctxB = cBmp.getContext('2d');

  const imgA = ctxA.createImageData(size, size);
  const imgR = ctxR.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);
  const dA = imgA.data;
  const dR = imgR.data;
  const dB = imgB.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    // Realistic slab expansion joints every ~1.8m along platform
    const slabY = y % 128;
    const jointY = slabY < 2 ? 0.45 : slabY === 2 ? 0.78 : 1.0;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const slabX = x % 256;
      const jointX = slabX < 2 ? 0.56 : 1.0;
      const joint = Math.min(jointY, jointX);

      // Fine troweled aggregate + broad weathering variation
      const broad = fbmTileable(u, v, 2.0, 2.5, 4);
      const puddleNoise = fbmTileable(u + 0.37, v + 0.19, 3.0, 4.0, 4);
      const fine = hash2(x * 0.87, y * 1.13);
      const micro = hash2(x * 2.31, y * 2.17);

      // Localized natural rain puddles with defined shoreline (only ~28% of deck is pooled water!)
      const puddleMask = clamp((puddleNoise - 0.56) * 7.5, 0, 1);
      // Damp moss tint near left shelter wall edge (u near 0)
      const edgeMoss = clamp((0.16 - u) * 5.0, 0, 1) * (0.5 + 0.5 * broad);

      // Base aged wet Taiwanese concrete tone (darker inside puddles & slab seams)
      const val = (64 + (broad - 0.5) * 20 + (fine - 0.5) * 14 + (micro - 0.5) * 6 - puddleMask * 24) * joint;
      const idx = (y * size + x) * 4;
      dA[idx] = clamp(Math.round(val * (0.95 - edgeMoss * 0.22)), 10, 255);
      dA[idx + 1] = clamp(Math.round(val * (1.01 + edgeMoss * 0.06)), 10, 255);
      dA[idx + 2] = clamp(Math.round(val * (0.97 - edgeMoss * 0.20)), 10, 255);
      dA[idx + 3] = 255;

      // Roughness: rough damp concrete (~0.74) with realistic glossy localized rain puddles (~0.16)
      const rgh = 0.76 + (fine - 0.5) * 0.12 - (broad - 0.5) * 0.12 - puddleMask * 0.58;
      const rc = clamp(Math.round(rgh * 255), 34, 224);
      dR[idx] = dR[idx + 1] = dR[idx + 2] = rc;
      dR[idx + 3] = 255;

      // Bump: concrete grit flattened inside water puddles + crisp slab joint grooves
      const bmp = (128 + (fine - 0.5) * 52 * (1 - puddleMask * 0.85) + (broad - 0.5) * 26) * joint;
      const bc = clamp(Math.round(bmp), 18, 240);
      dB[idx] = dB[idx + 1] = dB[idx + 2] = bc;
      dB[idx + 3] = 255;
    }
  }
  ctxA.putImageData(imgA, 0, 0);
  ctxR.putImageData(imgR, 0, 0);
  ctxB.putImageData(imgB, 0, 0);

  const cfgTex = (canvas, isColor) => {
    const t = new THREE.CanvasTexture(canvas);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1.5, 11.5);
    t.anisotropy = anisotropy;
    return t;
  };
  return {
    map: cfgTex(cAlb, true),
    roughnessMap: cfgTex(cRgh, false),
    bumpMap: cfgTex(cBmp, false)
  };
}

/**
 * 2. Aged Peeling Taiwanese Rural Concrete Station Wall (Albedo + Bump + Roughness)
 *    - Eliminates flat single-color walls: stucco plaster patches, damp mossy base rise, rain runoff streaks, hairline cracks!
 */
function createWeatheredConcreteWallTextures(anisotropy, repeatX = 2.5, repeatY = 1.2) {
  const size = 512;
  const cAlb = document.createElement('canvas');
  const cRgh = document.createElement('canvas');
  const cBmp = document.createElement('canvas');
  cAlb.width = cRgh.width = cBmp.width = size;
  cAlb.height = cRgh.height = cBmp.height = size;
  const ctxA = cAlb.getContext('2d');
  const ctxR = cRgh.getContext('2d');
  const ctxB = cBmp.getContext('2d');

  const imgA = ctxA.createImageData(size, size);
  const imgR = ctxR.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);
  const dA = imgA.data;
  const dR = imgR.data;
  const dB = imgB.data;

  for (let y = 0; y < size; y++) {
    const v = y / size; // 0 = top eaves, 1 = ground base
    const baseDamp = Math.pow(clamp((v - 0.58) / 0.42, 0, 1), 1.5);
    const eavesDrip = Math.pow(clamp((0.20 - v) / 0.20, 0, 1), 1.3);
    const formSeam = y % 128 < 2 ? 0.72 : 1.0;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const nBig = fbmTileable(u, v, 2.5, 2.5, 4);
      const nPeel = fbmTileable(u + 0.51, v + 0.23, 5.0, 5.0, 3);
      const streak = smoothNoise2(u * 26.0 + 3.1, v * 3.5 + 1.2);
      const grit = hash2(x * 1.17, y * 0.93);

      const peeled = nPeel > 0.64 ? 1.0 : 0.0;
      const moss = baseDamp * clamp((nBig - 0.36) * 2.4, 0, 1);
      const rainRunoff = (eavesDrip + (streak > 0.62 ? (streak - 0.62) * 1.4 : 0)) * 0.35;

      // Aged Taiwanese off-white/grey rural cement wall with peeled darker grey plaster patches
      let r = 104 + (nBig - 0.5) * 24 + (grit - 0.5) * 12;
      let g = 108 + (nBig - 0.5) * 24 + (grit - 0.5) * 12;
      let b = 101 + (nBig - 0.5) * 22 + (grit - 0.5) * 10;

      if (peeled > 0.5) {
        r -= 24;
        g -= 22;
        b -= 20;
      }
      // Damp moss near ground & brownish rain streaks from tin eaves
      r = r * (1 - moss * 0.48 - rainRunoff * 0.30) * formSeam;
      g = g * (1 - moss * 0.30 - rainRunoff * 0.28) * formSeam;
      b = b * (1 - moss * 0.52 - rainRunoff * 0.34) * formSeam;

      const idx = (y * size + x) * 4;
      dA[idx] = clamp(Math.round(r), 14, 240);
      dA[idx + 1] = clamp(Math.round(g), 16, 240);
      dA[idx + 2] = clamp(Math.round(b), 14, 240);
      dA[idx + 3] = 255;

      const rv = clamp(Math.round((0.88 - baseDamp * 0.22 - rainRunoff * 0.14 + peeled * 0.08) * 255), 80, 245);
      dR[idx] = dR[idx + 1] = dR[idx + 2] = rv;
      dR[idx + 3] = 255;

      const bv = clamp(Math.round((136 - peeled * 42 + (grit - 0.5) * 38) * formSeam), 18, 245);
      dB[idx] = dB[idx + 1] = dB[idx + 2] = bv;
      dB[idx + 3] = 255;
    }
  }
  ctxA.putImageData(imgA, 0, 0);
  ctxR.putImageData(imgR, 0, 0);
  ctxB.putImageData(imgB, 0, 0);

  const mk = (c, isColor) => {
    const t = new THREE.CanvasTexture(c);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.anisotropy = anisotropy;
    return t;
  };
  return { map: mk(cAlb, true), roughnessMap: mk(cRgh, false), bumpMap: mk(cBmp, false) };
}

/**
 * 3. Mottled Rusted Painted Steel PBR Texture (for H-beam columns, rafters, roof frames & signposts)
 */
function createRustedSteelTextures(anisotropy, baseHex = [76, 86, 88], rustAmt = 0.58) {
  const size = 256;
  const cAlb = document.createElement('canvas');
  const cRgh = document.createElement('canvas');
  const cBmp = document.createElement('canvas');
  cAlb.width = cRgh.width = cBmp.width = size;
  cAlb.height = cRgh.height = cBmp.height = size;
  const ctxA = cAlb.getContext('2d');
  const ctxR = cRgh.getContext('2d');
  const ctxB = cBmp.getContext('2d');

  const imgA = ctxA.createImageData(size, size);
  const imgR = ctxR.createImageData(size, size);
  const imgB = ctxB.createImageData(size, size);
  const dA = imgA.data;
  const dR = imgR.data;
  const dB = imgB.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = fbmTileable(u, v, 3.0, 4.0, 4);
      const grit = hash2(x * 1.3, y * 1.7);
      const rustMask = clamp((n - (1.0 - rustAmt)) * 3.8, 0, 1);

      const pr = baseHex[0] + (grit - 0.5) * 14;
      const pg = baseHex[1] + (grit - 0.5) * 14;
      const pb = baseHex[2] + (grit - 0.5) * 14;

      // Oxidized burnt sienna / dark iron rust patches
      const rr = 96 + (grit - 0.5) * 28;
      const rg = 50 + (grit - 0.5) * 18;
      const rb = 28 + (grit - 0.5) * 10;

      const idx = (y * size + x) * 4;
      dA[idx] = clamp(Math.round(pr * (1 - rustMask) + rr * rustMask), 14, 230);
      dA[idx + 1] = clamp(Math.round(pg * (1 - rustMask) + rg * rustMask), 14, 230);
      dA[idx + 2] = clamp(Math.round(pb * (1 - rustMask) + rb * rustMask), 12, 230);
      dA[idx + 3] = 255;

      // Paint is damp semi-glossy (0.42), pitted rust is rough (0.88)
      const rv = clamp(Math.round((0.44 + rustMask * 0.44 + (grit - 0.5) * 0.08) * 255), 60, 245);
      dR[idx] = dR[idx + 1] = dR[idx + 2] = rv;
      dR[idx + 3] = 255;

      const bv = clamp(Math.round(128 + rustMask * 44 + (grit - 0.5) * 34), 20, 245);
      dB[idx] = dB[idx + 1] = dB[idx + 2] = bv;
      dB[idx + 3] = 255;
    }
  }
  ctxA.putImageData(imgA, 0, 0);
  ctxR.putImageData(imgR, 0, 0);
  ctxB.putImageData(imgB, 0, 0);

  const mk = (c, isColor) => {
    const t = new THREE.CanvasTexture(c);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 2);
    t.anisotropy = anisotropy;
    return t;
  };
  return { map: mk(cAlb, true), roughnessMap: mk(cRgh, false), bumpMap: mk(cBmp, false) };
}

/**
 * 4. Corrugated Rusted Tin Shelter Roof (Albedo + Corrugation Bump + Roughness)
 */
function createCorrugatedRustTextures(anisotropy) {
  const size = 512;
  const cAlb = document.createElement('canvas');
  const cBmp = document.createElement('canvas');
  const cRgh = document.createElement('canvas');
  cAlb.width = cBmp.width = cRgh.width = size;
  cAlb.height = cBmp.height = cRgh.height = size;
  const ctxA = cAlb.getContext('2d');
  const ctxB = cBmp.getContext('2d');
  const ctxR = cRgh.getContext('2d');

  ctxA.fillStyle = '#4c5250';
  ctxA.fillRect(0, 0, size, size);
  ctxR.fillStyle = '#787878';
  ctxR.fillRect(0, 0, size, size);

  // Corrugated tin ribs + bump profile
  for (let x = 0; x < size; x += 16) {
    const gA = ctxA.createLinearGradient(x, 0, x + 16, 0);
    gA.addColorStop(0, '#2a2f2e');
    gA.addColorStop(0.5, '#68706d');
    gA.addColorStop(1, '#252a29');
    ctxA.fillStyle = gA;
    ctxA.fillRect(x, 0, 16, size);

    const gB = ctxB.createLinearGradient(x, 0, x + 16, 0);
    gB.addColorStop(0, '#202020');
    gB.addColorStop(0.5, '#e8e8e8');
    gB.addColorStop(1, '#202020');
    ctxB.fillStyle = gB;
    ctxB.fillRect(x, 0, 16, size);
  }
  // Horizontal sheet overlap seams
  ctxA.fillStyle = 'rgba(14,16,16,0.55)';
  ctxA.fillRect(0, 252, size, 6);

  // Authentic rust streaks & damp stains running along corrugated channels
  for (let i = 0; i < 110; i++) {
    const rx = hash2(i, 4.1) * size;
    const ry = hash2(i, 8.3) * size;
    const rw = 10 + hash2(i, 2.9) * 34;
    const rh = 36 + hash2(i, 6.2) * 160;
    ctxA.fillStyle = `rgba(${96 + Math.floor(hash2(i, 9.1) * 42)},${50 + Math.floor(hash2(i, 3.3) * 22)},26,0.38)`;
    ctxA.fillRect(rx, ry, rw, rh);
    ctxR.fillStyle = 'rgba(218,218,218,0.45)';
    ctxR.fillRect(rx, ry, rw, rh);
  }

  const mk = (c, isColor) => {
    const t = new THREE.CanvasTexture(c);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2.5, 9.5);
    t.anisotropy = anisotropy;
    return t;
  };
  return { map: mk(cAlb, true), bumpMap: mk(cBmp, false), roughnessMap: mk(cRgh, false) };
}

/**
 * 5. Weathered Crushed-Stone Railway Ballast Texture
 */
function createBallastTexture(anisotropy) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1b1d1d';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2400; i++) {
    const x = hash2(i, 1.4) * size;
    const y = hash2(i, 5.9) * size;
    const v = 22 + Math.floor(hash2(i, 9.2) * 34);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 2})`;
    ctx.fillRect(x, y, 2 + hash2(i, 3.1) * 3, 2 + hash2(i, 7.3) * 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 28);
  tex.anisotropy = anisotropy;
  return tex;
}

function createTactileYellowTexture(anisotropy) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#8b7426';
  ctx.fillRect(0, 0, 256, 512);

  // Classic Taiwanese dotted tactile tiles + weathered grime
  for (let y = 16; y < 512; y += 32) {
    for (let x = 16; x < 256; x += 32) {
      ctx.fillStyle = 'rgba(186,158,58,0.75)';
      ctx.beginPath();
      ctx.arc(x, y, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(34,28,12,0.58)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = 'rgba(20,18,12,0.22)';
    ctx.fillRect(hash2(i, 1.1) * 256, hash2(i, 2.7) * 512, 30, 18);
  }
  ctx.strokeStyle = 'rgba(18,16,10,0.65)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 508);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 38);
  tex.anisotropy = anisotropy;
  return tex;
}

function createWangyunBoardTexture(anisotropy) {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 448;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#b4b8b0';
  ctx.fillRect(0, 0, 768, 448);

  // Classic TRA dark navy band
  ctx.fillStyle = '#12263e';
  ctx.fillRect(0, 326, 768, 56);

  // Authentic chipped rust stains hugging outer edges & screw holes
  for (let i = 0; i < 130; i++) {
    const edge = i % 4;
    let rx = hash2(i, 1.7) * 768;
    let ry = hash2(i, 3.9) * 448;
    if (edge === 0) rx = hash2(i, 5.1) * 85;
    else if (edge === 1) rx = 683 + hash2(i, 5.1) * 85;
    else if (edge === 2) ry = hash2(i, 6.3) * 62;
    else ry = 374 + hash2(i, 6.3) * 74;
    const rad = 10 + hash2(i, 9.4) * 34;
    const g = ctx.createRadialGradient(rx, ry, 2, rx, ry, rad);
    g.addColorStop(0, 'rgba(84,43,20,0.74)');
    g.addColorStop(0.55, 'rgba(72,40,22,0.34)');
    g.addColorStop(1, 'rgba(72,40,22,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(rx, ry, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 48; i++) {
    ctx.fillStyle = 'rgba(48,40,30,0.16)';
    ctx.fillRect(hash2(i, 12.1) * 768, 0, 3 + hash2(i, 4.4) * 4, 180 + hash2(i, 7.2) * 260);
  }

  ctx.fillStyle = '#15191c';
  ctx.textAlign = 'center';
  ctx.font = 'bold 148px "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif';
  ctx.fillText('望 雲 站', 384, 206);

  ctx.fillStyle = '#1c2226';
  ctx.font = '600 54px system-ui, -apple-system, sans-serif';
  ctx.fillText('Wangyun Station', 384, 290);

  ctx.strokeStyle = '#38281d';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 758, 438);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function createHikingTrailSignTexture(anisotropy) {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 240;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#4c3322';
  ctx.fillRect(0, 0, 640, 240);
  ctx.strokeStyle = '#b4a590';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 620, 220);

  for (let i = 0; i < 55; i++) {
    ctx.fillStyle = 'rgba(20,16,12,0.20)';
    ctx.fillRect(hash2(i, 2.2) * 640, hash2(i, 4.8) * 240, 24, 48);
  }

  // Hiker pictogram
  ctx.fillStyle = '#e4ded0';
  ctx.strokeStyle = '#e4ded0';
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(92, 76, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(62, 95, 16, 36);
  ctx.beginPath();
  ctx.moveTo(92, 95);
  ctx.lineTo(86, 140);
  ctx.lineTo(68, 184);
  ctx.moveTo(86, 140);
  ctx.lineTo(106, 184);
  ctx.moveTo(90, 106);
  ctx.lineTo(116, 128);
  ctx.moveTo(118, 114);
  ctx.lineTo(126, 184);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = 'bold 68px "PingFang TC", "Noto Sans TC", sans-serif';
  ctx.fillText('登山步道', 330, 118);
  ctx.font = '600 34px system-ui, sans-serif';
  ctx.fillStyle = '#cfc8ba';
  ctx.fillText('Hiking Trail', 330, 174);

  // Upward forward arrow ↑
  ctx.strokeStyle = '#e4ded0';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(552, 176);
  ctx.lineTo(552, 72);
  ctx.moveTo(520, 106);
  ctx.lineTo(552, 68);
  ctx.lineTo(584, 106);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

/**
 * 6. Organic Alpha-Tested Mountain Foliage Branch Card Texture (replaces ugly cones/spheres!)
 */
function createFoliageBranchTexture() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // Subtle dark wooden branches
  ctx.strokeStyle = '#181a16';
  ctx.lineCap = 'round';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(256, 495);
  ctx.quadraticCurveTo(246, 320, 260, 115);
  ctx.moveTo(252, 360);
  ctx.quadraticCurveTo(160, 310, 88, 225);
  ctx.moveTo(256, 300);
  ctx.quadraticCurveTo(350, 260, 425, 195);
  ctx.moveTo(258, 210);
  ctx.quadraticCurveTo(180, 155, 118, 100);
  ctx.stroke();

  // Hundreds of organic layered Taiwanese mountain leaves (subtropical broadleaf silhouette)
  for (let i = 0; i < 290; i++) {
    const a = hash2(i, 1.3) * Math.PI * 2;
    const rad = Math.pow(hash2(i, 2.7), 0.62) * 195;
    const lx = 256 + Math.cos(a) * rad * 1.05;
    const ly = 235 + Math.sin(a) * rad * 0.92;
    if (ly > 445) continue;
    const len = 16 + hash2(i, 4.9) * 28;
    const wid = 6 + hash2(i, 6.1) * 10;
    const rot = a + (hash2(i, 8.3) - 0.5) * 1.4;
    const shade = 14 + Math.floor(hash2(i, 9.7) * 26);

    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${shade},${shade + 11},${shade + 5})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, len, wid, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 7. Soft Radial Glow / Mist Sprite Texture (for fluorescent halos, far pole lamps, red signal, and ground mist)
 */
function createSoftGlowTexture(innerRgba, midRgba, outerRgba) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 4, 128, 128, 124);
  g.addColorStop(0, innerRgba);
  g.addColorStop(0.32, midRgba);
  g.addColorStop(1, outerRgba);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 8. Multi-Layer Jagged Mountain Ridge Horizon Texture (alpha-masked treeline silhouettes!)
 */
function createMountainRidgeTexture(seedOffset, colorHex, baseHeightFrac = 0.42) {
  const w = 1024;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = colorHex;
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 6) {
    const u = x / w;
    const hill =
      Math.sin(u * Math.PI * 3.0 + seedOffset) * 0.18 +
      Math.sin(u * Math.PI * 7.0 + seedOffset * 2.1) * 0.08 +
      Math.cos(u * Math.PI * 13.0 + seedOffset * 0.7) * 0.04;
    // Fine serrated pine/broadleaf treeline canopy bumps
    const trees = (hash2(x * 0.15 + seedOffset, 4.2) - 0.5) * 0.055;
    const py = h * (1.0 - clamp(baseHeightFrac + hill + trees, 0.12, 0.90));
    ctx.lineTo(x, py);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMoonCloudTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);

  // Soft night cloud wisps around moon
  for (let i = 0; i < 18; i++) {
    const cx = 120 + hash2(i, 1.2) * 280;
    const cy = 165 + hash2(i, 3.8) * 190;
    const rx = 55 + hash2(i, 5.4) * 95;
    const ry = 18 + hash2(i, 7.1) * 28;
    const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    cg.addColorStop(0, 'rgba(130,152,150,0.16)');
    cg.addColorStop(1, 'rgba(12,18,20,0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, -0.18, 0, Math.PI * 2);
    ctx.fill();
  }

  // Atmospheric moon halo
  const halo = ctx.createRadialGradient(256, 256, 16, 256, 256, 210);
  halo.addColorStop(0, 'rgba(225,240,235,0.84)');
  halo.addColorStop(0.14, 'rgba(176,204,200,0.36)');
  halo.addColorStop(0.42, 'rgba(84,110,112,0.11)');
  halo.addColorStop(1, 'rgba(10,16,18,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 512, 512);

  ctx.fillStyle = '#e2ede7';
  ctx.beginPath();
  ctx.arc(256, 256, 28, 0, Math.PI * 2);
  ctx.fill();

  // Wispy cloud sliver crossing lower moon
  const cloud = ctx.createLinearGradient(185, 252, 325, 278);
  cloud.addColorStop(0, 'rgba(12,18,20,0)');
  cloud.addColorStop(0.5, 'rgba(12,18,20,0.48)');
  cloud.addColorStop(1, 'rgba(12,18,20,0)');
  ctx.fillStyle = cloud;
  ctx.fillRect(175, 256, 162, 18);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFadedTimetableTexture(anisotropy) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#9e9b8f';
  ctx.fillRect(0, 0, 256, 320);
  ctx.fillStyle = '#1b314a';
  ctx.fillRect(12, 14, 232, 42);
  ctx.fillStyle = '#d8d5c9';
  ctx.font = 'bold 22px "PingFang TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('望雲站 時刻表', 128, 43);
  ctx.fillStyle = '#333638';
  for (let y = 76; y < 292; y += 22) {
    ctx.fillRect(20, y, 216, 2);
    ctx.fillRect(26, y + 6, 62, 7);
    ctx.fillRect(108, y + 6, 48, 7);
    ctx.fillRect(174, y + 6, 52, 7);
  }
  ctx.fillStyle = 'rgba(72,48,26,0.28)';
  ctx.fillRect(0, 210, 256, 110);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

/**
 * Helper: Builds a realistic structural steel H-beam column with base plate, concrete footing & optional diagonal knee-brace!
 */
function buildHBeamColumn(height, rustSteelMat, concreteFootingMat, { withBrace = false, braceDirX = -1 } = {}) {
  const g = new THREE.Group();
  const web = new THREE.Mesh(new THREE.BoxGeometry(0.036, height, 0.13), rustSteelMat);
  web.position.y = height * 0.5;
  const flFront = new THREE.Mesh(new THREE.BoxGeometry(0.135, height, 0.024), rustSteelMat);
  flFront.position.set(0, height * 0.5, 0.064);
  const flBack = new THREE.Mesh(new THREE.BoxGeometry(0.135, height, 0.024), rustSteelMat);
  flBack.position.set(0, height * 0.5, -0.064);
  // Concrete plinth footing + bolted steel base plate
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.24), concreteFootingMat);
  plinth.position.y = 0.07;
  const basePlate = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.022, 0.20), rustSteelMat);
  basePlate.position.y = 0.15;
  g.add(web, flFront, flBack, plinth, basePlate);

  if (withBrace) {
    const brace = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.055, 0.055), rustSteelMat);
    brace.position.set(braceDirX * 0.22, height - 0.28, 0);
    brace.rotation.z = braceDirX * -0.78;
    g.add(brace);
  }
  return g;
}

/**
 * Builds Act 7's realistic, architecturally grounded Taiwanese rural night station: "望雲站 (Wangyun Station)".
 * - Preserves player FOV (56) and eye height (1.51m) while fixing all 3D scale, structure, PBR materials, and night depth!
 * - Strictly uses relative web paths (`./assets/props/empty_yellow_raincoat.glb`) and laptop-friendly 60 FPS budgets.
 */
export async function loadAct7WangyunStation(scene, renderer, gameplayConfig, loadCtx = null) {
  const loader = new GLTFLoader();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const a7 = gameplayConfig?.acts?.act7 || {};
  const originZ = a7.originZ ?? -420.0;
  const wz = (lz) => originZ + lz;

  const root = new THREE.Group();
  root.name = 'Act7_WangyunStation_Group';
  root.visible = false;
  scene.add(root);

  // --- Shared Physically-Based Weathered Station Materials ---
  const wetTex = createWetPlatformTextures(maxAniso);
  const platformMat = new THREE.MeshStandardMaterial({
    map: wetTex.map,
    roughnessMap: wetTex.roughnessMap,
    bumpMap: wetTex.bumpMap,
    bumpScale: 0.012,
    roughness: 1.0,
    metalness: 0.02, // Dielectric concrete — crisp localized rain-puddle glints, zero metallic smears!
    envMapIntensity: 0.78
  });

  const wallTex = createWeatheredConcreteWallTextures(maxAniso, 3.2, 1.15);
  const stationWallMat = new THREE.MeshStandardMaterial({
    map: wallTex.map,
    roughnessMap: wallTex.roughnessMap,
    bumpMap: wallTex.bumpMap,
    bumpScale: 0.018,
    roughness: 1.0,
    metalness: 0.02
  });

  const retainingTex = createWeatheredConcreteWallTextures(maxAniso, 2.2, 1.6);
  const retainingWallMat = new THREE.MeshStandardMaterial({
    color: '#88948a',
    map: retainingTex.map,
    roughnessMap: retainingTex.roughnessMap,
    bumpMap: retainingTex.bumpMap,
    bumpScale: 0.024,
    roughness: 1.0,
    metalness: 0.02
  });

  const concreteTrimMat = new THREE.MeshStandardMaterial({
    color: '#58615d',
    map: retainingTex.map,
    roughness: 0.90,
    metalness: 0.02
  });

  const steelTex = createRustedSteelTextures(maxAniso, [74, 84, 86], 0.56);
  const rustSteelMat = new THREE.MeshStandardMaterial({
    map: steelTex.map,
    roughnessMap: steelTex.roughnessMap,
    bumpMap: steelTex.bumpMap,
    bumpScale: 0.014,
    roughness: 1.0,
    metalness: 0.52,
    envMapIntensity: 0.95
  });

  const benchTex = createRustedSteelTextures(maxAniso, [66, 98, 120], 0.44);
  const rustedBlueBenchMat = new THREE.MeshStandardMaterial({
    map: benchTex.map,
    roughnessMap: benchTex.roughnessMap,
    bumpMap: benchTex.bumpMap,
    bumpScale: 0.010,
    roughness: 1.0,
    metalness: 0.24,
    envMapIntensity: 0.85
  });

  const tinTex = createCorrugatedRustTextures(maxAniso);
  const tinRoofMat = new THREE.MeshStandardMaterial({
    map: tinTex.map,
    bumpMap: tinTex.bumpMap,
    bumpScale: 0.028,
    roughnessMap: tinTex.roughnessMap,
    roughness: 1.0,
    metalness: 0.58,
    side: THREE.DoubleSide
  });

  const tactileMat = new THREE.MeshStandardMaterial({
    map: createTactileYellowTexture(maxAniso),
    roughness: 0.48,
    metalness: 0.04,
    envMapIntensity: 0.85
  });

  const darkWindowGlassMat = new THREE.MeshStandardMaterial({
    color: '#0b1416',
    roughness: 0.08,
    metalness: 0.55,
    envMapIntensity: 1.15
  });
  const darkRoomMat = new THREE.MeshBasicMaterial({ color: '#050809' });

  const ballastMat = new THREE.MeshStandardMaterial({
    map: createBallastTexture(maxAniso),
    roughness: 0.96,
    metalness: 0.02
  });
  const railMat = new THREE.MeshStandardMaterial({ color: '#707678', roughness: 0.28, metalness: 0.86, envMapIntensity: 1.25 });
  const tieMat = new THREE.MeshStandardMaterial({ color: '#33312d', roughness: 0.92, metalness: 0.04 });

  const foliageCardTex = createFoliageBranchTexture();
  const foliageCardMat = new THREE.MeshStandardMaterial({
    map: foliageCardTex,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.92,
    metalness: 0.02
  });
  const barkMat = new THREE.MeshStandardMaterial({ color: '#1b1d19', roughness: 0.96 });
  const hillsideMat = new THREE.MeshStandardMaterial({
    color: '#19231b',
    map: retainingTex.map,
    roughness: 0.96,
    metalness: 0.0
  });

  const lampTubeMat = new THREE.MeshBasicMaterial({ color: '#d8fff0' });
  const lampGlowTex = createSoftGlowTexture('rgba(205,255,235,0.44)', 'rgba(155,230,205,0.16)', 'rgba(40,90,78,0)');
  const lampHaloMat = new THREE.SpriteMaterial({
    map: lampGlowTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const redGlowTex = createSoftGlowTexture('rgba(255,55,35,0.85)', 'rgba(220,24,18,0.28)', 'rgba(120,10,8,0)');
  const mistTex = createSoftGlowTexture('rgba(130,165,160,0.18)', 'rgba(84,116,114,0.08)', 'rgba(10,18,18,0)');

  // --- 1. Realistic Wide Taiwanese Concrete Platform Deck, Edge Coping & Tactile Strip ---
  const platformDeck = new THREE.Mesh(new THREE.BoxGeometry(4.32, 1.08, 44.0), platformMat);
  platformDeck.name = 'Act7_WetPlatform_Deck';
  platformDeck.position.set(-0.54, -0.54, wz(-6.0)); // X: -2.70 to +1.62, Z: -28 to +16!
  platformDeck.receiveShadow = true;
  root.add(platformDeck);

  // Platform vertical track-side concrete apron wall with weathered coping lip
  const copingCurb = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 44.0), concreteTrimMat);
  copingCurb.position.set(1.50, -0.015, wz(-6.0));
  root.add(copingCurb);

  // Weathered Taiwanese yellow dotted tactile strip (0.36m wide at X = +1.18)
  const tactileStrip = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 43.2), tactileMat);
  tactileStrip.name = 'Act7_YellowTactileStrip';
  tactileStrip.rotation.x = -Math.PI / 2;
  tactileStrip.position.set(1.18, 0.006, wz(-6.0));
  root.add(tactileStrip);

  // --- 2. Grounded Old Taiwanese Rural Station Building (Left Side, Z: +1.8 -> +14.8) ---
  const bldgGroup = new THREE.Group();
  bldgGroup.name = 'Act7_StationBuilding';
  root.add(bldgGroup);

  const bldgBody = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.55, 13.0), stationWallMat);
  bldgBody.position.set(-4.26, 1.775, wz(8.3)); // Front platform facade cleanly at X = -2.66!
  bldgGroup.add(bldgBody);

  // Mossy damp concrete base plinth & upper eaves cornice beam
  const bldgPlinth = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.42, 13.04), concreteTrimMat);
  bldgPlinth.position.set(-2.65, 0.21, wz(8.3));
  const bldgCornice = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, 13.08), concreteTrimMat);
  bldgCornice.position.set(-2.64, 3.44, wz(8.3));
  bldgGroup.add(bldgPlinth, bldgCornice);

  // Two authentic deeply recessed multi-pane rural station windows with sills, lintels & 3x2 mullions (ZERO Z-fighting!)
  for (const winZ of [9.6, 5.1]) {
    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 2.28), concreteTrimMat);
    sill.position.set(-2.62, 1.12, wz(winZ));
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 2.30), concreteTrimMat);
    lintel.position.set(-2.63, 2.58, wz(winZ));
    // Dark recessed interior plane well behind glass + hollow 4-bar rusted iron perimeter frame
    const backVoid = new THREE.Mesh(new THREE.PlaneGeometry(2.06, 1.32), darkRoomMat);
    backVoid.position.set(-2.635, 1.85, wz(winZ));
    backVoid.rotation.y = Math.PI / 2;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(2.06, 1.32), darkWindowGlassMat);
    glass.position.set(-2.605, 1.85, wz(winZ));
    glass.rotation.y = Math.PI / 2;

    // 4-sided perimeter iron frame (no solid center box behind glass!)
    const fTop = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 2.18), rustSteelMat);
    fTop.position.set(-2.61, 2.51, wz(winZ));
    const fBot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 2.18), rustSteelMat);
    fBot.position.set(-2.61, 1.19, wz(winZ));
    const fLeft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.38, 0.06), rustSteelMat);
    fLeft.position.set(-2.61, 1.85, wz(winZ - 1.06));
    const fRight = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.38, 0.06), rustSteelMat);
    fRight.position.set(-2.61, 1.85, wz(winZ + 1.06));
    bldgGroup.add(sill, lintel, backVoid, glass, fTop, fBot, fLeft, fRight);

    // 3x2 slim weathered steel window mullions sitting cleanly proud of glass
    for (const mz of [-0.66, 0.0, 0.66]) {
      const mV = new THREE.Mesh(new THREE.BoxGeometry(0.036, 1.32, 0.036), rustSteelMat);
      mV.position.set(-2.584, 1.85, wz(winZ + mz));
      bldgGroup.add(mV);
    }
    const mH = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.04, 2.08), rustSteelMat);
    mH.position.set(-2.584, 1.88, wz(winZ));
    bldgGroup.add(mH);
  }

  // Old closed rustic station office door (localZ = +12.4)
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.10, 2.16, 1.04), rustSteelMat);
  doorFrame.position.set(-2.64, 1.08, wz(12.4));
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.06, 0.92), rustedBlueBenchMat);
  doorPanel.position.set(-2.62, 1.05, wz(12.4));
  const doorGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.72), darkWindowGlassMat);
  doorGlass.position.set(-2.585, 1.54, wz(12.4));
  doorGlass.rotation.y = Math.PI / 2;
  bldgGroup.add(doorFrame, doorPanel, doorGlass);

  // Small faded TRA timetable frame mounted on concrete facade between windows
  const ttFrame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.76, 0.62), rustSteelMat);
  ttFrame.position.set(-2.63, 1.68, wz(7.2));
  const ttFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.54, 0.68),
    new THREE.MeshStandardMaterial({ map: createFadedTimetableTexture(maxAniso), roughness: 0.72 })
  );
  ttFace.position.set(-2.598, 1.68, wz(7.2));
  ttFace.rotation.y = Math.PI / 2;
  bldgGroup.add(ttFrame, ttFace);

  // Rusted rainwater downspout running cleanly down the building's far corner (localZ = +1.96)
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 3.45, 8), rustSteelMat);
  pipe.position.set(-2.59, 1.72, wz(1.96));
  bldgGroup.add(pipe);

  // --- 3. Proportional, Unobtrusive "望雲站 / Wangyun Station" Signboard (Left Edge) ---
  const signGroup = new THREE.Group();
  signGroup.name = 'Act7_WangyunSignboard';
  // Compact human-scale proportion (0.98m x 0.58m), strictly parallel to station wall, windows & eaves!
  signGroup.position.set(-2.38, 0, wz(8.25));
  signGroup.rotation.y = Math.PI / 2;
  root.add(signGroup);

  const boardTex = createWangyunBoardTexture(maxAniso);
  const boardBack = new THREE.Mesh(new THREE.BoxGeometry(1.00, 0.60, 0.038), rustSteelMat);
  boardBack.position.set(0, 1.90, 0);
  const boardFront = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.55),
    new THREE.MeshStandardMaterial({
      map: boardTex,
      emissive: new THREE.Color('#162420'),
      emissiveIntensity: 0.24,
      roughness: 0.54,
      metalness: 0.14
    })
  );
  boardFront.position.set(0, 1.90, 0.022);
  // Subtle top & bottom iron flange trim + twin slender grounded posts
  const rimT = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.025, 0.05), rustSteelMat);
  rimT.position.set(0, 2.20, 0);
  const rimB = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.025, 0.05), rustSteelMat);
  rimB.position.set(0, 1.60, 0);
  for (const px of [-0.34, 0.34]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.062, 2.18, 0.062), rustSteelMat);
    post.position.set(px, 1.09, -0.022);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.08, 0.13), concreteTrimMat);
    foot.position.set(px, 0.04, -0.022);
    signGroup.add(post, foot);
  }
  signGroup.add(boardBack, boardFront, rimT, rimB);

  // --- 4. Contoured Rusted Blue 3-Seat Taiwanese Waiting Bench (Under Station Window) ---
  const benchGroup = new THREE.Group();
  benchGroup.name = 'Act7_WaitingBench';
  benchGroup.position.set(-2.30, 0, wz(5.1));
  root.add(benchGroup);

  // Horizontal steel support beam + 3 tubular legs
  const benchRail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1.62), rustSteelMat);
  benchRail.position.set(0.04, 0.38, 0);
  benchGroup.add(benchRail);
  for (const bz of [-0.64, 0.64]) {
    const legF = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.045, 0.055), rustSteelMat);
    legF.position.set(0.08, 0.025, bz);
    const legU = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.40, 0.055), rustSteelMat);
    legU.position.set(0.04, 0.20, bz);
    benchGroup.add(legF, legU);
  }
  // 3 separate contoured faded-blue seats with curved backrests & rolled front lip
  for (const sz of [-0.54, 0.0, 0.54]) {
    const pan = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.042, 0.48), rustedBlueBenchMat);
    pan.position.set(0.11, 0.44, sz);
    pan.rotation.z = -0.04;
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.065, 0.48), rustedBlueBenchMat);
    lip.position.set(0.31, 0.41, sz);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.48, 0.48), rustedBlueBenchMat);
    back.position.set(-0.11, 0.69, sz);
    back.rotation.z = 0.16;
    benchGroup.add(pan, lip, back);
  }

  // --- 5. Authentic Structural Steel-Frame & Corrugated Tin Shelter (Z: -7.6 -> +13.2) ---
  const shelterGroup = new THREE.Group();
  shelterGroup.name = 'Act7_CorrugatedShelter';
  root.add(shelterGroup);

  // Sloped corrugated tin roof deck (X: -2.75 wall -> +0.58 eaves; slight downward rain slope toward tracks)
  const roofWidth = 3.45;
  const roofLen = 20.8;
  const roofSlope = -0.105;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(roofWidth, 0.055, roofLen), tinRoofMat);
  roof.position.set(-1.12, 3.36, wz(2.8));
  roof.rotation.z = roofSlope;
  shelterGroup.add(roof);

  // Rusted sheet-metal eaves fascia & rain gutter along track-side drip line (X = +0.58)
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, roofLen + 0.08), rustSteelMat);
  fascia.position.set(0.58, 3.16, wz(2.8));
  const gutter = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, roofLen + 0.08), rustSteelMat);
  gutter.position.set(0.64, 3.12, wz(2.8));
  shelterGroup.add(fascia, gutter);

  // 4 Longitudinal steel C-channel purlins running continuously beneath the corrugated roof
  for (const px of [-2.35, -1.50, -0.65, 0.20]) {
    const py = 3.36 + (px - -1.12) * Math.tan(roofSlope) - 0.07;
    const purlin = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.09, roofLen), rustSteelMat);
    purlin.position.set(px, py, wz(2.8));
    shelterGroup.add(purlin);
  }

  // 5 Structural Steel Bays (Rafters + H-beam Columns at X = -0.95 leaving wide sweeping 2.15m walkway!)
  const bayZs = [11.4, 6.6, 1.8, -2.8, -7.2];
  for (const cz of bayZs) {
    // Sloped steel roof rafter spanning from station wall/inner column to outer eaves
    const rafter = new THREE.Mesh(new THREE.BoxGeometry(3.38, 0.13, 0.09), rustSteelMat);
    rafter.position.set(-1.12, 3.24, wz(cz));
    rafter.rotation.z = roofSlope;
    shelterGroup.add(rafter);

    // Outer H-beam column at X = -0.95 (with concrete plinth footing & diagonal knee-brace!)
    const colH = 3.21;
    const colOuter = buildHBeamColumn(colH, rustSteelMat, concreteTrimMat, { withBrace: true, braceDirX: -1 });
    colOuter.position.set(-0.95, 0, wz(cz));
    shelterGroup.add(colOuter);

    // Inner H-beam column along left platform edge (X = -2.52) for open bays past the station building
    if (cz <= 1.85) {
      const colInner = buildHBeamColumn(3.38, rustSteelMat, concreteTrimMat, { withBrace: true, braceDirX: 1 });
      colInner.position.set(-2.52, 0, wz(cz));
      shelterGroup.add(colInner);
    }
  }

  // 3 Vintage Taiwanese Cool Greenish-White Suspended Fluorescent Fixtures + Subtle Mist Halos
  for (const fz of [8.8, 3.6, -2.0]) {
    const fixX = -1.32;
    const fixY = 3.16;
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.055, 1.28), rustSteelMat);
    hood.position.set(fixX, fixY + 0.03, wz(fz));
    const tube = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.036, 1.20), lampTubeMat);
    tube.position.set(fixX, fixY - 0.005, wz(fz));
    for (const rz of [-0.46, 0.46]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.24, 6), rustSteelMat);
      rod.position.set(fixX, fixY + 0.14, wz(fz + rz));
      shelterGroup.add(rod);
    }
    const halo = new THREE.Sprite(lampHaloMat);
    halo.position.set(fixX, fixY - 0.08, wz(fz));
    halo.scale.set(2.8, 1.5, 1);
    shelterGroup.add(hood, tube, halo);
  }

  // --- 6. Grounded Mountain Hillside Embankment + Mossy Concrete Hiking Staircase + Matching Sign ---
  const stairsGroup = new THREE.Group();
  stairsGroup.name = 'Act7_HikingTrailStairs';
  root.add(stairsGroup);

  // Proportional Taiwanese Brown Hanging Trail Sign ("🚶 登山步道 ↑ / Hiking Trail")
  const trailSignTex = createHikingTrailSignTexture(maxAniso);
  const trailSignGroup = new THREE.Group();
  trailSignGroup.name = 'Act7_HikingTrailSign';
  trailSignGroup.position.set(-1.78, 2.64, wz(-1.0));
  root.add(trailSignGroup);

  const tsBox = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.36, 0.038), rustSteelMat);
  const tsFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.92, 0.32),
    new THREE.MeshStandardMaterial({
      map: trailSignTex,
      emissive: new THREE.Color('#241c14'),
      emissiveIntensity: 0.38,
      roughness: 0.56
    })
  );
  tsFace.position.z = 0.022;
  for (const rx of [-0.34, 0.34]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.62, 6), rustSteelMat);
    rod.position.set(rx, 0.49, 0);
    trailSignGroup.add(rod);
  }
  trailSignGroup.add(tsBox, tsFace);

  // Grounded Hillside Terrain Slope rising organically along left side of station & lower stairs (hands off cleanly at lz=-11.5 to mountain trail banks!)
  const hillGeo = new THREE.PlaneGeometry(18.0, 26.0, 18, 16);
  hillGeo.rotateX(-Math.PI / 2);
  const hPos = hillGeo.attributes.position;
  for (let i = 0; i < hPos.count; i++) {
    const hx = hPos.getX(i); // -9..+9 (center at X = -11.2)
    const hz = hPos.getZ(i); // -13..+13 -> lz: -11.5 .. +14.5
    const distFromTrack = clamp(9.0 - hx, 0, 18.0);
    const lzCur = 1.5 + hz;
    const zRise = clamp((-lzCur - 1.5) * 0.14, 0, 2.2);
    const organic = (smoothNoise2(hx * 0.28 + 4.1, hz * 0.22 + 9.3) - 0.4) * 1.15;
    let y = -0.5 + Math.pow(distFromTrack, 1.12) * 0.42 + zRise + organic;
    // Keep strictly beneath station stairs corridor (X around -3.12) so terrain never pokes through steps!
    const worldX = -11.2 + hx;
    if (worldX > -4.6 && lzCur < -1.0) {
      y = Math.min(y, getTrailFloorY(lzCur) - 0.45);
    }
    hPos.setY(i, y);
  }
  hillGeo.computeVertexNormals();
  const hillsideMesh = new THREE.Mesh(hillGeo, hillsideMat);
  hillsideMesh.position.set(-11.2, 0, wz(1.5));
  stairsGroup.add(hillsideMesh);

  // Solid mossy concrete retaining wall along platform far-left edge (stays right of elevated trail so stairs continue unobstructed!)
  const farRetainWall = new THREE.Mesh(new THREE.BoxGeometry(0.44, 2.85, 17.6), retainingWallMat);
  farRetainWall.position.set(-2.46, 0.85, wz(-19.6));
  stairsGroup.add(farRetainWall);

  // Transition concrete apron connecting platform deck cleanly to stair foot (Z: +1.6 -> -1.6)
  const stairCenterX = -3.12;
  const stairWidth = 1.56;
  const trailApron = new THREE.Mesh(new THREE.BoxGeometry(1.78, 1.08, 3.4), platformMat);
  trailApron.position.set(stairCenterX, -0.54, wz(0.05));
  stairsGroup.add(trailApron);

  // 18 SOLID GROUNDED Mossy Concrete Steps (each step reaches ALL THE WAY DOWN to Y = -1.1m — ZERO floating undersides!)
  const stairCount = 18;
  const stairStartZ = -1.55;
  const stairStepZ = 0.50;
  const stairStepY = 0.165;
  for (let i = 0; i < stairCount; i++) {
    const topY = (i + 1) * stairStepY;
    const sz = stairStartZ - i * stairStepZ;
    const solidH = topY + 1.10;
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(stairWidth, solidH, stairStepZ + 0.04),
      retainingWallMat
    );
    step.position.set(stairCenterX, topY - solidH * 0.5, wz(sz));
    stairsGroup.add(step);

    // Subtle darker wet-worn concrete tread nosing strip on each step
    const nosing = new THREE.Mesh(
      new THREE.BoxGeometry(stairWidth - 0.06, 0.025, 0.06),
      concreteTrimMat
    );
    nosing.position.set(stairCenterX, topY + 0.002, wz(sz + stairStepZ * 0.44));
    stairsGroup.add(nosing);
  }

  // Solid Sloping Concrete Cheek Retaining Walls flanking both sides of the staircase down to earth!
  const stairLen = stairCount * stairStepZ;
  const stairRise = stairCount * stairStepY;
  const stairSlope = Math.atan2(stairRise, stairLen);
  const railHyp = Math.hypot(stairLen, stairRise);

  // Right concrete cheek wall (between platform & stairs — cleanly separates platform from rising stairs!)
  for (let s = 0; s < 6; s++) {
    const f0 = s / 6;
    const f1 = (s + 1) / 6;
    const fMid = (f0 + f1) * 0.5;
    const segLen = stairLen / 6 + 0.12;
    const wallTopY = stairRise * fMid + 0.42;
    const wallH = wallTopY + 1.10;
    const segZ = stairStartZ - stairLen * fMid;
    const cheekR = new THREE.Mesh(new THREE.BoxGeometry(0.18, wallH, segLen), retainingWallMat);
    cheekR.position.set(stairCenterX + stairWidth * 0.5 + 0.08, wallTopY - wallH * 0.5, wz(segZ));
    const cheekL = new THREE.Mesh(new THREE.BoxGeometry(0.24, wallH + 0.35, segLen), retainingWallMat);
    cheekL.position.set(stairCenterX - stairWidth * 0.5 - 0.12, wallTopY + 0.17 - (wallH + 0.35) * 0.5, wz(segZ));
    stairsGroup.add(cheekR, cheekL);
  }

  // Authentic rusted steel pipe handrails anchored cleanly into cheek walls!
  for (const sx of [-0.78, 0.78]) {
    const railTop = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, railHyp, 8), rustSteelMat);
    railTop.rotation.x = Math.PI / 2 - stairSlope;
    railTop.position.set(stairCenterX + sx, stairRise * 0.5 + 0.94, wz(stairStartZ - stairLen * 0.5));
    const railMid = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, railHyp, 6), rustSteelMat);
    railMid.rotation.x = Math.PI / 2 - stairSlope;
    railMid.position.set(stairCenterX + sx, stairRise * 0.5 + 0.56, wz(stairStartZ - stairLen * 0.5));
    stairsGroup.add(railTop, railMid);

    for (let p = 0; p <= 5; p++) {
      const f = p / 5;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.020, 0.98, 6), rustSteelMat);
      post.position.set(stairCenterX + sx, stairRise * f + 0.47, wz(stairStartZ - stairLen * f));
      stairsGroup.add(post);
    }
  }

  // Trailhead Pole Lamp with misty glow illuminating the upper mossy steps & overhanging leaves!
  const trailLampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.058, 4.6, 8), rustSteelMat);
  trailLampPole.position.set(-4.18, 2.35, wz(-4.2));
  const trailLampArm = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.065, 0.16), rustSteelMat);
  trailLampArm.position.set(-3.86, 4.62, wz(-4.2));
  const trailLampGlow = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.036, 0.12), lampTubeMat);
  trailLampGlow.position.set(-3.86, 4.58, wz(-4.2));
  const trailHalo = new THREE.Sprite(lampHaloMat);
  trailHalo.position.set(-3.86, 4.48, wz(-4.2));
  trailHalo.scale.set(2.9, 2.4, 1);
  stairsGroup.add(trailLampPole, trailLampArm, trailLampGlow, trailHalo);

  // Organic Grounded Taiwanese Mountain Trees & Leafy Trailside Shrubs (Crossed Alpha Botanical Cards — ZERO Cones!)
  const treeSpots = [
    [-4.6, 0.4, -2.4, 1.05], [-5.2, 1.3, -5.8, 1.30], [-1.4, 1.8, -12.0, 1.25],
    [-5.6, 2.3, -9.8, 1.40], [-7.2, 3.4, -15.0, 1.55], [-6.8, 3.2, -18.8, 1.60],
    [10.8, 0.2, -12.0, 1.35], [11.2, 0.3, -21.0, 1.50]
  ];
  for (let ti = 0; ti < treeSpots.length; ti++) {
    const [tx, ty, tz, s] = treeSpots[ti];
    // Grounded curved trunk extending firmly below terrain surface
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.065 * s, 0.125 * s, 4.6 * s, 6), barkMat);
    trunk.position.set(tx, ty + 1.5 * s, wz(tz));
    trunk.rotation.z = ti % 2 === 0 ? -0.10 : 0.09;
    stairsGroup.add(trunk);

    // 3 crossed leafy botanical canopy planes per tree
    for (let c = 0; c < 3; c++) {
      const card = new THREE.Mesh(new THREE.PlaneGeometry(3.4 * s, 3.2 * s), foliageCardMat);
      card.position.set(
        tx + (c - 1) * 0.32 * s,
        ty + (3.25 + c * 0.38) * s,
        wz(tz + (c === 1 ? 0.25 : -0.20))
      );
      card.rotation.y = (c * Math.PI) / 3 + ti * 0.7;
      card.rotation.x = 0.08 * (c - 1);
      stairsGroup.add(card);
    }
  }
  // Damp low ferns/weeds along retaining wall & staircase curb (adds subtle rural realism!)
  for (const [fx, fy, fz, fs] of [
    [-2.42, 0.38, -2.2, 0.65], [-4.05, 0.95, -4.6, 0.85], [-2.35, 0.42, -8.2, 0.75], [-2.50, 0.45, -12.6, 0.85]
  ]) {
    const fern = new THREE.Mesh(new THREE.PlaneGeometry(1.15 * fs, 0.85 * fs), foliageCardMat);
    fern.position.set(fx, fy, wz(fz));
    fern.rotation.y = 0.45;
    const fern2 = fern.clone();
    fern2.rotation.y = -0.65;
    stairsGroup.add(fern, fern2);
  }

  // --- 7. Standalone Reusable Empty Yellow Raincoat (`./assets/props/empty_yellow_raincoat.glb`) ---
  // Mounted neatly on the far outer H-beam column near the hiking trail & end of shelter (X = -0.95, Z = -7.02)!
  const raincoatAnchor = new THREE.Group();
  raincoatAnchor.name = 'Act7_HangingYellowRaincoat_Anchor';
  raincoatAnchor.position.set(-0.95, 1.80, wz(-7.02));
  root.add(raincoatAnchor);

  const hookPeg = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.20, 6), rustSteelMat);
  hookPeg.rotation.x = Math.PI / 2;
  hookPeg.position.set(0, 0.02, -0.09);
  raincoatAnchor.add(hookPeg);

  const raincoatSwayGroup = new THREE.Group();
  raincoatSwayGroup.name = 'Act7_EmptyYellowRaincoat_Instance';
  raincoatAnchor.add(raincoatSwayGroup);

  let raincoatLoaded = false;
  try {
    const rcGltf = loadCtx && !loadCtx.legacyLoad
      ? await loadCtx.loadGltf('./assets/props/empty_yellow_raincoat.glb?v=act7c', { priority: 42, weight: 1, stageLabel: '正在載入望雲站場景資源…' })
      : await loader.loadAsync('./assets/props/empty_yellow_raincoat.glb?v=act7c');
    const rcModel = rcGltf.scene;
    rcModel.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = false;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        // Subtle damp mustard-yellow readability under far shelter lamp without glowing artificially!
        if (m.name === 'mat_raincoat_yellow_outer') {
          m.emissive = new THREE.Color('#3b2c04');
          m.emissiveIntensity = 0.44;
        }
      }
    });
    raincoatSwayGroup.add(rcModel);
    raincoatLoaded = true;
  } catch (err) {
    console.warn('[Act7] Failed to load empty_yellow_raincoat.glb:', err);
  }

  // --- 8. Far Platform Streetlamps, Railway Tracks, Opposite Embankment & Distant Red Signal ---
  const farLampMat = new THREE.MeshBasicMaterial({ color: '#cefce8' });
  const poleLampDefs = [
    [0.52, -12.4, -1, 1.0],
    [0.52, -20.6, -1, 0.85],
    [0.52, -29.0, -1, 0.65],
    [8.65, -13.5, -1, 0.72],
    [8.65, -23.5, -1, 0.58]
  ];
  for (const [lx, lz, armDir, glowScale] of poleLampDefs) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.056, 3.92, 8), rustSteelMat);
    pole.position.set(lx, 1.96, wz(lz));
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.18), concreteTrimMat);
    foot.position.set(lx, 0.07, wz(lz));
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.055, 0.12), rustSteelMat);
    arm.position.set(lx + armDir * 0.34, 3.92, wz(lz));
    const glow = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.035, 0.09), farLampMat);
    glow.position.set(lx + armDir * 0.34, 3.88, wz(lz));
    const halo = new THREE.Sprite(lampHaloMat);
    halo.position.set(lx + armDir * 0.34, 3.82, wz(lz));
    halo.scale.set(2.4 * glowScale, 2.0 * glowScale, 1);
    root.add(pole, foot, arm, glow, halo);
  }

  // Crushed-stone ballast bed + parallel steel rails + instanced concrete sleepers on right (+X)
  const ballast = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.42, 84.0), ballastMat);
  ballast.position.set(5.1, -1.22, wz(-14.0));
  root.add(ballast);

  for (const rx of [2.48, 3.55, 5.30, 6.37]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.135, 84.0), railMat);
    rail.position.set(rx, -0.92, wz(-14.0));
    root.add(rail);
  }
  const tieGeo = new THREE.BoxGeometry(1.82, 0.10, 0.22);
  const tieInst = new THREE.InstancedMesh(tieGeo, tieMat, 168);
  const dummy = new THREE.Object3D();
  let tIdx = 0;
  for (const trackCenterX of [3.015, 5.835]) {
    for (let i = 0; i < 84; i++) {
      dummy.position.set(trackCenterX, -0.98, wz(22 - i * 0.88));
      dummy.updateMatrix();
      tieInst.setMatrixAt(tIdx++, dummy.matrix);
    }
  }
  root.add(tieInst);

  // Opposite low rural concrete embankment platform
  const oppPlat = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.02, 72.0), retainingWallMat);
  oppPlat.position.set(9.8, -0.56, wz(-15.0));
  root.add(oppPlat);

  // Iconic Distant Red Railway Signal Mast with hood box & atmospheric red halo
  const signalPole = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.048, 3.3, 6), rustSteelMat);
  signalPole.position.set(4.45, 0.85, wz(-26.5));
  const signalBox = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.42, 0.20), rustSteelMat);
  signalBox.position.set(4.45, 2.45, wz(-26.62));
  const signalRed = new THREE.Mesh(
    new THREE.SphereGeometry(0.085, 10, 8),
    new THREE.MeshBasicMaterial({ color: '#ff2b1c' })
  );
  signalRed.name = 'Act7_DistantRedSignal';
  signalRed.position.set(4.45, 2.45, wz(-26.5));
  const redHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: redGlowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  redHalo.position.set(4.45, 2.45, wz(-26.45));
  redHalo.scale.set(1.35, 1.35, 1);
  root.add(signalPole, signalBox, signalRed, redHalo);

  // --- 9. Multi-Layer Mountain Forest Horizon Silhouettes, Hazy Moon & Drifting Cold Platform Mist ---
  // Positioned cleanly behind the 46m Wangyun Mountain Trail (z <= -80) so walking the trail never clips horizon planes!
  const ridgeDefs = [
    { z: -80.0, y: 15.0, w: 128, h: 36, color: '#08100f', seed: 1.2, baseH: 0.46 },
    { z: -98.0, y: 20.5, w: 165, h: 44, color: '#0c1516', seed: 4.7, baseH: 0.54 },
    { z: -118.0, y: 26.0, w: 205, h: 52, color: '#101a1c', seed: 8.3, baseH: 0.62 }
  ];
  for (const rd of ridgeDefs) {
    const rMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(rd.w, rd.h),
      new THREE.MeshBasicMaterial({
        map: createMountainRidgeTexture(rd.seed, rd.color, rd.baseH),
        transparent: true,
        depthWrite: false,
        fog: false
      })
    );
    rMesh.position.set(2.0, rd.y, wz(rd.z));
    root.add(rMesh);
  }

  const moonTex = createMoonCloudTexture();
  const moonMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(20.0, 20.0),
    new THREE.MeshBasicMaterial({
      map: moonTex,
      transparent: true,
      depthWrite: false,
      fog: false
    })
  );
  moonMesh.name = 'Act7_FullMoon';
  moonMesh.position.set(25.0, 31.0, wz(-102.0));
  root.add(moonMesh);

  // 3 subtle drifting ground-mist planes creating real layered depth down the night platform!
  const mistSprites = [];
  for (const [mx, my, mz, mw, mh, op] of [
    [0.2, 1.35, -13.8, 9.5, 3.8, 0.38],
    [1.4, 1.55, -19.5, 13.0, 4.6, 0.46],
    [2.0, 1.90, -25.5, 16.5, 5.4, 0.52]
  ]) {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: mistTex, transparent: true, opacity: op, depthWrite: false })
    );
    sp.position.set(mx, my, wz(mz));
    sp.scale.set(mw, mh, 1);
    root.add(sp);
    mistSprites.push({ sp, baseX: mx, phase: mz * 0.3 });
  }

  // --- 9B. Phase 3: 46m Wangyun Mountain Night Approach Trail (Stone Steps, Lanterns, Forest, Joss Paper & Trailhead) ---
  const mountainTrail = buildWangyunMountainTrail(root, {
    maxAniso,
    foliageCardMat,
    mistTex,
    originZ
  });

  // --- 10. Faint Mysterious Trailhead Humanoid Silhouette (Ambiguous — NEVER Reveals Identity!) ---
  const silhouetteGroup = new THREE.Group();
  silhouetteGroup.name = 'Act7_MysterySilhouette';
  silhouetteGroup.visible = false;
  root.add(silhouetteGroup);

  const silMat = new THREE.MeshStandardMaterial({
    color: '#06090a',
    emissive: '#0b1413',
    emissiveIntensity: 0.22,
    roughness: 0.94,
    transparent: true,
    opacity: 0.76
  });
  for (const lx of [-0.085, 0.085]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.042, 0.84, 8), silMat);
    leg.position.set(lx, 0.42, 0);
    silhouetteGroup.add(leg);
  }
  const sTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.68, 10), silMat);
  sTorso.scale.set(1.0, 1.0, 0.66);
  sTorso.position.y = 1.12;
  const sShoulders = new THREE.Mesh(new THREE.SphereGeometry(0.195, 10, 8), silMat);
  sShoulders.scale.set(1.10, 0.42, 0.60);
  sShoulders.position.y = 1.44;
  for (const ax of [-0.205, 0.205]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.034, 0.66, 8), silMat);
    arm.position.set(ax, 1.10, 0.01);
    arm.rotation.z = ax < 0 ? 0.07 : -0.07;
    silhouetteGroup.add(arm);
  }
  const sNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.054, 0.10, 8), silMat);
  sNeck.position.y = 1.53;
  const sHead = new THREE.Mesh(new THREE.SphereGeometry(0.102, 10, 8), silMat);
  sHead.scale.set(0.86, 1.12, 0.94);
  sHead.position.set(0.01, 1.66, 0.01);
  sHead.rotation.z = -0.05;
  silhouetteGroup.add(sTorso, sShoulders, sNeck, sHead);

  const silBaseX = mountainTrail.summitSilPos.x;
  const silBaseY = mountainTrail.summitSilPos.y;
  const silBaseZ = mountainTrail.summitSilPos.z;
  silhouetteGroup.position.set(silBaseX, silBaseY, silBaseZ);

  function getFloorHeight(worldX, worldZ) {
    const lz = worldZ - originZ;
    // Platform stays strictly at Y = 0; stairs & 46m mountain trail follow exact unified heightfield!
    if (isOnMountainTrail(worldX, lz)) {
      return getTrailFloorY(lz);
    }
    return 0;
  }

  function update(dt, totalTime, active, { silhouetteState = 'hidden', silhouetteFade = 0, endingFade = 0, playerX = 0, playerY = 1.51, playerZ = originZ } = {}) {
    root.visible = Boolean(active);
    if (!active) return;

    // Gentle damp night-breeze sway on the empty hanging yellow raincoat
    raincoatSwayGroup.rotation.z = Math.sin(totalTime * 1.10) * 0.024;
    raincoatSwayGroup.rotation.x = Math.cos(totalTime * 0.82) * 0.012;

    // Subtle cold mist drift down the night platform
    for (const m of mistSprites) {
      m.sp.position.x = m.baseX + Math.sin(totalTime * 0.18 + m.phase) * 0.55;
    }

    // Update Wangyun Mountain trail stone lanterns, sparse red lanterns, mist & fluttering joss paper!
    mountainTrail.update(dt, totalTime, {
      playerX,
      playerY,
      playerZ,
      silhouetteState,
      endingFade
    });

    // Faint mysterious silhouette presence at Wangyun Mountain Trailhead & slow withdrawal into dark forest mist
    if (silhouetteState === 'hidden') {
      silhouetteGroup.visible = false;
    } else if (silhouetteState === 'watching') {
      silhouetteGroup.visible = true;
      silMat.opacity = 0.70 + 0.10 * Math.sin(totalTime * 1.7);
      silhouetteGroup.position.set(silBaseX + Math.sin(totalTime * 0.55) * 0.035, silBaseY, silBaseZ);
    } else if (silhouetteState === 'vanishing') {
      silhouetteGroup.visible = silhouetteFade < 0.98;
      silMat.opacity = Math.max(0, 0.76 * (1 - silhouetteFade));
      silhouetteGroup.position.set(silBaseX, silBaseY, silBaseZ - silhouetteFade * 4.5);
    }
  }

  function reset() {
    root.visible = false;
    silhouetteGroup.visible = false;
    silMat.opacity = 0.76;
    silhouetteGroup.position.set(silBaseX, silBaseY, silBaseZ);
  }

  return {
    root,
    originZ,
    worldZ: wz,
    raincoatLoaded,
    raincoatAnchor,
    silhouetteGroup,
    mountainTrail,
    getFloorHeight,
    getTrailCenterX,
    getTrailDepthFactor,
    isOnMountainTrail,
    clampWalkPosition: clampAct7WalkPosition,
    update,
    reset
  };
}
