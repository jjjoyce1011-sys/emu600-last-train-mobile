import * as THREE from 'three';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const ease = (t) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};
const shortestAngle = (target, current) => Math.atan2(Math.sin(target - current), Math.cos(target - current));

/**
 * Act 5 Upgraded Story & Player Controller:
 * - Full Dual-Door Inter-Car Connectors across Cars 1..4, Endless Car 5 (5-1..5-6), and Car 6
 * - Manual E opening for all gangway doors (with fast chase-door feel in Act 5) + Manual-only F flashlight
 * - Act 4 full gameplay + Act 5 scripted Monster Chase, Jump (Space), Crouch (C/Ctrl),
 *   Crowbar Breach Barricades, Rigged Giant Black Hand Dodges & Circular QTE Escape, and Car 6 N3 Arrival
 */
export class StoryController {
  constructor(camera, canvas, gameplayConfig, dialogueConfig, { carriagePool, characters, props, act4Props, act5Chase, act5Corridor, act6Station, act7Station, crowbarCombat, v02Hands, puzzlesConfig, newspaperProps, chainLockProps, exterior, lightingRig, audio }) {
    this.camera = camera;
    this.canvas = canvas;
    this.cfg = gameplayConfig;
    this.dlg = dialogueConfig;
    this.carriagePool = carriagePool;
    this.characters = characters;
    this.props = props;
    this.act4Props = act4Props;
    this.act5Chase = act5Chase;
    this.act5Corridor = act5Corridor;
    this.act6Station = act6Station;
    this.act7Station = act7Station;
    this.crowbarCombat = crowbarCombat;
    this.v02Hands = v02Hands;
    this.puzzlesConfig = puzzlesConfig;
    this.newspaperProps = newspaperProps;
    this.chainLockProps = chainLockProps;
    this.exterior = exterior;
    this.lightingRig = lightingRig;
    this.audio = audio;

    this.keys = new Set();
    this.touchMove = { forward: 0, strafe: 0, sprint: false };
    this.active = false;
    this.readerItem = null;
    this.drag = null;

    this.sensitivity = 0.0012;
    this.swayEnabled = true;
    this.manualLightingOverride = false;
    this._lastSyncedZ = null;

    this.resetGame();
  }

  carZ(carIdx, localZ) {
    const centers = this.cfg.carriage.carCenters || [0.0, -15.8, -31.6, -47.4, -63.2];
    return (centers[carIdx] ?? 0) + localZ;
  }

  resetGame() {
    this.clearTouchMove();
    const p = this.cfg.player;
    this.x = p.seatedPos.x;
    this.y = p.seatedEyeHeight;
    this.z = p.seatedPos.z;
    this.yaw = p.seatedLook.yaw;
    this.pitch = p.seatedLook.pitch;

    this.phase = 'wake';
    this.elapsed = 0;
    this.night = false;
    this.riseFromX = this.x;
    this.bob = 0;
    this.fadeOpacity = 0;

    this.riderProgress = this.dlg.act2.riders.map(() => 0);
    this.activeTalkText = '';
    this.activeTalkTimer = 0;
    this.activeTalkIsVoice = false;
    this.activeTalkIsBroadcast = false;
    this.activeRiderId = null;
    this.riderInteractCooldown = 0;
    this.activeRiderVoiceId = null;
    this.activeRiderVoiceZ = null;
    this.act4BroadcastDeferCooldown = 0;

    // Phase 4C: One-shot voice trigger guards & first-encounter minimal combat hints
    this.firedWakeVoice = new Set();
    this.firedAct4OpeningVoice = new Set();
    this.firedAfterNight2Voice = false;
    this.firedCar5FirstHand = false;
    this.changePa1Fired = false;
    this.changePa2Fired = false;
    this.pendingAct7ArrivalVoice = false;
    this.flashlightCaption1Dur = 2.6;
    this.shownCombatHintTypes = new Set();
    this.combatHintText = '';
    this.combatHintTimer = 0;

    this.enteredCar2 = false;
    this.enteredCar3 = false;
    this.enteredCar4 = false;
    this.enteredCar5 = false;
    this.enteredCar6 = false;
    this.inCar4DarkZone = false;
    this.manualLightingOverride = false;
    this.changeShakeSoundPlayed = false;

    // Jump & Crouch posture physics (exact analytic arc for 30/60 FPS determinism + BUG-10 ceiling clamp!)
    this.jumpY = 0;
    this.jumpVy = 0;
    this.jumpActive = false;
    this.jumpTime = 0;
    this.jumpBufferTimer = 0;
    this.crouchBlend = 0;
    this.wasCrouching = false;

    this.hasFlashlight = false;
    this.flashlightPickupTimer = 0;
    this.door3FlashlightHintTimer = 0;
    this.car4FlashlightWarnCooldown = 0;
    this.hasCrowbar = false;
    this.door3Tried = false;
    this.door3Prying = false;
    this.door3PryTime = 0;
    this.door3Cleared = false;
    this.readClues = new Set();
    this.readerItem = null;

    // Act 4 state
    this.act4RackCleared = false;
    this.act4RackClearing = false;
    this.act4RackClearTime = 0;
    this.readAct4Logs = new Set();
    this.pendingAllLogsToast = false;
    this.act4WindowCued = false;
    this.act4WindowUsed = false;
    this.act4WindowCracked = false;
    this.act4WindowScene = null;
    this.act4BroadcastTimer = 0;
    this.act4BroadcastIdx = 0;

    // Phase 2C: Car 5 & Car 6 Newspaper & Dual Padlock Puzzle state
    this.inRedZone = false;
    this.enteredCar6Puzzle = false;
    this.enteredCar7Puzzle = false;
    this.unlockedLocks = new Set();
    this.readNewspapers = new Set();
    this.activeLockId = null;
    this.modalGraceTimer = 0;

    // Act 5 Endless Chase state
    this.act5IntroState = 'none'; // 'none' | 'approaching' | 'flicker' | 'flash' | 'done'
    this.act5IntroTimer = 0;
    this.act5ChaseTime = 0;
    this.monsterZ = 0;
    this.monsterVisible = false;
    this.monsterFacingMinusZ = true;
    this.act5BarrierClearing = null;
    this.activeQte = null; // { slot, progress, time }
    this.qteImmunity = 0;
    this.chaseSlowTimer = 0;
    this.chasePunchTimer = 0;
    this.act5StageAnnounced = new Set();
    this.corridor16Entered = false;
    this.corridor16Cleared = false;
    this.corridor16StandTimer = 0;

    // Act 6 / Car 8 Calm Arrival, Deceleration, First Monster Charge & Exit to Wangyun Station
    this.act6Elapsed = 0;
    this.act6SpeedRatio = 1.0;
    this.act6Broadcast1Fired = false;
    this.act6Broadcast2Fired = false;
    this.act6DoorUnlocked = false;
    this.act6ExitScene = null; // { t, startYaw, startPitch }
    this.act7HandoffReached = false;
    this.car8MonsterState = 'hidden'; // 'hidden' | 'flicker' | 'pause' | 'charging' | 'grabbing' | 'staggered'
    this.car8MonsterTimer = 0;
    this.car8MonsterZ = 0;
    this.car8FootstepTimer = 0;
    this.car8MonsterTarget = {
      id: 'car8_monster',
      state: 'idle',
      extend: 0,
      hitCenter: new THREE.Vector3(0.18, 1.35, 0)
    };

    // Act 7 Wangyun Station Exploration & Ending state
    this.act7Elapsed = 0;
    this.act7FadeInTimer = 0;
    this.act7Inspected = new Set();
    this.act7SilhouetteState = 'hidden'; // 'hidden' | 'watching' | 'vanishing' | 'gone'
    this.act7SilhouetteTimer = 0;
    this.act7SilhouetteFade = 0;
    this.act7EndingFadeTimer = 0;
    this.act7EndingReached = false;
    this.act7TrailEdgeWarnCooldown = 0;
    this.act7TrailEntered = false;
    this.act7TrailMidEntered = false;
    this.act7TrailDepth = 0;
    this.act7TrailProgress = 0;
    this.act7AmbientFade = 1.0;

    if (this.carriagePool?.root) this.carriagePool.root.visible = true;
    if (this.exterior?.root) this.exterior.root.visible = true;

    for (const d of this.carriagePool.gangwayDoors) {
      d.slide = 0;
      d.open = false;
      d.closing = false;
      d.entry = 1;
      d.group.position.x = 0;
    }

    this.lightingRig.setState('day_c', { keepFlashlight: false });
    this.lightingRig.flashlight.setEnabled(false);
    this.carriagePool.setNightMarquee(false);
    this.characters.setNightMode(false);
    this.characters.setYellowState('approaching', 0);
    this.props.setNightVisible(false);
    this.props.setCrowbarCollected(false);
    this.props.setBackpackTorchTaken(false);
    this.act4Props?.reset();
    this.act5Chase?.reset();
    this.act5Corridor?.reset();
    this.act6Station?.reset();
    this.act7Station?.reset();
    this.crowbarCombat?.resetProtoArena();
    this.v02Hands?.reset();
    this.chainLockProps?.reset();
    this.attackSuppressTimer = 0;
    this.protoBarrierClearing = false;
    this.exterior?.setCruiseSpeed?.(this.cfg.exterior?.cruiseSpeed || 6.5);
    this.isMovingNow = false;
    this.isSprintingNow = false;
    this.audio.resetAudioState(0.12);
    this.audio.setNightMode(false);
    this.audio.setChaseMode(false, 0);
    this.audio.setCorridorIntensity(0);
    this.audio.setAct6Silence(false);
    this.audio.setTrainSpeedRatio(1.0);

    this._lastSyncedZ = null;
    this.syncWorldCarriageAnchor(true);
    this.applyCamera(0);
    this._syncAudioSceneState();
  }

  _syncAudioSceneState() {
    this.audio.syncSceneState({
      phase: this.phase,
      night: this.night,
      speedRatio: this.phase === 'act6' ? this.act6SpeedRatio : this.isAct7Phase() ? 0 : 1.0,
      isMoving: Boolean(this.isMovingNow),
      isSprinting: Boolean(this.isSprintingNow),
      isGrounded: !this.jumpActive && this.jumpY <= 0.02,
      chaseProximity: this.audio.chaseProximity,
      corridorIntensity: this.audio.corridorIntensity,
      inCar4DarkZone: this.inCar4DarkZone,
      act6Elapsed: this.act6Elapsed,
      act7SilhouetteState: this.act7SilhouetteState,
      act7TrailDepth: this.act7TrailDepth,
      act7AmbientFade: this.act7AmbientFade
    });
  }

  /**
   * Developer/QA instant chapter & Round 1A connector jumps
   */
  jumpToAct(target) {
    this.resetGame();
    if (target === '1') {
      // Standard Act 1 wake
    } else if (target === '1_request') {
      this.phase = 'request';
      this.elapsed = 0.2;
      this.characters.setYellowState('standing_request', 1);
      this.audio.playNpcVoice('npc_raincoat_request');
    } else if (target === '1_door1a') {
      this.phase = 'walk';
      this.x = -0.10;
      this.y = this.cfg.player.standingEyeHeight;
      this.z = -5.45;
      this.yaw = 0;
      this.pitch = -0.04;
      this.characters.setYellowState('seated_bowed', 1);
    } else if (target === '1_connector') {
      this.phase = 'walk';
      this.x = 0.0;
      this.y = this.cfg.player.standingEyeHeight;
      this.z = -7.90;
      this.yaw = 0;
      this.pitch = -0.06;
      this.characters.setYellowState('seated_bowed', 1);
    } else if (target === '2') {
      this.phase = 'walk';
      this.x = -0.14;
      this.y = this.cfg.player.standingEyeHeight;
      this.z = this.carZ(1, 5.6); // Inside Car 2 looking forward down Car 2
      this.yaw = 0;
      this.pitch = -0.04;
      this.characters.setYellowState('seated_bowed', 1);
      this.enteredCar2 = true;
    } else if (target === '2_back') {
      this.phase = 'walk';
      this.x = 0.0;
      this.y = this.cfg.player.standingEyeHeight;
      this.z = this.carZ(1, 5.45); // Inside Car 2 looking BACK toward Door 1B & Connector 1
      this.yaw = Math.PI;
      this.pitch = -0.04;
      this.characters.setYellowState('seated_bowed', 1);
      this.enteredCar2 = true;
    } else if (target === '2_door2a') {
      this.phase = 'walk';
      this.x = -0.08;
      this.y = this.cfg.player.standingEyeHeight;
      this.z = this.carZ(1, -5.45); // Car 2 before Door 2A -> conn_2_3 -> Door 2B -> Car 3
      this.yaw = 0;
      this.pitch = -0.04;
      this.characters.setYellowState('seated_bowed', 1);
      this.enteredCar2 = true;
    } else if (target === '3_day') {
      this.phase = 'walk';
      this.x = -0.16;
      this.y = this.cfg.player.standingEyeHeight;
      this.z = this.carZ(2, 5.8);
      this.yaw = 0;
      this.pitch = -0.04;
      this.characters.setYellowState('seated_bowed', 1);
      this.enteredCar2 = true;
      this.enteredCar3 = true;
    } else if (target === '3_night') {
      this.phase = 'explore';
      this.night = true;
      this.x = 0.22;
      this.y = this.cfg.player.standingEyeHeight;
      this.z = this.carZ(2, -1.7);
      this.yaw = Math.PI * 0.85;
      this.pitch = -0.06;
      this.enteredCar2 = true;
      this.enteredCar3 = true;
      this.applyNightShiftVisuals();
    } else if (target === '3_door_nobar') {
      this.phase = 'explore';
      this.night = true;
      this.hasFlashlight = true;
      this.hasCrowbar = false;
      this.x = -0.08;
      this.y = this.cfg.player.standingEyeHeight;
      this.z = this.carZ(2, -5.75);
      this.yaw = 0;
      this.pitch = -0.05;
      this.enteredCar2 = true;
      this.enteredCar3 = true;
      this.applyNightShiftVisuals();
      this.props.setBackpackTorchTaken(true);
      // Flashlight starts OFF by default even when carried (player toggles manually with F)
    } else if (target === '3_door') {
      this.phase = 'explore';
      this.night = true;
      this.hasFlashlight = true;
      this.hasCrowbar = true;
      this.x = -0.08;
      this.y = this.cfg.player.standingEyeHeight;
      this.z = this.carZ(2, -5.75);
      this.yaw = 0;
      this.pitch = -0.05;
      this.enteredCar2 = true;
      this.enteredCar3 = true;
      this.applyNightShiftVisuals();
      this.props.setBackpackTorchTaken(true);
      this.props.setCrowbarCollected(true);
    } else if (target === '4_n2') {
      this.phase = 'anomaly';
      this.elapsed = 0;
      this.night = true;
      this.hasFlashlight = true;
      this.hasCrowbar = true;
      this.door3Cleared = true;
      this.enteredCar2 = true;
      this.enteredCar3 = true;
      this.enteredCar4 = true;
      this.inCar4DarkZone = true;
      this.x = 0.0;
      this.y = this.cfg.player.standingEyeHeight;
      this.z = this.carZ(3, 5.80); // Car 4 entry facing forward (flashlight OFF by default!)
      this.yaw = 0;
      this.pitch = -0.04;
      this.applyNightShiftVisuals();
      this.lightingRig.setState('night_n2', { keepFlashlight: true });
      this.props.setBackpackTorchTaken(true);
      this.props.setCrowbarCollected(true);
    } else if (target === '4_rack') {
      this.phase = 'anomaly';
      this.elapsed = 12.0;
      this.night = true;
      this.hasFlashlight = true;
      this.hasCrowbar = true;
      this.door3Cleared = true;
      this.enteredCar2 = true;
      this.enteredCar3 = true;
      this.enteredCar4 = true;
      this.inCar4DarkZone = true;
      this.act4WindowCued = true;
      this.act4WindowUsed = true;
      this.act4WindowCracked = true;
      this.act4Props?.setWindowCracked(true);
      this.x = 0.0;
      this.y = this.cfg.player.standingEyeHeight;
      this.z = this.carZ(3, -1.10); // Right before collapsed luggage rack (flashlight OFF by default)
      this.yaw = 0;
      this.pitch = -0.14;
      this.applyNightShiftVisuals();
      this.lightingRig.setState('night_n2', { keepFlashlight: true });
      this.props.setBackpackTorchTaken(true);
      this.props.setCrowbarCollected(true);
    } else if (target === '4_back') {
      this.phase = 'anomaly';
      this.elapsed = 12.0;
      this.night = true;
      this.hasFlashlight = true;
      this.hasCrowbar = true;
      this.door3Cleared = true;
      this.enteredCar2 = true;
      this.enteredCar3 = true;
      this.enteredCar4 = true;
      this.inCar4DarkZone = true;
      this.x = 0.0;
      this.y = this.cfg.player.standingEyeHeight;
      this.z = this.carZ(3, 5.20); // Inside Car 4 looking BACK toward Door 3B & conn_3_4
      this.yaw = Math.PI;
      this.pitch = -0.04;
      this.applyNightShiftVisuals();
      this.lightingRig.setState('night_n2', { keepFlashlight: true });
      this.props.setBackpackTorchTaken(true);
      this.props.setCrowbarCollected(true);
    } else if (target === '5_entry' || target === '5_intro' || target === '5_chase_test') {
      this._setupAct5JumpBase();
      this.phase = 'anomaly';
      this.enteredCar5 = true;
      this.inRedZone = true;
      this.x = 0.0;
      this.z = this.carZ(4, 5.40);
      this.yaw = 0;
      this.pitch = -0.04;
      this.lightingRig.setState('night_n2_red', { keepFlashlight: true });
      this.showTalk(this.dlg.act4.car5EntryCaption, 4.8, 'c5_enter_red');
    } else if (target === '6_puzzle') {
      this._setupAct5JumpBase();
      this.phase = 'anomaly';
      this.enteredCar5 = true;
      this.enteredCar6Puzzle = true;
      this.inRedZone = true;
      this.unlockedLocks.add('lock_car5');
      this.chainLockProps?.setImmediateUnlocked('lock_car5');
      this.x = 0.0;
      this.z = this.carZ(5, 5.40);
      this.yaw = 0;
      this.pitch = -0.04;
      this.lightingRig.setState('night_n2_red', { keepFlashlight: true });
      this.showTalk(this.dlg.act4.car6EntryCaption, 4.6, 'c6_enter');
    } else if (target === '7_puzzle') {
      this._setupAct5JumpBase();
      this.phase = 'anomaly';
      this.enteredCar5 = true;
      this.enteredCar6Puzzle = true;
      this.enteredCar7Puzzle = true;
      this.inRedZone = true;
      this.unlockedLocks.add('lock_car5');
      this.unlockedLocks.add('lock_car6');
      this.chainLockProps?.setImmediateUnlocked('lock_car5');
      this.chainLockProps?.setImmediateUnlocked('lock_car6');
      this.x = 0.0;
      this.z = this.carZ(6, 5.40);
      this.yaw = 0;
      this.pitch = -0.04;
      this.lightingRig.setState('night_n2_red', { keepFlashlight: true });
      this.showTalk(this.dlg.act4.car7EntryCaption, 4.6, 'c7_enter_dense');
    } else if (target === '6_entry') {
      this._setupAct5JumpBase();
      this.x = 0.0;
      const escapeCarIdx = this.cfg.acts.act6?.carIndex ?? Math.max(0, (this.cfg.carriage.carCenters?.length || 8) - 1);
      this.z = this.carZ(escapeCarIdx, 4.60);
      this.yaw = 0;
      this.pitch = -0.04;
      this._enterAct6SafeArrival();
    } else if (target === '7_station') {
      this._setupAct5JumpBase();
      this._enterAct7WangyunStation({ immediateFadeIn: true });
    } else if (target === '7_trail' || target === '7_trail_mid' || target === '7_trail_end') {
      this._setupAct5JumpBase();
      this._enterAct7WangyunStation({ immediateFadeIn: true });
      const originZ = this.act7Station?.originZ ?? this.cfg.acts.act7?.originZ ?? -420.0;
      const lz = target === '7_trail' ? -10.8 : target === '7_trail_mid' ? -29.2 : -47.4;
      const cx = this.act7Station?.getTrailCenterX ? this.act7Station.getTrailCenterX(lz) : -3.12;
      this.x = cx;
      this.z = originZ + lz;
      const fy = this.act7Station?.getFloorHeight ? this.act7Station.getFloorHeight(this.x, this.z) : 0;
      this.y = fy + (this.cfg.player.standingEyeHeight || 1.51);
      this.yaw = 0.0;
      this.pitch = -0.02;
      this.act7TrailEntered = true;
      if (target !== '7_trail') this.act7TrailMidEntered = true;
    } else if (target === 'combat_proto') {
      this._setupAct5JumpBase();
      this._enterCombatPrototype();
    }

    for (const d of this.carriagePool.gangwayDoors) {
      d.slide = 0;
      d.open = false;
      d.closing = false;
      d.group.position.x = 0;
    }
    this._lastSyncedZ = null;
    this.syncWorldCarriageAnchor(true);
    this.applyCamera(0);
    this._syncAudioSceneState();
  }

