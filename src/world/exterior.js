import * as THREE from 'three';
import { makeRoute, routeLength } from './tainanRoute.js?v=v02p6d';

function loadPanoTex(loader, path, anisotropy, loadCtx = null) {
  const applyTex = (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.MirroredRepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = anisotropy;
    tex.needsUpdate = true;
    return tex;
  };
  if (loadCtx && !loadCtx.legacyLoad) {
    return loadCtx.loadTexture(loader, path, { priority: 70, weight: 1, stageLabel: '正在載入沿線外景與材質…' }).then(applyTex);
  }
  return new Promise((resolve, reject) => {
    loader.load(
      path,
      (tex) => resolve(applyTex(tex)),
      undefined,
      (err) => reject(new Error(`載入全景圖失敗：${path} (${err?.message || err})`))
    );
  });
}

function createHazardStripeTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d8b028';
  ctx.fillRect(0, 0, 128, 256);
  ctx.fillStyle = '#1b1b1a';
  for (let y = -128; y < 384; y += 44) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y + 60);
    ctx.lineTo(128, y + 82);
    ctx.lineTo(0, y + 22);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createKmPostTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 192;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e7e4dc';
  ctx.fillRect(0, 0, 128, 192);
  ctx.strokeStyle = '#333';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 120, 184);
  ctx.fillStyle = '#1a1b1d';
  ctx.textAlign = 'center';
  ctx.font = 'bold 54px system-ui, sans-serif';
  ctx.fillText('356', 64, 84);
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.fillText('K', 64, 134);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Far photographic skyline, mid-distance 3D route, near railway infrastructure.
export async function buildTainanExterior(scene, renderer, materialLib, loadCtx = null) {
  const loader = new THREE.TextureLoader();
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const [westPano, eastPano] = await Promise.all([
    loadPanoTex(loader, './assets/panorama/tainan_west_sunlit.jpg', maxAniso, loadCtx),
    loadPanoTex(loader, './assets/panorama/tainan_east_frontlit.jpg', maxAniso, loadCtx)
  ]);

  const root = new THREE.Group();
  root.name = 'TainanExteriorRealistic';
  scene.add(root);
  const route = makeRoute(renderer);
  root.add(route.root);

  // Full 360-degree curved cylindrical Tainan countryside wrap (ZERO side gaps, ZERO clipped bottom apron!)
  function makePanoArc(tex, side) {
    // Open cylinder half-arc covering a full 176 degrees on each side of the train
    const radius = 58;
    const height = 46;
    const thetaStart = side < 0 ? -Math.PI * 0.98 : Math.PI * 0.02;
    const thetaLength = Math.PI * 0.96;
    const geo = new THREE.CylinderGeometry(radius, radius, height, 40, 1, true, thetaStart, thetaLength);

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      fog: false,
      uniforms: {
        uMap: { value: tex },
        uTravel: { value: 0 },
        uTint: { value: new THREE.Color(side < 0 ? '#fff9f0' : '#f7f9fc') },
        uBrightness: { value: side < 0 ? 1.06 : 1.0 }
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uTravel;
        uniform vec3 uTint;
        uniform float uBrightness;
        varying vec2 vUv;
        void main() {
          // Derivatives from the unwrapped UV avoid a dark mip line at the join.
          // The skyline moves slowly, while the sky stays fixed relative to the train.
          vec2 field = vec2((vUv.x - .5) * 1.85 + .5 + uTravel, vUv.y);
          vec2 dx = dFdx(field), dy = dFdy(field);
          vec2 uv = vec2(fract(field.x) * .92, field.y);
          vec4 col = textureGrad(uMap, uv, dx, dy);
          if (uv.x < .08) {
            vec4 end = textureGrad(uMap, uv + vec2(.92, 0.), dx, dy);
            col = mix(end, col, smoothstep(.0,.08,uv.x));
          }
          vec4 sky = texture2D(uMap, vec2((vUv.x - .5) * 1.5 + .58, vUv.y));
          col = mix(col, sky, smoothstep(.545,.64,vUv.y));
          // Gently feather top edge into real HDRI sky above; keep lower rice fields 100% solid!
          float topFade = 1.0 - smoothstep(0.84, 0.995, vUv.y);
          gl_FragColor = vec4(col.rgb * uTint * uBrightness, topFade);
        }
      `
    });
    const mesh = new THREE.Mesh(geo, mat);
    // Match the tree line to the outer edge of the fields.
    mesh.position.set(0, 0.45, -2.0);
    return mesh;
  }

  const westCurtain = makePanoArc(westPano, -1);
  const eastCurtain = makePanoArc(eastPano, 1);
  root.add(westCurtain, eastCurtain);

  // Scrollable near-field 3D railway parallax corridor
  const scroller = new THREE.Group();
  root.add(scroller);

  const concreteMat = materialLib.materials.mat_exterior_concrete;
  const ballastMat = new THREE.MeshStandardMaterial({ color: '#5b564e', roughness: 0.96, metalness: 0.02 });
  const railMat = new THREE.MeshStandardMaterial({ color: '#6f6a64', metalness: 0.82, roughness: 0.34 });
  const tieMat = new THREE.MeshStandardMaterial({ color: '#8a857c', roughness: 0.92 });
  const hazardMat = new THREE.MeshStandardMaterial({ map: createHazardStripeTexture(), roughness: 0.65 });
  const kmMat = new THREE.MeshStandardMaterial({ map: createKmPostTexture(), roughness: 0.62 });
  const porcelainMat = new THREE.MeshStandardMaterial({ color: '#c8d0d2', roughness: 0.22, metalness: 0.05 });

  // Compact ground shoulder directly under the track embankment only (never clips the distant panorama!)
  const apronMat = new THREE.MeshStandardMaterial({ color: '#4f5a33', roughness: 0.95 });
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(15.5, 220), apronMat);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, -1.72, -2);
  scroller.add(apron);

  // Track ballast bed + concrete embankment retaining wall
  const ballast = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.72, 220), ballastMat);
  ballast.position.set(0, -1.36, -2);
  scroller.add(ballast);

  for (const sx of [-5.45, 5.45]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.96, 220), concreteMat);
    wall.position.set(sx, -1.10, -2);
    scroller.add(wall);
  }

  // Parallel adjacent railway tracks (rails + instanced concrete sleepers)
  for (const rx of [-4.22, -3.15, 3.15, 4.22]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.14, 220), railMat);
    rail.position.set(rx, -0.92, -2);
    scroller.add(rail);
  }
  const tieGeo = new THREE.BoxGeometry(1.75, 0.11, 0.22);
  const tieZs = [];
  for (let z = -90; z <= 90; z += 0.9) tieZs.push(z);
  const tieInst = new THREE.InstancedMesh(tieGeo, tieMat, tieZs.length * 2);
  const dummy = new THREE.Object3D();
  let ti = 0;
  for (const tz of tieZs) {
    for (const tx of [-3.68, 3.68]) {
      dummy.position.set(tx, -0.99, tz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tieInst.setMatrixAt(ti++, dummy.matrix);
    }
  }
  scroller.add(tieInst);

  // Authentic Taiwanese Railway Overhead Catenary / Concrete Utility Poles (InstancedMesh)
  const polePositions = [];
  for (let z = -96; z <= 96; z += 16) {
    polePositions.push({ x: -7.8, z });
    polePositions.push({ x: 8.2, z: z + 7 });
  }
  const poleGeo = new THREE.CylinderGeometry(0.115, 0.175, 8.8, 10);
  const stripeGeo = new THREE.CylinderGeometry(0.162, 0.172, 1.35, 10);
  const armGeo = new THREE.BoxGeometry(1.85, 0.095, 0.11);
  const insGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.20, 8);

  const poleInst = new THREE.InstancedMesh(poleGeo, concreteMat, polePositions.length);
  const stripeInst = new THREE.InstancedMesh(stripeGeo, hazardMat, polePositions.length);
  const armInst = new THREE.InstancedMesh(armGeo, concreteMat, polePositions.length);
  const insInst = new THREE.InstancedMesh(insGeo, porcelainMat, polePositions.length * 2);

  polePositions.forEach((p, i) => {
    dummy.position.set(p.x, 2.75, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    // Classic Taiwan yellow-black hazard stripe near pole base
    dummy.position.set(p.x, 0.35, p.z);
    dummy.updateMatrix();
    stripeInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(p.x, 6.25, p.z);
    dummy.updateMatrix();
    armInst.setMatrixAt(i, dummy.matrix);

    for (const [k, ox] of [[-0.68, -0.68], [0.68, 0.68]].entries()) {
      dummy.position.set(p.x + ox[0], 6.38, p.z);
      dummy.updateMatrix();
      insInst.setMatrixAt(i * 2 + k, dummy.matrix);
    }
  });
  scroller.add(poleInst, stripeInst, armInst, insInst);

  // Sagging overhead black power & catenary lines
  const wireVerts = [];
  for (const [sideX, zOff] of [[-7.8, 0], [8.2, 7]]) {
    for (let z = -96; z < 96; z += 16) {
      for (const ox of [-0.68, 0.68]) {
        const segs = 7;
        for (let s = 0; s < segs; s++) {
          const t0 = s / segs;
          const t1 = (s + 1) / segs;
          const sag0 = Math.sin(t0 * Math.PI) * 0.52;
          const sag1 = Math.sin(t1 * Math.PI) * 0.52;
          wireVerts.push(
            sideX + ox, 6.45 - sag0, z + zOff + t0 * 16,
            sideX + ox, 6.45 - sag1, z + zOff + t1 * 16
          );
        }
      }
    }
  }
  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
  const wires = new THREE.LineSegments(
    wireGeo,
    new THREE.LineBasicMaterial({ color: '#1f1e1d', transparent: true, opacity: 0.78 })
  );
  scroller.add(wires);

  // Authentic TRA-style white kilometer marker posts along track embankment
  const kmPostGeo = new THREE.BoxGeometry(0.06, 0.56, 0.34);
  const markers = [];
  for (const [kx, kz] of [[-5.75, 2.2], [5.75, -18.0]]) {
    const km = new THREE.Mesh(kmPostGeo, kmMat);
    km.position.set(kx, -0.15, kz);
    scroller.add(km);
    markers.push({km,kz});
  }

  let cruiseSpeed = 0;
  let distance = 0;
  let anchorZ = 0;
  const mod = THREE.MathUtils.euclideanModulo;

  function place() {
    const day = route.root.visible;
    // Preserve the original dark corridor and the independently moving station.
    const local = day ? distance - anchorZ : distance;
    const poles = mod(local,16);
    scroller.position.z = anchorZ + poles;
    tieInst.position.z = day ? mod(local,.9) - poles : 0;
    for (const {km,kz} of markers) {
      km.position.z = day ? mod(local+kz+80,160)-80-poles : kz;
    }
    if (!day) return;
    route.place(distance,anchorZ);
    westCurtain.position.z = eastCurtain.position.z = anchorZ - 2;
    const phase = mod(local,routeLength) / routeLength;
    westCurtain.material.uniforms.uTravel.value = -phase;
    eastCurtain.material.uniforms.uTravel.value = phase;
  }
  place();
  return {
    root,
    setAnchorZ(zVal) {
      anchorZ = zVal;
      place();
    },
    setNightMode(isNight) {
      route.root.visible = westCurtain.visible = eastCurtain.visible = apron.visible = !isNight;
      place();
    },
    setCruiseSpeed(v) {
      cruiseSpeed = v;
    },
    update(dt) {
      if (cruiseSpeed <= .01 || !root.visible) return;
      // 2880 m is a common multiple of the route, marker, pole and sleeper pitches.
      distance = (distance + cruiseSpeed * dt) % (routeLength * 9);
      place();
    }
  };
}
