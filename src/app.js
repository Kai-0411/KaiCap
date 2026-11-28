// SPDX-License-Identifier: GPL-2.0-only

import { createDriverRegistry } from './drivers/index.js';
import { DeviceManager } from './core/device-manager.js';
import { TweakStore } from './core/tweaks-store.js';
import { DebugLogger } from './core/debug.js';
import { loadSettings, saveSettings } from './core/storage.js';
import { createBackgroundLoop } from './core/bg-ticker.js';
import { getLayout } from './layouts/index.js';
import { PATTERNS, evaluatePattern } from './effects/index.js';
import { DeviceRenderer } from './ui/device-renderer.js?v=3';
import { initTweaksDrawer } from './ui/tweaks-drawer.js';
import { initSoftwarePanel } from './ui/software-panel.js?v=2';
import { initHardwarePanel } from './ui/hardware-panel.js';
import { initCustomPanel } from './ui/custom-panel.js';
import { initAudioVisualizer } from './ui/audio-viz.js';
import { initScreenAmbilight } from './ui/screen-ambilight.js';
import { initTypingReactive } from './ui/typing-reactive.js';
import { initMediaPlayer } from './ui/media-player.js';
import { initHelpTips } from './ui/help-tips.js';

const settings = loadSettings();
const registry = createDriverRegistry();
const tweakStore = new TweakStore();

const logPanel = document.getElementById('log-panel');
const logger = new DebugLogger(100, (entries) => {
  logPanel.innerHTML = '';
  for (const entry of entries) {
    const div = document.createElement('div');
    div.className = 'log-line';
    div.textContent = `${entry.time} ${entry.message}`;
    logPanel.appendChild(div);
  }
  logPanel.scrollTop = logPanel.scrollHeight;
});

const manager = new DeviceManager({
  registry,
  tweakStore,
  onLog: (msg) => logger.log(msg)
});

// Core state
let selectedDriver = registry.get(settings.driverId) || registry.get('virtual-preview');
let activeLayout = getLayout(settings.layoutId || selectedDriver.defaultLayoutId);
let activePattern = PATTERNS.find(p => p.id === settings.patternId && !p.liveMode) || PATTERNS[0];
let activeLivePresetId = null;
let currentTab = ['software', 'hardware', 'custom'].includes(settings.tab) ? settings.tab : 'software';
let broadenPickerFilter = Boolean(settings.broadenPickerFilter);
let animLoop = null;
let animStartMs = performance.now();
let hwLoopPromise = null;
let hwPendingCfg = null;
let tabSwitchSeq = 0;

function applyHardwareModeSerialized(cfg, { persist = false } = {}) {
  if (persist) {
    saveSettings({
      hwMode: cfg.modeId,
      hwSpeed: cfg.speed,
      hwBright: cfg.brightness,
      hwColor: cfg.colorHex
    });
  }
  if (!manager.connected) return Promise.resolve();
  hwPendingCfg = cfg;
  if (hwLoopPromise) return hwLoopPromise;
  hwLoopPromise = (async () => {
    try {
      while (hwPendingCfg) {
        const next = hwPendingCfg;
        hwPendingCfg = null;
        await manager.setHardwareMode(next);
      }
    } catch (err) {
      logger.log(`Hardware FX error: ${err.message}`);
    } finally {
      hwLoopPromise = null;
    }
  })();
  return hwLoopPromise;
}

async function ensureUserLightSlot() {
  if (!manager.connected || !manager.activeDriver?.capabilities?.supportsUserLightSlot) return;
  const slot = manager.transport?.config?.userLightSlot === 20 ? 20 : 16;
  await applyHardwareModeSerialized({ modeId: slot, brightness: 4, speed: 2, colorMode: 0 });
}

