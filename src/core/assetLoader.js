import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const ASSET_CACHE_VERSION = 'v02p6e';
export const GIANT_HAND_MODEL_URL = `./assets/props/black_giant_hand.glb?v=${ASSET_CACHE_VERSION}`;

export function withAssetVersion(url, version = ASSET_CACHE_VERSION) {
  if (!url || typeof url !== 'string') return url;
  if (url.includes('?')) return url;
  return `${url}?v=${version}`;
}

/**
 * Exact SkeletonUtils.clone equivalent for self-contained SkinnedMesh hierarchies:
 * clones the scene graph, rebinds every SkinnedMesh to its own newly cloned Skeleton/Bones
 * with cloned boneInverses and bindMatrix, and assigns an independent caller-provided material.
 */
export function cloneSkinnedHand(template, material = null) {
  if (!template?.scene) return null;
  const source = template.scene;
  source.updateMatrixWorld(true);

  const clone = source.clone(true);
  const sourceToClone = new Map();
  const cloneToSource = new Map();

  const mapPair = (srcNode, dstNode) => {
    sourceToClone.set(srcNode, dstNode);
    cloneToSource.set(dstNode, srcNode);
    const len = Math.min(srcNode.children.length, dstNode.children.length);
    for (let i = 0; i < len; i++) {
      mapPair(srcNode.children[i], dstNode.children[i]);
    }
  };
  mapPair(source, clone);

  clone.traverse((node) => {
    if (node.isSkinnedMesh) {
      const srcMesh = cloneToSource.get(node);
      if (srcMesh?.skeleton) {
        const clonedBones = srcMesh.skeleton.bones.map((bone) => sourceToClone.get(bone) || bone);
        const boneInverses = srcMesh.skeleton.boneInverses.map((inv) => inv.clone());
        node.bind(new THREE.Skeleton(clonedBones, boneInverses), srcMesh.bindMatrix.clone());
      }
    }
    if (node.isMesh) {
      if (material) node.material = material;
      node.castShadow = false;
      node.receiveShadow = true;
      node.frustumCulled = false;
    }
  });

  return clone;
}

/**
 * Priority-based controlled-concurrency download coordinator with:
 *  - URL-level in-flight ArrayBuffer deduplication (eliminates duplicate GLB fetches)
 *  - Single-fetch, single-parse shared black_giant_hand.glb template
 *  - Real byte/item progress reporting (zero fake timer progress)
 *  - Clean legacyLoad rollback switch (?legacyLoad=1)
 */
