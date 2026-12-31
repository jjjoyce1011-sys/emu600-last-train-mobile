import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function finalizeTexture(canvas, { repeat = [1, 1], colorSpace = THREE.SRGBColorSpace, anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.colorSpace = colorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Deep navy-blue (or plum-indigo priority) woven moquette seat fabric.
 * Inspired by the AI reference image's textured dark blue commuter fabric,
 * harmonized with refurbished EMU600 wool-fabric upholstery.
 */
export function createMoquetteTextures(variant = 'regular', anisotropy = 8) {
  const size = 512;
  const rand = seededRand(variant === 'priority' ? 9127 : 4081);

  const colorC = makeCanvas(size, size);
  const bumpC = makeCanvas(size, size);
  const roughC = makeCanvas(size, size);

  const ctx = colorC.getContext('2d');
  const bctx = bumpC.getContext('2d');
  const rctx = roughC.getContext('2d');

  // Base deep woven fabric color
  ctx.fillStyle = variant === 'priority' ? '#2c2342' : '#1b2d4c';
  ctx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Matte plush fabric roughness (~0.84 base)
  rctx.fillStyle = '#d6d6d6';
  rctx.fillRect(0, 0, size, size);

  // Fine twill weave threads (horizontal + vertical micro-ribbing)
  for (let y = 0; y < size; y += 2) {
    const shade = y % 4 === 0 ? 12 : -8;
    ctx.fillStyle = shade > 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.09)';
    ctx.fillRect(0, y, size, 1);

    bctx.fillStyle = shade > 0 ? 'rgba(220,220,220,0.28)' : 'rgba(60,60,60,0.28)';
    bctx.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 2) {
    ctx.fillStyle = x % 4 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(x, 0, 1, size);

    bctx.fillStyle = x % 4 === 0 ? 'rgba(210,210,210,0.22)' : 'rgba(70,70,70,0.22)';
    bctx.fillRect(x, 0, 1, size);
  }

  // Commuter moquette woven jacquard flecks (richer, finer woven density matching reference image)
  const palette = variant === 'priority'
    ? ['#5c4c7a', '#9683a8', '#b8a28c', '#3d305c', '#746094']
    : ['#2f4978', '#5d7499', '#b5a284', '#223a63', '#8b95a8'];

  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 1.6 + rand() * 5.2;
    const h = 1.2 + rand() * 3.0;
    const ang = (rand() - 0.5) * 1.4;
    const col = palette[Math.floor(rand() * palette.length)];
    const alpha = 0.14 + rand() * 0.30;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = col;
    ctx.globalAlpha = alpha;
    ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
    ctx.restore();

    if (i % 2 === 0) {
      bctx.save();
      bctx.translate(x, y);
      bctx.rotate(ang);
      bctx.fillStyle = rand() > 0.45 ? 'rgba(245,245,245,0.28)' : 'rgba(40,40,40,0.24)';
      bctx.fillRect(-w * 0.5, -h * 0.5, w, h);
      bctx.restore();
    }
  }

  // Subtle organic fabric patina / gentle seating wear (slightly smoother in center)
  const wearGrad = rctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.08, size * 0.5, size * 0.5, size * 0.55);
  wearGrad.addColorStop(0, 'rgba(175,175,175,0.42)');
  wearGrad.addColorStop(1, 'rgba(235,235,235,0.18)');
  rctx.fillStyle = wearGrad;
  rctx.fillRect(0, 0, size, size);

  // Subtle darker creases / fabric depth mottle
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 18 + rand() * 55;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const dark = rand() > 0.35;
    g.addColorStop(0, dark ? 'rgba(8,14,28,0.13)' : 'rgba(195,185,165,0.06)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return {
    map: finalizeTexture(colorC, { repeat: [2.4, 1.4], colorSpace: THREE.SRGBColorSpace, anisotropy }),
    bumpMap: finalizeTexture(bumpC, { repeat: [2.4, 1.4], colorSpace: THREE.NoColorSpace, anisotropy }),
    roughnessMap: finalizeTexture(roughC, { repeat: [2.4, 1.4], colorSpace: THREE.NoColorSpace, anisotropy })
  };
}

