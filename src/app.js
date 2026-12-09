// SPDX-License-Identifier: GPL-2.0-only

if (typeof window !== 'undefined' && window.self !== window.top) {
  document.documentElement.style.zoom = '0.9';
}

import { createDriverRegistry } from './drivers/index.js?v=17';
import { DeviceManager } from './core/device-manager.js?v=5';
import { pickTransportFromCollections, rankTransportCandidates, parseDebugPayload } from './core/hid-transport.js?v=3';
import { TweakStore, normalizeUsbId } from './core/tweaks-store.js?v=2';
import { DebugLogger } from './core/debug.js';
import { loadSettings, saveSettings } from './core/storage.js';
import { createBackgroundLoop } from './core/bg-ticker.js';
import { getLayout } from './layouts/index.js?v=6';
import { PATTERNS, evaluatePattern, evaluateHardwarePreview, buildTestRgbFrame } from './effects/index.js?v=14';
import { DeviceRenderer } from './ui/device-renderer.js?v=6';
import { initTweaksDrawer } from './ui/tweaks-drawer.js?v=4';
import { initKeyRemapper } from './ui/key-remapper.js?v=3';
import {
  findLogicalNodesForSlot,
  loadDriverKeyMaps,
  saveDriverKeyMaps
} from './core/key-remap.js';
import { initSoftwarePanel } from './ui/software-panel.js?v=2';
import { initHardwarePanel } from './ui/hardware-panel.js?v=4';
import { initCustomPanel } from './ui/custom-panel.js?v=11';
import { initAudioVisualizer } from './ui/audio-viz.js';
import { initScreenAmbilight } from './ui/screen-ambilight.js';
import { initTypingReactive, findNodeByKeyboardEvent } from './ui/typing-reactive.js';
import { initMediaPlayer } from './ui/media-player.js';
import { initHelpTips } from './ui/help-tips.js?v=4';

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

function normalizeSavedLayoutId(id) {
  if (id === 'ledstrip-24') return 'ledstrip';
  if (id === 'mousepad-16zone') return 'mousepad';
  return id;
}

function getSavedZoneCount(layoutId) {
  const normId = normalizeSavedLayoutId(layoutId);
  if (normId === 'ledstrip') return Number(settings.stripZones) || 60;
  if (normId === 'mousepad') return Number(settings.mousepadZones) || 32;
  return null;
}

function resolveLayoutWithZones(layoutId) {
  const normId = normalizeSavedLayoutId(layoutId);
  return getLayout(normId, { zoneCount: getSavedZoneCount(normId) });
}

// Core state
let selectedDriver = registry.get(settings.driverId) || registry.get('virtual-preview');
let activeLayout = resolveLayoutWithZones(settings.layoutId || selectedDriver.defaultLayoutId);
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

function usesSwingAnimationFallback(cfg) {
  return manager.activeDriver?.id === 'mk1300-v2'
    && Number(cfg?.modeId) === 3;
}

function usesLoqCustomWaveFallback(cfg) {
  return manager.activeDriver?.id === 'lenovo-loq-ite'
    && (Number(cfg?.modeId) === 4 || Number(cfg?.modeId) === 5)
    && cfg?.colorMode !== 0
    && Boolean(cfg?.colorHex)
    && cfg.colorHex !== 'multi';
}

function usesHardwareStreamFallback(cfg) {
  return usesSwingAnimationFallback(cfg) || usesLoqCustomWaveFallback(cfg);
}

function applyHardwareSelection(cfg) {
  if (usesSwingAnimationFallback(cfg)) {
    saveSettings({
      hwMode: cfg.modeId,
      hwSpeed: cfg.speed,
      hwBright: cfg.brightness,
      hwColor: cfg.colorHex
    });
    const slot = manager.transport?.config?.userLightSlot === 20 ? 20 : 16;
    // Stream the Swing preview frames in UserLight mode so rainbow and solid
    // colors use the same left-right sweep instead of the firmware's orbit.
    return applyHardwareModeSerialized({
      modeId: slot,
      brightness: cfg.brightness,
      speed: cfg.speed,
      colorMode: 0
    });
  }
  if (usesLoqCustomWaveFallback(cfg)) {
    // LOQ ITE firmware ignores custom RGB on hardware wave 0x04; startHardwarePreviewLoop streams 4-zone custom waves via setLeds.
    hwPendingCfg = null;
    saveSettings({
      hwMode: cfg.modeId,
      hwSpeed: cfg.speed,
      hwBright: cfg.brightness,
      hwColor: cfg.colorHex
    });
    return hwLoopPromise || Promise.resolve();
  }
  return applyHardwareModeSerialized(cfg, { persist: true });
}

async function ensureUserLightSlot() {
  if (!manager.connected || !manager.activeDriver?.capabilities?.supportsUserLightSlot) return;
  const slot = manager.transport?.config?.userLightSlot === 20 ? 20 : 16;
  await applyHardwareModeSerialized({ modeId: slot, brightness: 4, speed: 2, colorMode: 0 });
}

