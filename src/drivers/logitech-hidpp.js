// SPDX-License-Identifier: GPL-2.0-only
// Ported from OpenRGB Controllers/LogitechController/LogitechG815Controller & LogitechHIDPP20Controller (GPL-2.0-or-later)

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple, hexToRgb } from '../core/color-codec.js';

const LOGITECH_VID = 0x046d;
const FRAME_LITTLE = 0x1f;
const COMMIT_BYTE = 0x7f;

const hwModeActiveTransports = new WeakSet();

const LOGITECH_HW_MODES = [
  { id: 0x01, label: 'Static' },
  { id: 0x02, label: 'Breathing' },
  { id: 0x03, label: 'Spectrum Cycle' },
  { id: 0x04, label: 'Rainbow Wave' },
  { id: 0x00, label: 'Off' }
];

const LOGITECH_SPEED_BY_STEP = [0xc8, 0x78, 0x32, 0x18, 0x0a];

async function initDirectMode(transport) {
  await transport.send([0xff, 0x08, 0x3e]);
  await transport.send([0xff, 0x08, 0x1e]);
  const init3 = new Uint8Array(19);
  init3[0] = 0xff;
  init3[1] = 0x0f;
  init3[2] = 0x1e;
  init3[3] = 0x01;
  init3[15] = 0x01;
  await transport.send(init3);
}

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
    hardwareModes: LOGITECH_HW_MODES
  },

  async connect(ctx) {
    hwModeActiveTransports.delete(ctx.transport);
    // Initialize direct mode via HID++ 2.0 long frames (Report ID 0x11, 19-byte body)
    await initDirectMode(ctx.transport);

    return {
      vendorId: ctx.device.vendorId,
      productId: ctx.device.productId,
      productName: ctx.device.productName || 'Logitech HID++ Device'
    };
  },

  async setLeds(colorsById, layout, ctx) {
    if (hwModeActiveTransports.has(ctx.transport)) {
      hwModeActiveTransports.delete(ctx.transport);
      await initDirectMode(ctx.transport);
    }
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
  },

  async setHardwareMode(cfg, ctx) {
    const mode = Number(cfg.modeId ?? 0x01) & 0xff;
    const speedIdx = Math.max(0, Math.min(4, Math.round(Number(cfg.speed ?? 2))));
    const speedMs = (LOGITECH_SPEED_BY_STEP[speedIdx] ?? 0x32) * 100;
    const brightPct = Math.max(1, Math.min(100, Math.round((Number(cfg.brightness ?? 4) / 4) * 100)));
    const rgb = cfg.colorHex && cfg.colorHex !== 'multi'
      ? hexToRgb(cfg.colorHex)
      : { r: 59, g: 130, b: 246 };
    const [c0, c1, c2] = mapChannelTuple(rgb.r, rgb.g, rgb.b, ctx.tweaks.colorOrder);

    await ctx.transport.enqueue(async () => {
      for (const zone of [0x00, 0x01]) {
        const pkt = new Uint8Array(19);
        pkt[0] = 0xff;
        pkt[1] = 0x0d;
        pkt[2] = 0x3d;
        pkt[3] = zone;
        pkt[4] = mode;
        pkt[5] = c0;
        pkt[6] = c1;
        pkt[7] = c2;
        if (mode === 0x01) {
          pkt[8] = 0x02;
        } else if (mode === 0x02) {
          pkt[8] = (speedMs >> 8) & 0xff;
          pkt[9] = speedMs & 0xff;
          pkt[11] = brightPct;
        } else if (mode === 0x03) {
          pkt[10] = (speedMs >> 8) & 0xff;
          pkt[11] = speedMs & 0xff;
          pkt[12] = brightPct;
        } else if (mode === 0x04) {
          pkt[11] = speedMs & 0xff;
          pkt[12] = 0x01;
          pkt[13] = brightPct;
          pkt[14] = (speedMs >> 8) & 0xff;
        }
        await ctx.transport.sendRaw(pkt);
      }
      await ctx.transport.sendRaw([0xff, 0x10, COMMIT_BYTE]);
      hwModeActiveTransports.add(ctx.transport);
    });
  }
});
