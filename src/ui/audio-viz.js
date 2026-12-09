// SPDX-License-Identifier: GPL-2.0-only

import { clampByte, hslToRgb } from '../core/color-codec.js';
import { createBackgroundLoop } from '../core/bg-ticker.js';
import { hashId } from '../effects/engine.js';

const MODE_META = {
  rainbow: { id: 'live-mic', log: 'Rainbow EQ' },
  theme: { id: 'live-mic-theme', log: 'Theme Pulse' },
  party: { id: 'live-audio-party', log: 'Audio Party' },
  sine: { id: 'live-audio-sine', log: 'Audio Sine' },
  star: { id: 'live-audio-star', log: 'Audio Star' },
  swirl: { id: 'live-audio-swirl', log: 'Swirl Audio' }
};

/**
 * Pure layout-agnostic audio visualizer frame builder supporting EQ bars, Theme Pulse,
 * Audio Party, Audio Sine, Audio Star, and Swirl Audio across any layout.
 */
export function computeAudioVisualizerColors(freqBins, layout, brightness = 1, optionsOrBase = null) {
  const opts = optionsOrBase && ('mode' in optionsOrBase || 'baseColorsById' in optionsOrBase)
    ? optionsOrBase
    : { mode: optionsOrBase ? 'theme' : 'rainbow', baseColorsById: optionsOrBase, timeSec: 0 };
  const mode = opts.mode || (opts.baseColorsById ? 'theme' : 'rainbow');
  const baseColorsById = opts.baseColorsById || null;
  const timeSec = Number(opts.timeSec || 0);
  const br = Math.max(0, Math.min(1, Number(brightness) || 0));
  const len = freqBins?.length || 1;
  const binSpan = Math.min(len, 24);
  const out = {};

  let totalEnergy = 0;
  for (let i = 0; i < binSpan; i++) totalEnergy += Number(freqBins?.[i] || 0);
  const avgEnergy = totalEnergy / (binSpan * 255);
  const lowEnergy = ((Number(freqBins?.[0] || 0) + Number(freqBins?.[1] || 0) + Number(freqBins?.[2] || 0)) / 3) / 255;

  for (const node of layout.nodes) {
    const binIdx = Math.min(binSpan - 1, Math.max(0, Math.floor(node.nx * binSpan)));
    const val = Number(freqBins?.[binIdx] || 0);

    if (mode === 'party') {
      if (avgEnergy <= 0.08) {
        out[node.id] = { r: 0, g: 0, b: 0 };
      } else {
        const h = hashId(node.id);
        const burst = Math.max(0, Math.sin(timeSec * 10 + h * 30));
        const scale = Math.min(1, avgEnergy * 1.4) * (0.25 + burst * 0.75) * br;
        const c = hslToRgb((h * 360 + timeSec * 120) % 360, 0.95, 0.52);
        out[node.id] = { r: clampByte(c.r * scale), g: clampByte(c.g * scale), b: clampByte(c.b * scale) };
      }
      continue;
    }

    if (mode === 'sine') {
      const amp = Math.min(0.45, Math.max(0.05, (val / 255) * 0.45));
      const waveY = 0.5 + amp * Math.sin(node.nx * 10 - timeSec * 7);
      const glow = val <= 20 ? 0 : Math.max(0, 1 - Math.abs(node.ny - waveY) / 0.24);
      const c = hslToRgb((180 + node.nx * 140 + timeSec * 50) % 360, 0.95, 0.52);
      const scale = glow * br;
      out[node.id] = { r: clampByte(c.r * scale), g: clampByte(c.g * scale), b: clampByte(c.b * scale) };
      continue;
    }

    if (mode === 'star') {
      const dx = node.nx - 0.5;
      const dy = node.ny - 0.5;
      const d = Math.hypot(dx, dy);
      const radius = 0.1 + lowEnergy * 0.55 + 0.12 * Math.cos(Math.atan2(dy, dx) * 5 + timeSec * 3);
      const glow = lowEnergy <= 0.06 ? 0 : Math.max(0, 1 - Math.abs(d - radius) / 0.22);
      const c = hslToRgb((30 + d * 200 + timeSec * 80) % 360, 0.95, 0.54);
      const scale = glow * br;
      out[node.id] = { r: clampByte(c.r * scale), g: clampByte(c.g * scale), b: clampByte(c.b * scale) };
      continue;
    }

    if (mode === 'swirl') {
      const a = Math.atan2(node.ny - 0.5, node.nx - 0.5);
      const d = Math.hypot(node.nx - 0.5, node.ny - 0.5);
      const spin = timeSec * (140 + avgEnergy * 260);
      const scale = (0.1 + avgEnergy * 0.9) * br;
      const c = hslToRgb((((a * 180) / Math.PI) * 2 + d * 320 - spin) % 360, 0.95, 0.5);
      out[node.id] = { r: clampByte(c.r * scale), g: clampByte(c.g * scale), b: clampByte(c.b * scale) };
      continue;
    }

    const themeBase = baseColorsById?.[node.id];
    if (val <= 36) {
      out[node.id] = themeBase
        ? { r: clampByte(themeBase.r * 0.16 * br), g: clampByte(themeBase.g * 0.16 * br), b: clampByte(themeBase.b * 0.16 * br) }
        : { r: 0, g: 0, b: 0 };
      continue;
    }

    const intensity = val / 255;
    const heightThreshold = (1 - node.ny) - 0.15;
    if (intensity > heightThreshold) {
      const c = themeBase || hslToRgb((binIdx * 15) % 360, 0.95, 0.5);
      const scale = intensity * br;
      out[node.id] = {
        r: clampByte(c.r * scale),
        g: clampByte(c.g * scale),
        b: clampByte(c.b * scale)
      };
    } else {
      out[node.id] = themeBase
        ? { r: clampByte(themeBase.r * 0.16 * br), g: clampByte(themeBase.g * 0.16 * br), b: clampByte(themeBase.b * 0.16 * br) }
        : { r: 0, g: 0, b: 0 };
    }
  }
  return out;
}