// DOM references
const driverSelect = document.getElementById('driver-select');
const layoutSelect = document.getElementById('layout-select');
const connectBtn = document.getElementById('connect-btn');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const deviceInfoEl = document.getElementById('device-info');
const driverSpecMeta = document.getElementById('driver-spec-meta');
const patternNameEl = document.getElementById('pattern-name');
const brightSlider = document.getElementById('brightness-slider');
const brightVal = document.getElementById('brightness-val');
const syncSpeedSlider = document.getElementById('sync-speed-slider');
const syncSpeedVal = document.getElementById('sync-speed-val');
const syncRateSlider = document.getElementById('sync-rate-slider');
const syncRateVal = document.getElementById('sync-rate-val');
const copyDebugBtn = document.getElementById('copy-debug-btn');
const themeNameLabel = document.getElementById('theme-name-label');

if (settings.brightness) {
  brightSlider.value = String(settings.brightness);
  brightVal.textContent = String(settings.brightness);
}
if (settings.syncSpeed) {
  syncSpeedSlider.value = String(settings.syncSpeed);
  syncSpeedVal.textContent = `${Number(settings.syncSpeed).toFixed(1)}x`;
}
if (settings.syncRateMs) {
  syncRateSlider.value = String(settings.syncRateMs);
  syncRateVal.textContent = `${settings.syncRateMs} ms`;
}

// Theme switcher
function applyTheme(themeId, label) {
  document.documentElement.setAttribute('data-ui-theme', themeId);
  document.querySelectorAll('.theme-swatch').forEach(btn => {
    const active = btn.dataset.theme === themeId;
    btn.setAttribute('aria-checked', active ? 'true' : 'false');
    if (active && label) themeNameLabel.textContent = label;
  });
  saveSettings({ theme: themeId });
}

document.querySelectorAll('.theme-swatch').forEach(btn => {
  btn.addEventListener('click', () => applyTheme(btn.dataset.theme, btn.title));
});
applyTheme(settings.theme || 'default', document.querySelector(`.theme-swatch[data-theme="${settings.theme || 'default'}"]`)?.title || 'Graphite');

// Preview SVG renderer
const previewRenderer = new DeviceRenderer(document.getElementById('preview-frame'), { mode: 'preview' });

// Panels & Live reactive FX
const liveModeVal = document.getElementById('live-mode-val');
let audioViz;
let screenViz;
let typingViz;
let mediaViz;

function stopAllLiveModes(restore = false) {
  audioViz?.stop(restore);
  screenViz?.stop(restore);
  typingViz?.stop(restore);
  mediaViz?.stop(restore);
  activeLivePresetId = null;
  if (liveModeVal) liveModeVal.textContent = 'Off';
}

function anyLiveActive() {
  return Boolean(audioViz?.active || screenViz?.active || typingViz?.active || mediaViz?.active);
}

function makeLiveHooks(label, defaultLiveId) {
  return {
    getLayout: () => activeLayout,
    getBrightness: () => Number(brightSlider.value) / 100,
    getSyncIntervalMs: () => Number(syncRateSlider?.value || 90),
    getBaseColors: (tSec) => evaluatePattern(activePattern, activeLayout, { brightness: 1, timeSec: tSec }),
    onStart: async (overrideId = null) => {
      if (audioViz?.active && label !== 'Mic') await audioViz.stop(false);
      if (screenViz?.active && label !== 'Screen') await screenViz.stop(false);
      if (typingViz?.active && label !== 'Typing') typingViz.stop(false);
      if (mediaViz?.active && label !== 'Media') mediaViz.stop(false);
      stopAnimation();
      activeLivePresetId = overrideId || defaultLiveId;
      const livePat = PATTERNS.find(p => p.id === activeLivePresetId);
      patternNameEl.textContent = (activeLivePresetId === 'live-mic-theme' || activeLivePresetId === 'live-typing-mix')
        ? `${livePat?.name || label} · ${activePattern.name}`
        : (livePat?.name || `${label} Reactive`);
      if (liveModeVal) liveModeVal.textContent = label;
      softwarePanel?.renderPatterns();
      await ensureUserLightSlot();
    },
    onStop: (restore) => {
      if (!anyLiveActive()) {
        activeLivePresetId = null;
        if (liveModeVal) liveModeVal.textContent = 'Off';
        softwarePanel?.renderPatterns();
      }
      if (restore && currentTab === 'software' && !anyLiveActive()) startOrApplySoftwarePattern();
    },
    onFrame: (colors) => {
      if (typeof document === 'undefined' || !document.hidden) {
        previewRenderer.updateColors(colors);
      }
    },
    onPushHardware: (colors) => {
      if (manager.connected && currentTab === 'software') {
        return manager.setLeds(colors, activeLayout);
      }
      return undefined;
    },
    onLog: (msg) => logger.log(msg)
  };
}

