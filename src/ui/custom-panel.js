// SPDX-License-Identifier: GPL-2.0-only

import { hexToRgb, rgbToHex, clampByte } from '../core/color-codec.js';
import { loadProfiles, saveProfiles, applyProfileToLayout } from '../core/storage.js';
import { generateCustomPreset, GENERATOR_STYLES, GENERATOR_DIRECTIONS } from '../effects/index.js';
import { DeviceRenderer } from './device-renderer.js?v=5';

const ROLE_LABELS = {
  alpha: 'Alphas',
  num: 'Numbers',
  mod: 'Modifiers',
  fn: 'Function row',
  nav: 'Navigation',
  numpad: 'Numpad',
  space: 'Spacebar',
  wheel: 'Wheel',
  dpi: 'DPI',
  logo: 'Logo',
  underglow: 'Underglow',
  headband: 'Headband',
  earcup: 'Earcup Rim',
  mic: 'Mic LED',
  base: 'Stand Base',
  strip: 'All Strip LEDs',
  'top-edge': 'Top Edge',
  'right-edge': 'Right Edge',
  'bottom-edge': 'Bottom Edge',
  'left-edge': 'Left Edge'
};

/**
 * Custom per-key / per-zone painter, zone chips, generator, and semantic-ID profile manager.
 */
