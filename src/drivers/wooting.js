// SPDX-License-Identifier: GPL-2.0-only
// Ported from OpenRGB Controllers/WootingKeyboardController (GPL-2.0-or-later)

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple } from '../core/color-codec.js';

const WOOTING_MAGIC_0 = 0xd0;
const WOOTING_MAGIC_1 = 0xda;
const WOOTING_RAW_COLORS_REPORT = 11;
const WOOTING_COLOR_INIT_COMMAND = 33;

function toRgb565(r, g, b) {
  return ((r & 0xf8) << 8) | ((g & 0xfc) << 3) | ((b & 0xf8) >> 3);
}

export const WOOTING_DRIVER = defineDriver({
  id: 'wooting-v2',
  name: 'Wooting Keyboard (V2 RGB565)',
  category: 'keyboard',
  status: 'beta',
  sourceNote: 'Ported from OpenRGB WootingV2KeyboardController (0x1337 / 0xFF55)',
  layoutIds: ['ansi-60', 'ansi-tkl-87', 'ansi-full-104'],
  defaultLayoutId: 'ansi-60',
  filters: [
    { vendorId: 0x31e3, usagePage: 0x1337 },
    { vendorId: 0x31e3, usagePage: 0xff55 },
    { vendorId: 0x03eb, usagePage: 0x1337 }
  ],
  defaultTransport: {
    usagePage: 0x1337,
    usage: 0x01,
    reportType: 'output',
    reportId: 0,
    packetLength: 256,
    minPacketLength: 7,
    packetDelayMs: 2,
    colorOrder: 'RGB'
  },
  capabilities: {
    softwareSync: true,
    customPainter: true,
    hardwareModes: []
  },

  async connect(ctx) {
    // Send 8-byte hidapi feature command (7-byte WebHID body under Report ID 0)
    await ctx.transport.send(
      [WOOTING_MAGIC_0, WOOTING_MAGIC_1, WOOTING_COLOR_INIT_COMMAND, 0, 0, 0, 0],
      { reportType: 'feature', reportId: 0, packetLength: 7 }
    );
    return {
      vendorId: ctx.device.vendorId,
      productId: ctx.device.productId,
      productName: ctx.device.productName || 'Wooting Keyboard'
    };
  },

  async setLeds(colorsById, layout, ctx) {
    const pkt = new Uint8Array(256);
    pkt[0] = WOOTING_MAGIC_0;
    pkt[1] = WOOTING_MAGIC_1;
    pkt[2] = WOOTING_RAW_COLORS_REPORT;

    const maxLeds = Math.min(layout.nodes.length, Math.floor((pkt.length - 3) / 2));
    for (let i = 0; i < maxLeds; i++) {
      const node = layout.nodes[i];
      const c = colorsById[node.id] || { r: 0, g: 0, b: 0 };
      const [c0, c1, c2] = mapChannelTuple(c.r, c.g, c.b, ctx.tweaks.colorOrder);
      const rgb16 = toRgb565(c0, c1, c2);
      pkt[3 + i * 2] = rgb16 & 0xff;
      pkt[4 + i * 2] = (rgb16 >> 8) & 0xff;
    }

    await ctx.transport.enqueueFrame(() => ctx.transport.sendRaw(pkt));
  }
});