  _setupAct5JumpBase() {
    this.elapsed = 0;
    this.night = true;
    this.hasFlashlight = true;
    this.hasCrowbar = true;
    this.door3Cleared = true;
    this.act4RackCleared = true;
    for (const lg of this.dlg.act4?.logs || []) this.readAct4Logs.add(lg.id);
    this.enteredCar2 = true;
    this.enteredCar3 = true;
    this.enteredCar4 = true;
    this.enteredCar5 = true;
    this.inCar4DarkZone = true;
    this.y = this.cfg.player.standingEyeHeight;
    this.applyNightShiftVisuals();
    this.props.setBackpackTorchTaken(true);
    this.props.setCrowbarCollected(true);
    this.act4Props?.setRackClearProgress(1, 0);
  }

  _enterAct5ChaseMode(startZ = null) {
    if (startZ !== null) {
      this.x = 0.0;
      this.z = startZ;
      this.yaw = 0;
      this.pitch = -0.04;
    }
    this.phase = 'chase';
    this.act5IntroState = 'done';
    this.act5ChaseTime = 0;
    this.monsterVisible = true;
    this.monsterFacingMinusZ = true;
    this.monsterZ = this.z + (this.cfg.acts.act5.monsterChaseDist || 6.4);
    if (!this.manualLightingOverride) {
      // Preserves approved night_n2_red preset AND strictly preserves manual F flashlight state!
      this.lightingRig.setState('night_n2_red', { keepFlashlight: true });
    }
    this.carriagePool.setChaseMarquee('chase');
    this.audio.setAct6Silence(false);
    this.audio.setChaseMode(true, 0.45);
    this.act5Chase?.updateMonsterVisual(true, this.monsterZ, true, 0, 0.5);
  }

  _enterAct6SafeArrival() {
    this.phase = 'act6';
    this.enteredCar6 = true;
    this.act6Elapsed = 0;
    this.act6SpeedRatio = 1.0;
    this.act6Broadcast1Fired = false;
    this.act6Broadcast2Fired = false;
    this.act6DoorUnlocked = false;
    this.act6ExitScene = null;
    this.act7HandoffReached = false;
    this.fadeOpacity = 0;
    const car8Idx = this.cfg.acts.act6?.carIndex ?? 7;
    this.car8MonsterState = 'hidden';
    this.car8MonsterTimer = 0;
    this.car8MonsterZ = this.carZ(car8Idx, this.cfg.acts.act6?.monsterStartLocalZ ?? -6.35);
    this.car8FootstepTimer = 0;
    if (this.car8MonsterTarget) {
      this.car8MonsterTarget.state = 'idle';
      this.car8MonsterTarget.extend = 0;
      this.car8MonsterTarget.hitCenter.set(0.18, 1.35, this.car8MonsterZ);
    }

    // Thoroughly clear ALL Act 5 chase, QTE, slowdown, monster, and giant hand states!
    this.activeQte = null;
    this.act5BarrierClearing = null;
    this.chaseSlowTimer = 0;
    this.chasePunchTimer = 0;
    this.qteImmunity = 0;
    this.corridor16Cleared = true;
    this.corridor16StandTimer = 0;
    this.monsterVisible = false;
    this.act5Chase?.reset();
    this.act5Corridor?.setGrabState(null);
    this.act5Corridor?.reset();
    this.v02Hands?.reset();
    this.audio.stopAllVoices(0.06);
    this.audio.setChaseMode(false, 0);
    this.audio.setCorridorIntensity(0);
    this.audio.setAct6Silence(true);
    this.audio.setTrainSpeedRatio(1.0);
    this.audio.triggerAct6Audio('act6_enter_calm', { carIndex: this.cfg.acts.act6?.carIndex ?? 7 });
    this.audio.triggerAct6Audio('act6_brake_decel', { duration: this.cfg.acts.act6?.decelerationDuration ?? 8.0 });

    if (!this.manualLightingOverride) {
      // Approved N3 cold-white restoration — strictly preserves player's manual F flashlight state!
      this.lightingRig.setState('night_n3', { keepFlashlight: true });
    }
    this.carriagePool.setChaseMarquee('act6');
    this.act6Station?.update(0.016, 0, this.z, true, 1.0, false, this.lightingRig.reduceFlashes);
    this.showTalk(this.dlg.act6?.entryCaption || this.dlg.act5.car6ArrivalCaption, 3.4, 'c8_enter_calm');
  }

  _startAct6Exit() {
    if (this.act6ExitScene || this.phase !== 'act6') return;
    this.act6ExitScene = { t: 0, startYaw: this.yaw, startPitch: this.pitch };
    this.activeQte = null;
    this.car8MonsterState = 'hidden';
    this.car8MonsterTimer = 0;
    this.monsterVisible = false;
    this.act5Chase?.updateMonsterVisual(false, 0, false, 0, 0);
    this.audio.stopPaVoice(0.12);
    this.audio.setChaseMode(false, 0);
    this.audio.setAct6Silence(true);
    this.keys.clear();
    this.audio.triggerAct6Audio('act6_step_out', { station: '望雲站' });
    this.showTalk(this.dlg.act6?.steppingOutCaption || '哈啊……哈啊……終於逃出來了……', 2.4, 'c8_step_out');
  }

  _onCar8MonsterCrowbarHit() {
    if (this.phase !== 'act6' || this.car8MonsterState !== 'charging' || this.act6ExitScene) return { hit: false, repelled: false };
    const a6 = this.cfg.acts.act6 || {};
    const car8Idx = a6.carIndex ?? 7;
    const farEndZ = this.carZ(car8Idx, a6.monsterStartLocalZ ?? -6.35);
    const pushDir = this.car8MonsterZ <= this.z ? -1 : 1;
    this.car8MonsterZ = clamp(this.car8MonsterZ + pushDir * 1.9, farEndZ, this.carZ(car8Idx, 6.2));
    this.car8MonsterState = 'staggered';
    this.car8MonsterTimer = 1.25;
    this.qteImmunity = Math.max(this.qteImmunity, 1.35);
    this.chasePunchTimer = 0.24;
    this.showTalk(this.dlg.act6?.monsterCrowbarStaggerCaption || '有效！趁現在衝向左側車門！', 2.6);
    return { hit: true, repelled: true };
  }

  isAct7Phase() {
    return this.phase === 'act7_station' || this.phase === 'act7_ending';
  }

  _enterAct7WangyunStation({ immediateFadeIn = false } = {}) {
    const a7 = this.cfg.acts.act7 || {};
    const originZ = this.act7Station?.originZ ?? a7.originZ ?? -420.0;
    const sp = a7.spawn || { x: 0.28, localZ: 11.0, yaw: 0.06, pitch: -0.02 };

    this.phase = 'act7_station';
    this.act7HandoffReached = true;
    this.act6ExitScene = null;
    this.activeQte = null;
    this.act5BarrierClearing = null;
    this.monsterVisible = false;
    this.car8MonsterState = 'hidden';
    this.car8MonsterTimer = 0;
    this.car8MonsterZ = 0;
    this.car8FootstepTimer = 0;
    this.jumpActive = false;
    this.jumpY = 0;
    this.jumpVy = 0;
    this.crouchBlend = 0;
    this.wasCrouching = false;

    this.act7Elapsed = 0;
    this.act7FadeInTimer = immediateFadeIn ? 1.15 : 0;
    this.fadeOpacity = immediateFadeIn ? 0 : 1;
    this.act7Inspected = new Set();
    this.act7SilhouetteState = 'hidden';
    this.act7SilhouetteTimer = 0;
    this.act7SilhouetteFade = 0;
    this.act7EndingFadeTimer = 0;
    this.act7EndingReached = false;
    this.act7TrailEdgeWarnCooldown = 0;
    this.act7TrailEntered = false;
    this.act7TrailMidEntered = false;
    this.act7TrailDepth = 0;
    this.act7TrailProgress = 0;
    this.act7AmbientFade = 1.0;

    // Safely position player standing on Wangyun Station wet concrete platform facing -Z
    this.x = sp.x;
    this.z = originZ + sp.localZ;
    this.y = this.cfg.player.standingEyeHeight || 1.51;
    this.yaw = sp.yaw;
    this.pitch = sp.pitch;
    this.keys.clear();

    // Hide train/exterior/Act6 props and show Wangyun Station 3D world
    if (this.carriagePool?.root) this.carriagePool.root.visible = false;
    if (this.exterior?.root) this.exterior.root.visible = false;
    this.act5Chase?.reset();
    this.act5Corridor?.reset();
    this.act6Station?.reset();
    this.act7Station?.update(0.016, 0, true, { silhouetteState: 'hidden', silhouetteFade: 0 });

    // Apply cool greenish-white foggy night station lighting (strictly preserves manual F flashlight!)
    this.lightingRig.setAnchorZ(originZ);
    if (!this.manualLightingOverride) {
      this.lightingRig.setState('night_wangyun_station', { keepFlashlight: true });
    }
    this.lightingRig.followCameraZ(this.z);

    // Silence train hum completely and fire reserved Act 7 station ambient audio hook
    this.audio.setChaseMode(false, 0);
    this.audio.setCorridorIntensity(0);
    this.audio.setAct6Silence(true);
    this.audio.setTrainSpeedRatio(0);
    this.audio.triggerAct7Audio('act7_station_ambient', { station: '望雲站' });

    try {
      window.dispatchEvent(new CustomEvent('emu600:enterAct7', { detail: { station: '望雲站', fromAct: 6 } }));
    } catch {
      // Ignore outside browser context
    }
    if (typeof window.__EMU600?.onAct7Entry === 'function') {
      window.__EMU600.onAct7Entry({ station: '望雲站', fromAct: 6 });
    }

    this.audio.stopPaVoice(0.08);
    this.audio.stopNpcVoice(0.08);
    if (immediateFadeIn || !this.audio.isVoiceActive(0)) {
      this.pendingAct7ArrivalVoice = false;
      this.audio.stopVoice(0.06);
      this.showTalk(this.dlg.act7?.arrivalCaption || '……車呢？剛才那班車……怎麼不見了？', 4.6, 'a7_station_arrival');
    } else {
      // Let c8_step_out (e.g. 4.83s) finish smoothly into station fade-in before triggering a7_station_arrival!
      this.pendingAct7ArrivalVoice = true;
    }
    this._lastSyncedZ = this.z;
    this.applyCamera(0);
  }

  _enterCombatPrototype() {
    const pIdx = this.crowbarCombat?.protoCarIdx ?? 6;
    this.phase = 'combat_proto';
    this.x = 0.0;
    this.y = this.cfg.player.standingEyeHeight || 1.51;
    this.z = this.carZ(pIdx, 5.45);
    this.yaw = 0;
    this.pitch = -0.04;
    this.activeQte = null;
    this.protoBarrierClearing = false;
    this.attackSuppressTimer = 0;
    this.act5Chase?.reset();
    this.act5Corridor?.reset();
    this.crowbarCombat?.resetProtoArena();
    if (!this.manualLightingOverride) {
      this.lightingRig.setState('night_n2_red', { keepFlashlight: true });
    }
    this.carriagePool.setChaseMarquee('chase');
    this.audio.setAct6Silence(false);
    this.audio.setChaseMode(false, 0);
    this.showTalk('【v0.2 Phase 1 撬棍戰鬥原型】左鍵／V 鍵揮動撬棍擊退怪手・失誤被抓按 E 掙脫・末端按 E 破障・R 重置測試場', 5.8);
  }

  resetCombatProtoArena() {
    if (this.phase !== 'combat_proto') return;
    this.activeQte = null;
    this.protoBarrierClearing = false;
    this.qteImmunity = 0;
    this.crowbarCombat?.resetProtoArena();
    this.showTalk('已重置單節測試車廂（6 隻怪手＋1 道撬棍路障重新就位）', 2.8);
  }

  /**
   * First-person crowbar melee attack with strict safety guards:
   * Blocked while paused/menu open, reading clues/logs, inside QTE, using E interactions, or without crowbar!
   */
  isCombatPaused() {
    // Reserved Phase 2D safe-interaction hook: freezes hand attacks during reading/lock modals + 1.6s grace!
    return Boolean(this.readerItem || this.activeLockId || this.modalGraceTimer > 0);
  }

  onLockModalClosed({ unlocked = false } = {}) {
    this.activeLockId = null;
    this.modalGraceTimer = 1.6;
    this.attackSuppressTimer = 0.35;
    this.keys.clear();
  }

  onLockUnlocked(lockCfg) {
    if (!lockCfg?.id) return;
    this.unlockedLocks.add(lockCfg.id);
    this.chainLockProps?.triggerUnlock(lockCfg.id);
    this.showTalk(
      lockCfg.unlockCaption || '開了！鐵鍊鬆了。',
      4.4,
      lockCfg.unlockVoiceEvent || null
    );
  }

  triggerCrowbarAttack() {
    if (!this.active || !this.hasCrowbar) return false;
    if (this.readerItem || this.activeLockId || this.activeQte) return false;
    if (this.attackSuppressTimer > 0) return false;
    if (this.isSeated() || ['rise', 'change', 'act7_entry', 'act7_ending'].includes(this.phase)) return false;
    if (
      this.door3Prying ||
      this.act4RackClearing ||
      this.act5BarrierClearing ||
      this.protoBarrierClearing ||
      this.act4WindowScene ||
      this.act6ExitScene
    ) {
      return false;
    }
    // Allow swinging the accepted teammate crowbar in Phase 1 prototype AND once acquired in Cars 3-8
    if (!['explore', 'anomaly', 'act6', 'combat_proto'].includes(this.phase)) return false;
    return Boolean(this.crowbarCombat?.triggerSwing(this.audio));
  }

  applyNightShiftVisuals() {
    this.night = true;
    this.lightingRig.setState('night_n1', { keepFlashlight: true });
    this.carriagePool.setNightMarquee(true);
    this.characters.setNightMode(true);
    this.props.setNightVisible(true);
    this.audio.setNightMode(true);
  }

  syncWorldCarriageAnchor(force = false) {
    if (this.isAct7Phase()) {
      const originZ = this.act7Station?.originZ ?? this.cfg.acts.act7?.originZ ?? -420.0;
      this.lightingRig.setAnchorZ(originZ);
      this.lightingRig.followCameraZ(this.z);
      this._lastSyncedZ = this.z;
      return;
    }
    if (!force && this._lastSyncedZ !== null && Math.abs(this.z - this._lastSyncedZ) < 1e-4) {
      return;
    }
    this._lastSyncedZ = this.z;
    const info = this.carriagePool.updateActiveCarriage(this.z);
    this.lightingRig.setAnchorZ(info.centerZ);
    this.lightingRig.followCameraZ(this.z);
  }

  isSeated() {
    return this.phase === 'wake' || this.phase === 'request';
  }

  look(dx, dy) {
    if (this.readerItem || this.activeLockId || this.phase === 'change' || this.act4WindowScene || this.act6ExitScene || this.phase === 'act7_entry' || this.phase === 'act7_ending') return;
    this.yaw -= clamp(dx, -110, 110) * this.sensitivity;
    this.pitch = clamp(this.pitch - clamp(dy, -110, 110) * this.sensitivity, -1.35, 1.35);
    this.applyCamera(0);
  }

  getActiveConnector() {
    for (const c of this.cfg.carriage.connectors || []) {
      const half = c.length * 0.5;
      if (this.z >= c.centerZ - half && this.z <= c.centerZ + half) {
        return c;
      }
    }
    return null;
  }

  getCurrentZoneLabel() {
    if (this.phase === 'combat_proto') return '撬棍戰鬥測試車廂';
    if (this.isAct7Phase()) return this.act7TrailEntered ? '望雲山步道' : '望雲站月台';
    const totalCars = this.cfg.carriage.carCenters?.length || 8;
    const lastCarIdx = totalCars - 1;
    const conn = this.getActiveConnector();
    if (conn) {
      return '車間連通道';
    }
    const carIdx = this.getCurrentCarNumber() - 1;
    if (this.cfg.acts.v02Flow?.enabled) {
      const labels = [
        '第一節車廂',
        '第二節車廂',
        '第三節車廂',
        '第四節車廂',
        '第五節車廂',
        '第六節車廂',
        '第七節車廂',
        '第八節車廂'
      ];
      return labels[carIdx] || `第${carIdx + 1}節車廂`;
    }
    if (carIdx === lastCarIdx) return '第六節車廂';
    const carNames = ['第一節車廂', '第二節車廂', '第三節車廂', '第四節車廂'];
    return carNames[carIdx] || '車廂';
  }

  getCorridor16Bounds() {
    const c16 = this.cfg.acts.act5?.corridor16;
    if (!c16) return null;
    return {
      cfg: c16,
      carIdx: c16.carIndex,
      tunnelStartZ: this.carZ(c16.carIndex, c16.tunnelStartLocalZ),
      tunnelEndZ: this.carZ(c16.carIndex, c16.tunnelEndLocalZ),
      standBlockZ: this.carZ(c16.carIndex, c16.standBlockLocalZ),
      exitCalmZ: this.carZ(c16.carIndex, c16.exitCalmLocalZ)
    };
  }

  isInsideCorridor16Tunnel(z = this.z) {
    if (this.phase !== 'chase' || this.corridor16Cleared) return false;
    const b = this.getCorridor16Bounds();
    if (!b) return false;
    return z <= b.tunnelStartZ && z >= b.tunnelEndZ;
  }

  /**
   * BUG-10 FIX + Car 16 Corridor Overhead Canopy Clamp:
   * Ensures first-person camera can NEVER clip above carriage ceiling (2.37m), doorway lintels (~2.00m),
   * or stand up through Car 16's hanging ceiling black hands (1.06m max tunnel eye clearance)!
   */
  getMaxCameraEyeY(x, z) {
    if (this.isAct7Phase()) return 40.0;
    if (this.isInsideCorridor16Tunnel(z)) {
      const c16 = this.cfg.acts.act5?.corridor16;
      return c16?.maxTunnelEyeY || 1.06;
    }
    const maxAisle = this.cfg.player.maxCarriageEyeY || 2.14;
    const maxLowRoof = this.cfg.player.maxDoorConnectorEyeY || 1.82;
    for (const c of this.cfg.carriage.connectors || []) {
      const half = c.length * 0.5 + 0.16;
      if (z >= c.centerZ - half && z <= c.centerZ + half) {
        return maxLowRoof;
      }
    }
    for (const d of this.carriagePool.gangwayDoors) {
      if (Math.abs(z - d.atZ) < 0.72) {
        return maxLowRoof;
      }
    }
    return maxAisle;
  }

  getCurrentCarNumber() {
    const centers = this.cfg.carriage.carCenters;
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < centers.length; i++) {
      const dist = Math.abs(this.z - centers[i]);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    return best + 1;
  }

  /**
   * Look-direction-aware door selection!
   * When standing inside the 1.40m dual-door connector, guarantees the player ONLY interacts with
   * the specific door they are looking toward (Door 1A when looking back, Door 1B when looking forward).
   */
  getNearDoor() {
    const inConnector = Boolean(this.getActiveConnector());
    const baseMaxDist = inConnector
      ? (this.cfg.doors.connectorInteractDistanceZ || 1.15)
      : (this.cfg.doors.interactDistanceZ || 1.40);
    const chaseMaxDist = inConnector
      ? (this.cfg.doors.chaseConnectorInteractDistanceZ || 1.45)
      : (this.cfg.doors.chaseInteractDistanceZ || 2.45);
    const maxX = this.cfg.doors.interactHalfWidthX || 0.60;

    const candidates = [];
    for (const d of this.carriagePool.gangwayDoors) {
      const dz = Math.abs(this.z - d.atZ);
      const limit = d.isChaseDoor && this.phase === 'chase' ? chaseMaxDist : baseMaxDist;
      if (dz < limit && Math.abs(this.x) < maxX) {
        candidates.push({ door: d, dz });
      }
    }
    if (candidates.length === 0) return null;

    // Camera forward Z direction in Three.js Y-up: (-sin(yaw), 0, -cos(yaw))
    const fwdZ = -Math.cos(this.yaw);

    if (candidates.length === 1) {
      const { door, dz } = candidates[0];
      // If inside connector or standing past a door looking away, require facing generally toward it unless very close
      const dirToDoor = Math.sign(door.atZ - this.z);
      if (dz > 0.36 && dirToDoor !== 0 && fwdZ * dirToDoor < -0.25) {
        return null;
      }
      return door;
    }

    // Multiple doors in range (inside 1.40m dual-door connector!): pick the one player is actively looking at!
    let bestDoor = null;
    let bestScore = -Infinity;
    for (const { door, dz } of candidates) {
      const dirToDoor = Math.sign(door.atZ - this.z) || 1;
      const facing = fwdZ * dirToDoor; // +1 = looking directly at door, -1 = back turned to door
      if (facing < 0.10 && dz > 0.32) continue;
      const score = facing * 2.0 - dz * 0.65;
      if (score > bestScore) {
        bestScore = score;
        bestDoor = door;
      }
    }
    return bestDoor;
  }

  getDoorActionPrompt(d) {
    if (!d) return '';
    if (d.isChaseDoor && this.phase === 'chase') {
      if (d.slide > 0.72) return '穿過貫通門';
      return 'E　撞開貫通門';
    }
    if (d.slide > 0.88) {
      return '穿過貫通門';
    }
    return 'E　拉開貫通門';
  }

