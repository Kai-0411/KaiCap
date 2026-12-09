// SPDX-License-Identifier: GPL-2.0-only

import { createBackgroundLoop, getKeepAliveAudioContext } from '../core/bg-ticker.js';
import { sampleCanvasToLayout } from './screen-ambilight.js';

/**
 * Determine playback pipeline kind ('video' | 'gif' | 'image') from file metadata.
 */
export function resolveMediaKind(mimeType = '', fileName = '') {
  const mime = String(mimeType).toLowerCase();
  const name = String(fileName).toLowerCase();
  if (mime.startsWith('video/') || mime === 'application/ogg' || /\.(mp4|webm|mov|m4v|mkv|ogv|ogg|3gp|avi)$/.test(name)) {
    return 'video';
  }
  if (
    mime === 'image/gif' ||
    mime === 'image/webp' ||
    mime === 'image/avif' ||
    mime === 'image/apng' ||
    /\.(gif|webp|avif|apng)$/.test(name)
  ) {
    return 'gif';
  }
  return 'image';
}

function inferAnimatedMime(file) {
  if (file.type) return file.type;
  const name = String(file.name || '').toLowerCase();
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.avif')) return 'image/avif';
  if (name.endsWith('.apng')) return 'image/apng';
  return 'image/webp';
}

/**
 * Browser GIF / Image / Video upload player mapping media frames onto keyboard/mouse LEDs.
 */
