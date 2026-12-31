/**
 * Dedicated Mobile / Tablet Multi-Touch Control Layer for EMU600: LAST TRAIN (Hotfix v2).
 * Always enabled by default (never relies on User-Agent sniffing so iPadOS desktop-mode UA never hides controls!).
 *
 * Strictly isolates multi-touch pointers by `pointerId`:
 *  - Left enlarged virtual joystick (`joyPointerId`): smooth linear analog speed from deadzone (0.08) to 1.0.
 *  - Right look pad (`lookPointerId`): smooth drag-to-look camera control with ZERO accidental attacks.
 *  - Right 2×2 action cluster (NO crouch, NO jump):
 *      • Row 1: Sprint Toggle (tap to toggle walk/sprint), Flashlight
 *      • Row 2: Attack, Interact (auto-morphs into crimson QTE Escape tap+hold)
 *  - Corner Pause button (replaces Esc) + direct QTE ring tap/hold support.
 */
export function createMobileControls({
  rootEl,
  lookZoneEl,
  joyZoneEl,
  joyBaseEl,
  joyKnobEl,
  btnSprint,
  btnInteract,
  btnFlashlight,
  btnAttack,
  btnPause,
  qteCardEl,
  controller,
  audio,
  onInteract,
  onAttack,
  onToggleFlashlight,
  onPause
}) {
  const JOY_DEADZONE = 0.08;

  let active = false;
  let joyPointerId = null;
  let joyOrigin = { x: 0, y: 0 };
  let joyMaxRadius = 56;
  let joyAxis = { x: 0, y: 0, mag: 0 };
  let sprintToggled = false;

  let lookPointerId = null;
  let lookLast = { x: 0, y: 0 };

  let qteHoldPointers = new Set();
  let lastHudQte = false;

  const stats = {
    joyActive: false,
    lookActive: false,
    sprintActive: false,
    lookDeltas: 0,
    interactTaps: 0,
    attackTaps: 0,
    flashlightTaps: 0,
    sprintTaps: 0,
    qteTaps: 0
  };

  function syncSprintVisual() {
    if (btnSprint) {
      btnSprint.classList.toggle('is-on', sprintToggled);
      btnSprint.setAttribute('aria-pressed', String(sprintToggled));
      const subEl = btnSprint.querySelector('.m-btn-sub');
      if (subEl) subEl.textContent = sprintToggled ? '跑步中' : '走路';
    }
    if (joyBaseEl) {
      joyBaseEl.classList.toggle('is-sprinting', sprintToggled && joyAxis.mag > 0);
    }
  }

  function updateJoyVisual(dx, dy) {
    if (joyKnobEl) {
      joyKnobEl.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    }
    if (joyBaseEl) {
      joyBaseEl.classList.toggle('is-active', joyPointerId !== null);
      joyBaseEl.classList.toggle('is-sprinting', sprintToggled && joyAxis.mag > 0);
    }
  }

  function pushMoveToController() {
    const effectiveSprint = sprintToggled && joyAxis.mag > 0;
    stats.sprintActive = effectiveSprint;
    controller.setTouchMove?.(joyAxis.y, joyAxis.x, effectiveSprint);
  }

  function resetJoystick() {
    joyPointerId = null;
    joyAxis.x = 0;
    joyAxis.y = 0;
    joyAxis.mag = 0;
    stats.joyActive = false;
    stats.sprintActive = false;
    controller.setTouchMove?.(0, 0, false);
    updateJoyVisual(0, 0);
  }

  function resetLook() {
    lookPointerId = null;
    stats.lookActive = false;
  }

  function releaseQteHold(pointerId = null) {
    if (pointerId === null) {
      qteHoldPointers.clear();
    } else {
      qteHoldPointers.delete(pointerId);
    }
    if (qteHoldPointers.size === 0) {
      controller.keys.delete('KeyE');
    }
  }

  function resetAllInputs() {
    resetJoystick();
    resetLook();
    releaseQteHold(null);
  }

  function measureJoyGeometry() {
    const rect = joyBaseEl.getBoundingClientRect();
    const knobW = joyKnobEl?.getBoundingClientRect().width || 52;
    // Dynamic radius scales cleanly between phone (~52px) and iPad (~62px)
    joyMaxRadius = Math.max(42, (rect.width - knobW) * 0.5 + 8);
    return {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5
    };
  }

  function applyJoyPointer(clientX, clientY) {
    const rawDx = clientX - joyOrigin.x;
    const rawDy = clientY - joyOrigin.y;
    const dist = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(joyMaxRadius, dist);
    const angle = Math.atan2(rawDy, rawDx);
    const visX = Math.cos(angle) * clampedDist;
    const visY = Math.sin(angle) * clampedDist;
    const rawMag = clampedDist / joyMaxRadius;

    if (rawMag < JOY_DEADZONE) {
      joyAxis.x = 0;
      joyAxis.y = 0;
      joyAxis.mag = 0;
    } else {
      // Pure smooth linear analog ramp from deadzone (0.08) -> full throw (1.0)
      const smoothMag = (rawMag - JOY_DEADZONE) / (1 - JOY_DEADZONE);
      joyAxis.x = Math.cos(angle) * smoothMag; // +right, -left
      joyAxis.y = -Math.sin(angle) * smoothMag; // +forward (up on screen), -backward
      joyAxis.mag = smoothMag;
    }
    pushMoveToController();
    updateJoyVisual(visX, visY);
  }

  // --- 1. Left Enlarged Virtual Joystick (strictly tracked by joyPointerId) ---
  joyZoneEl?.addEventListener('pointerdown', (e) => {
    if (!active) return;
    e.preventDefault();
    e.stopPropagation();
    audio?.unlockSync?.();
    if (joyPointerId !== null) return;
    joyPointerId = e.pointerId;
    stats.joyActive = true;
    joyOrigin = measureJoyGeometry();
    try { joyZoneEl.setPointerCapture?.(e.pointerId); } catch {}
    applyJoyPointer(e.clientX, e.clientY);
  }, { passive: false });

  joyZoneEl?.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPointerId) return;
    e.preventDefault();
    e.stopPropagation();
    applyJoyPointer(e.clientX, e.clientY);
  }, { passive: false });

  const endJoy = (e) => {
    if (e.pointerId !== joyPointerId) return;
    e.preventDefault();
    try { joyZoneEl.releasePointerCapture?.(e.pointerId); } catch {}
    resetJoystick();
  };
  joyZoneEl?.addEventListener('pointerup', endJoy, { passive: false });
  joyZoneEl?.addEventListener('pointercancel', endJoy, { passive: false });
  joyZoneEl?.addEventListener('lostpointercapture', endJoy);

  // --- 2. Right / Open-Area Camera Drag-to-Look (strictly tracked by lookPointerId) ---
  lookZoneEl?.addEventListener('pointerdown', (e) => {
    if (!active) return;
    e.preventDefault();
    audio?.unlockSync?.();
    if (lookPointerId !== null || e.pointerId === joyPointerId) return;
    lookPointerId = e.pointerId;
    stats.lookActive = true;
    lookLast.x = e.clientX;
    lookLast.y = e.clientY;
    try { lookZoneEl.setPointerCapture?.(e.pointerId); } catch {}
  }, { passive: false });

  lookZoneEl?.addEventListener('pointermove', (e) => {
    if (!active || e.pointerId !== lookPointerId) return;
    e.preventDefault();
    const dx = e.clientX - lookLast.x;
    const dy = e.clientY - lookLast.y;
    lookLast.x = e.clientX;
    lookLast.y = e.clientY;
    if (dx || dy) {
      stats.lookDeltas++;
      controller.look(dx * 2.15, dy * 1.95);
    }
  }, { passive: false });

  const endLook = (e) => {
    if (e.pointerId !== lookPointerId) return;
    try { lookZoneEl.releasePointerCapture?.(e.pointerId); } catch {}
    resetLook();
  };
  lookZoneEl?.addEventListener('pointerup', endLook);
  lookZoneEl?.addEventListener('pointercancel', endLook);
  lookZoneEl?.addEventListener('lostpointercapture', endLook);

  // --- 3. Right Button #0 (2×2 Top-Left): Sprint Toggle (Tap to toggle walk / sprint!) ---
  btnSprint?.addEventListener('pointerdown', (e) => {
    if (!active || btnSprint.disabled) return;
    e.preventDefault();
    e.stopPropagation();
    audio?.unlockSync?.();
    stats.sprintTaps++;
    sprintToggled = !sprintToggled;
    btnSprint.classList.add('is-pressed');
    syncSprintVisual();
    pushMoveToController();
  }, { passive: false });
  const endSprintBtn = () => btnSprint?.classList.remove('is-pressed');
  btnSprint?.addEventListener('pointerup', endSprintBtn);
  btnSprint?.addEventListener('pointercancel', endSprintBtn);

  // --- 4. Right Button #1 (2×2 Bottom-Right): Interact / QTE Escape ---
  const triggerInteractDown = (e, fromQteCard = false) => {
    if (!active) return;
    e.preventDefault();
    e.stopPropagation();
    audio?.unlockSync?.();

    if (controller.activeQte) {
      stats.qteTaps++;
      qteHoldPointers.add(e.pointerId);
      controller.keys.add('KeyE');
      onInteract?.();
      const targetEl = fromQteCard ? qteCardEl : btnInteract;
      targetEl?.classList.add('is-pressed');
      return;
    }

    if (!fromQteCard) {
      stats.interactTaps++;
      btnInteract?.classList.add('is-pressed');
      onInteract?.();
    }
  };

  const triggerInteractUp = (e, fromQteCard = false) => {
    releaseQteHold(e.pointerId);
    const targetEl = fromQteCard ? qteCardEl : btnInteract;
    targetEl?.classList.remove('is-pressed');
  };

  btnInteract?.addEventListener('pointerdown', (e) => triggerInteractDown(e, false), { passive: false });
  btnInteract?.addEventListener('pointerup', (e) => triggerInteractUp(e, false));
  btnInteract?.addEventListener('pointercancel', (e) => triggerInteractUp(e, false));

  qteCardEl?.addEventListener('pointerdown', (e) => triggerInteractDown(e, true), { passive: false });
  qteCardEl?.addEventListener('pointerup', (e) => triggerInteractUp(e, true));
  qteCardEl?.addEventListener('pointercancel', (e) => triggerInteractUp(e, true));

  // --- 5. Right Button #2 (2×2 Top-Right): Flashlight ---
  btnFlashlight?.addEventListener('pointerdown', (e) => {
    if (!active || btnFlashlight.disabled) return;
    e.preventDefault();
    e.stopPropagation();
    audio?.unlockSync?.();
    stats.flashlightTaps++;
    btnFlashlight.classList.add('is-pressed');
    onToggleFlashlight?.();
  }, { passive: false });
  const endFlash = () => btnFlashlight?.classList.remove('is-pressed');
  btnFlashlight?.addEventListener('pointerup', endFlash);
  btnFlashlight?.addEventListener('pointercancel', endFlash);

  // --- 6. Right Button #3 (2×2 Bottom-Left): Crowbar Attack ---
  btnAttack?.addEventListener('pointerdown', (e) => {
    if (!active || btnAttack.disabled) return;
    e.preventDefault();
    e.stopPropagation();
    audio?.unlockSync?.();
    stats.attackTaps++;
    btnAttack.classList.add('is-pressed');
    onAttack?.();
  }, { passive: false });
  const endAttack = () => btnAttack?.classList.remove('is-pressed');
  btnAttack?.addEventListener('pointerup', endAttack);
  btnAttack?.addEventListener('pointercancel', endAttack);

  // --- 7. Top-Right Corner Pause Button ---
  btnPause?.addEventListener('pointerdown', (e) => {
    if (!active) return;
    e.preventDefault();
    e.stopPropagation();
    audio?.unlockSync?.();
    resetAllInputs();
    onPause?.();
  }, { passive: false });

  function setVisible(visible) {
    const next = Boolean(visible);
    if (!next && active) {
      resetAllInputs();
    }
    active = next;
    if (rootEl) rootEl.hidden = !next;
  }

  function syncHud(hud) {
    if (!active || !hud) return;

    const inQte = Boolean(hud.qte?.active);
    if (lastHudQte && !inQte) {
      releaseQteHold(null);
    }
    lastHudQte = inQte;

    if (btnSprint) {
      btnSprint.disabled = inQte;
      syncSprintVisual();
    }

    if (btnInteract) {
      btnInteract.classList.toggle('is-qte', inQte);
      btnInteract.classList.toggle('is-highlight', !inQte && Boolean(hud.hasInteractable));
      const labelEl = btnInteract.querySelector('.m-btn-label');
      const subEl = btnInteract.querySelector('.m-btn-sub');
      if (inQte) {
        if (labelEl) labelEl.textContent = '掙脫';
        if (subEl) subEl.textContent = '連按／長按';
      } else {
        if (labelEl) labelEl.textContent = '互動';
        if (subEl) subEl.textContent = hud.hasInteractable ? '可互動' : '';
      }
    }

    if (btnFlashlight) {
      const hasTorch = Boolean(controller.hasFlashlight);
      const torchOn = hasTorch && Boolean(controller.lightingRig?.flashlight?.isEnabled?.());
      btnFlashlight.disabled = !hasTorch || inQte;
      btnFlashlight.classList.toggle('is-locked', !hasTorch);
      btnFlashlight.classList.toggle('is-on', torchOn);
      const subEl = btnFlashlight.querySelector('.m-btn-sub');
      if (subEl) subEl.textContent = hasTorch ? (torchOn ? '開' : '關') : '未取得';
    }

    if (btnAttack) {
      const hasBar = Boolean(controller.hasCrowbar);
      btnAttack.disabled = !hasBar || inQte;
      btnAttack.classList.toggle('is-locked', !hasBar);
      const subEl = btnAttack.querySelector('.m-btn-sub');
      if (subEl) subEl.textContent = hasBar ? '揮擊' : '未取得';
    }
  }

  syncSprintVisual();

  return {
    setVisible,
    syncHud,
    resetAllInputs,
    isSprintToggled: () => sprintToggled,
    setSprintToggled: (val) => {
      sprintToggled = Boolean(val);
      syncSprintVisual();
      pushMoveToController();
    },
    getStats: () => ({ ...stats, sprintToggled, joyMaxRadius, joyAxis: { ...joyAxis } })
  };
}
