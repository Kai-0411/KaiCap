// SPDX-License-Identifier: GPL-2.0-only
// Ported from OpenRGB Controllers/EVisionKeyboardController (GPL-2.0-or-later)

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple, hexToRgb } from '../core/color-codec.js';

const EVISION_CMD_BEGIN = 0x01;
const EVISION_CMD_END = 0x02;
const EVISION_CMD_SET_PARAMETER = 0x06;
const EVISION_CMD_COLOR = 0x11;
const EVISION_SPEED_BY_STEP = [5, 4, 3, 1, 0];

const EVISION_HW_MODES = [
  { id: 0x06, label: 'Static' },
  { id: 0x05, label: 'Breathing' },
  { id: 0x04, label: 'Spectrum Cycle' },
  { id: 0x01, label: 'Color Wave (Short)' },
  { id: 0x02, label: 'Color Wave (Long)' },
  { id: 0x03, label: 'Color Wheel' },
  { id: 0x07, label: 'Reactive' },
  { id: 0x08, label: 'Reactive Ripple' },
  { id: 0x09, label: 'Reactive Line' },
  { id: 0x0a, label: 'Starlight' },
  { id: 0x0f, label: 'Starlight (Slow)' },
  { id: 0x0b, label: 'Blooming' },
  { id: 0x0c, label: 'Vertical Rainbow' },
  { id: 0x0d, label: 'Hurricane' },
  { id: 0x0e, label: 'Accumulate' },
  { id: 0x10, label: 'Visor' },
  { id: 0x11, label: 'Surmount' },
  { id: 0x12, label: 'Rainbow Circle' },
  { id: 0x14, label: 'Custom (Per-LED)' }
];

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
    hardwareModes: EVISION_HW_MODES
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
  },

  async setHardwareMode(cfg, ctx) {
    const mode = Number(cfg.modeId ?? 0x06) & 0xff;
    const brightness = Math.max(0, Math.min(4, Math.round(Number(cfg.brightness ?? 4))));
    const speedIdx = Math.max(0, Math.min(4, Math.round(Number(cfg.speed ?? 2))));
    const speed = EVISION_SPEED_BY_STEP[speedIdx] ?? 3;
    const direction = Number(cfg.direction ?? 0) & 0xff;
    const randomFlag = cfg.colorHex === 'multi' ? 1 : 0;
    const rgb = cfg.colorHex && cfg.colorHex !== 'multi'
      ? hexToRgb(cfg.colorHex)
      : { r: 59, g: 130, b: 246 };
    const [c0, c1, c2] = mapChannelTuple(rgb.r, rgb.g, rgb.b, ctx.tweaks.colorOrder);

    await ctx.transport.send(buildEvisionPacket(EVISION_CMD_SET_PARAMETER, [
      8,
      0x00,
      0x00,
      0x00,
      mode,
      brightness,
      speed,
      direction,
      randomFlag,
      c0,
      c1,
      c2
    ]));
  }
});
