// SPDX-License-Identifier: GPL-2.0-only
// Ported from OpenRGB Controllers/SinowealthController (GPL-2.0-or-later)

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple, hexToRgb } from '../core/color-codec.js';

const SINOWEALTH_VID = 0x258a;

const SINOWEALTH_HW_MODES = [
  { id: 0, label: 'Off' },
  { id: 1, label: 'Static' },
  { id: 2, label: 'Breathing' },
  { id: 3, label: 'Rainbow Wave' },
  { id: 4, label: 'Reactive' },
  { id: 5, label: 'Meteor' }
];

export const SINOWEALTH_HID_DRIVER = defineDriver({
  id: 'sinowealth-oem',
  name: 'Sinowealth / Royal Kludge / Ajazz OEM',
  category: 'keyboard',
  status: 'beta',
  sourceNote: 'Ported from OpenRGB SinowealthController (0x258A / OEM 64B Feature/Output)',
  layoutIds: ['ansi-60', 'iso-60', 'ansi-65', 'ansi-75', 'ansi-tkl-87', 'ansi-96', 'ansi-full-104'],
  defaultLayoutId: 'ansi-75',
  filters: [
    { vendorId: SINOWEALTH_VID, usagePage: 0xff00 },
    { vendorId: SINOWEALTH_VID, usagePage: 0xff01 },
    { vendorId: SINOWEALTH_VID }
  ],
  defaultTransport: {
    usagePage: 0xff00,
    reportType: 'feature',
    reportId: 0x05,
    packetLength: 64,
    minPacketLength: 64,
    packetDelayMs: 2,
    colorOrder: 'RGB'
  },
  capabilities: {
    softwareSync: true,
    customPainter: true,
    hardwareModes: SINOWEALTH_HW_MODES
  },

  async connect(ctx) {
    return {
      vendorId: ctx.device.vendorId,
      productId: ctx.device.productId,
      productName: ctx.device.productName || 'Sinowealth OEM Keyboard'
    };
  },

  async setLeds(colorsById, layout, ctx) {
    const nodes = layout.nodes;
    const perPacket = 20;
    const packets = Math.max(1, Math.ceil(nodes.length / perPacket));

    await ctx.transport.enqueueFrame(async () => {
      for (let p = 0; p < packets; p++) {
        const start = p * perPacket;
        const count = Math.min(perPacket, nodes.length - start);
        const pkt = new Uint8Array(64);
        pkt[0] = 0x05;
        pkt[1] = 0x83; // Direct RGB bank write
        pkt[2] = p & 0xff;
        pkt[3] = count & 0xff;
        for (let i = 0; i < count; i++) {
          const c = colorsById[nodes[start + i].id] || { r: 0, g: 0, b: 0 };
          const [c0, c1, c2] = mapChannelTuple(c.r, c.g, c.b, ctx.tweaks.colorOrder);
          pkt[4 + i * 3] = c0;
          pkt[5 + i * 3] = c1;
          pkt[6 + i * 3] = c2;
        }
        await ctx.transport.sendRaw(pkt);
      }
    });
  },

  async setHardwareMode(cfg, ctx) {
    const modeId = Number(cfg.modeId ?? 1);
    const brightness = Math.max(0, Math.min(4, Number(cfg.brightness ?? 4)));
    const speed = Math.max(0, Math.min(4, Number(cfg.speed ?? 2)));
    const rgb = cfg.colorHex && cfg.colorHex !== 'multi'
      ? hexToRgb(cfg.colorHex)
      : { r: 0, g: 255, b: 180 };

    const pkt = new Uint8Array(64);
    pkt[0] = 0x05;
    pkt[1] = 0x84; // Onboard FX mode select
    pkt[2] = modeId & 0xff;
    pkt[3] = (brightness * 63) & 0xff;
    pkt[4] = speed & 0xff;
    pkt[5] = cfg.colorHex === 'multi' ? 1 : 0;
    pkt[6] = rgb.r;
    pkt[7] = rgb.g;
    pkt[8] = rgb.b;
    await ctx.transport.send(pkt);
  }
});