  getNearAct5Barrier() {
    if (this.phase !== 'chase' || this.act5BarrierClearing || this.activeQte) return null;
    for (const b of this.act5Chase?.barriers || []) {
      if (b.cleared || b.clearing) continue;
      const dz = Math.abs(this.z - b.worldZ);
      const reach = b.cfg.interactReachZ || 1.95;
      if (dz < reach) {
        // Guaranteed generous detection: facing forward OR standing close right against barrier so player NEVER gets stuck!
        const dot = this.getGazeDot(0, 1.05, b.worldZ);
        if (dot > 0.05 || dz < 1.30) {
          return { barrier: b, dot: Math.max(dot, 0.85) };
        }
      }
    }
    return null;
  }

  getUpcomingAct5HandHint() {
    if (this.phase !== 'chase' || this.activeQte || this.act5BarrierClearing) return '';
    let best = null;
    let bestDz = Infinity;
    for (const s of this.act5Chase?.handSlots || []) {
      if (s.state === 'retracted') continue;
      const dz = this.z - s.worldZ; // >0 means hand is ahead (-Z)
      if (dz > -0.35 && dz < 5.0 && dz < bestDz) {
        bestDz = dz;
        best = s;
      }
    }
    return best?.cfg?.hint || '';
  }

  setTouchMove(forward = 0, strafe = 0, sprint = false) {
    this.touchMove.forward = clamp(Number(forward) || 0, -1, 1);
    this.touchMove.strafe = clamp(Number(strafe) || 0, -1, 1);
    this.touchMove.sprint = Boolean(sprint);
  }

  clearTouchMove() {
    this.touchMove.forward = 0;
    this.touchMove.strafe = 0;
    this.touchMove.sprint = false;
  }

  triggerJump() {
    if (!this.active || this.readerItem || this.activeLockId || this.activeQte || this.isSeated()) return false;
    if (['rise', 'change'].includes(this.phase) || this.door3Prying || this.act4RackClearing || this.act5BarrierClearing || this.act4WindowScene) {
      return false;
    }
    // Never allow jumping up into Car 16's overhead black hand ceiling canopy!
    if (this.isInsideCorridor16Tunnel(this.z)) {
      this.showTalk(this.dlg.act5.corridor16StandWarnCaption, 2.2);
      return false;
    }
    if (!this.jumpActive && this.jumpY <= 0.01) {
      this.jumpActive = true;
      this.jumpTime = 0;
      this.jumpVy = this.cfg.player.jumpVelocity || 4.30;
      this.crouchBlend = 0;
      this.audio.playJump();
      return true;
    }
    // Short 0.10s jump buffer if pressed right before landing so consecutive jumps feel crisp!
    this.jumpBufferTimer = 0.10;
    return false;
  }

  /**
   * 3D camera forward cosine similarity toward a world target point (used to prevent nearby props
   * such as the Act 3 Missing Poster from ever stealing focus from Door 3A — BUG-03 fix!).
   */
  getGazeDot(tx, ty, tz) {
    const cosP = Math.cos(this.pitch);
    const dirX = -Math.sin(this.yaw) * cosP;
    const dirY = Math.sin(this.pitch);
    const dirZ = -Math.cos(this.yaw) * cosP;
    const dx = tx - this.x;
    const dy = ty - this.y;
    const dz = tz - this.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return 1;
    return (dx * dirX + dy * dirY + dz * dirZ) / len;
  }

  getNearRider() {
    if (this.night || this.phase !== 'walk') return null;
    for (let i = 0; i < this.dlg.act2.riders.length; i++) {
      const r = this.dlg.act2.riders[i];
      const rz = this.carZ(r.carIndex, r.localZ);
      if (Math.abs(this.z - rz) < this.cfg.acts.act2RiderReachZ) {
        return { index: i, rider: r };
      }
    }
    return null;
  }

  isNearBackpack() {
    if (!this.night || this.hasFlashlight || !['explore', 'anomaly'].includes(this.phase)) return false;
    const b = this.cfg.acts.act3Backpack;
    const bz = this.carZ(b.carIndex, b.localZ);
    return Math.abs(this.z - bz) < b.reachZ && this.x > b.minX;
  }

  isNearCrowbar() {
    if (!this.night || this.hasCrowbar || !['explore', 'anomaly'].includes(this.phase)) return false;
    const c = this.cfg.acts.act3Crowbar;
    const cz = this.carZ(c.carIndex, c.localZ);
    return Math.abs(this.z - cz) < c.reachZ && Math.abs(this.x - c.x) < c.reachX;
  }

  getNearClue() {
    if (!this.night || this.door3Prying || this.act4RackClearing || this.act4WindowScene || !['explore', 'anomaly'].includes(this.phase)) return null;
    // Never allow reading Car 3 clues from inside a connector or from Car 4!
    if (this.getActiveConnector() || this.z < this.carZ(2, -7.20)) return null;

    let best = null;
    for (const cl of this.dlg.act3.clues) {
      const clz = this.carZ(cl.carIndex, cl.localZ);
      const reachX = cl.reachX || 1.15;
      const dx = Math.abs(this.x - cl.x);
      const dz = Math.abs(this.z - clz);
      if (dz >= cl.reachZ || dx >= reachX) continue;
      if (cl.side > 0 && this.x < -0.15) continue;
      if (cl.side < 0 && this.x > 0.15) continue;

      const dot = this.getGazeDot(cl.x, cl.y ?? 0.55, clz);
      const minDot = cl.requireGaze ? (cl.minGazeDot ?? 0.72) : 0.15;
      if (dot < minDot) continue;

      if (!best || dot > best.dot) {
        best = { clue: cl, dot };
      }
    }
    return best;
  }

  getNearAct4Rack() {
    if (!this.night || this.act4RackCleared || this.act4RackClearing || this.act4WindowScene || !['explore', 'anomaly'].includes(this.phase)) return null;
    if (this.getActiveConnector()) return null;
    const r = this.cfg.acts.act4Rack;
    const rz = this.carZ(r.carIndex, r.localZ);
    if (Math.abs(this.z - rz) >= r.interactReachZ) return null;
    const dot = this.getGazeDot(0, 0.55, rz);
    if (dot < 0.20) return null;
    return { rackZ: rz, dot };
  }

  getNearAct4Log() {
    if (!this.night || this.act4RackClearing || this.act4WindowScene || !['explore', 'anomaly'].includes(this.phase)) return null;
    if (this.getActiveConnector() || this.z > this.carZ(3, 7.20) || this.z < this.carZ(3, -7.20)) return null;
    const rackCfg = this.cfg.acts.act4Rack;
    const rackZ = this.carZ(rackCfg.carIndex, rackCfg.localZ);

    let best = null;
    for (const log of this.dlg.act4?.logs || []) {
      // Cannot reach logs behind the collapsed rack while standing on the rear side of the uncleared rack!
      if (!this.act4RackCleared && log.localZ < rackCfg.localZ && this.z > rackZ) continue;
      const lz = this.carZ(log.carIndex, log.localZ);
      const dx = Math.abs(this.x - log.x);
      const dz = Math.abs(this.z - lz);
      if (dz >= log.reachZ || dx >= (log.reachX || 1.25)) continue;
      if (log.side > 0 && this.x < -0.15) continue;
      if (log.side < 0 && this.x > 0.15) continue;

      const dot = this.getGazeDot(log.x, log.y ?? 0.47, lz);
      if (dot < 0.22) continue;
      if (!best || dot > best.dot) {
        best = { log, dot };
      }
    }
    return best;
  }

  getNearAct4Window() {
    const w = this.cfg.acts.act4WindowScare;
    if (w?.forced) return null; // v0.2 Phase 2B: mandatory auto-trigger on passing the right window zone!
    if (!this.night || this.phase !== 'anomaly' || !this.act4WindowCued || this.act4WindowUsed || this.act4WindowScene || this.act4RackClearing) return null;
    if (this.getActiveConnector()) return null;
    const wz = this.carZ(w.carIndex, w.localZ);
    if (Math.abs(this.z - wz) >= w.interactReachZ || this.x < w.minX) return null;
    const dot = this.getGazeDot(1.41, 1.44, wz);
    if (dot < 0.55) return null;
    return { winZ: wz, dot };
  }

  getNearNewspaper() {
    if (!this.night || this.activeLockId || this.readerItem || this.act4RackClearing || this.act4WindowScene || !['explore', 'anomaly'].includes(this.phase)) return null;
    if (this.getActiveConnector()) return null;
    const papers = this.puzzlesConfig?.newspapers || [];
    let best = null;
    for (const paper of papers) {
      const p = paper.placement || {};
      const pz = this.carZ(paper.carIndex, p.localZ ?? 0);
      const px = p.x ?? 1.06;
      const dx = Math.abs(this.x - px);
      const dz = Math.abs(this.z - pz);
      if (dz >= (p.reachZ ?? 1.15) || dx >= (p.reachX ?? 1.32)) continue;
      if ((p.side ?? 1) > 0 && this.x < -0.22) continue;
      if ((p.side ?? 1) < 0 && this.x > 0.22) continue;
      const dot = this.getGazeDot(px, p.y ?? 0.464, pz);
      if (dot < 0.20) continue;
      if (!best || dot > best.dot) {
        best = { paper, dot };
      }
    }
    return best;
  }

  getNearCar1Inspectable() {
    if (this.night || this.phase !== 'walk' || this.getCurrentCarNumber() !== 1 || this.getActiveConnector()) return null;
    let best = null;
    for (const item of this.dlg.car1Inspectables || []) {
      const dist = Math.hypot(this.x - item.pos[0], this.z - item.pos[2]);
      if (dist >= item.radius) continue;
      const dot = this.getGazeDot(item.pos[0], item.pos[1], item.pos[2]);
      if (dot < 0.45) continue;
      if (!best || dot > best.dot) {
        best = { item, dot };
      }
    }
    return best;
  }

  getNearAct6ExitDoor() {
    if (this.phase !== 'act6' || this.act6ExitScene || this.getActiveConnector()) return null;
    const a6 = this.cfg.acts.act6;
    if (!a6?.exitDoor) return null;
    const ed = a6.exitDoor;
    const ez = this.carZ(a6.carIndex, ed.localZ);
    if (Math.abs(this.z - ez) >= (ed.reachZ || 1.85) || this.x > (ed.maxX ?? 0.15)) return null;
    const dot = this.getGazeDot(ed.x ?? -1.36, 1.38, ez);
    if (dot < 0.12) return null;
    return { exitZ: ez, dot };
  }

  getNearAct7Interactable() {
    if (this.phase !== 'act7_station' || this.act7SilhouetteState === 'gone') return null;
    const a7 = this.cfg.acts.act7;
    if (!a7?.interactables) return null;
    const originZ = this.act7Station?.originZ ?? a7.originZ ?? -420.0;

    let best = null;
    for (const [id, spec] of Object.entries(a7.interactables)) {
      const wz = originZ + spec.localZ;
      const dist = Math.hypot(this.x - spec.x, this.z - wz);
      if (dist > (spec.radius || 2.8)) continue;
      const dot = this.getGazeDot(spec.x, spec.y ?? 1.5, wz);
      if (dot < 0.28) continue;
      const score = dot - dist * 0.04;
      if (!best || score > best.score) {
        best = { type: `act7_${id}`, id, dot, score };
      }
    }
    return best;
  }

  /**
   * Single Source of Truth for BOTH HUD prompt and E-key execution!
   * Resolves overlapping spatial targets (e.g., Door 3A vs Missing Poster, Door 1A vs Intercom,
   * Act 4 Collapsed Rack vs Logs vs Right Window vs Door 4A, Act 6 Left Exit Door, Act 7 Station Props) strictly by player gaze alignment.
   */
  resolvePrimaryInteractable() {
    if (!['walk', 'explore', 'anomaly', 'act5_intro', 'chase', 'act6', 'act7_station', 'combat_proto'].includes(this.phase)) return null;
    if (this.phase === 'combat_proto') {
      const pb = this.crowbarCombat?.protoBarrier;
      if (pb && !pb.cleared && !pb.clearing && Math.abs(this.z - pb.worldZ) < (pb.cfg.interactReachZ || 1.95)) {
        const dot = this.getGazeDot(0, 0.9, pb.worldZ);
        if (dot >= 0.20) return { type: 'proto_barrier', barrier: pb, score: 2.0 };
      }
      return null;
    }
    if (this.phase === 'act7_station') {
      return this.getNearAct7Interactable();
    }
    if (this.phase === 'act6') {
      const a6Exit = this.getNearAct6ExitDoor();
      if (a6Exit) return { type: 'act6_exit_door', exitZ: a6Exit.exitZ, score: 2.0 };
    }
    if (this.phase === 'chase') {
      const barHit = this.getNearAct5Barrier();
      if (barHit) return { type: 'act5_barrier', barrier: barHit.barrier, score: 2.0 };
    }
    if (this.isNearCrowbar()) return { type: 'crowbar' };
    if (this.isNearBackpack()) return { type: 'backpack' };

    const door = this.getNearDoor();
    const clueHit = this.getNearClue();
    const car1Hit = this.getNearCar1Inspectable();
    const rackHit = this.getNearAct4Rack();
    const logHit = this.getNearAct4Log();
    const winHit = this.getNearAct4Window();
    const newsHit = this.getNearNewspaper();

    // Gaze-score arbitration across all active spatial targets
    const doorDot = door ? this.getGazeDot(0, 1.25, door.atZ) : -2;
    const doorScore = door ? doorDot + (Math.abs(this.x) < 0.35 && doorDot > 0.78 ? 0.06 : 0) : -2;

    const candidates = [];
    if (door) candidates.push({ type: 'door', door, score: doorScore });
    if (clueHit) candidates.push({ type: 'clue', clue: clueHit.clue, score: clueHit.dot });
    if (car1Hit) candidates.push({ type: 'car1', item: car1Hit.item, score: car1Hit.dot });
    if (rackHit) candidates.push({ type: 'act4_rack', rackZ: rackHit.rackZ, score: rackHit.dot + 0.05 });
    if (logHit) candidates.push({ type: 'act4_log', log: logHit.log, score: logHit.dot });
    if (winHit) candidates.push({ type: 'act4_window', winZ: winHit.winZ, score: winHit.dot + 0.04 });
    if (newsHit) candidates.push({ type: 'newspaper', paper: newsHit.paper, score: newsHit.dot + 0.03 });

    if (candidates.length > 0) {
      candidates.sort((a, b) => b.score - a.score);
      return candidates[0];
    }

    const nearR = this.getNearRider();
    if (nearR) return { type: 'rider', ...nearR };

    return null;
  }

  toggleFlashlight(allowDevOverride = false) {
    if (!this.hasFlashlight && !allowDevOverride) {
      this.showTalk('身上沒有照明的東西……', 2.0);
      return false;
    }
    const on = this.lightingRig.flashlight.toggle();
    this.audio.playFlashlightClick(on);
    return on;
  }

  showTalk(text, duration = 3.2, voiceEvent = null, { isBroadcast = false } = {}) {
    // Protect active high/critical protagonist voice subtitles from being overwritten by ambient PA broadcasts!
    if (isBroadcast && this.activeTalkTimer > 0 && this.activeTalkIsVoice && this.audio.isVoiceActive(2)) {
      return false;
    }
    const prevActive = voiceEvent ? this.audio.getActiveVoiceInfo() : null;
    const playRes = voiceEvent ? this.audio.playVoiceEvent(voiceEvent) : null;
    let syncedDuration = voiceEvent
      ? this.audio.getSyncedSubtitleDuration(voiceEvent, duration, 0.35)
      : duration;
    // If queued behind tail of preceding normal line (e.g. c1_rise_yield -> c1_after_stand), extend caption cleanly!
    if (playRes?.reason === 'queued_after_tail' && prevActive?.remainingSec > 0) {
      syncedDuration += prevActive.remainingSec + 0.15;
    }
    this.activeTalkText = text;
    this.activeTalkTimer = syncedDuration;
    this.activeTalkIsVoice = Boolean(voiceEvent);
    this.activeTalkIsBroadcast = Boolean(isBroadcast);
    return true;
  }

  _notifyNeedFlashlightForCar4() {
    if (this.car4FlashlightWarnCooldown > 0) return false;
    this.car4FlashlightWarnCooldown = 3.0;
    this.showTalk(
      this.dlg.act3?.needFlashlightCaption || '前面暗成這樣……還是先找個能照明的東西吧。',
      3.6
    );
    this.audio.playDoorJammed();
    return true;
  }

  _getRiderVoiceSpec(riderId, lineIdx) {
    const slugMap = {
      rider_weather: 'weather',
      rider_grandma: 'grandma',
      rider_mountain: 'mountain',
      rider_station: 'station'
    };
    const slug = slugMap[riderId];
    if (!slug) return null;
    if (lineIdx === 0) return { category: 'npc', eventId: `npc_c2_${slug}_01` };
    if (lineIdx === 1) return { category: 'player', eventId: `c2_${slug}_reply` };
    if (lineIdx === 2) return { category: 'npc', eventId: `npc_c2_${slug}_02` };
    return null;
  }

  _getAct3ChangeSchedule() {
    const d1 = this.audio.getVoiceDuration('pa_c3_change_1', 'pa');
    const d2 = this.audio.getVoiceDuration('pa_c3_change_2', 'pa');
    if (d1 === null && d2 === null) {
      const baseDur = this.cfg.acts.act3ChangeDuration || 5.0;
      return {
        hasPaVoice: false,
        bc1Start: 0.0,
        bc1End: 1.65,
        bc2Start: 1.65,
        bc2End: 3.40,
        shakeStart: 1.0,
        shakeEnd: 3.1,
        fadeStart: 2.85,
        switchAt: this.cfg.acts.act3NightSwitchAt || 3.65,
        totalDur: baseDur
      };
    }
    const len1 = d1 ?? 2.2;
    const len2 = d2 ?? 2.6;
    const bc1Start = 0.35;
    const bc1End = bc1Start + len1 + 0.15;
    const bc2Start = bc1End + 0.10;
    const bc2End = bc2Start + len2 + 0.20;
    const shakeStart = bc2Start + 0.35;
    const shakeEnd = Math.min(bc2End - 0.85, shakeStart + 3.2);
    const fadeStart = bc2End - 2.25;
    const switchAt = bc2End - 1.05;
    const totalDur = bc2End + 0.55;
    return {
      hasPaVoice: true,
      bc1Start,
      bc1End,
      bc2Start,
      bc2End,
      shakeStart,
      shakeEnd,
      fadeStart,
      switchAt,
      totalDur
    };
  }

