// SPDX-License-Identifier: GPL-2.0-only

import { HidTransportError } from './errors.js';
import { SafetyGuardrail } from './safety-guardrail.js';
import { resolveTransportConfig } from './tweaks-store.js';
import { backgroundSleep, backgroundTimeout } from './bg-ticker.js';

function sleep(ms) {
  return backgroundSleep(ms);
}

/**
 * Inspect a WebHID device's advertised collections and report byte lengths.
 */
export function inspectDeviceCollections(device) {
  if (!device || !Array.isArray(device.collections)) return [];
  const byteSum = (reports = []) =>
    reports.map(r => ({
      reportId: r.reportId ?? 0,
      bytes: Math.ceil((r.items || []).reduce((acc, it) => acc + (it.reportSize || 0) * (it.reportCount || 0), 0) / 8)
    }));

  return device.collections.map((c, index) => ({
    index,
    usagePage: c.usagePage,
    usagePageHex: '0x' + Number(c.usagePage || 0).toString(16).padStart(4, '0'),
    usage: c.usage,
    usageHex: '0x' + Number(c.usage || 0).toString(16).padStart(2, '0'),
    outputReports: byteSum(c.outputReports),
    featureReports: byteSum(c.featureReports),
    inputReports: byteSum(c.inputReports)
  }));
}

/**
 * Rank all writable vendor/HID output & feature report candidates from advertised collections.
 */
export function rankTransportCandidates(collections = []) {
  if (!Array.isArray(collections) || collections.length === 0) return [];

  const preferredUsages = new Map([
    [0x00cc, 18],
    [0x0061, 15],
    [0x0007, 12],
    [0x0002, 10],
    [0x0001, 8]
  ]);
  const standardSizes = new Set([32, 64, 90, 191, 960]);
  const byKey = new Map();

  for (const col of collections) {
    const up = Number(col.usagePage ?? 0);
    const u = Number(col.usage ?? 0);
    const isVendor = up >= 0xff00;
    const isProtected = up === 0x0001 || up === 0x000c;

    const candidates = [
      ...(col.outputReports || []).map(r => ({ reportType: 'output', reportId: r.reportId ?? 0, packetLength: r.bytes || 0 })),
      ...(col.featureReports || []).map(r => ({ reportType: 'feature', reportId: r.reportId ?? 0, packetLength: r.bytes || 0 }))
    ];

    for (const cand of candidates) {
      if (cand.packetLength <= 0) continue;
      let score = 0;
      if (isVendor) score += 50;
      else if (isProtected) score += 1;
      else score += 20;

      score += preferredUsages.get(u) || 0;
      if (cand.packetLength >= 32) score += 20;
      else if (cand.packetLength >= 16) score += 10;
      else score += 5;

      if (standardSizes.has(cand.packetLength)) score += 4;
      if (cand.reportType === 'output') score += 2;

      const entry = {
        reportType: cand.reportType,
        reportId: Number(cand.reportId) & 0xff,
        packetLength: cand.packetLength,
        usagePage: up,
        usage: u,
        score
      };
      const key = `${entry.reportType}:${entry.reportId}:${entry.packetLength}`;
      const existing = byKey.get(key);
      if (!existing || entry.score > existing.score) {
        byKey.set(key, entry);
      }
    }
  }

  return Array.from(byKey.values())
    .sort((a, b) => b.score - a.score)
    .map(({ score: _score, ...rest }) => rest);
}

/**
 * Pick the highest-priority vendor RGB transport settings from advertised HID collections.
 */
export function pickTransportFromCollections(collections = []) {
  return rankTransportCandidates(collections)[0] || null;
}

/**
 * Parse a Kaicap Copy-debug JSON payload or exported tweaks JSON into normalized VID:PID transport tweaks.
 */
