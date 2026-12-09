// SPDX-License-Identifier: GPL-2.0-only

let sharedWorker = null;
let sharedWorkerFailed = false;
let nextId = 1;
let activeLoopCount = 0;
let keepAliveCtx = null;
let keepAliveOsc = null;
let keepAliveLockRelease = null;
let gestureHooked = false;
const tickListeners = new Map();
const wakeResolvers = new Map();

function syncWebLock() {
  try {
    if (typeof navigator === 'undefined' || !navigator.locks?.request) return;
    if (activeLoopCount > 0 && !keepAliveLockRelease) {
      navigator.locks.request('kaicap-bg-keepalive', () => new Promise((resolve) => {
        keepAliveLockRelease = resolve;
      })).catch(() => {});
    } else if (activeLoopCount <= 0 && keepAliveLockRelease) {
      const release = keepAliveLockRelease;
      keepAliveLockRelease = null;
      release();
    }
  } catch {
    // Ignore in unsupported environments
  }
}

export function getKeepAliveAudioContext() {
  try {
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (typeof Ctx !== 'function') return null;
    if (!keepAliveCtx) {
      keepAliveCtx = new Ctx();
      const gain = keepAliveCtx.createGain();
      // Sub-audible non-zero level (-86 dB) bypasses Chrome's silence detector so minimized tabs aren't throttled
      gain.gain.value = 0.00005;
      keepAliveOsc = keepAliveCtx.createOscillator();
      keepAliveOsc.frequency.value = 20;
      keepAliveOsc.connect(gain);
      gain.connect(keepAliveCtx.destination);
      keepAliveOsc.start();
    }
    return keepAliveCtx;
  } catch {
    return null;
  }
}

export function unlockAudioKeepAlive() {
  try {
    if (activeLoopCount <= 0) return;
    const ctx = getKeepAliveAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  } catch {
    // Ignore in headless/Node environments
  }
}

function ensureGestureUnlockHook() {
  if (gestureHooked || typeof document === 'undefined') return;
  gestureHooked = true;
  const onGesture = () => {
    unlockAudioKeepAlive();
  };
  document.addEventListener('pointerdown', onGesture, { passive: true });
  document.addEventListener('keydown', onGesture, { passive: true });
}

function syncAudioKeepAlive() {
  syncWebLock();
  try {
    if (activeLoopCount > 0) {
      ensureGestureUnlockHook();
      const ctx = getKeepAliveAudioContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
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
    sharedWorker = new Worker(new URL('./bg-worker.js?v=2', import.meta.url));
    sharedWorker.onmessage = (e) => {
      const { type, id } = e.data || {};
      if (type === 'tick') {
        tickListeners.get(id)?.();
      } else if (type === 'wake') {
        const fn = wakeResolvers.get(id);
        if (fn) {
          wakeResolvers.delete(id);
          fn();
        }
      }
    };
    sharedWorker.onerror = () => {
      sharedWorkerFailed = true;
      for (const fn of wakeResolvers.values()) fn();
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
 * Cancellable timeout that delegates to the Web Worker while document.hidden is true so
 * background timeouts (e.g. HID readInputReport) are never clamped to 1000ms by Chrome.
 */
export function backgroundTimeout(callback, ms) {
  const delay = Math.max(0, Number(ms) || 0);
  const isHidden = typeof document !== 'undefined' && Boolean(document.hidden);
  const w = isHidden ? getSharedWorker() : null;
  if (!w) {
    const timer = setTimeout(callback, delay);
    return () => clearTimeout(timer);
  }
  const id = nextId++;
  wakeResolvers.set(id, callback);
  w.postMessage({ cmd: 'sleep', id, ms: delay });
  return () => {
    wakeResolvers.delete(id);
  };
}

/**
 * Delay that delegates to the dedicated Web Worker while document.hidden is true so
 * per-packet USB gaps are not clamped by Chrome's hidden-tab main-thread timer throttling.
 */
export function backgroundSleep(ms) {
  if (!(ms > 0)) return Promise.resolve();
  return new Promise((resolve) => {
    backgroundTimeout(resolve, ms);
  });
}

/**
 * Adaptive frame loop that uses requestAnimationFrame when display VSync is active and
 * seamlessly hands off to the shared Web Worker whenever rAF stalls (tab switch, minimize,
 * occluded window, or monitor/screen turned off).
 */
export function createBackgroundLoop(onTick, bgIntervalMs = 16) {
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