audioViz = initAudioVisualizer({ toggleBtn: document.getElementById('audio-viz-btn'), ...makeLiveHooks('Mic', 'live-mic') });
screenViz = initScreenAmbilight({ toggleBtn: document.getElementById('screen-viz-btn'), ...makeLiveHooks('Screen', 'live-screen') });
typingViz = initTypingReactive({
  toggleBtn: document.getElementById('typing-viz-btn'),
  mixCheckbox: document.getElementById('typing-mix-check'),
  ...makeLiveHooks('Typing', 'live-typing')
});
mediaViz = initMediaPlayer({
  toggleBtn: document.getElementById('media-viz-btn'),
  fileInput: document.getElementById('media-file-input'),
  ...makeLiveHooks('Media', 'live-media')
});

const softwarePanel = initSoftwarePanel({
  catStripEl: document.getElementById('cat-strip'),
  countEl: document.getElementById('pattern-count'),
  gridEl: document.getElementById('patterns-grid'),
  searchInputEl: document.getElementById('pattern-search-input'),
  searchClearBtnEl: document.getElementById('pattern-search-clear'),
  getLayout: () => activeLayout,
  getActivePatternId: () => activeLivePresetId || activePattern.id,
  onSelectPattern: (pattern) => {
    const m = pattern.liveMode;
    if (m === 'mic') { audioViz.activate('rainbow'); return; }
    if (m === 'mic-theme') { audioViz.activate('theme'); return; }
    if (m === 'mic-party') { audioViz.activate('party'); return; }
    if (m === 'mic-sine') { audioViz.activate('sine'); return; }
    if (m === 'mic-star') { audioViz.activate('star'); return; }
    if (m === 'mic-swirl') { audioViz.activate('swirl'); return; }
    if (m === 'screen') { screenViz.toggle(); return; }
    if (m === 'typing') { typingViz.activate(false); return; }
    if (m === 'typing-mix') { typingViz.activate(true); return; }
    if (m === 'media') { mediaViz.trigger(); return; }
    stopAllLiveModes(false);
    activePattern = pattern;
    saveSettings({ patternId: pattern.id });
    startOrApplySoftwarePattern();
  }
});

const hardwarePanel = initHardwarePanel({
  noticeEl: document.getElementById('hw-unsupported-notice'),
  controlsEl: document.getElementById('hw-controls'),
  modeSelect: document.getElementById('hw-mode'),
  speedSlider: document.getElementById('hw-speed'),
  speedVal: document.getElementById('hw-speed-val'),
  brightSlider: document.getElementById('hw-bright'),
  brightVal: document.getElementById('hw-bright-val'),
  wheelCanvas: document.getElementById('hw-color-wheel'),
  colorPicker: document.getElementById('hw-color-picker'),
  swatchesEl: document.getElementById('hw-swatches'),
  randomBtn: document.getElementById('hw-random-btn'),
  onHardwareChange: (cfg) => applyHardwareModeSerialized(cfg, { persist: true }),
  onLog: (msg) => logger.log(msg)
});

