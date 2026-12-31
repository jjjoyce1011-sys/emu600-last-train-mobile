import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Generates crisp, legible high-resolution Taiwanese evening newspaper texture (zero AI gibberish).
 */
function createNewspaperTexture(anisotropy) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#ddd6c5';
  ctx.fillRect(0, 0, 512, 384);

  // Subtle paper newsprint grain & water stain
  ctx.fillStyle = 'rgba(135, 118, 88, 0.24)';
  ctx.beginPath();
  ctx.arc(385, 86, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(140, 290, 68, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#252420';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 16, 476, 352);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(18, 66);
  ctx.lineTo(494, 66);
  ctx.stroke();

  ctx.fillStyle = '#1b1a17';
  ctx.font = 'bold 28px serif';
  ctx.fillText('南 台 晚 報', 34, 52);
  ctx.font = '15px sans-serif';
  ctx.fillStyle = '#4a453c';
  ctx.fillText('地方社會版　｜　星期四（水漬暈開）', 220, 50);

  ctx.fillStyle = '#151412';
  ctx.font = 'bold 26px serif';
  ctx.fillText('山線末班車提早收班', 34, 112);
  ctx.font = 'bold 19px serif';
  ctx.fillText('雨停後疑見濕透黃雨衣旅客問路', 34, 144);

  // Faux photo box
  ctx.fillStyle = '#53524d';
  ctx.fillRect(34, 166, 175, 145);
  ctx.fillStyle = '#33322e';
  ctx.fillRect(42, 174, 159, 129);
  ctx.fillStyle = '#8b7b43';
  ctx.fillRect(108, 210, 28, 72);

  // Body lines
  ctx.fillStyle = '#2c2b28';
  ctx.font = '14px serif';
  const lines = [
    '本報訊：山線末班區間車昨晚因天候',
    '異常提早收班。值班站務員受訪表示，',
    '大雨停歇後，月台出口仍有一名身穿',
    '濕透黃色雨衣之民眾前來詢問班次，',
    '隨即轉身步入濃霧方向不見蹤影。',
    '鐵路局呼籲夜間乘車旅客留意廣播，',
    '切勿於偏遠無人小站逗留……'
  ];
  lines.forEach((l, i) => ctx.fillText(l, 224, 186 + i * 22));

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

/**
 * Generates authentic photocopied Taiwanese Missing Persons poster ("尋人啟事")
 * with penciled note at bottom ("請先問，他們有幾個人。").
 */
function createMissingPosterTexture(anisotropy) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 680;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#e7e4dc';
  ctx.fillRect(0, 0, 512, 680);

  // Photocopy edge noise
  ctx.strokeStyle = '#1d1d1b';
  ctx.lineWidth = 8;
  ctx.strokeRect(24, 24, 464, 632);

  // Header bar
  ctx.fillStyle = '#1d1d1b';
  ctx.fillRect(36, 38, 440, 86);
  ctx.fillStyle = '#f2efe8';
  ctx.font = 'bold 54px serif';
  ctx.textAlign = 'center';
  ctx.fillText('尋 人 啟 事', 256, 100);

  ctx.fillStyle = '#22211e';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('急徵望雲步道口當日下午行車紀錄', 256, 166);

  // Halftone-style photocopied group silhouette frame
  ctx.fillStyle = '#40403d';
  ctx.fillRect(72, 192, 368, 220);
  ctx.fillStyle = '#252624';
  ctx.fillRect(82, 202, 348, 200);
  // 4 hiker silhouettes + faint 5th ambiguity at far edge
  ctx.fillStyle = '#9b9890';
  for (const hx of [150, 215, 285, 350]) {
    ctx.beginPath();
    ctx.arc(hx, 274, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(hx - 20, 296, 40, 82);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = '#1e1d1a';
  ctx.font = '20px serif';
  const body = [
    '四名登山隊員原定搭乘山線末班車返家，',
    '最後聯絡時間為當日傍晚，至今仍無音訊。',
    '若有目擊者或保留當日行車畫面者，',
    '懇請儘速與家屬或當地派出所聯繫。'
  ];
  body.forEach((l, i) => ctx.fillText(l, 52, 456 + i * 32));

  // Penciled handwritten warning at the bottom
  ctx.fillStyle = '#4a4742';
  ctx.font = 'italic 23px serif';
  ctx.fillText('「請先問，他們有幾個人。」', 98, 616);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

/**
 * Loads & places all Act 3 Night Props (after passengers vanish):
 *   - Hiking backpack w/ peeking flashlight on Car 3 right seat (Z=-27.1)
 *   - Forged crowbar on Car 3 left aisle floor (Z=-32.95)
 *   - Commuter tote w/ wet ticket on Car 3 left seat (Z=-25.55)
 *   - Left-behind jacket/cup/umbrella cluster on Car 3 left seat (Z=-32.05)
 *   - Folded evening newspaper on Car 3 left seat (Z=-28.9)
 *   - Flush wall-mounted "尋人啟事" flyer on Car 3 right wall panel (Z=-23.5, ZERO floating!)
 */
export async function loadAct3Props(scene, renderer, gameplayConfig, loadCtx = null) {
  const loader = new GLTFLoader();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const loadProp = (url) =>
    loadCtx && !loadCtx.legacyLoad
      ? loadCtx.loadGltf(url, { priority: 50, weight: 0.5, stageLabel: '正在載入互動道具模型…' })
      : loader.loadAsync(url);

  const [
    backpackGltf,
    crowbarGltf,
    toteGltf,
    miscGltf,
    newsGltf,
    posterGltf
  ] = await Promise.all([
    loadProp('./assets/props/hiking_backpack.glb'),
    loadProp('./assets/props/crowbar.glb'),
    loadProp('./assets/props/belongings_tote.glb'),
    loadProp('./assets/props/belongings_misc.glb'),
    loadProp('./assets/props/newspaper_prop.glb'),
    loadProp('./assets/props/missing_poster.glb')
  ]);

  const nightPropsGroup = new THREE.Group();
  nightPropsGroup.name = 'Act3NightPropsGroup';
  nightPropsGroup.visible = false; // Appears instantaneously when Car 3 shifts from Day -> Night!
  scene.add(nightPropsGroup);

  const prep = (gltf) => {
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
    });
    return gltf.scene;
  };

  const SEAT_Y = 0.445;
  const carCenters = gameplayConfig?.carriage?.carCenters || [0.0, -15.8, -31.6, -47.4];
  const car3Z = (localZ) => (carCenters[2] ?? -31.6) + localZ;

  // 1. Hiking Backpack (Car 3 right seat)
  const backpack = prep(backpackGltf);
  backpack.position.set(1.04, SEAT_Y, car3Z(gameplayConfig.acts.act3Backpack.localZ));
  backpack.rotation.y = -Math.PI / 2 - 0.14;
  nightPropsGroup.add(backpack);

  const backpackTorchMeshes = [];
  backpack.traverse((o) => {
    if (o.isMesh && o.name.startsWith('torch_')) backpackTorchMeshes.push(o);
  });

  // 2. Crowbar (Car 3 left aisle floor)
  const crowbar = prep(crowbarGltf);
  crowbar.scale.setScalar(1.22);
  crowbar.position.set(gameplayConfig.acts.act3Crowbar.x, 0.008, car3Z(gameplayConfig.acts.act3Crowbar.localZ));
  crowbar.rotation.y = 0.72;
  nightPropsGroup.add(crowbar);

  // 3. Commuter Tote Bag w/ peeking ticket (Car 3 left seat)
  const tote = prep(toteGltf);
  tote.position.set(-1.02, SEAT_Y, car3Z(3.25));
  tote.rotation.y = Math.PI / 2 + 0.18;
  nightPropsGroup.add(tote);

  // 4. Misc Left-Behind Commuter Cluster (Car 3 left seat)
  const misc = prep(miscGltf);
  misc.position.set(-1.00, SEAT_Y, car3Z(-3.25));
  misc.rotation.y = Math.PI / 2 - 0.1;
  nightPropsGroup.add(misc);

  // 5. Folded Evening Newspaper (BUG-06 FIX: centered on left bench at X=-1.08, flush on +3.05° sloped cushion!)
  // Seat cushion surface at X=-1.08 is Y=0.4565m; newspaper_prop.glb local minY=+0.006m -> Y=0.4535m rests cleanly on top.
  const news = prep(newsGltf);
  const newsTex = createNewspaperTexture(maxAniso);
  newsTex.flipY = false;
  news.traverse((o) => {
    if (!o.isMesh) return;
    o.material = new THREE.MeshStandardMaterial({
      map: newsTex,
      color: new THREE.Color('#c8c4bc'),
      roughness: 0.92,
      metalness: 0.02
    });
  });
  news.rotation.order = 'ZXY';
  news.position.set(-1.08, 0.4535, car3Z(-1.45));
  news.rotation.set(0, Math.PI / 2 + 0.22, 0.054);
  nightPropsGroup.add(news);

  // 6. Flush Wall-Mounted Missing Poster ("尋人啟事") on Car 3 Left Front Bulkhead Wall
  // Positioned cleanly at X=-1.04 (clear of both the -0.64 intercom and Door 3A doorway!)
  const poster = prep(posterGltf);
  const posterTex = createMissingPosterTexture(maxAniso);
  posterTex.flipY = false;
  poster.traverse((o) => {
    if (!o.isMesh) return;
    if (o.name.includes('poster')) {
      o.material = new THREE.MeshStandardMaterial({
        map: posterTex,
        color: new THREE.Color('#c2bfb7'),
        roughness: 0.90,
        metalness: 0.02,
        polygonOffset: true,
        polygonOffsetFactor: -2
      });
    }
  });
  poster.position.set(-1.11, 1.74, car3Z(-7.072));
  poster.rotation.y = 0;
  nightPropsGroup.add(poster);

  // Subtle floor/seat marker glow ring (barely visible, only to help guide player to Car 3 empty seat in daytime)
  const emptySeatGuide = new THREE.Group();
  emptySeatGuide.visible = false;
  scene.add(emptySeatGuide);

  return {
    nightPropsGroup,
    backpack,
    crowbar,
    tote,
    misc,
    news,
    poster,
    setNightVisible(isNight) {
      nightPropsGroup.visible = Boolean(isNight);
    },
    setCrowbarCollected(flag) {
      crowbar.visible = !flag;
    },
    setBackpackTorchTaken(flag) {
      for (const m of backpackTorchMeshes) m.visible = !flag;
    }
  };
}
