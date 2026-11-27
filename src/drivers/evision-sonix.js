// SPDX-License-Identifier: GPL-2.0-only
// Ported from OpenRGB Controllers/EVisionKeyboardController (GPL-2.0-or-later)

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple } from '../core/color-codec.js';

const EVISION_CMD_BEGIN = 0x01;
const EVISION_CMD_END = 0x02;
const EVISION_CMD_COLOR = 0x11;

/**
 * Compute 16-bit LE additive checksum across bytes [2..62] of the 63-byte body
 * (corresponding to bytes [3..63] in OpenRGB's 64-byte hidapi buffer after Report ID 0x04).
 */
export function buildEvisionPacket(commandByte, payloadBytes = []) {
  const body = new Uint8Array(63);
  body[2] = commandByte & 0xff;
  for (let i = 0; i < payloadBytes.length && i + 3 < body.length; i++) {
    body[3 + i] = payloadBytes[i] & 0xff;
  }
  let sum = 0;
  for (let i = 2; i < body.length; i++) {
    sum += body[i];
  }
  body[0] = sum & 0xff;
  body[1] = (sum >> 8) & 0xff;
  return body;
}

export const EVISION_SONIX_DRIVER = defineDriver({
  id: 'evision-sonix',
  name: 'EVision / Sonix SN32 Keyboard',
  category: 'keyboard',
  status: 'beta',
  sourceNote: 'Ported from OpenRGB EVisionKeyboardController (0xFF1C, Report ID 0x04)',
  layoutIds: ['ansi-60', 'ansi-75', 'ansi-tkl-87', 'ansi-full-104'],
  defaultLayoutId: 'ansi-tkl-87',
  filters: [
    { vendorId: 0x0c45, usagePage: 0xff1c },
    { vendorId: 0x320f, usagePage: 0xff1c },
    { vendorId: 0x3299, usagePage: 0xff1c }
  ],
  defaultTransport: {
    usagePage: 0xff1c,
    usage: 0x01,
    reportType: 'output',
    reportId: 0x04,
    packetLength: 63,
    minPacketLength: 16,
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
      productName: ctx.device.productName || 'EVision / Sonix Keyboard'
    };
  },

  async setLeds(colorsById, layout, ctx) {
    const total = layout.nodes.length * 3;
    const rgbBuf = new Uint8Array(total);
    for (let i = 0; i < layout.nodes.length; i++) {
      const c = colorsById[layout.nodes[i].id] || { r: 0, g: 0, b: 0 };
      const [c0, c1, c2] = mapChannelTuple(c.r, c.g, c.b, ctx.tweaks.colorOrder);
      rgbBuf[i * 3] = c0;
      rgbBuf[i * 3 + 1] = c1;
      rgbBuf[i * 3 + 2] = c2;
    }

    const maxData = 54;
    await ctx.transport.enqueueFrame(async () => {
      await ctx.transport.sendRaw(buildEvisionPacket(EVISION_CMD_BEGIN));
      for (let offset = 0; offset < rgbBuf.length; offset += maxData) {
        const size = Math.min(maxData, rgbBuf.length - offset);
        const chunk = rgbBuf.subarray(offset, offset + size);
        await ctx.transport.sendRaw(buildEvisionPacket(EVISION_CMD_COLOR, [
          size,
          offset & 0xff,
          (offset >> 8) & 0xff,
          ...chunk
        ]));
      }
      await ctx.transport.sendRaw(buildEvisionPacket(EVISION_CMD_END));
    });
  }
});
