/**
 * Full 7-Act Sample-Based AudioManager for EMU600《末班》.
 * - Loads 27 real MP3 assets from relative `./assets/audio/` paths (100% Netlify / static-web safe).
 * - Strictly respects browser autoplay policy: fetches raw ArrayBuffers without touching AudioContext,
 *   then instantiates/resumes AudioContext and decodes AudioBuffers on first player gesture (`start()`).
 * - Features smooth crossfading named loop channels, playbackRate speed modulation (Act 6 deceleration),
 *   exclusive SFX channels + cooldown anti-stacking, DynamicsCompressor master bus, full chapter/reset
 *   teardown (`resetAudioState()`), and preserved Act 6 & Act 7 external hook APIs.
 */

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export const AUDIO_MANIFEST = {
  train_run: './assets/audio/train_run.mp3',
  rail_track: './assets/audio/rail_track.mp3',
  night_ambience: './assets/audio/night_ambience.mp3',
  lamp_buzz: './assets/audio/lamp_buzz.mp3',
  pa_static: './assets/audio/pa_static.mp3',
  alarm_anomaly: './assets/audio/alarm_anomaly.mp3',
  door_station_open: './assets/audio/door_station_open.mp3',
  door_close_slide: './assets/audio/door_close_slide.mp3',
  flashlight_click: './assets/audio/flashlight_click.mp3',
  backpack_zip: './assets/audio/backpack_zip.mp3',
  metal_hit: './assets/audio/metal_hit.mp3',
  impact_light: './assets/audio/impact_light.mp3',
  impact_mid: './assets/audio/impact_mid.mp3',
  impact_heavy: './assets/audio/impact_heavy.mp3',
  knock: './assets/audio/knock.mp3',
  scare_sting: './assets/audio/scare_sting.mp3',
  chase_monster_amb: './assets/audio/chase_monster_amb.mp3',
  monster_roar: './assets/audio/monster_roar.mp3',
  monster_repel: './assets/audio/monster_repel.mp3',
  rapid_metal_scratch: './assets/audio/rapid_metal_scratch.mp3',
  run_steps: './assets/audio/run_steps.mp3',
  run_steps_heavy: './assets/audio/run_steps_heavy.mp3',
  breath_light: './assets/audio/breath_light.mp3',
  breath_heavy: './assets/audio/breath_heavy.mp3',
  train_brake: './assets/audio/train_brake.mp3',
  train_decel: './assets/audio/train_decel.mp3',
  station_night_crickets: './assets/audio/station_night_crickets.mp3'
};

export const BGM_MAIN_MENU_URL = './assets/audio/bgm_emu600_main_menu.mp3';

export class AudioManager {
  constructor(audioConfig) {
    this.config = audioConfig || { masterVolume: 0.65, ambientHumEnabled: true };
    this.ctx = null;
    this.overallMasterBus = null;
    this.master = null;
    this.bgmBus = null;
    this.compressor = null;
    this.overallVolume = 1.0;
    this.ambientVolume = 1.0;
    this.bgmVolume = 0.80;

    // Dedicated crossfading Suno BGM state (single logical stream, zero stacking)
    this.bgmRawBuffer = null;
    this.bgmBuffer = null;
    this.bgmFetchPromise = null;
    this.bgmDecodePromise = null;
    this.bgmActiveNodes = []; // [{ src, gain, stopped }]
    this.bgmLoopTimer = null;
    this.bgmToken = 0;
    this.bgmDesired = { active: false, mode: 'off' };
    this.bgmCurrentMode = 'off';

    // Asset cache (raw ArrayBuffers fetched before user gesture; AudioBuffers decoded after unlock)
    this.rawBuffers = new Map();
    this.buffers = new Map();
    this.decoding = new Set();
    this.failedUrls = [];
    this._preloadPromise = null;

    // Active loop channels & one-shot voice tracking for clean crossfade / anti-stacking / reset
    this.loops = new Map();        // key -> { src, gain, targetGain, rate, stopping }
    this.activeVoices = new Set(); // Set<{ src, gain, channel, stopTimer }>
    this.channelVoices = new Map(); // channelName -> voice record
    this.lastTriggerMs = new Map(); // key -> timestamp ms
    this.pendingLoopTargets = new Map(); // key -> { gain, fade, rate, loopStart, loopEnd }
    this.lastSfx = 'none';

    // Legacy compatibility state flags
    this.isNight = false;
    this.chaseActive = false;
    this.chaseProximity = 0;
    this.corridorIntensity = 0;
    this.silentMode = false;
    this.trainSpeedRatio = 1.0;
    this.lastSfx = 'none';

    // Preserved Act 6 & Act 7 reserved external audio hooks
    this.act6AudioHooks = {};
    this.act6HookLog = [];
    this.act7AudioHooks = {};
    this.act7HookLog = [];

    // Phase 4C: Independent Data-Driven Voice System (zero-404 available guard, single-channel VO, priority/broadcast arbitration)
    this.voiceManifest = null;
    this.voiceBus = null;
    this.paVoiceBus = null;
    this.npcVoiceBus = null;
    this.voiceEnabled = true;
    this.voiceVolume = 1.0;
    this.npcVoiceEnabled = true;
    this.npcVoiceVolume = 1.0;
    this.paVoiceVolume = 0.92;
    this.voiceDuckGain = 0.72;
    this.voiceRawBuffers = new Map();
    this.voiceBuffers = new Map();
    this.voiceFetchPromises = new Map();
    this.sfxFetchPromises = new Map();
    this.voiceDecodePromises = new Map();
    this.useLegacyVoiceNoStore = false;
    this.deferAudioPreload = false;
    this._bgPreloadPromise = null;
    this.bgmEl = null;
    this.bgmElFadeRaf = null;
    this.bgmElGain = 0;
    this.bgmElPlaying = false;
    this.iosHardwareUnlocked = false;
    this.maxDecodedVoices = 6;
    this.currentVoice = null; // { eventId, id, priorityRank, src, gain, stopped, startedAt, duration }
    this.currentPaVoice = null;
    this.currentNpcVoice = null;
    this.queuedVoice = null; // { eventId, category } — prevents cutting off tail of normal sequential dialogue!
    this.queuedVoiceTimer = null;
    this.voicePlayToken = 0;
    this.paPlayToken = 0;
    this.npcPlayToken = 0;
    this.paDelayTimer = null;
    this.lastVoiceTriggerMs = new Map();
    this.voiceEventCounts = new Map();
    this.voiceTriggerLog = [];
    this.lastVoiceEvent = 'none';
    this.broadcastBusyUntil = 0;
  }

  /**
   * Binds config/voice.json and preloads ONLY entries explicitly marked available=true (strictly 0 HTTP 404s!).
   */
  setVoiceManifest(voiceConfig, { deferPreload = false, legacyLoad = false } = {}) {
    this.voiceManifest = voiceConfig || { player: {}, pa: {}, npc: {} };
    this.useLegacyVoiceNoStore = Boolean(legacyLoad);
    this.deferAudioPreload = Boolean(deferPreload);
    const defs = this.voiceManifest.defaults || {};
    if (typeof defs.voiceEnabled === 'boolean') this.voiceEnabled = defs.voiceEnabled;
    if (typeof defs.voiceVolume === 'number') this.voiceVolume = clamp(defs.voiceVolume, 0, 1.5);
    if (typeof defs.npcVoiceEnabled === 'boolean') this.npcVoiceEnabled = defs.npcVoiceEnabled;
    if (typeof defs.npcVoiceVolume === 'number') this.npcVoiceVolume = clamp(defs.npcVoiceVolume, 0, 1.5);
    if (typeof defs.paVoiceVolume === 'number') this.paVoiceVolume = clamp(defs.paVoiceVolume, 0, 1.5);
    if (typeof defs.duckAmbientGain === 'number') this.voiceDuckGain = clamp(defs.duckAmbientGain, 0.35, 1.0);

    if (deferPreload) return;

    for (const cat of ['player', 'pa', 'npc']) {
      const group = this.voiceManifest[cat] || {};
      for (const [eventId, entry] of Object.entries(group)) {
        if (entry?.available === true && entry.file) {
          this._preloadVoiceEntry(`${cat}:${eventId}`, entry.file);
        }
      }
    }
  }

  async _preloadVoiceEntry(cacheKey, url) {
    if (this.voiceRawBuffers.has(cacheKey)) return;
    if (this.voiceFetchPromises.has(cacheKey)) return this.voiceFetchPromises.get(cacheKey);
    const p = (async () => {
      try {
        const cacheMode = this.useLegacyVoiceNoStore ? 'no-store' : 'force-cache';
        const res = await fetch(url, { cache: cacheMode });
        if (!res.ok) return;
        const ab = await res.arrayBuffer();
        this.voiceRawBuffers.set(cacheKey, ab);
        // On-demand decoding ONLY: keep compressed MP3 ArrayBuffer (~80 KB), decode to PCM only when played!
      } catch {
        // Missing or offline VO never blocks or breaks gameplay
      } finally {
        this.voiceFetchPromises.delete(cacheKey);
      }
    })();
    this.voiceFetchPromises.set(cacheKey, p);
    return p;
  }

  _evictOldDecodedVoices() {
    if (this.voiceBuffers.size <= this.maxDecodedVoices) return;
    const pinned = new Set();
    if (this.currentVoice && !this.currentVoice.stopped) pinned.add(`player:${this.currentVoice.eventId}`);
    if (this.currentPaVoice && !this.currentPaVoice.stopped) pinned.add(`pa:${this.currentPaVoice.eventId}`);
    if (this.currentNpcVoice && !this.currentNpcVoice.stopped) pinned.add(`npc:${this.currentNpcVoice.eventId}`);
    for (const key of this.voiceBuffers.keys()) {
      if (this.voiceBuffers.size <= this.maxDecodedVoices) break;
      if (!pinned.has(key)) {
        this.voiceBuffers.delete(key);
      }
    }
  }

  async _decodeVoiceKey(cacheKey) {
    if (!this.ctx) return null;
    if (this.voiceBuffers.has(cacheKey)) {
      // Refresh LRU recency
      const existing = this.voiceBuffers.get(cacheKey);
      this.voiceBuffers.delete(cacheKey);
      this.voiceBuffers.set(cacheKey, existing);
      return existing;
    }
    if (this.voiceDecodePromises.has(cacheKey)) return this.voiceDecodePromises.get(cacheKey);
    const raw = this.voiceRawBuffers.get(cacheKey);
    if (!raw) return null;
    const p = (async () => {
      try {
        const decoded = await this.ctx.decodeAudioData(raw.slice(0));
        this.voiceBuffers.set(cacheKey, decoded);
        this._evictOldDecodedVoices();
        return decoded;
      } catch {
        return null;
      } finally {
        this.voiceDecodePromises.delete(cacheKey);
      }
    })();
    this.voiceDecodePromises.set(cacheKey, p);
    return p;
  }