  interact(onOpenReader, onCloseReader, onOpenLock) {
    // Suppress crowbar attack briefly whenever E interaction/QTE/reader runs (prevents accidental attack on E!)
    this.attackSuppressTimer = 0.28;

    if (this.activeLockId) return;

    if (this.readerItem) {
      this.readerItem = null;
      this.modalGraceTimer = 1.6;
      this.keys.clear();
      onCloseReader();
      if (this.pendingAllLogsToast) {
        this.pendingAllLogsToast = false;
        this.showTalk(this.dlg.act4.allLogsCollectedCaption, 5.2);
      }
      return;
    }

    if (this.activeQte) {
      const qCfg = this.cfg.acts.act5.qte;
      this.activeQte.progress = clamp(this.activeQte.progress + (qCfg.tapGain || 0.22), 0, 1);
      this.chasePunchTimer = 0.14;
      this.audio.playQteTick(this.activeQte.progress);
      if (this.activeQte.progress >= 1) {
        this._finishQteEscape();
      }
      return;
    }

    if (this.phase === 'act7_ending') {
      // Phase 5B: Handed off cleanly to wordless black pause -> cinematic end credits -> Main Menu
      return;
    }

    if (this.phase === 'act7_entry') {
      this._enterAct7WangyunStation({ immediateFadeIn: false });
      return;
    }

    if (this.phase === 'rise' || this.phase === 'change' || this.door3Prying || this.act4RackClearing || this.act5BarrierClearing || this.protoBarrierClearing || this.act4WindowScene || this.act6ExitScene) return;

    if (this.phase === 'wake') {
      if (this.elapsed > 2.0) {
        this.elapsed = Math.max(this.elapsed, this.cfg.acts.wakeDuration - 0.15);
      }
      return;
    }

    if (this.phase === 'request') {
      this.phase = 'rise';
      this.elapsed = 0;
      this.riseFromX = this.x;
      this.characters.setYellowState('settling', 0);
      this.audio.stopNpcVoice(0.20);
      this.showTalk(this.dlg.act1.riseCaption, 1.8, 'c1_rise_yield');
      this.audio.playTone(280, 0.08, 0.024);
      return;
    }

    const target = this.resolvePrimaryInteractable();
    if (!target) return;

    if (target.type === 'act7_sign') {
      this.act7Inspected.add('sign');
      this.audio.triggerAct7Audio('act7_inspect_sign', { item: 'sign' });
      this.showTalk(this.dlg.act7?.signCaption || '望雲站……？這條線明明沒有這一站啊。', 4.6, 'a7_inspect_sign');
      return;
    }

    if (target.type === 'act7_trail') {
      this.act7Inspected.add('trail');
      this.audio.triggerAct7Audio('act7_inspect_trail', { item: 'trail' });
      this.showTalk(this.dlg.act7?.trailCaption || '登山步道……上面好像有燈光，難道只能往那邊走？', 4.8, 'a7_inspect_trail');
      return;
    }

    if (target.type === 'act7_raincoat') {
      this.act7Inspected.add('raincoat');
      this.audio.triggerAct7Audio('act7_inspect_raincoat', { item: 'raincoat' });
      this.showTalk(
        this.dlg.act7?.raincoatCaption || '……怎麼會掛著一件濕透的黃色雨衣？裡面是空的……',
        5.2,
        'a7_inspect_raincoat'
      );
      return;
    }

    if (target.type === 'act6_exit_door') {
      if (!this.act6DoorUnlocked) {
        this.showTalk(this.dlg.act6?.doorWaitCaption || '列車還在減速進站中，請稍候停妥後下車。', 3.0);
        this.audio.playDoorJammed();
        return;
      }
      this._startAct6Exit();
      return;
    }

    if (target.type === 'proto_barrier') {
      const pb = target.barrier;
      pb.clearing = true;
      pb.clearTime = 0;
      this.protoBarrierClearing = true;
      this.chasePunchTimer = 0.22;
      this.audio.playBarrierSmash();
      return;
    }

    if (target.type === 'act5_barrier') {
      const b = target.barrier;
      b.clearing = true;
      b.clearTime = 0;
      this.act5BarrierClearing = b;
      this.chasePunchTimer = 0.24;
      this.audio.playBarrierSmash();
      return;
    }

    if (target.type === 'crowbar') {
      this.hasCrowbar = true;
      this.props.setCrowbarCollected(true);
      this.audio.playCrowbarPickup();
      this.showTalk(this.dlg.act3.crowbarCaption, 4.0, 'c3_pickup_crowbar');
      return;
    }

    if (target.type === 'backpack') {
      this.hasFlashlight = true;
      this.flashlightCaption1Dur = this.audio.getSyncedSubtitleDuration('c3_pickup_backpack', 2.6, 0.35);
      this.flashlightPickupTimer = this.flashlightCaption1Dur + 2.6;
      this.props.setBackpackTorchTaken(true);
      this.audio.playBackpackSearch();
      this.audio.playVoiceEvent('c3_pickup_backpack');
      return;
    }

    if (target.type === 'clue') {
      const clue = target.clue;
      this.readClues.add(clue.id);
      this.readerItem = clue;
      this.keys.clear();
      this.audio.playPaperRustle();
      onOpenReader(clue);
      return;
    }

    if (target.type === 'act4_rack') {
      if (!this.hasCrowbar) {
        this.showTalk(this.dlg.act4.rackNoBarCaption, 4.2);
        this.audio.playDoorJammed();
        return;
      }
      this.act4RackClearing = true;
      this.act4RackClearTime = 0;
      this.keys.clear();
      this.audio.playRackClear();
      return;
    }

    if (target.type === 'act4_window') {
      this.act4WindowUsed = true;
      this.act4WindowScene = {
        t: 0,
        startYaw: this.yaw,
        startPitch: this.pitch,
        slammed: false
      };
      this.keys.clear();
      return;
    }

    if (target.type === 'newspaper') {
      const paper = target.paper;
      this.readNewspapers.add(paper.id);
      const readerPayload = {
        ...paper,
        isNewspaper: true,
        title: paper.headline,
        kicker: `${paper.paperName}　｜　${paper.issueDate}`
      };
      this.readerItem = readerPayload;
      this.keys.clear();
      this.audio.playPaperRustle();
      onOpenReader(readerPayload);
      return;
    }

    if (target.type === 'act4_log') {
      const log = target.log;
      const required = this.cfg.acts.act4RequiredLogs ?? 0;
      const wasComplete = required > 0 && this.readAct4Logs.size >= required;
      this.readAct4Logs.add(log.id);
      if (required > 0 && !wasComplete && this.readAct4Logs.size >= required) {
        this.pendingAllLogsToast = true;
      }
      const readerPayload = {
        ...log,
        kicker: required > 0
          ? `登山日誌　／　第 ${log.index} 篇　　已收集 ${this.readAct4Logs.size}/${required}`
          : `登山日誌　／　遺留筆記`
      };
      this.readerItem = readerPayload;
      this.keys.clear();
      this.audio.playPaperRustle();
      onOpenReader(readerPayload);
      return;
    }

    if (target.type === 'door') {
      const d = target.door;
      if (d.isAct3JammedDoor) {
        if (!this.night) {
          this.showTalk(this.dlg.act3.dayDoorLockedPrompt, 3.2);
          this.audio.playDoorJammed();
          return;
        }
        if (!this.door3Cleared) {
          this.door3Tried = true;
          if (!this.hasCrowbar) {
            this.showTalk(this.dlg.act3.jammedDoorNoBarCaption, 4.0, 'c3_door_jammed_nobar');
            this.audio.playDoorJammed();
            return;
          }
          this.door3Prying = true;
          this.door3PryTime = 0;
          this.keys.clear();
          this.audio.playCrowbarPry();
          return;
        }
      }

      if (d.isAct4EntryDoor && this.night && !this.hasFlashlight) {
        this._notifyNeedFlashlightForCar4();
        return;
      }

      if (d.isAct4ExitDoor) {
        const required = this.cfg.acts.act4RequiredLogs ?? 0;
        if (!this.act4RackCleared) {
          this.showTalk(this.dlg.act4.exitLockedCaption, 4.0);
          this.audio.playDoorJammed();
          return;
        }
        if (required > 0 && this.readAct4Logs.size < required) {
          this.showTalk(`${this.dlg.act4.exitLockedCaption}（${this.readAct4Logs.size}/${required}）`, 4.0);
          this.audio.playDoorJammed();
          return;
        }
      }

      if (d.padlockId && !this.unlockedLocks.has(d.padlockId)) {
        const lockCfg = this.puzzlesConfig?.locks?.[d.padlockId];
        if (lockCfg && typeof onOpenLock === 'function') {
          this.activeLockId = lockCfg.id;
          this.keys.clear();
          this.audio.playDoorJammed();
          onOpenLock(lockCfg);
          return;
        }
      }

      if (d.isAct5EntryDoor && this.phase === 'chase' && this.z < d.atZ) {
        this.showTalk('後面就是那東西……不能回去，快往前跑！', 2.4);
        this.audio.playDoorJammed();
        return;
      }
      if (d.isAct6EntryDoor && this.phase === 'act6' && this.z < d.atZ) {
        this.showTalk('門已經徹底鎖死了……外面的聲音完全停了。', 3.0);
        this.audio.playDoorJammed();
        return;
      }

      if (!d.open || d.closing) {
        d.open = true;
        d.closing = false;
        d.entry = Math.sign(this.z - d.atZ) || 1;
        this.audio.playDoorSlide(true);
      }
      return;
    }

    if (target.type === 'rider') {
      if (this.riderInteractCooldown > 0) return;
      this.riderInteractCooldown = 0.42;

      const idx = target.index;
      const lines = target.rider.lines;
      const step = this.riderProgress[idx];
      const lineIdx = step < lines.length ? step : 0;
      this.riderProgress[idx] = lineIdx + 1;
      this.activeRiderId = target.rider.id;

      const spec = this._getRiderVoiceSpec(target.rider.id, lineIdx);
      // Gracefully fade out any Car 2 entry monologue, previous NPC line, or prior reply so voices never overlap
      this.audio.stopVoice(0.14);
      this.audio.stopNpcVoice(0.14);

      const dur = spec
        ? this.audio.getSyncedSubtitleDuration(spec.eventId, 3.4, 0.45, spec.category)
        : 3.4;

      let voiceStarted = false;
      if (spec?.category === 'npc') {
        const res = this.audio.playNpcVoice(spec.eventId, { force: true });
        voiceStarted = Boolean(res?.played);
        if (voiceStarted) {
          this.activeRiderVoiceId = target.rider.id;
          this.activeRiderVoiceZ = this.carZ(target.rider.carIndex, target.rider.localZ);
        } else {
          this.activeRiderVoiceId = null;
          this.activeRiderVoiceZ = null;
        }
      } else if (spec?.category === 'player') {
        const res = this.audio.playVoiceEvent(spec.eventId, { category: 'player', force: true });
        voiceStarted = Boolean(res?.played);
        this.activeRiderVoiceId = null;
        this.activeRiderVoiceZ = null;
      } else {
        this.activeRiderVoiceId = null;
        this.activeRiderVoiceZ = null;
      }

      this.activeTalkText = lines[lineIdx];
      this.activeTalkTimer = dur;
      this.activeTalkIsVoice = voiceStarted;
      this.activeTalkIsBroadcast = false;

      // Suppress legacy synth chime whenever real voice audio plays; keep subtle feedback on silent fallback
      if (!voiceStarted) {
        this.audio.playTone(lineIdx === 1 ? 390 : 320, 0.06, 0.018);
      }
      return;
    }

    if (target.type === 'car1') {
      this.readerItem = target.item;
      this.keys.clear();
      this.audio.playPaperRustle();
      onOpenReader(target.item);
    }
  }

  _finishQteEscape() {
    if (!this.activeQte) return;
    const qCfg = this.cfg.acts.act5.qte;
    if (this.activeQte.isProtoHand) {
      this.crowbarCombat?.setProtoHandGrabbing(this.activeQte.protoHand, false);
      this.qteImmunity = qCfg.escapeImmunitySeconds || 1.40;
    } else if (this.activeQte.isV02Hand) {
      this.v02Hands?.setHandGrabbing(this.activeQte.v02Hand, false);
      this.qteImmunity = Math.max(1.60, qCfg.escapeImmunitySeconds || 1.40);
    } else if (this.activeQte.isCar8Monster) {
      const a6 = this.cfg.acts.act6 || {};
      const car8Idx = a6.carIndex ?? 7;
      const farEndZ = this.carZ(car8Idx, a6.monsterStartLocalZ ?? -6.35);
      // Knock monster firmly back toward Car 8 far end + grant generous 2.8s window to sprint out left door!
      this.car8MonsterZ = clamp(this.z - 3.6, farEndZ, this.carZ(car8Idx, 5.8));
      this.car8MonsterState = 'staggered';
      this.car8MonsterTimer = 2.6;
      this.qteImmunity = 2.8;
      this.audio.playQteEscape();
      this.activeQte = null;
      this.chaseSlowTimer = 0.25;
      this.chasePunchTimer = 0.24;
      this.showTalk(this.dlg.act6?.monsterEscapeQteCaption || '滾開——！', 3.0, 'qte_escaped');
      return;
    } else if (this.activeQte.isCorridor16) {
      this.act5Corridor?.setGrabState(null);
      // Gently recenter player inside the narrow safe tunnel so they never get chain-grabbed or stuck!
      this.x = clamp(this.x, -0.08, 0.08);
      this.corridor16StandTimer = 0;
      this.qteImmunity = Math.max(1.60, qCfg.escapeImmunitySeconds || 1.40);
    } else {
      this.act5Chase?.setHandGrabbing(this.activeQte.slot, false);
      this.qteImmunity = qCfg.escapeImmunitySeconds || 1.40;
    }
    this.audio.playQteEscape();
    this.activeQte = null;
    this.chaseSlowTimer = qCfg.missSlowDuration || 0.85;
    this.chasePunchTimer = 0.22;
    this.showTalk(this.dlg.act5.qteEscapeCaption, 2.5, 'qte_escaped');
  }