export function initMediaPlayer({
  toggleBtn,
  fileInput,
  previewBox = null,
  previewStage = null,
  previewName = null,
  changeBtn = null,
  stopBtn = null,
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
  let rvfcHandle = null;
  let trackReader = null;
  let videoAudioSource = null;
  const W = 16;
  const H = 8;

  function setButtonUi(running, fileName = '') {
    if (toggleBtn) {
      toggleBtn.textContent = running ? 'Media · On' : 'Media';
      toggleBtn.className = `btn ${running ? 'btn-primary' : 'btn-secondary'} btn-sm`;
    }
    if (previewBox) {
      previewBox.hidden = !running;
    }
    if (previewName) {
      previewName.textContent = running ? fileName : '';
      previewName.title = running ? fileName : '';
    }
  }

  function clearPreviewStage() {
    if (previewStage) {
      previewStage.innerHTML = '';
    }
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
    if (trackReader) {
      try { trackReader.cancel().catch(() => {}); } catch { /* ignore */ }
      trackReader = null;
    }
    if (videoAudioSource) {
      try { videoAudioSource.disconnect(); } catch { /* ignore */ }
      videoAudioSource = null;
    }
    if (videoEl) {
      const staleVideo = videoEl;
      videoEl = null;
      try {
        if (rvfcHandle !== null && typeof staleVideo.cancelVideoFrameCallback === 'function') {
          staleVideo.cancelVideoFrameCallback(rvfcHandle);
        }
        staleVideo.pause();
        staleVideo.srcObject = null;
        staleVideo.removeAttribute('src');
        staleVideo.load();
        staleVideo.remove();
      } catch { /* ignore */ }
    }
    rvfcHandle = null;
    if (imgEl) {
      imgEl = null;
    }
    clearPreviewStage();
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
    const mime = inferAnimatedMime(file);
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

    active = true;
    lastSend = 0;
    setButtonUi(true, file.name);

    if (kind === 'video') {
      videoEl = document.createElement('video');
      videoEl.muted = true;
      videoEl.defaultMuted = true;
      videoEl.volume = 0;
      videoEl.loop = true;
      videoEl.playsInline = true;
      videoEl.autoplay = true;
      videoEl.preload = 'auto';
      videoEl.setAttribute('muted', '');
      videoEl.setAttribute('playsinline', '');
      videoEl.setAttribute('webkit-playsinline', '');
      if (previewStage) {
        clearPreviewStage();
        previewStage.appendChild(videoEl);
      } else {
        videoEl.style.cssText = 'position:fixed;right:4px;bottom:4px;width:32px;height:18px;opacity:0.01;pointer-events:none;z-index:99999;';
        document.body.appendChild(videoEl);
      }
      videoEl.src = objectUrl;

      // Route video through a 0-gain Web Audio node so Chrome does not classify it as silent
      // and throttle/freeze video decoding when Chrome is minimized.
      try {
        const audioCtx = getKeepAliveAudioContext();
        if (audioCtx) {
          if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
          const srcNode = audioCtx.createMediaElementSource(videoEl);
          const silentGain = audioCtx.createGain();
          silentGain.gain.value = 0;
          srcNode.connect(silentGain);
          silentGain.connect(audioCtx.destination);
          videoEl.muted = false;
          videoEl.removeAttribute('muted');
          videoAudioSource = srcNode;
        }
      } catch {
        // Keep muted fallback if createMediaElementSource is unsupported
      }

      // Start playing video immediately within user gesture turn
      const playPromise = videoEl.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          onLog?.(`Video play note: ${err.message}`);
        });
      }

      const currentVideo = videoEl;
      currentVideo.addEventListener('error', () => {
        if (!active || videoEl !== currentVideo || !currentVideo.error) return;
        const code = currentVideo.error.code;
        if (previewName) {
          previewName.textContent = `Unsupported codec (${file.name})`;
        }
        onLog?.(`Video error (code ${code}): Browser cannot decode this codec — try H.264 .mp4 or .webm`);
      });

      try {
        await onStart?.('live-media');
      } catch (err) {
        onLog?.(`Media mode start error: ${err.message}`);
      }

      const drawVideoFrame = (now) => {
        if (!active || !videoEl || !ctx2d) return;
        if (videoEl.paused && !videoEl.ended) {
          videoEl.play().catch(() => {});
        }
        if (videoEl.readyState >= 1 && (videoEl.videoWidth > 0 || videoEl.readyState >= 2)) {
          try {
            ctx2d.drawImage(videoEl, 0, 0, W, H);
            pushSample(now);
          } catch { /* ignore canvas draw during video seek */ }
        }
      };

      if (typeof videoEl.requestVideoFrameCallback === 'function') {
        const onVideoFrame = (now) => {
          if (!active || !videoEl) return;
          drawVideoFrame(now);
          rvfcHandle = videoEl.requestVideoFrameCallback(onVideoFrame);
        };
        rvfcHandle = videoEl.requestVideoFrameCallback(onVideoFrame);
      }

      // Pump decoded VideoFrames via MediaStreamTrackProcessor when available so minimized Chrome
      // continues delivering video frames without waiting on window compositing.
      const startTrackPump = () => {
        if (!active || !videoEl || trackReader) return;
        if (typeof videoEl.captureStream !== 'function' || typeof globalThis.MediaStreamTrackProcessor !== 'function') return;
        try {
          const capStream = videoEl.captureStream();
          const [vTrack] = capStream?.getVideoTracks?.() || [];
          if (!vTrack) return;
          const processor = new globalThis.MediaStreamTrackProcessor({ track: vTrack });
          const reader = processor.readable.getReader();
          trackReader = reader;
          (async () => {
            try {
              while (active && trackReader === reader) {
                const { value: frame, done } = await reader.read();
                if (done || !frame) break;
                try {
                  if (!active || !ctx2d) continue;
                  ctx2d.drawImage(frame, 0, 0, W, H);
                  pushSample(performance.now());
                } finally {
                  frame.close();
                }
              }
            } catch {
              // Stream stopped or unsupported
            }
          })();
        } catch {
          // Ignore if captureStream is unavailable
        }
      };
      if (videoEl.readyState >= 2) startTrackPump();
      else videoEl.addEventListener('loadeddata', startTrackPump, { once: true });

      bgLoop = createBackgroundLoop((now) => {
        drawVideoFrame(now);
      }, 16);

      onLog?.(`Playing video on keyboard: ${file.name}`);
      return;
    }

    try {
      await onStart?.('live-media');

      if (previewStage) {
        clearPreviewStage();
        const thumb = document.createElement('img');
        thumb.alt = file.name;
        thumb.src = objectUrl;
        previewStage.appendChild(thumb);
      }

      if (kind === 'gif' && await loadAnimatedFrames(file)) {
        frameIndex = 0;
        nextFrameAt = performance.now();
        bgLoop = createBackgroundLoop((now) => {
          if (!active || frames.length === 0 || !ctx2d) return;
          if (now >= nextFrameAt) {
            const f = frames[frameIndex];
            ctx2d.drawImage(f.image, 0, 0, W, H);
            nextFrameAt = now + f.durationMs;
            frameIndex = (frameIndex + 1) % frames.length;
          }
          pushSample(now);
        }, 16);
        onLog?.(`Playing animated GIF (${frames.length} frames): ${file.name}`);
        return;
      }

      // Static image fallback
      imgEl = new Image();
      imgEl.src = objectUrl;
      await imgEl.decode();
      bgLoop = createBackgroundLoop((now) => {
        if (!active || !imgEl || !ctx2d) return;
        ctx2d.drawImage(imgEl, 0, 0, W, H);
        pushSample(now);
      }, 50);
      onLog?.(`Applied image colors: ${file.name}`);
    } catch (err) {
      stop(true);
      onLog?.(`Media load failed: ${err.message}`);
    }
  }

  function trigger() {
    if (active) {
      stop(true);
      onLog?.('Media player stopped');
      return;
    }
    fileInput?.click();
  }

  toggleBtn?.addEventListener('click', trigger);
  changeBtn?.addEventListener('click', () => fileInput?.click());
  stopBtn?.addEventListener('click', () => {
    if (active) {
      stop(true);
      onLog?.('Media player stopped');
    }
  });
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