export function parseDebugPayload(rawText) {
  const trimmed = String(rawText || '').trim();
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        parsed = JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
      } catch {
        parsed = null;
      }
    }
    if (!parsed) {
      throw new HidTransportError('Invalid JSON — paste the full output from Copy debug or Copy JSON');
    }
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new HidTransportError('Invalid JSON object');
  }

  // Case A: Copy JSON tweaks export ({ vid, pid, tweaks })
  if (parsed.vid && parsed.pid && parsed.tweaks && typeof parsed.tweaks === 'object') {
    return {
      vendorId: parsed.vid,
      productId: parsed.pid,
      productName: null,
      driverId: null,
      layoutId: null,
      tweaks: { ...parsed.tweaks },
      source: 'tweaks-export'
    };
  }

  // Case B: Full Copy debug JSON ({ deviceInfo, collections, effectiveConfig, driverId, layoutId })
  const info = parsed.deviceInfo || {};
  const vid = info.vendorId;
  const pid = info.productId;
  if (vid === undefined || pid === undefined) {
    throw new HidTransportError('Debug JSON is missing deviceInfo.vendorId / productId (connect a device before copying debug)');
  }

  const fromCollections = pickTransportFromCollections(parsed.collections || []);
  const eff = parsed.effectiveConfig || {};
  const tweaks = {};
  if (fromCollections) {
    tweaks.reportType = fromCollections.reportType;
    tweaks.reportId = fromCollections.reportId;
    tweaks.packetLength = fromCollections.packetLength;
    if (eff.colorOrder) tweaks.colorOrder = eff.colorOrder;
    if (eff.packetDelayMs !== undefined) tweaks.packetDelayMs = eff.packetDelayMs;
  } else if (eff.reportType) {
    tweaks.reportType = eff.reportType;
    tweaks.reportId = eff.reportId ?? 0;
    tweaks.packetLength = eff.packetLength ?? 64;
    if (eff.colorOrder) tweaks.colorOrder = eff.colorOrder;
    if (eff.packetDelayMs !== undefined) tweaks.packetDelayMs = eff.packetDelayMs;
  } else {
    throw new HidTransportError('Debug JSON contains no writable Output/Feature collections or effectiveConfig');
  }

  return {
    vendorId: vid,
    productId: pid,
    productName: info.productName || null,
    driverId: parsed.driverId || null,
    layoutId: parsed.layoutId || null,
    tweaks,
    source: fromCollections ? 'collections' : 'effectiveConfig'
  };
}

/**
 * Serialized WebHID packet transport with safety gate, tweaks framing, and inputreport reading.
 */
export class WebHIDTransport {
  constructor(device, { defaults = {}, tweaks = {}, globalRules = [], driverRules = [], onLog = null } = {}) {
    this.device = device;
    this.defaults = defaults;
    this.config = resolveTransportConfig(defaults, tweaks);
    this.guardrail = new SafetyGuardrail(globalRules, driverRules);
    this.onLog = onLog;

    this._queue = Promise.resolve();
    this._pendingFrameFn = null;
    this._frameQueued = false;
    this._readQueue = [];
    this._waiters = [];
    this._boundOnInputReport = (e) => this._onInputReport(e);
    this._listening = false;
  }

  log(msg) {
    if (this.onLog) this.onLog(msg);
  }

  updateTweaks(tweaks = {}) {
    this.config = resolveTransportConfig(this.defaults, tweaks);
  }

  attach() {
    if (this._listening || !this.device) return;
    this.device.addEventListener('inputreport', this._boundOnInputReport);
    this._listening = true;
  }

  detach() {
    if (!this._listening || !this.device) return;
    this.device.removeEventListener('inputreport', this._boundOnInputReport);
    this._listening = false;
    while (this._waiters.length > 0) {
      const waiter = this._waiters.shift();
      waiter.cancelTimer?.();
      waiter.reject(new HidTransportError('Device disconnected while awaiting response'));
    }
    this._readQueue.length = 0;
  }