  setOverallVolume(vol) {
    this.overallVolume = clamp(Number(vol) || 0, 0, 1.2);
    if (this.ctx && this.overallMasterBus) {
      this.overallMasterBus.gain.setTargetAtTime(this.overallVolume, this.ctx.currentTime, 0.04);
    }
    this._syncBgmElVolume();
  }

  setAmbientVolume(vol) {
    this.ambientVolume = clamp(Number(vol) || 0, 0, 1.5);
    this._setAmbientDuck(false);
  }

  setBgmVolume(vol) {
    this.bgmVolume = clamp(Number(vol) || 0, 0, 1.2);
    if (this.ctx && this.bgmBus) {
      this.bgmBus.gain.setTargetAtTime(this.bgmVolume, this.ctx.currentTime, 0.04);
    }
    this._syncBgmElVolume();
  }

  setVoiceEnabled(enabled) {
    this.voiceEnabled = Boolean(enabled);
    if (!this.voiceEnabled) {
      this.stopVoice(0.06);
    }
  }

  setVoiceVolume(vol) {
    this.voiceVolume = clamp(Number(vol) || 0, 0, 1.5);
    if (this.ctx && this.voiceBus) {
      this.voiceBus.gain.setTargetAtTime(this.voiceVolume, this.ctx.currentTime, 0.04);
    }
  }

  setNpcVoiceEnabled(enabled) {
    this.npcVoiceEnabled = Boolean(enabled);
    if (!this.npcVoiceEnabled) {
      this.stopNpcVoice(0.06);
    }
  }

  setNpcVoiceVolume(vol) {
    this.npcVoiceVolume = clamp(Number(vol) || 0, 0, 1.5);
    if (this.ctx && this.npcVoiceBus) {
      this.npcVoiceBus.gain.setTargetAtTime(this.npcVoiceVolume, this.ctx.currentTime, 0.04);
    }
  }

  setPaVoiceVolume(vol) {
    this.paVoiceVolume = clamp(Number(vol) || 0, 0, 1.5);
    if (this.ctx && this.paVoiceBus) {
      this.paVoiceBus.gain.setTargetAtTime(this.paVoiceVolume, this.ctx.currentTime, 0.04);
    }
  }

  _setAmbientDuck(ducked) {
    if (!this.master || !this.ctx) return;
    const anyVoiceActive = Boolean(
      ducked ||
      (this.currentVoice && !this.currentVoice.stopped) ||
      (this.currentPaVoice && !this.currentPaVoice.stopped) ||
      (this.currentNpcVoice && !this.currentNpcVoice.stopped)
    );
    const base = (this.config.masterVolume ?? 0.65) * this.ambientVolume;
    const target = anyVoiceActive ? base * this.voiceDuckGain : base;
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  markBroadcastActive(durationSeconds = 3.8) {
    const until = performance.now() + Math.max(0.5, durationSeconds) * 1000;
    this.broadcastBusyUntil = Math.max(this.broadcastBusyUntil, until);
    // Interrupt any active low/normal protagonist monologue marked suppressDuringBroadcast so PA is always crisp
    if (this.currentVoice && this.currentVoice.suppressDuringBroadcast && this.currentVoice.priorityRank <= 1) {
      this.stopVoice(0.10);
    }
  }

  /**
   * Returns actual audio duration (seconds) for an available voice event:
   * prefers live decoded AudioBuffer.duration, falls back to manifest durationSec,
   * and returns null when unrecorded so callers cleanly keep original subtitle timing.
   */
  getVoiceDuration(eventId, category = 'player') {
    if (!eventId) return null;
    const entry = this.voiceManifest?.[category]?.[eventId];
    if (!entry || entry.available !== true) return null;
    const buf = this.voiceBuffers.get(`${category}:${eventId}`);
    if (buf && Number.isFinite(buf.duration) && buf.duration > 0) {
      return buf.duration;
    }
    if (typeof entry.durationSec === 'number' && entry.durationSec > 0) {
      return entry.durationSec;
    }
    return null;
  }

  /**
   * Extensible subtitle-duration helper: extends subtitle lifetime to match recorded audio
   * (+ natural buffer) while falling back unchanged when voice is disabled or unrecorded.
   */
  getSyncedSubtitleDuration(eventId, fallbackDuration = 3.2, bufferSec = 0.35, category = 'player') {
    const base = Math.max(0.5, Number(fallbackDuration) || 3.2);
    if (!eventId) return base;
    if (category === 'player' && !this.voiceEnabled) return base;
    if (category === 'npc' && !this.npcVoiceEnabled) return base;
    const dur = this.getVoiceDuration(eventId, category);
    if (dur === null) return base;
    return Math.max(base, dur + bufferSec);
  }

  isVoiceActive(minPriorityRank = 0) {
    return Boolean(this.currentVoice && !this.currentVoice.stopped && this.currentVoice.priorityRank >= minPriorityRank);
  }

  isPaPlaying() {
    return Boolean(this.currentPaVoice && !this.currentPaVoice.stopped) || this.paDelayTimer !== null;
  }

  isNpcPlaying() {
    return Boolean(this.currentNpcVoice && !this.currentNpcVoice.stopped);
  }

  hasVoiceFile(eventId, category = 'player') {
    const entry = this.voiceManifest?.[category]?.[eventId];
    return Boolean(entry && entry.available === true && entry.file);
  }

  getActiveVoiceInfo() {
    if (!this.currentVoice || this.currentVoice.stopped) return null;
    const elapsed = this.ctx ? Math.max(0, this.ctx.currentTime - (this.currentVoice.startedAt || 0)) : 0;
    const remainingSec = Math.max(0, (this.currentVoice.duration || 0) - elapsed);
    return {
      eventId: this.currentVoice.eventId,
      id: this.currentVoice.id,
      priorityRank: this.currentVoice.priorityRank,
      remainingSec
    };
  }

  _clearQueuedVoice() {
    this.queuedVoice = null;
    if (this.queuedVoiceTimer !== null) {
      clearTimeout(this.queuedVoiceTimer);
      this.queuedVoiceTimer = null;
    }
  }

  stopVoice(fade = 0.08) {
    this._clearQueuedVoice();
    this.voicePlayToken++;
    const cur = this.currentVoice;
    this.currentVoice = null;
    this._setAmbientDuck(false);
    if (!cur || cur.stopped) return;
    cur.stopped = true;
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      cur.gain.gain.cancelScheduledValues(now);
      cur.gain.gain.setTargetAtTime(0.0001, now, Math.max(0.015, fade * 0.35));
      cur.src.stop(now + fade + 0.04);
    } catch {
      // Ignore if already ended
    }
  }

