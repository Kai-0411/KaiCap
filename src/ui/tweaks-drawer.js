// SPDX-License-Identifier: GPL-2.0-only

/**
 * Self-service Compatibility & Tweaks <dialog> allowing users to tune HID framing and inspect collections.
 */
export function initTweaksDrawer({
  dialog,
  openBtn,
  closeBtn,
  summaryBadge,
  envStatusEl,
  collectionsEl,
  guardrailsEl,
  inputs,
  actions,
  getState,
  onLog
}) {
  function render() {
    const { activeDriver, activeDevice, effectiveConfig, collections, broadenPickerFilter } = getState();
    const hidSupported = typeof navigator !== 'undefined' && 'hid' in navigator;
    const secureOk = Boolean(globalThis.isSecureContext);

    if (summaryBadge) {
      if (!hidSupported) {
        summaryBadge.textContent = 'No WebHID';
      } else if (activeDriver?.id === 'mk1300-v2' && effectiveConfig?.userLightSlot === 20) {
        summaryBadge.textContent = 'Mode 20';
      } else if (activeDevice) {
        summaryBadge.textContent = `${effectiveConfig.reportType} · ${effectiveConfig.packetLength}B`;
      } else {
        summaryBadge.textContent = 'Default';
      }
    }

    if (envStatusEl) {
      envStatusEl.textContent = `WebHID: ${hidSupported ? 'Supported' : 'Unsupported (use Chrome, Edge, or Opera)'} · Secure context: ${secureOk ? 'Yes' : 'No'}`;
    }

    if (collectionsEl) {
      if (!collections || collections.length === 0) {
        collectionsEl.textContent = activeDevice
          ? 'Connected device did not expose HID collection details.'
          : 'Connect a physical USB device to inspect its advertised HID collections and report byte lengths.';
      } else {
        collectionsEl.innerHTML = '';
        collections.forEach(c => {
          const line = document.createElement('div');
          const outList = c.outputReports.map(r => `id=${r.reportId}:${r.bytes}B`).join(', ') || 'none';
          const featList = c.featureReports.map(r => `id=${r.reportId}:${r.bytes}B`).join(', ') || 'none';
          line.textContent = `#${c.index} usagePage=${c.usagePageHex} usage=${c.usageHex} | out=[${outList}] feat=[${featList}]`;
          collectionsEl.appendChild(line);
        });
      }
    }

    if (guardrailsEl) {
      const rules = activeDriver?.blockedCommands || [];
      guardrailsEl.textContent = rules.length > 0
        ? rules.map(r => `${r.id}: ${r.reason}`).join(' | ')
        : 'Bootloader / reset packets remain locked when hardware drivers are active.';
    }

    const cfg = effectiveConfig || activeDriver?.defaultTransport || {};
    inputs.reportType.value = cfg.reportType || 'output';
    inputs.reportId.value = String(cfg.reportId ?? 0);
    inputs.packetLength.value = String(cfg.packetLength ?? 64);
    inputs.packetDelayMs.value = String(cfg.packetDelayMs ?? 2);
    inputs.colorOrder.value = cfg.colorOrder || 'RGB';
    inputs.userLightSlot.checked = (cfg.userLightSlot === 20);
    inputs.userLightSlotWrap.style.display = activeDriver?.capabilities?.supportsUserLightSlot ? 'flex' : 'none';
    inputs.broadenFilter.checked = Boolean(broadenPickerFilter);

    const tpl = cfg.customTemplate || {};
    if (inputs.tplEnabled) inputs.tplEnabled.checked = Boolean(tpl.enabled);
    if (inputs.tplHex) inputs.tplHex.value = tpl.template || '';
    if (inputs.tplRepeat) inputs.tplRepeat.checked = Boolean(tpl.repeatPerLed);
    if (inputs.tplChecksum) inputs.tplChecksum.value = tpl.checksum || 'none';

    const noDevice = !activeDevice;
    const offlineTip = noDevice ? 'Connect a physical USB device first' : '';
    [actions.autoFillBtn, actions.testLedBtn, actions.probeProtocolsBtn].forEach(btn => {
      if (!btn) return;
      btn.disabled = noDevice;
      btn.title = offlineTip;
    });
  }

  function collectPartialTweaks() {
    const partial = {
      reportType: inputs.reportType.value,
      reportId: Number(inputs.reportId.value),
      packetLength: Number(inputs.packetLength.value),
      packetDelayMs: Number(inputs.packetDelayMs.value),
      colorOrder: inputs.colorOrder.value,
      userLightSlot: inputs.userLightSlot.checked ? 20 : 16
    };
    if (inputs.tplHex) {
      partial.customTemplate = {
        enabled: Boolean(inputs.tplEnabled?.checked),
        template: String(inputs.tplHex.value || '').trim(),
        repeatPerLed: Boolean(inputs.tplRepeat?.checked),
        checksum: inputs.tplChecksum?.value || 'none'
      };
    }
    return partial;
  }

  openBtn?.addEventListener('click', () => {
    render();
    dialog.showModal();
  });

  closeBtn?.addEventListener('click', () => dialog.close());
  dialog?.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });

  [
    inputs.reportType,
    inputs.reportId,
    inputs.packetLength,
    inputs.packetDelayMs,
    inputs.colorOrder,
    inputs.userLightSlot,
    inputs.tplEnabled,
    inputs.tplHex,
    inputs.tplRepeat,
    inputs.tplChecksum
  ].forEach(el => {
    el?.addEventListener('change', () => {
      actions.onApplyTweaks(collectPartialTweaks());
      render();
    });
  });

  inputs.broadenFilter?.addEventListener('change', () => {
    actions.onToggleBroaden(inputs.broadenFilter.checked);
    render();
  });

  actions.autoFillBtn?.addEventListener('click', async () => {
    try {
      await actions.onAutoFill?.();
      render();
    } catch (err) {
      onLog(`Auto-fill failed: ${err.message}`);
    }
  });

  actions.applyDebugBtn?.addEventListener('click', () => {
    try {
      const ok = actions.onApplyDebugJson?.(inputs.debugInput?.value || '');
      if (ok && inputs.debugInput) inputs.debugInput.value = '';
      render();
    } catch (err) {
      onLog(`Debug paste failed: ${err.message}`);
    }
  });

  actions.testLedBtn?.addEventListener('click', async () => {
    try {
      await actions.onTestLed();
    } catch (err) {
      onLog(`Test LED failed: ${err.message}`);
    }
  });

  actions.probeProtocolsBtn?.addEventListener('click', async () => {
    try {
      await actions.onProbeProtocols();
      render();
    } catch (err) {
      onLog(`Protocol probe failed: ${err.message}`);
    }
  });

  actions.resetBtn?.addEventListener('click', () => {
    actions.onResetTweaks();
    render();
  });

  actions.exportBtn?.addEventListener('click', async () => {
    const text = actions.onExportTweaks();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      onLog('Copied device tweaks JSON to clipboard');
    } catch {
      onLog(text);
    }
  });

  return { render };
}
