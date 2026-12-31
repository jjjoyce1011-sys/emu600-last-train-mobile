import * as THREE from 'three';
import { createCinematicPost } from './world/cinematicPost.js?v=v02p6e';
import { createCar8Apparition } from './world/car8Apparition.js?v=v02p6c';
import { createLightingRig } from './world/lighting.js?v=v02p6b2';
import { createRealisticMaterialLibrary } from './world/pbrLibrary.js?v=bug08';
import { buildTainanExterior } from './world/exterior.js?v=v02p6d';
import { loadEMU600CarriagePool } from './world/carriagePool.js?v=v02p2c';
import { loadCharacters } from './world/characters.js?v=v02p4e2';
import { loadAct3Props } from './world/props.js';
import { loadAct4Props } from './world/act4Props.js?v=v02p2b2';
import { loadAct5ChaseAssets } from './world/act5Chase.js?v=act5v2';
import { loadAct5Corridor16 } from './world/act5Corridor.js?v=act5v3';
import { buildAct6StationProps } from './world/act6Station.js?v=v02p6b';
import { loadAct7WangyunStation } from './world/act7Station.js?v=v02p3b';
import { loadCrowbarCombatSystem } from './combat/crowbarCombat.js?v=v02p2d';
import { loadV02HandEncounters } from './world/v02HandEncounters.js?v=v02p4c';
import { loadNewspaperProps } from './world/newspaperProps.js?v=v02p2c';
import { buildChainLockProps } from './world/chainLockProps.js?v=v02p2c';
import { createLockModal } from './ui/lockModal.js?v=v02p2c';
import { createMainMenuStage } from './ui/mainMenuStage.js?v=v02p5a2';
import { createMobileControls } from './ui/mobileControls.js?v=v02mob2';
import { AudioManager } from './core/audio.js?v=v02p5c3';
import { createLoadCoordinator } from './core/assetLoader.js?v=v02p6e';
import { StoryController } from './core/storyController.js?v=v02p6b';
import { PerfMonitor } from './core/perfMonitor.js?v=act5';

const $ = (id) => document.getElementById(id);

const SETTINGS_STORAGE_KEY = 'emu600_last_train_mobile_settings_v1';
const DEFAULT_SETTINGS = {
  masterVolume: 1.0,
  ambientVolume: 1.0,
  bgmVolume: 0.80,
  playerVoEnabled: true,
  playerVoVolume: 1.0,
  npcVoEnabled: true,
  npcVoVolume: 1.0,
  paVolume: 0.92,
  quality: 'medium',
  fpsLimit: 60,
  sensitivity: 0.0012,
  subtitlesEnabled: true,
  swayEnabled: true,
  reduceFlashes: false,
  menuEffectsEnabled: true
};

async function loadJson(path) {
  const res = await fetch(path, { cache: 'no-store' });
  if (!res.ok) throw new Error(`無法載入設定檔：${path} (${res.status})`);
  return res.json();
}

function loadSavedSettings(voiceDefaults = {}) {
  const base = {
    ...DEFAULT_SETTINGS,
    playerVoEnabled: voiceDefaults.voiceEnabled ?? DEFAULT_SETTINGS.playerVoEnabled,
    playerVoVolume: voiceDefaults.voiceVolume ?? DEFAULT_SETTINGS.playerVoVolume,
    subtitlesEnabled: voiceDefaults.subtitlesEnabled ?? DEFAULT_SETTINGS.subtitlesEnabled
  };
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    return { ...base, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch {
    return base;
  }
}

function saveSettingsSafe(settings) {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore private-browsing / quota storage errors cleanly
  }
}