  stopPaVoice(fade = 0.08) {
    if (this.paDelayTimer !== null) {
      clearTimeout(this.paDelayTimer);
      this.paDelayTimer = null;
    }
    this.paPlayToken++;
    const cur = this.currentPaVoice;
    this.currentPaVoice = null;
    this._setAmbientDuck(false);
    if (!cur || cur.stopped) return;
    cur.stopped = true;
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      cur.gain.gain.cancelScheduledValues(now);
      cur.gain.gain.setTargetAtTime(0.0001, now, Math.max(0.015, fade * 0.35));
      cur.src.stop(now + fade + 0.04);
    } catch {}
  }

  stopNpcVoice(fade = 0.08) {
    this.npcPlayToken++;
    const cur = this.currentNpcVoice;
    this.currentNpcVoice = null;
    this._setAmbientDuck(false);
    if (!cur || cur.stopped) return;
    cur.stopped = true;
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      cur.gain.gain.cancelScheduledValues(now);
      cur.gain.gain.setTargetAtTime(0.0001, now, Math.max(0.015, fade * 0.35));
      cur.src.stop(now + fade + 0.04);
    } catch {}
  }

  stopAllVoices(fade = 0.06) {
    this.stopVoice(fade);
    this.stopPaVoice(fade);
    this.stopNpcVoice(fade);
  }

  /**
   * Independent PA loudspeaker channel (authentic TRA EMU600 ceiling-speaker EQ + subtle slapback).
   * Separate from protagonist channel so turning off Protagonist VO does NOT silence train announcements,
   * while still respecting #voiceVolume and yielding to critical horror/QTE moments.
   */
  playPaBroadcast(eventId, { delayMs = 0, force = false } = {}) {
    if (!eventId) return { played: false, reason: 'no_event' };
    const entry = this.voiceManifest?.pa?.[eventId];
    if (!entry) return { played: false, reason: 'unknown_event' };

    const nowMs = performance.now();
    const cooldown = entry.cooldownMs ?? 2000;
    const key = `pa:${eventId}`;
    const prevMs = this.lastVoiceTriggerMs.has(key) ? this.lastVoiceTriggerMs.get(key) : -Infinity;
    if (!force && cooldown > 0 && nowMs - prevMs < cooldown) {
      return { played: false, reason: 'cooldown' };
    }
    this.lastVoiceTriggerMs.set(key, nowMs);
    this.lastVoiceEvent = `${eventId}(${entry.available ? 'avail' : 'sub'})`;
    this.voiceEventCounts.set(eventId, (this.voiceEventCounts.get(eventId) || 0) + 1);
    this.voiceTriggerLog.push({ eventId, id: entry.id, category: 'pa', available: Boolean(entry.available), t: Math.round(nowMs) });
    if (this.voiceTriggerLog.length > 64) this.voiceTriggerLog.shift();

    // Never let ambient PA talk over a critical protagonist panic / QTE line
    if (!force && this.isVoiceActive(3)) {
      return { played: false, reason: 'critical_voice_active' };
    }

    const durHint = this.getVoiceDuration(eventId, 'pa') || 4.0;
    this.markBroadcastActive(durHint + delayMs / 1000);

    // Zero-404 guard: absent PA recording stays cleanly subtitle + static bed only!
    if (entry.available !== true || !entry.file) {
      return { played: false, reason: 'not_recorded' };
    }

    if (!this.ctx || !this.paVoiceBus) {
      this._preloadVoiceEntry(key, entry.file);
      return { played: false, reason: 'audio_locked' };
    }

    this.stopPaVoice(0.08);
    const myToken = this.paPlayToken;

    const launch = () => {
      if (myToken !== this.paPlayToken || !this.ctx || !this.paVoiceBus) return;
      const startDecoded = (buf) => {
        if (!buf || myToken !== this.paPlayToken || !this.ctx || this.ctx.state !== 'running') return false;
        const now = this.ctx.currentTime;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;

        const gainNode = this.ctx.createGain();
        gainNode.gain.setValueAtTime(0.0001, now);
        gainNode.gain.linearRampToValueAtTime(1.0, now + 0.03);

        src.connect(gainNode).connect(this.paVoiceBus);
        const rec = {
          eventId,
          id: entry.id,
          startedAt: now,
          duration: buf.duration || entry.durationSec || 0,
          src,
          gain: gainNode,
          stopped: false
        };
        this.currentPaVoice = rec;
        this._setAmbientDuck(true);
        this.markBroadcastActive(rec.duration + 0.15);
        this.lastVoiceEvent = `${eventId}(PLAYING)`;

        src.onended = () => {
          rec.stopped = true;
          if (this.currentPaVoice === rec) {
            this.currentPaVoice = null;
            this._setAmbientDuck(false);
            this.lastVoiceEvent = `${eventId}(DONE)`;
          }
        };
        try {
          src.start(now);
          return true;
        } catch {
          this.currentPaVoice = null;
          this._setAmbientDuck(false);
          return false;
        }
      };

      const cachedBuf = this.voiceBuffers.get(key);
      if (cachedBuf) {
        startDecoded(cachedBuf);
        return;
      }
      (async () => {
        if (this.ctx && this.ctx.state === 'suspended') {
          try { await this.ctx.resume(); } catch {}
        }
        await this._preloadVoiceEntry(key, entry.file);
        const decoded = this.voiceBuffers.get(key) || (await this._decodeVoiceKey(key));
        startDecoded(decoded);
      })();
    };

    if (delayMs > 0) {
      this.paDelayTimer = setTimeout(() => {
        this.paDelayTimer = null;
        launch();
      }, delayMs);
    } else {
      launch();
    }
    return { played: true, reason: delayMs > 0 ? 'scheduled' : 'playing' };
  }

  /**
   * Independent NPC voice channel (e.g. Yellow Raincoat seat request in Car 1).
   * Controlled by #voiceVolume (NOT muted by Protagonist VO toggle) with zero-404 safety.
   */
  playNpcVoice(eventId, { force = false } = {}) {
    if (!eventId) return { played: false, reason: 'no_event' };
    const entry = this.voiceManifest?.npc?.[eventId];
    if (!entry) return { played: false, reason: 'unknown_event' };

    const nowMs = performance.now();
    const cooldown = entry.cooldownMs ?? 2500;
    const key = `npc:${eventId}`;
    const prevMs = this.lastVoiceTriggerMs.has(key) ? this.lastVoiceTriggerMs.get(key) : -Infinity;
    if (!force && cooldown > 0 && nowMs - prevMs < cooldown) {
      return { played: false, reason: 'cooldown' };
    }
    this.lastVoiceTriggerMs.set(key, nowMs);
    this.lastVoiceEvent = `${eventId}(${entry.available ? 'avail' : 'sub'})`;
    this.voiceEventCounts.set(eventId, (this.voiceEventCounts.get(eventId) || 0) + 1);
    this.voiceTriggerLog.push({ eventId, id: entry.id, category: 'npc', available: Boolean(entry.available), t: Math.round(nowMs) });
    if (this.voiceTriggerLog.length > 64) this.voiceTriggerLog.shift();

    if (!this.npcVoiceEnabled) {
      return { played: false, reason: 'npc_voice_disabled' };
    }

    if (entry.available !== true || !entry.file) {
      return { played: false, reason: 'not_recorded' };
    }
    if (!this.ctx || !this.npcVoiceBus) {
      this._preloadVoiceEntry(key, entry.file);
      return { played: false, reason: 'audio_locked' };
    }

    this.stopNpcVoice(0.06);
    const myToken = this.npcPlayToken;

    const startDecoded = (buf) => {
      if (!buf || myToken !== this.npcPlayToken || !this.ctx || this.ctx.state !== 'running') return false;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      const gainNode = this.ctx.createGain();
      gainNode.gain.setValueAtTime(0.0001, now);
      gainNode.gain.linearRampToValueAtTime(1.0, now + 0.025);

      src.connect(gainNode).connect(this.npcVoiceBus);
      const rec = {
        eventId,
        id: entry.id,
        startedAt: now,
        duration: buf.duration || entry.durationSec || 0,
        src,
        gain: gainNode,
        stopped: false
      };
      this.currentNpcVoice = rec;
      this._setAmbientDuck(true);
      this.lastVoiceEvent = `${eventId}(PLAYING)`;

      src.onended = () => {
        rec.stopped = true;
        if (this.currentNpcVoice === rec) {
          this.currentNpcVoice = null;
          this._setAmbientDuck(false);
          this.lastVoiceEvent = `${eventId}(DONE)`;
        }
      };
      try {
        src.start(now);
        return true;
      } catch {
        this.currentNpcVoice = null;
        this._setAmbientDuck(false);
        return false;
      }
    };

    const cachedBuf = this.voiceBuffers.get(key);
    if (cachedBuf) {
      const ok = startDecoded(cachedBuf);
      return { played: ok, reason: ok ? 'playing' : 'start_failed' };
    }
    (async () => {
      if (this.ctx && this.ctx.state === 'suspended') {
        try { await this.ctx.resume(); } catch {}
      }
      await this._preloadVoiceEntry(key, entry.file);
      const decoded = this.voiceBuffers.get(key) || (await this._decodeVoiceKey(key));
      startDecoded(decoded);
    })();
    return { played: true, reason: 'loading_and_playing' };
  }

  /**
   * Event-driven Voice playback strictly keyed by explicit eventId in config/voice.json.
   * - Single-channel protagonist VO (max 1 concurrent voice line)
   * - Priority arbitration (low < normal < high < critical) + PA broadcast collision avoidance
   * - Zero HTTP 404s when entry.available !== true (subtitles still render normally with zero delay)
   */
  playVoiceEvent(eventId, { category = 'player', force = false } = {}) {
    if (!eventId) return { played: false, reason: 'no_event' };
    const entry = this.voiceManifest?.[category]?.[eventId];
    if (!entry) return { played: false, reason: 'unknown_event' };

    const nowMs = performance.now();
    const cooldown = entry.cooldownMs ?? 2500;
    const prevMs = this.lastVoiceTriggerMs.has(eventId) ? this.lastVoiceTriggerMs.get(eventId) : -Infinity;
    if (!force && cooldown > 0 && nowMs - prevMs < cooldown) {
      return { played: false, reason: 'cooldown' };
    }
    this.lastVoiceTriggerMs.set(eventId, nowMs);
    this.lastVoiceEvent = `${eventId}(${entry.available ? 'avail' : 'sub'})`;
    this.voiceEventCounts.set(eventId, (this.voiceEventCounts.get(eventId) || 0) + 1);
    this.voiceTriggerLog.push({ eventId, id: entry.id, available: Boolean(entry.available), t: Math.round(nowMs) });
    if (this.voiceTriggerLog.length > 48) this.voiceTriggerLog.shift();

    if (!this.voiceEnabled) {
      return { played: false, reason: 'voice_disabled' };
    }

    const rankMap = { low: 0, normal: 1, high: 2, critical: 3 };
    const prioRank = rankMap[entry.priority] ?? 1;

    // Avoid talking over active PA broadcasts for non-urgent monologue
    if (!force && entry.suppressDuringBroadcast && nowMs < this.broadcastBusyUntil && prioRank < 2) {
      return { played: false, reason: 'broadcast_active' };
    }

    // Zero-404 guard: if recording not yet present, gracefully stay subtitle-only without fetching!
    if (entry.available !== true || !entry.file) {
      return { played: false, reason: 'not_recorded' };
    }

    // Never let a low/normal monologue cut off an active high/critical panic line
    if (!force && this.currentVoice && !this.currentVoice.stopped && prioRank < this.currentVoice.priorityRank) {
      return { played: false, reason: 'lower_priority' };
    }

    // Tail-protection queue: prevent sequential low/normal lines from clipping the tail of the previous line!
    // Urgent high/critical lines (QTE, slam, monster reveal) or force=true still interrupt immediately.
    if (!force && prioRank <= 1 && this.currentVoice && !this.currentVoice.stopped && this.currentVoice.priorityRank <= 1) {
      const activeInfo = this.getActiveVoiceInfo();
      if (activeInfo && activeInfo.remainingSec > 0.04 && activeInfo.remainingSec <= 2.2) {
        this._clearQueuedVoice();
        this.queuedVoice = { eventId, category };
        return { played: true, reason: 'queued_after_tail' };
      }
    }

    // Critical protagonist horror/QTE moments take absolute priority over ambient PA announcements
    if (prioRank >= 3) {
      this.stopPaVoice(0.10);
    }

    if (!this.ctx || !this.voiceBus) {
      this._preloadVoiceEntry(`${category}:${eventId}`, entry.file);
      return { played: false, reason: 'audio_locked' };
    }

    const cacheKey = `${category}:${eventId}`;
    this.stopVoice(0.06);
    const myToken = this.voicePlayToken;

    const startDecoded = (buf) => {
      if (!buf || myToken !== this.voicePlayToken || !this.voiceEnabled || !this.ctx || this.ctx.state !== 'running') {
        return false;
      }
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      const gainNode = this.ctx.createGain();
      gainNode.gain.setValueAtTime(0.0001, now);
      gainNode.gain.linearRampToValueAtTime(1.0, now + 0.025);

      src.connect(gainNode).connect(this.voiceBus);
      const rec = {
        eventId,
        id: entry.id,
        priorityRank: prioRank,
        suppressDuringBroadcast: Boolean(entry.suppressDuringBroadcast),
        startedAt: now,
        duration: buf.duration || entry.durationSec || 0,
        src,
        gain: gainNode,
        stopped: false
      };
      this.currentVoice = rec;
      this._setAmbientDuck(true);
      this.lastVoiceEvent = `${eventId}(PLAYING)`;

      src.onended = () => {
        rec.stopped = true;
        if (this.currentVoice === rec) {
          this.currentVoice = null;
          this._setAmbientDuck(false);
          this.lastVoiceEvent = `${eventId}(DONE)`;
          if (this.queuedVoice) {
            const next = this.queuedVoice;
            this.queuedVoice = null;
            this.queuedVoiceTimer = setTimeout(() => {
              this.queuedVoiceTimer = null;
              if (this.voiceEnabled && this.ctx && this.ctx.state === 'running') {
                this.playVoiceEvent(next.eventId, { category: next.category, force: true });
              }
            }, 90);
          }
        }
      };
      try {
        src.start(now);
        return true;
      } catch {
        this.currentVoice = null;
        this._setAmbientDuck(false);
        return false;
      }
    };

    const cachedBuf = this.voiceBuffers.get(cacheKey);
    if (cachedBuf) {
      const ok = startDecoded(cachedBuf);
      return { played: ok, reason: ok ? 'playing' : 'start_failed' };
    }

    // Lazy fetch & decode for newly available VO without ever delaying gameplay
    (async () => {
      if (this.ctx && this.ctx.state === 'suspended') {
        try { await this.ctx.resume(); } catch {}
      }
      await this._preloadVoiceEntry(cacheKey, entry.file);
      const decoded = this.voiceBuffers.get(cacheKey) || (await this._decodeVoiceKey(cacheKey));
      startDecoded(decoded);
    })();
    return { played: true, reason: 'loading_and_playing' };
  }

  getVoiceDebugStats() {
    const playerEntries = Object.values(this.voiceManifest?.player || {});
    const paEntries = Object.values(this.voiceManifest?.pa || {});
    const npcEntries = Object.values(this.voiceManifest?.npc || {});
    return {
      overallVolume: Number(this.overallVolume.toFixed(2)),
      ambientVolume: Number(this.ambientVolume.toFixed(2)),
      bgmVolume: Number(this.bgmVolume.toFixed(2)),
      bgmMode: this.bgmCurrentMode,
      bgmNodes: (this.bgmElPlaying ? 1 : 0) + this.bgmActiveNodes.filter((n) => !n.stopped).length,
      decodedVoicesCached: this.voiceBuffers.size,
      enabled: this.voiceEnabled,
      volume: Number(this.voiceVolume.toFixed(2)),
      npcEnabled: this.npcVoiceEnabled,
      npcVolume: Number(this.npcVoiceVolume.toFixed(2)),
      paVolume: Number(this.paVoiceVolume.toFixed(2)),
      totalDefined: playerEntries.length,
      availableFiles: playerEntries.filter((e) => e?.available === true).length,
      paTotal: paEntries.length,
      paAvailable: paEntries.filter((e) => e?.available === true).length,
      npcTotal: npcEntries.length,
      npcAvailable: npcEntries.filter((e) => e?.available === true).length,
      playingEvent: this.currentVoice && !this.currentVoice.stopped ? this.currentVoice.eventId : 'idle',
      playingPa: this.currentPaVoice && !this.currentPaVoice.stopped ? this.currentPaVoice.eventId : 'idle',
      playingNpc: this.currentNpcVoice && !this.currentNpcVoice.stopped ? this.currentNpcVoice.eventId : 'idle',
      lastEvent: this.lastVoiceEvent,
      triggerCount: this.voiceTriggerLog.length,
      eventCounts: Object.fromEntries(this.voiceEventCounts.entries())
    };
  }

  _fetchSfxRaw(key, url) {
    if (this.rawBuffers.has(key)) return Promise.resolve();
    if (this.sfxFetchPromises.has(key)) return this.sfxFetchPromises.get(key);
    const p = (async () => {
      try {
        const res = await fetch(url, { cache: 'force-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const ab = await res.arrayBuffer();
        this.rawBuffers.set(key, ab);
        if (this.ctx) {
          this._decodeKey(key);
        }
      } catch (err) {
        this.failedUrls.push(`${key}:${err?.message || 'err'}`);
      } finally {
        this.sfxFetchPromises.delete(key);
      }
    })();
    this.sfxFetchPromises.set(key, p);
    return p;
  }

  /**
   * Controlled-concurrency background preload strictly AFTER critical visual assets finish:
   * prioritizes Main Menu BGM first so theme music starts promptly, then menu ambience,
   * Car 1 early voice lines, and remaining SFX & VO at bounded concurrency.
   */
  startBackgroundPreload({ maxConcurrency = 4 } = {}) {
    if (this._bgPreloadPromise) return this._bgPreloadPromise;
    const limit = Math.max(1, Number(maxConcurrency) || 4);

    const runPool = async (tasks) => {
      let idx = 0;
      const worker = async () => {
        while (idx < tasks.length) {
          const cur = tasks[idx++];
          await cur();
        }
      };
      const workers = [];
      for (let i = 0; i < Math.min(limit, tasks.length); i++) {
        workers.push(worker());
      }
      await Promise.all(workers);
    };

    this._bgPreloadPromise = (async () => {
      // Priority 1: Main Menu BGM exclusively first so menu theme starts ASAP instead of fighting 70 MP3s!
      await this._preloadBgmRaw();

      // Priority 2: Menu ambience + Car 1 early VO + remaining SFX + remaining VO under controlled concurrency
      const prioritySfxKeys = ['night_ambience', 'lamp_buzz', 'train_run'];
      const tasks = [];
      for (const k of prioritySfxKeys) {
        if (AUDIO_MANIFEST[k]) tasks.push(() => this._fetchSfxRaw(k, AUDIO_MANIFEST[k]));
      }
      const earlyVoTasks = [];
      const laterVoTasks = [];
      for (const cat of ['player', 'pa', 'npc']) {
        const group = this.voiceManifest?.[cat] || {};
        for (const [eventId, entry] of Object.entries(group)) {
          if (entry?.available === true && entry.file) {
            const task = () => this._preloadVoiceEntry(`${cat}:${eventId}`, entry.file);
            if (eventId.includes('_c1_') || eventId.includes('raincoat_01')) {
              earlyVoTasks.push(task);
            } else {
              laterVoTasks.push(task);
            }
          }
        }
      }
      tasks.push(...earlyVoTasks);
      for (const [key, url] of Object.entries(AUDIO_MANIFEST)) {
        if (!prioritySfxKeys.includes(key)) {
          tasks.push(() => this._fetchSfxRaw(key, url));
        }
      }
      tasks.push(...laterVoTasks);
      await runPool(tasks);
    })();
    return this._bgPreloadPromise;
  }

  /**
   * Non-blocking static asset preload (safe BEFORE user gesture — zero AudioContext creation!).
   */
  preloadAll() {
    if (this.deferAudioPreload && !this.useLegacyVoiceNoStore) {
      return this.startBackgroundPreload({ maxConcurrency: 4 });
    }
    this._preloadBgmRaw();
    if (this._preloadPromise) return this._preloadPromise;
    const entries = Object.entries(AUDIO_MANIFEST);
    this._preloadPromise = Promise.all(
      entries.map(([key, url]) => this._fetchSfxRaw(key, url))
    );
    return this._preloadPromise;
  }

  async _decodeKey(key) {
    if (!this.ctx || this.buffers.has(key) || this.decoding.has(key)) return;
    const raw = this.rawBuffers.get(key);
    if (!raw) return;
    this.decoding.add(key);
    try {
      // Slice copy so decodeAudioData detaching the ArrayBuffer never invalidates our cache
      const decoded = await this.ctx.decodeAudioData(raw.slice(0));
      this.buffers.set(key, decoded);
      // Immediately honor any loop target waiting for this buffer!
      const pending = this.pendingLoopTargets.get(key);
      if (pending && pending.gain > 0.002) {
        this._applyLoopTarget(key, pending.gain, pending);
      }
    } catch (err) {
      this.failedUrls.push(`decode:${key}`);
    } finally {
      this.decoding.delete(key);
    }
  }

  /**
   * Unlock / resume Web Audio strictly on player gesture.
   */
  start() {
    if (!this.config.ambientHumEnabled) return;
    this.preloadAll();
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioCtx();

        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -10;
        this.compressor.knee.value = 18;
        this.compressor.ratio.value = 5;
        this.compressor.attack.value = 0.004;
        this.compressor.release.value = 0.18;

        this.master = this.ctx.createGain();
        this.master.gain.value = (this.config.masterVolume ?? 0.65) * this.ambientVolume;

        this.bgmBus = this.ctx.createGain();
        this.bgmBus.gain.value = this.bgmVolume;

        this.overallMasterBus = this.ctx.createGain();
        this.overallMasterBus.gain.value = this.overallVolume;

        this.voiceBus = this.ctx.createGain();
        this.voiceBus.gain.value = this.voiceVolume;

        this.npcVoiceBus = this.ctx.createGain();
        this.npcVoiceBus.gain.value = this.npcVoiceVolume;

        // Authentic Taiwanese TRA EMU600 ceiling-speaker PA chain:
        // Highpass 300Hz + Mid-presence peaking +4.5dB@1850Hz + Lowpass 3800Hz + subtle 42ms carriage slapback
        this.paVoiceBus = this.ctx.createGain();
        this.paVoiceBus.gain.value = this.paVoiceVolume;
        const paHp = this.ctx.createBiquadFilter();
        paHp.type = 'highpass';
        paHp.frequency.value = 300;
        const paPeak = this.ctx.createBiquadFilter();
        paPeak.type = 'peaking';
        paPeak.frequency.value = 1850;
        paPeak.Q.value = 1.15;
        paPeak.gain.value = 4.5;
        const paLp = this.ctx.createBiquadFilter();
        paLp.type = 'lowpass';
        paLp.frequency.value = 3800;

        const paDry = this.ctx.createGain();
        paDry.gain.value = 0.92;
        const paDelay = this.ctx.createDelay(0.2);
        paDelay.delayTime.value = 0.042;
        const paWet = this.ctx.createGain();
        paWet.gain.value = 0.14;

        this.paVoiceBus.connect(paHp).connect(paPeak).connect(paLp);
        paLp.connect(paDry).connect(this.compressor);
        paLp.connect(paDelay).connect(paWet).connect(this.compressor);

        this.master.connect(this.compressor);
        this.bgmBus.connect(this.compressor);
        this.voiceBus.connect(this.compressor);
        this.npcVoiceBus.connect(this.compressor);
        this.compressor.connect(this.overallMasterBus).connect(this.ctx.destination);

        // Decode SFX buffers; keep 43 VO lines compressed until actually spoken (saves ~100MB RAM on iOS Safari!)
        for (const key of this.rawBuffers.keys()) {
          this._decodeKey(key);
        }
      }
      if (this.ctx && (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted')) {
        this.ctx.resume().then(() => {
          for (const [key, spec] of this.pendingLoopTargets.entries()) {
            if (spec.gain > 0.002) {
              this._applyLoopTarget(key, spec.gain, spec);
            }
          }
          if (this.bgmDesired.active && !this.bgmElPlaying) {
            this.playThemeBgm(this.bgmDesired.mode, { fadeIn: 0.65 });
          }
        }).catch(() => {});
      }
    } catch {
      // Ignore autoplay blocks until next gesture
    }
  }

  /**
   * Synchronous iOS Safari / Chrome WebKit audio hardware unlock inside touchstart/touchend/click.
   * Plays a 1-sample silent buffer and resumes suspended/interrupted AudioContext + streaming BGM.
   */
  unlockSync() {
    this.start();
    if (this.ctx) {
      if (!this.iosHardwareUnlocked) {
        try {
          const silentBuf = this.ctx.createBuffer(1, 1, 22050);
          const src = this.ctx.createBufferSource();
          src.buffer = silentBuf;
          src.connect(this.ctx.destination);
          src.start(0);
          this.iosHardwareUnlocked = true;
        } catch {}
      }
      if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
        this.ctx.resume().catch(() => {});
      }
    }
    if (this.bgmDesired.active && !this.bgmElPlaying) {
      this.playThemeBgm(this.bgmDesired.mode, { fadeIn: 0.55 });
    }
  }

  pause() {
    // True freeze-pause: suspend AudioContext clock & pause streaming BGM in place!
    this.ctx?.suspend?.().catch(() => {});
    if (this.bgmEl && !this.bgmEl.paused) {
      try { this.bgmEl.pause(); } catch {}
    }
  }

  resume() {
    if (!this.ctx) {
      this.start();
      return;
    }
    if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
      this.ctx.resume?.().then(() => {
        for (const [key, spec] of this.pendingLoopTargets.entries()) {
          if (spec.gain > 0.002) {
            this._applyLoopTarget(key, spec.gain, spec);
          }
        }
        if (this.bgmDesired.active && !this.bgmElPlaying) {
          this.playThemeBgm(this.bgmDesired.mode, { fadeIn: 0.65 });
        }
      }).catch(() => {});
    }
    if (this.bgmDesired.active && this.bgmEl && this.bgmEl.paused) {
      this.bgmEl.play().then(() => { this.bgmElPlaying = true; }).catch(() => {});
    }
  }

  /**
   * Subtle low-level carriage ambience for the cinematic Main Menu (runs ONLY after user gesture unlocks AudioContext).
   */
  setMenuAmbienceActive(enabled) {
    if (!enabled) {
      this.setLoop('night_ambience', 0, { fade: 0.35 });
      this.setLoop('lamp_buzz', 0, { fade: 0.35 });
      this.setLoop('train_run', 0, { fade: 0.35 });
      return;
    }
    this.setLoop('night_ambience', 0.16, { fade: 0.9 });
    this.setLoop('lamp_buzz', 0.09, { fade: 0.9 });
    this.setLoop('train_run', 0.08, { fade: 0.9, rate: 0.88 });
  }

  /**
   * Faint electrical contact buzz during rare Main Menu flashlight flickers.
   */
  playMenuFlickerBuzz() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    this.playSfx('lamp_buzz', { channel: 'menu_flicker', offset: 0.08, duration: 0.45, gain: 0.16, rate: 1.08, fadeOut: 0.14, cooldown: 1200 });
  }

  _ensureBgmEl() {
    if (this.bgmEl) return this.bgmEl;
    const el = new Audio(BGM_MAIN_MENU_URL);
    el.loop = true;
    el.preload = 'metadata';
    el.playsInline = true;
    el.setAttribute('playsinline', '');
    el.setAttribute('webkit-playsinline', '');
    el.volume = 0;
    this.bgmEl = el;
    return el;
  }

  _syncBgmElVolume() {
    if (!this.bgmEl) return;
    const scaled = clamp(this.bgmElGain * this.overallVolume * this.bgmVolume, 0, 1);
    this.bgmEl.volume = scaled;
  }

  _cancelBgmElFade() {
    if (this.bgmElFadeRaf !== null) {
      cancelAnimationFrame(this.bgmElFadeRaf);
      this.bgmElFadeRaf = null;
    }
  }

  _fadeBgmElTo(targetGain, durationSec, onDone = null) {
    this._cancelBgmElFade();
    const startGain = this.bgmElGain;
    const durMs = Math.max(40, (Number(durationSec) || 0.5) * 1000);
    const t0 = performance.now();
    const step = (now) => {
      const u = clamp((now - t0) / durMs, 0, 1);
      this.bgmElGain = startGain + (targetGain - startGain) * u;
      this._syncBgmElVolume();
      if (u < 1) {
        this.bgmElFadeRaf = requestAnimationFrame(step);
      } else {
        this.bgmElFadeRaf = null;
        onDone?.();
      }
    };
    this.bgmElFadeRaf = requestAnimationFrame(step);
  }

  _preloadBgmRaw() {
    // Lightweight streaming BGM prime: avoids 35 MB uncompressed PCM decode on iOS Safari!
    const el = this._ensureBgmEl();
    if (el.preload === 'metadata') {
      el.preload = 'auto';
      try { el.load(); } catch {}
    }
    return Promise.resolve();
  }

  async _decodeBgmBuffer() {
    return null;
  }

  _getBgmTargetLevel(mode) {
    return mode === 'credits' ? 0.68 : 0.48;
  }

  _clearBgmLoopTimer() {
    if (this.bgmLoopTimer !== null) {
      clearTimeout(this.bgmLoopTimer);
      this.bgmLoopTimer = null;
    }
  }

  /**
   * Streams the Suno theme song via HTMLAudioElement (~0 PCM RAM on mobile/iOS)
   * with smooth fade transitions across Main Menu and End Credits and zero duplicate stacking.
   */
  playThemeBgm(mode = 'menu', { fadeIn = 1.6 } = {}) {
    this.bgmDesired = { active: true, mode };
    this.bgmCurrentMode = mode;
    const targetLevel = this._getBgmTargetLevel(mode);
    const el = this._ensureBgmEl();
    if (el.preload !== 'auto') el.preload = 'auto';

    if (this.bgmElPlaying && !el.paused) {
      this._fadeBgmElTo(targetLevel, fadeIn);
      return true;
    }

    const p = el.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        if (!this.bgmDesired.active) {
          try { el.pause(); } catch {}
          this.bgmElPlaying = false;
          return;
        }
        this.bgmElPlaying = true;
        this._fadeBgmElTo(targetLevel, fadeIn);
      }).catch(() => {
        this.bgmElPlaying = false;
      });
    } else {
      this.bgmElPlaying = true;
      this._fadeBgmElTo(targetLevel, fadeIn);
    }
    return true;
  }

  stopThemeBgm(fade = 0.85) {
    this.bgmDesired = { active: false, mode: 'off' };
    this.bgmCurrentMode = 'off';
    this.bgmToken++;
    this._clearBgmLoopTimer();

    if (this.bgmEl) {
      const el = this.bgmEl;
      this._fadeBgmElTo(0, fade, () => {
        if (!this.bgmDesired.active) {
          try {
            el.pause();
            el.currentTime = 0;
          } catch {}
          this.bgmElPlaying = false;
        }
      });
    }
  }

  /**
   * Starts the Suno theme song for the cinematic end credits alongside faint nocturnal mountain ambience.
   */
  playCreditsMusic() {
    this.setLoop('station_night_crickets', 0.05, { fade: 1.4 });
    this.setLoop('night_ambience', 0.04, { fade: 1.4 });
    return this.playThemeBgm('credits', { fadeIn: 1.8 });
  }

  stopCreditsMusic(fade = 0.6) {
    this.setLoop('station_night_crickets', 0, { fade });
    this.setLoop('night_ambience', 0, { fade });
  }

  /**
   * Cleanly stops ALL active loops, protagonist/PA/NPC voice, and one-shot SFX (used on chapter jump, retry, or restart).
   */
  resetAudioState(fadeSeconds = 0.14, { keepBgm = false } = {}) {
    this.stopAllVoices(0.05);
    if (!keepBgm) {
      this.stopThemeBgm(Math.max(0.25, fadeSeconds));
    }
    this.lastVoiceTriggerMs.clear();
    this.broadcastBusyUntil = 0;
    this.pendingLoopTargets.clear();
    this.lastTriggerMs.clear();
    this.isNight = false;
    this.chaseActive = false;
    this.chaseProximity = 0;
    this.corridorIntensity = 0;
    this.silentMode = false;
    this.trainSpeedRatio = 1.0;
    this.lastSfx = 'none';

    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    for (const [key, rec] of this.loops.entries()) {
      try {
        rec.gain.gain.cancelScheduledValues(now);
        rec.gain.gain.setTargetAtTime(0.0001, now, Math.max(0.02, fadeSeconds * 0.35));
        rec.src.stop(now + fadeSeconds + 0.04);
      } catch {
        // Already stopped
      }
      this.loops.delete(key);
    }

    for (const v of Array.from(this.activeVoices)) {
      this._stopVoice(v, fadeSeconds * 0.5);
    }
    this.channelVoices.clear();
  }

  _stopVoice(voice, fade = 0.06) {
    if (!voice || voice.stopped) return;
    voice.stopped = true;
    if (voice.stopTimer) {
      clearTimeout(voice.stopTimer);
      voice.stopTimer = null;
    }
    this.activeVoices.delete(voice);
    if (voice.channel && this.channelVoices.get(voice.channel) === voice) {
      this.channelVoices.delete(voice.channel);
    }
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setTargetAtTime(0.0001, now, Math.max(0.015, fade * 0.35));
      voice.src.stop(now + fade + 0.03);
    } catch {
      // Ignore if already ended
    }
  }

  /**
   * Smoothly controls a single deduplicated loop channel by key.
   */
  setLoop(key, targetGain, opts = {}) {
    const g = clamp(targetGain || 0, 0, 1.8);
    const spec = {
      gain: g,
      fade: opts.fade ?? 0.55,
      rate: clamp(opts.rate ?? 1.0, 0.45, 1.6),
      loopStart: opts.loopStart ?? 0,
      loopEnd: opts.loopEnd ?? null
    };
    this.pendingLoopTargets.set(key, spec);
    this._applyLoopTarget(key, g, spec);
  }

  _applyLoopTarget(key, targetGain, spec) {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const existing = this.loops.get(key);

    if (targetGain <= 0.002) {
      if (existing && !existing.stopping) {
        existing.stopping = true;
        const fade = Math.max(0.06, spec.fade || 0.45);
        try {
          existing.gain.gain.cancelScheduledValues(now);
          existing.gain.gain.setTargetAtTime(0.0001, now, fade * 0.32);
          existing.src.stop(now + fade + 0.08);
        } catch {
          // Ignore
        }
        existing.src.onended = () => {
          if (this.loops.get(key) === existing) this.loops.delete(key);
        };
      }
      return;
    }

    // If loop was fading out, cancel fade and ramp back cleanly OR recreate if already stopped
    if (existing && !existing.stopping) {
      const tau = Math.max(0.04, (spec.fade || 0.45) * 0.35);
      existing.targetGain = targetGain;
      existing.gain.gain.setTargetAtTime(targetGain, now, tau);
      if (Math.abs(existing.rate - spec.rate) > 0.005) {
        existing.rate = spec.rate;
        existing.src.playbackRate.setTargetAtTime(spec.rate, now, 0.16);
      }
      return;
    }

    // Need buffer decoded to start loop
    const buf = this.buffers.get(key);
    if (!buf) {
      this._decodeKey(key);
      return;
    }
    if (existing && existing.stopping) {
      try {
        existing.src.stop();
      } catch {
        // Ignore
      }
      this.loops.delete(key);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const lStart = clamp(spec.loopStart || 0, 0, Math.max(0, buf.duration - 0.5));
    const lEnd = spec.loopEnd ? clamp(spec.loopEnd, lStart + 0.4, buf.duration) : buf.duration;
    src.loopStart = lStart;
    src.loopEnd = lEnd;
    src.playbackRate.setValueAtTime(spec.rate, now);

    const gainNode = this.ctx.createGain();
    gainNode.gain.setValueAtTime(0.0001, now);
    const tau = Math.max(0.04, (spec.fade || 0.5) * 0.35);
    gainNode.gain.setTargetAtTime(targetGain, now, tau);

    src.connect(gainNode).connect(this.master);
    src.start(now, lStart);

    const rec = { src, gain: gainNode, targetGain, rate: spec.rate, stopping: false };
    src.onended = () => {
      if (this.loops.get(key) === rec) this.loops.delete(key);
    };
    this.loops.set(key, rec);
  }

  /**
   * Plays a real sample one-shot with anti-stacking cooldown, optional trim/fade, stereo pan,
   * and optional exclusive channel replacement.
   */
  playSfx(key, opts = {}) {
    const nowMs = performance.now();
    const cooldown = opts.cooldown ?? 140;
    const prevMs = this.lastTriggerMs.get(key) || 0;
    if (cooldown > 0 && nowMs - prevMs < cooldown) {
      return false;
    }
    this.lastTriggerMs.set(key, nowMs);
    this.lastSfx = key;

    if (!this.ctx || !this.master || this.ctx.state !== 'running') return false;
    const buf = this.buffers.get(key);
    if (!buf) {
      this._decodeKey(key);
      return false;
    }

    const channel = opts.channel || null;
    if (channel && this.channelVoices.has(channel)) {
      this._stopVoice(this.channelVoices.get(channel), 0.06);
    }

    const now = this.ctx.currentTime;
    const offset = clamp(opts.offset ?? 0, 0, Math.max(0, buf.duration - 0.08));
    const maxAvail = Math.max(0.08, buf.duration - offset);
    const dur = opts.duration ? Math.min(opts.duration, maxAvail) : maxAvail;
    const targetGain = clamp(opts.gain ?? 0.6, 0.01, 2.8);
    const fadeIn = Math.min(opts.fadeIn ?? 0.015, dur * 0.3);
    const fadeOut = Math.min(opts.fadeOut ?? 0.08, dur * 0.45);
    const rate = clamp(opts.rate ?? 1.0, 0.5, 1.6);

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(rate, now);

    const gainNode = this.ctx.createGain();
    gainNode.gain.setValueAtTime(0.0001, now);
    gainNode.gain.linearRampToValueAtTime(targetGain, now + fadeIn);
    const playDur = dur / rate;
    if (playDur > fadeIn + fadeOut) {
      gainNode.gain.setValueAtTime(targetGain, now + playDur - fadeOut);
    }
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(fadeIn + 0.02, playDur));

    src.connect(gainNode);
    if (opts.pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.setValueAtTime(clamp(opts.pan, -1, 1), now);
      gainNode.connect(p).connect(this.master);
    } else {
      gainNode.connect(this.master);
    }

    src.start(now, offset, dur);

    const voice = { src, gain: gainNode, channel, stopped: false, stopTimer: null };
    this.activeVoices.add(voice);
    if (channel) this.channelVoices.set(channel, voice);

    src.onended = () => {
      voice.stopped = true;
      if (voice.stopTimer) clearTimeout(voice.stopTimer);
      this.activeVoices.delete(voice);
      if (channel && this.channelVoices.get(channel) === voice) {
        this.channelVoices.delete(channel);
      }
    };
    voice.stopTimer = setTimeout(() => this._stopVoice(voice, 0.04), Math.ceil((playDur + 0.15) * 1000));
    return true;
  }

  /**
   * Subtle Web Audio fallback tone (ONLY used for cues without a standalone recording, e.g. TRA PA 2-note chime / paper rustle).
   */
  playTone(hz, duration = 0.12, level = 0.04, pan = 0) {
    if (!this.ctx || !this.master || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.setValueAtTime(hz, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, hz * 0.72), now + duration);
    gain.gain.setValueAtTime(level, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    if (pan && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      gain.connect(p).connect(this.master);
    } else {
      gain.connect(this.master);
    }
    osc.start(now);
    osc.stop(now + duration);
  }

  /**
   * Event-driven 7-Act Loop Mixer:
   * Strictly activates ONLY the ambient & locomotion loops matching the current story phase!
   */
  syncSceneState(state = {}) {
    const phase = state.phase || 'wake';
    const night = Boolean(state.night);
    const spd = clamp(state.speedRatio ?? 1.0, 0, 1);
    const moving = Boolean(state.isMoving);
    const sprinting = Boolean(state.isSprinting);
    const grounded = state.isGrounded !== false;
    const prox = clamp(state.chaseProximity ?? this.chaseProximity, 0, 1);
    const c16 = clamp(state.corridorIntensity ?? this.corridorIntensity, 0, 1);
    const inCar4Dark = Boolean(state.inCar4DarkZone);
    const act6Elapsed = state.act6Elapsed ?? 0;
    const silState = state.act7SilhouetteState || 'hidden';
    const trailDepth = clamp(state.act7TrailDepth ?? 0, 0, 1);
    const act7AmbFade = clamp(state.act7AmbientFade ?? 1, 0, 1);

    // Default all loop channels OFF; selectively turn ON per act!
    let trainGain = 0, trainRate = 1.0;
    let railGain = 0, railRate = 1.0;
    let nightAmbGain = 0;
    let chaseAmbGain = 0;
    let scratchGain = 0;
    let runGain = 0, runHeavyGain = 0;
    let breathLightGain = 0, breathHeavyGain = 0;
    let cricketsGain = 0;

    if (phase === 'act7_station') {
      // Act 7: Wangyun Station & Wangyun Mountain Trail (crickets + mountain night wind; fades down cleanly into ending!)
      cricketsGain = (0.62 - trailDepth * 0.16) * act7AmbFade;
      nightAmbGain = (0.14 + trailDepth * 0.22 + (silState === 'watching' ? 0.10 : 0)) * act7AmbFade;
    } else if (phase === 'act7_ending' || phase === 'act7_entry') {
      // Act 7 Ending: Near-silent nocturnal linger
      cricketsGain = 0.08;
      nightAmbGain = 0.05;
    } else if (phase === 'act6') {
      // Act 6 / Car 8: Calm deceleration first; switches to panic chase loops ONLY when Car 8 monster charges!
      trainGain = spd > 0.03 ? 0.30 * spd : 0;
      trainRate = 0.58 + 0.38 * spd;
      railGain = spd > 0.03 ? 0.24 * spd : 0;
      railRate = 0.60 + 0.36 * spd;
      nightAmbGain = 0.20;
      if (this.chaseActive && !this.silentMode) {
        chaseAmbGain = 0.30 + prox * 0.28;
        breathHeavyGain = 0.26 + prox * 0.20;
        if (moving && grounded) {
          runGain = sprinting ? 0.50 : 0.64;
          runHeavyGain = sprinting ? 0.36 : 0;
        }
      } else {
        breathLightGain = act6Elapsed < 5.2 ? 0.42 * (1 - act6Elapsed / 5.2) : 0;
      }
    } else if (phase === 'chase') {
      // Act 5 Chase & Car 16 Black Hand Corridor
      trainGain = 0.22;
      trainRate = 1.06;
      railGain = 0.30;
      railRate = 1.12;
      chaseAmbGain = 0.28 + prox * 0.24;
      breathHeavyGain = 0.24 + prox * 0.18;
      scratchGain = c16 > 0.05 ? 0.18 + c16 * 0.22 : 0;
      if (moving && grounded) {
        runGain = sprinting ? 0.48 : 0.68;
        runHeavyGain = sprinting ? 0.34 : 0;
      }
    } else if (phase === 'act5_intro') {
      // Act 5 Opening Flicker before Monster Reveal
      trainGain = 0.20;
      trainRate = 0.88;
      railGain = 0.20;
      railRate = 0.90;
      nightAmbGain = 0.34;
      breathLightGain = 0.48;
    } else if (night || phase === 'change') {
      // Act 3 Night Shift & Act 4 N2 Dark Exploration
      trainGain = 0.22;
      trainRate = 0.86;
      railGain = 0.22;
      railRate = 0.88;
      nightAmbGain = inCar4Dark ? 0.32 : 0.22;
      breathLightGain = inCar4Dark ? 0.45 : 0;
    } else {
      // Acts 1-3 Daytime Commuter Train
      trainGain = 0.36;
      trainRate = 1.0;
      railGain = 0.26;
      railRate = 1.0;
    }

    this.setLoop('train_run', trainGain, { fade: 0.75, rate: trainRate, loopStart: 0.12, loopEnd: 7.8 });
    this.setLoop('rail_track', railGain, { fade: 0.85, rate: railRate, loopStart: 0.2, loopEnd: 43.8 });
    this.setLoop('night_ambience', nightAmbGain, { fade: 1.1, loopStart: 0.75, loopEnd: 14.2 });
    this.setLoop('chase_monster_amb', chaseAmbGain, { fade: 0.5, loopStart: 0.4, loopEnd: 6.1 });
    this.setLoop('rapid_metal_scratch', scratchGain, { fade: 0.35, loopStart: 0.1, loopEnd: 19.5 });
    this.setLoop('run_steps', runGain, { fade: 0.14, rate: sprinting ? 1.15 : 1.0, loopStart: 0.22, loopEnd: 5.7 });
    this.setLoop('run_steps_heavy', runHeavyGain, { fade: 0.14, rate: 1.08, loopStart: 0.32, loopEnd: 7.4 });
    this.setLoop('breath_light', breathLightGain, { fade: 0.6, loopStart: 0.6, loopEnd: 10.4 });
    this.setLoop('breath_heavy', breathHeavyGain, { fade: 0.45, loopStart: 1.45, loopEnd: 11.5 });
    this.setLoop('station_night_crickets', cricketsGain, { fade: 1.4, loopStart: 0.2, loopEnd: 43.8 });
  }

  // --- Story Event SFX Triggers (Acts 1-7) ---

  setNightMode(isNight) {
    this.isNight = Boolean(isNight);
  }

  playDoorSlide(opening = true) {
    // Use trimmed pneumatic/rail door sound from 關門跟及行駛聲.mp3 with anti-stacking door channel!
    const ok = this.playSfx('door_close_slide', {
      channel: 'gangway_door',
      offset: opening ? 0.04 : 0.18,
      duration: opening ? 1.25 : 1.15,
      gain: opening ? 0.42 : 0.38,
      rate: opening ? 1.08 : 0.92,
      fadeIn: 0.03,
      fadeOut: 0.28,
      cooldown: 220
    });
    if (!ok) this.playTone(opening ? 195 : 140, 0.24, 0.048);
  }

  playAnomalyChime({ hasVoice = false, staticDuration = 3.4 } = {}) {
    // Act 3 Day->Night Broadcast: subtle PA static + classic two-note TRA chime + distant anomaly warning tone
    this.markBroadcastActive(Math.max(3.6, staticDuration));
    this.playTone(660, 0.30, 0.042);
    setTimeout(() => this.playTone(523, 0.42, 0.038), 240);
    this.playSfx('pa_static', {
      channel: 'pa',
      offset: 0.1,
      duration: staticDuration,
      gain: hasVoice ? 0.11 : 0.30,
      fadeIn: 0.12,
      fadeOut: 0.55,
      cooldown: 500
    });
    this.playSfx('alarm_anomaly', {
      channel: 'alarm',
      offset: 0.05,
      duration: 2.2,
      gain: hasVoice ? 0.13 : 0.22,
      fadeIn: 0.2,
      fadeOut: 0.6,
      cooldown: 800
    });
  }

  playMetalShake() {
    // Act 3 Day->Night violent carriage jolt
    const ok = this.playSfx('impact_heavy', { channel: 'shake', offset: 0.02, duration: 2.2, gain: 0.46, fadeOut: 0.5, cooldown: 400 });
    if (!ok) this.playTone(84, 0.38, 0.075);
  }

  playFlashlightClick(on) {
    // Real 手電筒開關.mp3 (peak 0.09 -> makeup gain 2.4x for crisp tactile click!)
    const ok = this.playSfx('flashlight_click', {
      channel: 'flashlight',
      offset: 0.05,
      duration: 0.45,
      gain: 2.4,
      rate: on ? 1.06 : 0.92,
      fadeIn: 0.008,
      fadeOut: 0.06,
      cooldown: 110
    });
    if (!ok) this.playTone(on ? 580 : 360, 0.055, 0.032);
  }

  playBackpackSearch() {
    // Real 包包翻找及拉鍊.mp3 (onset 0.98s, quiet peak 0.08 -> makeup gain 2.6x!)
    const ok = this.playSfx('backpack_zip', {
      channel: 'prop',
      offset: 0.95,
      duration: 2.4,
      gain: 2.6,
      fadeIn: 0.06,
      fadeOut: 0.35,
      cooldown: 400
    });
    if (!ok) this.playTone(360, 0.10, 0.032);
  }

  playCrowbarPickup() {
    const ok = this.playSfx('metal_hit', { channel: 'prop', offset: 0.04, duration: 0.85, gain: 0.36, rate: 1.18, fadeOut: 0.18, cooldown: 250 });
    if (!ok) this.playTone(430, 0.10, 0.036);
  }

  playDoorJammed() {
    const ok = this.playSfx('impact_light', { channel: 'gangway_door', offset: 0.06, duration: 0.65, gain: 0.48, rate: 0.88, fadeOut: 0.15, cooldown: 280 });
    if (!ok) this.playTone(85, 0.18, 0.055);
  }

  playCrowbarPry() {
    // Act 3 Jammed Door 3A pry: metal clang + heavy slide impact
    const ok = this.playSfx('metal_hit', { channel: 'pry', offset: 0.03, duration: 1.35, gain: 0.46, fadeOut: 0.25, cooldown: 400 });
    if (!ok) this.playTone(118, 0.48, 0.055);
  }

  playPaperRustle() {
    // No standalone paper SFX in folder -> subtle built-in rustle tone (documented in inventory)
    this.playTone(340, 0.07, 0.022);
  }

  playFluorescentFailure() {
    // Real 燈雜音（含開關）.mp3 for Act 3->4 N1->N2 ballast failure & Act 5 intro flicker!
    const ok = this.playSfx('lamp_buzz', {
      channel: 'lamp',
      offset: 0.04,
      duration: 2.4,
      gain: 0.72,
      fadeIn: 0.04,
      fadeOut: 0.35,
      cooldown: 500
    });
    if (!ok) this.playTone(120, 0.16, 0.028);
  }

  playRackClear() {
    // Act 4 collapsed luggage rack cleared with crowbar
    this.playSfx('metal_hit', { channel: 'pry', offset: 0.03, duration: 1.1, gain: 0.48, fadeOut: 0.22, cooldown: 400 });
    setTimeout(() => {
      this.playSfx('impact_mid', { channel: 'impact', offset: 0.40, duration: 1.15, gain: 0.44, fadeOut: 0.25, cooldown: 200 });
    }, 420);
  }

  playWindowKnock() {
    // Act 4 directional right-window eerie knock (pan = +0.78 right!)
    const ok = this.playSfx('knock', {
      channel: 'window',
      offset: 0.18,
      duration: 2.1,
      gain: 0.52,
      pan: 0.78,
      fadeIn: 0.02,
      fadeOut: 0.30,
      cooldown: 800
    });
    if (!ok) this.playTone(310, 0.14, 0.048, 0.78);
  }

  playWindowSlam() {
    // Act 4 yellow raincoat slams right window + crisp glass spiderweb shatter accent!
    this.stopVoice(0.04);
    this.stopPaVoice(0.08);
    this.playSfx('impact_heavy', { channel: 'window', offset: 0.01, duration: 1.8, gain: 0.55, pan: 0.68, fadeOut: 0.35, cooldown: 600 });
    this.playSfx('metal_hit', { channel: 'glass_crack', offset: 0.02, duration: 0.42, gain: 0.44, rate: 2.15, pan: 0.72, fadeOut: 0.16, cooldown: 400 });
    this.playSfx('scare_sting', { channel: 'sting', offset: 0.05, duration: 2.6, gain: 0.48, pan: 0.35, fadeOut: 0.45, cooldown: 600 });
  }

  playEerieBroadcast({ hasVoice = false, staticDuration = 2.8, withChime = true } = {}) {
    // Car 4 continuous eerie TRA PA broadcast chime + subtle static bed (lowered when recorded PA voice plays!)
    this.markBroadcastActive(Math.max(4.0, staticDuration));
    if (withChime) {
      this.playTone(622, 0.26, 0.030);
      setTimeout(() => this.playTone(466, 0.38, 0.026), 220);
    }
    this.playSfx('pa_static', {
      channel: 'pa',
      offset: 0.14,
      duration: staticDuration,
      gain: hasVoice ? 0.11 : 0.26,
      rate: 0.94,
      fadeIn: 0.12,
      fadeOut: 0.55,
      cooldown: 800
    });
  }

  playLockClick(rate = 1.0) {
    // Tactile keypad beep / brass combination drum click
    const ok = this.playSfx('flashlight_click', {
      channel: 'lock_ui',
      offset: 0.05,
      duration: 0.22,
      gain: 1.85,
      rate,
      fadeIn: 0.005,
      fadeOut: 0.05,
      cooldown: 40
    });
    if (!ok) this.playTone(480 * rate, 0.045, 0.025);
  }

  playLockWrong() {
    // Shackle rattle + low error thud on wrong passcode
    this.playSfx('impact_light', { channel: 'lock_ui', offset: 0.05, duration: 0.45, gain: 0.46, rate: 0.85, fadeOut: 0.12, cooldown: 200 });
    this.playTone(138, 0.14, 0.04);
  }

  playLockUnlock() {
    // Crisp lock pop + heavy iron chains rattling & dropping to floor!
    this.playSfx('metal_hit', { channel: 'lock_unlock', offset: 0.02, duration: 1.05, gain: 0.54, rate: 1.18, fadeOut: 0.24, cooldown: 300 });
    setTimeout(() => {
      this.playSfx('impact_mid', { channel: 'chain_drop', offset: 0.35, duration: 0.95, gain: 0.44, rate: 0.94, fadeOut: 0.24, cooldown: 200 });
    }, 280);
  }

  // --- Act 5 Chase, Giant Hands & QTE Audio ---

  setChaseMode(active, proximity = 0.4) {
    this.chaseActive = Boolean(active);
    this.chaseProximity = clamp(proximity, 0, 1);
  }

  setCorridorIntensity(intensity = 0) {
    this.corridorIntensity = clamp(intensity, 0, 1);
  }

  playCorridorScratch(pan = 0) {
    this.playSfx('knock', { channel: 'scratch_accent', offset: 0.2, duration: 0.75, gain: 0.34, pan, rate: 1.25, fadeOut: 0.18, cooldown: 380 });
  }

  playRevealSting() {
    // Act 5 Monster Reveal Flash!
    this.playSfx('scare_sting', { channel: 'sting', offset: 0.05, duration: 3.2, gain: 0.56, fadeOut: 0.55, cooldown: 500 });
    this.playSfx('monster_roar', { channel: 'monster', offset: 0.03, duration: 1.65, gain: 0.54, fadeOut: 0.25, cooldown: 500 });
  }

  playJump() {
    this.playSfx('impact_light', { channel: 'step', offset: 0.08, duration: 0.26, gain: 0.24, rate: 1.25, fadeOut: 0.08, cooldown: 220 });
  }

  playCrouch() {
    this.playTone(112, 0.07, 0.016);
  }

  playBarrierSmash() {
    this.playSfx('metal_hit', { channel: 'pry', offset: 0.03, duration: 1.0, gain: 0.54, fadeOut: 0.2, cooldown: 300 });
    setTimeout(() => {
      this.playSfx('impact_mid', { channel: 'impact', offset: 0.40, duration: 1.1, gain: 0.50, fadeOut: 0.24, cooldown: 200 });
    }, 240);
  }

  playCrowbarSwing() {
    // Crisp light air-whoosh / grip shift on swing (cooldown prevents rapid spam)
    const ok = this.playSfx('impact_light', {
      channel: 'crowbar_swing',
      offset: 0.08,
      duration: 0.22,
      gain: 0.22,
      rate: 1.48,
      fadeIn: 0.015,
      fadeOut: 0.09,
      cooldown: 220
    });
    if (!ok) this.playTone(210, 0.09, 0.022);
  }

  playCrowbarHitHand(repelled = true) {
    // Meaty forged-iron strike + impact thud + monster recoil cry on repel!
    this.playSfx('metal_hit', { channel: 'crowbar_hit', offset: 0.02, duration: 0.85, gain: 0.58, rate: repelled ? 1.06 : 0.94, fadeOut: 0.18, cooldown: 110 });
    this.playSfx('impact_mid', { channel: 'impact', offset: 0.40, duration: 0.72, gain: 0.48, fadeOut: 0.16, cooldown: 110 });
    if (repelled) {
      this.playSfx('monster_repel', { channel: 'monster', offset: 0.02, duration: 2.2, gain: 0.48, fadeIn: 0.02, fadeOut: 0.5, cooldown: 200 });
    } else {
      this.playSfx('monster_roar', { channel: 'monster', offset: 0.05, duration: 0.85, gain: 0.42, rate: 1.18, fadeOut: 0.22, cooldown: 180 });
    }
  }

  playHandLunge(pan = 0) {
    this.playSfx('monster_roar', { channel: 'hand_lunge', offset: 0.05, duration: 0.95, gain: 0.36, pan, rate: 1.12, fadeOut: 0.22, cooldown: 360 });
  }

  playHandGrab() {
    this.playSfx('impact_heavy', { channel: 'impact', offset: 0.01, duration: 1.4, gain: 0.50, fadeOut: 0.3, cooldown: 350 });
    this.playSfx('monster_roar', { channel: 'monster', offset: 0.03, duration: 1.5, gain: 0.52, fadeOut: 0.25, cooldown: 350 });
  }

  playMonsterHeavyStep(proximity = 0.5) {
    const p = clamp(proximity, 0, 1);
    const ok = this.playSfx('impact_heavy', {
      channel: 'monster_step',
      offset: 0.02,
      duration: 0.48,
      gain: 0.24 + p * 0.34,
      rate: 0.72 + p * 0.14,
      fadeOut: 0.14,
      cooldown: 280
    });
    if (!ok) this.playTone(62, 0.14, 0.035 + p * 0.03);
  }

  playQteTick(progress = 0.5) {
    const rate = 0.95 + progress * 0.45;
    const ok = this.playSfx('impact_light', { channel: 'qte', offset: 0.06, duration: 0.24, gain: 0.42, rate, fadeOut: 0.06, cooldown: 95 });
    if (!ok) this.playTone(240 + progress * 340, 0.08, 0.048);
  }

  playQteEscape() {
    // Repel monster/giant hand using real 怪物（驅趕）.mp3!
    this.playSfx('metal_hit', { channel: 'pry', offset: 0.04, duration: 0.85, gain: 0.48, rate: 1.15, fadeOut: 0.18, cooldown: 300 });
    this.playSfx('monster_repel', { channel: 'monster', offset: 0.01, duration: 3.1, gain: 0.52, fadeIn: 0.02, fadeOut: 0.6, cooldown: 400 });
  }

  // --- Act 6 Calm Arrival, Deceleration & Terminal Broadcast Hooks ---

  setAct6Silence(silent) {
    this.silentMode = Boolean(silent);
    if (silent) {
      this.chaseActive = false;
      this.corridorIntensity = 0;
    }
  }

  setTrainSpeedRatio(ratio = 1.0) {
    this.trainSpeedRatio = clamp(ratio, 0, 1);
  }

  registerAct6AudioHooks(hooks = {}) {
    this.act6AudioHooks = { ...this.act6AudioHooks, ...hooks };
  }

  triggerAct6Audio(eventName, payload = {}) {
    this.act6HookLog.push({ event: eventName, time: Date.now(), ...payload });
    if (this.act6HookLog.length > 32) this.act6HookLog.shift();

    const fn = this.act6AudioHooks?.[eventName];
    if (typeof fn === 'function') {
      try {
        fn(payload);
        return true;
      } catch {
        // Fall through safely
      }
    }

    try {
      window.dispatchEvent(new CustomEvent('emu600:act6-audio', { detail: { event: eventName, ...payload } }));
    } catch {
      // Ignore outside browser context
    }

    if (eventName === 'act6_brake_decel') {
      // Real 行駛+煞車.mp3 layered cleanly over Act 6 8-second deceleration!
      this.playSfx('train_decel', { channel: 'brake', offset: 0.1, duration: 8.2, gain: 0.34, fadeIn: 0.6, fadeOut: 1.4, cooldown: 1000 });
    } else if (eventName === 'act6_pa_chime') {
      this.playTone(587, 0.26, 0.032);
      setTimeout(() => this.playTone(494, 0.34, 0.030), 230);
    } else if (eventName === 'act6_pa_broadcast_1' || eventName === 'act6_pa_broadcast_2') {
      // Subtle PA speaker static bed synced with terminal broadcast (attenuated automatically when ElevenLabs PA plays!)
      const hasVoice = Boolean(payload?.hasVoice);
      const bedDur = Math.max(3.6, Number(payload?.duration) || 3.8);
      this.markBroadcastActive(bedDur);
      this.playSfx('pa_static', {
        channel: 'pa',
        offset: 0.2,
        duration: bedDur,
        gain: hasVoice ? 0.11 : 0.28,
        fadeIn: 0.15,
        fadeOut: 0.6,
        cooldown: 500
      });
    } else if (eventName === 'act6_brake_stop') {
      // Real 煞車.mp3 final train stop hiss/squeal!
      this.playSfx('train_brake', { channel: 'brake', offset: 0.12, duration: 3.6, gain: 0.56, fadeIn: 0.08, fadeOut: 0.65, cooldown: 800 });
    } else if (eventName === 'act6_door_chime') {
      // Real 到站開門聲.mp3 commuter side-door arrival chime & slide!
      this.playSfx('door_station_open', { channel: 'gangway_door', offset: 0.06, duration: 3.8, gain: 0.85, fadeIn: 0.04, fadeOut: 0.4, cooldown: 600 });
    } else if (eventName === 'act6_step_out') {
      this.playSfx('impact_light', { channel: 'step', offset: 0.07, duration: 0.55, gain: 0.32, rate: 0.85, fadeOut: 0.18, cooldown: 400 });
    }
    return false;
  }

  // --- Act 7 Wangyun Station Night Ambient & Ending Hooks ---

  registerAct7AudioHooks(hooks = {}) {
    this.act7AudioHooks = { ...this.act7AudioHooks, ...hooks };
  }

  triggerAct7Audio(eventName, payload = {}) {
    this.act7HookLog.push({ event: eventName, time: Date.now(), ...payload });
    if (this.act7HookLog.length > 32) this.act7HookLog.shift();

    const fn = this.act7AudioHooks?.[eventName];
    if (typeof fn === 'function') {
      try {
        fn(payload);
        return true;
      } catch {
        // Fall through safely
      }
    }

    try {
      window.dispatchEvent(new CustomEvent('emu600:act7-audio', { detail: { event: eventName, ...payload } }));
    } catch {
      // Ignore outside browser context
    }

    if (eventName === 'act7_inspect_sign' || eventName === 'act7_inspect_trail') {
      this.playTone(240, 0.12, 0.015);
    } else if (eventName === 'act7_inspect_raincoat') {
      // Subtle damp rustle & eerie mood cue on inspecting the empty hanging yellow raincoat
      this.playSfx('backpack_zip', { channel: 'prop', offset: 1.0, duration: 0.9, gain: 1.4, rate: 0.78, fadeIn: 0.08, fadeOut: 0.3, cooldown: 400 });
    } else if (eventName === 'act7_trail_mid') {
      // Subtle distant mountain night resonance & rustle when entering the joss-paper woods
      this.playSfx('knock', { channel: 'mountain_distant', offset: 0.15, duration: 1.8, gain: 0.20, rate: 0.68, pan: -0.42, fadeIn: 0.22, fadeOut: 0.55, cooldown: 1500 });
    } else if (eventName === 'act7_silhouette_appear') {
      // Low eerie distant tension sting (subtle, haunting, never jump-scare loud!)
      this.playSfx('scare_sting', { channel: 'sting', offset: 0.12, duration: 2.8, gain: 0.24, rate: 0.76, fadeIn: 0.25, fadeOut: 0.8, cooldown: 800 });
    } else if (eventName === 'act7_silhouette_vanish') {
      // Fluorescent tube buzz sputter as the silhouette withdraws into the mist!
      this.playSfx('lamp_buzz', { channel: 'lamp', offset: 0.05, duration: 1.8, gain: 0.56, fadeIn: 0.04, fadeOut: 0.45, cooldown: 600 });
    } else if (eventName === 'act7_ending_fade') {
      // Somber low resonance fading gently into black screen
      this.playTone(54, 1.4, 0.022);
    }
    return false;
  }

  getDebugStats() {
    const activeLoops = [];
    for (const [k, v] of this.loops.entries()) {
      if (!v.stopping && v.targetGain > 0.002) activeLoops.push(k);
    }
    return {
      state: this.ctx ? this.ctx.state : 'locked',
      unlocked: Boolean(this.ctx && this.ctx.state === 'running'),
      fetchedCount: this.rawBuffers.size,
      decodedCount: this.buffers.size,
      totalManifest: Object.keys(AUDIO_MANIFEST).length,
      activeLoops,
      activeVoices: this.activeVoices.size,
      lastSfx: this.lastSfx,
      failedUrls: this.failedUrls.slice()
    };
  }

  update(_dt, _active) {
    // Loop crossfading and scheduling are handled smoothly via Web Audio timeline inside syncSceneState()
  }
}