const customPanel = initCustomPanel({
  stageEl: document.getElementById('custom-stage'),
  zoneChipsEl: document.getElementById('zone-chips'),
  selectCountEl: document.getElementById('custom-select-count'),
  colorPicker: document.getElementById('custom-color-picker'),
  swatchesEl: document.getElementById('custom-swatches'),
  fillBtn: document.getElementById('custom-fill'),
  importSyncBtn: document.getElementById('custom-import'),
  clearBtn: document.getElementById('custom-clear'),
  undoBtn: document.getElementById('custom-undo'),
  brightSlider: document.getElementById('custom-bright-slider'),
  brightVal: document.getElementById('custom-bright-val'),
  autoPushCheck: document.getElementById('custom-autopush'),
  pushBtn: document.getElementById('custom-push'),
  genToggle: document.getElementById('gen-toggle'),
  genArrow: document.getElementById('gen-arrow'),
  genBody: document.getElementById('gen-body'),
  genStyleSelect: document.getElementById('gen-style'),
  genDirSelect: document.getElementById('gen-direction'),
  genBtn: document.getElementById('gen-generate'),
  surpriseBtn: document.getElementById('gen-surprise'),
  rerollBtn: document.getElementById('gen-reroll'),
  profileNameInput: document.getElementById('profile-name'),
  profileSaveBtn: document.getElementById('profile-save'),
  profileExportBtn: document.getElementById('profile-export'),
  profileImportInput: document.getElementById('profile-import'),
  profileListEl: document.getElementById('profile-list'),
  getLayout: () => activeLayout,
  getSyncColors: () => evaluatePattern(activePattern, activeLayout, {
    brightness: Number(brightSlider.value) / 100,
    timeSec: 0
  }),
  onPushColors: async (colorsById) => {
    previewRenderer.updateColors(colorsById);
    if (manager.connected) {
      try {
        await manager.setLeds(colorsById, activeLayout);
      } catch (err) {
        logger.log(`LED sync failed: ${err.message}`);
      }
    }
  },
  onLog: (msg) => logger.log(msg)
});

// Tweaks drawer
const tweaksDrawer = initTweaksDrawer({
  dialog: document.getElementById('tweaks-dialog'),
  openBtn: document.getElementById('tweaks-btn'),
  closeBtn: document.getElementById('tweaks-close-btn'),
  summaryBadge: document.getElementById('tweaks-summary'),
  envStatusEl: document.getElementById('tweaks-env-status'),
  collectionsEl: document.getElementById('tweaks-collections'),
  guardrailsEl: document.getElementById('tweaks-guardrails'),
  inputs: {
    reportType: document.getElementById('tweak-report-type'),
    reportId: document.getElementById('tweak-report-id'),
    packetLength: document.getElementById('tweak-packet-length'),
    packetDelayMs: document.getElementById('tweak-packet-delay'),
    colorOrder: document.getElementById('tweak-color-order'),
    userLightSlot: document.getElementById('tweak-userlight-slot'),
    userLightSlotWrap: document.getElementById('tweak-userlight-wrap'),
    broadenFilter: document.getElementById('tweak-broaden-filter')
  },
  actions: {
    testLedBtn: document.getElementById('tweak-test-led'),
    resetBtn: document.getElementById('tweak-reset'),
    exportBtn: document.getElementById('tweak-export'),
    onApplyTweaks: async (partial) => {
      if (manager.activeDevice) {
        const cfg = manager.applyTweaks(partial);
        logger.log('Applied compatibility tweaks for connected device');
        if (manager.activeDriver?.id === 'mk1300-v2' && currentTab !== 'hardware') {
          try {
            await applyHardwareModeSerialized({ modeId: cfg.userLightSlot, brightness: 4, speed: 2, colorMode: 0 });
            if (currentTab === 'software') startOrApplySoftwarePattern();
            else await manager.setLeds(customPanel.getScaledColors(), activeLayout);
          } catch (err) {
            logger.log(`Re-sync failed: ${err.message}`);
          }
        }
      } else {
        logger.log('Connect a physical device to save per-VID:PID tweaks');
      }
    },
    onToggleBroaden: (checked) => {
      broadenPickerFilter = checked;
      saveSettings({ broadenPickerFilter: checked });
    },
    onTestLed: async () => {
      const testColors = {};
      activeLayout.nodes.forEach((n, idx) => {
        testColors[n.id] = idx % 3 === 0 ? { r: 255, g: 0, b: 0 }
          : idx % 3 === 1 ? { r: 0, g: 255, b: 0 }
            : { r: 0, g: 0, b: 255 };
      });
      previewRenderer.updateColors(testColors);
      await manager.setLeds(testColors, activeLayout);
      logger.log('Sent RGB test frame to active device');
    },
    onResetTweaks: () => {
      manager.resetTweaks();
      logger.log('Reset device tweaks to driver defaults');
    },
    onExportTweaks: () => {
      if (!manager.activeDevice) return null;
      return tweakStore.exportJson(manager.activeDevice.vendorId, manager.activeDevice.productId);
    }
  },
  getState: () => ({
    activeDriver: manager.activeDriver || selectedDriver,
    activeDevice: manager.activeDevice,
    effectiveConfig: manager.transport?.config || selectedDriver.defaultTransport,
    collections: manager.collections,
    broadenPickerFilter
  }),
  onLog: (msg) => logger.log(msg)
});

