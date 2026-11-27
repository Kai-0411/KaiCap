// SPDX-License-Identifier: GPL-2.0-only

/**
 * In-memory Storage shim matching the Web Storage API for Node tests.
 */
export class MemoryStorage {
  constructor() {
    this._map = new Map();
  }
  getItem(key) {
    return this._map.has(key) ? this._map.get(key) : null;
  }
  setItem(key, value) {
    this._map.set(String(key), String(value));
  }
  removeItem(key) {
    this._map.delete(String(key));
  }
  clear() {
    this._map.clear();
  }
}

/**
 * Mock WebHID device capturing defensive Uint8Array copies of all output/feature reports.
 */
export class MockHIDDevice extends EventTarget {
  constructor({
    vendorId = 0x36ae,
    productId = 0xfe9c,
    productName = 'Mock RGB Keyboard',
    collections = [{ usagePage: 0xff00, usage: 0x02, outputReports: [{ reportId: 0, items: [{ reportSize: 8, reportCount: 64 }] }] }]
  } = {}) {
    super();
    this.vendorId = vendorId;
    this.productId = productId;
    this.productName = productName;
    this.collections = collections;
    this.opened = false;
    this.sentReports = [];
    this.featureResponses = new Map();
    this._responders = [];
    this._failError = null;
  }

  async open() {
    this.opened = true;
  }

  async close() {
    this.opened = false;
  }

  failNextSend(error) {
    this._failError = error;
  }

  queueInputResponse(predicate, responseBytes, reportId = 0) {
    this._responders.push({ predicate, responseBytes: new Uint8Array(responseBytes), reportId });
  }

  setFeatureResponse(reportId, responseBytes) {
    this.featureResponses.set(reportId, new Uint8Array(responseBytes));
  }

  emitInputReport(reportId, bytes) {
    const copy = new Uint8Array(bytes);
    const event = new Event('inputreport');
    event.reportId = reportId;
    event.data = new DataView(copy.buffer);
    this.dispatchEvent(event);
  }

  async _recordAndRespond(kind, reportId, data) {
    if (this._failError) {
      const err = this._failError;
      this._failError = null;
      throw err;
    }
    const copy = new Uint8Array(data);
    this.sentReports.push({ kind, reportId, data: copy });

    const idx = this._responders.findIndex(r => r.predicate(copy, kind, reportId));
    if (idx >= 0) {
      const matched = this._responders.splice(idx, 1)[0];
      queueMicrotask(() => this.emitInputReport(matched.reportId, matched.responseBytes));
    }
  }

  async sendReport(reportId, data) {
    await this._recordAndRespond('output', reportId, data);
  }

  async sendFeatureReport(reportId, data) {
    await this._recordAndRespond('feature', reportId, data);
  }

  async receiveFeatureReport(reportId) {
    const bytes = this.featureResponses.get(reportId) || new Uint8Array(64);
    return new DataView(new Uint8Array(bytes).buffer);
  }
}

/**
 * Mock navigator.hid provider for DeviceManager tests.
 */
export class MockHIDProvider extends EventTarget {
  constructor(devices = []) {
    super();
    this._devices = devices;
    this.lastRequestFilters = null;
  }

  async requestDevice({ filters }) {
    this.lastRequestFilters = filters;
    return [...this._devices];
  }

  async getDevices() {
    return [...this._devices];
  }
}
