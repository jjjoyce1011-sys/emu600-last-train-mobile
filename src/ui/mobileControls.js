/**
 * Dedicated Mobile / Tablet Multi-Touch Control Layer for EMU600: LAST TRAIN.
 * Always enabled by default (never relies on User-Agent sniffing so iPadOS desktop-mode UA never hides controls!).
 *
 * Strictly isolates multi-touch pointers by `pointerId`:
 *  - Left joystick (`joyPointerId`): full 360° analog movement, outer ring (>= 78%) auto-sprints.
 *  - Right look pad (`lookPointerId`): smooth drag-to-look camera control with ZERO accidental attacks.
 *  - Right 3 buttons ONLY (no crouch, no jump): Interact/QTE Escape, Flashlight, Attack.
 *  - Corner Pause button (replaces Esc) + direct QTE ring tap/hold support.
 */
export function createMobileControls({
  rootEl,
  lookZoneEl,
  joyZoneEl,
  joyBaseEl,
  joyKnobEl,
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
  const JOY_MAX_RADIUS = 46;
  const JOY_DEADZONE = 0.12;
  const SPRINT_THRESHOLD = 0.78;

  let active = false;
  let joyPointerId = null;
  let joyOrigin = { x: 0, y: 0 };
  let joyAxis = { x: 0, y: 0, sprint: false };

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
    qteTaps: 0
  };

  function updateJoyVisual(dx, dy, sprinting) {
    if (joyKnobEl) {
      joyKnobEl.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
    }
    if (joyBaseEl) {
      joyBaseEl.classList.toggle('is-active', joyPointerId !== null);
      joyBaseEl.classList.toggle('is-sprinting', Boolean(sprinting));
    }
  }

  function resetJoystick() {
    joyPointerId = null;
    joyAxis.x = 0;
    joyAxis.y = 0;
    joyAxis.sprint = false;
    stats.joyActive = false;
    stats.sprintActive = false;
    controller.setTouchMove?.(0, 0, false);
    updateJoyVisual(0, 0, false);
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

  function computeJoyCenter() {
    const rect = joyBaseEl.getBoundingClientRect();
    return {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5
    };
  }

  function applyJoyPointer(clientX, clientY) {
    const rawDx = clientX - joyOrigin.x;
    const rawDy = clientY - joyOrigin.y;
    const dist = Math.hypot(rawDx, rawDy);
    const clampedDist = Math.min(JOY_MAX_RADIUS, dist);
    const angle = Math.atan2(rawDy, rawDx);
    const visX = Math.cos(angle) * clampedDist;
    const visY = Math.sin(angle) * clampedDist;
    const mag = clampedDist / JOY_MAX_RADIUS;

    if (mag < JOY_DEADZONE) {
      joyAxis.x = 0;
      joyAxis.y = 0;
      joyAxis.sprint = false;
    } else {
      const scaled = (mag - JOY_DEADZONE) / (1 - JOY_DEADZONE);
      joyAxis.x = Math.cos(angle) * scaled; // +right, -left
      joyAxis.y = -Math.sin(angle) * scaled; // +forward (up on screen), -backward
      joyAxis.sprint = mag >= SPRINT_THRESHOLD;
    }
    stats.sprintActive = joyAxis.sprint;
    controller.setTouchMove?.(joyAxis.y, joyAxis.x, joyAxis.sprint);
    updateJoyVisual(visX, visY, joyAxis.sprint);
  }

  // --- 1. Left Virtual Joystick (strictly tracked by joyPointerId) ---
  joyZoneEl?.addEventListener('pointerdown', (e) => {
    if (!active) return;
    e.preventDefault();
    e.stopPropagation();
    audio?.unlockSync?.();
    if (joyPointerId !== null) return;
    joyPointerId = e.pointerId;
    stats.joyActive = true;
    joyOrigin = computeJoyCenter();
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
      // Slightly boost touch drag responsiveness relative to desktop mouse pixel deltas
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

  // --- 3. Right Button #1: Interact (auto-morphs into QTE Escape tap+hold during grabs!) ---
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

  // Direct QTE ring card tap/hold support
  qteCardEl?.addEventListener('pointerdown', (e) => triggerInteractDown(e, true), { passive: false });
  qteCardEl?.addEventListener('pointerup', (e) => triggerInteractUp(e, true));
  qteCardEl?.addEventListener('pointercancel', (e) => triggerInteractUp(e, true));

  // --- 4. Right Button #2: Flashlight ---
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

  // --- 5. Right Button #3: Crowbar Attack ---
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

  // --- 6. Top-Right Corner Pause Button (replaces Esc) ---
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

    // 1. Interact / QTE button state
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

    // 2. Flashlight button state
    if (btnFlashlight) {
      const hasTorch = Boolean(controller.hasFlashlight);
      const torchOn = hasTorch && Boolean(controller.lightingRig?.flashlight?.isEnabled?.());
      btnFlashlight.disabled = !hasTorch || inQte;
      btnFlashlight.classList.toggle('is-locked', !hasTorch);
      btnFlashlight.classList.toggle('is-on', torchOn);
      const subEl = btnFlashlight.querySelector('.m-btn-sub');
      if (subEl) subEl.textContent = hasTorch ? (torchOn ? '開' : '關') : '未取得';
    }

    // 3. Crowbar Attack button state
    if (btnAttack) {
      const hasBar = Boolean(controller.hasCrowbar);
      btnAttack.disabled = !hasBar || inQte;
      btnAttack.classList.toggle('is-locked', !hasBar);
      const subEl = btnAttack.querySelector('.m-btn-sub');
      if (subEl) subEl.textContent = hasBar ? '揮擊' : '未取得';
    }
  }

  return {
    setVisible,
    syncHud,
    resetAllInputs,
    getStats: () => ({ ...stats, joyAxis: { ...joyAxis } })
  };
}