  _onInputReport(event) {
    const bytes = new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength);
    const copy = new Uint8Array(bytes);
    if (this._waiters.length > 0) {
      const waiter = this._waiters.shift();
      waiter.cancelTimer?.();
      waiter.resolve({ reportId: event.reportId ?? 0, data: copy });
    } else {
      this._readQueue.push({ reportId: event.reportId ?? 0, data: copy });
      if (this._readQueue.length > 64) this._readQueue.shift();
    }
  }

  clearInputQueue() {
    this._readQueue.length = 0;
  }

  readInputReport(timeoutMs = this.config.readTimeoutMs) {
    if (this._readQueue.length > 0) {
      return Promise.resolve(this._readQueue.shift());
    }
    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject, cancelTimer: null };
      waiter.cancelTimer = backgroundTimeout(() => {
        const idx = this._waiters.indexOf(waiter);
        if (idx >= 0) this._waiters.splice(idx, 1);
        reject(new HidTransportError(`Timed out waiting for inputreport after ${timeoutMs}ms`));
      }, timeoutMs);
      this._waiters.push(waiter);
    });
  }

  /**
   * Frame payload into exact target packetLength (padding with 0x00 or truncating safely).
   */
  framePacket(payload, options = {}) {
    const length = options.packetLength ?? this.config.packetLength;
    const minLen = options.minPacketLength ?? this.config.minPacketLength ?? 1;
    if (length < minLen) {
      throw new HidTransportError(`Packet length ${length} is below minimum ${minLen}`);
    }
    const src = payload instanceof Uint8Array ? payload : Uint8Array.from(payload);
    const buf = new Uint8Array(length);
    buf.set(src.subarray(0, Math.min(src.length, length)));
    return buf;
  }

  /**
   * Execute an atomic send immediately inside the serialized FIFO queue.
   */
  enqueue(fn) {
    const next = this._queue.then(fn, fn);
    this._queue = next.catch(() => {});
    return next;
  }

  /**
   * Coalesce high-frequency LED frame updates (latest frame wins while keeping chunk atomicity).
   */
  enqueueFrame(fn) {
    this._pendingFrameFn = fn;
    if (this._frameQueued) return Promise.resolve();
    this._frameQueued = true;
    return this.enqueue(async () => {
      this._frameQueued = false;
      const run = this._pendingFrameFn;
      this._pendingFrameFn = null;
      if (run) await run();
    });
  }

  /**
   * Safety-checked low-level transmission (called inside queued operations).
   */
  async sendRaw(payload, options = {}) {
    if (!this.device || !this.device.opened) {
      throw new HidTransportError('HID device is not opened');
    }

    const reportType = options.reportType ?? this.config.reportType;
    const reportId = options.reportId ?? this.config.reportId;
    const delayMs = options.packetDelayMs ?? this.config.packetDelayMs;
    const framed = this.framePacket(payload, options);

    this.guardrail.assertSafe(framed, { reportType, reportId });

    try {
      if (reportType === 'feature') {
        await this.device.sendFeatureReport(reportId, framed);
      } else {
        await this.device.sendReport(reportId, framed);
      }
    } catch (err) {
      throw new HidTransportError(`WebHID ${reportType} write failed: ${err.message}`, err);
    }

    if (delayMs > 0) await sleep(delayMs);
    return framed;
  }

  async send(payload, options = {}) {
    return this.enqueue(() => this.sendRaw(payload, options));
  }

  async receiveFeatureReport(reportId = this.config.reportId) {
    if (!this.device || !this.device.opened) {
      throw new HidTransportError('HID device is not opened');
    }
    const view = await this.device.receiveFeatureReport(reportId);
    return new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  }
}

const LED_PLACEHOLDER_RE = /^\{(R|G|B|I|I1)\}$/i;

function resolvePrimaryColor(colorsById = {}, layout = null) {
  const keys = Array.isArray(layout?.keys) ? layout.keys : [];
  for (const k of keys) {
    const c = colorsById[k.id];
    if (c && (c.r || c.g || c.b)) return c;
  }
  if (keys.length > 0 && colorsById[keys[0].id]) {
    return colorsById[keys[0].id];
  }
  const first = Object.values(colorsById)[0];
  return first || { r: 0, g: 0, b: 0 };
}

