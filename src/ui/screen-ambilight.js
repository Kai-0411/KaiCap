// SPDX-License-Identifier: GPL-2.0-only

import { clampByte } from '../core/color-codec.js';
import { createBackgroundLoop } from '../core/bg-ticker.js';

function applyVibrance(r, g, b, saturation = 1, gamma = 1) {
  let nr = r / 255;
  let ng = g / 255;
  let nb = b / 255;
  if (gamma !== 1 && (nr > 0 || ng > 0 || nb > 0)) {
    nr = Math.pow(nr, gamma);
    ng = Math.pow(ng, gamma);
    nb = Math.pow(nb, gamma);
  }
  if (saturation !== 1) {
    const luma = 0.299 * nr + 0.587 * ng + 0.114 * nb;
    nr = luma + (nr - luma) * saturation;
    ng = luma + (ng - luma) * saturation;
    nb = luma + (nb - luma) * saturation;
  }
  return [
    clampByte(nr * 255),
    clampByte(ng * 255),
    clampByte(nb * 255)
  ];
}

/**
 * Sample downscaled screen RGBA pixel buffer into layout node colors (ambient screen sync).
 */
export function sampleCanvasToLayout(rgba, width, height, layout, brightness = 1, options = null) {
  const br = Math.max(0, Math.min(1, Number(brightness) || 0));
  const sat = options?.saturation ?? 1;
  const gamma = options?.gamma ?? 1;
  const out = {};
  const w = Math.max(1, width);
  const h = Math.max(1, height);

  for (const node of layout.nodes) {
    const px = Math.min(w - 1, Math.max(0, Math.round(node.nx * (w - 1))));
    const py = Math.min(h - 1, Math.max(0, Math.round(node.ny * (h - 1))));
    const idx = (py * w + px) * 4;
    let r = rgba?.[idx] || 0;
    let g = rgba?.[idx + 1] || 0;
    let b = rgba?.[idx + 2] || 0;
    if (sat !== 1 || gamma !== 1) {
      [r, g, b] = applyVibrance(r, g, b, sat, gamma);
    }
    out[node.id] = {
      r: clampByte(r * br),
      g: clampByte(g * br),
      b: clampByte(b * br)
    };
  }
  return out;
}

/**
 * Browser getDisplayMedia screen ambilight controller with automatic stop cleanup.
 */
export function initScreenAmbilight({
  toggleBtn,
  getLayout,
  getBrightness,
  getSyncIntervalMs,
  onStart,
  onStop,
  onFrame,
  onPushHardware,
  onLog
}) {
  let active = false;
  let bgLoop = null;
  let reader = null;
  let stream = null;
  let videoEl = null;
  let canvas = null;
  let ctx2d = null;
  let lastSend = 0;
  let hwInFlight = false;
  const W = 16;
  const H = 8;

  function setButtonUi(running) {
    if (!toggleBtn) return;
    toggleBtn.textContent = running ? 'Screen · On' : 'Screen';
    toggleBtn.className = `btn ${running ? 'btn-primary' : 'btn-secondary'} btn-sm`;
  }

  async function stop(notifyRestore = true) {
    const wasActive = active;
    active = false;
    if (bgLoop) {
      bgLoop.stop();
      bgLoop = null;
    }
    if (reader) {
      try {
        await reader.cancel();
      } catch {
        // Ignore cancel errors
      }
      reader = null;
    }
    if (stream) {
      stream.getTracks().forEach(t => t.stop());
      stream = null;
    }
    if (videoEl) {
      videoEl.srcObject = null;
      videoEl.remove();
      videoEl = null;
    }
    canvas = null;
    ctx2d = null;
    setButtonUi(false);
    if (wasActive) onStop?.(notifyRestore);
  }

  function pushSampledColors(now) {
    const { data } = ctx2d.getImageData(0, 0, W, H);
    const colors = sampleCanvasToLayout(data, W, H, getLayout(), getBrightness(), {
      saturation: 1.55,
      gamma: 0.76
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

  async function pumpTrackFrames(videoTrack) {
    // Prefer MediaStreamTrackProcessor so Chrome/Edge keep delivering desktop VideoFrames
    // continuously even when the Kaicap tab is switched or Chrome is minimized.
    const processor = new globalThis.MediaStreamTrackProcessor({ track: videoTrack });
    reader = processor.readable.getReader();
    let lastSample = 0;
    try {
      while (active) {
        const { value: frame, done } = await reader.read();
        if (done || !frame) break;
        try {
          if (!active || !ctx2d) continue;
          const now = performance.now();
          const minGap = Math.max(33, Math.min(getSyncIntervalMs(), 90));
          if (now - lastSample >= minGap || (typeof document === 'undefined' || !document.hidden)) {
            lastSample = now;
            ctx2d.drawImage(frame, 0, 0, W, H);
            pushSampledColors(now);
          }
        } finally {
          frame.close();
        }
      }
    } catch {
      // Stream cancelled or track ended
    } finally {
      if (active) await stop(true);
    }
  }

  function startVideoLoopFallback() {
    bgLoop = createBackgroundLoop((now) => {
      if (!active || !videoEl || !ctx2d || videoEl.readyState < 2) return;
      ctx2d.drawImage(videoEl, 0, 0, W, H);
      pushSampledColors(now);
    }, 50);
  }

  async function toggle() {
    if (active) {
      await stop(true);
      onLog('Screen ambilight stopped');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getDisplayMedia) {
      onLog('Screen capture unavailable here — open this URL in desktop Chrome or Edge.');
      return;
    }
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const [videoTrack] = stream.getVideoTracks();
      if (!videoTrack) throw new Error('No screen video track selected');

      canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      ctx2d = canvas.getContext('2d', { willReadFrequently: true });

      videoTrack.addEventListener('ended', () => { stop(true); });

      active = true;
      lastSend = 0;
      setButtonUi(true);
      await onStart?.();
      onLog('Screen ambilight active (keeps running if Chrome is minimized)');

      if (typeof globalThis.MediaStreamTrackProcessor === 'function') {
        pumpTrackFrames(videoTrack);
      } else {
        videoEl = document.createElement('video');
        videoEl.muted = true;
        videoEl.playsInline = true;
        videoEl.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:2px;height:2px;opacity:0;pointer-events:none;';
        document.body.appendChild(videoEl);
        videoEl.srcObject = stream;
        await videoEl.play();
        startVideoLoopFallback();
      }
    } catch (err) {
      await stop(false);
      const unsupported = err?.name === 'NotSupportedError' || /not supported/i.test(err?.message || '');
      const denied = err?.name === 'NotAllowedError';
      if (unsupported) {
        onLog('Screen capture blocked in embedded viewer — open Full Screen in desktop Chrome/Edge to use Screen Ambilight.');
      } else if (denied) {
        onLog('Screen share cancelled or permission denied.');
      } else {
        onLog(`Screen ambilight: ${err.message}`);
      }
    }
  }

  toggleBtn?.addEventListener('click', toggle);
  setButtonUi(false);

  return {
    get active() { return active; },
    toggle,
    stop
  };
}
