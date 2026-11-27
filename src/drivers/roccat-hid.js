// SPDX-License-Identifier: GPL-2.0-only
// Ported from OpenRGB Controllers/RoccatController/RoccatBurstController (GPL-2.0-or-later)

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple } from '../core/color-codec.js';

const ROCCAT_VID = 0x1e7d;
const TURTLE_BEACH_VID = 0x10f5;

export const ROCCAT_HID_DRIVER = defineDriver({
  id: 'roccat-hid',
  name: 'Roccat / Turtle Beach Burst & Kone',
  category: 'mouse',
  status: 'beta',
  sourceNote: 'Ported from OpenRGB RoccatBurstController (0x1E7D / 0x10F5, Feature 0x0E/0x0D)',
  layoutIds: ['mouse-8zone'],
  defaultLayoutId: 'mouse-8zone',
  filters: [
    { vendorId: ROCCAT_VID, usagePage: 0xff01 },
    { vendorId: ROCCAT_VID, usagePage: 0xff00 },
    { vendorId: TURTLE_BEACH_VID, usagePage: 0xff01 }
  ],
  defaultTransport: {
    usagePage: 0xff01,
    usage: 0x01,
    reportType: 'feature',
    reportId: 0x0d,
    packetLength: 10,
    minPacketLength: 5,
    packetDelayMs: 5,
    colorOrder: 'RGB'
  },
  capabilities: {
    softwareSync: true,
    customPainter: true,
    hardwareModes: []
  },

  async connect(ctx) {
    // Enable direct control mode (Report ID 0x0E, 5-byte body after reportId)
    await ctx.transport.send([0x06, 0x01, 0x01, 0x00, 0xff], {
      reportType: 'feature',
      reportId: 0x0e,
      packetLength: 5
    });
    return {
      vendorId: ctx.device.vendorId,
      productId: ctx.device.productId,
      productName: ctx.device.productName || 'Roccat Gaming Mouse'
    };
  },

  async setLeds(colorsById, layout, ctx) {
    const zones = layout.nodes.slice(0, 3);
    const pkt = new Uint8Array(10);
    pkt[0] = 0x0b;
    zones.forEach((node, idx) => {
      const c = colorsById[node.id] || { r: 0, g: 0, b: 0 };
      const [c0, c1, c2] = mapChannelTuple(c.r, c.g, c.b, ctx.tweaks.colorOrder);
      pkt[1 + idx * 3] = c0;
      pkt[2 + idx * 3] = c1;
      pkt[3 + idx * 3] = c2;
    });

    await ctx.transport.enqueueFrame(() => ctx.transport.sendRaw(pkt));
  },

  async disconnect(ctx) {
    if (ctx.transport) {
      await ctx.transport.send([0x06, 0x01, 0x00, 0x00, 0xff], {
        reportType: 'feature',
        reportId: 0x0e,
        packetLength: 5
      });
    }
  }
});
