// SPDX-License-Identifier: GPL-2.0-only

import { SafetyViolationError } from './errors.js';

/**
 * Deep-freeze a safety rule definition so driver rules cannot be mutated at runtime.
 */
export function freezeRules(rules = []) {
  return Object.freeze(rules.map(rule => Object.freeze({
    id: String(rule.id || 'unnamed-rule'),
    reason: String(rule.reason || 'Blocked unsafe HID command'),
    reportType: rule.reportType || undefined,
    reportId: rule.reportId !== undefined ? Number(rule.reportId) : undefined,
    match: Object.freeze((rule.match || []).map(m => Object.freeze({
      offset: Number(m.offset),
      mask: m.mask !== undefined ? Number(m.mask) : 0xff,
      values: Object.freeze([...(m.values || [])].map(Number))
    })))
  })));
}

/**
 * Evaluate whether a final framed packet matches a single safety block rule.
 */
function matchesRule(packet, rule, meta) {
  if (!rule.match || rule.match.length === 0) return false;
  if (rule.reportType && meta.reportType && rule.reportType !== meta.reportType) return false;
  if (rule.reportId !== undefined && meta.reportId !== undefined && rule.reportId !== meta.reportId) {
    return false;
  }

  for (const cond of rule.match) {
    if (cond.offset < 0 || cond.offset >= packet.length) return false;
    const masked = packet[cond.offset] & cond.mask;
    if (!cond.values.includes(masked)) return false;
  }
  return true;
}

/**
 * Gate that inspects outgoing packets immediately before WebHID transmission.
 */
export class SafetyGuardrail {
  constructor(globalRules = [], driverRules = []) {
    this.rules = Object.freeze([
      ...freezeRules(globalRules),
      ...freezeRules(driverRules)
    ]);
  }

  /**
   * Throw SafetyViolationError if the packet matches any blocked rule.
   */
  assertSafe(packet, meta = {}) {
    if (!(packet instanceof Uint8Array)) {
      throw new SafetyViolationError('Packet must be a Uint8Array', 'invalid-buffer');
    }
    for (const rule of this.rules) {
      if (matchesRule(packet, rule, meta)) {
        throw new SafetyViolationError(`Blocked by safety rule "${rule.id}": ${rule.reason}`, rule.id);
      }
    }
  }
}
