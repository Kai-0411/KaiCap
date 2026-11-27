// SPDX-License-Identifier: GPL-2.0-only

/**
 * Ring-buffer activity logger and diagnostic JSON bundle generator for Copy Debug.
 */
export class DebugLogger {
  constructor(maxEntries = 100, onUpdate = null) {
    this.maxEntries = maxEntries;
    this.onUpdate = onUpdate;
    this.entries = [];
  }

  log(message) {
    const now = new Date();
    const time = now.toTimeString().slice(0, 8);
    this.entries.push({ time, message: String(message) });
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }
    if (this.onUpdate) this.onUpdate(this.entries);
  }

  buildDebugReport(state = {}) {
    return JSON.stringify({
      app: 'Kaicap WebHID RGB Hub',
      timestamp: new Date().toISOString(),
      webHidSupported: typeof navigator !== 'undefined' && 'hid' in navigator,
      isSecureContext: typeof globalThis.isSecureContext === 'boolean' ? globalThis.isSecureContext : false,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'node',
      ...state,
      recentLogs: this.entries.slice(-50)
    }, null, 2);
  }
}
