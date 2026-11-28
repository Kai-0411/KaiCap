// SPDX-License-Identifier: GPL-2.0-only

import { clampByte, hslToRgb } from '../core/color-codec.js';
import { hashId } from '../effects/engine.js';
import { createBackgroundLoop } from '../core/bg-ticker.js';

const SPECIAL_KEY_CODES = {
  Escape: 'ESC',
  Backspace: 'BSPC',
  Tab: 'TAB',
  CapsLock: 'CAPS',
  Enter: 'ENTER',
  ShiftLeft: 'LSHIFT',
  ShiftRight: 'RSHIFT',
  ControlLeft: 'LCTRL',
  ControlRight: 'RCTRL',
  AltLeft: 'LALT',
  AltRight: 'RALT',
  MetaLeft: 'LWIN',
  ContextMenu: 'MENU',
  Space: 'SPACE',
  Minus: 'MINUS',
  Equal: 'EQUAL',
  BracketLeft: 'LBRC',
  BracketRight: 'RBRC',
  Backslash: 'BSLS',
  Semicolon: 'SCLN',
  Quote: 'QUOT',
  Comma: 'COMM',
  Period: 'DOT',
  Slash: 'SLSH',
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT'
};

/**
 * Resolve a DOM KeyboardEvent to its canonical layout node (or deterministic fallback coordinates).
 */
export function findNodeByKeyboardEvent(event, layout) {
  const code = String(event?.code || '');
  let targetId = SPECIAL_KEY_CODES[code] || '';
  if (!targetId && code.startsWith('Key')) targetId = code.slice(3).toUpperCase();
  else if (!targetId && code.startsWith('Digit')) targetId = code.slice(5);
  else if (!targetId && /^F\d+$/.test(code)) targetId = code;

  const exact = targetId ? layout.nodes.find(n => n.id === targetId) : null;
  if (exact) return { nx: exact.nx, ny: exact.ny };

  const h = hashId(code || event?.key || 'KEY');
  return { nx: h, ny: ((h * 7.3) % 1) };
}

/**
 * Render active keystroke ripples across any keyboard/mouse layout at timestamp nowMs.
 * When baseColorsById is passed, overlays ripples additively on top of that base preset.
 */
export function computeRippleFrame(ripples, nowMs, layout, brightness = 1, baseColorsById = null) {
  const br = Math.max(0, Math.min(1, Number(brightness) || 0));
  const out = {};
  const live = (ripples || []).filter(r => nowMs - r.createdAt <= 950);

  for (const node of layout.nodes) {
    const base = baseColorsById?.[node.id];
    let rr = base ? base.r : 10;
    let gg = base ? base.g : 14;
    let bb = base ? base.b : 26;

    for (const rip of live) {
      const age = Math.max(0, (nowMs - rip.createdAt) / 1000);
      const radius = age * 1.45;
      const d = Math.hypot((node.nx - rip.nx) * 1.6, node.ny - rip.ny);
      const ring = Math.exp(-Math.pow((d - radius) / 0.16, 2));
      const fade = Math.max(0, 1 - age / 0.95);
      const strength = ring * fade;
      if (strength > 0.02) {
        const c = hslToRgb(rip.hue, 0.95, 0.55);
        rr += c.r * strength;
        gg += c.g * strength;
        bb += c.b * strength;
      }
    }

    out[node.id] = {
      r: clampByte(rr * br),
      g: clampByte(gg * br),
      b: clampByte(bb * br)
    };
  }
  return out;
}

/**
 * Window-focused keyboard typing ripple controller (solo or mixed over base preset).
 */
export function initTypingReactive({
  toggleBtn,
  mixCheckbox,
  getLayout,
  getBrightness,
  getSyncIntervalMs,
  getBaseColors,
  onStart,
  onStop,
  onFrame,
  onPushHardware,
  onLog
}) {
  let active = false;
  let bgLoop = null;
  let ripples = [];
  let lastSend = 0;
  let hwInFlight = false;
  let hueCursor = 180;
  let startNow = performance.now();

  function setButtonUi(running) {
    if (!toggleBtn) return;
    toggleBtn.textContent = running ? 'Typing · On' : 'Typing';
    toggleBtn.className = `btn ${running ? 'btn-primary' : 'btn-secondary'} btn-sm`;
  }

  function handleKeyDown(e) {
    if (!active || e.repeat) return;
    const pos = findNodeByKeyboardEvent(e, getLayout());
    hueCursor = (hueCursor + 37) % 360;
    ripples.push({ nx: pos.nx, ny: pos.ny, hue: hueCursor, createdAt: performance.now() });
    if (ripples.length > 16) ripples.shift();
  }

  function stop(notifyRestore = true) {
    const wasActive = active;
    active = false;
    window.removeEventListener('keydown', handleKeyDown);
    if (bgLoop) {
      bgLoop.stop();
      bgLoop = null;
    }
    ripples = [];
    setButtonUi(false);
    if (wasActive) onStop?.(notifyRestore);
  }

  function stepFrame(now) {
    if (!active) return;

    ripples = ripples.filter(r => now - r.createdAt <= 950);
    const useMix = Boolean(mixCheckbox?.checked);
    const baseColors = useMix ? getBaseColors?.((now - startNow) / 1000) : null;
    const colors = computeRippleFrame(ripples, now, getLayout(), getBrightness(), baseColors);
    onFrame(colors);

    const minIntervalMs = getSyncIntervalMs();
    if (!hwInFlight && now - lastSend >= Math.max(0, minIntervalMs - 4)) {
      lastSend = now;
      hwInFlight = true;
      Promise.resolve(onPushHardware(colors))
        .catch(() => {})
        .finally(() => { hwInFlight = false; });
    }
  }

  async function activate(withMix = null) {
    const mixChanged = withMix !== null && mixCheckbox && mixCheckbox.checked !== Boolean(withMix);
    if (withMix !== null && mixCheckbox) {
      mixCheckbox.checked = Boolean(withMix);
    }
    if (active) {
      if (mixChanged) {
        const id = mixCheckbox?.checked ? 'live-typing-mix' : 'live-typing';
        await onStart?.(id);
        onLog(mixCheckbox?.checked ? 'Typing Mix Layer enabled' : 'Typing Ripples switched to solo');
        return;
      }
      stop(true);
      onLog('Typing ripple FX stopped');
      return;
    }
    active = true;
    startNow = performance.now();
    lastSend = 0;
    setButtonUi(true);
    const id = mixCheckbox?.checked ? 'live-typing-mix' : 'live-typing';
    await onStart?.(id);
    ripples.push({ nx: 0.5, ny: 0.5, hue: hueCursor, createdAt: performance.now() });
    window.addEventListener('keydown', handleKeyDown);
    onLog(mixCheckbox?.checked
      ? 'Typing Mix Layer active (preset underneath + typing ripples)'
      : 'Typing ripple FX active (press keys while tab is focused)');
    bgLoop = createBackgroundLoop(stepFrame, 33);
  }

  toggleBtn?.addEventListener('click', () => activate(null));
  mixCheckbox?.addEventListener('change', () => {
    if (active) {
      const id = mixCheckbox.checked ? 'live-typing-mix' : 'live-typing';
      onStart?.(id);
    }
  });
  setButtonUi(false);

  return {
    get active() { return active; },
    toggle: () => activate(null),
    activate,
    stop
  };
}
