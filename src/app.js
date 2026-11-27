// SPDX-License-Identifier: GPL-2.0-only

import { createDriverRegistry } from './drivers/index.js';
import { DeviceManager } from './core/device-manager.js';
import { TweakStore } from './core/tweaks-store.js';
import { DebugLogger } from './core/debug.js';
import { loadSettings, saveSettings } from './core/storage.js';
import { getLayout } from './layouts/index.js';
import { PATTERNS, evaluatePattern } from './effects/index.js';
import { DeviceRenderer } from './ui/device-renderer.js';
import { initTweaksDrawer } from './ui/tweaks-drawer.js';
import { initSoftwarePanel } from './ui/software-panel.js';
import { initHardwarePanel } from './ui/hardware-panel.js';
import { initCustomPanel } from './ui/custom-panel.js';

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
let activePattern = PATTERNS.find(p => p.id === settings.patternId) || PATTERNS[0];
let currentTab = ['software', 'hardware', 'custom'].includes(settings.tab) ? settings.tab : 'software';
let broadenPickerFilter = Boolean(settings.broadenPickerFilter);
let animRaf = null;
let animStartMs = performance.now();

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

// Panels
const softwarePanel = initSoftwarePanel({
  catStripEl: document.getElementById('cat-strip'),
  countEl: document.getElementById('pattern-count'),
  gridEl: document.getElementById('patterns-grid'),
  getLayout: () => activeLayout,
  getActivePatternId: () => activePattern.id,
  onSelectPattern: (pattern) => {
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
  onHardwareChange: async (cfg) => {
    if (!manager.connected) return;
    try {
      await manager.setHardwareMode(cfg);
    } catch (err) {
      logger.log(`Hardware FX error: ${err.message}`);
    }
  },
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
            await manager.setHardwareMode({ modeId: cfg.userLightSlot, brightness: 4, speed: 2, colorMode: 0 });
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
  softwarePanel.renderPatterns();
  hardwarePanel.setModesForDriver(selectedDriver);
  driverSpecMeta.textContent = `${activeLayout.nodes.length} ${activeLayout.kind === 'mouse' ? 'zones' : 'keys'}`;
  startOrApplySoftwarePattern();
}

function stopAnimation() {
  if (animRaf !== null) {
    cancelAnimationFrame(animRaf);
    animRaf = null;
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
    const tick = (now) => {
      const dt = Math.min(0.1, (now - prevNow) / 1000);
      prevNow = now;
      const speed = Number(syncSpeedSlider?.value || 1);
      const minIntervalMs = Number(syncRateSlider?.value || 90);
      phaseSec += dt * speed;

      const colors = evaluatePattern(activePattern, activeLayout, {
        brightness: Number(brightSlider.value) / 100,
        timeSec: phaseSec
      });
      previewRenderer.updateColors(colors);

      if (manager.connected && !hwInFlight && now - lastSend >= minIntervalMs) {
        lastSend = now;
        hwInFlight = true;
        manager.setLeds(colors, activeLayout)
          .catch(() => {})
          .finally(() => { hwInFlight = false; });
      }
      animRaf = requestAnimationFrame(tick);
    };
    animRaf = requestAnimationFrame(tick);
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

function switchTab(tab) {
  currentTab = ['software', 'hardware', 'custom'].includes(tab) ? tab : 'software';
  saveSettings({ tab: currentTab });

  document.getElementById('tab-software').classList.toggle('active', currentTab === 'software');
  document.getElementById('tab-hardware').classList.toggle('active', currentTab === 'hardware');
  document.getElementById('tab-custom').classList.toggle('active', currentTab === 'custom');

  document.getElementById('software-panel').classList.toggle('active', currentTab === 'software');
  document.getElementById('hardware-panel').classList.toggle('active', currentTab === 'hardware');
  document.getElementById('custom-panel').classList.toggle('active', currentTab === 'custom');

  if (currentTab === 'software') {
    startOrApplySoftwarePattern();
  } else {
    stopAnimation();
    if (currentTab === 'custom') {
      const scaled = customPanel.getScaledColors();
      previewRenderer.updateColors(scaled);
      if (manager.connected) {
        manager.setLeds(scaled, activeLayout).catch((err) => logger.log(`Custom sync error: ${err.message}`));
      }
    } else if (currentTab === 'hardware') {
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
    if (currentTab === 'software') startOrApplySoftwarePattern();
    else if (currentTab === 'custom') {
      await manager.setLeds(customPanel.getScaledColors(), activeLayout);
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
  if (!activePattern.animated && currentTab === 'software') {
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
updateConnectionUi();
switchTab(currentTab);
logger.log('Ready. Select a device driver or start Virtual preview.');
