// SPDX-License-Identifier: GPL-2.0-only

import { HidTransportError } from './errors.js';
import { SafetyGuardrail } from './safety-guardrail.js';
import { resolveTransportConfig } from './tweaks-store.js';
import { backgroundSleep } from './bg-ticker.js';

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
 * Pick the highest-priority vendor RGB transport settings from advertised HID collections.
 */
export function pickTransportFromCollections(collections = []) {
  if (!Array.isArray(collections) || collections.length === 0) return null;

  let best = null;
  let bestScore = -1;
  const preferredUsages = new Map([
    [0x00cc, 18],
    [0x0061, 15],
    [0x0007, 12],
    [0x0002, 10],
    [0x0001, 8]
  ]);
  const standardSizes = new Set([32, 64, 90, 191, 960]);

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

      if (score > bestScore) {
        bestScore = score;
        best = {
          reportType: cand.reportType,
          reportId: Number(cand.reportId) & 0xff,
          packetLength: cand.packetLength,
          usagePage: up,
          usage: u
        };
      }
    }
  }

  return best;
}

/**
 * Parse a Kaicap Copy-debug JSON payload or exported tweaks JSON into normalized VID:PID transport tweaks.
 */
export function parseDebugPayload(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(String(rawText || '').trim());
  } catch {
    throw new HidTransportError('Invalid JSON — paste the full output from Copy debug or Copy JSON');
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
      clearTimeout(waiter.timer);
      waiter.reject(new HidTransportError('Device disconnected while awaiting response'));
    }
    this._readQueue.length = 0;
  }

  _onInputReport(event) {
    const bytes = new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength);
    const copy = new Uint8Array(bytes);
    if (this._waiters.length > 0) {
      const waiter = this._waiters.shift();
      clearTimeout(waiter.timer);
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
      const timer = setTimeout(() => {
        const idx = this._waiters.indexOf(waiter);
        if (idx >= 0) this._waiters.splice(idx, 1);
        reject(new HidTransportError(`Timed out waiting for inputreport after ${timeoutMs}ms`));
      }, timeoutMs);
      const waiter = { resolve, reject, timer };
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