// Driver & Layout selectors
function populateDriverSelect() {
  driverSelect.innerHTML = '';
  const groups = {
    keyboard: document.createElement('optgroup'),
    mouse: document.createElement('optgroup'),
    virtual: document.createElement('optgroup')
  };
  groups.keyboard.label = 'Keyboards (WebHID)';
  groups.mouse.label = 'Mice (WebHID)';
  groups.virtual.label = 'Offline preview';

  for (const d of registry.list()) {
    const opt = document.createElement('option');
    opt.value = d.id;
    opt.textContent = d.status === 'beta' ? `${d.name} (Beta)` : d.name;
    const bucket = d.status === 'virtual' ? groups.virtual : groups[d.category];
    bucket.appendChild(opt);
  }
  driverSelect.appendChild(groups.keyboard);
  driverSelect.appendChild(groups.mouse);
  driverSelect.appendChild(groups.virtual);
  driverSelect.value = selectedDriver.id;
}

function populateLayoutSelect() {
  layoutSelect.innerHTML = '';
  for (const lid of selectedDriver.layoutIds) {
    const layout = getLayout(lid);
    const opt = document.createElement('option');
    opt.value = layout.id;
    opt.textContent = layout.name;
    layoutSelect.appendChild(opt);
  }
  if (!selectedDriver.layoutIds.includes(activeLayout.id)) {
    activeLayout = getLayout(selectedDriver.defaultLayoutId);
  }
  layoutSelect.value = activeLayout.id;
  driverSpecMeta.textContent = `${activeLayout.nodes.length} ${activeLayout.kind === 'mouse' ? 'zones' : 'keys'}`;
}

function applyActiveLayout() {
  previewRenderer.setLayout(activeLayout);
  customPanel.setLayout(activeLayout);
  hardwarePanel.setModesForDriver(selectedDriver, settings.hwMode);
  softwarePanel.renderPatterns();
  driverSpecMeta.textContent = `${activeLayout.nodes.length} ${activeLayout.kind === 'mouse' ? 'zones' : 'keys'}`;
  startOrApplySoftwarePattern();
}

function stopAnimation() {
  if (animLoop) {
    animLoop.stop();
    animLoop = null;
  }
}

function pushCurrentSoftwareFrame(timeSec = 0) {
  const colors = evaluatePattern(activePattern, activeLayout, {
    brightness: Number(brightSlider.value) / 100,
    timeSec
  });
  previewRenderer.updateColors(colors);
  if (manager.connected && currentTab === 'software') {
    manager.setLeds(colors, activeLayout)
      .then(() => {
        if (!activePattern.animated) logger.log(`Applied: ${activePattern.name}`);
      })
      .catch((err) => logger.log(`LED sync error: ${err.message}`));
  }
}