/**
 * EMU600 speckled olive-grey anti-slip vinyl floor with subtle aisle wear polish
 * and soft under-seat edge contact AO.
 */
export function createFloorTextures(anisotropy = 8) {
  const w = 1024;
  const h = 1024;
  const rand = seededRand(2026);

  const colorC = makeCanvas(w, h);
  const roughC = makeCanvas(w, h);
  const bumpC = makeCanvas(w, h);

  const ctx = colorC.getContext('2d');
  const rctx = roughC.getContext('2d');
  const bctx = bumpC.getContext('2d');

  // Warm taupe-olive commuter vinyl base
  ctx.fillStyle = '#6c6a5f';
  ctx.fillRect(0, 0, w, h);

  // Center walkway more polished (roughness ~0.34), outer edges more matte (~0.68)
  const aisleRough = rctx.createLinearGradient(0, 0, w, 0);
  aisleRough.addColorStop(0.0, '#b5b5b5');
  aisleRough.addColorStop(0.22, '#9e9e9e');
  aisleRough.addColorStop(0.38, '#5c5c5c');
  aisleRough.addColorStop(0.5, '#505050');
  aisleRough.addColorStop(0.62, '#5c5c5c');
  aisleRough.addColorStop(0.78, '#9e9e9e');
  aisleRough.addColorStop(1.0, '#b5b5b5');
  rctx.fillStyle = aisleRough;
  rctx.fillRect(0, 0, w, h);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);

  // Subtle baked AO along the left and right edges (under-seat & wall contact)
  const edgeAO = ctx.createLinearGradient(0, 0, w, 0);
  edgeAO.addColorStop(0.0, 'rgba(18,17,14,0.52)');
  edgeAO.addColorStop(0.18, 'rgba(20,19,16,0.22)');
  edgeAO.addColorStop(0.32, 'rgba(20,19,16,0.0)');
  edgeAO.addColorStop(0.68, 'rgba(20,19,16,0.0)');
  edgeAO.addColorStop(0.82, 'rgba(20,19,16,0.22)');
  edgeAO.addColorStop(1.0, 'rgba(18,17,14,0.52)');
  ctx.fillStyle = edgeAO;
  ctx.fillRect(0, 0, w, h);

  // Anti-slip mineral speckles
  for (let i = 0; i < 16000; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 0.7 + rand() * 1.9;
    const tone = rand();
    ctx.fillStyle = tone > 0.72
      ? 'rgba(220,216,204,0.24)'
      : tone > 0.35
        ? 'rgba(42,41,37,0.22)'
        : 'rgba(145,140,126,0.2)';
    ctx.fillRect(x, y, r, r);

    if (i % 2 === 0) {
      bctx.fillStyle = tone > 0.5 ? 'rgba(165,165,165,0.25)' : 'rgba(95,95,95,0.25)';
      bctx.fillRect(x, y, r, r);
    }
  }

  // Subtle foot-traffic scuff streaks along the walkway
  for (let i = 0; i < 180; i++) {
    const x = w * (0.26 + rand() * 0.48);
    const y = rand() * h;
    const len = 18 + rand() * 70;
    const dark = rand() > 0.4;
    ctx.fillStyle = dark ? 'rgba(30,28,25,0.055)' : 'rgba(215,210,196,0.045)';
    ctx.fillRect(x, y, 2 + rand() * 5, len);

    rctx.fillStyle = dark ? 'rgba(145,145,145,0.16)' : 'rgba(65,65,65,0.16)';
    rctx.fillRect(x, y, 3 + rand() * 6, len);
  }

  // Subtle vinyl sheet weld seams along the car length
  ctx.fillStyle = 'rgba(28,27,24,0.22)';
  bctx.fillStyle = 'rgba(45,45,45,0.45)';
  for (const frac of [0.25, 0.5, 0.75]) {
    ctx.fillRect(0, Math.round(h * frac), w, 2);
    bctx.fillRect(0, Math.round(h * frac), w, 2);
  }

  return {
    map: finalizeTexture(colorC, { repeat: [1, 3.2], colorSpace: THREE.SRGBColorSpace, anisotropy }),
    roughnessMap: finalizeTexture(roughC, { repeat: [1, 3.2], colorSpace: THREE.NoColorSpace, anisotropy }),
    bumpMap: finalizeTexture(bumpC, { repeat: [1, 3.2], colorSpace: THREE.NoColorSpace, anisotropy })
  };
}

