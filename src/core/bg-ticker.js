// SPDX-License-Identifier: GPL-2.0-only

let sharedWorker = null;
let sharedWorkerFailed = false;
let nextId = 1;
let activeLoopCount = 0;
let keepAliveCtx = null;
let keepAliveOsc = null;
const tickListeners = new Map();
const wakeResolvers = new Map();

function syncAudioKeepAlive() {
  try {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (typeof Ctx !== 'function') return;
    if (activeLoopCount > 0) {
      if (!keepAliveCtx) {
        keepAliveCtx = new Ctx();
        const gain = keepAliveCtx.createGain();
        gain.gain.value = 0;
        keepAliveOsc = keepAliveCtx.createOscillator();
        keepAliveOsc.frequency.value = 1;
        keepAliveOsc.connect(gain);
        gain.connect(keepAliveCtx.destination);
        keepAliveOsc.start();
      }
      if (keepAliveCtx.state === 'suspended') {
        keepAliveCtx.resume().catch(() => {});
      }
    } else if (keepAliveCtx && keepAliveCtx.state === 'running') {
      keepAliveCtx.suspend().catch(() => {});
    }
  } catch {
    // Ignore in headless/Node environments or restricted autoplay contexts
  }
}

function getSharedWorker() {
  if (sharedWorker || sharedWorkerFailed || typeof Worker !== 'function') return sharedWorker;
  try {
    sharedWorker = new Worker(new URL('./bg-worker.js', import.meta.url));
    sharedWorker.onmessage = (e) => {
      const { type, id } = e.data || {};
      if (type === 'tick') {
        tickListeners.get(id)?.();
      } else if (type === 'wake') {
        const resolve = wakeResolvers.get(id);
        if (resolve) {
          wakeResolvers.delete(id);
          resolve();
        }
      }
    };
    sharedWorker.onerror = () => {
      sharedWorkerFailed = true;
      for (const resolve of wakeResolvers.values()) resolve();
      wakeResolvers.clear();
      sharedWorker = null;
    };
  } catch {
    sharedWorkerFailed = true;
    sharedWorker = null;
  }
  return sharedWorker;
}

/**
 * Delay that delegates to the dedicated Web Worker while document.hidden is true so
 * per-packet USB gaps are not clamped by Chrome's hidden-tab main-thread timer throttling.
 */
export function backgroundSleep(ms) {
  if (!(ms > 0)) return Promise.resolve();
  const isHidden = typeof document !== 'undefined' && Boolean(document.hidden);
  const w = isHidden ? getSharedWorker() : null;
  if (!w) return new Promise(resolve => setTimeout(resolve, ms));
  const id = nextId++;
  return new Promise((resolve) => {
    wakeResolvers.set(id, resolve);
    w.postMessage({ cmd: 'sleep', id, ms });
  });
}

/**
 * Adaptive frame loop that uses requestAnimationFrame when display VSync is active and
 * seamlessly hands off to the shared Web Worker whenever rAF stalls (tab switch, minimize,
 * occluded window, or monitor/screen turned off).
 */
export function createBackgroundLoop(onTick, bgIntervalMs = 33) {
  let stopped = false;
  let rafId = null;
  let fallbackTimer = null;
  let workerId = null;
  let lastRafAt = performance.now();

  const isVisible = () => typeof document === 'undefined' || !document.hidden;
  const staleThresholdMs = Math.max(45, bgIntervalMs * 1.4);

  function stopRaf() {
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
    }
    rafId = null;
  }

  function stopBgTimer() {
    if (workerId !== null && sharedWorker) {
      try {
        sharedWorker.postMessage({ cmd: 'stop', id: workerId });
      } catch {
        // Ignore shutdown errors
      }
      tickListeners.delete(workerId);
      workerId = null;
    }
    if (fallbackTimer !== null) {
      clearInterval(fallbackTimer);
      fallbackTimer = null;
    }
  }

  function bgStep() {
    if (stopped) return;
    const now = performance.now();
    const rafMissing = typeof requestAnimationFrame !== 'function' || !isVisible();
    if (rafMissing || (now - lastRafAt) > staleThresholdMs) {
      onTick(now);
    }
  }

  function startBgTimer() {
    stopBgTimer();
    const w = getSharedWorker();
    if (w) {
      workerId = nextId++;
      tickListeners.set(workerId, bgStep);
      w.postMessage({ cmd: 'start', id: workerId, intervalMs: bgIntervalMs });
      return;
    }
    fallbackTimer = setInterval(bgStep, bgIntervalMs);
  }

  function startRaf() {
    stopRaf();
    if (typeof requestAnimationFrame !== 'function') return;
    const rafStep = (now) => {
      if (stopped) return;
      if (isVisible()) {
        lastRafAt = performance.now();
        onTick(now);
      }
      if (!stopped) {
        rafId = requestAnimationFrame(rafStep);
      }
    };
    rafId = requestAnimationFrame(rafStep);
  }

  activeLoopCount += 1;
  syncAudioKeepAlive();
  startRaf();
  startBgTimer();

  return {
    stop() {
      if (stopped) return;
      stopped = true;
      activeLoopCount = Math.max(0, activeLoopCount - 1);
      syncAudioKeepAlive();
      stopRaf();
      stopBgTimer();
    }
  };
}