function parseTemplateToken(token, rgb, index, chkIndices, outPos) {
  const upper = token.toUpperCase();
  if (upper === '{R}') return Math.max(0, Math.min(255, Math.round(rgb.r || 0))) & 0xff;
  if (upper === '{G}') return Math.max(0, Math.min(255, Math.round(rgb.g || 0))) & 0xff;
  if (upper === '{B}') return Math.max(0, Math.min(255, Math.round(rgb.b || 0))) & 0xff;
  if (upper === '{I}') return index & 0xff;
  if (upper === '{I1}') return (index + 1) & 0xff;
  if (upper === '{CHK}') {
    chkIndices.push(outPos);
    return 0;
  }
  const hex = upper.startsWith('0X') ? upper.slice(2) : upper;
  if (/^[0-9A-F]{1,2}$/.test(hex)) {
    return parseInt(hex, 16) & 0xff;
  }
  return 0;
}

/**
 * Build a fixed-length HID packet from a user hex template with {R},{G},{B},{I},{I1},{CHK} tokens.
 */
export function buildPacketFromTemplate(templateCfg, colorsById = {}, layout = null, { packetLength = 64 } = {}) {
  const len = Math.max(1, Math.min(1024, Number(packetLength) || 64));
  const out = new Uint8Array(len);
  const tokens = String(templateCfg?.template || '')
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);
  if (tokens.length === 0) return out;

  const chkIndices = [];
  let pos = 0;
  const writeTokens = (slice, rgb, index) => {
    for (const tok of slice) {
      if (pos >= len) break;
      out[pos] = parseTemplateToken(tok, rgb, index, chkIndices, pos);
      pos += 1;
    }
  };

  if (templateCfg?.repeatPerLed) {
    const firstLedIdx = tokens.findIndex(t => LED_PLACEHOLDER_RE.test(t));
    let lastLedIdx = -1;
    for (let i = tokens.length - 1; i >= 0; i -= 1) {
      if (LED_PLACEHOLDER_RE.test(tokens[i])) {
        lastLedIdx = i;
        break;
      }
    }
    if (firstLedIdx >= 0 && lastLedIdx >= firstLedIdx) {
      const header = tokens.slice(0, firstLedIdx);
      const body = tokens.slice(firstLedIdx, lastLedIdx + 1);
      const footer = tokens.slice(lastLedIdx + 1);
      const keys = Array.isArray(layout?.keys) && layout.keys.length > 0
        ? layout.keys
        : [{ id: 'led0' }];

      writeTokens(header, { r: 0, g: 0, b: 0 }, 0);
      for (let idx = 0; idx < keys.length && pos < len; idx += 1) {
        const rgb = colorsById[keys[idx].id] || { r: 0, g: 0, b: 0 };
        writeTokens(body, rgb, idx);
      }
      writeTokens(footer, { r: 0, g: 0, b: 0 }, keys.length);
    } else {
      writeTokens(tokens, resolvePrimaryColor(colorsById, layout), 0);
    }
  } else {
    writeTokens(tokens, resolvePrimaryColor(colorsById, layout), 0);
  }

  const checksum = templateCfg?.checksum || 'none';
  if (checksum === 'sum8' || checksum === 'xor') {
    const calc = (endPos) => {
      let acc = 0;
      for (let i = 0; i < endPos; i += 1) {
        acc = checksum === 'sum8' ? (acc + out[i]) & 0xff : (acc ^ out[i]) & 0xff;
      }
      return acc;
    };
    if (chkIndices.length > 0) {
      for (const idx of chkIndices) {
        out[idx] = calc(idx);
      }
    } else if (len >= 2) {
      out[len - 1] = calc(len - 1);
    }
  }

  return out;
}
