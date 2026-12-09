// SPDX-License-Identifier: GPL-2.0-only

import { freezeRules } from '../core/safety-guardrail.js';

/**
 * Normalize and freeze a WebHID driver definition so blockedCommands and defaults cannot be mutated.
 */
export function defineDriver(spec) {
  if (!spec || !spec.id || !spec.name) {
    throw new Error(`Invalid driver specification: ${spec?.id || 'unknown'}`);
  }
  return Object.freeze({
    id: String(spec.id),
    name: String(spec.name),
    category: (spec.category === 'mouse' || spec.category === 'accessory') ? spec.category : 'keyboard',
    status: spec.status === 'beta' ? 'beta' : (spec.status === 'virtual' ? 'virtual' : 'verified'),
    slotMode: spec.slotMode === 'ledIndex' ? 'ledIndex' : 'sequential',
    sourceNote: String(spec.sourceNote || 'Clean-room WebHID implementation'),
    layoutIds: Object.freeze([...(spec.layoutIds || ['ansi-60'])]),
    defaultLayoutId: String(spec.defaultLayoutId || (spec.layoutIds && spec.layoutIds[0]) || 'ansi-60'),
    filters: Object.freeze((spec.filters || []).map(f => Object.freeze({ ...f }))),
    defaultTransport: Object.freeze({
      usagePage: 0xff00,
      usage: 0x02,
      reportType: 'output',
      reportId: 0,
      packetLength: 64,
      minPacketLength: 1,
      packetDelayMs: 2,
      colorOrder: 'RGB',
      readTimeoutMs: 1000,
      ...(spec.defaultTransport || {})
    }),
    capabilities: Object.freeze({
      softwareSync: true,
      customPainter: true,
      hardwareModes: [],
      supportsUserLightSlot: false,
      ...(spec.capabilities || {})
    }),
    blockedCommands: freezeRules(spec.blockedCommands || []),
    connect: spec.connect,
    setLeds: spec.setLeds,
    setHardwareMode: spec.setHardwareMode || null,
    disconnect: spec.disconnect || (async () => {})
  });
}
