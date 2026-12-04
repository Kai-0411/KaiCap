// SPDX-License-Identifier: GPL-2.0-only

import { VALID_COLOR_ORDERS } from './color-codec.js';
import { sanitizeKeyMapsByLayout } from './key-remap.js';

const STORAGE_PREFIX = 'kaicap:tweaks:v1:';

const DEFAULT_FALLBACK_STORAGE = (() => {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Ignore SecurityError in sandboxed contexts
  }
  return null;
})();

/**
 * Format numeric vendor/product IDs as 4-char lowercase hex strings.
 */
export function normalizeUsbId(id) {
  const num = typeof id === 'string' ? parseInt(id, 16) : Number(id);
  if (!Number.isFinite(num) || num < 0) return '0000';
  return (num & 0xffff).toString(16).padStart(4, '0');
}

export function deviceStorageKey(vendorId, productId) {
  return `${STORAGE_PREFIX}${normalizeUsbId(vendorId)}:${normalizeUsbId(productId)}`;
}

/**
 * Sanitize and clamp user-supplied transport/color compatibility tweaks.
 * Never allows overriding safety guardrails or blocked command tables.
 */
export function sanitizeTweaks(raw = {}) {
  const clean = {};

  if (raw.reportType === 'output' || raw.reportType === 'feature') {
    clean.reportType = raw.reportType;
  }

  if (raw.reportId !== undefined && raw.reportId !== null && raw.reportId !== '') {
    const id = Math.round(Number(raw.reportId));
    if (Number.isFinite(id)) clean.reportId = Math.max(0, Math.min(255, id));
  }

  if (raw.packetLength !== undefined && raw.packetLength !== null && raw.packetLength !== '') {
    const len = Math.round(Number(raw.packetLength));
    if (Number.isFinite(len)) clean.packetLength = Math.max(1, Math.min(2048, len));
  }

  if (raw.packetDelayMs !== undefined && raw.packetDelayMs !== null && raw.packetDelayMs !== '') {
    const delay = Math.round(Number(raw.packetDelayMs));
    if (Number.isFinite(delay)) clean.packetDelayMs = Math.max(0, Math.min(1000, delay));
  }

  if (VALID_COLOR_ORDERS.includes(raw.colorOrder)) {
    clean.colorOrder = raw.colorOrder;
  }

  if (typeof raw.broadenPickerFilter === 'boolean') {
    clean.broadenPickerFilter = raw.broadenPickerFilter;
  }

  if (raw.userLightSlot === 16 || raw.userLightSlot === 20) {
    clean.userLightSlot = raw.userLightSlot;
  }

  if (raw.collection && typeof raw.collection === 'object') {
    const mode = raw.collection.mode === 'custom' ? 'custom' : 'auto';
    const col = { mode };
    if (raw.collection.usagePage !== undefined && raw.collection.usagePage !== null) {
      const up = Number(raw.collection.usagePage);
      if (Number.isFinite(up) && up >= 0) col.usagePage = up & 0xffff;
    }
    if (raw.collection.usage !== undefined && raw.collection.usage !== null) {
      const u = Number(raw.collection.usage);
      if (Number.isFinite(u) && u >= 0) col.usage = u & 0xffff;
    }
    if (raw.collection.collectionIndex !== undefined && raw.collection.collectionIndex !== null) {
      const idx = Math.round(Number(raw.collection.collectionIndex));
      if (Number.isFinite(idx) && idx >= 0) col.collectionIndex = idx;
    }
    clean.collection = col;
  }

  if (raw.keyMaps && typeof raw.keyMaps === 'object') {
    const cleanMaps = sanitizeKeyMapsByLayout(raw.keyMaps);
    if (Object.keys(cleanMaps).length > 0) {
      clean.keyMaps = cleanMaps;
    }
  }

  if (raw.customTemplate && typeof raw.customTemplate === 'object') {
    const tpl = raw.customTemplate;
    const checksum = ['none', 'sum8', 'xor'].includes(tpl.checksum) ? tpl.checksum : 'none';
    const template = typeof tpl.template === 'string' ? tpl.template.trim().slice(0, 512) : '';
    const enabled = Boolean(tpl.enabled) && template.length > 0;
    if (enabled || template.length > 0 || tpl.repeatPerLed || checksum !== 'none') {
      clean.customTemplate = Object.freeze({
        enabled,
        template,
        repeatPerLed: Boolean(tpl.repeatPerLed),
        checksum
      });
    }
  }

  return clean;
}