function startOrApplySoftwarePattern() {
  stopAnimation();
  patternNameEl.textContent = activePattern.name;
  if (activePattern.animated && currentTab === 'software') {
    let prevNow = performance.now();
    let phaseSec = 0;
    let lastSend = 0;
    let hwInFlight = false;
    animLoop = createBackgroundLoop((now) => {
      // Allow up to 2s catch-up so animations preserve real-time speed if OS/Chrome coalesces background ticks
      const dt = Math.min(2.0, Math.max(0, (now - prevNow) / 1000));
      prevNow = now;
      const speed = Number(syncSpeedSlider?.value || 1);
      const minIntervalMs = Number(syncRateSlider?.value || 90);
      phaseSec += dt * speed;

      const colors = evaluatePattern(activePattern, activeLayout, {
        brightness: Number(brightSlider.value) / 100,
        timeSec: phaseSec
      });
      if (typeof document === 'undefined' || !document.hidden) {
        previewRenderer.updateColors(colors);
      }

      if (manager.connected && !hwInFlight && now - lastSend >= Math.max(0, minIntervalMs - 4)) {
        lastSend = now;
        hwInFlight = true;
        manager.setLeds(colors, activeLayout)
          .catch(() => {})
          .finally(() => { hwInFlight = false; });
      }
    }, 33);
  } else {
    pushCurrentSoftwareFrame(0);
  }
}

function updateConnectionUi() {
  const isConn = manager.connected;
  const isVirt = isConn && manager.activeDriver?.status === 'virtual';

  statusDot.className = `dot ${isConn ? 'dot-on' : 'dot-off'}`;
  statusText.textContent = isVirt ? 'Virtual preview' : (isConn ? 'Connected' : 'Offline');

  connectBtn.textContent = isConn ? 'Disconnect' : (selectedDriver.status === 'virtual' ? 'Start virtual preview' : 'Connect device');
  connectBtn.className = `btn ${isConn ? 'btn-secondary' : 'btn-primary'}`;

  if (manager.deviceInfo && !isVirt) {
    const vid = manager.deviceInfo.vendorId.toString(16).padStart(4, '0').toUpperCase();
    const pid = manager.deviceInfo.productId.toString(16).padStart(4, '0').toUpperCase();
    deviceInfoEl.textContent = `${manager.deviceInfo.productName} · VID 0x${vid} PID 0x${pid}`;
  } else {
    deviceInfoEl.textContent = selectedDriver.sourceNote;
  }
  tweaksDrawer.render();
}

async function switchTab(tab, { syncHardware = true } = {}) {
  currentTab = ['software', 'hardware', 'custom'].includes(tab) ? tab : 'software';
  const seq = ++tabSwitchSeq;
  saveSettings({ tab: currentTab });

  document.getElementById('tab-software').classList.toggle('active', currentTab === 'software');
  document.getElementById('tab-hardware').classList.toggle('active', currentTab === 'hardware');
  document.getElementById('tab-custom').classList.toggle('active', currentTab === 'custom');

  document.getElementById('software-panel').classList.toggle('active', currentTab === 'software');
  document.getElementById('hardware-panel').classList.toggle('active', currentTab === 'hardware');
  document.getElementById('custom-panel').classList.toggle('active', currentTab === 'custom');

  if (currentTab === 'software') {
    if (syncHardware) await ensureUserLightSlot();
    if (seq !== tabSwitchSeq || currentTab !== 'software') return;
    if (!anyLiveActive()) startOrApplySoftwarePattern();
  } else {
    stopAllLiveModes(false);
    stopAnimation();
    if (currentTab === 'custom') {
      const scaled = customPanel.getScaledColors();
      previewRenderer.updateColors(scaled);
      if (syncHardware && manager.connected) {
        await ensureUserLightSlot();
        if (seq !== tabSwitchSeq || currentTab !== 'custom') return;
        manager.setLeds(scaled, activeLayout).catch((err) => logger.log(`Custom sync error: ${err.message}`));
      }
    } else if (currentTab === 'hardware' && syncHardware) {
      hardwarePanel.emitChange();
    }
  }
}

// Event wiring
driverSelect.addEventListener('change', async () => {
  if (manager.connected) await manager.disconnect();
  selectedDriver = registry.get(driverSelect.value) || registry.get('virtual-preview');
  saveSettings({ driverId: selectedDriver.id });
  populateLayoutSelect();
  applyActiveLayout();
  updateConnectionUi();
});

