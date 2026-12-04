// SPDX-License-Identifier: GPL-2.0-only

import { DeviceRenderer } from './device-renderer.js?v=6';
import {
  MATRIX_PRESETS,
  MAX_HARDWARE_SLOT,
  buildPresetKeyMap,
  findLogicalNodesForSlot,
  getDefaultSlotForNode,
  resolveEffectiveSlots,
  sanitizeKeyMap
} from '../core/key-remap.js';

/**
 * Interactive Key Matrix Remapper dialog supporting single-slot hardware probing,
 * click-to-bind wizard, 2-key swap mode, manual slot assignment, and OpenRGB matrix presets.
 */
export function initKeyRemapper({
  dialog,
  openBtn,
  tweaksOpenBtn,
  closeBtn,
  summaryBadge,
  metaEl,
  modeButtons,
  selectedLabelEl,
  selectedDefaultEl,
  slotInput,
  slotDecBtn,
  slotIncBtn,
  flashSelectedBtn,
  probeInput,
  probeDecBtn,
  probeIncBtn,
  probePulseBtn,
  probeNextBtn,
  probeClearBtn,
  probeStatusEl,
  stageEl,
  presetSelect,
  applyPresetBtn,
  testWaveBtn,
  resetBtn,
  getState,
  onSaveKeyMap,
  onProbeSlot,
  onTestWave,
  onRestoreLighting,
  onLog
}) {
  let clickMode = 'edit'; // 'edit' | 'bind' | 'swap'
  let selectedNodeId = null;
  let swapSourceId = null;
  let activeProbeSlot = null;
  let waveRunning = false;

  if (presetSelect) {
    presetSelect.innerHTML = '';
    for (const p of MATRIX_PRESETS) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.label;
      presetSelect.appendChild(opt);
    }
  }

  const renderer = new DeviceRenderer(stageEl, {
    mode: 'remapper',
    showSublabels: true,
    onSelectNode: (nodeId) => handleNodeClick(nodeId)
  });

  function updateSummaryBadge() {
    const { keyMap } = getState();
    const count = keyMap ? Object.keys(keyMap).length : 0;
    if (summaryBadge) {
      summaryBadge.textContent = count > 0 ? `${count} mapped` : 'Default';
    }
    return count;
  }

  function setClickMode(nextMode) {
    clickMode = ['edit', 'bind', 'swap'].includes(nextMode) ? nextMode : 'edit';
    if (clickMode !== 'swap') swapSourceId = null;
    modeButtons.forEach(btn => {
      const active = btn.dataset.remapMode === clickMode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (clickMode === 'bind' && dialog?.open && activeProbeSlot === null) {
      pulseProbe(Number(probeInput?.value || 0));
    }
    render();
  }

  function buildUpdatedMap(mutatorFn) {
    const { layout, driver, keyMap } = getState();
    const draft = { ...sanitizeKeyMap(keyMap) };
    mutatorFn(draft, layout, driver);
    // Prune entries that match default slot
    const clean = {};
    layout.nodes.forEach((node, idx) => {
      const def = getDefaultSlotForNode(node, idx, driver);
      if (draft[node.id] !== undefined && draft[node.id] !== def) {
        clean[node.id] = draft[node.id];
      }
    });
    onSaveKeyMap(clean);
    render();
  }

  async function pulseProbe(rawSlot) {
    const slot = Math.max(0, Math.min(MAX_HARDWARE_SLOT, Math.round(Number(rawSlot) || 0)));
    activeProbeSlot = slot;
    if (probeInput) probeInput.value = String(slot);
    render();
    try {
      await onProbeSlot(slot);
    } catch (err) {
      onLog(`Slot probe failed: ${err.message}`);
    }
  }

  function handleNodeClick(nodeId) {
    const { layout, driver, keyMap } = getState();
    const entries = resolveEffectiveSlots(layout, keyMap, driver);
    const entry = entries.find(e => e.node.id === nodeId);
    if (!entry) return;

    if (clickMode === 'bind') {
      const probeSlot = Math.max(0, Math.min(MAX_HARDWARE_SLOT, Math.round(Number(probeInput?.value || 0))));
      selectedNodeId = nodeId;
      buildUpdatedMap((draft) => {
        draft[nodeId] = probeSlot;
      });
      onLog(`Mapped key "${entry.node.label}" -> hardware slot #${probeSlot}`);
      // Auto-advance probe to next hardware slot for fast board walk-through
      const nextSlot = Math.min(MAX_HARDWARE_SLOT, probeSlot + 1);
      pulseProbe(nextSlot);
      return;
    }

    if (clickMode === 'swap') {
      if (!swapSourceId) {
        swapSourceId = nodeId;
        selectedNodeId = nodeId;
        onLog(`Select a second key to swap slots with "${entry.node.label}" (#${entry.effectiveSlot})`);
        render();
        return;
      }
      if (swapSourceId === nodeId) {
        swapSourceId = null;
        render();
        return;
      }
      const sourceEntry = entries.find(e => e.node.id === swapSourceId);
      if (sourceEntry) {
        const slotA = sourceEntry.effectiveSlot;
        const slotB = entry.effectiveSlot;
        buildUpdatedMap((draft) => {
          draft[sourceEntry.node.id] = slotB;
          draft[entry.node.id] = slotA;
        });
        onLog(`Swapped "${sourceEntry.node.label}" (#${slotA}) <-> "${entry.node.label}" (#${slotB})`);
      }
      swapSourceId = null;
      selectedNodeId = nodeId;
      render();
      return;
    }

    // Default 'edit' mode: select key & inspect
    selectedNodeId = nodeId;
    render();
  }

  function render() {
    const { layout, driver, keyMap, activeDevice } = getState();
    const count = updateSummaryBadge();
    if (!dialog?.open) return;

    if (!renderer.layout || renderer.layout.id !== layout.id) {
      renderer.setLayout(layout);
    }

    if (metaEl) {
      const hwLabel = activeDevice ? 'USB connected' : 'Offline preview';
      metaEl.textContent = `${driver?.name || 'Driver'} · ${layout.name} · ${count} custom · ${hwLabel}`;
    }

    const entries = resolveEffectiveSlots(layout, keyMap, driver);
    if (!selectedNodeId || !entries.some(e => e.node.id === selectedNodeId)) {
      selectedNodeId = entries[0]?.node?.id || null;
    }

    const selectedEntry = entries.find(e => e.node.id === selectedNodeId);
    if (selectedEntry) {
      if (selectedLabelEl) {
        selectedLabelEl.textContent = clickMode === 'swap' && swapSourceId === selectedEntry.node.id
          ? `${selectedEntry.node.label} (pick 2nd key...)`
          : `${selectedEntry.node.label} (${selectedEntry.node.id})`;
      }
      if (selectedDefaultEl) {
        selectedDefaultEl.textContent = `Default #${selectedEntry.defaultSlot}`;
      }
      if (slotInput) slotInput.value = String(selectedEntry.effectiveSlot);
    }

    const probeVal = activeProbeSlot !== null ? activeProbeSlot : Number(probeInput?.value || 0);
    const probedNodeIds = activeProbeSlot !== null
      ? findLogicalNodesForSlot(activeProbeSlot, layout, keyMap, driver)
      : [];

    if (probeStatusEl) {
      if (activeProbeSlot === null) {
        probeStatusEl.textContent = 'Click Pulse LED or Next slot to light 1 physical LED on your device.';
      } else if (probedNodeIds.length > 0) {
        const names = probedNodeIds
          .map(id => entries.find(e => e.node.id === id)?.node.label || id)
          .join(', ');
        probeStatusEl.textContent = `Probing slot #${activeProbeSlot} -> currently bound to: ${names}`;
      } else {
        probeStatusEl.textContent = `Probing slot #${activeProbeSlot} -> unmapped on ${layout.name}`;
      }
    }

    const colorsById = {};
    const customIds = [];
    const sublabels = {};
    const selectedSet = new Set([selectedNodeId, swapSourceId].filter(Boolean));
    for (const e of entries) {
      if (e.overridden) customIds.push(e.node.id);
      sublabels[e.node.id] = `#${e.effectiveSlot}`;
      if (probedNodeIds.includes(e.node.id)) {
        colorsById[e.node.id] = { r: 0, g: 229, b: 255 };
      } else if (selectedSet.has(e.node.id)) {
        colorsById[e.node.id] = { r: 194, g: 75, b: 14 };
      } else if (e.overridden) {
        colorsById[e.node.id] = { r: 30, g: 75, b: 55 };
      } else {
        colorsById[e.node.id] = { r: 28, g: 30, b: 36 };
      }
    }

    renderer.updateColors(colorsById);
    renderer.setNodeStates({
      selectedIds: [selectedNodeId, swapSourceId].filter(Boolean),
      customIds,
      probedIds: probedNodeIds,
      sublabels
    });

    void probeVal;
  }

  function openDialog() {
    activeProbeSlot = null;
    swapSourceId = null;
    dialog.showModal();
    render();
  }

  openBtn?.addEventListener('click', openDialog);
  tweaksOpenBtn?.addEventListener('click', () => {
    const tweaksDlg = tweaksOpenBtn.closest('dialog');
    if (tweaksDlg?.open) tweaksDlg.close();
    openDialog();
  });

  function closeAndRestore() {
    activeProbeSlot = null;
    swapSourceId = null;
    if (dialog.open) dialog.close();
    onRestoreLighting();
  }

  closeBtn?.addEventListener('click', closeAndRestore);
  dialog?.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeAndRestore();
  });
  dialog?.addEventListener('click', (e) => {
    if (e.target === dialog) closeAndRestore();
  });

  modeButtons.forEach(btn => {
    btn.addEventListener('click', () => setClickMode(btn.dataset.remapMode));
  });

  function setSelectedSlot(rawSlot) {
    if (!selectedNodeId) return;
    const clamped = Math.max(0, Math.min(MAX_HARDWARE_SLOT, Math.round(Number(rawSlot) || 0)));
    buildUpdatedMap((draft) => {
      draft[selectedNodeId] = clamped;
    });
  }

  slotInput?.addEventListener('change', () => setSelectedSlot(slotInput.value));
  slotDecBtn?.addEventListener('click', () => setSelectedSlot(Number(slotInput?.value || 0) - 1));
  slotIncBtn?.addEventListener('click', () => setSelectedSlot(Number(slotInput?.value || 0) + 1));

  flashSelectedBtn?.addEventListener('click', () => {
    const slot = Number(slotInput?.value || 0);
    pulseProbe(slot);
  });

  probePulseBtn?.addEventListener('click', () => pulseProbe(Number(probeInput?.value || 0)));
  probeDecBtn?.addEventListener('click', () => pulseProbe(Math.max(0, Number(probeInput?.value || 0) - 1)));
  probeIncBtn?.addEventListener('click', () => pulseProbe(Math.min(MAX_HARDWARE_SLOT, Number(probeInput?.value || 0) + 1)));
  probeNextBtn?.addEventListener('click', () => {
    const base = activeProbeSlot === null ? Number(probeInput?.value || 0) : Number(probeInput?.value || 0) + 1;
    pulseProbe(Math.min(MAX_HARDWARE_SLOT, base));
  });
  probeInput?.addEventListener('change', () => {
    const clamped = Math.max(0, Math.min(MAX_HARDWARE_SLOT, Math.round(Number(probeInput.value) || 0)));
    probeInput.value = String(clamped);
    if (activeProbeSlot !== null) pulseProbe(clamped);
  });
  probeClearBtn?.addEventListener('click', () => {
    activeProbeSlot = null;
    onRestoreLighting();
    render();
  });

  applyPresetBtn?.addEventListener('click', () => {
    const { layout, driver } = getState();
    const presetId = presetSelect?.value || 'default';
    const nextMap = buildPresetKeyMap(presetId, layout, driver);
    onSaveKeyMap(nextMap);
    const label = MATRIX_PRESETS.find(p => p.id === presetId)?.label || presetId;
    onLog(`Applied key matrix preset: ${label} (${Object.keys(nextMap).length} custom overrides)`);
    render();
    onRestoreLighting();
  });

  testWaveBtn?.addEventListener('click', async () => {
    if (waveRunning) return;
    waveRunning = true;
    testWaveBtn.disabled = true;
    activeProbeSlot = null;
    try {
      await onTestWave((colorsById) => {
        if (dialog?.open) renderer.updateColors(colorsById);
      });
    } finally {
      waveRunning = false;
      testWaveBtn.disabled = false;
      render();
      onRestoreLighting();
    }
  });

  resetBtn?.addEventListener('click', () => {
    onSaveKeyMap({});
    activeProbeSlot = null;
    swapSourceId = null;
    onLog('Reset key matrix map to driver default');
    render();
    onRestoreLighting();
  });

  return {
    render,
    updateSummaryBadge,
    setClickMode
  };
}
