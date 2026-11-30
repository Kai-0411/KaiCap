// SPDX-License-Identifier: GPL-2.0-only
// Ported from OpenRGB Controllers/SteelSeriesController/SteelSeriesAerox3Controller (GPL-2.0-or-later)

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple } from '../core/color-codec.js';

const STEELSERIES_VID = 0x1038;

export const STEELSERIES_HID_DRIVER = defineDriver({
  id: 'steelseries-hid',
  name: 'SteelSeries Aerox / Apex (0xFFC0)',
  category: 'mouse',
  status: 'beta',
  sourceNote: 'Ported from OpenRGB SteelSeriesAerox3Controller (0x1038, 0xFFC0/0x01)',
  layoutIds: ['mouse-8zone', 'mousepad', 'headset-stand', 'ansi-60', 'ansi-tkl-87'],
  defaultLayoutId: 'mouse-8zone',
  filters: [
    { vendorId: STEELSERIES_VID, usagePage: 0xffc0, usage: 0x01 }
  ],
  defaultTransport: {
    usagePage: 0xffc0,
    usage: 0x01,
    reportType: 'output',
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
      productName: ctx.device.productName || 'SteelSeries RGB Device'
    };
  },

  async setLeds(colorsById, layout, ctx) {
    const zones = layout.nodes.slice(0, 8);
    const pkt = new Uint8Array(64);
    pkt[0] = 0x21;
    let mask = 0;

    zones.forEach((node, idx) => {
      mask |= (1 << idx);
      const c = colorsById[node.id] || { r: 0, g: 0, b: 0 };
      const [c0, c1, c2] = mapChannelTuple(c.r, c.g, c.b, ctx.tweaks.colorOrder);
      pkt[2 + idx * 3] = c0;
      pkt[3 + idx * 3] = c1;
      pkt[4 + idx * 3] = c2;
    });
    pkt[1] = mask & 0xff;

    await ctx.transport.enqueueFrame(() => ctx.transport.sendRaw(pkt));
  }
});