// DOM references
const driverSelect = document.getElementById('driver-select');
const layoutSelect = document.getElementById('layout-select');
const zoneCountRow = document.getElementById('zone-count-row');
const zoneCountLabel = document.getElementById('zone-count-label');
const zoneCountVal = document.getElementById('zone-count-val');
const zoneCountSlider = document.getElementById('zone-count-slider');
const zoneQuickPills = document.getElementById('zone-quick-pills');
const connectBtn = document.getElementById('connect-btn');
const autoConnectBtn = document.getElementById('auto-connect-btn');
const sidebarBroadenFilter = document.getElementById('sidebar-broaden-filter');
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
const requestSupportBtn = document.getElementById('request-support-btn');
const mk1300RevBanner = document.getElementById('mk1300-rev-banner');
const mk1300RevCurrent = document.getElementById('mk1300-rev-current');
const mk1300RevToggleBtn = document.getElementById('mk1300-rev-toggle-btn');
const themeNameLabel = document.getElementById('theme-name-label');

if (settings.brightness !== undefined && settings.brightness !== null) {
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

mk1300RevToggleBtn?.addEventListener('click', async () => {
  const cfgBefore = manager.transport?.config || selectedDriver.defaultTransport;
  const currentSlot = cfgBefore?.userLightSlot === 20 ? 20 : 16;
  const newSlot = currentSlot === 20 ? 16 : 20;
  manager.applyTweaks({ userLightSlot: newSlot });
  updateConnectionUi();
  logger.log(`Switched MK1300 V2 to ${newSlot === 20 ? 'Rev 2.0 (Mode 20)' : 'Rev 1 (Mode 16)'}`);
  if (manager.connected && currentTab !== 'hardware') {
    try {
      await applyHardwareModeSerialized({ modeId: newSlot, brightness: 4, speed: 2, colorMode: 0 });
      if (currentTab === 'software') startOrApplySoftwarePattern();
      else await manager.setLeds(customPanel.getScaledColors(), activeLayout);
      logger.log('MK1300 V2 lighting re-synced!');
    } catch (err) {
      logger.log(`Re-sync error: ${err.message}`);
    }
  }
});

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
const initialTheme = settings.theme || 'warm';
applyTheme(initialTheme, document.querySelector(`.theme-swatch[data-theme="${initialTheme}"]`)?.title || 'Warm (Light)');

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
  previewBox: document.getElementById('media-preview-box'),
  previewStage: document.getElementById('media-preview-stage'),
  previewName: document.getElementById('media-preview-name'),
  changeBtn: document.getElementById('media-change-btn'),
  stopBtn: document.getElementById('media-stop-btn'),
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
  onHardwareChange: (cfg) => {
    if (currentTab === 'hardware') startHardwarePreviewLoop(cfg);
    return applyHardwareSelection(cfg);
  },
  onLog: (msg) => logger.log(msg)
});