layoutSelect.addEventListener('change', () => {
  activeLayout = getLayout(layoutSelect.value);
  saveSettings({ layoutId: activeLayout.id });
  applyActiveLayout();
});

connectBtn.addEventListener('click', async () => {
  if (manager.connected) {
    await manager.disconnect();
    updateConnectionUi();
    return;
  }
  try {
    connectBtn.disabled = true;
    connectBtn.textContent = 'Connecting...';
    await manager.connect(selectedDriver.id, { broaden: broadenPickerFilter });
    if (currentTab === 'software' && !anyLiveActive()) startOrApplySoftwarePattern();
    else if (currentTab === 'custom') {
      await manager.setLeds(customPanel.getScaledColors(), activeLayout);
    } else if (currentTab === 'hardware') {
      hardwarePanel.emitChange();
    }
  } catch (err) {
    statusDot.className = 'dot dot-err';
    statusText.textContent = 'Connection failed';
    logger.log(err.message);
  } finally {
    connectBtn.disabled = false;
    updateConnectionUi();
  }
});

brightSlider.addEventListener('input', () => {
  brightVal.textContent = brightSlider.value;
  saveSettings({ brightness: Number(brightSlider.value) });
  if (!anyLiveActive() && !activePattern.animated && currentTab === 'software') {
    pushCurrentSoftwareFrame(0);
  }
});

syncSpeedSlider?.addEventListener('input', () => {
  const val = Number(syncSpeedSlider.value);
  syncSpeedVal.textContent = `${val.toFixed(1)}x`;
  saveSettings({ syncSpeed: val });
});

syncRateSlider?.addEventListener('input', () => {
  const val = Number(syncRateSlider.value);
  syncRateVal.textContent = `${val} ms`;
  saveSettings({ syncRateMs: val });
});

copyDebugBtn.addEventListener('click', async () => {
  const report = logger.buildDebugReport({
    driverId: selectedDriver.id,
    layoutId: activeLayout.id,
    tab: currentTab,
    brightness: Number(brightSlider.value),
    deviceInfo: manager.deviceInfo,
    collections: manager.collections,
    effectiveConfig: manager.transport?.config || selectedDriver.defaultTransport
  });
  try {
    await navigator.clipboard.writeText(report);
    copyDebugBtn.textContent = 'Copied';
    setTimeout(() => { copyDebugBtn.textContent = 'Copy debug'; }, 1600);
  } catch {
    logger.log(report);
  }
});

document.getElementById('tab-software').addEventListener('click', () => switchTab('software'));
document.getElementById('tab-hardware').addEventListener('click', () => switchTab('hardware'));
document.getElementById('tab-custom').addEventListener('click', () => switchTab('custom'));

// Sidebar drag resize
const sidebarEl = document.querySelector('.sidebar');
const resizeHandle = document.getElementById('resize-handle');
let resizing = false;
let startX = 0;
let startW = 288;

resizeHandle?.addEventListener('pointerdown', (e) => {
  resizing = true;
  startX = e.clientX;
  startW = sidebarEl.getBoundingClientRect().width;
  resizeHandle.setPointerCapture(e.pointerId);
});
window.addEventListener('pointermove', (e) => {
  if (!resizing) return;
  const w = Math.max(256, Math.min(420, startW + e.clientX - startX));
  sidebarEl.style.width = `${w}px`;
});
window.addEventListener('pointerup', () => { resizing = false; });

// Initialize UI
populateDriverSelect();
populateLayoutSelect();
applyActiveLayout();
hardwarePanel.restoreState({
  modeId: settings.hwMode,
  speed: settings.hwSpeed,
  brightness: settings.hwBright,
  hwColor: settings.hwColor
});
updateConnectionUi();
switchTab(currentTab, { syncHardware: false });
initHelpTips();
logger.log('Ready. Select a device driver or start Virtual preview.');