/**
 * Merge driver default transport config with validated user tweaks.
 */
export function resolveTransportConfig(defaults = {}, tweaks = {}) {
  const safeTweaks = sanitizeTweaks(tweaks);
  return Object.freeze({
    usagePage: defaults.usagePage ?? 0xff00,
    usage: defaults.usage ?? 0x02,
    reportType: safeTweaks.reportType ?? defaults.reportType ?? 'output',
    reportId: safeTweaks.reportId ?? defaults.reportId ?? 0,
    packetLength: safeTweaks.packetLength ?? defaults.packetLength ?? 64,
    minPacketLength: defaults.minPacketLength ?? 1,
    packetDelayMs: safeTweaks.packetDelayMs ?? defaults.packetDelayMs ?? 2,
    colorOrder: safeTweaks.colorOrder ?? defaults.colorOrder ?? 'RGB',
    readTimeoutMs: defaults.readTimeoutMs ?? 1000,
    userLightSlot: safeTweaks.userLightSlot ?? defaults.userLightSlot ?? 16,
    broadenPickerFilter: safeTweaks.broadenPickerFilter ?? false,
    collection: safeTweaks.collection ?? { mode: 'auto' },
    customTemplate: safeTweaks.customTemplate ?? null
  });
}

/**
 * Per-VID:PID compatibility tweaks persistence backed by localStorage or MemoryStorage.
 */
export class TweakStore {
  constructor(storage = DEFAULT_FALLBACK_STORAGE) {
    this.storage = storage;
  }

  get(vendorId, productId) {
    if (!this.storage) return {};
    try {
      const raw = this.storage.getItem(deviceStorageKey(vendorId, productId));
      return raw ? sanitizeTweaks(JSON.parse(raw)) : {};
    } catch {
      return {};
    }
  }

  set(vendorId, productId, partialTweaks = {}) {
    const mergedRaw = { ...this.get(vendorId, productId), ...partialTweaks };
    if (partialTweaks.keyMaps === null) {
      delete mergedRaw.keyMaps;
    }
    const merged = sanitizeTweaks(mergedRaw);
    if (this.storage) {
      try {
        this.storage.setItem(deviceStorageKey(vendorId, productId), JSON.stringify(merged));
      } catch {
        // Ignore quota errors
      }
    }
    return merged;
  }

  getKeyMap(vendorId, productId, layoutId) {
    const tweaks = this.get(vendorId, productId);
    return tweaks.keyMaps?.[layoutId] || {};
  }

  setKeyMap(vendorId, productId, layoutId, keyMap) {
    const current = this.get(vendorId, productId);
    const nextMaps = { ...(current.keyMaps || {}) };
    const clean = sanitizeKeyMapsByLayout({ [layoutId]: keyMap });
    if (clean[layoutId]) {
      nextMaps[layoutId] = clean[layoutId];
    } else {
      delete nextMaps[layoutId];
    }
    return this.set(
      vendorId,
      productId,
      Object.keys(nextMaps).length > 0 ? { keyMaps: nextMaps } : { keyMaps: null }
    );
  }

  reset(vendorId, productId) {
    if (!this.storage) return;
    try {
      this.storage.removeItem(deviceStorageKey(vendorId, productId));
    } catch {
      // Ignore storage errors
    }
  }

  exportJson(vendorId, productId) {
    return JSON.stringify({
      vid: normalizeUsbId(vendorId),
      pid: normalizeUsbId(productId),
      tweaks: this.get(vendorId, productId)
    }, null, 2);
  }

  importJson(jsonString) {
    const parsed = JSON.parse(jsonString);
    if (!parsed || typeof parsed !== 'object' || !parsed.vid || !parsed.pid) {
      throw new Error('Invalid tweaks JSON: missing vid/pid');
    }
    return this.set(parsed.vid, parsed.pid, parsed.tweaks || {});
  }
}
