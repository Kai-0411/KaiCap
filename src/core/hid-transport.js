// SPDX-License-Identifier: GPL-2.0-only

import { HidTransportError } from './errors.js';
import { SafetyGuardrail } from './safety-guardrail.js';
import { resolveTransportConfig } from './tweaks-store.js';

function sleep(ms) {
  return ms > 0 ? new Promise(resolve => setTimeout(resolve, ms)) : Promise.resolve();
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
