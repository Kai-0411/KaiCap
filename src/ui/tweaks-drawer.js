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
  probeStatusEl,
  getState,
  onLog
}) {
  function setProbeStatus(message, tone = 'neutral') {
    if (!probeStatusEl) return;
    if (!message) {
      probeStatusEl.style.display = 'none';
      probeStatusEl.textContent = '';
      return;
    }
    probeStatusEl.style.display = 'block';
    probeStatusEl.style.color = tone === 'ok' ? 'var(--good, #16a34a)' : (tone === 'warn' ? 'var(--accent, #ea580c)' : 'var(--text-secondary)');
    probeStatusEl.textContent = message;
  }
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

  inputs.tplPreset?.addEventListener('change', () => {
    const raw = inputs.tplPreset.value;
    if (!raw) return;
    const [hex, repeatFlag, checksum] = raw.split('|');
    if (inputs.tplHex) inputs.tplHex.value = hex || '';
    if (inputs.tplRepeat) inputs.tplRepeat.checked = repeatFlag === '1';
    if (inputs.tplChecksum) inputs.tplChecksum.value = checksum || 'none';
    if (inputs.tplEnabled) inputs.tplEnabled.checked = true;
    actions.onApplyTweaks(collectPartialTweaks());
    setProbeStatus('Preset applied! Click "Test RGB" below to check if your keyboard lights up.', 'ok');
    render();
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
      setProbeStatus('Testing common lighting formats on your device...');
      const matched = await actions.onProbeProtocols();
      if (matched) {
        setProbeStatus('Found a working lighting format! If your device lit up, click "Export (.json)" to save your profile.', 'ok');
      } else {
        setProbeStatus("We couldn't automatically match this device's lighting chip. No worries — try a Quick Lighting Preset above, or click \"Device not listed? Request support\" in the sidebar to send us your info in 1 click!", 'warn');
      }
      render();
    } catch (err) {
      setProbeStatus(`Could not complete test: ${err.message}`, 'warn');
      onLog(`Protocol probe failed: ${err.message}`);
    }
  });

  actions.resetBtn?.addEventListener('click', () => {
    actions.onResetTweaks();
    setProbeStatus('');
    render();
  });

  actions.exportBtn?.addEventListener('click', async () => {
    const text = actions.onExportTweaks();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      onLog('Copied device tweaks JSON to clipboard');
      setProbeStatus('Copied profile JSON to clipboard!', 'ok');
    } catch {
      onLog(text);
    }
  });

  actions.downloadJsonBtn?.addEventListener('click', () => {
    const text = actions.onExportTweaks();
    if (!text) {
      setProbeStatus('Connect a physical device or apply a preset first before exporting.', 'warn');
      return;
    }
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kaicap-device-profile.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setProbeStatus('Saved kaicap-device-profile.json! You can share or re-import this file anytime.', 'ok');
  });

  actions.importJsonBtn?.addEventListener('click', () => {
    inputs.importFileInput?.click();
  });

  inputs.importFileInput?.addEventListener('change', async () => {
    const file = inputs.importFileInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const ok = actions.onApplyDebugJson?.(text);
      if (ok) {
        setProbeStatus(`Imported "${file.name}" successfully!`, 'ok');
        render();
      } else {
        setProbeStatus('Could not read a valid KaiCap device profile from that file.', 'warn');
      }
    } catch (err) {
      setProbeStatus(`Import failed: ${err.message}`, 'warn');
    } finally {
      inputs.importFileInput.value = '';
    }
  });

  return { render };
}