/**
 * Microphone audio spectrum visualizer loop using Web Audio API AnalyserNode.
 */
export function initAudioVisualizer({
  toggleBtn,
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
  let audioMode = 'rainbow';
  let bgLoop = null;
  let stream = null;
  let audioCtx = null;
  let analyser = null;
  let lastSend = 0;
  let hwInFlight = false;

  const normalizeMode = (m) => (m === true ? 'theme' : m === false ? 'rainbow' : (MODE_META[m] ? m : 'rainbow'));

  function setButtonUi(running) {
    if (!toggleBtn) return;
    toggleBtn.textContent = running ? 'Mic · On' : 'Mic';
    toggleBtn.className = `btn ${running ? 'btn-primary' : 'btn-secondary'} btn-sm`;
  }

  async function stop(notifyRestore = true) {
    const wasActive = active;
    active = false;
    audioMode = 'rainbow';
    if (bgLoop) {
      bgLoop.stop();
      bgLoop = null;
    }
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
      stream = null;
    }
    if (audioCtx) {
      try {
        await audioCtx.close();
      } catch {
        // Ignore close errors
      }
      audioCtx = null;
    }
    analyser = null;
    setButtonUi(false);
    if (wasActive) onStop?.(notifyRestore);
  }

  function stepFrame(now) {
    if (!active || !analyser) return;

    const bins = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(bins);
    const tSec = now / 1000;
    const baseColors = audioMode === 'theme' ? getBaseColors?.(tSec) : null;
    const colors = computeAudioVisualizerColors(bins, getLayout(), getBrightness(), {
      mode: audioMode,
      baseColorsById: baseColors,
      timeSec: tSec
    });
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

  async function activate(modeOrBool = 'rainbow') {
    const nextMode = normalizeMode(modeOrBool);
    const meta = MODE_META[nextMode];
    if (active) {
      if (audioMode === nextMode) {
        await stop(true);
        onLog('Mic visualizer stopped');
        return;
      }
      audioMode = nextMode;
      await onStart?.(meta.id);
      onLog(`Mic visualizer switched to ${meta.log}`);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      onLog('Mic visualizer unavailable: navigator.mediaDevices.getUserMedia not supported');
      return;
    }
    try {
      const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AudioCtx) {
        onLog('Mic visualizer unavailable: Web Audio API unsupported');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false
          },
          video: false
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      }
      audioCtx = new AudioCtx({ latencyHint: 'interactive' });
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.35;
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);

      active = true;
      audioMode = nextMode;
      lastSend = 0;
      setButtonUi(true);
      await onStart?.(meta.id);
      onLog(`Mic visualizer listening (${meta.log})`);
      bgLoop = createBackgroundLoop(stepFrame, 16);
    } catch (err) {
      await stop(false);
      onLog(`Mic visualizer error: ${err.message}`);
    }
  }

  toggleBtn?.addEventListener('click', () => activate('rainbow'));
  setButtonUi(false);

  return {
    get active() { return active; },
    get mode() { return audioMode; },
    activate,
    stop
  };
}