  update(dt, totalTime) {
    const showCampaignProps = this.phase !== 'combat_proto' && !this.isAct7Phase();
    const curCarIdxEarly = this.getCurrentCarNumber() - 1;
    const v02HandsActive =
      Boolean(this.cfg.acts.v02Flow?.enabled) &&
      this.phase === 'anomaly' &&
      !this.isAct7Phase() &&
      curCarIdxEarly >= 3 &&
      curCarIdxEarly <= 7;

    this.newspaperProps?.update(this.z, showCampaignProps);
    this.chainLockProps?.update(dt, totalTime, this.z, showCampaignProps);
    this.v02Hands?.update(dt, totalTime, {
      active: v02HandsActive,
      combatPaused: this.isCombatPaused(),
      playerCarIndex: curCarIdxEarly,
      playerZ: this.z,
      hitstopScale: this.crowbarCombat?.getHitstopScale?.() ?? 1.0,
      audio: this.audio
    });

    if (this.readerItem || this.activeLockId) return;
    if (this.modalGraceTimer > 0) this.modalGraceTimer = Math.max(0, this.modalGraceTimer - dt);

    this.elapsed += dt;
    if (this.activeTalkTimer > 0) {
      this.activeTalkTimer = Math.max(0, this.activeTalkTimer - dt);
      if (this.activeTalkTimer <= 0) {
        this.activeTalkIsVoice = false;
        this.activeTalkIsBroadcast = false;
      }
    }
    if (this.act4BroadcastDeferCooldown > 0) {
      this.act4BroadcastDeferCooldown = Math.max(0, this.act4BroadcastDeferCooldown - dt);
    }
    if (this.combatHintTimer > 0) this.combatHintTimer = Math.max(0, this.combatHintTimer - dt);
    if (this.flashlightPickupTimer > 0) this.flashlightPickupTimer = Math.max(0, this.flashlightPickupTimer - dt);
    if (this.door3FlashlightHintTimer > 0) this.door3FlashlightHintTimer = Math.max(0, this.door3FlashlightHintTimer - dt);
    if (this.car4FlashlightWarnCooldown > 0) this.car4FlashlightWarnCooldown = Math.max(0, this.car4FlashlightWarnCooldown - dt);
    if (this.qteImmunity > 0) this.qteImmunity = Math.max(0, this.qteImmunity - dt);
    if (this.chaseSlowTimer > 0) this.chaseSlowTimer = Math.max(0, this.chaseSlowTimer - dt);
    if (this.chasePunchTimer > 0) this.chasePunchTimer = Math.max(0, this.chasePunchTimer - dt);
    if (this.jumpBufferTimer > 0) this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
    if (this.attackSuppressTimer > 0) this.attackSuppressTimer = Math.max(0, this.attackSuppressTimer - dt);
    if (this.riderInteractCooldown > 0) this.riderInteractCooldown = Math.max(0, this.riderInteractCooldown - dt);

    if (this.activeRiderId && !this.getNearRider()) {
      this.activeRiderId = null;
    }
    if (this.activeRiderVoiceId) {
      const tooFar = this.activeRiderVoiceZ !== null && Math.abs(this.z - this.activeRiderVoiceZ) > 2.2;
      const leftCar2 = this.getCurrentCarNumber() !== 2 || this.phase !== 'walk' || this.night;
      if (tooFar || leftCar2) {
        this.audio.stopNpcVoice(0.28);
        if (this.activeTalkTimer > 0 && !this.activeTalkIsBroadcast && !this.audio.isVoiceActive(0)) {
          this.activeTalkTimer = Math.min(this.activeTalkTimer, 0.30);
        }
        this.activeRiderVoiceId = null;
        this.activeRiderVoiceZ = null;
      } else if (!this.audio.isNpcPlaying() && this.activeTalkTimer <= 0) {
        this.activeRiderVoiceId = null;
        this.activeRiderVoiceZ = null;
      }
    }

    // --- STORY PHASE UPDATES ---
    if (this.phase === 'wake') {
      this.fadeOpacity = Math.max(0, 1 - this.elapsed / 1.4);
      const wakeCaps = this.dlg.act1?.wakeCaptions || [];
      for (let i = 0; i < wakeCaps.length; i++) {
        const line = wakeCaps[i];
        if (this.elapsed >= line.at && !this.firedWakeVoice.has(i)) {
          this.firedWakeVoice.add(i);
          if (line.voiceEvent) this.audio.playVoiceEvent(line.voiceEvent);
        }
      }
      const walkStart = this.cfg.acts.yellowWalkStart;
      const walkEnd = this.cfg.acts.yellowWalkEnd;
      if (this.elapsed >= walkStart) {
        const prog = (this.elapsed - walkStart) / Math.max(0.1, walkEnd - walkStart);
        this.characters.setYellowState('approaching', prog);
      } else {
        this.characters.setYellowState('approaching', 0);
      }
      if (this.elapsed >= this.cfg.acts.wakeDuration) {
        this.phase = 'request';
        this.elapsed = 0;
        this.fadeOpacity = 0;
        this.characters.setYellowState('standing_request', 1);
        this.audio.playTone(250, 0.14, 0.022);
        this.audio.playNpcVoice('npc_raincoat_request');
      }
    } else if (this.phase === 'rise') {
      const t = ease(this.elapsed / this.cfg.player.riseDuration);
      this.x = this.riseFromX + (this.cfg.player.standTargetX - this.riseFromX) * t;
      this.y = this.cfg.player.seatedEyeHeight + (this.cfg.player.standingEyeHeight - this.cfg.player.seatedEyeHeight) * t;
      if (this.elapsed >= this.cfg.player.riseDuration) {
        this.phase = 'walk';
        this.elapsed = 0;
        this.y = this.cfg.player.standingEyeHeight;
        // Let Yellow Raincoat finish smooth 'settling' walk-turn-sit choreography naturally!
        this.showTalk(this.dlg.act1.afterStandCaption, 4.8, 'c1_after_stand');
      }
    } else if (this.phase === 'walk') {
      const carNum = this.getCurrentCarNumber();
      if (carNum === 2 && !this.getActiveConnector() && !this.enteredCar2) {
        this.enteredCar2 = true;
        this.showTalk(this.dlg.act2.enterCaption, 4.2, 'c2_enter');
      }
      if (carNum === 3 && !this.getActiveConnector() && !this.enteredCar3) {
        this.enteredCar3 = true;
        this.showTalk(this.dlg.act3.enterDayCaption, 4.8, 'c3_enter_day');
      }

      const es = this.cfg.acts.act3EmptySeat;
      const esZ = this.carZ(es.carIndex, es.localZ);
      if (!this.night && Math.abs(this.z - esZ) < es.radiusZ && this.x > es.minX) {
        this.phase = 'change';
        this.elapsed = 0;
        this.changeShakeSoundPlayed = false;
        this.changePa1Fired = false;
        this.changePa2Fired = false;
        this.keys.clear();
        const ch = this._getAct3ChangeSchedule();
        this.audio.stopVoice(0.10);
        this.audio.stopNpcVoice(0.15);
        this.audio.playAnomalyChime({
          hasVoice: ch.hasPaVoice,
          staticDuration: ch.hasPaVoice ? Math.min(ch.totalDur - 0.6, 9.6) : 3.4
        });
      }
    } else if (this.phase === 'change') {
      const ch = this._getAct3ChangeSchedule();
      if (!this.changePa1Fired && this.elapsed >= ch.bc1Start) {
        this.changePa1Fired = true;
        this.audio.playPaBroadcast('pa_c3_change_1');
      }
      if (!this.changePa2Fired && this.elapsed >= ch.bc2Start) {
        this.changePa2Fired = true;
        this.audio.playPaBroadcast('pa_c3_change_2');
      }
      if (this.elapsed > ch.shakeStart && this.elapsed < ch.shakeEnd) {
        if (!this.changeShakeSoundPlayed) {
          this.changeShakeSoundPlayed = true;
          this.audio.playMetalShake();
        }
        const fl = 0.35 * (0.5 + 0.5 * Math.sin(this.elapsed * 26));
        this.lightingRig.setTransientFlicker(fl);
      } else {
        this.lightingRig.setTransientFlicker(0);
      }
      const fadeIn = clamp((this.elapsed - ch.fadeStart) * 1.15, 0, 1);
      const fadeOut = clamp((ch.totalDur - this.elapsed) * 1.35, 0, 1);
      this.fadeOpacity = Math.min(fadeIn, fadeOut);
      if (!this.night && this.elapsed >= ch.switchAt) {
        this.applyNightShiftVisuals();
      }
      if (this.elapsed >= ch.totalDur) {
        this.phase = 'explore';
        this.elapsed = 0;
        this.fadeOpacity = 0;
        this.lightingRig.setTransientFlicker(0);
        this.showTalk(this.dlg.act3.afterNightCaption1, 4.2, 'c3_night_wake');
      }
    } else if (this.phase === 'explore' || this.phase === 'anomaly') {
      if (
        this.phase === 'explore' &&
        !this.firedAfterNight2Voice &&
        !this.hasFlashlight &&
        this.elapsed >= 4.2 &&
        this.activeTalkTimer <= 0 &&
        !this.audio.isVoiceActive(0)
      ) {
        this.firedAfterNight2Voice = true;
        this.audio.playVoiceEvent('c3_night_notice_items');
      }
      if (this.phase === 'anomaly' && this.enteredCar4 && !this.enteredCar5 && this.getCurrentCarNumber() === 4) {
        const openCaps = this.dlg.act4?.openingCaptions || [];
        for (let i = 0; i < openCaps.length; i++) {
          const line = openCaps[i];
          if (this.elapsed >= line.at && !this.firedAct4OpeningVoice.has(i)) {
            this.firedAct4OpeningVoice.add(i);
            if (line.voiceEvent) {
              this.audio.playVoiceEvent(line.voiceEvent);
            } else if (line.paEvent) {
              const hasPa = this.audio.hasVoiceFile(line.paEvent, 'pa');
              const paDur = this.audio.getSyncedSubtitleDuration(line.paEvent, line.duration || 3.2, 0.3, 'pa');
              this.audio.playEerieBroadcast({ hasVoice: hasPa, staticDuration: Math.min(paDur, 4.2), withChime: false });
              this.audio.playPaBroadcast(line.paEvent);
            } else if (line.text && line.text.startsWith('廣播')) {
              this.audio.markBroadcastActive(line.duration || 3.2);
            }
          }
        }
      }
      if (this.door3Prying) {
        this.door3PryTime += dt;
        if (this.door3PryTime >= this.cfg.acts.act3PrySeconds) {
          this.door3Prying = false;
          this.door3Cleared = true;
          const d3a = this.carriagePool.gangwayDoors.find((x) => x.isAct3JammedDoor);
          if (d3a) {
            d3a.entry = Math.sign(this.z - d3a.atZ) || 1;
            d3a.open = true;
            d3a.closing = false;
          }
          this.door3FlashlightHintTimer = 6.0;
          this.showTalk(this.dlg.act3.jammedDoorOpenedCaption, 5.2, 'c3_door_opened');
        }
      }

      if (this.act4RackClearing) {
        const clearDur = this.cfg.acts.act4Rack.clearSeconds || 1.15;
        this.act4RackClearTime += dt;
        const u = clamp(this.act4RackClearTime / clearDur, 0, 1);
        const shake = Math.sin(this.act4RackClearTime * 38) * 0.024 * (1 - u);
        this.act4Props?.setRackClearProgress(u, shake);
        if (this.act4RackClearTime >= clearDur) {
          this.act4RackClearing = false;
          this.act4RackCleared = true;
          this.act4Props?.setRackClearProgress(1, 0);
          this.showTalk(this.dlg.act4.rackClearedCaption, 4.0, 'c4_rack_cleared');
        }
      }

      // Optional single-trigger right-window slam scare choreography (1.9s, frame-rate independent)
      if (this.act4WindowScene) {
        const s = this.act4WindowScene;
        const w = this.cfg.acts.act4WindowScare;
        const wz = this.carZ(w.carIndex, w.localZ);
        s.t += dt;

        const tFocusEnd = w.focusDuration || 0.52;
        const tApproachEnd = tFocusEnd + (w.approachDuration || 0.18);
        const tPressedEnd = tApproachEnd + (w.pressedDuration || 0.52);
        const tFlyEnd = tPressedEnd + (w.flyDuration || 0.68);

        // Smoothly aim gaze toward right window glass (+1.41, 1.44, wz)
        const dx = 1.41 - this.x;
        const dz = wz - this.z;
        const targetYaw = Math.atan2(-dx, -dz);
        const turnU = ease(s.t / tFocusEnd);
        this.yaw = s.startYaw + shortestAngle(targetYaw, s.startYaw) * turnU;
        let basePitch = s.startPitch + (-0.03 - s.startPitch) * turnU;

        if (s.t < tFocusEnd) {
          this.act4Props?.updateWindowScare('focus', s.t / tFocusEnd);
        } else if (s.t < tApproachEnd) {
          this.act4Props?.updateWindowScare('approach', (s.t - tFocusEnd) / (tApproachEnd - tFocusEnd));
        } else if (s.t < tPressedEnd) {
          if (!s.slammed) {
            s.slammed = true;
            this.audio.playWindowSlam();
            this.act4WindowCracked = true;
            this.act4Props?.setWindowCracked(true);
          }
          const sinceSlam = s.t - tApproachEnd;
          if (sinceSlam < 0.20) {
            basePitch += 0.028 * Math.sin(sinceSlam * 52) * (1 - sinceSlam / 0.20);
          }
          this.act4Props?.updateWindowScare('pressed', sinceSlam / (tPressedEnd - tApproachEnd));
        } else if (s.t < tFlyEnd) {
          this.act4Props?.updateWindowScare('fly', (s.t - tPressedEnd) / (tFlyEnd - tPressedEnd));
        } else {
          this.act4Props?.updateWindowScare('hidden', 0);
          this.act4WindowScene = null;
          this.keys.clear();
          const slamCaptionDur = this.audio.getSyncedSubtitleDuration('c4_window_slam_after', 4.6, 0.45);
          this.act4BroadcastDeferCooldown = slamCaptionDur + 0.9;
          this.showTalk(this.dlg.act4.windowAfterCaption, slamCaptionDur, 'c4_window_slam_after');
        }
        this.pitch = basePitch;
      }

      // Trigger Car 4 entry ONLY after crossing Door 3B AND collecting the Car 3 flashlight!
      const d3a = this.carriagePool.gangwayDoors.find((x) => x.isAct3JammedDoor);
      const d3b = this.carriagePool.gangwayDoors.find((x) => x.isAct4EntryDoor) || d3a;
      if (d3b && this.z < d3b.atZ - 0.65 && this.hasFlashlight) {
        if (!this.enteredCar4) {
          this.enteredCar4 = true;
          this.phase = 'anomaly';
          this.elapsed = 0;
          this.act4BroadcastTimer = 0;
          this.act4BroadcastIdx = 0;
        }
        if (!this.inCar4DarkZone) {
          this.inCar4DarkZone = true;
          if (!this.manualLightingOverride) {
            // BUG-04 FIX: Smooth 2.0s irregular fluorescent failure transition N1 -> N2
            // while strictly preserving player's manual flashlight ON/OFF choice!
            this.lightingRig.startN1ToN2FailureTransition(2.0);
            this.audio.playFluorescentFailure();
          }
        }
      } else if (d3a && this.z > d3a.atZ + 0.35 && this.inCar4DarkZone) {
        // Bidirectional return back to Car 3 restores N1 cleanly unless user overrode lighting via Tab
        this.inCar4DarkZone = false;
        this.lightingRig.cancelFailureTransition();
        if (!this.manualLightingOverride && this.night) {
          this.lightingRig.setState('night_n1', { keepFlashlight: true });
        }
      }

      // Car 4 right-window knock cue & v0.2 mandatory auto-triggered yellow raincoat slam!
      const inCar4Body = this.phase === 'anomaly' && this.z < this.carZ(3, 7.20) && this.z > this.carZ(3, -7.20);
      if (inCar4Body && !this.act4WindowCued) {
        const w = this.cfg.acts.act4WindowScare;
        const cueZ = this.carZ(w.carIndex, w.cueLocalZ);
        if (this.z < cueZ) {
          this.act4WindowCued = true;
          this.audio.playWindowKnock();
        }
      }

      if (
        inCar4Body &&
        this.cfg.acts.act4WindowScare?.forced &&
        !this.act4WindowUsed &&
        !this.act4WindowScene &&
        !this.readerItem &&
        !this.act4RackClearing &&
        !this.getActiveConnector()
      ) {
        const w = this.cfg.acts.act4WindowScare;
        const autoTrigZ = this.carZ(w.carIndex, w.autoTriggerLocalZ ?? 2.30);
        if (this.z <= autoTrigZ) {
          this.act4WindowCued = true;
          this.act4WindowUsed = true;
          this.act4WindowScene = {
            t: 0,
            startYaw: this.yaw,
            startPitch: this.pitch,
            slammed: false
          };
          this.keys.clear();
        }
      }

      // Car 4 continuous eerie PA broadcasts while exploring Car 4
      // Protects protagonist reaction voice/subtitle & opening PA by deferring—never overlapping or accumulating!
      if (inCar4Body && !this.readerItem && !this.act4WindowScene) {
        const bCfg = this.cfg.acts.act4Broadcast || { firstAt: 12.2, interval: 13.5 };
        const lines = this.dlg.act4?.eerieBroadcasts || [];
        const loopPaIds = ['pa_c4_loop_1', 'pa_c4_loop_2', 'pa_c4_loop_3', 'pa_c4_loop_4'];
        const openDoneAt = 14.3;
        const voiceBusy =
          this.act4BroadcastDeferCooldown > 0 ||
          this.audio.isVoiceActive(0) ||
          this.audio.isPaPlaying() ||
          (this.activeTalkTimer > 0 && (this.activeTalkIsVoice || this.activeTalkIsBroadcast));
        if (lines.length > 0 && this.elapsed >= Math.max(bCfg.firstAt ?? 12.2, openDoneAt) && !voiceBusy) {
          this.act4BroadcastTimer += dt;
          const threshold = this.act4BroadcastIdx === 0 ? 0.1 : (bCfg.interval ?? 13.5);
          if (this.act4BroadcastTimer >= threshold) {
            this.act4BroadcastTimer = 0;
            const slotIdx = this.act4BroadcastIdx % lines.length;
            const line = lines[slotIdx];
            const paId = loopPaIds[slotIdx] || null;
            this.act4BroadcastIdx++;
            const hasPa = paId ? this.audio.hasVoiceFile(paId, 'pa') : false;
            const paDur = paId ? this.audio.getSyncedSubtitleDuration(paId, 4.6, 0.35, 'pa') : 4.6;
            this.audio.playEerieBroadcast({ hasVoice: hasPa, staticDuration: Math.min(paDur, 4.2), withChime: true });
            if (paId) {
              this.audio.playPaBroadcast(paId, { delayMs: 420 });
            }
            this.showTalk(line, paDur + (hasPa ? 0.45 : 0), null, { isBroadcast: true });
          }
        }
      }

      // Crossing Door 4B into Car 5 (v0.2 Phase 2C: dark-red puzzle zone, no premature monster!)
      const d4a = this.carriagePool.gangwayDoors.find((x) => x.isAct4ExitDoor);
      const d4b = this.carriagePool.gangwayDoors.find((x) => x.isAct5EntryDoor);
      if (d4b && this.z < d4b.atZ - 0.65) {
        if (!this.enteredCar5) {
          this.enteredCar5 = true;
          this.audio.stopPaVoice(0.15);
          if (this.cfg.acts.v02Flow?.enabled) {
            this.showTalk(this.dlg.act4.car5EntryCaption, 4.8, 'c5_enter_red');
          } else {
            this.phase = 'act5_intro';
            this.act5IntroState = 'approaching';
            this.act5IntroTimer = 0;
            this.showTalk(this.dlg.act4.car5EntryCaption, 4.2, 'c5_enter_red');
          }
        }
        if (this.cfg.acts.v02Flow?.enabled && !this.inRedZone) {
          this.inRedZone = true;
          if (!this.manualLightingOverride) {
            this.lightingRig.setState('night_n2_red', { keepFlashlight: true });
          }
        }
      } else if (d4a && this.z > d4a.atZ + 0.35 && this.inRedZone && this.cfg.acts.v02Flow?.enabled) {
        // Bidirectional return back into Car 4 cleanly restores N2 lighting
        this.inRedZone = false;
        if (!this.manualLightingOverride) {
          this.lightingRig.setState('night_n2', { keepFlashlight: true });
        }
      }

      // v0.2 Phase 4C: Car 6 & Car 7 immersive entry captions + first-encounter minimal combat hints
      if (this.cfg.acts.v02Flow?.enabled && this.enteredCar5) {
        const d5b = this.carriagePool.gangwayDoors.find((x) => x.id === 'door_5b');
        if (d5b && this.z < d5b.atZ - 0.65 && !this.enteredCar6Puzzle) {
          this.enteredCar6Puzzle = true;
          this.showTalk(this.dlg.act4.car6EntryCaption, 4.6, 'c6_enter');
        }
        const d6b = this.carriagePool.gangwayDoors.find((x) => x.id === 'door_6b');
        if (d6b && this.z < d6b.atZ - 0.65 && !this.enteredCar7Puzzle) {
          this.enteredCar7Puzzle = true;
          this.showTalk(this.dlg.act4.car7EntryCaption, 4.6, 'c7_enter_dense');
        }
        const dEscape = this.carriagePool.gangwayDoors.find((x) => x.isAct6EntryDoor);
        if (dEscape && this.z < dEscape.atZ - 0.65 && !this.enteredCar6) {
          this._enterAct6SafeArrival();
        }

        // One-shot first-encounter voice (Car 5 first hand) & concise first-time mechanic hints
        if (this.phase === 'anomaly' && !this.isCombatPaused() && !this.activeQte) {
          const curCar = this.getCurrentCarNumber() - 1;
          if (curCar >= 4 && curCar <= 6) {
            const HINT_LABELS = {
              side: '點「攻擊」揮棍擊退（或左右閃避）',
              low: '瞄準下方點「攻擊」揮棍擊退',
              high: '抬頭瞄準點「攻擊」揮棍擊退',
              block: '點「攻擊」揮棍開路'
            };
            for (const h of this.v02Hands?.hands || []) {
              if (h.carIndex !== curCar || h.state === 'repelled' || h.extend < 0.25) continue;
              const dz = Math.abs(this.z - h.worldZ);
              if (curCar === 4 && !this.firedCar5FirstHand && dz < 4.5) {
                this.firedCar5FirstHand = true;
                this.showTalk(this.dlg.act4.car5FirstHandCaption, 3.2, 'c5_first_hand_react');
              }
              const ht = h.cfg.hintType;
              if (ht && dz < 3.8 && !this.shownCombatHintTypes.has(ht) && HINT_LABELS[ht]) {
                this.shownCombatHintTypes.add(ht);
                this.combatHintText = HINT_LABELS[ht];
                this.combatHintTimer = 3.6;
              }
            }
          }
        }
      }

      // v0.2 Phase 2D: Circular E QTE hold/decay inside official Car 5-7 hand encounters
      if (this.activeQte && this.activeQte.isV02Hand) {
        const qCfg = this.cfg.acts.act5.qte;
        this.activeQte.time += dt;
        if (this.keys.has('KeyE')) {
          this.activeQte.progress = clamp(this.activeQte.progress + (qCfg.holdRate || 0.62) * dt, 0, 1);
          if (this.activeQte.progress >= 1) {
            this._finishQteEscape();
          }
        } else {
          this.activeQte.progress = Math.max(0.04, this.activeQte.progress - (qCfg.decayRate || 0.08) * dt);
        }
      }
    } else if (this.phase === 'act5_intro') {
      const a5 = this.cfg.acts.act5;
      const trigZ = this.carZ(4, a5.revealTriggerLocalZ ?? 2.6);
      if (this.act5IntroState === 'approaching') {
        if (this.z <= trigZ) {
          this.act5IntroState = 'flicker';
          this.act5IntroTimer = 0;
          this.lightingRig.startAct5IntroFlicker(a5.introFlickerDuration || 1.35);
          this.audio.playFluorescentFailure();
          this.showTalk(this.dlg.act5.introFlickerCaption, 2.2);
        }
      } else if (this.act5IntroState === 'flicker') {
        this.act5IntroTimer += dt;
        // Brief shadowy silhouette flickers ahead down Car 5-1 before full reveal flash
        const flickerShow = this.lightingRig.reduceFlashes || Math.sin(totalTime * 36) > 0.35;
        this.act5Chase?.updateMonsterVisual(flickerShow, this.z - 6.6, false, totalTime, 0.8);
        if (this.act5IntroTimer >= (a5.introFlickerDuration || 1.35)) {
          this.act5IntroState = 'flash';
          this.act5IntroTimer = 0;
          this.lightingRig.triggerRevealFlash(a5.revealFlashDuration || 0.42, 1.65);
          this.audio.playRevealSting();
          this.chasePunchTimer = 0.30;
          this.act5Chase?.updateMonsterVisual(true, this.z - 5.6, false, totalTime, 1.0);
        }
      } else if (this.act5IntroState === 'flash') {
        this.act5IntroTimer += dt;
        this.act5Chase?.updateMonsterVisual(true, this.z - 5.2, false, totalTime, 1.0);
        if (this.act5IntroTimer >= (a5.revealFlashDuration || 0.42)) {
          this._enterAct5ChaseMode(null);
          this.showTalk(this.dlg.act5.revealCaption, 4.5);
        }
      }
    } else if (this.phase === 'chase') {
      const a5 = this.cfg.acts.act5;
      this.act5ChaseTime += dt;

      // Stage narrative cues across 15 chase carriages (4 progressive phases!)
      const carIdx = this.getCurrentCarNumber() - 1;
      if (carIdx === 5 && !this.act5StageAnnounced.has('s1')) {
        this.act5StageAnnounced.add('s1');
        this.showTalk(this.dlg.act5.endlessCaption, 3.6);
      } else if (carIdx === 6 && !this.act5StageAnnounced.has('s2')) {
        this.act5StageAnnounced.add('s2');
        this.showTalk(this.dlg.act5.stage2Caption, 4.0);
      } else if (carIdx === 8 && !this.act5StageAnnounced.has('mid')) {
        this.act5StageAnnounced.add('mid');
        this.showTalk(this.dlg.act5.stageMidCaption, 4.0);
      } else if (carIdx === 13 && !this.act5StageAnnounced.has('s3')) {
        this.act5StageAnnounced.add('s3');
        this.showTalk(this.dlg.act5.stage3Caption, 4.0);
      } else if (carIdx === 17 && !this.act5StageAnnounced.has('climax')) {
        this.act5StageAnnounced.add('climax');
        this.showTalk(this.dlg.act5.stageClimaxCaption, 4.4);
      } else if (carIdx === 19 && !this.corridor16Entered) {
        this.corridor16Entered = true;
        this.showTalk(this.dlg.act5.corridor16EnterCaption, 5.2);
      }

      // Car 16 Black Hand Corridor update + calm-down once player clears the 9.40m crouch gauntlet!
      const c16b = this.getCorridor16Bounds();
      if (c16b) {
        if (!this.corridor16Cleared && this.z <= c16b.exitCalmZ) {
          this.corridor16Cleared = true;
          this.corridor16StandTimer = 0;
          this.act5Corridor?.setGrabState(null);
          this.audio.setCorridorIntensity(0);
          this.showTalk(this.dlg.act5.corridor16ClearedCaption, 4.5);
        }
        const inCar16 = carIdx === c16b.carIdx && !this.corridor16Cleared;
        if (inCar16) {
          const depth = clamp((c16b.tunnelStartZ - this.z) / Math.max(1, c16b.tunnelStartZ - c16b.tunnelEndZ), 0, 1);
          this.audio.setCorridorIntensity(0.35 + depth * 0.65);
        } else {
          this.audio.setCorridorIntensity(0);
        }
        this.act5Corridor?.update(dt, totalTime, this.x, this.z, true, this.corridor16Cleared);
      }

      // Crowbar barricade clearing update
      if (this.act5BarrierClearing) {
        const b = this.act5BarrierClearing;
        const clearDur = b.cfg.clearSeconds || 0.75;
        b.clearTime += dt;
        const u = clamp(b.clearTime / clearDur, 0, 1);
        const shake = Math.sin(b.clearTime * 46) * 0.035 * (1 - u);
        this.act5Chase?.setBarrierProgress(b, u, shake);
        if (b.clearTime >= clearDur) {
          b.clearing = false;
          b.cleared = true;
          this.act5Chase?.setBarrierProgress(b, 1, 0);
          this.act5BarrierClearing = null;
          this.showTalk(this.dlg.act5.barrierClearedCaption, 2.2);
        }
      }

      // Scripted Monster rubber-band pursuit behind player (ALWAYS visible when turning around; NEVER kills!)
      const minSafe = a5.monsterMinSafeDist || 2.45;
      const chaseDist = a5.monsterChaseDist || 6.4;
      const catchSpeed = a5.monsterCatchupSpeed || 4.2;
      const holdBack = this.act5BarrierClearing ? 2.75 : minSafe;
      const targetMonsterZ = this.z + holdBack;

      if (this.monsterZ > this.z + 9.2) {
        // Rubber-band smoothly so monster stays visibly stalking behind even at full sprint
        this.monsterZ = this.z + 9.2;
      } else if (this.monsterZ > targetMonsterZ) {
        // Creeps closer whenever player slows down, stops, turns around, or is grabbed
        const approachRate = this.activeQte ? catchSpeed * 0.52 : catchSpeed * 0.65;
        this.monsterZ = Math.max(targetMonsterZ, this.monsterZ - approachRate * dt);
      } else if (this.monsterZ < targetMonsterZ) {
        this.monsterZ = targetMonsterZ;
      }
      const distBehind = Math.max(holdBack, this.monsterZ - this.z);
      const proximity = clamp(1 - (distBehind - minSafe) / Math.max(1, chaseDist - minSafe + 2.5), 0, 1);
      this.audio.setChaseMode(true, proximity);
      this.act5Chase?.updateMonsterVisual(true, this.monsterZ, true, totalTime, proximity);

      // Update pooled rigged giant hands + directional lunge audio (swept grab hitboxes run RIGHT AFTER jump & movement!)
      this.act5Chase?.update(dt, totalTime, this.z, true);
      for (const s of this.act5Chase?.handSlots || []) {
        if (!s.lungePlayed && s.extend > 0.22 && s.state !== 'retracted') {
          s.lungePlayed = true;
          const pan = s.cfg.side < 0 ? -0.68 : s.cfg.side > 0 ? 0.68 : 0;
          this.audio.playHandLunge(pan);
        }
      }

      // Active Circular QTE update (supports BOTH rapid tap E and hold E; ZERO death / ZERO softlock!)
      if (this.activeQte) {
        const qCfg = a5.qte;
        this.activeQte.time += dt;
        if (this.keys.has('KeyE')) {
          this.activeQte.progress = clamp(this.activeQte.progress + (qCfg.holdRate || 0.62) * dt, 0, 1);
          if (this.activeQte.progress >= 1) {
            this._finishQteEscape();
          }
        } else {
          // Gentle tension decay floored at 4% — never kills or resets!
          this.activeQte.progress = Math.max(0.04, this.activeQte.progress - (qCfg.decayRate || 0.08) * dt);
        }
      }

      // Crossing final exit Door 6B into Car 6 -> Monster vanishes, sound stops, N3 cold-white restoration!
      const d6b = this.carriagePool.gangwayDoors.find((x) => x.isAct6EntryDoor);
      if (d6b && this.z < d6b.atZ - 0.65 && !this.enteredCar6) {
        this._enterAct6SafeArrival();
      }
    } else if (this.phase === 'act6') {
      const a6 = this.cfg.acts.act6 || {};
      const car8Idx = a6.carIndex ?? 7;
      const car8CenterZ = this.carZ(car8Idx, 0);
      const ed = a6.exitDoor || { x: -1.36, localZ: 0, autoEscapeX: -0.54, autoEscapeHalfZ: 0.85 };
      const doorWorldZ = this.carZ(car8Idx, ed.localZ ?? 0);
      const decelDur = a6.decelerationDuration || 5.5;
      const baseCruise = this.cfg.exterior?.cruiseSpeed || 6.5;

      this.act6Elapsed += dt;

      // Smooth commuter train braking deceleration (1.0 -> 0.0)
      const decelU = clamp(this.act6Elapsed / decelDur, 0, 1);
      this.act6SpeedRatio = decelU >= 1 ? 0 : Math.pow(1 - decelU, 1.65);
      this.exterior?.setCruiseSpeed?.(baseCruise * this.act6SpeedRatio);
      this.audio.setTrainSpeedRatio(this.act6SpeedRatio);

      // Choreographed final-station broadcast & subtitles + independent PA voice playback (never overrides monster/QTE!)
      if (!this.act6Broadcast1Fired && this.act6Elapsed >= (a6.broadcast1At ?? 4.3)) {
        this.act6Broadcast1Fired = true;
        if (this.car8MonsterState === 'hidden') {
          const hasPa1 = this.audio.hasVoiceFile('pa_c8_arriving', 'pa');
          const dur1 = this.audio.getSyncedSubtitleDuration('pa_c8_arriving', 3.6, 0.35, 'pa');
          this.audio.triggerAct6Audio('act6_pa_chime', { stage: 1 });
          this.audio.triggerAct6Audio('act6_pa_broadcast_1', { text: this.dlg.act6?.broadcast1, hasVoice: hasPa1, duration: dur1 });
          this.audio.playPaBroadcast('pa_c8_arriving', { delayMs: 420 });
          this.showTalk(this.dlg.act6?.broadcast1 || '', dur1 + (hasPa1 ? 0.45 : 0), null, { isBroadcast: true });
        }
      }
      if (!this.act6Broadcast2Fired && this.act6Elapsed >= (a6.broadcast2At ?? 10.1)) {
        this.act6Broadcast2Fired = true;
        this.audio.triggerAct6Audio('act6_brake_stop', { speedRatio: 0 });
        if (this.car8MonsterState === 'hidden') {
          const hasPa2 = this.audio.hasVoiceFile('pa_c8_door_open', 'pa');
          const dur2 = this.audio.getSyncedSubtitleDuration('pa_c8_door_open', 4.4, 0.35, 'pa');
          this.audio.triggerAct6Audio('act6_pa_broadcast_2', { text: this.dlg.act6?.broadcast2, hasVoice: hasPa2, duration: dur2 });
          this.audio.playPaBroadcast('pa_c8_door_open', { delayMs: 120 });
          this.showTalk(this.dlg.act6?.broadcast2 || '', dur2 + (hasPa2 ? 0.2 : 0), null, { isBroadcast: true });
        }
      }
      if (!this.act6DoorUnlocked && this.act6Elapsed >= (a6.doorUnlockAt ?? 10.1)) {
        this.act6DoorUnlocked = true;
        this.carriagePool.setChaseMarquee('act6_stopped');
        this.audio.triggerAct6Audio('act6_door_chime', { door: 'left_center' });
      }

      // Phase 2E: Car 8 First & Only Monster Reveal -> Brief Loom -> Charge Down Aisle!
      const playerLocalZ = this.z - car8CenterZ;
      const revealAt = a6.monsterRevealAt ?? 4.2;
      const minSafe = a6.monsterMinSafeElapsed ?? 3.0;
      const trigLocalZ = a6.monsterTriggerLocalZ ?? 1.2;

      if (
        this.car8MonsterState === 'hidden' &&
        !this.act6ExitScene &&
        (this.act6Elapsed >= revealAt || (this.act6Elapsed >= minSafe && playerLocalZ <= trigLocalZ))
      ) {
        this.car8MonsterState = 'flicker';
        this.car8MonsterTimer = 0;
        this.car8MonsterZ = this.carZ(car8Idx, a6.monsterStartLocalZ ?? -6.35);
        this.car8FootstepTimer = 0;
        this.audio.setAct6Silence(false);
        this.audio.playFluorescentFailure();
        this.showTalk(this.dlg.act6?.monsterFlickerCaption || '……等等，前面那盞燈怎麼在閃？', 1.8, 'c8_light_flicker');
      }

      if (!this.act6ExitScene) {
        if (this.car8MonsterState === 'flicker') {
          this.car8MonsterTimer += dt;
          const flickDur = a6.monsterFlickerDuration ?? 0.95;
          const fl = 0.45 * (0.5 + 0.5 * Math.sin(totalTime * 38));
          this.lightingRig.setTransientFlicker(fl);
          // One continuous silhouette in reduced mode. Keep the reveal and unlock clocks intact.
          const showFlick = this.lightingRig.reduceFlashes || Math.sin(totalTime * 34) > 0.25;
          this.monsterVisible = showFlick;
          this.act5Chase?.updateMonsterVisual(showFlick, this.car8MonsterZ, false, totalTime, 0.75);
          if (this.act5Chase?.monsterGroup && showFlick) {
            this.act5Chase.monsterGroup.position.x += 0.18;
          }
          // Guarantee left escape door opens by the time the flicker finishes!
          if (!this.act6DoorUnlocked && this.car8MonsterTimer >= flickDur * 0.55) {
            this.act6DoorUnlocked = true;
            this.carriagePool.setChaseMarquee('act6_stopped');
            this.audio.triggerAct6Audio('act6_door_chime', { door: 'left_center' });
          }
          if (this.car8MonsterTimer >= flickDur) {
            this.car8MonsterState = 'pause';
            this.car8MonsterTimer = 0;
            this.monsterVisible = true;
            this.lightingRig.setTransientFlicker(0);
            this.audio.stopPaVoice(0.10);
            this.audio.playRevealSting();
            this.audio.setChaseMode(true, 0.42);
            this.chasePunchTimer = 0.28;
            if (!this.act6DoorUnlocked) {
              this.act6DoorUnlocked = true;
              this.carriagePool.setChaseMarquee('act6_stopped');
              this.audio.triggerAct6Audio('act6_door_chime', { door: 'left_center' });
            }
            this.showTalk(this.dlg.act6?.monsterRevealCaption || '幹！那什麼東西？！門開了……快跑！', 4.8, 'c8_monster_reveal');
          }
        } else if (this.car8MonsterState === 'pause') {
          this.car8MonsterTimer += dt;
          const pauseDur = a6.monsterPauseDuration ?? 0.55;
          this.monsterVisible = true;
          this.act5Chase?.updateMonsterVisual(true, this.car8MonsterZ, false, totalTime, 0.9);
          if (this.act5Chase?.monsterGroup) {
            this.act5Chase.monsterGroup.position.x += 0.18;
          }
          if (this.car8MonsterTimer >= pauseDur) {
            this.car8MonsterState = 'charging';
            this.car8MonsterTimer = 0;
            this.car8FootstepTimer = 0.08;
            this.audio.playMonsterHeavyStep(0.65);
          }
        } else if (this.car8MonsterState === 'charging') {
          const chargeSpd = a6.monsterChargeSpeed ?? 3.15;
          const deltaZ = this.z - this.car8MonsterZ;
          const dirToPlayer = Math.sign(deltaZ) || 1;
          const minZ = this.carZ(car8Idx, -6.55);
          const maxZ = this.carZ(car8Idx, 6.20);
          this.car8MonsterZ = clamp(this.car8MonsterZ + dirToPlayer * chargeSpd * dt, minZ, maxZ);

          const distToPlayer = Math.abs(this.z - this.car8MonsterZ);
          const prox = clamp(1 - (distToPlayer - 1.1) / 8.5, 0, 1);
          this.audio.setChaseMode(true, Math.max(0.38, prox));

          this.car8FootstepTimer -= dt;
          if (this.car8FootstepTimer <= 0) {
            this.car8FootstepTimer = 0.36 + (1 - prox) * 0.14;
            this.audio.playMonsterHeavyStep(prox);
          }

          this.monsterVisible = true;
          // faceMinusZ=false faces +Z (toward player entering from rear); true faces -Z if player somehow passed behind it
          this.act5Chase?.updateMonsterVisual(true, this.car8MonsterZ, dirToPlayer < 0, totalTime, 0.65 + prox * 0.55);
          if (this.act5Chase?.monsterGroup) {
            // Offset slightly right (+0.18m) so monster NEVER visually blocks the open left escape doorway!
            this.act5Chase.monsterGroup.position.x += 0.18;
          }

          if (this.car8MonsterTarget) {
            this.car8MonsterTarget.state = 'active';
            this.car8MonsterTarget.extend = 1.0;
            this.car8MonsterTarget.hitCenter.set(0.18, 1.35, this.car8MonsterZ);
          }

          // Fair grab -> circular E QTE failsafe (NEVER instant-kills or permanently blocks escape!)
          const inLeftDoorway = this.act6DoorUnlocked && this.x <= -0.42 && Math.abs(this.z - doorWorldZ) <= 0.95;
          if (!inLeftDoorway && distToPlayer <= 1.15 && !this.activeQte && this.qteImmunity <= 0) {
            this.activeQte = { isCar8Monster: true, progress: 0.10, time: 0 };
            this.car8MonsterState = 'grabbing';
            this.audio.playHandGrab();
            this.chasePunchTimer = 0.30;
            this.jumpActive = false;
            this.jumpY = 0;
            this.jumpVy = 0;
            this.keys.delete('KeyW');
            this.keys.delete('ArrowUp');
            this.showTalk(this.dlg.act6?.monsterGrabCaption || '放開我——！', 4.2, 'qte_grabbed');
          }
        } else if (this.car8MonsterState === 'staggered') {
          this.car8MonsterTimer = Math.max(0, this.car8MonsterTimer - dt);
          this.monsterVisible = true;
          const dirToPlayer = Math.sign(this.z - this.car8MonsterZ) || 1;
          this.act5Chase?.updateMonsterVisual(true, this.car8MonsterZ, dirToPlayer < 0, totalTime, 0.25);
          if (this.act5Chase?.monsterGroup) {
            this.act5Chase.monsterGroup.position.x += 0.18;
          }
          if (this.car8MonsterTarget) {
            this.car8MonsterTarget.state = 'staggered';
            this.car8MonsterTarget.extend = 0;
          }
          if (this.car8MonsterTimer <= 0) {
            this.car8MonsterState = 'charging';
            this.car8FootstepTimer = 0.15;
          }
        } else if (this.car8MonsterState === 'grabbing') {
          this.monsterVisible = true;
          const dirToPlayer = Math.sign(this.z - this.car8MonsterZ) || 1;
          this.act5Chase?.updateMonsterVisual(true, this.car8MonsterZ, dirToPlayer < 0, totalTime, 1.0);
          if (this.act5Chase?.monsterGroup) {
            this.act5Chase.monsterGroup.position.x += 0.18;
          }
          if (this.car8MonsterTarget) {
            this.car8MonsterTarget.state = 'grabbing';
            this.car8MonsterTarget.extend = 0;
          }
        } else if (this.car8MonsterTarget) {
          this.car8MonsterTarget.state = 'idle';
          this.car8MonsterTarget.extend = 0;
        }

        // Circular E QTE hold/decay if grabbed by Car 8 monster
        if (this.activeQte && this.activeQte.isCar8Monster) {
          const qCfg = this.cfg.acts.act5.qte;
          this.activeQte.time += dt;
          if (this.keys.has('KeyE')) {
            this.activeQte.progress = clamp(this.activeQte.progress + (qCfg.holdRate || 0.62) * dt, 0, 1);
            if (this.activeQte.progress >= 1) {
              this._finishQteEscape();
            }
          } else {
            this.activeQte.progress = Math.max(0.04, this.activeQte.progress - (qCfg.decayRate || 0.08) * dt);
          }
        }

        // Direct walk-through threshold escape through the glowing open left side door!
        if (
          this.act6DoorUnlocked &&
          !this.activeQte &&
          this.x <= (ed.autoEscapeX ?? -0.54) &&
          Math.abs(this.z - doorWorldZ) <= (ed.autoEscapeHalfZ ?? 0.85)
        ) {
          this._startAct6Exit();
        }
      }

      // Keep Act 6 station door indicator & Wangyun platform silhouette updated
      this.act6Station?.update(dt, totalTime, this.z, true, this.act6SpeedRatio, this.act6DoorUnlocked, this.lightingRig.reduceFlashes);

      // Escape transition into Wangyun Station (Act 7)
      if (this.act6ExitScene) {
        const s = this.act6ExitScene;
        const fadeDur = a6.exitFadeDuration || 1.25;
        s.t += dt;
        const u = ease(s.t / fadeDur);
        const targetYaw = Math.atan2(-(ed.x - this.x), -(doorWorldZ - this.z));
        this.yaw = s.startYaw + shortestAngle(targetYaw, s.startYaw) * u;
        this.pitch = s.startPitch + (-0.06 - s.startPitch) * u;
        this.fadeOpacity = clamp(u, 0, 1);
        if (s.t >= fadeDur) {
          this.act6ExitScene = null;
          this._enterAct7WangyunStation({ immediateFadeIn: false });
        }
      }
    } else if (this.phase === 'act7_station') {
      const a7 = this.cfg.acts.act7 || {};
      const originZ = this.act7Station?.originZ ?? a7.originZ ?? -420.0;
      const localZ = this.z - originZ;

      this.act7Elapsed += dt;
      if (this.pendingAct7ArrivalVoice && !this.audio.isVoiceActive(0) && this.activeTalkTimer <= 0.1) {
        this.pendingAct7ArrivalVoice = false;
        this.showTalk(this.dlg.act7?.arrivalCaption || '……車呢？剛才那班車……怎麼不見了？', 4.6, 'a7_station_arrival');
      }
      if (this.act7TrailEdgeWarnCooldown > 0) {
        this.act7TrailEdgeWarnCooldown = Math.max(0, this.act7TrailEdgeWarnCooldown - dt);
      }

      // Track progress & forest depth ONLY when actually on the mountain trail (not on the station platform!)
      const onTrailNow = this.act7Station?.isOnMountainTrail ? this.act7Station.isOnMountainTrail(this.x, localZ) : localZ < -14.5;
      this.act7TrailProgress = onTrailNow ? clamp((-10.30 - localZ) / 44.5, 0, 1) : 0;
      this.act7TrailDepth = onTrailNow && this.act7Station?.getTrailDepthFactor ? this.act7Station.getTrailDepthFactor(localZ) : 0;

      // Subtly deepen nocturnal mountain forest darkness & mist as player climbs away from station fluorescents!
      if (!this.manualLightingOverride && this.lightingRig?.state?.id === 'night_wangyun_station') {
        if (this.lightingRig.hemiLight) {
          this.lightingRig.hemiLight.intensity = 0.42 - this.act7TrailDepth * 0.16;
        }
        const fog = this.camera.parent?.fog;
        if (fog && fog.isFog) {
          fog.near = 6.0 - this.act7TrailDepth * 1.4;
          fog.far = 44.0 - this.act7TrailDepth * 12.5;
        }
      }

      // Smooth fade-in from Act 6 exit transition (1 -> 0 over 1.15s)
      if (this.act7FadeInTimer < 1.15 && this.act7SilhouetteState !== 'gone') {
        this.act7FadeInTimer = Math.min(1.15, this.act7FadeInTimer + dt);
        this.fadeOpacity = clamp(1 - ease(this.act7FadeInTimer / 1.15), 0, 1);
      }

      // Mountain trail entrance & mid-section joss-paper milestones
      const enterTrigZ = a7.trailEnterLocalZ ?? -11.0;
      if (onTrailNow && !this.act7TrailEntered && localZ <= enterTrigZ) {
        this.act7TrailEntered = true;
        this.showTalk(this.dlg.act7?.trailEnterCaption || '這麼晚了……這條山路怎麼還點著石燈？', 4.6, 'a7_trail_enter');
      }
      const midTrigZ = a7.trailMidLocalZ ?? -28.0;
      if (onTrailNow && !this.act7TrailMidEntered && localZ <= midTrigZ) {
        this.act7TrailMidEntered = true;
        this.audio.triggerAct7Audio('act7_trail_mid', { localZ });
        this.showTalk(this.dlg.act7?.trailMidCaption || '霧越來越濃了……等等，那是金紙？怎麼在往山上飄……', 4.8, 'a7_trail_mid_joss');
      }

      // Trailhead Summit: Reveal distant mysterious silhouette beside the "望雲山步道" landmark!
      const silTrigZ = a7.silhouetteTriggerLocalZ ?? -46.8;
      if (this.act7SilhouetteState === 'hidden' && localZ <= silTrigZ) {
        this.act7SilhouetteState = 'watching';
        this.act7SilhouetteTimer = 0;
        this.audio.triggerAct7Audio('act7_silhouette_appear', { trigger: 'trailhead_approach' });
        this.showTalk(this.dlg.act7?.silhouetteCaption || '……前面霧裡，是不是站著一個人？', 5.0, 'a7_silhouette_seen');
      }

      // Final Trailhead Ending Sequence:
      // 1. Ambient audio gradually lowers -> 2. Joss paper drifts across sightline -> 3. Silhouette vanishes -> 4. Black fade -> 5. Ending screen!
      let endingFadeU = 0;
      if (this.act7SilhouetteState === 'watching') {
        this.act7SilhouetteTimer += dt;
        const endTrigZ = a7.endingTriggerLocalZ ?? -51.0;
        if (localZ <= endTrigZ) {
          this.act7SilhouetteState = 'vanishing';
          this.act7SilhouetteFade = 0;
          this.audio.triggerAct7Audio('act7_silhouette_vanish', { trigger: 'trailhead_summit' });
          this.showTalk(this.dlg.act7?.silhouetteVanishCaption || '……人呢？剛才明明還在那裡的……', 4.6, 'a7_silhouette_vanish');
        }
      } else if (this.act7SilhouetteState === 'vanishing') {
        const vanishDur = a7.vanishDuration || 2.3;
        this.act7SilhouetteFade = clamp(this.act7SilhouetteFade + dt / vanishDur, 0, 1);
        this.act7AmbientFade = clamp(1 - this.act7SilhouetteFade * 0.65, 0.05, 1);
        if (this.act7SilhouetteFade >= 1) {
          this.act7SilhouetteState = 'gone';
          this.act7EndingFadeTimer = 0;
          this.audio.triggerAct7Audio('act7_ending_fade', { station: '望雲山步道' });
        }
      } else if (this.act7SilhouetteState === 'gone') {
        const endFadeDur = a7.endingFadeDuration || 2.4;
        this.act7EndingFadeTimer += dt;
        endingFadeU = ease(this.act7EndingFadeTimer / endFadeDur);
        this.fadeOpacity = endingFadeU;
        this.act7AmbientFade = clamp(0.35 * (1 - endingFadeU), 0, 1);
        if (this.act7EndingFadeTimer >= endFadeDur) {
          this.phase = 'act7_ending';
          this.act7EndingReached = true;
          this.fadeOpacity = 1;
          this.act7AmbientFade = 0;
          this.audio.stopVoice(0.25);
          this.keys.clear();
          try {
            window.dispatchEvent(new CustomEvent('emu600:gameComplete', { detail: { act: 7, station: '望雲山步道' } }));
          } catch {
            // Ignore outside browser context
          }
        }
      }

      this.act7Station?.update(dt, totalTime, true, {
        silhouetteState: this.act7SilhouetteState,
        silhouetteFade: this.act7SilhouetteFade,
        endingFade: endingFadeU,
        playerX: this.x,
        playerY: this.y,
        playerZ: this.z
      });
    } else if (this.phase === 'act7_ending' || this.phase === 'act7_entry') {
      this.fadeOpacity = 1;
    } else if (this.phase === 'combat_proto') {
      // Advance 1-car prototype barrier clearing
      if (this.protoBarrierClearing && this.crowbarCombat?.protoBarrier) {
        const pb = this.crowbarCombat.protoBarrier;
        const clearDur = pb.cfg.clearSeconds || 0.75;
        pb.clearTime += dt;
        const u = clamp(pb.clearTime / clearDur, 0, 1);
        const shake = Math.sin(pb.clearTime * 46) * 0.035 * (1 - u);
        this.crowbarCombat.setProtoBarrierProgress(u, shake);
        if (pb.clearTime >= clearDur) {
          pb.clearing = false;
          pb.cleared = true;
          this.crowbarCombat.setProtoBarrierProgress(1, 0);
          this.protoBarrierClearing = false;
          this.showTalk('測試路障已用撬棍破開！（按 R 可隨時重置全部怪手與路障）', 3.4);
        }
      }
      // Circular E QTE hold/decay inside 1-car combat prototype (exact same feel as Act 5!)
      if (this.activeQte) {
        const qCfg = this.cfg.acts.act5.qte;
        this.activeQte.time += dt;
        if (this.keys.has('KeyE')) {
          this.activeQte.progress = clamp(this.activeQte.progress + (qCfg.holdRate || 0.62) * dt, 0, 1);
          if (this.activeQte.progress >= 1) {
            this._finishQteEscape();
          }
        } else {
          this.activeQte.progress = Math.max(0.04, this.activeQte.progress - (qCfg.decayRate || 0.08) * dt);
        }
      }
    }

    // --- INDEPENDENT DUAL-DOOR THRESHOLD & ANTI-PINCH UPDATE ---
    if (!this.isAct7Phase()) {
      const dCfg = this.cfg.doors;
      for (const d of this.carriagePool.gangwayDoors) {
        if (d.isAct4EntryDoor && this.night && !this.hasFlashlight && !this.enteredCar4 && this.phase !== 'combat_proto') {
          d.open = false;
          d.closing = false;
          d.slide = 0;
          d.group.position.x = 0;
          continue;
        }
        const dist = this.z - d.atZ;
        const absDist = Math.abs(dist);
        const side = Math.sign(dist) || 1;
        const closeThreshold = d.isConnectorDoor
          ? (dCfg.connectorClosePastThresholdDist || 0.60)
          : (dCfg.closePastThresholdDist || 0.68);
        const reopenDist = dCfg.reopenNearThresholdDist || 0.48;

        // Only start closing AFTER player crosses completely to opposite side beyond closeThreshold
        if (d.open && side !== d.entry && absDist > closeThreshold) {
          if (!d.closing) {
            d.closing = true;
            this.audio.playDoorSlide(false);
          }
        }

        // Anti-pinch: if closing and player is anywhere inside doorway clearance (< 0.48m), immediately reopen!
        if (d.closing && absDist < reopenDist) {
          d.closing = false;
          d.open = true;
          d.entry = side;
          this.audio.playDoorSlide(true);
        }

        const openSpd = d.isChaseDoor && this.phase === 'chase'
          ? (dCfg.chaseOpenSpeed || 4.60)
          : dCfg.openSpeed;
        const closeSpd = d.isChaseDoor && this.phase === 'chase'
          ? (dCfg.chaseCloseSpeed || 2.80)
          : dCfg.closeSpeed;

        d.slide = clamp(
          d.slide + (d.closing ? -closeSpd : d.open ? openSpd : 0) * dt,
          0,
          1
        );
        if (d.closing && d.slide === 0) {
          d.closing = false;
          d.open = false;
        }

        const pryShake =
          d.isAct3JammedDoor && this.door3Prying
            ? 0.045 * Math.pow(Math.sin((Math.PI * this.door3PryTime) / this.cfg.acts.act3PrySeconds), 2)
            : 0;
        d.group.position.x = d.slide * dCfg.maxSlideOffset + pryShake;
      }
    }

    // --- JUMP & CROUCH POSTURE PHYSICS (EXACT ANALYTIC ARC FOR 30/60 FPS PARITY + BUG-10 CEILING CLAMP!) ---
    const canPosture =
      this.active &&
      !this.isSeated() &&
      !['rise', 'change', 'act7_entry', 'act7_ending'].includes(this.phase) &&
      !this.door3Prying &&
      !this.act4RackClearing &&
      !this.act5BarrierClearing &&
      !this.protoBarrierClearing &&
      !this.act4WindowScene &&
      !this.act6ExitScene &&
      !this.activeQte;

    const prevZ = this.z;
    const prevJumpY = this.jumpY;
    let stepPeakJumpY = this.jumpY;

    if (canPosture) {
      const v0 = this.cfg.player.jumpVelocity || 4.30;
      const grav = this.cfg.player.gravity || 16.5;
      const tPeak = v0 / grav;
      const tLand = (2 * v0) / grav;

      if (this.jumpActive) {
        const prevT = this.jumpTime;
        const nextT = prevT + dt;
        this.jumpTime = nextT;

        if (nextT >= tLand) {
          this.jumpActive = false;
          this.jumpTime = 0;
          this.jumpY = 0;
          this.jumpVy = 0;
          if (this.jumpBufferTimer > 0) {
            this.jumpBufferTimer = 0;
            this.jumpActive = true;
            this.jumpTime = 0;
            this.jumpVy = v0;
            this.audio.playJump();
          }
        } else {
          const yNext = Math.max(0, v0 * nextT - 0.5 * grav * nextT * nextT);
          const peakInStep =
            prevT <= tPeak && nextT >= tPeak
              ? (v0 * v0) / (2 * grav)
              : Math.max(prevJumpY, yNext);
          stepPeakJumpY = Math.max(stepPeakJumpY, peakInStep);
          this.jumpY = yNext;
          this.jumpVy = v0 - grav * nextT;
        }
      }

      const wantCrouch =
        !this.jumpActive &&
        this.jumpY <= 0.02 &&
        (this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.keys.has('ControlRight'));
      if (wantCrouch && !this.wasCrouching) {
        this.audio.playCrouch();
      }
      this.wasCrouching = wantCrouch;
      const targetCrouch = wantCrouch ? 1 : 0;
      this.crouchBlend += (targetCrouch - this.crouchBlend) * Math.min(1, dt * 11.5);
    }

    // --- PLAYER MOVEMENT & CONNECTOR-SAFE COLLISION ---
    this.isMovingNow = false;
    this.isSprintingNow = false;
    if (canPosture) {
      const has = (a, b) => (this.keys.has(a) || this.keys.has(b) ? 1 : 0);
      const keyFwd = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown');
      const keyStrafe = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft');
      const rawFwd = keyFwd !== 0 ? keyFwd : this.touchMove.forward;
      const rawStrafe = keyStrafe !== 0 ? keyStrafe : this.touchMove.strafe;
      const mag = Math.hypot(rawFwd, rawStrafe);

      if (mag > 0.01) {
        const clampedMag = Math.min(1, mag);
        const fwd = (rawFwd / mag) * clampedMag;
        const strafe = (rawStrafe / mag) * clampedMag;
        this.isMovingNow = true;
        const wantSprint =
          this.keys.has('ShiftLeft') ||
          this.keys.has('ShiftRight') ||
          Boolean(this.touchMove.sprint);
        this.isSprintingNow = wantSprint;
        const isChase = this.phase === 'chase';
        const baseSpeed = isChase
          ? (this.cfg.player.chaseWalkSpeed || 3.15)
          : this.cfg.player.walkSpeed;
        const sprintMult = isChase
          ? (this.cfg.player.chaseSprintMultiplier || 1.48)
          : this.cfg.player.sprintMultiplier;
        const sprint = wantSprint ? sprintMult : 1;
        const crouchFactor = 1 - 0.24 * this.crouchBlend;
        const slowFactor = this.chaseSlowTimer > 0 ? (this.cfg.acts.act5?.qte?.missSlowFactor || 0.58) : 1;
        // Trying to walk standing under Car 16's overhead hands slows movement heavily until crouching!
        const standingUnderHands = this.isInsideCorridor16Tunnel(this.z) && this.crouchBlend < 0.45;
        const standSnagFactor = standingUnderHands ? 0.32 : 1.0;
        const step = baseSpeed * sprint * crouchFactor * slowFactor * standSnagFactor * dt;

        const sinY = Math.sin(this.yaw);
        const cosY = Math.cos(this.yaw);
        let nx = this.x + (-sinY * fwd + cosY * strafe) * step;
        let nz = this.z + (-cosY * fwd - sinY * strafe) * step;

        if (this.phase === 'act7_station') {
          // Unified walkable collision: Wangyun Station Platform -> Apron -> Existing 18 Steps -> 46m Wangyun Mountain Trail -> Summit Clearing!
          const a7 = this.cfg.acts.act7 || {};
          const originZ = this.act7Station?.originZ ?? a7.originZ ?? -420.0;
          const prevLz = this.z - originZ;
          const nlz = nz - originZ;
          const clamped = this.act7Station?.clampWalkPosition
            ? this.act7Station.clampWalkPosition(nx, nlz, this.x, prevLz, a7)
            : { x: nx, lz: nlz };

          this.x = clamped.x;
          this.z = originZ + clamped.lz;
          this.bob += dt * this.cfg.player.bobFrequency;
        } else {
          nz = clamp(nz, this.cfg.carriage.frontLimitZ, this.cfg.carriage.rearLimitZ);

          // Phase 1 Combat Prototype: keep player cleanly inside the single test carriage & block uncleared test barrier
          if (this.phase === 'combat_proto') {
            const pIdx = this.crowbarCombat?.protoCarIdx ?? 6;
            nz = clamp(nz, this.carZ(pIdx, -6.55), this.carZ(pIdx, 6.45));
            const pb = this.crowbarCombat?.protoBarrier;
            if (pb && !pb.cleared) {
              const blockHalf = pb.cfg.blockHalfZ || 0.50;
              if (Math.abs(nz - pb.worldZ) < blockHalf && Math.abs(nz - pb.worldZ) < Math.abs(this.z - pb.worldZ)) {
                nz = this.z;
              }
            }
          }

          // v0.2 Phase 2D: Car 7 foreground center-blocking hands softly block passage until cleaved with crowbar!
          if (this.phase === 'anomaly' && this.cfg.acts.v02Flow?.enabled && !this.isCombatPaused()) {
            const curCar = this.getCurrentCarNumber() - 1;
            if (curCar === 6) {
              for (const h of this.v02Hands?.hands || []) {
                if (h.carIndex !== 6 || !h.cfg.blocksPassage || h.state === 'repelled' || h.extend < 0.55) continue;
                const blockHalf = 0.46;
                if (Math.abs(nz - h.worldZ) < blockHalf && Math.abs(nz - h.worldZ) < Math.abs(this.z - h.worldZ)) {
                  nz = this.z;
                }
              }
            }
          }

          // Act 4 collapsed luggage rack barrier (blocks passage until cleared with crowbar!)
          if (this.night && !this.act4RackCleared) {
            const rackCfg = this.cfg.acts.act4Rack;
            const rackZ = this.carZ(rackCfg.carIndex, rackCfg.localZ);
            const blockHalf = rackCfg.blockHalfZ || 0.46;
            if (Math.abs(nz - rackZ) < blockHalf && Math.abs(nz - rackZ) < Math.abs(this.z - rackZ)) {
              nz = this.z;
            }
          }

          // Act 5 Crowbar breach barricades (block passage until smashed with crowbar!)
          if (this.phase === 'chase') {
            for (const b of this.act5Chase?.barriers || []) {
              if (b.cleared) continue;
              const blockHalf = b.cfg.blockHalfZ || 0.50;
              if (Math.abs(nz - b.worldZ) < blockHalf && Math.abs(nz - b.worldZ) < Math.abs(this.z - b.worldZ)) {
                nz = this.z;
              }
            }

            // Car 16 Black Hand Corridor: Standing players are physically blocked at tunnel entrance until crouched!
            const c16b = this.getCorridor16Bounds();
            if (c16b && !this.corridor16Cleared && this.crouchBlend < 0.45) {
              if (nz < c16b.standBlockZ && this.z >= c16b.standBlockZ - 0.14) {
                nz = Math.max(nz, c16b.standBlockZ);
                this.corridor16StandTimer += dt;
                if (this.activeTalkTimer <= 0.2) {
                  this.showTalk(this.dlg.act5.corridor16StandWarnCaption, 2.2);
                }
              }
            }
          }

          const halfDoor = this.cfg.carriage.doorHalfOpening; // 0.34
          const aisleHalf = this.cfg.carriage.aisleWalkHalfWidth; // 0.58

          // Phase 4D-Fix: Hard anti-bypass Z-barrier at Car 3 -> Car 4 exit (Door 3B) until backpack flashlight is collected!
          if (this.night && !this.hasFlashlight && !this.enteredCar4 && this.phase !== 'combat_proto' && !this.isAct7Phase()) {
            const d3bGate = this.carriagePool.gangwayDoors.find((x) => x.isAct4EntryDoor);
            if (d3bGate) {
              const minAllowedZ = d3bGate.atZ + 0.34;
              if (nz < minAllowedZ) {
                nz = minAllowedZ;
                if (this.z <= minAllowedZ + 0.25) {
                  this._notifyNeedFlashlightForCar4();
                }
              }
            }
          }

          // Check door leaf barriers & doorway frame width cleanly
          let inDoorFrame = false;
          for (const d of this.carriagePool.gangwayDoors) {
            if (Math.abs(nz - d.atZ) < 0.28) {
              inDoorFrame = true;
              const passSlide = d.isChaseDoor && this.phase === 'chase' ? 0.70 : 0.86;
              if (d.slide < passSlide || Math.abs(nx) > halfDoor) {
                // Prevent stepping through closed/partially-open door without sticking inside it
                nz = this.z;
              }
              if (Math.abs(this.z - d.atZ) < 0.28) {
                nx = clamp(nx, -halfDoor, halfDoor);
              }
            }
          }

          // Check if inside a 1.40m inter-car connector (smooth ±0.42..0.44m walk corridor)
          let maxHalfX = aisleHalf;
          for (const c of this.cfg.carriage.connectors || []) {
            if (nz >= c.centerZ - c.length * 0.5 - 0.05 && nz <= c.centerZ + c.length * 0.5 + 0.05) {
              maxHalfX = Math.min(maxHalfX, c.walkHalfWidth || 0.42);
            }
          }
          if (inDoorFrame) maxHalfX = Math.min(maxHalfX, halfDoor);

          // In Car 8 once the left side door opens, widen the left threshold bound so walking straight out triggers escape effortlessly!
          let minWalkX = -maxHalfX;
          if (this.phase === 'act6' && this.act6DoorUnlocked && !inDoorFrame) {
            const a6 = this.cfg.acts.act6 || {};
            const doorZ = this.carZ(a6.carIndex ?? 7, a6.exitDoor?.localZ ?? 0);
            if (Math.abs(nz - doorZ) <= (a6.exitDoor?.autoEscapeHalfZ ?? 0.85)) {
              minWalkX = -0.78;
            }
          }

          nx = clamp(nx, minWalkX, maxHalfX);

          this.x = nx;
          this.z = nz;
          this.bob += dt * this.cfg.player.bobFrequency;
        }
      }

      // BUG-10 FIX: Apply exact ceiling / doorway / connector head-clearance cap (or smooth staircase elevation in Act 7!)
      const standH = this.cfg.player.standingEyeHeight || 1.51;
      const crouchH = this.cfg.player.crouchEyeHeight || 0.88;
      const baseEyeH = standH + (crouchH - standH) * this.crouchBlend;
      const floorY = this.phase === 'act7_station' ? (this.act7Station?.getFloorHeight(this.x, this.z) || 0) : 0;
      const maxEyeY = this.getMaxCameraEyeY(this.x, this.z);
      const maxAllowedJump = Math.max(0, maxEyeY - (floorY + baseEyeH));
      if (this.jumpY > maxAllowedJump) {
        this.jumpY = maxAllowedJump;
        stepPeakJumpY = Math.min(stepPeakJumpY, maxAllowedJump);
        const v0 = this.cfg.player.jumpVelocity || 4.30;
        const grav = this.cfg.player.gravity || 16.5;
        const tPeak = v0 / grav;
        // Reflect smoothly onto descending side of jump arc when bumping a doorway lintel or ceiling
        if (this.jumpActive && this.jumpTime < tPeak) {
          this.jumpTime = tPeak + (tPeak - this.jumpTime);
          this.jumpVy = -Math.abs(this.jumpVy);
        }
      }
      this.y = Math.min(maxEyeY, floorY + baseEyeH + this.jumpY);
    }

    // --- BUG-09 FIX: SWEPT-SEGMENT GIANT HAND DODGE & GRAB EVALUATION (30/60 FPS IDENTICAL!) ---
    if (this.phase === 'chase' && !this.activeQte && !this.act5BarrierClearing && this.qteImmunity <= 0) {
      const segMinZ = Math.min(prevZ, this.z);
      const segMaxZ = Math.max(prevZ, this.z);
      const effectiveJumpY = Math.max(prevJumpY, this.jumpY, stepPeakJumpY);

      for (const s of this.act5Chase?.handSlots || []) {
        if (s.passed || s.state !== 'active' || s.extend < 0.72) continue;
        const halfZ = s.cfg.hitHalfZ || 0.34;
        const handMinZ = s.worldZ - halfZ;
        const handMaxZ = s.worldZ + halfZ;

        // If player has already cleanly moved past the hand, mark passed so it NEVER grabs from behind!
        if (this.z < handMinZ - 0.12 && prevZ <= handMaxZ) {
          s.passed = true;
          continue;
        }

        // Exact swept-segment overlap along Z (prevents 30 FPS tunneling & keeps 30/60 FPS parity!)
        if (segMaxZ >= handMinZ && segMinZ <= handMaxZ) {
          let dodged = false;
          if (s.cfg.kind === 'low') {
            dodged = effectiveJumpY >= (s.cfg.safeJumpY ?? 0.22);
          } else if (s.cfg.kind === 'high') {
            dodged = this.crouchBlend >= 0.40;
          } else if (s.cfg.kind === 'left' || s.cfg.kind === 'door_left') {
            dodged = this.x >= (s.cfg.safeXThreshold ?? 0.14);
          } else {
            dodged = this.x <= (s.cfg.safeXThreshold ?? -0.14);
          }
          if (!dodged) {
            this.activeQte = { slot: s, progress: 0.08, time: 0 };
            this.act5Chase?.setHandGrabbing(s, true);
            this.audio.playHandGrab();
            this.chasePunchTimer = 0.28;
            this.jumpActive = false;
            this.jumpY = 0;
            this.jumpVy = 0;
            this.keys.delete('KeyW');
            this.keys.delete('ArrowUp');
            this.showTalk(this.dlg.act5.grabCaption, 4.2, 'qte_grabbed');
            break;
          }
        }
      }
    }

    // --- CAR 16 BLACK HAND CORRIDOR: SIDE-DRIFT & STAND-UP GRAB EVALUATION ---
    if (this.phase === 'chase' && !this.corridor16Cleared && !this.activeQte && !this.act5BarrierClearing) {
      const c16b = this.getCorridor16Bounds();
      if (c16b) {
        const inTunnel = this.z <= c16b.tunnelStartZ - 0.10 && this.z >= c16b.tunnelEndZ;
        const safeHalfX = c16b.cfg.safeHalfX ?? 0.24;
        const standDelay = c16b.cfg.standGrabDelay ?? 0.42;

        if (inTunnel) {
          if (this.crouchBlend < 0.45) {
            // Released C/Ctrl under ceiling hands: clamped at 1.06m (zero camera clip!) -> triggers ceiling grab if sustained!
            this.corridor16StandTimer += dt;
            if (this.activeTalkTimer <= 0.2) {
              this.showTalk(this.dlg.act5.corridor16StandWarnCaption, 2.2);
            }
          } else {
            this.corridor16StandTimer = Math.max(0, this.corridor16StandTimer - dt * 2.5);
          }

          if (this.qteImmunity <= 0) {
            if (Math.abs(this.x) > safeHalfX) {
              const sideZone = this.x < 0 ? 'left' : 'right';
              this.activeQte = { isCorridor16: true, zone: sideZone, progress: 0.08, time: 0 };
              this.act5Corridor?.setGrabState(sideZone);
              this.audio.playHandGrab();
              this.chasePunchTimer = 0.28;
              this.keys.delete('KeyW');
              this.keys.delete('ArrowUp');
              this.showTalk(this.dlg.act5.corridor16SideGrabCaption, 4.0);
            } else if (this.corridor16StandTimer >= standDelay) {
              this.corridor16StandTimer = 0;
              this.activeQte = { isCorridor16: true, zone: 'ceiling', progress: 0.08, time: 0 };
              this.act5Corridor?.setGrabState('ceiling');
              this.audio.playHandGrab();
              this.chasePunchTimer = 0.28;
              this.keys.delete('KeyW');
              this.keys.delete('ArrowUp');
              this.showTalk(this.dlg.act5.corridor16CeilingGrabCaption, 4.0);
            }
          }
        } else if (this.z > c16b.tunnelStartZ && this.corridor16StandTimer >= standDelay && this.qteImmunity <= 0) {
          // Repeatedly pushing standing straight into the hanging wall of hands at entrance triggers overhead grab!
          this.corridor16StandTimer = 0;
          this.activeQte = { isCorridor16: true, zone: 'ceiling', progress: 0.08, time: 0 };
          this.act5Corridor?.setGrabState('ceiling');
          this.audio.playHandGrab();
          this.chasePunchTimer = 0.28;
          this.keys.delete('KeyW');
          this.keys.delete('ArrowUp');
          this.showTalk(this.dlg.act5.corridor16CeilingGrabCaption, 4.0);
        }
      }
    }

    // --- PHASE 1 COMBAT PROTOTYPE: MISS -> GRAB -> CIRCULAR E QTE FALLBACK ---
    if (this.phase === 'combat_proto' && !this.activeQte && !this.protoBarrierClearing && this.qteImmunity <= 0) {
      const segMinZ = Math.min(prevZ, this.z);
      const segMaxZ = Math.max(prevZ, this.z);
      const effectiveJumpY = Math.max(prevJumpY, this.jumpY, stepPeakJumpY);

      for (const h of this.crowbarCombat?.protoHands || []) {
        if (h.state !== 'active' || h.extend < 0.72) continue;
        const halfZ = h.cfg.kind === 'low' ? 0.28 : 0.36;
        const handMinZ = h.worldZ - halfZ;
        const handMaxZ = h.worldZ + halfZ;
        if (segMaxZ >= handMinZ && segMinZ <= handMaxZ) {
          let dodged = false;
          if (h.cfg.kind === 'low') {
            dodged = effectiveJumpY >= (h.cfg.safeJumpY ?? 0.22);
          } else if (h.cfg.kind === 'high') {
            dodged = this.crouchBlend >= 0.40;
          } else if (h.cfg.kind === 'left') {
            dodged = this.x >= (h.cfg.safeXThreshold ?? 0.14);
          } else {
            dodged = this.x <= (h.cfg.safeXThreshold ?? -0.14);
          }
          if (!dodged) {
            this.activeQte = { isProtoHand: true, protoHand: h, progress: 0.08, time: 0 };
            this.crowbarCombat?.setProtoHandGrabbing(h, true);
            this.audio.playHandGrab();
            this.chasePunchTimer = 0.28;
            this.jumpActive = false;
            this.jumpY = 0;
            this.jumpVy = 0;
            this.keys.delete('KeyW');
            this.keys.delete('ArrowUp');
            this.showTalk(this.dlg.act5.grabCaption, 4.2, 'qte_grabbed');
            break;
          }
        }
      }
    }

    // --- v0.2 PHASE 2D OFFICIAL CAR 5 / 6 / 7 HAND GRAB -> CIRCULAR E QTE FALLBACK ---
    if (
      this.phase === 'anomaly' &&
      this.cfg.acts.v02Flow?.enabled &&
      !this.activeQte &&
      !this.isCombatPaused() &&
      this.qteImmunity <= 0 &&
      !this.getActiveConnector() &&
      !this.act4WindowScene &&
      !this.act4RackClearing
    ) {
      const curCarIdx = this.getCurrentCarNumber() - 1;
      if (curCarIdx >= 4 && curCarIdx <= 6) {
        const segMinZ = Math.min(prevZ, this.z);
        const segMaxZ = Math.max(prevZ, this.z);
        const effectiveJumpY = Math.max(prevJumpY, this.jumpY, stepPeakJumpY);

        for (const h of this.v02Hands?.hands || []) {
          if (h.carIndex !== curCarIdx) continue;
          if (h.state !== 'active' || h.extend < 0.78) continue;
          const halfZ = h.cfg.hitHalfZ ?? (h.cfg.kind === 'low' ? 0.25 : 0.34);
          const handMinZ = h.worldZ - halfZ;
          const handMaxZ = h.worldZ + halfZ;
          if (segMaxZ >= handMinZ && segMinZ <= handMaxZ) {
            let dodged = false;
            if (h.cfg.kind === 'low') {
              dodged = effectiveJumpY >= (h.cfg.safeJumpY ?? 0.20);
            } else if (h.cfg.kind === 'high') {
              dodged = this.crouchBlend >= 0.38;
            } else if (h.cfg.kind === 'left') {
              dodged = this.x >= (h.cfg.safeXThreshold ?? 0.16);
            } else if (h.cfg.kind === 'right') {
              dodged = this.x <= (h.cfg.safeXThreshold ?? -0.16);
            } else if (h.cfg.kind === 'center_block') {
              dodged = false;
            }
            if (!dodged) {
              this.activeQte = { isV02Hand: true, v02Hand: h, progress: 0.08, time: 0 };
              this.v02Hands?.setHandGrabbing(h, true);
              this.audio.playHandGrab();
              this.chasePunchTimer = 0.28;
              this.jumpActive = false;
              this.jumpY = 0;
              this.jumpVy = 0;
              this.keys.delete('KeyW');
              this.keys.delete('ArrowUp');
              this.showTalk(this.dlg.act5.grabCaption, 4.2, 'qte_grabbed');
              break;
            }
          }
        }
      }
    }

    this.syncWorldCarriageAnchor();
    this.applyCamera(totalTime);
    const curCarAfterMove = this.getCurrentCarNumber() - 1;
    const v02Targets =
      this.phase === 'anomaly' &&
      this.cfg.acts.v02Flow?.enabled &&
      !this.isCombatPaused() &&
      curCarAfterMove >= 4 &&
      curCarAfterMove <= 6
        ? this.v02Hands?.getActiveTargetsForCar(curCarAfterMove)
        : this.phase === 'act6' && this.car8MonsterState === 'charging' && !this.act6ExitScene && this.car8MonsterTarget
          ? [this.car8MonsterTarget]
          : null;

    const onExternalHit =
      this.phase === 'act6' && v02Targets
        ? () => this._onCar8MonsterCrowbarHit()
        : v02Targets
          ? (h) => this.v02Hands?.applyHandHit(h)
          : null;

    this.crowbarCombat?.update(dt, totalTime, {
      showViewmodel:
        this.hasCrowbar &&
        ['explore', 'anomaly', 'act6', 'combat_proto'].includes(this.phase) &&
        !this.readerItem &&
        !this.activeLockId &&
        !this.activeQte &&
        !this.act4WindowScene &&
        !this.act6ExitScene &&
        !this.door3Prying &&
        !this.act4RackClearing,
      protoActive: this.phase === 'combat_proto',
      externalTargets: v02Targets,
      onExternalHit,
      playerX: this.x,
      playerZ: this.z,
      isMoving: this.isMovingNow,
      isSprinting: this.isSprintingNow,
      inQte: Boolean(this.activeQte),
      audio: this.audio
    });
    this._syncAudioSceneState();
  }

