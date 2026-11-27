// SPDX-License-Identifier: GPL-2.0-only
// Ported from OpenRGB Controllers/HyperXKeyboardController/HyperXAlloyOriginsController (GPL-2.0-or-later)

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple } from '../core/color-codec.js';

const KINGSTON_VID = 0x0951;
const HP_VID = 0x03f0;

export const HYPERX_HID_DRIVER = defineDriver({
  id: 'hyperx-hid',
  name: 'HyperX Alloy Origins / Pulsefire',
  category: 'keyboard',
  status: 'beta',
  sourceNote: 'Ported from OpenRGB HyperXAlloyOriginsController (0x0951 / 0x03F0, Feature 64B)',
  layoutIds: ['ansi-60', 'ansi-75', 'ansi-tkl-87', 'ansi-full-104', 'mouse-8zone'],
  defaultLayoutId: 'ansi-tkl-87',
  filters: [
    { vendorId: KINGSTON_VID, usagePage: 0xff90 },
    { vendorId: KINGSTON_VID, usagePage: 0xff01 },
    { vendorId: HP_VID, usagePage: 0xff90 },
    { vendorId: HP_VID, usagePage: 0xff01 }
  ],
  defaultTransport: {
    usagePage: 0xff90,
    usage: 0x01,
    reportType: 'feature',
    reportId: 0,
    packetLength: 64,
    minPacketLength: 64,
    packetDelayMs: 2,
    colorOrder: 'RGB'
  },
  capabilities: {
    softwareSync: true,
    customPainter: true,
    hardwareModes: []
  },

  async connect(ctx) {
    return {
      vendorId: ctx.device.vendorId,
      productId: ctx.device.productId,
      productName: ctx.device.productName || 'HyperX RGB Device'
    };
  },

  async setLeds(colorsById, layout, ctx) {
    const initPkt = new Uint8Array(64);
    initPkt[0] = 0x04;
    initPkt[1] = 0xf2;
    initPkt[8] = 0x09;

    const nodes = layout.nodes;
    const perPacket = 16;
    const packetsNeeded = Math.max(1, Math.ceil(nodes.length / perPacket));

    await ctx.transport.enqueueFrame(async () => {
      await ctx.transport.sendRaw(initPkt);
      for (let p = 0; p < packetsNeeded; p++) {
        const pkt = new Uint8Array(64);
        const start = p * perPacket;
        const count = Math.min(perPacket, nodes.length - start);
        for (let i = 0; i < count; i++) {
          const c = colorsById[nodes[start + i].id] || { r: 0, g: 0, b: 0 };
          const [c0, c1, c2] = mapChannelTuple(c.r, c.g, c.b, ctx.tweaks.colorOrder);
          pkt[i * 4] = 0x81;
          pkt[i * 4 + 1] = c0;
          pkt[i * 4 + 2] = c1;
          pkt[i * 4 + 3] = c2;
        }
        await ctx.transport.sendRaw(pkt);
      }
    });
  }
});