const customPanel = initCustomPanel({
  stageEl: document.getElementById('custom-stage'),
  zoneChipsEl: document.getElementById('zone-chips'),
  selectCountEl: document.getElementById('custom-select-count'),
  paintHeadingEl: document.getElementById('custom-paint-heading'),
  modeBadgeEl: document.getElementById('custom-mode-badge'),
  colorPicker: document.getElementById('custom-color-picker'),
  swatchesEl: document.getElementById('custom-swatches'),
  paintBrightSlider: document.getElementById('custom-paint-bright'),
  paintBrightVal: document.getElementById('custom-paint-bright-val'),
  paintBrightPreview: document.getElementById('custom-paint-preview'),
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
  animAddBtn: document.getElementById('anim-add-frame'),
  animDupBtn: document.getElementById('anim-dup-frame'),
  animDelBtn: document.getElementById('anim-del-frame'),
  animPlayBtn: document.getElementById('anim-play-btn'),
  animFpsSlider: document.getElementById('anim-fps-slider'),
  animFpsVal: document.getElementById('anim-fps-val'),
  animFrameBrightSlider: document.getElementById('anim-frame-bright'),
  animFrameBrightVal: document.getElementById('anim-frame-bright-val'),
  animFrameMeta: document.getElementById('anim-frame-meta'),
  animFramesStrip: document.getElementById('anim-frames-strip'),
  getLayout: () => activeLayout,
  getSyncColors: () => evaluatePattern(activePattern, activeLayout, {
    brightness: 1,
    timeSec: 0
  }),
  getMasterBrightness: () => Number(brightSlider.value) / 100,
  onPushColors: async (hwColors, previewColors = hwColors) => {
    previewRenderer.updateColors(previewColors);
    if (manager.connected) {
      try {
        await manager.setLeds(hwColors, activeLayout);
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
  probeStatusEl: document.getElementById('tweaks-probe-status'),
  inputs: {
    reportType: document.getElementById('tweak-report-type'),
    reportId: document.getElementById('tweak-report-id'),
    packetLength: document.getElementById('tweak-packet-length'),
    packetDelayMs: document.getElementById('tweak-packet-delay'),
    colorOrder: document.getElementById('tweak-color-order'),
    userLightSlot: document.getElementById('tweak-userlight-slot'),
    userLightSlotWrap: document.getElementById('tweak-userlight-wrap'),
    broadenFilter: document.getElementById('tweak-broaden-filter'),
    debugInput: document.getElementById('tweak-debug-input'),
    tplPreset: document.getElementById('tweak-template-preset'),
    tplEnabled: document.getElementById('tweak-template-enabled'),
    tplHex: document.getElementById('tweak-template-hex'),
    tplRepeat: document.getElementById('tweak-template-repeat'),
    tplChecksum: document.getElementById('tweak-template-checksum'),
    importFileInput: document.getElementById('tweak-import-file')
  },
  actions: {
    autoFillBtn: document.getElementById('tweak-auto-fill'),
    applyDebugBtn: document.getElementById('tweak-apply-debug'),
    testLedBtn: document.getElementById('tweak-test-led'),
    probeProtocolsBtn: document.getElementById('tweak-probe-protocols'),
    resetBtn: document.getElementById('tweak-reset'),
    exportBtn: document.getElementById('tweak-export'),
    downloadJsonBtn: document.getElementById('tweak-download-json'),
    importJsonBtn: document.getElementById('tweak-import-json'),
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
    onAutoFill: async () => {
      if (!manager.activeDevice) {
        logger.log('Connect a physical USB device first to auto-fill from HID collections');
        return;
      }
      const candidates = rankTransportCandidates(manager.collections);
      if (candidates.length === 0) {
        logger.log('No writable Output/Feature HID collection found on this device');
        return;
      }
      const { vendorId, productId } = manager.activeDevice;
      const prevTweaks = tweakStore.get(vendorId, productId);
      const hadCustom = Object.keys(prevTweaks).length > 0;
      stopAllLiveModes(false);
      stopAnimation();
      customPanel?.stopAnimation();
      const testColors = buildTestRgbFrame(activeLayout);

      for (const cand of candidates) {
        manager.applyTweaks({
          reportType: cand.reportType,
          reportId: cand.reportId,
          packetLength: cand.packetLength
        });
        try {
          await manager.setLeds(testColors, activeLayout);
          previewRenderer.updateColors(testColors);
          logger.log(`Auto-filled & verified: ${cand.reportType} id=${cand.reportId} (${cand.packetLength}B)`);
          return;
        } catch {
          // Try next ranked collection candidate
        }
      }

      if (hadCustom) manager.applyTweaks(prevTweaks);
      else manager.resetTweaks();
      logger.log('No candidate collection accepted a test RGB frame — restored previous settings');
    },
    onApplyDebugJson: (rawText) => {
      const parsed = parseDebugPayload(rawText);
      const vidHex = normalizeUsbId(parsed.vendorId);
      const pidHex = normalizeUsbId(parsed.productId);
      tweakStore.set(parsed.vendorId, parsed.productId, parsed.tweaks);
      if (manager.activeDevice &&
        normalizeUsbId(manager.activeDevice.vendorId) === vidHex &&
        normalizeUsbId(manager.activeDevice.productId) === pidHex) {
        manager.applyTweaks(parsed.tweaks);
      }
      let matchedDriver = parsed.driverId ? registry.get(parsed.driverId) : null;
      if (!matchedDriver && typeof registry.matchDriver === 'function') {
        try {
          const synthetic = {
            vendorId: Number(parsed.vendorId),
            productId: Number(parsed.productId),
            productName: parsed.productName || '',
            collections: Array.isArray(parsed.collections) ? parsed.collections : []
          };
          matchedDriver = registry.matchDriver(synthetic)?.driver || null;
        } catch {
          matchedDriver = null;
        }
      }
      if (matchedDriver && !manager.connected) {
        selectedDriver = matchedDriver;
        driverSelect.value = selectedDriver.id;
        saveSettings({ driverId: selectedDriver.id });
        populateLayoutSelect();
        applyActiveLayout();
        updateConnectionUi();
      } else if (!matchedDriver) {
        logger.log(`No matching driver for ${vidHex}:${pidHex} — pick a compatible driver (QMK / Sinowealth / EVision) or enable Custom Packet Template below`);
      }
      logger.log(
        `Applied ${parsed.source} for ${vidHex}:${pidHex}` +
        (parsed.productName ? ` (${parsed.productName})` : '') +
        ` → ${parsed.tweaks.reportType || 'default'} id=${parsed.tweaks.reportId ?? 0} ${parsed.tweaks.packetLength ?? '?'}B`
      );
      return true;
    },
    onToggleBroaden: (checked) => {
      broadenPickerFilter = checked;
      if (sidebarBroadenFilter) sidebarBroadenFilter.checked = checked;
      saveSettings({ broadenPickerFilter: checked });
    },
    onTestLed: async () => {
      stopAllLiveModes(false);
      stopAnimation();
      customPanel?.stopAnimation();
      const testColors = buildTestRgbFrame(activeLayout);
      previewRenderer.updateColors(testColors);
      await manager.setLeds(testColors, activeLayout);
      logger.log('Sent RGB test frame to active device');
    },
    onProbeProtocols: async () => {
      if (!manager.activeDevice) {
        logger.log('Connect a physical device first to probe transport protocols');
        return;
      }
      const { vendorId, productId } = manager.activeDevice;
      const prevTweaks = tweakStore.get(vendorId, productId);
      const hadCustom = Object.keys(prevTweaks).length > 0;
      const candidates = [
        ...(manager.collections || []).flatMap(col => ([
          ...(col.outputReports || []).map(r => ({ reportType: 'output', reportId: r.reportId, packetLength: Math.max(1, r.bytes) })),
          ...(col.featureReports || []).map(r => ({ reportType: 'feature', reportId: r.reportId, packetLength: Math.max(1, r.bytes) }))
        ])),
        { reportType: 'output', reportId: 0, packetLength: 64 },
        { reportType: 'feature', reportId: 0, packetLength: 64 },
        { reportType: 'feature', reportId: 5, packetLength: 64 },
        { reportType: 'feature', reportId: 7, packetLength: 191 },
        { reportType: 'feature', reportId: 7, packetLength: 960 },
        { reportType: 'feature', reportId: 0, packetLength: 90 }
      ];
      const testColors = buildTestRgbFrame(activeLayout);
      previewRenderer.updateColors(testColors);
      let matched = null;
      for (const c of candidates) {
        try {
          manager.applyTweaks(c);
          await manager.setLeds(testColors, activeLayout);
          matched = c;
          logger.log(`Probe OK: ${c.reportType} id=${c.reportId} len=${c.packetLength}B`);
          break;
        } catch (err) {
          logger.log(`Probe skip (${c.reportType} id=${c.reportId}): ${err.message}`);
        }
      }
      if (!matched) {
        if (hadCustom) manager.applyTweaks(prevTweaks);
        else manager.resetTweaks();
        logger.log('No working probe overrides found; restored previous settings');
      }
      return Boolean(matched);
    },
    onResetTweaks: () => {
      manager.resetTweaks();
      keyRemapper?.render();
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

function getActiveKeyMap(layoutId = activeLayout.id) {
  if (manager.activeDevice) {
    return manager.getKeyMap(layoutId);
  }
  const drv = manager.activeDriver || selectedDriver;
  return loadDriverKeyMaps(drv.id)[layoutId] || {};
}

function saveActiveKeyMap(nextMap, layoutId = activeLayout.id) {
  if (manager.activeDevice) {
    return manager.setKeyMap(layoutId, nextMap);
  }
  const drv = manager.activeDriver || selectedDriver;
  const all = loadDriverKeyMaps(drv.id);
  const nextAll = { ...all };
  if (nextMap && Object.keys(nextMap).length > 0) {
    nextAll[layoutId] = nextMap;
  } else {
    delete nextAll[layoutId];
  }
  saveDriverKeyMaps(drv.id, nextAll);
  return nextAll[layoutId] || {};
}

function restoreActiveLighting() {
  if (currentTab !== 'custom') {
    customPanel?.stopAnimation();
  }

  if (currentTab === 'software') {
    if (!anyLiveActive()) startOrApplySoftwarePattern();
  } else if (currentTab === 'custom') {
    const scaled = customPanel.getScaledColors();
    previewRenderer.updateColors(scaled);
    if (manager.connected) {
      manager.setLeds(scaled, activeLayout).catch(() => {});
    }
  }
}

const keyRemapper = initKeyRemapper({
  dialog: document.getElementById('remap-dialog'),
  openBtn: document.getElementById('remap-btn'),
  tweaksOpenBtn: document.getElementById('tweaks-open-remap'),
  closeBtn: document.getElementById('remap-close-btn'),
  summaryBadge: document.getElementById('remap-summary'),
  metaEl: document.getElementById('remap-meta'),
  modeButtons: Array.from(document.querySelectorAll('[data-remap-mode]')),
  selectedLabelEl: document.getElementById('remap-selected-label'),
  selectedDefaultEl: document.getElementById('remap-selected-default'),
  slotInput: document.getElementById('remap-slot-input'),
  slotDecBtn: document.getElementById('remap-slot-dec'),
  slotIncBtn: document.getElementById('remap-slot-inc'),
  flashSelectedBtn: document.getElementById('remap-flash-selected'),
  probeInput: document.getElementById('remap-probe-input'),
  probeDecBtn: document.getElementById('remap-probe-dec'),
  probeIncBtn: document.getElementById('remap-probe-inc'),
  probePulseBtn: document.getElementById('remap-probe-pulse'),
  probeNextBtn: document.getElementById('remap-probe-next'),
  probeClearBtn: document.getElementById('remap-probe-clear'),
  probeStatusEl: document.getElementById('remap-probe-status'),
  stageEl: document.getElementById('remap-stage'),
  presetSelect: document.getElementById('remap-preset-select'),
  applyPresetBtn: document.getElementById('remap-apply-preset'),
  testWaveBtn: document.getElementById('remap-test-wave'),
  resetBtn: document.getElementById('remap-reset'),
  getState: () => ({
    driver: manager.activeDriver || selectedDriver,
    layout: activeLayout,
    activeDevice: manager.activeDevice,
    keyMap: getActiveKeyMap(activeLayout.id)
  }),
  onSaveKeyMap: (nextMap) => {
    saveActiveKeyMap(nextMap, activeLayout.id);
    if (mk1300RevBanner) {
    const isMk1300 = selectedDriver?.id === 'mk1300-v2' || manager.activeDriver?.id === 'mk1300-v2';
    mk1300RevBanner.style.display = isMk1300 ? 'block' : 'none';
    if (isMk1300) {
      const cfg = manager.transport?.config || selectedDriver.defaultTransport;
      const isMode20 = cfg?.userLightSlot === 20;
      if (mk1300RevCurrent) mk1300RevCurrent.textContent = isMode20 ? 'Rev 2.0 (Mode 20)' : 'Rev 1 (Mode 16)';
      if (mk1300RevToggleBtn) mk1300RevToggleBtn.textContent = isMode20 ? 'Switch back to Rev 1 (Mode 16)' : 'Keys not glowing? Switch to Rev 2.0';
    }
  }

  tweaksDrawer.render();
  },
  onProbeSlot: async (slot) => {
    stopAllLiveModes(false);
    stopAnimation();
    const drv = manager.activeDriver || selectedDriver;
    const keyMap = getActiveKeyMap(activeLayout.id);
    const matchingNodes = findLogicalNodesForSlot(slot, activeLayout, keyMap, drv);
    const previewColors = {};
    matchingNodes.forEach(id => { previewColors[id] = { r: 0, g: 229, b: 255 }; });
    previewRenderer.updateColors(previewColors);
    if (manager.connected) {
      await ensureUserLightSlot();
      await manager.probeHardwareSlot(slot, { r: 0, g: 229, b: 255 }, activeLayout);
    }
  },
  onTestWave: async (onFrame) => {
    stopAllLiveModes(false);
    stopAnimation();
    const sorted = [...activeLayout.nodes].sort((a, b) => a.nx - b.nx);
    const stepSize = Math.max(1, Math.ceil(sorted.length / 16));
    if (manager.connected) await ensureUserLightSlot();
    for (let i = 0; i < sorted.length; i += stepSize) {
      const colors = {};
      for (let j = 0; j < stepSize && i + j < sorted.length; j++) {
        colors[sorted[i + j].id] = { r: 0, g: 229, b: 255 };
      }
      previewRenderer.updateColors(colors);
      onFrame?.(colors);
      if (manager.connected) {
        await manager.setLeds(colors, activeLayout).catch(() => {});
      }
      await new Promise(r => setTimeout(r, 70));
    }
  },
  onRestoreLighting: restoreActiveLighting,
  onLog: (msg) => logger.log(msg)
});

// Driver & Layout selectors
function populateDriverSelect() {
  driverSelect.innerHTML = '';
  const groups = {
    keyboard: document.createElement('optgroup'),
    laptop: document.createElement('optgroup'),
    mouse: document.createElement('optgroup'),
    accessory: document.createElement('optgroup'),
    virtual: document.createElement('optgroup')
  };
  groups.keyboard.label = 'External Keyboards (WebHID)';
  groups.laptop.label = 'Laptop Keyboards (WebHID)';
  groups.mouse.label = 'Mice (WebHID)';
  groups.accessory.label = 'Headphones, LED Strips & Accessories (WebHID)';
  groups.virtual.label = 'Offline preview';

  for (const d of registry.list()) {
    const opt = document.createElement('option');
    opt.value = d.id;
    opt.textContent = d.status === 'beta' ? `${d.name} (Beta)` : d.name;
    const bucket = d.status === 'virtual' ? groups.virtual : (groups[d.category] || groups.keyboard);
    bucket.appendChild(opt);
  }
  driverSelect.appendChild(groups.keyboard);
  driverSelect.appendChild(groups.laptop);
  driverSelect.appendChild(groups.mouse);
  driverSelect.appendChild(groups.accessory);
  driverSelect.appendChild(groups.virtual);
  driverSelect.value = selectedDriver.id;
}

function populateLayoutSelect() {
  layoutSelect.innerHTML = '';
  for (const lid of selectedDriver.layoutIds) {
    const layout = resolveLayoutWithZones(lid);
    const opt = document.createElement('option');
    opt.value = layout.id;
    opt.textContent = layout.name;
    layoutSelect.appendChild(opt);
  }
  if (!selectedDriver.layoutIds.includes(activeLayout.id)) {
    activeLayout = resolveLayoutWithZones(selectedDriver.defaultLayoutId);
  }
  layoutSelect.value = activeLayout.id;
  const unitLabel = activeLayout.kind === 'keyboard' ? 'keys' : (activeLayout.kind === 'ledstrip' ? 'LEDs' : 'zones');
  driverSpecMeta.textContent = `${activeLayout.nodes.length} ${unitLabel}`;
}

function renderZoneCountControls() {
  if (!zoneCountRow) return;
  const isStrip = activeLayout.kind === 'ledstrip';
  const isPad = activeLayout.kind === 'mousepad';
  if (!isStrip && !isPad) {
    zoneCountRow.style.display = 'none';
    return;
  }

  zoneCountRow.style.display = '';
  const count = activeLayout.nodes.length;
  const min = isStrip ? 12 : 16;
  const max = isStrip ? 144 : 64;
  const step = isStrip ? 1 : 4;
  const presets = isStrip ? [24, 36, 60, 90, 120, 144] : [16, 24, 32, 48, 64];

  zoneCountLabel.textContent = isStrip ? 'Strip LEDs' : 'Mousepad zones';
  zoneCountVal.textContent = String(count);
  zoneCountSlider.min = String(min);
  zoneCountSlider.max = String(max);
  zoneCountSlider.step = String(step);
  zoneCountSlider.value = String(count);

  zoneQuickPills.innerHTML = '';
  for (const p of presets) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `zone-pill-btn${count === p ? ' active' : ''}`;
    btn.textContent = String(p);
    btn.addEventListener('click', () => updateActiveZoneCount(p));
    zoneQuickPills.appendChild(btn);
  }
}

function updateActiveZoneCount(rawVal) {
  const isStrip = activeLayout.kind === 'ledstrip';
  const isPad = activeLayout.kind === 'mousepad';
  if (!isStrip && !isPad) return;

  const val = Math.round(Number(rawVal));
  if (isStrip) {
    settings.stripZones = val;
    saveSettings({ stripZones: val });
  } else {
    settings.mousepadZones = val;
    saveSettings({ mousepadZones: val });
  }
  activeLayout = resolveLayoutWithZones(activeLayout.id);
  const opt = layoutSelect.querySelector(`option[value="${activeLayout.id}"]`);
  if (opt) opt.textContent = activeLayout.name;
  applyActiveLayout();
}

function applyActiveLayout() {
  renderZoneCountControls();
  previewRenderer.setLayout(activeLayout);
  customPanel.setLayout(activeLayout);
  hardwarePanel.setModesForDriver(selectedDriver, settings.hwMode);
  softwarePanel.renderPatterns();
  keyRemapper.render();
  const unitLabel = activeLayout.kind === 'keyboard' ? 'keys' : (activeLayout.kind === 'ledstrip' ? 'LEDs' : 'zones');
  driverSpecMeta.textContent = `${activeLayout.nodes.length} ${unitLabel}`;
  if (currentTab !== 'custom') {
    customPanel?.stopAnimation();
  }

  if (currentTab === 'software') {
    if (!anyLiveActive()) startOrApplySoftwarePattern();
  } else if (currentTab === 'custom') {
    const scaled = customPanel.getScaledColors();
    previewRenderer.updateColors(scaled);
    if (manager.connected) manager.setLeds(scaled, activeLayout).catch(() => {});
  } else if (currentTab === 'hardware') {
    const hwState = hardwarePanel.getState();
    startHardwarePreviewLoop(hwState);
    if (manager.connected) hardwarePanel.emitChange();
  }
}

function stopAnimation() {
  if (animLoop) {
    animLoop.stop();
    animLoop = null;
  }
}

// --- Hardware FX animated preview ---
let hwKeyTriggers = [];
let hwPhaseSec = 0;
let hwActiveModeId = null;

function buildHwPreviewOptions() {
  return {
    triggers: hwKeyTriggers.length > 0 ? hwKeyTriggers : null,
    customColors: customPanel.getScaledColors()
  };
}

function isHwReactiveLabel(label) {
  const s = String(label || '').toLowerCase();
  return (s.includes('sudoku') || s.includes('trigger') || s.includes('reactive')
    || s.includes('type') || s.includes('ripple') || s.includes('heatmap'))
    && !s.includes('alpha mod');
}

function pushHwTriggerForNode(node) {
  if (!node) return;
  hwKeyTriggers.push({
    id: node.id,
    nx: node.nx ?? 0.5,
    ny: node.ny ?? 0.5,
    ageSec: 0,
    hue: (hwKeyTriggers.length * 67 + Math.floor(Math.random() * 60)) % 360
  });
}

function startHardwarePreviewLoop(cfg) {
  stopAnimation();
  const hwCfg = cfg || hardwarePanel.getState();
  const hasModes = Boolean(selectedDriver?.capabilities?.hardwareModes?.length);
  patternNameEl.textContent = hasModes && hwCfg?.modeLabel ? `Onboard · ${hwCfg.modeLabel}` : 'Hardware FX';

  if (hwCfg?.modeId !== hwActiveModeId) {
    hwActiveModeId = hwCfg?.modeId ?? null;
    hwPhaseSec = 0;
    hwKeyTriggers = [];
  }

  const label = String(hwCfg?.modeLabel || '').toLowerCase();
  if (/\boff\b/.test(label)) {
    previewRenderer.updateColors({});
    return;
  }

  let prevNow = performance.now();
  let lastDeviceFrameMs = 0;

  animLoop = createBackgroundLoop((now) => {
    const dt = Math.min(2.0, Math.max(0, (now - prevNow) / 1000));
    prevNow = now;
    hwPhaseSec += dt;

    // Expire old key triggers
    hwKeyTriggers = hwKeyTriggers.map(tr => ({ ...tr, ageSec: tr.ageSec + dt })).filter(tr => tr.ageSec < 2.0);

    const colors = evaluateHardwarePreview(hwCfg, activeLayout, hwPhaseSec, buildHwPreviewOptions());
    if (typeof document === 'undefined' || !document.hidden) {
      previewRenderer.updateColors(colors);
    }
    const streamIntervalMs = usesLoqCustomWaveFallback(hwCfg) ? 55 : 75;
    if (usesHardwareStreamFallback(hwCfg) && manager.connected && now - lastDeviceFrameMs >= streamIntervalMs) {
      lastDeviceFrameMs = now;
      manager.setLeds(colors, activeLayout).catch((err) => {
        logger.log(`Hardware FX color sync error: ${err.message}`);
      });
    }
  }, 33);
}

// Feed Sudoku / Trigger reactive HW preview modes from keyboard typing or clicking the preview keys
document.addEventListener('keydown', (e) => {
  if (currentTab !== 'hardware') return;
  const hwState = hardwarePanel.getState();
  if (!isHwReactiveLabel(hwState?.modeLabel)) return;
  pushHwTriggerForNode(findNodeByKeyboardEvent(e, activeLayout));
});

document.getElementById('preview-frame')?.addEventListener('pointerdown', (e) => {
  if (currentTab !== 'hardware') return;
  const hwState = hardwarePanel.getState();
  if (!isHwReactiveLabel(hwState?.modeLabel)) return;
  const nodeGroup = e.target.closest?.('.led-node');
  const nodeId = nodeGroup?.getAttribute('data-node-id');
  if (!nodeId) return;
  pushHwTriggerForNode(activeLayout.nodes.find(n => n.id === nodeId));
});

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
    }, 16);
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
  if (autoConnectBtn) {
    autoConnectBtn.style.display = isConn ? 'none' : '';
  }
  const quickstartBar = document.getElementById('quickstart-bar');
  if (quickstartBar) {
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('quickstart') === '1') {
      saveSettings({ quickstartDismissed: false });
    }
    const dismissed = Boolean(loadSettings().quickstartDismissed);
    quickstartBar.style.display = (isConn || dismissed) ? 'none' : '';
  }

  if (manager.deviceInfo && !isVirt) {
    const vid = manager.deviceInfo.vendorId.toString(16).padStart(4, '0').toUpperCase();
    const pid = manager.deviceInfo.productId.toString(16).padStart(4, '0').toUpperCase();
    deviceInfoEl.textContent = `${manager.deviceInfo.productName} · VID 0x${vid} PID 0x${pid}`;
  } else {
    deviceInfoEl.textContent = selectedDriver.sourceNote;
  }
  if (mk1300RevBanner) {
    const isMk1300 = selectedDriver?.id === 'mk1300-v2' || manager.activeDriver?.id === 'mk1300-v2';
    mk1300RevBanner.style.display = isMk1300 ? 'block' : 'none';
    if (isMk1300) {
      const cfg = manager.transport?.config || selectedDriver.defaultTransport;
      const isMode20 = cfg?.userLightSlot === 20;
      if (mk1300RevCurrent) mk1300RevCurrent.textContent = isMode20 ? 'Rev 2.0 (Mode 20)' : 'Rev 1 (Mode 16)';
      if (mk1300RevToggleBtn) mk1300RevToggleBtn.textContent = isMode20 ? 'Switch back to Rev 1 (Mode 16)' : 'Keys not glowing? Switch to Rev 2.0';
    }
  }

  tweaksDrawer.render();
  keyRemapper.render();
}

document.getElementById('quickstart-dismiss')?.addEventListener('click', () => {
  saveSettings({ quickstartDismissed: true });
  const bar = document.getElementById('quickstart-bar');
  if (bar) bar.style.display = 'none';
});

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

  if (currentTab !== 'custom') {
    customPanel?.stopAnimation();
  }

  if (currentTab === 'software') {
    if (syncHardware) await ensureUserLightSlot();
    if (seq !== tabSwitchSeq || currentTab !== 'software') return;
    if (!anyLiveActive()) startOrApplySoftwarePattern();
  } else {
    stopAllLiveModes(false);
    stopAnimation();
    if (currentTab === 'custom') {
      patternNameEl.textContent = 'Custom';
      const scaled = customPanel.getScaledColors();
      previewRenderer.updateColors(scaled);
      if (syncHardware && manager.connected) {
        await ensureUserLightSlot();
        if (seq !== tabSwitchSeq || currentTab !== 'custom') return;
        manager.setLeds(scaled, activeLayout).catch((err) => logger.log(`Custom sync error: ${err.message}`));
      }
    } else if (currentTab === 'hardware') {
      const hwState = hardwarePanel.getState();
      startHardwarePreviewLoop(hwState);
      if (syncHardware && manager.connected) hardwarePanel.emitChange();
    }
  }
}

// Event wiring
driverSelect.addEventListener('change', async () => {
  if (manager.connected) await manager.disconnect();
  selectedDriver = registry.get(driverSelect.value) || registry.get('virtual-preview');
  activeLayout = resolveLayoutWithZones(selectedDriver.defaultLayoutId);
  saveSettings({ driverId: selectedDriver.id, layoutId: activeLayout.id });
  populateLayoutSelect();
  applyActiveLayout();
  updateConnectionUi();
});

layoutSelect.addEventListener('change', () => {
  activeLayout = resolveLayoutWithZones(layoutSelect.value);
  saveSettings({ layoutId: activeLayout.id });
  applyActiveLayout();
});

zoneCountSlider?.addEventListener('input', () => {
  updateActiveZoneCount(zoneCountSlider.value);
});

if (sidebarBroadenFilter) {
  sidebarBroadenFilter.checked = broadenPickerFilter;
  sidebarBroadenFilter.addEventListener('change', () => {
    broadenPickerFilter = sidebarBroadenFilter.checked;
    saveSettings({ broadenPickerFilter });
    if (mk1300RevBanner) {
    const isMk1300 = selectedDriver?.id === 'mk1300-v2' || manager.activeDriver?.id === 'mk1300-v2';
    mk1300RevBanner.style.display = isMk1300 ? 'block' : 'none';
    if (isMk1300) {
      const cfg = manager.transport?.config || selectedDriver.defaultTransport;
      const isMode20 = cfg?.userLightSlot === 20;
      if (mk1300RevCurrent) mk1300RevCurrent.textContent = isMode20 ? 'Rev 2.0 (Mode 20)' : 'Rev 1 (Mode 16)';
      if (mk1300RevToggleBtn) mk1300RevToggleBtn.textContent = isMode20 ? 'Switch back to Rev 1 (Mode 16)' : 'Keys not glowing? Switch to Rev 2.0';
    }
  }

  tweaksDrawer.render();
  });
}

async function syncConnectedLighting() {
  if (currentTab === 'software' && !anyLiveActive()) startOrApplySoftwarePattern();
  else if (currentTab === 'custom') {
    await manager.setLeds(customPanel.getScaledColors(), activeLayout);
  } else if (currentTab === 'hardware') {
    hardwarePanel.emitChange();
  }
}

connectBtn.addEventListener('click', async () => {
  if (manager.connected) {
    await manager.disconnect();
    updateConnectionUi();
    return;
  }
  try {
    connectBtn.disabled = true;
    if (autoConnectBtn) autoConnectBtn.disabled = true;
    connectBtn.textContent = 'Connecting...';
    await manager.connect(selectedDriver.id, { broaden: broadenPickerFilter });
    await syncConnectedLighting();
  } catch (err) {
    statusDot.className = 'dot dot-err';
    statusText.textContent = 'Connection failed';
    logger.log(err.message);
  } finally {
    connectBtn.disabled = false;
    if (autoConnectBtn) autoConnectBtn.disabled = false;
    updateConnectionUi();
  }
});

autoConnectBtn?.addEventListener('click', async () => {
  try {
    connectBtn.disabled = true;
    autoConnectBtn.disabled = true;
    autoConnectBtn.textContent = 'Detecting...';
    const info = await manager.connectAuto({ broaden: broadenPickerFilter });
    if (info.matchedDriverId && manager.activeDriver) {
      selectedDriver = manager.activeDriver;
      driverSelect.value = selectedDriver.id;
      activeLayout = resolveLayoutWithZones(selectedDriver.defaultLayoutId);
      saveSettings({ driverId: selectedDriver.id, layoutId: activeLayout.id });
      populateLayoutSelect();
      applyActiveLayout();
    }
    await syncConnectedLighting();
  } catch (err) {
    statusDot.className = 'dot dot-err';
    statusText.textContent = 'Connection failed';
    logger.log(err.message);
  } finally {
    connectBtn.disabled = false;
    autoConnectBtn.disabled = false;
    autoConnectBtn.textContent = 'Auto-detect & connect';
    updateConnectionUi();
  }
});

brightSlider.addEventListener('input', () => {
  brightVal.textContent = brightSlider.value;
  saveSettings({ brightness: Number(brightSlider.value) });
  if (currentTab !== 'custom') {
    customPanel?.stopAnimation();
  }

  if (currentTab === 'software') {
    if (!anyLiveActive()) {
      if (!activePattern.animated) {
        pushCurrentSoftwareFrame(0);
      } else {
        const previewColors = evaluatePattern(activePattern, activeLayout, {
          brightness: Number(brightSlider.value) / 100,
          timeSec: (performance.now() - animStartMs) / 1000
        });
        previewRenderer.updateColors(previewColors);
      }
    }
  } else if (currentTab === 'custom') {
    const scaled = customPanel.refreshBrightness();
    previewRenderer.updateColors(scaled);
  } else if (currentTab === 'hardware') {
    hardwarePanel.setBrightnessFromPercent(Number(brightSlider.value));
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

requestSupportBtn?.addEventListener('click', () => {
  const info = manager.deviceInfo;
  const vidHex = info?.vendorId ? `0x${info.vendorId.toString(16).padStart(4, '0').toUpperCase()}` : 'Unknown';
  const pidHex = info?.productId ? `0x${info.productId.toString(16).padStart(4, '0').toUpperCase()}` : 'Unknown';
  const deviceLabel = info?.productName || 'My Keyboard / Mouse / Accessory';
  const title = `[Device Request] ${deviceLabel} (${vidHex}:${pidHex})`;
  const debugReport = logger.buildDebugReport({
    driverId: selectedDriver.id,
    layoutId: activeLayout.id,
    tab: currentTab,
    brightness: Number(brightSlider.value),
    deviceInfo: info,
    collections: manager.collections,
    effectiveConfig: manager.transport?.config || selectedDriver.defaultTransport
  });
  const body = [
    '### Device Details',
    `- **Brand & Model:** ${deviceLabel}`,
    `- **Connection:** Wired USB / 2.4GHz Dongle / Bluetooth`,
    `- **VID / PID:** ${vidHex} / ${pidHex}`,
    '',
    '### Debug Report (auto-generated)',
    '```json',
    debugReport,
    '```'
  ].join('\n');
  navigator.clipboard?.writeText(debugReport).then(() => {
    logger.log('Copied device debug info to clipboard for support request.');
  }).catch(() => {});
  const url = `https://github.com/Kai-0411/KaiCap/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  requestSupportBtn.setAttribute('href', url);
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