async function boot() {
  const canvas = $('viewport');
  const mainMenuEl = $('mainMenu');
  const pauseMenuEl = $('pauseMenu');
  const settingsModalEl = $('settingsModal');
  const controlsModalEl = $('controlsModal');
  const creditsModalEl = $('creditsModal');
  const confirmModalEl = $('confirmModal');
  const endingCreditsEl = $('endingCredits');
  const endingCreditsReelEl = $('endingCreditsReel');
  const creditsSkipBtn = $('creditsSkipBtn');
  const menuStartBtn = $('menuStartBtn');
  const menuSettingsBtn = $('menuSettingsBtn');
  const menuControlsBtn = $('menuControlsBtn');
  const menuCreditsBtn = $('menuCreditsBtn');
  const menuAudioUnlockHint = $('menuAudioUnlockHint');
  const menuLoadPanelEl = $('menuLoadPanel');
  const menuLoadStageEl = $('menuLoadStage');
  const menuLoadPctEl = $('menuLoadPct');
  const menuLoadFillEl = $('menuLoadFill');
  const errorBox = $('errorBox');
  const statusEl = $('status');
  const controlsBarEl = $('controlsBar');
  const dotEl = $('dot');
  const promptEl = $('prompt');
  const captionEl = $('caption');
  const fadeEl = $('fade');
  const transitionFadeEl = $('transitionFade');
  const vignetteEl = $('chaseVignette');
  const qteOverlayEl = $('qteOverlay');
  const qteProgressCircle = $('qteProgressCircle');
  const qtePctEl = $('qtePct');
  const qteLabelEl = $('qteLabel');
  const perfEl = $('perf');
  const readerEl = $('reader');
  const lockModalEl = $('lockModal');
  const pointerLockHintEl = $('pointerLockHint');
  const tunerEl = $('tuner');

  const QTE_RING_CIRCUMFERENCE = 2 * Math.PI * 54;
  const params = new URLSearchParams(location.search);
  const isDebugMode = params.get('debug') === '1';
  const isLegacyLoad = params.get('legacyLoad') === '1';

  if (location.protocol === 'file:') {
    if (menuLoadPanelEl) menuLoadPanelEl.hidden = true;
    errorBox.hidden = false;
    errorBox.textContent = '請使用本機伺服器啟動本遊戲。';
    menuStartBtn.textContent = '請使用本機伺服器啟動';
    return;
  }

  const updateLoadUi = ({ pct, stage }) => {
    const safePct = Math.max(0, Math.min(100, Math.round(pct || 0)));
    if (menuLoadStageEl && stage) menuLoadStageEl.textContent = stage;
    if (menuLoadPctEl) menuLoadPctEl.textContent = `${safePct}%`;
    if (menuLoadFillEl) menuLoadFillEl.style.width = `${safePct}%`;
    menuStartBtn.textContent = `載入中 ${safePct}%`;
    if (statusEl) statusEl.textContent = `${stage || '載入中…'}（${safePct}%）`;
  };

  const loadCtx = createLoadCoordinator({
    maxConcurrency: 5,
    legacyLoad: isLegacyLoad,
    expectedVisualWeight: 53.0,
    onProgress: updateLoadUi
  });
  updateLoadUi({ pct: 0, stage: '正在讀取設定檔…' });

  // 1. Load external JSON configs
  const fetchConfig = (path) => (isLegacyLoad ? loadJson(path) : loadCtx.fetchJson(path));
  const [lightingConfig, gameplayConfig, dialogueConfig, puzzlesConfig, voiceConfig] = await Promise.all([
    fetchConfig('./config/lighting.json'),
    fetchConfig('./config/gameplay.json'),
    fetchConfig('./config/dialogue.json'),
    fetchConfig('./config/puzzles.json'),
    fetchConfig('./config/voice.json')
  ]);

  // 2. Initialize WebGL2 Renderer
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = lightingConfig.renderer.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    gameplayConfig.player.fov,
    window.innerWidth / window.innerHeight,
    0.06,
    260
  );
  scene.add(camera);

  // 3. Load Lighting, PBR Library, Exterior, Carriage Pool, Characters & Props
  let lightingRig, materialLib, exterior, carriagePool, characters, props, act4Props, act5Chase, act5Corridor, act7Station, crowbarCombat, v02Hands, newspaperProps;

  if (isLegacyLoad) {
    // Rollback path (?legacyLoad=1): exact original 2-stage serial boot flow
    [lightingRig, materialLib] = await Promise.all([
      createLightingRig(scene, renderer, lightingConfig, gameplayConfig),
      createRealisticMaterialLibrary(renderer, lightingConfig)
    ]);

    [exterior, carriagePool, characters, props, act4Props, act5Chase, act5Corridor, act7Station, crowbarCombat, v02Hands, newspaperProps] = await Promise.all([
      buildTainanExterior(scene, renderer, materialLib),
      loadEMU600CarriagePool(scene, renderer, gameplayConfig, dialogueConfig, materialLib),
      loadCharacters(scene, gameplayConfig),
      loadAct3Props(scene, renderer, gameplayConfig),
      loadAct4Props(scene, renderer, gameplayConfig, dialogueConfig, materialLib),
      loadAct5ChaseAssets(scene, gameplayConfig, materialLib),
      loadAct5Corridor16(scene, gameplayConfig),
      loadAct7WangyunStation(scene, renderer, gameplayConfig),
      loadCrowbarCombatSystem(scene, camera, gameplayConfig, materialLib),
      loadV02HandEncounters(scene, gameplayConfig),
      loadNewspaperProps(scene, renderer, gameplayConfig, puzzlesConfig)
    ]);
  } else {
    // Optimized controlled-concurrency (max 5) pipelined visual boot:
    // HDR, PBR textures, and independent GLBs share one bounded queue;
    // materialLib-dependent loaders start immediately once PBR finishes (without waiting for the 4.76MB HDR!).
    const lightingRigP = createLightingRig(scene, renderer, lightingConfig, gameplayConfig, loadCtx);
    const materialLibP = createRealisticMaterialLibrary(renderer, lightingConfig, loadCtx);
    const charactersP = loadCharacters(scene, gameplayConfig, loadCtx);
    const propsP = loadAct3Props(scene, renderer, gameplayConfig, loadCtx);
    const act5CorridorP = loadAct5Corridor16(scene, gameplayConfig, loadCtx);
    const act7StationP = loadAct7WangyunStation(scene, renderer, gameplayConfig, loadCtx);
    const v02HandsP = loadV02HandEncounters(scene, gameplayConfig, loadCtx);
    const newspaperPropsP = loadNewspaperProps(scene, renderer, gameplayConfig, puzzlesConfig, loadCtx);

    const matDependentP = materialLibP.then((matLib) =>
      Promise.all([
        buildTainanExterior(scene, renderer, matLib, loadCtx),
        loadEMU600CarriagePool(scene, renderer, gameplayConfig, dialogueConfig, matLib, loadCtx),
        loadAct4Props(scene, renderer, gameplayConfig, dialogueConfig, matLib, loadCtx),
        loadAct5ChaseAssets(scene, gameplayConfig, matLib, loadCtx),
        loadCrowbarCombatSystem(scene, camera, gameplayConfig, matLib, loadCtx)
      ])
    );

    const [
      resolvedLighting,
      resolvedMatLib,
      resolvedChars,
      resolvedProps,
      resolvedCorridor,
      resolvedStation,
      resolvedV02Hands,
      resolvedNewspapers,
      resolvedMatDep
    ] = await Promise.all([
      lightingRigP,
      materialLibP,
      charactersP,
      propsP,
      act5CorridorP,
      act7StationP,
      v02HandsP,
      newspaperPropsP,
      matDependentP
    ]);

    lightingRig = resolvedLighting;
    materialLib = resolvedMatLib;
    characters = resolvedChars;
    props = resolvedProps;
    act5Corridor = resolvedCorridor;
    act7Station = resolvedStation;
    v02Hands = resolvedV02Hands;
    newspaperProps = resolvedNewspapers;
    [exterior, carriagePool, act4Props, act5Chase, crowbarCombat] = resolvedMatDep;
    loadCtx.releaseTemporaryBuffers();
  }

  loadCtx.setMilestone('正在組裝場景與預熱著色器…', 96);

  const act6Station = buildAct6StationProps(scene, renderer, gameplayConfig);
  const chainLockProps = buildChainLockProps(scene, gameplayConfig, puzzlesConfig);

  exterior.setCruiseSpeed(gameplayConfig.exterior.cruiseSpeed || 6.5);
  lightingRig.bindWorld({ carriage: carriagePool, exterior, materialLib });

  // Pre-warm GPU shaders once at boot
  carriagePool.setAllVisibleForWarmup(true);
  if (act5Chase.handPool[0]) act5Chase.handPool[0].wrapper.visible = true;
  act5Chase.monsterGroup.visible = true;
  act5Corridor.root.visible = true;
  act6Station.root.visible = true;
  act7Station.root.visible = true;
  const car8Skin = createCar8Apparition();
  scene.add(car8Skin.root);
  renderer.compile(scene, camera);
  scene.remove(car8Skin.root);
  act5Chase.reset();
  act5Corridor.reset();
  act6Station.reset();
  act7Station.reset();
  crowbarCombat.resetProtoArena();
  v02Hands.reset();
  carriagePool.updateActiveCarriage(0);

  loadCtx.setMilestone('載入完成', 100);

  const audio = new AudioManager(gameplayConfig.audio);
  if (isLegacyLoad) {
    audio.setVoiceManifest(voiceConfig, { deferPreload: false, legacyLoad: true });
    audio.preloadAll();
  } else {
    // Strictly defer all 71 MP3 background downloads until AFTER visual boot & Start button unlock!
    audio.setVoiceManifest(voiceConfig, { deferPreload: true, legacyLoad: false });
  }

  const controller = new StoryController(camera, canvas, gameplayConfig, dialogueConfig, {
    carriagePool,
    characters,
    props,
    act4Props,
    act5Chase,
    act5Corridor,
    act6Station,
    act7Station,
    crowbarCombat,
    v02Hands,
    puzzlesConfig,
    newspaperProps,
    chainLockProps,
    exterior,
    lightingRig,
    audio
  });

  const mainMenuStage = createMainMenuStage(scene, renderer, {
    carriagePool,
    characters,
    act5Chase,
    lightingRig,
    audio
  });

  // Bind only after the menu has cloned the original silhouette.
  car8Skin.attach(act5Chase.monsterGroup);
  const post = createCinematicPost(renderer);
  const perf = new PerfMonitor(perfEl, renderer);

  // =====================================================================
  // App Mode State Machine: 'menu' | 'starting' | 'playing' | 'paused' | 'ending_black' | 'credits'
  // =====================================================================
  let appMode = 'menu';
  let activeSubModal = null; // null | 'settings' | 'controls' | 'credits' | 'confirm'
  let modalReturnTarget = 'menu'; // 'menu' | 'paused'
  let pendingConfirmAction = null;
  let transitionTimer = null;
  let creditsBlackTimer = null;
  let creditsEndTimer = null;
  let creditsElapsed = 0;
  let creditsStartY = 0;
  let creditsEndY = 0;
  const CREDITS_ROLL_SECONDS = 20.0;

  function setGameplayHudVisible(visible) {
    statusEl.hidden = !visible;
    if (controlsBarEl) controlsBarEl.hidden = true;
    dotEl.hidden = !visible;
    promptEl.hidden = !visible;
    captionEl.hidden = !visible;
    if (!visible) {
      qteOverlayEl.hidden = true;
      if (vignetteEl) vignetteEl.style.opacity = '0';
      if (pointerLockHintEl) pointerLockHintEl.hidden = true;
    }
    syncMobileControlsVisibility();
  }

  // =====================================================================
  // Settings System (5 independent audio buses + Quality + FPS + Game opts)
  // =====================================================================
  let settings = loadSavedSettings(voiceConfig?.defaults || {});
  let maxPixelRatio = lightingConfig.renderer.maxPixelRatio || 1.75;
  let fpsLimit = 60;
  let needsPausedRender = true;
  let lastRenderTime = performance.now();

  const optMasterVol = $('optMasterVol');
  const optMasterVolVal = $('optMasterVolVal');
  const optAmbientVol = $('optAmbientVol');
  const optAmbientVolVal = $('optAmbientVolVal');
  const optBgmVol = $('optBgmVol');
  const optBgmVolVal = $('optBgmVolVal');
  const optPlayerVoOn = $('optPlayerVoOn');
  const optPlayerVoVol = $('optPlayerVoVol');
  const optPlayerVoVolVal = $('optPlayerVoVolVal');
  const optNpcVoOn = $('optNpcVoOn');
  const optNpcVoVol = $('optNpcVoVol');
  const optNpcVoVolVal = $('optNpcVoVolVal');
  const optPaVol = $('optPaVol');
  const optPaVolVal = $('optPaVolVal');
  const optQuality = $('optQuality');
  const optFpsLimit = $('optFpsLimit');
  const tunerFpsSelect = $('tunerFpsLimit');
  const optSensitivity = $('optSensitivity');
  const optSensitivityVal = $('optSensitivityVal');
  const optSubtitles = $('optSubtitles');
  const optSway = $('optSway');
  const optReduceFlashes = $('optReduceFlashes');
  const optMenuEffects = $('optMenuEffects');
  const optShowPerfRow = $('optShowPerfRow');
  const optShowPerf = $('optShowPerf');

  function formatSensitivityLabel(val) {
    if (val <= 0.00085) return '低';
    if (val >= 0.00165) return '高';
    return '中';
  }

  function handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    mainMenuStage.handleResize(w, h);
    needsPausedRender = true;
  }
  window.addEventListener('resize', handleResize);

  function applySettings(next, { persist = true } = {}) {
    settings = { ...DEFAULT_SETTINGS, ...next };

    // 1. Audio (strictly independent 6 channels: Master, Ambient, BGM, Player VO, NPC VO, PA!)
    audio.setOverallVolume(settings.masterVolume);
    audio.setAmbientVolume(settings.ambientVolume);
    audio.setBgmVolume(settings.bgmVolume);
    audio.setVoiceEnabled(settings.playerVoEnabled);
    audio.setVoiceVolume(settings.playerVoVolume);
    audio.setNpcVoiceEnabled(settings.npcVoEnabled);
    audio.setNpcVoiceVolume(settings.npcVoVolume);
    audio.setPaVoiceVolume(settings.paVolume);

    // 2. Quality (Mobile / Tablet OOM-safe caps: default medium => DPR <= 1.25, Sun 1024, Flashlight 512)
    if (settings.quality === 'high') {
      maxPixelRatio = 1.35;
      lightingRig.setShadowResolution(1024, 512);
      mainMenuStage.setShadowResolution(512);
    } else if (settings.quality === 'medium') {
      maxPixelRatio = 1.25;
      lightingRig.setShadowResolution(1024, 512);
      mainMenuStage.setShadowResolution(512);
    } else {
      settings.quality = 'low';
      maxPixelRatio = 1.0;
      lightingRig.setShadowResolution(512, 512);
      mainMenuStage.setShadowResolution(512);
    }

    // 3. FPS limit
    const parsedFps = Number(settings.fpsLimit);
    fpsLimit = parsedFps === 30 || parsedFps === 60 || parsedFps === 0 ? parsedFps : 60;
    settings.fpsLimit = fpsLimit;
    perf.setFpsLimit(fpsLimit);

    // 4. Gameplay & Menu prefs
    controller.sensitivity = Number(settings.sensitivity) || 0.0012;
    controller.swayEnabled = Boolean(settings.swayEnabled);
    lightingRig.setReduceFlashes(settings.reduceFlashes, mainMenuStage.isActive());
    mainMenuStage.setEffectsEnabled(!settings.reduceFlashes && settings.menuEffectsEnabled);

    // Sync UI widgets
    if (optMasterVol) optMasterVol.value = String(settings.masterVolume);
    if (optMasterVolVal) optMasterVolVal.textContent = `${Math.round(settings.masterVolume * 100)}%`;
    if (optAmbientVol) optAmbientVol.value = String(settings.ambientVolume);
    if (optAmbientVolVal) optAmbientVolVal.textContent = `${Math.round(settings.ambientVolume * 100)}%`;
    if (optBgmVol) optBgmVol.value = String(settings.bgmVolume);
    if (optBgmVolVal) optBgmVolVal.textContent = `${Math.round(settings.bgmVolume * 100)}%`;
    if (optPlayerVoOn) optPlayerVoOn.checked = Boolean(settings.playerVoEnabled);
    if (optPlayerVoVol) optPlayerVoVol.value = String(settings.playerVoVolume);
    if (optPlayerVoVolVal) optPlayerVoVolVal.textContent = `${Math.round(settings.playerVoVolume * 100)}%`;
    if (optNpcVoOn) optNpcVoOn.checked = Boolean(settings.npcVoEnabled);
    if (optNpcVoVol) optNpcVoVol.value = String(settings.npcVoVolume);
    if (optNpcVoVolVal) optNpcVoVolVal.textContent = `${Math.round(settings.npcVoVolume * 100)}%`;
    if (optPaVol) optPaVol.value = String(settings.paVolume);
    if (optPaVolVal) optPaVolVal.textContent = `${Math.round(settings.paVolume * 100)}%`;
    if (optQuality) optQuality.value = settings.quality;
    if (optFpsLimit) optFpsLimit.value = String(fpsLimit);
    if (tunerFpsSelect) tunerFpsSelect.value = String(fpsLimit);
    if (optSensitivity) optSensitivity.value = String(controller.sensitivity);
    if (optSensitivityVal) optSensitivityVal.textContent = formatSensitivityLabel(controller.sensitivity);
    if (optSubtitles) optSubtitles.checked = Boolean(settings.subtitlesEnabled);
    if (optSway) optSway.checked = Boolean(settings.swayEnabled);
    optReduceFlashes.checked = settings.reduceFlashes;
    optMenuEffects.disabled = settings.reduceFlashes;
    optMenuEffects.checked = !settings.reduceFlashes && settings.menuEffectsEnabled;

    handleResize();
    needsPausedRender = true;
    lastRenderTime = performance.now();

    if (persist) saveSettingsSafe(settings);
  }

  applySettings(settings, { persist: false });

  // Bind Settings controls cleanly once
  const bindRange = (el, key) => {
    el?.addEventListener('input', (e) => applySettings({ ...settings, [key]: Number(e.target.value) }, { persist: false }));
    el?.addEventListener('change', (e) => applySettings({ ...settings, [key]: Number(e.target.value) }, { persist: true }));
  };
  bindRange(optMasterVol, 'masterVolume');
  bindRange(optAmbientVol, 'ambientVolume');
  bindRange(optBgmVol, 'bgmVolume');
  bindRange(optPlayerVoVol, 'playerVoVolume');
  bindRange(optNpcVoVol, 'npcVoVolume');
  bindRange(optPaVol, 'paVolume');
  bindRange(optSensitivity, 'sensitivity');

  optPlayerVoOn?.addEventListener('change', (e) => applySettings({ ...settings, playerVoEnabled: e.target.checked }));
  optNpcVoOn?.addEventListener('change', (e) => applySettings({ ...settings, npcVoEnabled: e.target.checked }));
  optQuality?.addEventListener('change', (e) => applySettings({ ...settings, quality: e.target.value }));
  optFpsLimit?.addEventListener('change', (e) => applySettings({ ...settings, fpsLimit: Number(e.target.value) }));
  tunerFpsSelect?.addEventListener('change', (e) => applySettings({ ...settings, fpsLimit: Number(e.target.value) }));
  optSubtitles?.addEventListener('change', (e) => applySettings({ ...settings, subtitlesEnabled: e.target.checked }));
  optSway?.addEventListener('change', (e) => applySettings({ ...settings, swayEnabled: e.target.checked }));
  optReduceFlashes.addEventListener('change', (e) => applySettings({ ...settings, reduceFlashes: e.target.checked }));
  optMenuEffects?.addEventListener('change', (e) => applySettings({ ...settings, menuEffectsEnabled: e.target.checked }));

  $('settingsResetBtn')?.addEventListener('click', () => {
    applySettings({ ...DEFAULT_SETTINGS }, { persist: true });
  });

  // =====================================================================
  // Debug Mode Isolation (strictly ?debug=1 only; Player Mode stays pure)
  // =====================================================================
  const menuDebugBar = $('menuDebugBar');
  if (isDebugMode) {
    if (menuDebugBar) menuDebugBar.hidden = false;
    if (optShowPerfRow) optShowPerfRow.hidden = false;
    if (optShowPerf) optShowPerf.checked = true;
    if (controlsBarEl && !controlsBarEl.textContent.includes('Tab')) {
      controlsBarEl.textContent = `${controlsBarEl.textContent.trim()} · P 效能 · Tab 章節跳轉`;
    }
    perf.setVisible(true);
  } else {
    if (menuDebugBar) menuDebugBar.hidden = true;
    if (optShowPerfRow) optShowPerfRow.hidden = true;
    if (optShowPerf) optShowPerf.checked = false;
    perf.setVisible(false);
  }
  optShowPerf?.addEventListener('change', (e) => {
    if (!isDebugMode) return;
    perf.setVisible(e.target.checked);
  });

  // =====================================================================
  // Mobile / Tablet Touch-First Control Layer (Pointer Lock fully disabled!)
  // =====================================================================
  let mobileControls = null;
  let portraitDismissed = false;
  const rotateOverlayEl = $('rotateOverlay');
  const rotateDismissBtn = $('rotateDismissBtn');

  function syncOrientationOverlay() {
    if (!rotateOverlayEl) return;
    const isPortrait = window.innerHeight > window.innerWidth * 1.05;
    if (!isPortrait) {
      portraitDismissed = false;
      rotateOverlayEl.hidden = true;
    } else {
      rotateOverlayEl.hidden = portraitDismissed;
    }
  }
  rotateDismissBtn?.addEventListener('click', () => {
    portraitDismissed = true;
    if (rotateOverlayEl) rotateOverlayEl.hidden = true;
  });
  window.addEventListener('resize', syncOrientationOverlay);
  window.addEventListener('orientationchange', () => {
    setTimeout(() => {
      handleResize();
      syncOrientationOverlay();
    }, 120);
  });
  syncOrientationOverlay();

  function syncMobileControlsVisibility() {
    if (!mobileControls) return;
    const show =
      appMode === 'playing' &&
      controller.active &&
      tunerEl.hidden &&
      !controller.readerItem &&
      !lockModal.isOpen();
    mobileControls.setVisible(show);
  }

  function releaseLookControlForUi() {
    mobileControls?.resetAllInputs?.();
  }

  function syncPointerLockHint() {
    if (pointerLockHintEl) pointerLockHintEl.hidden = true;
  }

  function requestPointerLockSafe() {
    // Strictly disabled in Mobile / Tablet Edition (no Pointer Lock prompts or errors)
    syncPointerLockHint();
  }

  function exitPointerLockForUi() {
    releaseLookControlForUi();
  }

  // =====================================================================
  // Modal Navigation & App Transitions
  // =====================================================================
  function closeAllSubModals() {
    settingsModalEl.hidden = true;
    controlsModalEl.hidden = true;
    creditsModalEl.hidden = true;
    confirmModalEl.hidden = true;
    activeSubModal = null;
    pendingConfirmAction = null;
  }

  function openSubModal(kind, fromTarget) {
    closeAllSubModals();
    modalReturnTarget = fromTarget;
    activeSubModal = kind;
    if (kind === 'settings') settingsModalEl.hidden = false;
    if (kind === 'controls') controlsModalEl.hidden = false;
    if (kind === 'credits') creditsModalEl.hidden = false;
  }

  function closeSubModal() {
    closeAllSubModals();
    if (modalReturnTarget === 'paused' && appMode === 'paused') {
      pauseMenuEl.hidden = false;
    } else if (appMode === 'menu') {
      mainMenuEl.hidden = false;
    }
  }

  function openConfirmDialog(title, body, onConfirm) {
    closeAllSubModals();
    activeSubModal = 'confirm';
    pendingConfirmAction = onConfirm;
    $('confirmTitle').textContent = title;
    $('confirmBody').textContent = body;
    confirmModalEl.hidden = false;
  }

  function clearTransitionTimer() {
    if (transitionTimer !== null) {
      clearTimeout(transitionTimer);
      transitionTimer = null;
    }
    if (creditsBlackTimer !== null) {
      clearTimeout(creditsBlackTimer);
      creditsBlackTimer = null;
    }
    if (creditsEndTimer !== null) {
      clearTimeout(creditsEndTimer);
      creditsEndTimer = null;
    }
  }

  function hideEndingCreditsUi() {
    if (endingCreditsEl) {
      endingCreditsEl.classList.remove('is-visible');
      endingCreditsEl.hidden = true;
    }
  }

  function finishCreditsToMainMenu() {
    if (appMode !== 'ending_black' && appMode !== 'credits') return;
    appMode = 'credits_exit';
    clearTransitionTimer();
    if (transitionFadeEl) transitionFadeEl.style.opacity = '1';
    if (endingCreditsEl) endingCreditsEl.classList.remove('is-visible');
    audio.stopCreditsMusic(0.5);
    creditsEndTimer = setTimeout(() => {
      creditsEndTimer = null;
      hideEndingCreditsUi();
      // Seamlessly hand off the already-playing Suno theme song to Main Menu level (zero double-play!)
      enterMainMenu({ fadeIn: true, keepBgm: true });
    }, 650);
  }

  function startEndingCreditsSequence({ skipBlackPause = false } = {}) {
    if (appMode === 'ending_black' || appMode === 'credits') return;
    clearTransitionTimer();
    closeAllSubModals();
    lockModal.close({ unlocked: false });
    closeReader();
    tunerEl.hidden = true;
    pauseMenuEl.hidden = true;
    mainMenuEl.hidden = true;

    controller.active = false;
    controller.keys.clear();
    releaseLookControlForUi();
    setGameplayHudVisible(false);
    if (!isDebugMode) perf.setVisible(false);

    // Ensure pure wordless black screen immediately (zero "終章" / "完" / "遊戲結束" text)
    captionEl.textContent = '';
    promptEl.textContent = '';
    fadeEl.style.opacity = '1';
    if (transitionFadeEl) transitionFadeEl.style.opacity = '1';

    appMode = 'ending_black';
    audio.resetAudioState(0.45, { keepBgm: true });
    audio.playCreditsMusic();

    const launchRoll = () => {
      if (appMode !== 'ending_black') return;
      appMode = 'credits';
      creditsElapsed = 0;
      if (endingCreditsEl && endingCreditsReelEl) {
        endingCreditsEl.hidden = false;
        const stageH = window.innerHeight || 720;
        const reelH = endingCreditsReelEl.scrollHeight || 900;
        creditsStartY = stageH * 0.78;
        creditsEndY = -(reelH + stageH * 0.14);
        endingCreditsReelEl.style.transform = `translateY(${creditsStartY}px)`;
        requestAnimationFrame(() => {
          endingCreditsEl.classList.add('is-visible');
        });
      }
      lastRenderTime = performance.now();
    };

    if (skipBlackPause) {
      launchRoll();
    } else {
      // Exact 2.0s quiet black pause before credits roll (Section 8.1)
      creditsBlackTimer = setTimeout(() => {
        creditsBlackTimer = null;
        launchRoll();
      }, 2000);
    }
  }

  function enterMainMenu({ fadeIn = false, keepBgm = false } = {}) {
    clearTransitionTimer();
    hideEndingCreditsUi();
    closeAllSubModals();
    lockModal.close({ unlocked: false });
    closeReader();
    tunerEl.hidden = true;

    controller.active = false;
    controller.keys.clear();
    controller.resetGame();
    audio.resetAudioState(0.06, { keepBgm });
    releaseLookControlForUi();

    appMode = 'menu';
    pauseMenuEl.hidden = true;
    setGameplayHudVisible(false);
    if (!isDebugMode) perf.setVisible(false);

    mainMenuStage.enter();
    mainMenuEl.hidden = false;
    // Queue Suno theme BGM and immediately attempt Web Audio start (auto-plays if browser allows, else unlocks on first click/key!)
    audio.playThemeBgm('menu', { fadeIn: keepBgm ? 1.2 : 0.75 });
    audio.start();
    if (audio.ctx && audio.ctx.state === 'suspended') {
      audio.resume();
    }
    audio.setMenuAmbienceActive(true);
    syncMenuAudioHint();

    if (fadeIn && transitionFadeEl) {
      transitionFadeEl.style.opacity = '1';
      requestAnimationFrame(() => {
        transitionFadeEl.style.opacity = '0';
      });
    } else if (transitionFadeEl) {
      transitionFadeEl.style.opacity = '0';
    }
    fadeEl.style.opacity = '0';
    lastRenderTime = performance.now();
  }

  function startNewGame({ immediate = false } = {}) {
    if (appMode === 'starting') return;
    clearTransitionTimer();
    closeAllSubModals();
    lockModal.close({ unlocked: false });
    closeReader();
    tunerEl.hidden = true;

    // Unlock Web Audio synchronously right on the user's touch/click gesture (iOS Safari / Chrome safe!)
    audio.unlockSync();
    audio.stopThemeBgm(0.85);
    audio.resetAudioState(0.06, { keepBgm: true });
    audio.start();

    const launchActualGameplay = () => {
      mainMenuStage.exit();
      mainMenuEl.hidden = true;
      pauseMenuEl.hidden = true;
      controller.resetGame();
      controller.sensitivity = Number(settings.sensitivity) || 0.0012;
      controller.swayEnabled = Boolean(settings.swayEnabled);
      controller.active = true;
      appMode = 'playing';
      setGameplayHudVisible(true);
      if (isDebugMode && optShowPerf?.checked) perf.setVisible(true);
      lastRenderTime = performance.now();
      requestPointerLockSafe({ allowFreeLookFallback: true });
      syncPointerLockHint();
      if (transitionFadeEl) {
        transitionFadeEl.style.opacity = '0';
      }
    };

    if (immediate || !transitionFadeEl) {
      launchActualGameplay();
      return;
    }

    appMode = 'starting';
    mainMenuEl.hidden = true;
    pauseMenuEl.hidden = true;
    transitionFadeEl.style.opacity = '1';
    transitionTimer = setTimeout(() => {
      transitionTimer = null;
      launchActualGameplay();
    }, 520);
  }

  function pauseGame() {
    if (appMode !== 'playing') return;
    appMode = 'paused';
    controller.active = false;
    controller.keys.clear();
    controller.clearTouchMove();
    audio.pause();
    closeAllSubModals();
    pauseMenuEl.hidden = false;
    needsPausedRender = true;
    releaseLookControlForUi();
    syncMobileControlsVisibility();
    syncPointerLockHint();
  }

  function resumeGame() {
    if (appMode !== 'paused' && appMode !== 'playing') return;
    closeAllSubModals();
    pauseMenuEl.hidden = true;
    audio.unlockSync();
    audio.resume();
    appMode = 'playing';
    controller.active = true;
    lastRenderTime = performance.now();
    syncMobileControlsVisibility();
    syncPointerLockHint();
  }

  function syncMenuAudioHint() {
    if (!menuAudioUnlockHint) return;
    const blocked = appMode === 'menu' && (!audio.ctx || audio.ctx.state !== 'running');
    menuAudioUnlockHint.hidden = !blocked;
  }

  // Synchronous iOS WebKit & Android Chrome audio unlock on first touch/click gesture!
  const unlockMenuAudioOnGesture = (e) => {
    if (e?.target === menuStartBtn) {
      audio.unlockSync();
      return;
    }
    if (appMode === 'menu') {
      audio.unlockSync();
      audio.setMenuAmbienceActive(true);
      audio.playThemeBgm('menu', { fadeIn: 0.65 });
      syncMenuAudioHint();
    } else if (appMode === 'playing' && audio.ctx && (audio.ctx.state === 'suspended' || audio.ctx.state === 'interrupted')) {
      audio.unlockSync();
    }
  };
  window.addEventListener('touchstart', unlockMenuAudioOnGesture, { capture: true, passive: true });
  window.addEventListener('touchend', unlockMenuAudioOnGesture, { capture: true, passive: true });
  window.addEventListener('pointerdown', unlockMenuAudioOnGesture, true);
  window.addEventListener('keydown', unlockMenuAudioOnGesture, true);
  menuAudioUnlockHint?.addEventListener('click', (e) => {
    e.stopPropagation();
    unlockMenuAudioOnGesture();
  });

  // Main Menu buttons
  if (menuLoadPanelEl) menuLoadPanelEl.hidden = true;
  menuStartBtn.disabled = false;
  menuSettingsBtn.disabled = false;
  menuControlsBtn.disabled = false;
  menuCreditsBtn.disabled = false;
  menuStartBtn.textContent = '開始遊戲';

  menuStartBtn.addEventListener('click', () => startNewGame({ immediate: false }));
  menuSettingsBtn.addEventListener('click', () => openSubModal('settings', 'menu'));
  menuControlsBtn.addEventListener('click', () => openSubModal('controls', 'menu'));
  menuCreditsBtn.addEventListener('click', () => openSubModal('credits', 'menu'));

  $('menuDebugDrawerBtn')?.addEventListener('click', () => {
    if (!isDebugMode) return;
    toggleTuner(true);
  });
  $('menuDebugFlickerBtn')?.addEventListener('click', () => {
    if (!isDebugMode) return;
    audio.start();
    mainMenuStage.triggerFlickerNow(true);
  });

  // Pause Menu buttons
  $('pauseResumeBtn')?.addEventListener('click', () => resumeGame(true));
  $('pauseSettingsBtn')?.addEventListener('click', () => {
    pauseMenuEl.hidden = true;
    openSubModal('settings', 'paused');
  });
  $('pauseControlsBtn')?.addEventListener('click', () => {
    pauseMenuEl.hidden = true;
    openSubModal('controls', 'paused');
  });
  $('pauseRestartBtn')?.addEventListener('click', () => {
    openConfirmDialog(
      '重新開始',
      '確定要從頭重新開始嗎？目前的探索進度將不會保留。',
      () => startNewGame({ immediate: false })
    );
  });
  $('pauseMainMenuBtn')?.addEventListener('click', () => {
    openConfirmDialog(
      '返回主選單',
      '確定要返回主選單嗎？目前的探索進度將不會保留。',
      () => enterMainMenu({ fadeIn: true })
    );
  });

  // Sub-modal close / confirm buttons
  $('settingsCloseBtn')?.addEventListener('click', closeSubModal);
  $('settingsDoneBtn')?.addEventListener('click', closeSubModal);
  $('controlsCloseBtn')?.addEventListener('click', closeSubModal);
  $('controlsDoneBtn')?.addEventListener('click', closeSubModal);
  $('creditsCloseBtn')?.addEventListener('click', closeSubModal);
  $('creditsDoneBtn')?.addEventListener('click', closeSubModal);
  $('confirmCancelBtn')?.addEventListener('click', closeSubModal);
  $('confirmOkBtn')?.addEventListener('click', () => {
    const fn = pendingConfirmAction;
    closeAllSubModals();
    if (typeof fn === 'function') fn();
  });

  // Phase 5B: End Credits skip button, gameComplete handoff & debug credits test button
  creditsSkipBtn?.addEventListener('click', () => finishCreditsToMainMenu());
  window.addEventListener('emu600:gameComplete', () => {
    if (appMode === 'playing') {
      startEndingCreditsSequence({ skipBlackPause: false });
    }
  });
  $('tunerTestCreditsBtn')?.addEventListener('click', () => {
    if (!isDebugMode) return;
    audio.start();
    mainMenuStage.exit();
    startEndingCreditsSequence({ skipBlackPause: false });
  });

  // Developer Chapter Jump buttons (Tab Drawer, strictly ?debug=1)
  document.querySelectorAll('[data-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!isDebugMode) return;
      clearTransitionTimer();
      closeAllSubModals();
      lockModal.close({ unlocked: false });
      closeReader();
      mainMenuStage.exit();
      mainMenuEl.hidden = true;
      pauseMenuEl.hidden = true;
      tunerEl.hidden = true;
      audio.resetAudioState(0.05);
      audio.start();
      controller.jumpToAct(btn.dataset.jump);
      controller.active = true;
      appMode = 'playing';
      setGameplayHudVisible(true);
      if (optShowPerf?.checked) perf.setVisible(true);
      lastRenderTime = performance.now();
      requestPointerLockSafe({ allowFreeLookFallback: true });
      syncPointerLockHint();
    });
  });

  // Phase 2C: Dual Padlock Modal
  const lockModal = createLockModal({
    modalEl: lockModalEl,
    audio,
    onUnlockSuccess: (lockCfg) => {
      controller.onLockUnlocked(lockCfg);
      syncPointerLockHint();
    },
    onClose: ({ unlocked }) => {
      controller.onLockModalClosed({ unlocked });
      syncMobileControlsVisibility();
      syncPointerLockHint();
    }
  });

  function openLockModal(lockCfg) {
    lockModal.open(lockCfg);
    exitPointerLockForUi();
    syncMobileControlsVisibility();
    syncPointerLockHint();
  }

  $('lockCloseBtn')?.addEventListener('click', () => {
    syncMobileControlsVisibility();
  });

  // Always-enabled dedicated Mobile / Tablet Multi-Touch Controller (2×2 right buttons + enlarged joystick)
  mobileControls = createMobileControls({
    rootEl: $('mobileControls'),
    lookZoneEl: $('mLookZone'),
    joyZoneEl: $('mJoyZone'),
    joyBaseEl: $('mJoyBase'),
    joyKnobEl: $('mJoyKnob'),
    btnSprint: $('mBtnSprint'),
    btnInteract: $('mBtnInteract'),
    btnFlashlight: $('mBtnFlashlight'),
    btnAttack: $('mBtnAttack'),
    btnPause: $('mBtnPause'),
    qteCardEl: $('qteCard'),
    controller,
    audio,
    onInteract: () => controller.interact(openReader, closeReader, openLockModal),
    onAttack: () => controller.triggerCrowbarAttack(),
    onToggleFlashlight: () => controller.toggleFlashlight(false),
    onPause: () => pauseGame()
  });

  // Strict iOS / iPadOS WebKit & Android double-tap zoom + pinch-zoom blocker
  // Preserves smooth scrolling inside #readingBodyWrap and native clicks on modal buttons!
  (() => {
    const preventZoom = (e) => e.preventDefault();
    document.addEventListener('gesturestart', preventZoom, { passive: false });
    document.addEventListener('gesturechange', preventZoom, { passive: false });
    document.addEventListener('gestureend', preventZoom, { passive: false });
    document.addEventListener('dblclick', preventZoom, { passive: false });

    const ALLOW_TOUCHEND_SELECTOR =
      '#readingBodyWrap, #readingBodyWrap *, #readerArticle button, #lockModal button, ' +
      '.cinema-modal button, .cinema-modal input, .cinema-modal select, .cinema-modal label, ' +
      '#mainMenu button, #pauseMenu button, #rotateOverlay button, #creditsSkipBtn';

    let lastTouchEndMs = 0;
    document.addEventListener('touchend', (e) => {
      const now = performance.now();
      const target = e.target;
      const inAllowedUi = Boolean(target && typeof target.closest === 'function' && target.closest(ALLOW_TOUCHEND_SELECTOR));
      if (now - lastTouchEndMs < 350 && !inAllowedUi) {
        e.preventDefault();
      }
      lastTouchEndMs = now;
    }, { passive: false });

    // Block multi-finger pinch zoom on canvas/HUD while allowing normal two-finger joystick+look
    document.addEventListener('touchmove', (e) => {
      if (e.touches && e.touches.length > 1) {
        const target = e.target;
        const inScrollBody = Boolean(target && typeof target.closest === 'function' && target.closest('#readingBodyWrap'));
        if (!inScrollBody) {
          e.preventDefault();
        }
      }
    }, { passive: false });
  })();

  // Clear stuck inputs on blur without auto-pausing from Pointer Lock
  window.addEventListener('blur', () => {
    controller.keys.clear();
    controller.clearTouchMove();
    mobileControls?.resetAllInputs?.();
  });

  // Reader modal helpers
  function appendHighlightedParagraph(container, text, highlightDate, highlightStyle) {
    const p = document.createElement('p');
    if (highlightDate && text.includes(highlightDate)) {
      const parts = text.split(highlightDate);
      parts.forEach((seg, idx) => {
        if (seg) p.appendChild(document.createTextNode(seg));
        if (idx < parts.length - 1) {
          const mark = document.createElement('span');
          mark.className = highlightStyle === 'box' ? 'date-box' : 'date-circle';
          mark.textContent = highlightDate;
          p.appendChild(mark);
        }
      });
    } else {
      p.textContent = text;
    }
    container.appendChild(p);
  }

  function openReader(item) {
    const art = $('readerArticle');
    const masthead = $('readerNewspaperHead');
    const kickerEl = $('readingKicker');
    const titleEl = $('readingTitle');
    const subheadEl = $('readingSubhead');
    const bodyWrap = $('readingBodyWrap');

    bodyWrap.innerHTML = '';
    if (item.isNewspaper) {
      art.classList.add('newspaper-mode');
      art.classList.toggle('has-bloodstain', Boolean(item.hasBloodstain));
      masthead.hidden = false;
      kickerEl.hidden = true;
      $('newsPaperName').textContent = item.paperName || '';
      $('newsIssueDate').textContent = item.issueDate || '';
      $('newsIssueNum').textContent = item.issueNumber || '';
      $('newsRegion').textContent = item.region || '';
      titleEl.textContent = item.headline || item.title || '';
      if (item.subhead) {
        subheadEl.textContent = item.subhead;
        subheadEl.hidden = false;
      } else {
        subheadEl.hidden = true;
      }
      const paragraphs = Array.isArray(item.body) ? item.body : [item.text || ''];
      paragraphs.forEach((para, idx) => {
        const prefix = idx === 0 && item.dateline ? `${item.dateline}` : '';
        appendHighlightedParagraph(bodyWrap, `${prefix}${para}`, item.highlightDate, item.highlightStyle);
      });
    } else {
      art.classList.remove('newspaper-mode', 'has-bloodstain');
      masthead.hidden = true;
      kickerEl.hidden = false;
      subheadEl.hidden = true;
      kickerEl.textContent = item.kicker || '';
      titleEl.textContent = item.title || '';
      const p = document.createElement('p');
      p.id = 'readingBody';
      p.textContent = item.text || '';
      bodyWrap.appendChild(p);
    }
    bodyWrap.scrollTop = 0;
    readerEl.hidden = false;
    exitPointerLockForUi();
    syncMobileControlsVisibility();
    syncPointerLockHint();
  }

  function closeReader() {
    readerEl.hidden = true;
    syncMobileControlsVisibility();
    syncPointerLockHint();
  }

  function closeReaderFromUi() {
    if (controller.readerItem) {
      controller.interact(openReader, closeReader, openLockModal);
      syncMobileControlsVisibility();
    } else if (!readerEl.hidden) {
      closeReader();
    }
  }

  $('readerCloseBtn')?.addEventListener('click', closeReaderFromUi);
  $('readerTopCloseBtn')?.addEventListener('click', closeReaderFromUi);
  readerEl?.addEventListener('click', (e) => {
    // Clicking dark outer backdrop closes reader cleanly as a third safety exit
    if (e.target === readerEl) {
      closeReaderFromUi();
    }
  });

  // Dev Drawer (Tab)
  function toggleTuner(forceState) {
    const show = typeof forceState === 'boolean' ? forceState : tunerEl.hidden;
    tunerEl.hidden = !show;
    if (show) exitPointerLockForUi();
    syncMobileControlsVisibility();
    syncPointerLockHint();
  }
  $('closeTuner').onclick = () => {
    toggleTuner(false);
    syncMobileControlsVisibility();
  };
  $('tunerStateSelect').addEventListener('change', (e) => {
    controller.manualLightingOverride = true;
    lightingRig.setState(e.target.value, { keepFlashlight: true });
    needsPausedRender = true;
  });
  $('toggleTorchBtn').onclick = () => {
    controller.toggleFlashlight(false);
    needsPausedRender = true;
  };

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Tab') {
      if (!isDebugMode) return;
      e.preventDefault();
      toggleTuner();
      return;
    }
    if (e.code === 'KeyP' && !e.repeat) {
      if (!isDebugMode) return;
      perf.setVisible(!perf.visible);
      if (optShowPerf) optShowPerf.checked = perf.visible;
      return;
    }

    // Handle Esc cleanly across credits, modals, pause menu, and gameplay
    if (e.code === 'Escape' && !e.repeat) {
      if (appMode === 'ending_black' || appMode === 'credits') {
        e.preventDefault();
        finishCreditsToMainMenu();
        return;
      }
      if (activeSubModal) {
        e.preventDefault();
        closeSubModal();
        return;
      }
      if (appMode === 'paused') {
        e.preventDefault();
        resumeGame(true);
        return;
      }
      if (appMode === 'playing' && controller.active) {
        if (lockModal.isOpen()) {
          lockModal.handleKeyDown(e);
          return;
        }
        if (controller.readerItem) {
          e.preventDefault();
          controller.interact(openReader, closeReader, openLockModal);
          return;
        }
        e.preventDefault();
        pauseGame();
        return;
      }
      return;
    }

    if (appMode !== 'playing' || !controller.active) return;
    audio.start();

    if (lockModal.isOpen()) {
      lockModal.handleKeyDown(e);
      return;
    }

    if (controller.readerItem) {
      e.preventDefault();
      if (!e.repeat && e.code === 'KeyE') {
        controller.interact(openReader, closeReader, openLockModal);
      }
      return;
    }

    if (e.code === 'KeyF' && !e.repeat) {
      e.preventDefault();
      controller.toggleFlashlight(false);
      return;
    }

    if (e.code === 'KeyV' && !e.repeat && tunerEl.hidden) {
      e.preventDefault();
      controller.triggerCrowbarAttack();
      return;
    }

    if (e.code === 'KeyR' && !e.repeat && tunerEl.hidden && controller.phase === 'combat_proto') {
      e.preventDefault();
      controller.resetCombatProtoArena();
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) controller.triggerJump();
      return;
    }

    if (
      [
        'KeyW', 'KeyS', 'KeyA', 'KeyD',
        'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
        'ShiftLeft', 'ShiftRight',
        'KeyC', 'ControlLeft', 'ControlRight',
        'KeyE'
      ].includes(e.code)
    ) {
      e.preventDefault();
      controller.keys.add(e.code);
    }
    if (e.code === 'KeyE' && !e.repeat) {
      controller.interact(openReader, closeReader, openLockModal);
    }
  });

  window.addEventListener('keyup', (e) => {
    controller.keys.delete(e.code);
  });

  // Clean public debug/test handle
  window.__EMU600 = {
    isDebugMode,
    isLegacyLoad,
    isMobileEdition: true,
    mobileControls,
    getLoadOptStats: () => ({ ...loadCtx.stats, legacyLoad: isLegacyLoad }),
    getMobileAudit: () => ({
      dprCap: maxPixelRatio,
      appliedDpr: renderer.getPixelRatio(),
      quality: settings.quality,
      sunShadow: lightingRig.sunLight.shadow.mapSize.x,
      flashlightShadow: lightingRig.flashlight.spot.shadow.mapSize.x,
      touchStats: mobileControls?.getStats?.(),
      audioState: audio.ctx?.state || 'uninitialized',
      decodedVoicesCached: audio.voiceBuffers?.size || 0,
      bgmStreamReady: Boolean(audio.bgmEl)
    }),
    voiceConfig,
    scene,
    camera,
    renderer,
    controller,
    carriagePool,
    characters,
    props,
    act4Props,
    act5Chase,
    act5Corridor,
    act6Station,
    act7Station,
    crowbarCombat,
    audio,
    lightingRig,
    mainMenuStage,
    perf,
    getAppMode: () => appMode,
    getSettings: () => ({ ...settings }),
    registerAct6AudioHooks: (hooks) => audio.registerAct6AudioHooks(hooks),
    registerAct7AudioHooks: (hooks) => audio.registerAct7AudioHooks(hooks),
    onAct7Entry: null,
    getAct5Debug: () => ({ ...act5Chase.getDebugStats(), corridor16: act5Corridor.getDebugStats() }),
    getVoiceDebug: () => audio.getVoiceDebugStats(),
    setSubtitlesEnabled: (flag) => applySettings({ ...settings, subtitlesEnabled: Boolean(flag) }, { persist: false }),
    enterMainMenu,
    startNewGame,
    pauseGame,
    resumeGame,
    startEndingCreditsSequence,
    finishCreditsToMainMenu,
    jumpToAct: (id) => {
      if (!isDebugMode) return;
      mainMenuStage.exit();
      mainMenuEl.hidden = true;
      pauseMenuEl.hidden = true;
      closeAllSubModals();
      controller.jumpToAct(id);
      controller.active = true;
      appMode = 'playing';
      setGameplayHudVisible(true);
    },
    setHudVisible(flag) {
      setGameplayHudVisible(flag);
      if (isDebugMode) perf.setVisible(flag);
    }
  };

  // Boot into Cinematic Main Menu by default (or direct act ONLY when ?debug=1&act=...)
  let jumpedAtBoot = false;
  if (isDebugMode) {
    const urlFps = params.get('fps');
    if (urlFps !== null) {
      applySettings({ ...settings, fpsLimit: Number(urlFps) }, { persist: false });
    }
    const urlAct = params.get('act');
    if (urlAct) {
      jumpedAtBoot = true;
      mainMenuStage.exit();
      mainMenuEl.hidden = true;
      pauseMenuEl.hidden = true;
      controller.jumpToAct(urlAct);
      controller.active = true;
      controller.swayEnabled = false;
      appMode = 'playing';
      setGameplayHudVisible(true);
      needsPausedRender = true;
      syncPointerLockHint();
    }
    const urlYaw = params.get('yaw');
    const urlPitch = params.get('pitch');
    const urlX = params.get('x');
    const urlZ = params.get('z');
    if (urlX !== null) controller.x = Number(urlX);
    if (urlZ !== null) controller.z = Number(urlZ);
    if (urlYaw !== null) controller.yaw = Number(urlYaw);
    if (urlPitch !== null) controller.pitch = Number(urlPitch);
    if (urlX !== null || urlZ !== null || urlYaw !== null || urlPitch !== null) {
      controller.syncWorldCarriageAnchor(true);
      controller.applyCamera(0);
      needsPausedRender = true;
    }
    if (params.get('torch') === '1') {
      controller.hasFlashlight = true;
      lightingRig.flashlight.setEnabled(true);
    }
    if (params.get('hud') === '0') {
      window.__EMU600.setHudVisible(false);
    }
  }

  if (!jumpedAtBoot) {
    enterMainMenu({ fadeIn: false });
  }

  if (!isLegacyLoad) {
    // Trigger controlled background MP3 preload strictly AFTER critical visual assets & Main Menu ready
    setTimeout(() => {
      audio.startBackgroundPreload({ maxConcurrency: 4 });
    }, 0);
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      lastRenderTime = performance.now();
      if (appMode === 'paused') needsPausedRender = true;
      // iOS Safari / Chrome WebKit returns with AudioContext in 'interrupted' or 'suspended' state
      if (appMode === 'playing' || appMode === 'menu') {
        audio.resume();
      }
    } else {
      controller.keys.clear();
      controller.clearTouchMove();
      mobileControls?.resetAllInputs?.();
    }
  });

  function syncHudOverlay(hud) {
    statusEl.textContent = hud.status;
    promptEl.textContent = hud.prompt;
    const showCaption = Boolean(settings.subtitlesEnabled) || controller.phase === 'act7_ending';
    captionEl.textContent = showCaption ? hud.caption : '';
    fadeEl.style.opacity = String(hud.fadeOpacity || 0);
    if (vignetteEl) {
      vignetteEl.style.opacity = String(hud.vignette || 0);
    }
    if (dotEl) {
      dotEl.classList.toggle('hit-confirm', Boolean(crowbarCombat.isHitConfirmActive()));
    }
    if (qteOverlayEl) {
      const active = Boolean(hud.qte?.active);
      qteOverlayEl.hidden = !active;
      if (active) {
        const p = Math.max(0, Math.min(1, hud.qte.progress || 0));
        if (qteProgressCircle) {
          qteProgressCircle.style.strokeDashoffset = String(QTE_RING_CIRCUMFERENCE * (1 - p));
        }
        if (qtePctEl) qtePctEl.textContent = `${Math.round(p * 100)}%`;
        if (qteLabelEl && hud.qte.label) qteLabelEl.textContent = hud.qte.label;
      }
    }
    mobileControls?.syncHud?.(hud);
  }

  function animate(now) {
    requestAnimationFrame(animate);
    if (document.hidden) return;

    // 1. Cinematic Main Menu mode (isolated low-angle camera, flashlight flicker, rare monster silhouette; ZERO gameplay ticks!)
    if (appMode === 'menu' || appMode === 'starting') {
      const elapsedMs = now - lastRenderTime;
      if (fpsLimit > 0) {
        const minFrameMs = 1000 / fpsLimit;
        if (elapsedMs < minFrameMs - 1.5) return;
      }
      lastRenderTime = now;
      const realDt = Math.max(0.001, Math.min(elapsedMs / 1000, 0.25));
      const simDt = Math.min(realDt, 0.05);
      const totalTime = now * 0.001;

      mainMenuStage.update(simDt, totalTime);
      syncMenuAudioHint();
      renderer.render(scene, mainMenuStage.menuCamera);

      if (isDebugMode && perf.visible) {
        const mSt = mainMenuStage.getDebugStats();
        const voSt = audio.getVoiceDebugStats();
        const act5Line = `MAIN_MENU | Beam:${mSt.beamIntensity} Mon:${mSt.monsterVisible ? 'VISIBLE' : 'off'} Flk:${mSt.flickerCounter} App:${mSt.monsterAppearanceCount} Fx:${mSt.effectsEnabled ? 'ON' : 'OFF'}\nBGM     : ${voSt.bgmMode}(nodes=${voSt.bgmNodes},v=${voSt.bgmVolume}) M:${voSt.overallVolume} A:${voSt.ambientVolume}\nVO      : P:${voSt.enabled ? 'ON' : 'OFF'}(${voSt.availableFiles}/${voSt.totalDefined}) PA:(${voSt.paAvailable}/${voSt.paTotal}) NPC:${voSt.npcEnabled ? 'ON' : 'OFF'}(${voSt.npcAvailable}/${voSt.npcTotal})`;
        perf.update(realDt, {
          x: mainMenuStage.menuCamera.position.x,
          y: mainMenuStage.menuCamera.position.y,
          z: mainMenuStage.menuCamera.position.z,
          door: null,
          act5Line
        });
      }
      return;
    }

    // 1.5. Phase 5B Wordless Black Pause & Cinematic Auto-Rolling End Credits
    if (appMode === 'ending_black' || appMode === 'credits' || appMode === 'credits_exit') {
      const elapsedMs = now - lastRenderTime;
      lastRenderTime = now;
      const realDt = Math.max(0.001, Math.min(elapsedMs / 1000, 0.25));
      if (appMode === 'credits' && endingCreditsReelEl) {
        const dt = Math.min(realDt, 0.05);
        creditsElapsed += dt;
        const u = Math.min(1, creditsElapsed / CREDITS_ROLL_SECONDS);
        const y = creditsStartY + (creditsEndY - creditsStartY) * u;
        endingCreditsReelEl.style.transform = `translateY(${y.toFixed(1)}px)`;
        if (u >= 1) {
          finishCreditsToMainMenu();
        }
      }
      if (isDebugMode && perf.visible) {
        const voSt = audio.getVoiceDebugStats();
        const act5Line = `END_CREDITS | Mode:${appMode} t=${creditsElapsed.toFixed(1)}s/${CREDITS_ROLL_SECONDS}s\nBGM     : ${voSt.bgmMode}(nodes=${voSt.bgmNodes},v=${voSt.bgmVolume}) M:${voSt.overallVolume} A:${voSt.ambientVolume}`;
        perf.update(realDt, { x: 0, y: 0, z: 0, door: null, act5Line });
      }
      return;
    }

    // 2. True Freeze-Pause mode: ZERO gameplay/monster/hand/QTE/story/audio ticks!
    if (appMode === 'paused' || !controller.active) {
      if (!needsPausedRender) return;
      needsPausedRender = false;
      lastRenderTime = now;
      const hud = controller.getHudState();
      syncHudOverlay(hud);
      post.render(scene, camera, lightingRig.state.id, settings, hud);
      return;
    }

    // 3. Active Gameplay loop
    const elapsedMs = now - lastRenderTime;
    if (fpsLimit > 0) {
      const minFrameMs = 1000 / fpsLimit;
      if (elapsedMs < minFrameMs - 1.5) return;
    }
    lastRenderTime = now;

    const realDt = Math.max(0.001, Math.min(elapsedMs / 1000, 0.25));
    const simDt = Math.min(realDt, 0.05);
    const totalTime = now * 0.001;

    controller.update(simDt, totalTime);
    audio.update(simDt, true);
    characters.update(simDt, totalTime);
    carriagePool.update(simDt);
    exterior.update(simDt);
    lightingRig.update(totalTime, simDt, camera, controller);
    car8Skin.update(controller, lightingRig, simDt);

    const hud = controller.getHudState();
    syncHudOverlay(hud);

    post.render(scene, camera, lightingRig.state.id, settings, hud);

    if (isDebugMode) {
      let nearD = controller.getNearDoor();
      if (!nearD && carriagePool.gangwayDoors.length) {
        nearD = carriagePool.gangwayDoors.reduce((best, cur) =>
          Math.abs(cur.atZ - controller.z) < Math.abs(best.atZ - controller.z) ? cur : best
        );
      }
      let act5Line = '';
      if (['act5_intro', 'chase'].includes(controller.phase)) {
        const st = act5Chase.getDebugStats();
        const firstH = st.activeHands[0];
        const c16St = act5Corridor.getDebugStats();
        const handDesc = c16St.visible
          ? `C16:${c16St.totalHands}h Calm=${c16St.calmProgress} Mid1=${c16St.sampleMid1}`
          : firstH
            ? `${firstH.slotId}:${firstH.clip} Mid1=${firstH.middle1RotX} Idx1=${firstH.index1RotX}`
            : `Rig=${st.bonesPerHand}bones`;
        const qtePct = controller.activeQte ? `${Math.round(controller.activeQte.progress * 100)}%` : 'off';
        act5Line = `${controller.phase} | CamY:${camera.position.y.toFixed(2)} | Mon:${st.monsterVisible ? st.monsterZ : 'off'} | ${handDesc} | QTE:${qtePct}`;
      } else if (['act6', 'act7_entry'].includes(controller.phase)) {
        const spdPct = Math.round((controller.act6SpeedRatio || 0) * 100);
        const hooksCount = audio.act6HookLog.length;
        const monState = controller.car8MonsterState || 'hidden';
        const monTag = monState === 'hidden' ? 'hidden' : `${monState}@${Number(controller.car8MonsterZ || 0).toFixed(1)}`;
        const qtePct = controller.activeQte ? `${Math.round(controller.activeQte.progress * 100)}%` : 'off';
        act5Line = `${controller.phase} | Spd:${spdPct}% | Door:${controller.act6DoorUnlocked ? 'READY' : 'WAIT'} | Mon:${monTag} | QTE:${qtePct} | Hooks:${hooksCount}`;
      } else if (controller.phase === 'anomaly') {
        const carTotal = gameplayConfig.carriage.carCenters.length;
        const carIdxNow = controller.getCurrentCarNumber() - 1;
        const optTotal = (dialogueConfig.act4?.logs || []).length;
        const newsTotal = (puzzlesConfig?.newspapers || []).length;
        const l5 = controller.unlockedLocks.has('lock_car5') ? 'OPEN' : 'LOCK';
        const l6 = controller.unlockedLocks.has('lock_car6') ? 'OPEN' : 'LOCK';
        const hSt = v02Hands.getDebugStats(carIdxNow);
        const cb = crowbarCombat.getDebugStats();
        const qtePct = controller.activeQte ? `${Math.round(controller.activeQte.progress * 100)}%` : 'off';
        const pausedTag = controller.isCombatPaused() ? 'PAUSED' : 'LIVE';
        if (carIdxNow >= 4 && carIdxNow <= 6) {
          act5Line = `v02-2D | Car:${carIdxNow + 1}/${carTotal} | H:${hSt.carRepelled}/${hSt.carTotal}(Act:${hSt.carActive}) Bg7:${hSt.car7BgVisible ? hSt.car7BgCount : 0} | Hit:${cb.hits} Rep:${cb.repels} | QTE:${qtePct} | ${pausedTag} | News:${controller.readNewspapers.size}/${newsTotal} | L5:${l5} L6:${l6} | Last:${cb.lastResult}`;
        } else {
          act5Line = `v02-2D | Cars:${carTotal} | Car:${carIdxNow + 1}/${carTotal} | Rack:${controller.act4RackCleared ? 'CLR' : 'BLK'} | Crack:${controller.act4WindowCracked ? 'ON' : 'OFF'} | News:${controller.readNewspapers.size}/${newsTotal} | L5:${l5} L6:${l6} | OptLogs:${controller.readAct4Logs.size}/${optTotal}`;
        }
      } else if (controller.phase === 'combat_proto') {
        const cb = crowbarCombat.getDebugStats();
        const qtePct = controller.activeQte ? `${Math.round(controller.activeQte.progress * 100)}%` : 'off';
        act5Line = `combat_proto | CB:${cb.crowbarLoaded ? 'ok' : 'err'} | Swg:${cb.swings} Hit:${cb.hits} Repel:${cb.repels} | ActH:${cb.activeHands}/6 | Bar:${cb.barrierCleared ? 'CLR' : 'BLK'} | QTE:${qtePct} | Last:${cb.lastResult}`;
      } else if (['act7_station', 'act7_ending'].includes(controller.phase)) {
        const rcOk = act7Station.raincoatLoaded ? 'ok' : 'err';
        const hooksCount = audio.act7HookLog.length;
        const trailPct = Math.round((controller.act7TrailProgress || 0) * 100);
        const jossN = act7Station.mountainTrail?.jossCount || 0;
        const zoneTag = controller.act7TrailEntered ? 'TRAIL' : 'PLAT';
        act5Line = `${controller.phase} | ${zoneTag}:${trailPct}% | Insp:${controller.act7Inspected.size}/3 | RC:${rcOk} | Joss:${jossN} | Sil:${controller.act7SilhouetteState} | Amb:${Math.round((controller.act7AmbientFade ?? 1) * 100)}% | Hooks:${hooksCount}`;
      }
      const plTag = `MOBILE-TOUCH Yaw:${controller.yaw.toFixed(2)} Swg:${crowbarCombat.getDebugStats().swings}`;
      const audSt = audio.getDebugStats();
      const audLoops = audSt.activeLoops.length ? audSt.activeLoops.join(',') : 'none';
      const audTag = `${audSt.state}(${audSt.decodedCount}/${audSt.totalManifest}) [${audLoops}] sfx:${audSt.lastSfx}`;
      const voSt = audio.getVoiceDebugStats();
      const voTag = `P:${voSt.enabled ? 'ON' : 'OFF'}(${voSt.availableFiles}/${voSt.totalDefined}) PA:(${voSt.paAvailable}/${voSt.paTotal}) NPC:${voSt.npcEnabled ? 'ON' : 'OFF'}(${voSt.npcAvailable}/${voSt.npcTotal}) BGM:${voSt.bgmMode}(n=${voSt.bgmNodes},v=${voSt.bgmVolume}) M:${voSt.overallVolume} A:${voSt.ambientVolume} V:${voSt.volume}/${voSt.npcVolume}/${voSt.paVolume} play=${voSt.playingEvent} pa=${voSt.playingPa} npc=${voSt.playingNpc} last=${voSt.lastEvent} n=${voSt.triggerCount}`;
      act5Line = act5Line
        ? `${act5Line}\nCtrl    : ${plTag}\nAudio   : ${audTag}\nVO      : ${voTag}`
        : `${plTag}\nAudio   : ${audTag}\nVO      : ${voTag}`;
      perf.update(realDt, {
        x: controller.x,
        y: controller.y,
        z: controller.z,
        door: nearD,
        act5Line
      });
    }
  }

  requestAnimationFrame(animate);
}

boot().catch((err) => {
  const errorBox = document.getElementById('errorBox');
  const startBtn = document.getElementById('menuStartBtn');
  const loadPanel = document.getElementById('menuLoadPanel');
  if (loadPanel) loadPanel.hidden = true;
  if (errorBox) {
    errorBox.hidden = false;
    errorBox.textContent = `初始化失敗：${err.message}`;
  }
  if (startBtn) startBtn.textContent = '載入失敗';
  console.error(err);
});
