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
  let colorHex = '#3b82f6';
  let wheelDragging = false;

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

  function emitChange() {
    onHardwareChange({
      modeId: Number(modeSelect.value || 0),
      speed: Number(speedSlider.value),
      brightness: Number(brightSlider.value),
      colorMode: colorHex === 'multi' ? 0 : 1,
      colorHex
    });
  }

  function setModesForDriver(driver) {
    const modes = driver?.capabilities?.hardwareModes || [];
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
    if (modes.some(m => String(m.id) === prev)) modeSelect.value = prev;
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
    highlightSwatches();
    drawWheel();
    emitChange();
  });

  swatchesEl?.addEventListener('click', (e) => {
    const sw = e.target.closest('.swatch');
    if (!sw) return;
    colorHex = sw.dataset.color;
    if (colorHex !== 'multi') colorPicker.value = colorHex;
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

  highlightSwatches();
  drawWheel();

  return { setModesForDriver, emitChange };
}
