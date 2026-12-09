// SPDX-License-Identifier: GPL-2.0-only

import { createBackgroundLoop } from '../core/bg-ticker.js';
import { sampleCanvasToLayout } from './screen-ambilight.js';

/**
 * Determine playback pipeline kind ('video' | 'gif' | 'image') from file metadata.
 */
export function resolveMediaKind(mimeType = '', fileName = '') {
  const mime = String(mimeType).toLowerCase();
  const name = String(fileName).toLowerCase();
  if (mime.startsWith('video/') || /\.(mp4|webm|mov|m4v|mkv|ogv|avi)$/.test(name)) return 'video';
  if (mime === 'image/gif' || mime === 'image/webp' || /\.(gif|webp)$/.test(name)) return 'gif';
  return 'image';
}

function waitForVideoPlay(videoEl) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      videoEl.removeEventListener('loadeddata', onReady);
      videoEl.removeEventListener('canplay', onReady);
      videoEl.removeEventListener('error', onError);
    };
    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      const code = videoEl.error?.code;
      reject(new Error(code === 4 ? 'Unsupported video format or codec' : 'Video failed to load'));
    };
    const onReady = () => {
      if (settled) return;
      settled = true;
      cleanup();
      Promise.resolve(videoEl.play()).then(resolve, reject);
    };
    videoEl.addEventListener('loadeddata', onReady);
    videoEl.addEventListener('canplay', onReady);
    videoEl.addEventListener('error', onError);
    if (videoEl.readyState >= 2) {
      onReady();
    }
  });
}

/**
 * Browser GIF / Image / Video upload player mapping media frames onto keyboard/mouse LEDs.
 */
export function initMediaPlayer({
  toggleBtn,
  fileInput,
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
  let objectUrl = null;
  let bgLoop = null;
  let videoEl = null;
  let imgEl = null;
  let decoder = null;
  let frames = [];
  let frameIndex = 0;
  let nextFrameAt = 0;
  let canvas = null;
  let ctx2d = null;
  let lastSend = 0;
  let hwInFlight = false;
  const W = 16;
  const H = 8;

  function setButtonUi(running) {
    if (!toggleBtn) return;
    toggleBtn.textContent = running ? 'Media · On' : 'Media';
    toggleBtn.className = `btn ${running ? 'btn-primary' : 'btn-secondary'} btn-sm`;
  }

  function pushSample(now) {
    if (!ctx2d) return;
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

  function stop(notifyRestore = true) {
    const wasActive = active;
    active = false;
    if (bgLoop) {
      bgLoop.stop();
      bgLoop = null;
    }
    if (videoEl) {
      videoEl.pause();
      videoEl.srcObject = null;
      videoEl.src = '';
      videoEl.remove();
      videoEl = null;
    }
    if (imgEl) {
      imgEl = null;
    }
    for (const f of frames) {
      try { f.image?.close?.(); } catch { /* ignore */ }
    }
    frames = [];
    if (decoder) {
      try { decoder.close(); } catch { /* ignore */ }
      decoder = null;
    }
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
    canvas = null;
    ctx2d = null;
    if (fileInput) fileInput.value = '';
    setButtonUi(false);
    if (wasActive) onStop?.(notifyRestore);
  }

  async function loadAnimatedFrames(file) {
    if (typeof globalThis.ImageDecoder !== 'function') return false;
    const mime = file.type || (file.name.toLowerCase().endsWith('.gif') ? 'image/gif' : 'image/webp');
    try {
      const supported = await globalThis.ImageDecoder.isTypeSupported(mime);
      if (!supported) return false;
      const buf = await file.arrayBuffer();
      decoder = new globalThis.ImageDecoder({ data: buf, type: mime });
      await decoder.tracks.ready;
      const track = decoder.tracks.selectedTrack;
      const count = Math.min(240, track?.frameCount || 1);
      if (count <= 1) {
        decoder.close();
        decoder = null;
        return false;
      }
      for (let i = 0; i < count; i++) {
        const res = await decoder.decode({ frameIndex: i });
        const durMs = Math.max(25, Math.round((res.image.duration || 100000) / 1000));
        frames.push({ image: res.image, durationMs: durMs });
      }
      return frames.length > 1;
    } catch {
      return false;
    }
  }

  async function startWithFile(file) {
    if (!file) return;
    stop(false);

    canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    ctx2d = canvas.getContext('2d', { willReadFrequently: true });
    objectUrl = URL.createObjectURL(file);
    const kind = resolveMediaKind(file.type, file.name);

    try {
      active = true;
      lastSend = 0;
      setButtonUi(true);
      await onStart?.('live-media');

      if (kind === 'video') {
        videoEl = document.createElement('video');
        videoEl.muted = true;
        videoEl.loop = true;
        videoEl.playsInline = true;
        videoEl.autoplay = true;
        videoEl.preload = 'auto';
        // Keep inside viewport at tiny size so Chromium does not cull/pause video decoding
        videoEl.style.cssText = 'position:fixed;right:0;bottom:0;width:16px;height:9px;opacity:0.01;pointer-events:none;z-index:-1;';
        document.body.appendChild(videoEl);
        videoEl.src = objectUrl;
        videoEl.load();
        await waitForVideoPlay(videoEl);
        if (!active || !videoEl) return;
        if (videoEl.readyState >= 2) {
          ctx2d.drawImage(videoEl, 0, 0, W, H);
          pushSample(performance.now());
        }
        bgLoop = createBackgroundLoop((now) => {
          if (!active || !videoEl || videoEl.readyState < 2) return;
          if (videoEl.paused && !videoEl.ended) {
            videoEl.play().catch(() => {});
          }
          ctx2d.drawImage(videoEl, 0, 0, W, H);
          pushSample(now);
        }, 33);
        onLog(`Playing video on keyboard: ${file.name}`);
        return;
      }

      if (kind === 'gif' && await loadAnimatedFrames(file)) {
        frameIndex = 0;
        nextFrameAt = performance.now();
        bgLoop = createBackgroundLoop((now) => {
          if (!active || frames.length === 0) return;
          if (now >= nextFrameAt) {
            const f = frames[frameIndex];
            ctx2d.drawImage(f.image, 0, 0, W, H);
            nextFrameAt = now + f.durationMs;
            frameIndex = (frameIndex + 1) % frames.length;
          }
          pushSample(now);
        }, 33);
        onLog(`Playing animated GIF (${frames.length} frames): ${file.name}`);
        return;
      }

      // Static image fallback
      imgEl = new Image();
      imgEl.src = objectUrl;
      await imgEl.decode();
      ctx2d.drawImage(imgEl, 0, 0, W, H);
      pushSample(performance.now());
      onLog(`Applied image colors: ${file.name}`);
    } catch (err) {
      stop(true);
      onLog(`Media load failed: ${err.message}`);
    }
  }

  function trigger() {
    if (active) {
      stop(true);
      onLog('Media player stopped');
      return;
    }
    fileInput?.click();
  }

  toggleBtn?.addEventListener('click', trigger);
  fileInput?.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) startWithFile(file);
  });
  setButtonUi(false);

  return {
    get active() { return active; },
    trigger,
    stop
  };
}