export function initCustomPanel({
  stageEl,
  zoneChipsEl,
  selectCountEl,
  colorPicker,
  swatchesEl,
  fillBtn,
  importSyncBtn,
  clearBtn,
  undoBtn,
  brightSlider,
  brightVal,
  autoPushCheck,
  pushBtn,
  genToggle,
  genArrow,
  genBody,
  genStyleSelect,
  genDirSelect,
  genBtn,
  surpriseBtn,
  rerollBtn,
  profileNameInput,
  profileSaveBtn,
  profileExportBtn,
  profileImportInput,
  profileListEl,
  getLayout,
  getSyncColors,
  getMasterBrightness = null,
  onPushColors,
  onLog
}) {
  let colorsById = {};
  let undoStack = [];
  let paintColor = hexToRgb(colorPicker.value);
  let lastSeed = Date.now();

  const renderer = new DeviceRenderer(stageEl, {
    mode: 'painter',
    onPaintStart: () => pushUndo(),
    onPaintNode: (id) => {
      colorsById[id] = { ...paintColor };
      renderer.updateColors(getScaledColors());
      if (autoPushCheck.checked) pushNow();
    },
    onPaintEnd: () => {
      if (autoPushCheck.checked) pushNow();
    },
    onPickColor: (id) => {
      const c = colorsById[id];
      if (!c) return;
      paintColor = { ...c };
      colorPicker.value = rgbToHex(c.r, c.g, c.b);
      highlightSwatches();
      onLog(`Sampled ${id}: ${colorPicker.value.toUpperCase()}`);
    }
  });

  function pushUndo() {
    undoStack.push(JSON.parse(JSON.stringify(colorsById)));
    if (undoStack.length > 30) undoStack.shift();
  }

  function getScaledColors() {
    const masterScale = typeof getMasterBrightness === 'function' ? Number(getMasterBrightness()) : 1;
    const scale = (Number(brightSlider.value) / 100) * Math.max(0, Math.min(1, masterScale));
    const out = {};
    for (const node of getLayout().nodes) {
      const c = colorsById[node.id] || { r: 0, g: 0, b: 0 };
      out[node.id] = {
        r: clampByte(c.r * scale),
        g: clampByte(c.g * scale),
        b: clampByte(c.b * scale)
      };
    }
    return out;
  }

  function pushNow() {
    onPushColors(getScaledColors());
  }

  function highlightSwatches() {
    const hex = rgbToHex(paintColor.r, paintColor.g, paintColor.b);
    swatchesEl.querySelectorAll('.swatch').forEach(s => {
      s.classList.toggle('active-swatch', s.dataset.color.toLowerCase() === hex.toLowerCase());
    });
  }

  function renderZoneChips() {
    const layout = getLayout();
    zoneChipsEl.innerHTML = '';
    for (const role of layout.meta.roles) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'zone-chip';
      btn.textContent = ROLE_LABELS[role] || role;
      btn.addEventListener('click', () => {
        pushUndo();
        for (const node of layout.nodes) {
          if (node.role === role) colorsById[node.id] = { ...paintColor };
        }
        renderer.updateColors(getScaledColors());
        if (autoPushCheck.checked) pushNow();
      });
      zoneChipsEl.appendChild(btn);
    }
    selectCountEl.textContent = `${layout.nodes.length} zones`;
  }

  function setLayout(layout) {
    const next = {};
    for (const node of layout.nodes) {
      next[node.id] = colorsById[node.id] ? { ...colorsById[node.id] } : { r: 0, g: 0, b: 0 };
    }
    colorsById = next;
    renderer.setLayout(layout);
    renderer.updateColors(getScaledColors());
    renderZoneChips();
  }

  function formatOptionLabel(val) {
    return val.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }

  function populateGeneratorSelects() {
    genStyleSelect.innerHTML = '';
    for (const s of GENERATOR_STYLES) {
      const opt = document.createElement('option');
      opt.value = s;
      opt.textContent = formatOptionLabel(s);
      genStyleSelect.appendChild(opt);
    }
    genDirSelect.innerHTML = '';
    for (const d of GENERATOR_DIRECTIONS) {
      const opt = document.createElement('option');
      opt.value = d;
      opt.textContent = formatOptionLabel(d);
      genDirSelect.appendChild(opt);
    }
  }

  function runGenerator(seed) {
    lastSeed = seed;
    pushUndo();
    colorsById = generateCustomPreset(getLayout(), {
      style: genStyleSelect.value,
      direction: genDirSelect.value,
      seed
    });
    renderer.updateColors(getScaledColors());
    if (autoPushCheck.checked) pushNow();
  }

  function renderProfiles() {
    const profiles = loadProfiles();
    profileListEl.innerHTML = '';
    if (profiles.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'section-meta';
      empty.textContent = 'No saved profiles yet.';
      profileListEl.appendChild(empty);
      return;
    }

    profiles.forEach((p, idx) => {
      const item = document.createElement('div');
      item.className = 'profile-item';

      const dots = document.createElement('div');
      dots.className = 'profile-item-colors';
      const vals = Object.values(p.colorsById || {});
      const step = Math.max(1, Math.floor(vals.length / 10));
      for (let i = 0; i < vals.length && dots.children.length < 10; i += step) {
        const dot = document.createElement('div');
        dot.className = 'profile-color-dot';
        dot.style.backgroundColor = `rgb(${vals[i].r},${vals[i].g},${vals[i].b})`;
        dots.appendChild(dot);
      }

      const name = document.createElement('div');
      name.className = 'profile-item-name';
      name.textContent = p.name;

      const tag = document.createElement('div');
      tag.className = 'profile-item-layout';
      tag.textContent = p.layoutId || 'ansi-60';

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn btn-secondary btn-xs';
      del.textContent = 'Delete';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        const next = loadProfiles();
        next.splice(idx, 1);
        saveProfiles(next);
        renderProfiles();
      });

      item.appendChild(dots);
      item.appendChild(name);
      item.appendChild(tag);
      item.appendChild(del);

      item.addEventListener('click', () => {
        pushUndo();
        colorsById = applyProfileToLayout(p, getLayout());
        renderer.updateColors(getScaledColors());
        if (autoPushCheck.checked) pushNow();
        onLog(`Loaded profile: ${p.name}`);
      });

      profileListEl.appendChild(item);
    });
  }

  colorPicker.addEventListener('input', () => {
    paintColor = hexToRgb(colorPicker.value);
    highlightSwatches();
  });

  swatchesEl.addEventListener('click', (e) => {
    const sw = e.target.closest('.swatch');
    if (!sw) return;
    colorPicker.value = sw.dataset.color;
    paintColor = hexToRgb(sw.dataset.color);
    highlightSwatches();
  });

  fillBtn.addEventListener('click', () => {
    pushUndo();
    for (const node of getLayout().nodes) colorsById[node.id] = { ...paintColor };
    renderer.updateColors(getScaledColors());
    if (autoPushCheck.checked) pushNow();
  });

  importSyncBtn.addEventListener('click', () => {
    pushUndo();
    const sync = getSyncColors();
    for (const node of getLayout().nodes) {
      colorsById[node.id] = sync[node.id] ? { ...sync[node.id] } : { r: 0, g: 0, b: 0 };
    }
    renderer.updateColors(getScaledColors());
    if (autoPushCheck.checked) pushNow();
    onLog('Imported active Software sync colors into painter');
  });

  clearBtn.addEventListener('click', () => {
    pushUndo();
    for (const node of getLayout().nodes) colorsById[node.id] = { r: 0, g: 0, b: 0 };
    renderer.updateColors(getScaledColors());
    if (autoPushCheck.checked) pushNow();
  });

  undoBtn.addEventListener('click', () => {
    if (undoStack.length === 0) return;
    colorsById = undoStack.pop();
    renderer.updateColors(getScaledColors());
    if (autoPushCheck.checked) pushNow();
  });

  brightSlider.addEventListener('input', () => {
    brightVal.textContent = brightSlider.value;
    renderer.updateColors(getScaledColors());
    if (autoPushCheck.checked) pushNow();
  });

  pushBtn.addEventListener('click', pushNow);

  genToggle.addEventListener('click', () => {
    const open = genBody.style.display !== 'none';
    genBody.style.display = open ? 'none' : 'block';
    genArrow.textContent = open ? '›' : '⌄';
  });

  genBtn.addEventListener('click', () => runGenerator(lastSeed));
  rerollBtn.addEventListener('click', () => runGenerator(Date.now() + Math.floor(Math.random() * 10000)));
  surpriseBtn.addEventListener('click', () => {
    genStyleSelect.value = GENERATOR_STYLES[Math.floor(Math.random() * GENERATOR_STYLES.length)];
    genDirSelect.value = GENERATOR_DIRECTIONS[Math.floor(Math.random() * GENERATOR_DIRECTIONS.length)];
    runGenerator(Date.now() + Math.floor(Math.random() * 10000));
  });

  profileSaveBtn.addEventListener('click', () => {
    const name = profileNameInput.value.trim() || `Preset ${new Date().toLocaleTimeString()}`;
    const layout = getLayout();
    const profile = {
      schemaVersion: 2,
      name,
      layoutId: layout.id,
      deviceKind: layout.kind,
      colorsById: JSON.parse(JSON.stringify(colorsById)),
      nodesSnapshot: layout.nodes.map(n => ({ nx: n.nx, ny: n.ny, color: colorsById[n.id] || { r: 0, g: 0, b: 0 } })),
      createdAt: Date.now()
    };
    const next = loadProfiles();
    next.unshift(profile);
    saveProfiles(next);
    profileNameInput.value = '';
    renderProfiles();
    onLog(`Saved profile: ${name}`);
  });

  profileExportBtn.addEventListener('click', () => {
    const layout = getLayout();
    const data = JSON.stringify({
      schemaVersion: 2,
      layoutId: layout.id,
      deviceKind: layout.kind,
      colorsById
    }, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `kaicap-${layout.id}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  profileImportInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      pushUndo();
      colorsById = applyProfileToLayout(parsed, getLayout());
      renderer.updateColors(getScaledColors());
      if (autoPushCheck.checked) pushNow();
      onLog(`Imported profile from ${file.name}`);
    } catch (err) {
      onLog(`Import failed: ${err.message}`);
    }
    profileImportInput.value = '';
  });

  populateGeneratorSelects();
  highlightSwatches();
  renderProfiles();

  function refreshBrightness() {
    const scaled = getScaledColors();
    renderer.updateColors(scaled);
    if (autoPushCheck.checked) onPushColors(scaled);
    return scaled;
  }

  return { setLayout, getScaledColors, refreshBrightness };
}
