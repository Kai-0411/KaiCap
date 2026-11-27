// SPDX-License-Identifier: GPL-2.0-only

/**
 * Thrown when a packet matches a blocked bootloader, firmware-flash, or factory-reset rule.
 */
export class SafetyViolationError extends Error {
  constructor(message, ruleId = 'unknown') {
    super(message);
    this.name = 'SafetyViolationError';
    this.ruleId = ruleId;
  }
}

/**
 * Thrown when WebHID transport framing, opening, or packet delivery fails.
 */
export class HidTransportError extends Error {
  constructor(message, cause = undefined) {
    super(message, cause ? { cause } : undefined);
    this.name = 'HidTransportError';
  }
}

/**
 * Thrown when a connected device or driver does not support the requested operation.
 */
export class DeviceUnsupportedError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DeviceUnsupportedError';
  }
}
