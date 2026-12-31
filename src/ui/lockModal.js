/**
 * Phase 2C Dual-Style Padlock Modal Controller:
 *  - uiType === 'keypad' (Car 5, 0817): Dark steel push-button keypad with 4-digit LED readout
 *  - uiType === 'dial'   (Car 6, 0821): Weathered brass 4-wheel rotary combination padlock
 * Strictly guards pointer lock & blocks crowbar attack while open; unlimited retries, zero softlock!
 */
export function createLockModal({ modalEl, audio, onUnlockSuccess, onClose }) {
  let activeLock = null;
  let keypadDigits = [];
  let dialDigits = [0, 0, 0, 0];
  let activeDialIdx = 0;
  let lockedInput = false;

  const cardEl = modalEl.querySelector('#lockCard');
  const titleEl = modalEl.querySelector('#lockTitle');
  const subtitleEl = modalEl.querySelector('#lockSubtitle');
  const feedbackEl = modalEl.querySelector('#lockFeedback');
  const keypadWrap = modalEl.querySelector('#lockKeypadWrap');
  const keypadDisplay = modalEl.querySelector('#lockKeypadDisplay');
  const dialWrap = modalEl.querySelector('#lockDialWrap');
  const dialWheelsEl = modalEl.querySelector('#lockDialWheels');
  const dialSubmitBtn = modalEl.querySelector('#lockDialSubmit');
  const closeBtn = modalEl.querySelector('#lockCloseBtn');

  function setFeedback(text, kind = '') {
    feedbackEl.textContent = text || '';
    feedbackEl.className = `lock-feedback ${kind}`.trim();
  }

  function triggerShake() {
    cardEl.classList.remove('lock-shake');
    void cardEl.offsetWidth;
    cardEl.classList.add('lock-shake');
  }

  function renderKeypadDisplay() {
    const slots = keypadDisplay.querySelectorAll('.kp-slot');
    slots.forEach((slot, idx) => {
      const val = keypadDigits[idx];
      slot.textContent = val !== undefined ? val : '–';
      slot.classList.toggle('filled', val !== undefined);
    });
  }

  function renderDialWheels() {
    const wheels = dialWheelsEl.querySelectorAll('.dial-wheel');
    wheels.forEach((wEl, idx) => {
      const cur = dialDigits[idx];
      const prev = (cur + 9) % 10;
      const next = (cur + 1) % 10;
      wEl.classList.toggle('active-wheel', idx === activeDialIdx);
      wEl.querySelector('.dial-prev').textContent = String(prev);
      wEl.querySelector('.dial-cur').textContent = String(cur);
      wEl.querySelector('.dial-next').textContent = String(next);
    });
  }

  function checkCode(entered) {
    if (!activeLock || lockedInput) return;
    if (entered === String(activeLock.code)) {
      lockedInput = true;
      cardEl.classList.add('lock-unlocked');
      setFeedback('密碼正確！鎖頭彈開，鐵鍊鬆脫……', 'ok');
      audio?.playLockUnlock?.();
      const solvedLock = activeLock;
      setTimeout(() => {
        close({ unlocked: true });
        onUnlockSuccess?.(solvedLock);
      }, 380);
    } else {
      triggerShake();
      audio?.playLockWrong?.();
      setFeedback(activeLock.wrongHint || '密碼錯誤，請再試一次。', 'err');
      if (activeLock.uiType === 'keypad') {
        setTimeout(() => {
          if (!lockedInput && activeLock?.uiType === 'keypad') {
            keypadDigits = [];
            renderKeypadDisplay();
          }
        }, 420);
      }
    }
  }

  function pressKeypadDigit(d) {
    if (!activeLock || activeLock.uiType !== 'keypad' || lockedInput) return;
    if (keypadDigits.length >= (activeLock.digits || 4)) return;
    keypadDigits.push(String(d));
    audio?.playLockClick?.(1.0 + Number(d) * 0.02);
    renderKeypadDisplay();
    setFeedback('');
  }

  function spinDial(idx, delta) {
    if (!activeLock || activeLock.uiType !== 'dial' || lockedInput) return;
    activeDialIdx = idx;
    dialDigits[idx] = (dialDigits[idx] + delta + 10) % 10;
    audio?.playLockClick?.(0.86 + dialDigits[idx] * 0.03);
    renderDialWheels();
    setFeedback('');
  }

  // Bind Keypad buttons
  keypadWrap.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || lockedInput) return;
    const digit = btn.dataset.kp;
    const act = btn.dataset.kpAct;
    if (digit !== undefined) {
      pressKeypadDigit(digit);
    } else if (act === 'clear') {
      keypadDigits = [];
      audio?.playLockClick?.(0.75);
      renderKeypadDisplay();
      setFeedback('');
    } else if (act === 'back') {
      keypadDigits.pop();
      audio?.playLockClick?.(0.82);
      renderKeypadDisplay();
    } else if (act === 'submit') {
      if (keypadDigits.length < (activeLock?.digits || 4)) {
        triggerShake();
        audio?.playLockWrong?.();
        setFeedback('請輸入完整 4 位數字密碼。', 'err');
        return;
      }
      checkCode(keypadDigits.join(''));
    }
  });

  // Bind 4-Wheel Brass Rotary Dial controls (click up/down + mouse wheel spin!)
  dialWheelsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || lockedInput) return;
    const idx = Number(btn.dataset.wheel);
    const dir = Number(btn.dataset.dir);
    if (!Number.isNaN(idx) && !Number.isNaN(dir)) {
      spinDial(idx, dir);
    }
  });

  dialWheelsEl.addEventListener('wheel', (e) => {
    const wEl = e.target.closest('.dial-wheel');
    if (!wEl || lockedInput) return;
    e.preventDefault();
    const idx = Number(wEl.dataset.wheelIdx);
    if (!Number.isNaN(idx)) {
      spinDial(idx, e.deltaY > 0 ? 1 : -1);
    }
  }, { passive: false });

  // Touch swipe support on brass rotary dial drums (drag vertically to spin numbers smoothly!)
  let dialSwipe = null;
  dialWheelsEl.addEventListener('pointerdown', (e) => {
    const drum = e.target.closest('.dial-drum');
    const wEl = drum?.closest('.dial-wheel');
    if (!drum || !wEl || lockedInput) return;
    const idx = Number(wEl.dataset.wheelIdx);
    if (Number.isNaN(idx)) return;
    e.preventDefault();
    dialSwipe = { pointerId: e.pointerId, idx, lastY: e.clientY };
    try { drum.setPointerCapture?.(e.pointerId); } catch {}
  }, { passive: false });

  dialWheelsEl.addEventListener('pointermove', (e) => {
    if (!dialSwipe || e.pointerId !== dialSwipe.pointerId || lockedInput) return;
    e.preventDefault();
    const dy = e.clientY - dialSwipe.lastY;
    if (Math.abs(dy) >= 24) {
      const steps = Math.trunc(dy / 24);
      dialSwipe.lastY += steps * 24;
      spinDial(dialSwipe.idx, -steps);
    }
  }, { passive: false });

  const endDialSwipe = (e) => {
    if (dialSwipe && e.pointerId === dialSwipe.pointerId) {
      dialSwipe = null;
    }
  };
  dialWheelsEl.addEventListener('pointerup', endDialSwipe);
  dialWheelsEl.addEventListener('pointercancel', endDialSwipe);

  dialSubmitBtn.addEventListener('click', () => {
    if (!activeLock || activeLock.uiType !== 'dial' || lockedInput) return;
    checkCode(dialDigits.join(''));
  });

  closeBtn.addEventListener('click', () => close({ unlocked: false }));

  function handleKeyDown(e) {
    if (!activeLock) return false;
    e.preventDefault();
    e.stopPropagation();
    if (lockedInput) return true;

    if (e.code === 'Escape') {
      close({ unlocked: false });
      return true;
    }

    const digitMatch = /^(?:Digit|Numpad)([0-9])$/.exec(e.code);
    if (activeLock.uiType === 'keypad') {
      if (digitMatch) {
        pressKeypadDigit(digitMatch[1]);
      } else if (e.code === 'Backspace') {
        keypadDigits.pop();
        audio?.playLockClick?.(0.82);
        renderKeypadDisplay();
      } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
        if (keypadDigits.length < (activeLock.digits || 4)) {
          triggerShake();
          audio?.playLockWrong?.();
          setFeedback('請輸入完整 4 位數字密碼。', 'err');
        } else {
          checkCode(keypadDigits.join(''));
        }
      }
    } else {
      // Dial keyboard support: Left/Right pick wheel, Up/Down spin, 0-9 set & advance, Enter pull shackle
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        activeDialIdx = (activeDialIdx + 3) % 4;
        renderDialWheels();
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        activeDialIdx = (activeDialIdx + 1) % 4;
        renderDialWheels();
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        spinDial(activeDialIdx, -1);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        spinDial(activeDialIdx, 1);
      } else if (digitMatch) {
        dialDigits[activeDialIdx] = Number(digitMatch[1]);
        audio?.playLockClick?.(0.86 + dialDigits[activeDialIdx] * 0.03);
        activeDialIdx = Math.min(3, activeDialIdx + 1);
        renderDialWheels();
        setFeedback('');
      } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
        checkCode(dialDigits.join(''));
      }
    }
    return true;
  }

  function open(lockCfg) {
    activeLock = lockCfg;
    lockedInput = false;
    keypadDigits = [];
    dialDigits = [0, 0, 0, 0];
    activeDialIdx = 0;

    cardEl.classList.remove('lock-shake', 'lock-unlocked', 'theme-keypad', 'theme-dial');
    cardEl.classList.add(lockCfg.uiType === 'keypad' ? 'theme-keypad' : 'theme-dial');
    titleEl.textContent = lockCfg.title || '密碼鎖';
    subtitleEl.textContent = lockCfg.subtitle || '';
    setFeedback('');

    const isKeypad = lockCfg.uiType === 'keypad';
    keypadWrap.hidden = !isKeypad;
    dialWrap.hidden = isKeypad;
    if (isKeypad) renderKeypadDisplay();
    else renderDialWheels();

    modalEl.hidden = false;
  }

  function close({ unlocked = false } = {}) {
    if (!activeLock) return;
    const prev = activeLock;
    activeLock = null;
    lockedInput = false;
    modalEl.hidden = true;
    onClose?.({ lock: prev, unlocked });
  }

  return {
    open,
    close,
    handleKeyDown,
    isOpen: () => Boolean(activeLock),
    getActiveLockId: () => activeLock?.id || null
  };
}