export function createLoadCoordinator({
  maxConcurrency = 5,
  legacyLoad = false,
  expectedVisualWeight = 53.0,
  onProgress = null
} = {}) {
  const effectiveMax = legacyLoad ? Infinity : Math.max(1, Number(maxConcurrency) || 5);
  const queue = [];
  let activeCount = 0;
  let seq = 0;

  const bufferCache = new Map();
  let giantHandTemplatePromise = null;
  let giantHandTemplate = null;
  let sharedGltfLoader = null;

  // Real progress accounting (strictly derived from real completed/streamed items)
  let configDone = 0;
  let configTotal = 5;
  const visualItems = new Map(); // id -> { weight, fraction, done }
  let phasePctOverride = null; // used ONLY for final shader-warmup & ready milestones
  let currentStage = '正在讀取設定檔…';
  let lastReportedPct = 0;
  const stats = {
    legacyLoad,
    maxConcurrency: effectiveMax,
    dedupHits: 0,
    networkRequests: 0,
    giantHandFetches: 0,
    giantHandParses: 0
  };

  function getGltfLoader() {
    if (!sharedGltfLoader) sharedGltfLoader = new GLTFLoader();
    return sharedGltfLoader;
  }

  function computeRealPct() {
    if (typeof phasePctOverride === 'number') {
      return Math.max(lastReportedPct, Math.min(100, Math.round(phasePctOverride)));
    }
    const cfgPart = configTotal > 0 ? (Math.min(configDone, configTotal) / configTotal) * 4 : 4;
    let regWeight = 0;
    let doneWeight = 0;
    for (const item of visualItems.values()) {
      regWeight += item.weight;
      doneWeight += item.weight * Math.max(0, Math.min(1, item.fraction));
    }
    const denom = Math.max(expectedVisualWeight, regWeight, 1);
    const visPart = (doneWeight / denom) * 89; // 4% .. 93%
    return Math.max(lastReportedPct, Math.min(93, Math.round(cfgPart + visPart)));
  }

  function emitProgress(stageLabel = null) {
    if (stageLabel) currentStage = stageLabel;
    const pct = computeRealPct();
    lastReportedPct = pct;
    if (typeof onProgress === 'function') {
      let completedCount = 0;
      for (const item of visualItems.values()) {
        if (item.done) completedCount++;
      }
      onProgress({
        pct,
        stage: currentStage,
        completedVisual: completedCount,
        totalVisual: visualItems.size
      });
    }
  }

  function trackVisualItem(key, weight = 1, stageLabel = null) {
    if (visualItems.has(key)) return visualItems.get(key);
    const rec = { weight: Math.max(0.1, weight), fraction: 0, done: false };
    visualItems.set(key, rec);
    if (stageLabel) emitProgress(stageLabel);
    return rec;
  }

  function updateVisualItem(key, fraction, stageLabel = null) {
    const rec = visualItems.get(key);
    if (!rec) return;
    const next = Math.max(rec.fraction, Math.min(1, Number(fraction) || 0));
    if (next > rec.fraction || (next >= 1 && !rec.done)) {
      rec.fraction = next;
      if (next >= 1) rec.done = true;
      emitProgress(stageLabel);
    }
  }

  function pumpQueue() {
    while (activeCount < effectiveMax && queue.length > 0) {
      queue.sort((a, b) => (b.priority - a.priority) || (a.seq - b.seq));
      const job = queue.shift();
      activeCount++;
      Promise.resolve()
        .then(job.fn)
        .then(job.resolve, job.reject)
        .finally(() => {
          activeCount--;
          pumpQueue();
        });
    }
  }

  function enqueue(fn, priority = 50) {
    if (legacyLoad) return Promise.resolve().then(fn);
    return new Promise((resolve, reject) => {
      queue.push({ fn, priority, seq: ++seq, resolve, reject });
      pumpQueue();
    });
  }

  async function fetchJson(url) {
    const finalUrl = legacyLoad ? url : withAssetVersion(url);
    const fetchOpts = legacyLoad ? { cache: 'no-store' } : { cache: 'default' };
    const res = await fetch(finalUrl, fetchOpts);
    if (!res.ok) throw new Error(`無法載入設定檔：${url} (${res.status})`);
    const data = await res.json();
    configDone++;
    emitProgress('正在讀取設定檔…');
    return data;
  }

  async function readResponseWithProgress(res, trackKey, stageLabel) {
    const total = Number(res.headers?.get('content-length')) || 0;
    if (!res.body || typeof res.body.getReader !== 'function' || total <= 0) {
      const buf = await res.arrayBuffer();
      updateVisualItem(trackKey, 1, stageLabel);
      return buf;
    }
    const reader = res.body.getReader();
    const chunks = [];
    let loaded = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        updateVisualItem(trackKey, Math.min(0.99, loaded / total), stageLabel);
      }
    }
    const out = new Uint8Array(loaded);
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }
    updateVisualItem(trackKey, 1, stageLabel);
    return out.buffer;
  }

  function fetchArrayBuffer(url, { priority = 50, weight = 1, stageLabel = '正在載入 3D 車廂與場景資源…' } = {}) {
    const finalUrl = legacyLoad ? url : withAssetVersion(url);
    const cacheKey = finalUrl;
    if (!legacyLoad && bufferCache.has(cacheKey)) {
      stats.dedupHits++;
      return bufferCache.get(cacheKey);
    }
    const trackKey = `buf:${cacheKey}`;
    trackVisualItem(trackKey, weight);
    const p = enqueue(async () => {
      stats.networkRequests++;
      const res = await fetch(finalUrl, legacyLoad ? { cache: 'no-store' } : { cache: 'default' });
      if (!res.ok) throw new Error(`無法載入資源：${finalUrl} (${res.status})`);
      return readResponseWithProgress(res, trackKey, stageLabel);
    }, priority);
    if (!legacyLoad) bufferCache.set(cacheKey, p);
    return p;
  }

  async function loadGltf(url, { priority = 50, weight = 1, stageLabel = '正在載入車廂與角色模型…' } = {}) {
    const buf = await fetchArrayBuffer(url, { priority, weight, stageLabel });
    const baseDir = url.slice(0, url.lastIndexOf('/') + 1);
    return getGltfLoader().parseAsync(buf.slice(0), baseDir);
  }

  function loadTexture(loader, url, { priority = 60, weight = 1, stageLabel = '正在載入材質與貼圖…' } = {}) {
    const finalUrl = legacyLoad ? url : withAssetVersion(url);
    const trackKey = `tex:${finalUrl}`;
    trackVisualItem(trackKey, weight);
    return enqueue(
      () =>
        new Promise((resolve, reject) => {
          stats.networkRequests++;
          loader.load(
            finalUrl,
            (tex) => {
              updateVisualItem(trackKey, 1, stageLabel);
              resolve(tex);
            },
            undefined,
            (err) => reject(new Error(`載入貼圖失敗：${finalUrl} (${err?.message || err})`))
          );
        }),
      priority
    );
  }

  function loadHdr(hdrLoader, url, { priority = 100, weight = 5, stageLabel = '正在載入環境光影與材質…' } = {}) {
    const finalUrl = legacyLoad ? url : withAssetVersion(url);
    const trackKey = `hdr:${finalUrl}`;
    trackVisualItem(trackKey, weight);
    return enqueue(
      () =>
        new Promise((resolve, reject) => {
          stats.networkRequests++;
          hdrLoader.load(
            finalUrl,
            (tex) => {
              updateVisualItem(trackKey, 1, stageLabel);
              resolve(tex);
            },
            (xhr) => {
              if (xhr && xhr.lengthComputable && xhr.total > 0) {
                updateVisualItem(trackKey, Math.min(0.99, xhr.loaded / xhr.total), stageLabel);
              }
            },
            (err) => reject(new Error(`載入環境光影失敗：${finalUrl} (${err?.message || err})`))
          );
        }),
      priority
    );
  }

  function loadGiantHandTemplate({ priority = 40 } = {}) {
    if (giantHandTemplate) return Promise.resolve(giantHandTemplate);
    if (giantHandTemplatePromise) return giantHandTemplatePromise;

    giantHandTemplatePromise = (async () => {
      stats.giantHandFetches++;
      const buf = await fetchArrayBuffer(GIANT_HAND_MODEL_URL, {
        priority,
        weight: 1,
        stageLabel: '正在載入車廂與角色模型…'
      });
      stats.giantHandParses++;
      const parsed = await getGltfLoader().parseAsync(buf.slice(0), './assets/props/');
      let geometry = null;
      let boneCount = 0;
      parsed.scene.updateMatrixWorld(true);
      parsed.scene.traverse((obj) => {
        if (obj.isMesh && !geometry) {
          geometry = obj.geometry;
        }
        if (obj.isBone) boneCount++;
      });
      giantHandTemplate = {
        scene: parsed.scene,
        animations: parsed.animations || [],
        geometry,
        boneCount,
        clipNames: (parsed.animations || []).map((c) => c.name)
      };
      return giantHandTemplate;
    })().catch((err) => {
      giantHandTemplatePromise = null;
      throw err;
    });

    return giantHandTemplatePromise;
  }

  function setMilestone(stageLabel, pct) {
    phasePctOverride = pct;
    emitProgress(stageLabel);
  }

  function releaseTemporaryBuffers() {
    // Free cached raw GLB ArrayBuffers once all boot parse calls have completed
    bufferCache.clear();
  }

  return {
    legacyLoad,
    maxConcurrency: effectiveMax,
    stats,
    enqueue,
    fetchJson,
    fetchArrayBuffer,
    loadGltf,
    loadTexture,
    loadHdr,
    loadGiantHandTemplate,
    cloneSkinnedHand,
    setMilestone,
    releaseTemporaryBuffers
  };
}
