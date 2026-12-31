import * as THREE from 'three';

function loadTex(loader, path, { repeat = [1, 1], colorSpace = THREE.NoColorSpace, anisotropy = 8, channel = 0, flipY = true, loadCtx = null, priority = 90 } = {}) {
  const applyTex = (tex) => {
    tex.wrapS = channel === 1 ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.wrapT = channel === 1 ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
    tex.colorSpace = colorSpace;
    tex.anisotropy = anisotropy;
    tex.channel = channel;
    tex.flipY = flipY;
    tex.needsUpdate = true;
    return tex;
  };
  if (loadCtx && !loadCtx.legacyLoad) {
    return loadCtx.loadTexture(loader, path, { priority, weight: 1, stageLabel: '正在載入環境光影與材質…' }).then(applyTex);
  }
  return new Promise((resolve, reject) => {
    loader.load(
      path,
      (tex) => resolve(applyTex(tex)),
      undefined,
      (err) => reject(new Error(`載入貼圖失敗：${path} (${err?.message || err})`))
    );
  });
}

/**
 * Combines real Poly Haven CC0 rough_linen woven textile photograph with deep-navy
 * commuter moquette jacquard flecking and subtle natural use wear.
 */
function buildTintedMoquetteMap(baseImg, variant, anisotropy) {
  const w = baseImg.width || 1024;
  const h = baseImg.height || 1024;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  ctx.drawImage(baseImg, 0, 0, w, h);

  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = variant === 'priority' ? '#382c56' : '#1b3054';
  ctx.fillRect(0, 0, w, h);

  ctx.globalCompositeOperation = 'screen';
  let s = variant === 'priority' ? 9127 : 4081;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const flecks = variant === 'priority'
    ? ['rgba(122,102,154,0.16)', 'rgba(176,154,126,0.12)', 'rgba(80,66,112,0.18)']
    : ['rgba(82,112,158,0.16)', 'rgba(178,160,130,0.12)', 'rgba(50,76,118,0.18)'];
  for (let i = 0; i < 3600; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const rw = 2 + rand() * 6.5;
    const rh = 1.5 + rand() * 3.2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rand() - 0.5) * 1.5);
    ctx.fillStyle = flecks[Math.floor(rand() * flecks.length)];
    ctx.fillRect(-rw * 0.5, -rh * 0.5, rw, rh);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.6, 1.6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Fine horizontal brushed stainless steel grain with gentle commuter touch wear.
 * Slightly warmer, restrained albedo (#c7c4bc) so steel reflects warm afternoon sun
 * cleanly without clipping to white.
 */
function buildSmoothBrushedStainless(anisotropy) {
  const size = 512;
  const colC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  const bmpC = document.createElement('canvas');
  colC.width = rghC.width = bmpC.width = size;
  colC.height = rghC.height = bmpC.height = size;
  const ctx = colC.getContext('2d');
  const rctx = rghC.getContext('2d');
  const bctx = bmpC.getContext('2d');

  let s = 3091;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  ctx.fillStyle = '#c9c7c0';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#565656'; // ~0.34 brushed satin stainless roughness
  rctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const v = (rand() - 0.5) * 14;
    ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v / 230})` : `rgba(38,38,38,${-v / 230})`;
    ctx.fillRect(0, y, size, 1);

    const rv = Math.round(70 + rand() * 34);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(0, y, size, 1);

    const bv = Math.round(120 + rand() * 16);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(0, y, size, 1);
  }

  // Subtle lived-in hand-smudge & service wear variation
  for (let i = 0; i < 55; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 18 + rand() * 54;
    const g = rctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(148,148,148,0.24)');
    g.addColorStop(1, 'rgba(84,84,84,0)');
    rctx.fillStyle = g;
    rctx.beginPath();
    rctx.arc(x, y, r, 0, Math.PI * 2);
    rctx.fill();
  }

  const wrap = (canvas, cs) => {
    const t = new THREE.CanvasTexture(canvas);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = cs;
    t.anisotropy = anisotropy;
    t.needsUpdate = true;
    return t;
  };

  return {
    map: wrap(colC, THREE.SRGBColorSpace),
    roughnessMap: wrap(rghC, THREE.NoColorSpace),
    bumpMap: wrap(bmpC, THREE.NoColorSpace)
  };
}

/**
 * 2.1 Calibrated PBR Material Library:
 * - Prevents white walls, ceiling, and stainless panels from clipping/overexposing
 * - Restricts outdoor HDRI sky leakage on interior matte surfaces (wall/ceiling/seats)
 *   while preserving crisp metallic/floor specular reflections
 * - Lets Cycles 2K AO define realistic corner depth, under-seat shadows & window recesses
 */
export async function createRealisticMaterialLibrary(renderer, lightingConfig, loadCtx = null) {
  const loader = new THREE.TextureLoader();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const preset = lightingConfig.states?.[lightingConfig.activeState]
    || lightingConfig.presets?.[lightingConfig.activePreset]
    || { ao: { intensity: 1.12 }, fluorescent: { emissiveColor: '#eef4f1', emissiveIntensity: 0.78 } };
  const aoIntensity = preset.ao?.intensity ?? 1.12;

  const [
    bakedAOTail,
    bakedAOMid,
    seatDiff, seatNor, seatRough,
    floorDiff, floorNor, floorRough,
    wallDiff, wallNor, wallRough,
    concDiff, concNor, concRough
  ] = await Promise.all([
    loadTex(loader, './assets/textures/baked/emu600_car_tail_ao.jpg?v=bug08', { colorSpace: THREE.NoColorSpace, anisotropy: maxAniso, channel: 1, flipY: false, loadCtx, priority: 92 }),
    loadTex(loader, './assets/textures/baked/emu600_car_mid_ao.jpg?v=bug08', { colorSpace: THREE.NoColorSpace, anisotropy: maxAniso, channel: 1, flipY: false, loadCtx, priority: 92 }),

    loadTex(loader, './assets/textures/seat_fabric_woven/diffuse.jpg', { repeat: [1.6, 1.6], colorSpace: THREE.SRGBColorSpace, anisotropy: maxAniso, loadCtx, priority: 90 }),
    loadTex(loader, './assets/textures/seat_fabric_woven/nor_gl.jpg', { repeat: [1.6, 1.6], colorSpace: THREE.NoColorSpace, anisotropy: maxAniso, loadCtx, priority: 90 }),
    loadTex(loader, './assets/textures/seat_fabric_woven/rough.jpg', { repeat: [1.6, 1.6], colorSpace: THREE.NoColorSpace, anisotropy: maxAniso, loadCtx, priority: 90 }),

    loadTex(loader, './assets/textures/floor_commuter/diffuse.jpg', { repeat: [1.1, 1.1], colorSpace: THREE.SRGBColorSpace, anisotropy: maxAniso, loadCtx, priority: 90 }),
    loadTex(loader, './assets/textures/floor_commuter/nor_gl.jpg', { repeat: [1.1, 1.1], colorSpace: THREE.NoColorSpace, anisotropy: maxAniso, loadCtx, priority: 90 }),
    loadTex(loader, './assets/textures/floor_commuter/rough.jpg', { repeat: [1.1, 1.1], colorSpace: THREE.NoColorSpace, anisotropy: maxAniso, loadCtx, priority: 90 }),

    loadTex(loader, './assets/textures/wall_panel/diffuse.jpg', { repeat: [1.2, 1.2], colorSpace: THREE.SRGBColorSpace, anisotropy: maxAniso, loadCtx, priority: 90 }),
    loadTex(loader, './assets/textures/wall_panel/nor_gl.jpg', { repeat: [1.2, 1.2], colorSpace: THREE.NoColorSpace, anisotropy: maxAniso, loadCtx, priority: 90 }),
    loadTex(loader, './assets/textures/wall_panel/rough.jpg', { repeat: [1.2, 1.2], colorSpace: THREE.NoColorSpace, anisotropy: maxAniso, loadCtx, priority: 90 }),

    loadTex(loader, './assets/textures/exterior_concrete/diffuse.jpg', { colorSpace: THREE.SRGBColorSpace, anisotropy: maxAniso, loadCtx, priority: 88 }),
    loadTex(loader, './assets/textures/exterior_concrete/nor_gl.jpg', { colorSpace: THREE.NoColorSpace, anisotropy: maxAniso, loadCtx, priority: 88 }),
    loadTex(loader, './assets/textures/exterior_concrete/rough.jpg', { colorSpace: THREE.NoColorSpace, anisotropy: maxAniso, loadCtx, priority: 88 })
  ]);
  const bakedAO = bakedAOTail;

  const regularSeatMap = buildTintedMoquetteMap(seatDiff.image, 'regular', maxAniso);
  const prioritySeatMap = buildTintedMoquetteMap(seatDiff.image, 'priority', maxAniso);
  seatDiff.dispose();

  const stainless = buildSmoothBrushedStainless(maxAniso);

  const materials = {
    mat_seat_regular: new THREE.MeshStandardMaterial({
      map: regularSeatMap,
      normalMap: seatNor,
      normalScale: new THREE.Vector2(0.92, 0.92),
      roughnessMap: seatRough,
      roughness: 0.95,
      metalness: 0.02,
      aoMap: bakedAO,
      aoMapIntensity: aoIntensity,
      envMapIntensity: 0.55
    }),

    mat_seat_priority: new THREE.MeshStandardMaterial({
      map: prioritySeatMap,
      normalMap: seatNor,
      normalScale: new THREE.Vector2(0.92, 0.92),
      roughnessMap: seatRough,
      roughness: 0.95,
      metalness: 0.02,
      aoMap: bakedAO,
      aoMapIntensity: aoIntensity,
      envMapIntensity: 0.55
    }),

    // Medium-dark worn commuter vinyl floor: prevents clipping, highlights golden sunlight patches
    mat_floor: new THREE.MeshStandardMaterial({
      map: floorDiff,
      color: new THREE.Color('#5a574f'),
      normalMap: floorNor,
      normalScale: new THREE.Vector2(0.31, 0.31),
      roughnessMap: floorRough,
      roughness: 0.44,
      metalness: 0.06,
      aoMap: bakedAO,
      aoMapIntensity: Math.min(1.3, aoIntensity * 1.08),
      envMapIntensity: 0.95
    }),

    // Warm-balanced satin brushed stainless steel (reflects warm sun & sky cleanly without blowing out)
    mat_steel: new THREE.MeshStandardMaterial({
      map: stainless.map,
      color: new THREE.Color('#cfccc4'),
      roughnessMap: stainless.roughnessMap,
      bumpMap: stainless.bumpMap,
      bumpScale: 0.0028,
      roughness: 0.76,
      metalness: 0.76,
      aoMap: bakedAO,
      aoMapIntensity: aoIntensity * 0.85,
      envMapIntensity: 1.55
    }),

    mat_steel_dark: new THREE.MeshStandardMaterial({
      map: stainless.map,
      color: new THREE.Color('#8e8d88'),
      roughnessMap: stainless.roughnessMap,
      roughness: 0.74,
      metalness: 0.68,
      aoMap: bakedAO,
      aoMapIntensity: aoIntensity * 0.92,
      envMapIntensity: 1.25
    }),

    // Calibrated lived-in off-white melamine wall panels: readable texture & shadow gradation (zero clipping, zero dark concrete gloom!)
    mat_wall: new THREE.MeshStandardMaterial({
      map: wallDiff,
      color: new THREE.Color('#eae3d7'),
      normalMap: wallNor,
      normalScale: new THREE.Vector2(0.20, 0.20),
      roughnessMap: wallRough,
      roughness: 0.78,
      metalness: 0.02,
      aoMap: bakedAO,
      aoMapIntensity: aoIntensity * 1.0,
      envMapIntensity: 0.48
    }),

    // Arched daytime EMU600 ceiling: soft natural off-white paint catching warm floor bounce & AO depth
    mat_ceiling: new THREE.MeshStandardMaterial({
      map: wallDiff,
      color: new THREE.Color('#f2eee6'),
      normalMap: wallNor,
      normalScale: new THREE.Vector2(0.14, 0.14),
      roughnessMap: wallRough,
      roughness: 0.62,
      metalness: 0.04,
      aoMap: bakedAO,
      aoMapIntensity: aoIntensity * 0.92,
      envMapIntensity: 0.52
    }),

    mat_rubber: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1c1d20'),
      roughness: 0.86,
      metalness: 0.04,
      aoMap: bakedAO,
      aoMapIntensity: aoIntensity * 0.75,
      envMapIntensity: 0.5
    }),

    mat_lamp: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#eef3f0'),
      emissive: new THREE.Color(preset.fluorescent.emissiveColor),
      emissiveIntensity: preset.fluorescent.emissiveIntensity,
      roughness: 0.28,
      metalness: 0.0
    }),

    mat_accent_red: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#9c1e16'),
      roughness: 0.40,
      metalness: 0.10,
      aoMap: bakedAO,
      aoMapIntensity: aoIntensity * 0.7
    }),

    mat_exterior: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#969ca2'),
      roughness: 0.44,
      metalness: 0.74
    }),

    mat_strap_plastic: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#dfd9ce'),
      roughness: 0.46,
      metalness: 0.02,
      envMapIntensity: 0.5
    }),

    mat_glass: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#c8d9dd'),
      transparent: true,
      opacity: 0.12,
      roughness: 0.07,
      metalness: 0.22,
      envMapIntensity: 1.5,
      depthWrite: false,
      side: THREE.DoubleSide
    }),

    mat_exterior_concrete: new THREE.MeshStandardMaterial({
      map: concDiff,
      color: new THREE.Color('#b0aca2'),
      normalMap: concNor,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: concRough,
      roughness: 0.92,
      metalness: 0.02
    }),

    mat_door_steel: new THREE.MeshStandardMaterial({
      map: stainless.map,
      color: new THREE.Color('#cbc8c0'),
      roughnessMap: stainless.roughnessMap,
      bumpMap: stainless.bumpMap,
      bumpScale: 0.0028,
      roughness: 0.75,
      metalness: 0.76,
      envMapIntensity: 1.55
    }),

    mat_door_rubber: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1c1d20'),
      roughness: 0.86,
      metalness: 0.04,
      envMapIntensity: 0.5
    }),

    mat_conn_lamp: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d4d0c4'),
      emissive: new THREE.Color('#d8e2dc'),
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.0
    })
  };

  // Clone AO-bearing interior materials once for mid cars (uses dedicated emu600_car_mid_ao.jpg — ZERO blocky UV1 seams!)
  const midMaterials = {};
  for (const [k, m] of Object.entries(materials)) {
    if (m.aoMap) {
      const mc = m.clone();
      mc.aoMap = bakedAOMid;
      midMaterials[k] = mc;
    } else {
      midMaterials[k] = m;
    }
  }

  function forEachMatPair(key, fn) {
    if (materials[key]) fn(materials[key]);
    if (midMaterials[key] && midMaterials[key] !== materials[key]) fn(midMaterials[key]);
  }

  function setAOIntensity(val) {
    for (const set of [materials, midMaterials]) {
      for (const [k, m] of Object.entries(set)) {
        if (!m.aoMap) continue;
        if (k === 'mat_floor') m.aoMapIntensity = Math.min(1.4, val * 1.08);
        else if (k === 'mat_wall') m.aoMapIntensity = Math.min(1.4, val * 1.05);
        else if (k === 'mat_steel') m.aoMapIntensity = val * 0.85;
        else m.aoMapIntensity = val;
      }
    }
  }

  function applyLightingState(st) {
    if (st.ao) setAOIntensity(st.ao.intensity);
    if (st.glass) {
      if (st.glass.color) materials.mat_glass.color.set(st.glass.color);
      materials.mat_glass.opacity = st.glass.opacity;
      materials.mat_glass.roughness = st.glass.roughness;
      materials.mat_glass.metalness = st.glass.metalness;
      materials.mat_glass.envMapIntensity = st.glass.envMapIntensity;
    }
    if (st.floorColor) {
      forEachMatPair('mat_floor', (m) => m.color.set(st.floorColor));
    }
    if (typeof st.floorRoughness === 'number') {
      forEachMatPair('mat_floor', (m) => { m.roughness = st.floorRoughness; });
    }
    // Keep accepted Day C / Night N1-N3 reflections identical on BOTH tail & mid cars!
    const isNight = Boolean(st.isNight);
    forEachMatPair('mat_steel', (m) => { m.envMapIntensity = isNight ? 1.85 : 1.55; });
    materials.mat_door_steel.envMapIntensity = isNight ? 1.85 : 1.55;
    forEachMatPair('mat_floor', (m) => { m.envMapIntensity = isNight ? 1.45 : 0.95; });
    forEachMatPair('mat_wall', (m) => { m.envMapIntensity = isNight ? 0.62 : 0.48; });
    forEachMatPair('mat_ceiling', (m) => { m.envMapIntensity = isNight ? 0.58 : 0.52; });
    forEachMatPair('mat_seat_regular', (m) => { m.envMapIntensity = isNight ? 0.68 : 0.55; });
    forEachMatPair('mat_seat_priority', (m) => { m.envMapIntensity = isNight ? 0.68 : 0.55; });

    // Connector caged lamp responds naturally to Day C / N1 / N2 / N3!
    const id = st.id || 'day_c';
    if (id === 'night_n2') {
      materials.mat_conn_lamp.emissive.set('#6d858c');
      materials.mat_conn_lamp.emissiveIntensity = 0.08;
    } else if (id === 'night_n2_red') {
      materials.mat_conn_lamp.emissive.set('#c41c14');
      materials.mat_conn_lamp.emissiveIntensity = 0.35;
    } else if (id === 'night_n3') {
      materials.mat_conn_lamp.emissive.set('#dcf4fb');
      materials.mat_conn_lamp.emissiveIntensity = 1.25;
    } else if (isNight) {
      materials.mat_conn_lamp.emissive.set('#bfd8e0');
      materials.mat_conn_lamp.emissiveIntensity = 0.45;
    } else {
      materials.mat_conn_lamp.emissive.set('#ece8dc');
      materials.mat_conn_lamp.emissiveIntensity = 0.42;
    }
  }

  return { materials, midMaterials, bakedAO, bakedAOMid, setAOIntensity, applyLightingState };
}
