// SPDX-License-Identifier: GPL-2.0-only

import { hexToHsv, hsvToHex } from '../core/color-codec.js';

/**
 * Hardware FX panel with capability-driven modes, HTML5 canvas color wheel, and Try your luck.
 */
export function initHardwarePanel({
  noticeEl,
  controlsEl,
  modeSelect,
  speedSlider,
  speedVal,
  brightSlider,
  brightVal,
  wheelCanvas,
  colorPicker,
  swatchesEl,
  randomBtn,
  onHardwareChange,
  onLog
}) {
  let colorHex = 'multi';
  let wheelDragging = false;
  let currentModes = [];
  const offLabelPattern = /\boff\b/i;

  function drawWheel() {
    if (!wheelCanvas) return;
    const ctx = wheelCanvas.getContext('2d');
    const w = wheelCanvas.width;
    const h = wheelCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const radius = w / 2 - 2;

    ctx.clearRect(0, 0, w, h);
    for (let angle = 0; angle < 360; angle += 1) {
      const start = (angle - 1) * Math.PI / 180;
      const end = (angle + 1) * Math.PI / 180;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(1, `hsl(${angle}, 100%, 50%)`);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, start, end);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    }

    if (colorHex && colorHex !== 'multi') {
      const { h: hByte, s: sByte } = hexToHsv(colorHex);
      const angle = (hByte / 255) * Math.PI * 2;
      const dist = (sByte / 255) * radius;
      const ix = cx + Math.cos(angle) * dist;
      const iy = cy + Math.sin(angle) * dist;

      ctx.beginPath();
      ctx.arc(ix, iy, 6, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(ix, iy, 7, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  function highlightSwatches() {
    swatchesEl.querySelectorAll('.swatch').forEach(btn => {
      btn.classList.toggle('active-swatch', btn.dataset.color.toLowerCase() === colorHex.toLowerCase());
    });
  }

  function getState() {
    const modeId = Number(modeSelect.value || 0);
    const modeObj = currentModes.find(m => String(m.id) === String(modeId));
    return {
      modeId,
      modeLabel: modeObj?.label || '',
      speed: Number(speedSlider.value),
      brightness: Number(brightSlider.value),
      colorMode: colorHex === 'multi' ? 0 : 1,
      colorHex
    };
  }

  function emitChange() {
    onHardwareChange(getState());
  }

  function pickLitDefaultMode(modes) {
    return modes.find(m => /static/i.test(m.label))
      || modes.find(m => !offLabelPattern.test(m.label))
      || modes[0];
  }

  function ensureLitModeForColor() {
    const selected = currentModes.find(m => String(m.id) === modeSelect.value);
    if (selected && offLabelPattern.test(selected.label)) {
      const lit = pickLitDefaultMode(currentModes);
      if (lit) modeSelect.value = String(lit.id);
    }
  }

  function setModesForDriver(driver, preferredModeId = null) {
    const modes = driver?.capabilities?.hardwareModes || [];
    currentModes = modes;
    const supported = modes.length > 0;
    noticeEl.style.display = supported ? 'none' : 'block';
    controlsEl.style.display = supported ? 'flex' : 'none';
    if (!supported) {
      noticeEl.textContent = `${driver?.name || 'Selected device'} uses direct Software sync / Custom preset only and does not expose onboard Hardware FX.`;
      return;
    }

    const prev = modeSelect.value;
    modeSelect.innerHTML = '';
    for (const m of modes) {
      const opt = document.createElement('option');
      opt.value = String(m.id);
      opt.textContent = `${m.id} — ${m.label}`;
      modeSelect.appendChild(opt);
    }
    if (modes.some(m => String(m.id) === prev)) {
      modeSelect.value = prev;
    } else if (preferredModeId !== null && preferredModeId !== undefined && modes.some(m => String(m.id) === String(preferredModeId))) {
      modeSelect.value = String(preferredModeId);
    } else {
      const def = pickLitDefaultMode(modes);
      if (def) modeSelect.value = String(def.id);
    }
  }

  function restoreState({ modeId, speed, brightness, hwColor } = {}) {
    if (speed !== undefined && speed !== null && speedSlider && speedVal) {
      speedSlider.value = String(speed);
      speedVal.textContent = String(speed);
    }
    if (brightness !== undefined && brightness !== null && brightSlider && brightVal) {
      brightSlider.value = String(brightness);
      brightVal.textContent = String(brightness);
    }
    if (hwColor) {
      colorHex = hwColor;
      if (colorHex !== 'multi' && colorPicker) colorPicker.value = colorHex;
      highlightSwatches();
      drawWheel();
    }
    if (modeId !== undefined && modeId !== null && currentModes.some(m => String(m.id) === String(modeId))) {
      modeSelect.value = String(modeId);
    }
  }

  function pickFromWheel(e) {
    const rect = wheelCanvas.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const radius = rect.width / 2 - 2;
    const dx = e.clientX - rect.left - cx;
    const dy = e.clientY - rect.top - cy;
    const dist = Math.min(Math.hypot(dx, dy), radius);
    let angle = Math.atan2(dy, dx);
    if (angle < 0) angle += Math.PI * 2;

    colorHex = hsvToHex(angle / (Math.PI * 2), dist / radius, 1);
    colorPicker.value = colorHex;
    ensureLitModeForColor();
    highlightSwatches();
    drawWheel();
    emitChange();
  }

  wheelCanvas?.addEventListener('pointerdown', (e) => {
    wheelDragging = true;
    wheelCanvas.setPointerCapture(e.pointerId);
    pickFromWheel(e);
  });
  wheelCanvas?.addEventListener('pointermove', (e) => {
    if (wheelDragging) pickFromWheel(e);
  });
  wheelCanvas?.addEventListener('pointerup', () => { wheelDragging = false; });
  wheelCanvas?.addEventListener('pointercancel', () => { wheelDragging = false; });

  colorPicker?.addEventListener('input', () => {
    colorHex = colorPicker.value;
    ensureLitModeForColor();
    highlightSwatches();
    drawWheel();
    emitChange();
  });

  swatchesEl?.addEventListener('click', (e) => {
    const sw = e.target.closest('.swatch');
    if (!sw) return;
    colorHex = sw.dataset.color;
    if (colorHex !== 'multi') colorPicker.value = colorHex;
    ensureLitModeForColor();
    highlightSwatches();
    drawWheel();
    emitChange();
  });

  randomBtn?.addEventListener('click', () => {
    const r = Math.floor(Math.random() * 256);
    const g = Math.floor(Math.random() * 256);
    const b = Math.floor(Math.random() * 256);
    colorHex = '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
    colorPicker.value = colorHex;
    ensureLitModeForColor();
    highlightSwatches();
    drawWheel();
    emitChange();
    onLog(`Try your luck: ${colorHex.toUpperCase()}`);
  });

  modeSelect?.addEventListener('change', emitChange);
  speedSlider?.addEventListener('input', () => {
    speedVal.textContent = speedSlider.value;
    emitChange();
  });
  brightSlider?.addEventListener('input', () => {
    brightVal.textContent = brightSlider.value;
    emitChange();
  });

  function setBrightnessFromPercent(pct) {
    if (!brightSlider || !brightVal) return;
    const level = Math.max(0, Math.min(4, Math.round((Number(pct) / 100) * 4)));
    brightSlider.value = String(level);
    brightVal.textContent = String(level);
    emitChange();
  }

  highlightSwatches();
  drawWheel();

  return { setModesForDriver, restoreState, emitChange, getState, setBrightnessFromPercent };
}
