// SPDX-License-Identifier: GPL-2.0-only
// Ported from OpenRGB Controllers/LogitechController/LogitechG815Controller & LogitechHIDPP20Controller (GPL-2.0-or-later)

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple } from '../core/color-codec.js';

const LOGITECH_VID = 0x046d;
const FRAME_LITTLE = 0x1f;
const COMMIT_BYTE = 0x7f;

export const LOGITECH_HIDPP_DRIVER = defineDriver({
  id: 'logitech-hidpp',
  name: 'Logitech G HID++ 2.0 (USB / Bluetooth)',
  category: 'keyboard',
  status: 'beta',
  sourceNote: 'Ported from OpenRGB LogitechG815 / HIDPP20 (0x046D, Report ID 0x11)',
  layoutIds: ['ansi-60', 'ansi-75', 'ansi-tkl-87', 'ansi-full-104', 'mouse-8zone'],
  defaultLayoutId: 'ansi-tkl-87',
  filters: [
    { vendorId: LOGITECH_VID, usagePage: 0xff43 },
    { vendorId: LOGITECH_VID, usagePage: 0xff00, usage: 0x02 },
    { vendorId: LOGITECH_VID, usagePage: 0xff00, usage: 0x01 },
    { vendorId: LOGITECH_VID, usagePage: 0xffa0, usage: 0x01 }
  ],
  defaultTransport: {
    usagePage: 0xff43,
    usage: 0x02,
    reportType: 'output',
    reportId: 0x11,
    packetLength: 19,
    minPacketLength: 19,
    packetDelayMs: 2,
    colorOrder: 'RGB'
  },
  capabilities: {
    softwareSync: true,
    customPainter: true,
    hardwareModes: []
  },

  async connect(ctx) {
    // Initialize direct mode via HID++ 2.0 long frames (Report ID 0x11, 19-byte body)
    await ctx.transport.send([0xff, 0x08, 0x3e]);
    await ctx.transport.send([0xff, 0x08, 0x1e]);
    const init3 = new Uint8Array(19);
    init3[0] = 0xff;
    init3[1] = 0x0f;
    init3[2] = 0x1e;
    init3[3] = 0x01;
    init3[15] = 0x01;
    await ctx.transport.send(init3);

    return {
      vendorId: ctx.device.vendorId,
      productId: ctx.device.productId,
      productName: ctx.device.productName || 'Logitech HID++ Device'
    };
  },

  async setLeds(colorsById, layout, ctx) {
    const nodes = layout.nodes;
    const perFrame = 4;

    await ctx.transport.enqueueFrame(async () => {
      for (let start = 0; start < nodes.length; start += perFrame) {
        const pkt = new Uint8Array(19);
        pkt[0] = 0xff;
        pkt[1] = 0x10;
        pkt[2] = FRAME_LITTLE;
        for (let i = 0; i < perFrame && start + i < nodes.length; i++) {
          const node = nodes[start + i];
          const c = colorsById[node.id] || { r: 0, g: 0, b: 0 };
          const [c0, c1, c2] = mapChannelTuple(c.r, c.g, c.b, ctx.tweaks.colorOrder);
          const off = 3 + i * 4;
          pkt[off] = (start + i + 1) & 0xff;
          pkt[off + 1] = c0;
          pkt[off + 2] = c1;
          pkt[off + 3] = c2;
        }
        await ctx.transport.sendRaw(pkt);
      }
      await ctx.transport.sendRaw([0xff, 0x10, COMMIT_BYTE]);
    });
  }
});