/**
 * Brushed stainless steel for doors, poles, door frames, and kickplates.
 */
export function createBrushedSteelTextures(anisotropy = 8) {
  const size = 512;
  const rand = seededRand(7741);

  const colorC = makeCanvas(size, size);
  const roughC = makeCanvas(size, size);
  const bumpC = makeCanvas(size, size);

  const ctx = colorC.getContext('2d');
  const rctx = roughC.getContext('2d');
  const bctx = bumpC.getContext('2d');

  ctx.fillStyle = '#c8c6c0';
  ctx.fillRect(0, 0, size, size);

  rctx.fillStyle = '#4e4e4e'; // ~0.30 roughness
  rctx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Fine directional brushed strokes
  for (let y = 0; y < size; y++) {
    const v = (rand() - 0.5) * 18;
    ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v / 220})` : `rgba(30,30,30,${-v / 220})`;
    ctx.fillRect(0, y, size, 1);

    const rv = Math.round(62 + rand() * 34);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(0, y, size, 1);

    const bv = Math.round(115 + rand() * 26);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(0, y, size, 1);
  }

  // Subtle smudge / hand-touch variation (makes doors feel authentic)
  for (let i = 0; i < 40; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 20 + rand() * 55;
    const g = rctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(130,130,130,0.22)');
    g.addColorStop(1, 'rgba(80,80,80,0)');
    rctx.fillStyle = g;
    rctx.beginPath();
    rctx.arc(x, y, r, 0, Math.PI * 2);
    rctx.fill();
  }

  return {
    map: finalizeTexture(colorC, { repeat: [1, 1], colorSpace: THREE.SRGBColorSpace, anisotropy }),
    roughnessMap: finalizeTexture(roughC, { repeat: [1, 1], colorSpace: THREE.NoColorSpace, anisotropy }),
    bumpMap: finalizeTexture(bumpC, { repeat: [1, 1], colorSpace: THREE.NoColorSpace, anisotropy })
  };
}

/**
 * Off-white / warm putty melamine interior wall & ceiling panels with delicate seams.
 */
export function createWallPanelTextures(anisotropy = 8) {
  const size = 512;
  const rand = seededRand(5512);

  const colorC = makeCanvas(size, size);
  const roughC = makeCanvas(size, size);
  const ctx = colorC.getContext('2d');
  const rctx = roughC.getContext('2d');

  // Subtle vertical light/age gradient
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#dbd4c7');
  grad.addColorStop(0.5, '#e6e0d5');
  grad.addColorStop(1, '#cfc8ba');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  rctx.fillStyle = '#929292'; // semi-matte painted aluminum/melamine (~0.57)
  rctx.fillRect(0, 0, size, size);

  // Delicate speckle & lived-in age tone
  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,252,244,0.08)' : 'rgba(92,82,68,0.06)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Subtle panel seam line
  ctx.fillStyle = 'rgba(72,66,58,0.16)';
  ctx.fillRect(size - 2, 0, 2, size);

  return {
    map: finalizeTexture(colorC, { repeat: [1, 1], colorSpace: THREE.SRGBColorSpace, anisotropy }),
    roughnessMap: finalizeTexture(roughC, { repeat: [1, 1], colorSpace: THREE.NoColorSpace, anisotropy })
  };
}

/**
 * Slotted/perforated metallic ventilation grille for under-seat kickplates and AC ducts.
 */
export function createVentLouvreTextures(anisotropy = 8) {
  const size = 256;
  const colorC = makeCanvas(size, size);
  const bumpC = makeCanvas(size, size);
  const ctx = colorC.getContext('2d');
  const bctx = bumpC.getContext('2d');

  ctx.fillStyle = '#9b988e';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#c8c8c8';
  bctx.fillRect(0, 0, size, size);

  // Horizontal louvered slots in columns
  const cols = 4;
  const rows = 14;
  const padX = 14;
  const padY = 18;
  const colW = (size - padX * 2) / cols;
  const rowH = (size - padY * 2) / rows;

  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      const x = padX + c * colW + 6;
      const y = padY + r * rowH + 3;
      const sw = colW - 12;
      const sh = rowH * 0.48;
      ctx.fillStyle = '#1b1b19';
      ctx.fillRect(x, y, sw, sh);
      ctx.fillStyle = 'rgba(255,244,220,0.22)';
      ctx.fillRect(x, y + sh, sw, 1.5);

      bctx.fillStyle = '#202020';
      bctx.fillRect(x, y, sw, sh);
    }
  }

  return {
    map: finalizeTexture(colorC, { repeat: [3, 1], colorSpace: THREE.SRGBColorSpace, anisotropy }),
    bumpMap: finalizeTexture(bumpC, { repeat: [3, 1], colorSpace: THREE.NoColorSpace, anisotropy })
  };
}

/**
 * Clean, authentic-style Taiwanese commuter door caution decal ("小心夾門 / Watch the Doors").
 * Fixes the garbled AI text and avoids copying official TRA trademark artwork.
 */
export function createDoorCautionDecal(anisotropy = 8) {
  const c = makeCanvas(256, 256);
  const ctx = c.getContext('2d');

  // Rounded warm caution yellow card
  ctx.fillStyle = '#e5b224';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle aged border
  ctx.strokeStyle = '#1c1b18';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 236, 236);

  // Top hazard stripe
  ctx.fillStyle = '#1d1c19';
  ctx.fillRect(16, 16, 224, 34);
  ctx.fillStyle = '#f2c84b';
  ctx.font = 'bold 20px "PingFang TC", "Noto Sans TC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('注意車門', 128, 40);

  // Warning triangle + simplified door-pinch graphic
  ctx.strokeStyle = '#1d1c19';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(128, 66);
  ctx.lineTo(176, 146);
  ctx.lineTo(80, 146);
  ctx.closePath();
  ctx.stroke();

  ctx.fillStyle = '#1d1c19';
  ctx.fillRect(123, 92, 10, 28);
  ctx.beginPath();
  ctx.arc(128, 132, 5.5, 0, Math.PI * 2);
  ctx.fill();

  // Crisp bilingual text
  ctx.fillStyle = '#181715';
  ctx.font = 'bold 40px "PingFang TC", "Noto Sans TC", sans-serif';
  ctx.fillText('小心夾門', 128, 198);
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('WATCH THE DOORS', 128, 226);

  return finalizeTexture(c, { repeat: [1, 1], colorSpace: THREE.SRGBColorSpace, anisotropy });
}

export function createNoSmokingDecal(anisotropy = 8) {
  const c = makeCanvas(256, 320);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#ece7dc';
  ctx.fillRect(0, 0, 256, 320);
  ctx.strokeStyle = '#b4ada0';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 244, 308);

  // No-smoking red circle
  ctx.strokeStyle = '#b82825';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(128, 118, 64, 0, Math.PI * 2);
  ctx.stroke();

  // Cigarette
  ctx.fillStyle = '#2b2a28';
  ctx.fillRect(82, 112, 82, 14);
  ctx.fillStyle = '#c8833e';
  ctx.fillRect(82, 112, 22, 14);

  // Diagonal slash
  ctx.strokeStyle = '#b82825';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(84, 74);
  ctx.lineTo(172, 162);
  ctx.stroke();

  ctx.fillStyle = '#1f2326';
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px "PingFang TC", "Noto Sans TC", sans-serif';
  ctx.fillText('全面禁菸', 128, 232);
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillStyle = '#474c52';
  ctx.fillText('NO SMOKING', 128, 264);
  ctx.font = '14px "PingFang TC", sans-serif';
  ctx.fillText('請勿倚靠車門', 128, 294);

  return finalizeTexture(c, { repeat: [1, 1], colorSpace: THREE.SRGBColorSpace, anisotropy });
}

export function createPriorityPlacard(anisotropy = 8) {
  const c = makeCanvas(384, 220);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#243456';
  ctx.fillRect(0, 0, 384, 220);
  ctx.fillStyle = '#ece7dc';
  ctx.fillRect(10, 58, 364, 152);

  ctx.fillStyle = '#f7f3ea';
  ctx.textAlign = 'center';
  ctx.font = 'bold 30px "PingFang TC", "Noto Sans TC", sans-serif';
  ctx.fillText('博 愛 座  PRIORITY SEAT', 192, 42);

  // 4 clean minimalist passenger circles/icons
  const labels = ['年長者', '行動不便', '孕婦', '攜幼童'];
  labels.forEach((lbl, idx) => {
    const cx = 56 + idx * 90;
    ctx.fillStyle = '#2a3c63';
    ctx.beginPath();
    ctx.arc(cx, 112, 26, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f2ede2';
    ctx.beginPath();
    ctx.arc(cx, 102, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - 8, 112, 16, 15);

    ctx.fillStyle = '#263042';
    ctx.font = 'bold 15px "PingFang TC", sans-serif';
    ctx.fillText(lbl, cx, 162);
  });

  ctx.fillStyle = '#535860';
  ctx.font = '14px "PingFang TC", sans-serif';
  ctx.fillText('請禮讓給有需要的旅客・感謝您的配合', 192, 194);

  return finalizeTexture(c, { repeat: [1, 1], colorSpace: THREE.SRGBColorSpace, anisotropy });
}

export function createRouteMapTexture(anisotropy = 8) {
  const c = makeCanvas(1024, 220);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#ece8dd';
  ctx.fillRect(0, 0, 1024, 220);

  // Navy header bar (original fictional local line branding)
  ctx.fillStyle = '#1b355c';
  ctx.fillRect(0, 0, 1024, 52);
  ctx.fillStyle = '#f7f3ea';
  ctx.font = 'bold 26px "PingFang TC", "Noto Sans TC", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('南線區間車 停靠站路線圖', 26, 36);
  ctx.textAlign = 'right';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillStyle = '#c8d7eb';
  ctx.fillText('SOUTHERN LOCAL LINE · EMU600', 998, 34);

  // Route line
  const stations = ['善化', '新市', '永康', '大橋', '台南', '保安', '仁德', '中洲', '沙崙'];
  const en = ['Shanhua', 'Xinshi', 'Yongkang', 'Daqiao', 'Tainan', 'Baoan', 'Rende', 'Zhongzhou', 'Shalun'];

  ctx.strokeStyle = '#29578c';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(64, 126);
  ctx.lineTo(960, 126);
  ctx.stroke();

  stations.forEach((st, i) => {
    const x = 64 + (i / (stations.length - 1)) * 896;
    const isCurrent = st === '台南';

    ctx.beginPath();
    ctx.arc(x, 126, isCurrent ? 15 : 10, 0, Math.PI * 2);
    ctx.fillStyle = isCurrent ? '#d9532f' : '#ffffff';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = isCurrent ? '#8f2414' : '#1b355c';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = isCurrent ? '#b82c1a' : '#1f252e';
    ctx.font = isCurrent ? 'bold 26px "PingFang TC", sans-serif' : 'bold 22px "PingFang TC", sans-serif';
    ctx.fillText(st, x, 96);

    ctx.fillStyle = '#525a66';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(en[i], x, 168);
  });

  // Subtle corner age mark
  ctx.fillStyle = '#5a5f66';
  ctx.textAlign = 'left';
  ctx.font = '13px "PingFang TC", sans-serif';
  ctx.fillText('● 紅點為下一停靠站　｜　末班車請留意轉乘時間', 26, 202);

  return finalizeTexture(c, { repeat: [1, 1], colorSpace: THREE.SRGBColorSpace, anisotropy });
}

export function createAdPosterTexture(index = 0, anisotropy = 8) {
  const c = makeCanvas(512, 220);
  const ctx = c.getContext('2d');

  if (index === 0) {
    // Tainan sunset tourism poster
    const g = ctx.createLinearGradient(0, 0, 512, 220);
    g.addColorStop(0, '#c86a3b');
    g.addColorStop(0.6, '#e5a45b');
    g.addColorStop(1, '#f3d8a3');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 220);
    ctx.fillStyle = 'rgba(26,33,44,0.78)';
    ctx.fillRect(0, 148, 512, 72);
    ctx.fillStyle = '#fff5e0';
    ctx.font = 'bold 34px "PingFang TC", serif';
    ctx.fillText('府城慢旅・午後老街散步', 26, 72);
    ctx.font = '18px "PingFang TC", sans-serif';
    ctx.fillStyle = '#f2dec0';
    ctx.fillText('搭區間車走訪巷弄古蹟與夕陽稻田', 26, 114);
    ctx.font = '15px "PingFang TC", sans-serif';
    ctx.fillText('台南文史散策指南　｜　各車站旅遊服務中心索取', 26, 192);
  } else if (index === 1) {
    // Mountain tea / local craft poster
    ctx.fillStyle = '#203b34';
    ctx.fillRect(0, 0, 512, 220);
    ctx.fillStyle = '#d7c294';
    ctx.fillRect(18, 18, 476, 184);
    ctx.fillStyle = '#1f3630';
    ctx.fillRect(24, 24, 464, 172);
    ctx.fillStyle = '#ead8ae';
    ctx.font = 'bold 36px "PingFang TC", serif';
    ctx.fillText('霧峰青心烏龍', 44, 92);
    ctx.font = '18px "PingFang TC", sans-serif';
    ctx.fillStyle = '#c2d1c7';
    ctx.fillText('山嵐晨露手採・回甘清香', 44, 134);
    ctx.font = '14px "PingFang TC", sans-serif';
    ctx.fillStyle = '#a8b5ab';
    ctx.fillText('台灣在地農產推廣協會　誠意推薦', 44, 172);
  } else {
    // Commuter safety poster
    ctx.fillStyle = '#eef0f2';
    ctx.fillRect(0, 0, 512, 220);
    ctx.fillStyle = '#1e3e68';
    ctx.fillRect(0, 0, 152, 220);
    ctx.fillStyle = '#f4c44e';
    ctx.font = 'bold 34px "PingFang TC", sans-serif';
    ctx.fillText('乘車', 36, 98);
    ctx.fillText('安全', 36, 144);
    ctx.fillStyle = '#1c2430';
    ctx.font = 'bold 26px "PingFang TC", sans-serif';
    ctx.fillText('列車行進中請緊握扶手', 176, 78);
    ctx.font = '17px "PingFang TC", sans-serif';
    ctx.fillStyle = '#47515e';
    ctx.fillText('上下車留意月台間隙，請勿於車門關閉時強行上車。', 176, 122);
    ctx.fillText('如遇緊急狀況，請按壓車端緊急對講機通知車長。', 176, 156);
  }

  return finalizeTexture(c, { repeat: [1, 1], colorSpace: THREE.SRGBColorSpace, anisotropy });
}

export function createCarNumberTexture(code = 'EM601', anisotropy = 8) {
  const c = makeCanvas(256, 96);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1c2c47';
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#d4d0c5';
  ctx.lineWidth = 4;
  ctx.strokeRect(5, 5, 246, 86);
  ctx.fillStyle = '#f2eee4';
  ctx.textAlign = 'center';
  ctx.font = 'bold 42px ui-monospace, Menlo, monospace';
  ctx.fillText(code, 128, 62);
  return finalizeTexture(c, { repeat: [1, 1], colorSpace: THREE.SRGBColorSpace, anisotropy });
}

export function createIntercomTexture(anisotropy = 8) {
  const c = makeCanvas(192, 288);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c8c4ba';
  ctx.fillRect(0, 0, 192, 288);
  ctx.strokeStyle = '#605e59';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 180, 276);

  ctx.fillStyle = '#9c231c';
  ctx.fillRect(14, 14, 164, 42);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 20px "PingFang TC", sans-serif';
  ctx.fillText('緊急對講機', 96, 42);

  // Speaker grille dots
  ctx.fillStyle = '#252627';
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 7; col++) {
      ctx.beginPath();
      ctx.arc(44 + col * 17, 78 + row * 14, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Red emergency push button
  ctx.fillStyle = '#c92a22';
  ctx.beginPath();
  ctx.arc(96, 196, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e5e0d4';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Small green status LED
  ctx.fillStyle = '#33d16a';
  ctx.beginPath();
  ctx.arc(154, 196, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#222428';
  ctx.font = '14px "PingFang TC", sans-serif';
  ctx.fillText('緊急時按壓通話', 96, 256);

  return finalizeTexture(c, { repeat: [1, 1], colorSpace: THREE.SRGBColorSpace, anisotropy });
}

/**
 * Dynamic red/amber dot-matrix LED marquee above the gangway door.
 */
export function createMarqueeDisplay(messages, anisotropy = 4) {
  const c = makeCanvas(512, 96);
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;

  let msgIndex = 0;
  let timer = 0;

  function redraw(text) {
    ctx.fillStyle = '#0c0807';
    ctx.fillRect(0, 0, 512, 96);

    // Subtle dark LED grid matrix background
    ctx.fillStyle = '#1e100d';
    for (let y = 8; y < 88; y += 6) {
      for (let x = 10; x < 502; x += 6) {
        ctx.fillRect(x, y, 3, 3);
      }
    }

    // Glowing red-orange LED text
    ctx.save();
    ctx.shadowColor = '#ff3b14';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#ff5a2b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px "PingFang TC", "Noto Sans TC", monospace';
    ctx.fillText(text, 256, 50);
    ctx.restore();

    // Overlay fine dot-matrix scanlines for authentic LED hardware texture
    ctx.fillStyle = 'rgba(10,6,5,0.42)';
    for (let y = 0; y < 96; y += 4) {
      ctx.fillRect(0, y, 512, 1.5);
    }
    for (let x = 0; x < 512; x += 4) {
      ctx.fillRect(x, 0, 1.2, 96);
    }

    tex.needsUpdate = true;
  }

  let list = messages && messages.length ? [...messages] : ['下一站：台南　Next: Tainan'];
  let activeColor = '#ff5a2b';

  function redrawWithColor(text) {
    ctx.fillStyle = '#0c0807';
    ctx.fillRect(0, 0, 512, 96);

    ctx.fillStyle = '#1e100d';
    for (let y = 8; y < 88; y += 6) {
      for (let x = 10; x < 502; x += 6) {
        ctx.fillRect(x, y, 3, 3);
      }
    }

    ctx.save();
    ctx.shadowColor = activeColor;
    ctx.shadowBlur = 12;
    ctx.fillStyle = activeColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px "PingFang TC", "Noto Sans TC", monospace';
    ctx.fillText(text, 256, 50);
    ctx.restore();

    ctx.fillStyle = 'rgba(10,6,5,0.42)';
    for (let y = 0; y < 96; y += 4) ctx.fillRect(0, y, 512, 1.5);
    for (let x = 0; x < 512; x += 4) ctx.fillRect(x, 0, 1.2, 96);

    tex.needsUpdate = true;
  }

  redrawWithColor(list[0]);

  return {
    texture: tex,
    setMessages(nextList, colorHex = '#ff5a2b') {
      if (nextList && nextList.length) list = [...nextList];
      activeColor = colorHex;
      msgIndex = 0;
      timer = 0;
      redrawWithColor(list[0]);
    },
    update(dt) {
      timer += dt;
      if (timer >= 4.2) {
        timer = 0;
        msgIndex = (msgIndex + 1) % list.length;
        redrawWithColor(list[msgIndex]);
      }
    }
  };
}