  applyCamera(totalTime = 0) {
    const isMovingPhase = ['walk', 'explore', 'anomaly', 'act5_intro', 'chase', 'act6', 'act7_station', 'combat_proto'].includes(this.phase);
    const bobOffset =
      this.swayEnabled && isMovingPhase && this.jumpY <= 0.02
        ? Math.sin(this.bob) * this.cfg.player.bobAmplitude * (this.phase === 'chase' ? 1.35 : 1.0)
        : 0;
    const swayMult = this.isAct7Phase() ? 0 : (this.phase === 'act6' ? this.act6SpeedRatio : 1.0);
    let swayX = this.swayEnabled ? Math.sin(totalTime * 2.1) * this.cfg.player.trainSwayAmplitude * swayMult : 0;
    let shakeY = 0;

    if (this.phase === 'change' && this.elapsed > 0.9 && this.elapsed < 3.2) {
      const intensity = this.swayEnabled ? 0.026 : 0.011;
      swayX += Math.sin(this.elapsed * 34) * intensity;
      shakeY += Math.cos(this.elapsed * 41) * intensity * 0.65;
    }

    if (this.activeQte || this.chasePunchTimer > 0) {
      const punch = this.chasePunchTimer > 0 ? 0.032 : 0.016;
      swayX += Math.sin(totalTime * 48) * punch;
      shakeY += Math.cos(totalTime * 54) * punch * 0.7;
    }

    // BUG-10 FIX: Hard-clamp inside train envelope during Acts 1-6; allow full station platform & stair range in Act 7!
    const safeMaxY = this.getMaxCameraEyeY(this.x, this.z);
    const camY = clamp(this.y + bobOffset + shakeY, 0.68, safeMaxY);
    let camX;
    if (this.isAct7Phase()) {
      camX = this.x;
    } else {
      const inConn = Boolean(this.getActiveConnector());
      const inAct6OpenDoor = this.phase === 'act6' && this.act6DoorUnlocked;
      const safeHalfX = inConn ? 0.40 : (this.isSeated() ? 1.15 : (inAct6OpenDoor ? 0.78 : 0.62));
      camX = clamp(this.x + swayX, -safeHalfX, safeHalfX);
    }

    const kick = ['combat_proto', 'anomaly', 'explore', 'act6'].includes(this.phase) && this.crowbarCombat
      ? this.crowbarCombat.getCameraKick()
      : { pitch: 0, yaw: 0, roll: 0 };

    this.camera.position.set(camX, camY, this.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.yaw + kick.yaw;
    this.camera.rotation.x = this.pitch + kick.pitch;
    this.camera.rotation.z =
      (this.swayEnabled
        ? Math.sin(totalTime * 1.35) * 0.0022 * swayMult + (this.activeQte ? Math.sin(totalTime * 28) * 0.024 : 0)
        : 0) + kick.roll;
  }

  getHudState() {
    const carNum = this.getCurrentCarNumber();
    const carIdx = carNum - 1;
    const zoneLabel = this.getCurrentZoneLabel();

    let status = zoneLabel;
    if (this.phase === 'act7_ending') {
      status = '望雲山步道';
    } else if (this.phase === 'act7_station') {
      status = this.act7TrailEntered ? '望雲山步道' : '望雲站月台';
    } else if (this.phase === 'act7_entry') {
      status = '望雲站月台';
    }
    if (this.hasCrowbar && this.phase !== 'act7_ending') status += '　·　撬棍';
    if (this.hasFlashlight && this.phase !== 'act7_ending') {
      status += `　·　手電筒 ${this.lightingRig.flashlight.isEnabled() ? '開' : '關'}`;
    }

    let vignette = 0;
    if (this.phase === 'chase') {
      const minSafe = this.cfg.acts.act5.monsterMinSafeDist || 2.45;
      const distBehind = Math.max(minSafe, this.monsterZ - this.z);
      const prox = clamp(1 - (distBehind - minSafe) / 6.5, 0, 1);
      vignette = this.activeQte ? 0.92 : clamp(0.24 + prox * 0.48, 0, 0.78);
    } else if (this.activeQte) {
      vignette = 0.88;
    } else if (this.phase === 'act6' && ['charging', 'pause', 'staggered'].includes(this.car8MonsterState)) {
      const dist = Math.abs(this.z - this.car8MonsterZ);
      const prox = clamp(1 - (dist - 1.1) / 8.5, 0, 1);
      vignette = clamp(0.22 + prox * 0.48, 0, 0.74);
    } else if (this.phase === 'anomaly' && this.inRedZone && carIdx >= 4 && carIdx <= 6) {
      vignette = carIdx === 6 ? 0.44 : 0.24;
    }

    const qte = this.activeQte
      ? {
          active: true,
          progress: this.activeQte.progress,
          label: this.activeQte.isCar8Monster ? '連按或長按逼退怪物！' : '連按或長按掙脫！'
        }
      : { active: false, progress: 0, label: '' };

    if (this.readerItem || this.activeLockId || this.act4WindowScene) {
      return { status, prompt: '', caption: '', fadeOpacity: this.fadeOpacity, qte, vignette, hasInteractable: false };
    }

    let prompt = '';
    let caption = '';
    let hasInteractable = false;

    if (this.phase === 'wake') {
      const wakeCaps = this.dlg.act1.wakeCaptions || [];
      for (let i = 0; i < wakeCaps.length; i++) {
        const line = wakeCaps[i];
        const nextAt = wakeCaps[i + 1]?.at ?? this.cfg.acts.wakeDuration;
        const syncedDur = this.audio.getSyncedSubtitleDuration(line.voiceEvent, line.duration, 0.25);
        const endAt = Math.min(line.at + syncedDur, nextAt - 0.08);
        if (this.elapsed >= line.at && this.elapsed < endAt) {
          caption = line.text;
        }
      }
      if (this.elapsed > 2.2) {
        prompt = '（靜待靠站或點「互動」略過等待）';
        hasInteractable = true;
      }
    } else if (this.phase === 'request') {
      caption = this.dlg.act1.requestCaption;
      prompt = this.dlg.act1.requestPrompt;
      hasInteractable = true;
    } else if (this.phase === 'change') {
      const ch = this._getAct3ChangeSchedule();
      caption =
        this.elapsed < ch.bc1End
          ? this.dlg.act3.changeBroadcast1
          : this.elapsed >= ch.bc2Start && this.elapsed < ch.bc2End
            ? this.dlg.act3.changeBroadcast2
            : '';
    } else if (this.phase === 'act7_ending') {
      // Phase 5B: Pure wordless black screen (no "終章"/"完"/"遊戲結束" text before end credits)
      caption = '';
      prompt = '';
    } else if (this.phase === 'act7_entry') {
      caption = this.dlg.act6?.act7HandoffCaption || '已抵達望雲站月台。';
      prompt = '踏上望雲站月台';
      hasInteractable = true;
    } else if (this.act6ExitScene) {
      caption = this.dlg.act6?.steppingOutCaption || '';
      prompt = '';
    } else if (this.door3Prying) {
      caption = this.dlg.act3.jammedDoorPryingCaption;
      prompt = this.dlg.act3.jammedDoorPryingPrompt;
    } else if (this.act4RackClearing) {
      caption = this.dlg.act4.rackClearingCaption;
      prompt = this.dlg.act4.rackClearingPrompt;
    } else if (this.protoBarrierClearing) {
      caption = '用撬棍破開路障……';
      prompt = this.dlg.act5.barrierClearingPrompt;
    } else if (this.act5BarrierClearing) {
      caption = this.dlg.act5.stage1Caption;
      prompt = this.dlg.act5.barrierClearingPrompt;
    } else if (this.activeQte) {
      caption = this.activeQte.isCar8Monster
        ? (this.dlg.act6?.monsterGrabCaption || this.dlg.act5.grabCaption)
        : this.dlg.act5.grabCaption;
      prompt = '';
    } else if (this.flashlightPickupTimer > 0) {
      caption =
        this.flashlightPickupTimer > 2.6
          ? this.dlg.act3.backpackCaption1
          : this.dlg.act3.backpackCaption2;
    } else if (this.activeTalkTimer > 0) {
      caption = this.activeTalkText;
    } else if (this.phase === 'anomaly' && !this.enteredCar5 && carNum === 4) {
      const openCaps = this.dlg.act4?.openingCaptions || [];
      for (let i = 0; i < openCaps.length; i++) {
        const line = openCaps[i];
        const evId = line.paEvent || line.voiceEvent || null;
        const cat = line.paEvent ? 'pa' : 'player';
        const syncedDur = evId ? this.audio.getSyncedSubtitleDuration(evId, line.duration, 0.25, cat) : line.duration;
        const nextAt = openCaps[i + 1]?.at ?? (line.at + syncedDur + 0.1);
        const endAt = Math.min(line.at + syncedDur, nextAt - 0.08);
        if (this.elapsed >= line.at && this.elapsed < endAt) {
          caption = line.text;
        }
      }
      if (!caption && this.act4WindowCued && !this.act4WindowUsed) {
        const w = this.cfg.acts.act4WindowScare;
        const wz = this.carZ(w.carIndex, w.localZ);
        if (Math.abs(this.z - wz) < 2.8 && carNum === 4) {
          caption = this.dlg.act4.windowCueCaption;
        }
      }
    } else if (this.phase === 'explore' && this.firedAfterNight2Voice && this.elapsed < 10.2 && !this.hasFlashlight) {
      caption = this.dlg.act3.afterNightCaption2;
    }

    if (!prompt && ['walk', 'explore', 'anomaly', 'act5_intro', 'chase', 'act6', 'act7_station', 'combat_proto'].includes(this.phase) && !this.activeQte) {
      const target = this.resolvePrimaryInteractable();
      const requiredLogs = this.cfg.acts.act4RequiredLogs ?? 0;
      if (target) hasInteractable = true;
      if (target?.type === 'proto_barrier') {
        prompt = '用撬棍破開測試路障';
      } else if (target?.type === 'act7_sign') {
        prompt = this.dlg.act7?.signPrompt || '查看「望雲站」站名牌';
      } else if (target?.type === 'act7_trail') {
        prompt = this.dlg.act7?.trailPrompt || '查看登山步道指示牌與石階';
      } else if (target?.type === 'act7_raincoat') {
        prompt = this.dlg.act7?.raincoatPrompt || '查看掛在柱子上的黃色雨衣';
      } else if (target?.type === 'act6_exit_door') {
        hasInteractable = Boolean(this.act6DoorUnlocked);
        prompt = this.act6DoorUnlocked
          ? (this.dlg.act6?.doorExitPrompt || '由左側中央車門下車')
          : (this.dlg.act6?.doorLockedPrompt || '列車減速進站中，請稍候停妥後下車');
      } else if (target?.type === 'act5_barrier') {
        prompt = this.dlg.act5.barrierPrompt;
      } else if (target?.type === 'crowbar') {
        prompt = this.dlg.act3.crowbarPrompt;
      } else if (target?.type === 'backpack') {
        prompt = this.dlg.act3.backpackPrompt;
      } else if (target?.type === 'act4_rack') {
        prompt = this.hasCrowbar ? this.dlg.act4.rackPromptWithBar : this.dlg.act4.rackPromptNoBar;
      } else if (target?.type === 'act4_window') {
        prompt = this.dlg.act4.windowPrompt;
      } else if (target?.type === 'newspaper') {
        const np = target.paper;
        prompt = `${this.readNewspapers.has(np.id) ? '再次閱讀' : '查看'}報紙：《${np.paperName}》`;
      } else if (target?.type === 'act4_log') {
        const lg = target.log;
        prompt = `${this.readAct4Logs.has(lg.id) ? '再次查看' : '查看'}登山日誌：${lg.title}`;
      } else if (target?.type === 'clue') {
        const cl = target.clue;
        prompt = `${this.readClues.has(cl.id) ? '再次查看' : '查看'}${cl.title}`;
      } else if (target?.type === 'door') {
        const d = target.door;
        if (d.isAct3JammedDoor && !this.night) {
          prompt = this.dlg.act3.dayDoorLockedPrompt;
        } else if (d.isAct3JammedDoor && this.night && !this.door3Cleared) {
          prompt = this.hasCrowbar ? this.dlg.act3.jammedDoorPromptWithBar : this.dlg.act3.jammedDoorPromptNoBar;
        } else if (d.isAct4ExitDoor && !this.act4RackCleared) {
          prompt = this.dlg.act4.exitLockedPrompt;
        } else if (d.isAct4ExitDoor && requiredLogs > 0 && this.readAct4Logs.size < requiredLogs) {
          prompt = `查看貫通門（需集齊登山日誌 ${this.readAct4Logs.size}/${requiredLogs}）`;
        } else if (d.padlockId && !this.unlockedLocks.has(d.padlockId)) {
          const lockCfg = this.puzzlesConfig?.locks?.[d.padlockId];
          prompt = lockCfg?.lockedPrompt || '查看鎖鏈與密碼鎖';
        } else {
          prompt = this.getDoorActionPrompt(d);
        }
      } else if (target?.type === 'rider') {
        const step = this.riderProgress[target.index];
        prompt =
          step === 0
            ? `與${target.rider.name}交談`
            : step < target.rider.lines.length
              ? `繼續對話（${step}/${target.rider.lines.length}）`
              : `再聽一次${target.rider.name}說話`;
      } else if (target?.type === 'car1') {
        prompt = target.item.prompt;
      } else if (this.phase === 'chase') {
        const c16Idx = this.cfg.acts.act5?.corridor16?.carIndex ?? 19;
        if (carIdx === c16Idx) {
          prompt = '';
        } else {
          const handHint = this.getUpcomingAct5HandHint();
          prompt = handHint || '';
        }
      } else if (this.phase === 'combat_proto') {
        prompt = '點「攻擊」揮動撬棍擊退怪手　·　靠近路障點「互動」破障';
      } else if (this.phase === 'act6') {
        if (this.act6DoorUnlocked) {
          prompt = '← 左側車門已開　·　直走或點「互動」下車';
        } else {
          prompt = this.dlg.act6?.doorLockedPrompt || '列車減速中……';
        }
      } else if (this.phase === 'anomaly' && carNum >= 5 && carNum <= 7 && this.combatHintTimer > 0) {
        prompt = this.combatHintText;
      } else if (this.night && this.inCar4DarkZone && this.hasFlashlight && !this.lightingRig.flashlight.isEnabled() && carNum === 4) {
        prompt = '點擊「手電筒」開啟照明';
      }
    }

    if (
      this.door3FlashlightHintTimer > 0 &&
      this.hasFlashlight &&
      !this.lightingRig.flashlight.isEnabled() &&
      ['explore', 'anomaly'].includes(this.phase) &&
      !this.activeQte
    ) {
      if (!prompt) {
        prompt = '點擊「手電筒」開啟照明';
      } else if (!prompt.includes('手電筒')) {
        prompt = `${prompt}　·　點擊「手電筒」開啟照明`;
      }
    }

    // Sanitize any legacy keyboard key prefixes loaded from dialogue.json / puzzles.json for clean mobile UX
    if (prompt) {
      prompt = prompt
        .replace(/^\s*按\s*E\s*[：:　 ]*/i, '')
        .replace(/^\s*E[　\s]+/i, '')
        .replace(/按\s*E\s*/gi, '點「互動」')
        .replace(/按\s*F\s*/gi, '點「手電筒」')
        .replace(/左鍵／V\s*/gi, '點「攻擊」');
    }

    return { status, prompt, caption, fadeOpacity: this.fadeOpacity, qte, vignette, hasInteractable };
  }
}
