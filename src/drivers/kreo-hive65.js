// SPDX-License-Identifier: GPL-2.0-only
// Ported from PushkarDesai-06/Kreo-Hive65-Rgb-Linux

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple } from '../core/color-codec.js';

const KREO_VID = 0x258a;
const KREO_HIVE65_PID = 0x010c;
const HIVE65_HEADER = [0x06, 0x08, 0x00, 0x00, 0x01, 0x00, 0x7a, 0x01];

export const KREO_HIVE65_DRIVER = defineDriver({
  id: 'kreo-hive65',
  name: 'Kreo Hive 65',
  category: 'keyboard',
  status: 'experimental',
  sourceNote: 'Ported from PushkarDesai-06/Kreo-Hive65-Rgb-Linux (0x258A:0x010C 520B Output)',
  layoutIds: ['ansi-65', 'ansi-60', 'ansi-75'],
  defaultLayoutId: 'ansi-65',
  filters: [
    { vendorId: KREO_VID, productId: KREO_HIVE65_PID, usagePage: 0xff00 },
    { vendorId: KREO_VID, productId: KREO_HIVE65_PID }
  ],
  defaultTransport: {
    usagePage: 0xff00,
    reportType: 'output',
    reportId: 0x06,
    packetLength: 520,
    minPacketLength: 520,
    packetDelayMs: 4,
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
      productName: ctx.device.productName || 'Kreo Hive 65'
    };
  },

  async setLeds(colorsById, layout, ctx) {
    const nodes = layout.nodes;
    const pkt = new Uint8Array(520);
    for (let i = 0; i < HIVE65_HEADER.length; i++) {
      pkt[i] = HIVE65_HEADER[i];
    }

    const maxSlots = Math.min(nodes.length, 126);
    for (let i = 0; i < maxSlots; i++) {
      const node = nodes[i];
      const c = colorsById[node.id] || { r: 0, g: 0, b: 0 };
      const [c0, c1, c2] = mapChannelTuple(c.r, c.g, c.b, ctx.tweaks.colorOrder);
      const offset = 8 + i * 3;
      if (offset + 2 < 520) {
        pkt[offset] = c0;
        pkt[offset + 1] = c1;
        pkt[offset + 2] = c2;
      }
    }

    await ctx.transport.enqueueFrame(async () => {
      await ctx.transport.sendRaw(pkt);
    });
  },

  async blackOut(layout, ctx) {
    const pkt = new Uint8Array(520);
    for (let i = 0; i < HIVE65_HEADER.length; i++) {
      pkt[i] = HIVE65_HEADER[i];
    }
    await ctx.transport.enqueueFrame(async () => {
      await ctx.transport.sendRaw(pkt);
    });
  }
});
