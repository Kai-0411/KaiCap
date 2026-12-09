// SPDX-License-Identifier: GPL-2.0-only

import { hexToRgb, rgbToHex, clampByte } from '../core/color-codec.js';
import { loadProfiles, saveProfiles, applyProfileToLayout } from '../core/storage.js';
import { createBackgroundLoop } from '../core/bg-ticker.js';
import { generateCustomPreset, GENERATOR_STYLES, GENERATOR_DIRECTIONS } from '../effects/index.js';
import { DeviceRenderer } from './device-renderer.js?v=6';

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
  'left-edge': 'Left Edge',
  'zone-1': 'Zone 1 (Left)',
  'zone-2': 'Zone 2 (Mid-Left)',
  'zone-3': 'Zone 3 (Mid-Right)',
  'zone-4': 'Zone 4 (Numpad)'
};

/**
 * Custom per-key / per-zone painter, zone chips, generator, and semantic-ID profile manager.
 */
export function initCustomPanel({
  stageEl,
  zoneChipsEl,
  selectCountEl,
  paintHeadingEl = null,
  modeBadgeEl = null,
  colorPicker,
  swatchesEl,
  paintBrightSlider,
  paintBrightVal,
  paintBrightPreview,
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
  animAddBtn,
  animDupBtn,
  animDelBtn,
  animPlayBtn,
  animFpsSlider,
  animFpsVal,
  animFrameBrightSlider,
  animFrameBrightVal,
  animFrameMeta,
  animFramesStrip,
  getLayout,
  getSyncColors,
  getMasterBrightness = null,
  onPushColors,
  onLog
}) {
  let frames = [{}];
  let frameBrightness = [100];
  let activeFrameIdx = 0;
  let colorsById = frames[0];
  let undoStack = [];
  let basePaintColor = hexToRgb(colorPicker.value);
  let paintColor = { ...basePaintColor };
  let lastSeed = Date.now();
  let animLoop = null;
  let animPlaying = false;
  let dragFromIdx = null;

  function perceptualScale(pct, gamma = 2.0) {
    const norm = Math.max(0, Math.min(1, Number(pct) / 100));
    if (norm <= 0) return 0;
    return Math.pow(norm, gamma);
  }

  function updatePaintColorFromBase() {
    const pct = Number(paintBrightSlider?.value ?? 100);
    const scale = perceptualScale(pct, 1.6);
    paintColor = {
      r: basePaintColor.r > 0 ? Math.max(1, clampByte(basePaintColor.r * scale)) : 0,
      g: basePaintColor.g > 0 ? Math.max(1, clampByte(basePaintColor.g * scale)) : 0,
      b: basePaintColor.b > 0 ? Math.max(1, clampByte(basePaintColor.b * scale)) : 0
    };
    if (paintBrightPreview) {
      paintBrightPreview.style.backgroundColor = `rgb(${paintColor.r}, ${paintColor.g}, ${paintColor.b})`;
    }
  }

  const renderer = new DeviceRenderer(stageEl, {
    mode: 'painter',
    onPaintStart: () => pushUndo(),
    onPaintNode: (id) => {
      const layout = getLayout();
      if (layout.id === 'laptop-4zone') {
        const target = layout.nodes.find(n => n.id === id);
        if (target) {
          for (const sibling of layout.nodes) {
            if (sibling.ledIndex === target.ledIndex) colorsById[sibling.id] = { ...paintColor };
          }
        }
      } else {
        colorsById[id] = { ...paintColor };
      }
      renderer.updateColors(getScaledColors());
      if (autoPushCheck.checked) pushNow();
    },
    onPaintEnd: () => {
      if (autoPushCheck.checked) pushNow();
    },
    onPickColor: (id) => {
      const c = colorsById[id];
      if (!c) return;
      basePaintColor = { ...c };
      if (paintBrightSlider && paintBrightVal) {
        paintBrightSlider.value = '100';
        paintBrightVal.textContent = '100';
      }
      updatePaintColorFromBase();
      colorPicker.value = rgbToHex(c.r, c.g, c.b);
      highlightSwatches();
      onLog(`Sampled ${id}: ${colorPicker.value.toUpperCase()}`);
    }
  });

  function pushUndo() {
    undoStack.push(JSON.parse(JSON.stringify(colorsById)));
    if (undoStack.length > 30) undoStack.shift();
  }

  function syncActiveFrameRef() {
    frames[activeFrameIdx] = colorsById;
  }

  function pickFramePreviewColor(frameObj) {
    for (const c of Object.values(frameObj || {})) {
      if (c && (c.r > 15 || c.g > 15 || c.b > 15)) {
        return `rgb(${c.r},${c.g},${c.b})`;
      }
    }
    return '#1d1d20';
  }

  function renderFramesStrip() {
    if (animFrameMeta) {
      animFrameMeta.textContent = `Frame ${activeFrameIdx + 1} / ${frames.length}`;
    }
    if (animDelBtn) {
      animDelBtn.disabled = frames.length <= 1;
    }
    if (animPlayBtn) {
      animPlayBtn.textContent = animPlaying ? 'Stop' : 'Play';
      animPlayBtn.disabled = frames.length <= 1 && !animPlaying;
    }
    if (!animFramesStrip) return;
    animFramesStrip.innerHTML = '';
    frames.forEach((f, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.draggable = true;
      btn.className = `anim-frame-pill${idx === activeFrameIdx ? ' active' : ''}`;
      const dot = document.createElement('span');
      dot.className = 'anim-frame-dot';
      dot.style.backgroundColor = pickFramePreviewColor(f);
      const label = document.createElement('span');
      label.textContent = `F${idx + 1}`;
      btn.appendChild(dot);
      btn.appendChild(label);
      btn.addEventListener('click', () => {
        selectFrame(idx);
      });
      btn.addEventListener('dragstart', (e) => {
        dragFromIdx = idx;
        btn.classList.add('dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', String(idx));
        }
      });
      btn.addEventListener('dragover', (e) => {
        if (dragFromIdx === null || dragFromIdx === idx) return;
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
        btn.classList.add('drag-over');
      });
      btn.addEventListener('dragleave', () => {
        btn.classList.remove('drag-over');
      });
      btn.addEventListener('drop', (e) => {
        e.preventDefault();
        btn.classList.remove('drag-over');
        const from = dragFromIdx;
        dragFromIdx = null;
        if (from === null || from === idx || from < 0 || from >= frames.length) return;
        stopAnimation();
        const activeRef = frames[activeFrameIdx];
        const [moved] = frames.splice(from, 1);
        const [movedBr] = frameBrightness.splice(from, 1);
        frames.splice(idx, 0, moved);
        frameBrightness.splice(idx, 0, movedBr ?? 100);
        const nextActive = frames.indexOf(activeRef);
        selectFrame(nextActive >= 0 ? nextActive : idx);
      });
      btn.addEventListener('dragend', () => {
        dragFromIdx = null;
        animFramesStrip.querySelectorAll('.anim-frame-pill').forEach((el) => {
          el.classList.remove('dragging', 'drag-over');
        });
      });
      animFramesStrip.appendChild(btn);
    });
  }

  function syncFrameBrightUi() {
    const br = Number(frameBrightness[activeFrameIdx] ?? 100);
    if (animFrameBrightSlider) animFrameBrightSlider.value = String(br);
    if (animFrameBrightVal) animFrameBrightVal.textContent = String(br);
  }

  function selectFrame(idx, { push = true } = {}) {
    if (idx < 0 || idx >= frames.length) return;
    activeFrameIdx = idx;
    colorsById = frames[activeFrameIdx];
    syncFrameBrightUi();
    renderer.updateColors(getScaledColors());
    renderFramesStrip();
    if (push && autoPushCheck.checked && !animPlaying) pushNow();
  }

  function stopAnimation() {
    if (animLoop) {
      animLoop.stop();
      animLoop = null;
    }
    if (animPlaying) {
      animPlaying = false;
      renderFramesStrip();
    }
  }

  function startAnimation() {
    stopAnimation();
    if (frames.length <= 1) {
      onLog('Add at least 2 frames to play a custom animation');
      return;
    }
    animPlaying = true;
    renderFramesStrip();
    const fps = Math.max(1, Math.min(20, Number(animFpsSlider?.value || 6)));
    const intervalMs = Math.max(40, Math.round(1000 / fps));
    let lastTick = 0;

    animLoop = createBackgroundLoop((now) => {
      if (!animPlaying || frames.length <= 1) return;
      if (now - lastTick < intervalMs - 4) return;
      lastTick = now;
      const nextIdx = (activeFrameIdx + 1) % frames.length;
      activeFrameIdx = nextIdx;
      colorsById = frames[activeFrameIdx];
      const hwScaled = getScaledColors({ gamma: 2.0 });
      const screenScaled = getScaledColors({ gamma: 1.0 });
      if (typeof document === 'undefined' || !document.hidden) {
        syncFrameBrightUi();
        renderer.updateColors(screenScaled);
        renderFramesStrip();
      }
      onPushColors(hwScaled, screenScaled);
    }, 16);
  }

  function getScaledColors({ gamma = 1.0 } = {}) {
    const masterScale = typeof getMasterBrightness === 'function' ? Number(getMasterBrightness()) : 1;
    const frameScale = perceptualScale(frameBrightness[activeFrameIdx] ?? 100, gamma);
    const scale = (Number(brightSlider.value) / 100) * frameScale * Math.max(0, Math.min(1, masterScale));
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
    onPushColors(getScaledColors({ gamma: 2.0 }), getScaledColors({ gamma: 1.0 }));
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

    const is4Zone = layout.id === 'laptop-4zone' || layout.chassis?.modeKind === '4zone';
    const isPerKeyKb = layout.kind === 'keyboard' && !is4Zone;
    if (paintHeadingEl) {
      paintHeadingEl.textContent = isPerKeyKb
        ? 'Click or drag individual keys (right-click to sample)'
        : 'Click or drag to paint zones (right-click to sample)';
    }
    if (modeBadgeEl) {
      modeBadgeEl.classList.remove('mode-badge--4zone', 'mode-badge--perkey');
      if (is4Zone) {
        modeBadgeEl.textContent = '4-Zone Mode';
        modeBadgeEl.classList.add('mode-badge--4zone');
      } else if (isPerKeyKb) {
        modeBadgeEl.textContent = `Per-Key Mode (${layout.nodes.length} LEDs)`;
        modeBadgeEl.classList.add('mode-badge--perkey');
      } else {
        modeBadgeEl.textContent = `Zone Mode (${layout.nodes.length} LEDs)`;
      }
    }
    selectCountEl.textContent = is4Zone
      ? `4 zones · ${layout.nodes.length} keys`
      : (isPerKeyKb ? `${layout.nodes.length} keys` : `${layout.nodes.length} zones`);
  }

  function setLayout(layout) {
    frames = frames.map((f) => {
      const next = {};
      for (const node of layout.nodes) {
        next[node.id] = f[node.id] ? { ...f[node.id] } : { r: 0, g: 0, b: 0 };
      }
      return next;
    });
    colorsById = frames[activeFrameIdx] || frames[0];
    renderer.setLayout(layout);
    renderer.updateColors(getScaledColors());
    renderZoneChips();
    renderFramesStrip();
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
    syncActiveFrameRef();
    renderer.updateColors(getScaledColors());
    renderFramesStrip();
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
        stopAnimation();
        pushUndo();
        if (Array.isArray(p.frames) && p.frames.length > 0) {
          const layout = getLayout();
          frames = p.frames.map(f => applyProfileToLayout({ ...p, colorsById: f }, layout));
          frameBrightness = Array.isArray(p.frameBrightness) && p.frameBrightness.length === frames.length
            ? p.frameBrightness.map(v => Number(v ?? 100))
            : frames.map(() => 100);
          activeFrameIdx = 0;
          colorsById = frames[0];
          if (p.animFps && animFpsSlider && animFpsVal) {
            animFpsSlider.value = String(p.animFps);
            animFpsVal.textContent = String(p.animFps);
          }
        } else {
          colorsById = applyProfileToLayout(p, getLayout());
          frames = [colorsById];
          frameBrightness = [100];
          activeFrameIdx = 0;
        }
        syncFrameBrightUi();
        renderer.updateColors(getScaledColors());
        renderFramesStrip();
        if (autoPushCheck.checked) pushNow();
        onLog(`Loaded profile: ${p.name}${frames.length > 1 ? ` (${frames.length} frames)` : ''}`);
      });

      profileListEl.appendChild(item);
    });
  }

  colorPicker.addEventListener('input', () => {
    basePaintColor = hexToRgb(colorPicker.value);
    updatePaintColorFromBase();
    highlightSwatches();
  });

  swatchesEl.addEventListener('click', (e) => {
    const sw = e.target.closest('.swatch');
    if (!sw) return;
    colorPicker.value = sw.dataset.color;
    basePaintColor = hexToRgb(sw.dataset.color);
    updatePaintColorFromBase();
    highlightSwatches();
  });

  paintBrightSlider?.addEventListener('input', () => {
    if (paintBrightVal) paintBrightVal.textContent = paintBrightSlider.value;
    updatePaintColorFromBase();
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
    syncActiveFrameRef();
    renderer.updateColors(getScaledColors());
    renderFramesStrip();
    if (autoPushCheck.checked) pushNow();
  });

  animAddBtn?.addEventListener('click', () => {
    stopAnimation();
    const blank = {};
    for (const node of getLayout().nodes) blank[node.id] = { r: 0, g: 0, b: 0 };
    frames.splice(activeFrameIdx + 1, 0, blank);
    frameBrightness.splice(activeFrameIdx + 1, 0, 100);
    selectFrame(activeFrameIdx + 1);
  });

  animDupBtn?.addEventListener('click', () => {
    stopAnimation();
    const copy = JSON.parse(JSON.stringify(colorsById));
    frames.splice(activeFrameIdx + 1, 0, copy);
    frameBrightness.splice(activeFrameIdx + 1, 0, Number(frameBrightness[activeFrameIdx] ?? 100));
    selectFrame(activeFrameIdx + 1);
  });

  animDelBtn?.addEventListener('click', () => {
    if (frames.length <= 1) return;
    stopAnimation();
    frames.splice(activeFrameIdx, 1);
    frameBrightness.splice(activeFrameIdx, 1);
    const nextIdx = Math.min(activeFrameIdx, frames.length - 1);
    selectFrame(nextIdx);
  });

  animFrameBrightSlider?.addEventListener('input', () => {
    const val = Number(animFrameBrightSlider.value);
    frameBrightness[activeFrameIdx] = val;
    if (animFrameBrightVal) animFrameBrightVal.textContent = String(val);
    const screenScaled = getScaledColors({ gamma: 1.0 });
    renderer.updateColors(screenScaled);
    if (autoPushCheck.checked && !animPlaying) onPushColors(getScaledColors({ gamma: 2.0 }), screenScaled);
  });

  animPlayBtn?.addEventListener('click', () => {
    if (animPlaying) stopAnimation();
    else startAnimation();
  });

  animFpsSlider?.addEventListener('input', () => {
    if (animFpsVal) animFpsVal.textContent = animFpsSlider.value;
    if (animPlaying) startAnimation();
  });

  brightSlider.addEventListener('input', () => {
    brightVal.textContent = brightSlider.value;
    renderer.updateColors(getScaledColors());
    if (autoPushCheck.checked) pushNow();
  });

  pushBtn.addEventListener('click', pushNow);

  genToggle.addEventListener('click', () => {
    const isOpen = genBody.style.display !== 'none';
    const nextOpen = !isOpen;
    genBody.style.display = nextOpen ? 'block' : 'none';
    genArrow.textContent = nextOpen ? '⌄' : '›';
    genToggle.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    if (nextOpen) genBody.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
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
      schemaVersion: 3,
      name,
      layoutId: layout.id,
      deviceKind: layout.kind,
      colorsById: JSON.parse(JSON.stringify(colorsById)),
      frames: frames.length > 1 ? JSON.parse(JSON.stringify(frames)) : undefined,
      frameBrightness: frames.length > 1 ? [...frameBrightness] : undefined,
      animFps: frames.length > 1 ? Number(animFpsSlider?.value || 6) : undefined,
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
      schemaVersion: 3,
      layoutId: layout.id,
      deviceKind: layout.kind,
      colorsById,
      frames: frames.length > 1 ? frames : undefined,
      frameBrightness: frames.length > 1 ? frameBrightness : undefined,
      animFps: frames.length > 1 ? Number(animFpsSlider?.value || 6) : undefined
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
      stopAnimation();
      pushUndo();
      if (Array.isArray(parsed.frames) && parsed.frames.length > 0) {
        const layout = getLayout();
        frames = parsed.frames.map(f => applyProfileToLayout({ ...parsed, colorsById: f }, layout));
        frameBrightness = Array.isArray(parsed.frameBrightness) && parsed.frameBrightness.length === frames.length
          ? parsed.frameBrightness.map(v => Number(v ?? 100))
          : frames.map(() => 100);
        activeFrameIdx = 0;
        colorsById = frames[0];
        if (parsed.animFps && animFpsSlider && animFpsVal) {
          animFpsSlider.value = String(parsed.animFps);
          animFpsVal.textContent = String(parsed.animFps);
        }
      } else {
        colorsById = applyProfileToLayout(parsed, getLayout());
        frames = [colorsById];
        frameBrightness = [100];
        activeFrameIdx = 0;
      }
      syncFrameBrightUi();
      renderer.updateColors(getScaledColors());
      renderFramesStrip();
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
  renderFramesStrip();

  function refreshBrightness() {
    const screenScaled = getScaledColors({ gamma: 1.0 });
    renderer.updateColors(screenScaled);
    if (autoPushCheck.checked && !animPlaying) onPushColors(getScaledColors({ gamma: 2.0 }), screenScaled);
    return screenScaled;
  }

  return { setLayout, getScaledColors, refreshBrightness, stopAnimation };
}
