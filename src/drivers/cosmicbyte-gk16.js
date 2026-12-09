// SPDX-License-Identifier: GPL-2.0-only
// Ported from Codebro786/cosmic-byte-gk16-firefly-fix (0x04D9:0xA1CD)

import { defineDriver } from './driver-interface.js';

const CB_VID = 0x04d9;
const CB_GK16_PID = 0xa1cd;

const GK16_HW_MODES = [
  { id: 0, label: 'Static' },
  { id: 1, label: 'Breathe' },
  { id: 2, label: 'Fade' },
  { id: 3, label: 'Reactive (Getting Off)' },
  { id: 4, label: 'Little Stars' },
  { id: 5, label: 'Laser' },
  { id: 6, label: 'Wave' },
  { id: 7, label: 'Neon' },
  { id: 8, label: 'Raindrop' },
  { id: 9, label: 'Ripple' },
  { id: 10, label: 'Wave 2' },
  { id: 11, label: 'Swirl' }
];

export const COSMICBYTE_GK16_DRIVER = defineDriver({
  id: 'cosmicbyte-gk16',
  name: 'Cosmic Byte CB-GK-16 Firefly',
  category: 'keyboard',
  status: 'experimental',
  sourceNote: 'Ported from Codebro786/cosmic-byte-gk16-firefly-fix (0x04D9:0xA1CD)',
  layoutIds: ['ansi-tkl-87'],
  defaultLayoutId: 'ansi-tkl-87',
  filters: [
    { vendorId: CB_VID, productId: CB_GK16_PID, usagePage: 0xff01 },
    { vendorId: CB_VID, productId: CB_GK16_PID }
  ],
  defaultTransport: {
    usagePage: 0xff01,
    reportType: 'feature',
    reportId: 0x08,
    packetLength: 8,
    minPacketLength: 8,
    packetDelayMs: 10,
    colorOrder: 'RGB'
  },
  capabilities: {
    softwareSync: false,
    customPainter: false,
    hardwareModes: GK16_HW_MODES
  },

  async connect(ctx) {
    return {
      vendorId: ctx.device.vendorId,
      productId: ctx.device.productId,
      productName: ctx.device.productName || 'Cosmic Byte CB-GK-16 Firefly'
    };
  },

  async setLeds() {
    // CB-GK-16 Firefly uses hardware mode presets (0x08 feature report).
  },

  async setHardwareMode(cfg, ctx) {
    const modeId = Math.max(0, Math.min(11, Number(cfg.modeId ?? 0)));
    const brightness = Math.max(0, Math.min(0x3f, Math.round((Number(cfg.brightness ?? 4) / 4) * 0x3f)));
    const speed = Math.max(1, Math.min(7, Number(cfg.speed ?? 3)));
    const direction = modeId === 11 ? 0 : 1;
    const colorSlot = 0;

    const pkt = new Uint8Array([0x08, modeId, brightness, speed, direction, colorSlot, 0xc4, 0x3b]);
    await ctx.transport.sendRaw(pkt);
  }
});
