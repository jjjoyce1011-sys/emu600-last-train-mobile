import * as THREE from 'three';

/**
 * Loads the 8 individual cropped vintage Taiwanese newspaper textures configured in
 * `config/puzzles.json` and places slightly folded 3D newspaper props cleanly on Car 5 & Car 6 seats.
 */
export async function loadNewspaperProps(scene, renderer, gameplayConfig, puzzlesConfig, loadCtx = null) {
  const texLoader = new THREE.TextureLoader();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const carCenters = gameplayConfig?.carriage?.carCenters || [];
  const carZ = (carIdx, localZ) => (carCenters[carIdx] ?? 0) + localZ;

  const root = new THREE.Group();
  root.name = 'V02_NewspaperProps_Group';
  scene.add(root);

  const items = [];
  const backMat = new THREE.MeshStandardMaterial({
    color: '#8f8470',
    roughness: 0.92,
    metalness: 0.02
  });

  // Shared thin folded newspaper geometry (3:2 vintage broadsheet fold, ~36cm x 24cm)
  const baseGeo = new THREE.BoxGeometry(0.36, 0.005, 0.24);
  const topPlaneGeo = new THREE.PlaneGeometry(0.356, 0.236, 4, 2);
  // Subtle natural paper curl across the fold crease so it sits organically on the cushion
  const posAttr = topPlaneGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    const arch = Math.cos((px / 0.178) * Math.PI * 0.5) * 0.004 + Math.sin(py * 16) * 0.0012;
    posAttr.setZ(i, arch);
  }
  topPlaneGeo.computeVertexNormals();
  topPlaneGeo.rotateX(-Math.PI / 2);

  const papersCfg = puzzlesConfig?.newspapers || [];
  await Promise.all(
    papersCfg.map(async (paper) => {
      const group = new THREE.Group();
      group.name = `Newspaper_${paper.id}`;

      let tex = null;
      try {
        tex = loadCtx && !loadCtx.legacyLoad
          ? await loadCtx.loadTexture(texLoader, `${paper.textureUrl}?v=p2c`, { priority: 38, weight: 0.5, stageLabel: '正在載入報紙與線索貼圖…' })
          : await texLoader.loadAsync(`${paper.textureUrl}?v=p2c`);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = maxAniso;
      } catch (err) {
        console.warn(`[NewspaperProps] Failed to load texture ${paper.textureUrl}:`, err);
      }

      // Slight warm paper legibility under dark-red lighting; bloodstained key papers stay authentically grounded
      const topMat = new THREE.MeshStandardMaterial({
        map: tex,
        color: new THREE.Color('#e4dac8'),
        emissive: new THREE.Color(paper.hasBloodstain ? '#2c1510' : '#1f1a14'),
        emissiveIntensity: paper.hasBloodstain ? 0.36 : 0.26,
        roughness: 0.86,
        metalness: 0.02
      });

      const sheetBase = new THREE.Mesh(baseGeo, backMat);
      sheetBase.position.y = 0.0025;
      sheetBase.castShadow = false;
      sheetBase.receiveShadow = true;

      const sheetTop = new THREE.Mesh(topPlaneGeo, topMat);
      sheetTop.position.y = 0.0062;
      sheetTop.castShadow = false;
      sheetTop.receiveShadow = true;

      group.add(sheetBase, sheetTop);

      const p = paper.placement || {};
      const isRight = (p.side ?? 1) > 0;
      const worldZ = carZ(paper.carIndex, p.localZ ?? 0);
      // Exact EMU600 sloped seat cushion alignment (+0.054 rad left, -0.054 rad right)
      group.rotation.order = 'ZXY';
      group.position.set(p.x ?? (isRight ? 1.06 : -1.06), p.y ?? 0.464, worldZ);
      group.rotation.set(
        0,
        (isRight ? -Math.PI / 2 : Math.PI / 2) + (p.yawJitter ?? 0),
        isRight ? -0.054 : 0.054
      );

      root.add(group);
      items.push({
        cfg: paper,
        worldZ,
        group,
        topMat,
        textureLoaded: Boolean(tex)
      });
    })
  );

  function update(playerZ, visibleInCampaign) {
    root.visible = Boolean(visibleInCampaign);
    if (!visibleInCampaign) return;
    for (const item of items) {
      item.group.visible = Math.abs(playerZ - item.worldZ) < 28;
    }
  }

  return {
    root,
    items,
    update,
    getLoadedCount: () => items.filter((it) => it.textureLoaded).length
  };
}
