// SPDX-License-Identifier: GPL-2.0-only
// Ported from OpenRGB Controllers/QMKController/QMKOpenRGBController (GPL-2.0-or-later)

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple, hexToHsv } from '../core/color-codec.js';

const CMD_GET_PROTOCOL_VERSION = 0x01;
const CMD_GET_DEVICE_INFO = 0x03;
const CMD_SET_MODE = 0x07;
const CMD_DIRECT_SET_LEDS = 0x09;

const QMK_HW_MODES = [
  { id: 1, label: 'OpenRGB Direct' },
  { id: 2, label: 'Solid Color' },
  { id: 3, label: 'Alpha Mod' },
  { id: 4, label: 'Gradient Up-Down' },
  { id: 5, label: 'Gradient Left-Right' },
  { id: 6, label: 'Breathing' },
  { id: 13, label: 'Cycle All' },
  { id: 14, label: 'Cycle Left-Right' },
  { id: 18, label: 'Rainbow Moving Chevron' },
  { id: 25, label: 'Jellybean Raindrops' },
  { id: 29, label: 'Typing Heatmap' },
  { id: 30, label: 'Digital Rain' }
];

export const QMK_RAW_HID_DRIVER = defineDriver({
  id: 'qmk-openrgb',
  name: 'QMK / Keychron / SonixQMK Keyboard',
  category: 'keyboard',
  status: 'beta',
  sourceNote: 'Ported from OpenRGB QMKOpenRGBController (Raw HID 0xFF60/0x61)',
  layoutIds: ['ansi-60', 'iso-60', 'ansi-65', 'ansi-75', 'ansi-tkl-87', 'ansi-96', 'ansi-full-104', 'ansi-40', 'alice-68'],
  defaultLayoutId: 'ansi-tkl-87',
  filters: [
    { usagePage: 0xff60, usage: 0x61 },
    { usagePage: 0xff60 },
    { vendorId: 0x3434, usagePage: 0xff60, usage: 0x61 }, // Keychron
    { vendorId: 0x2e8a, usagePage: 0xff60, usage: 0x61 }, // RP2040 QMK
    { vendorId: 0x20a0, usagePage: 0xff60, usage: 0x61 }, // QMK / Claymore
    { vendorId: 0xfeed, usagePage: 0xff60, usage: 0x61 }, // QMK default
    { vendorId: 0x320f, usagePage: 0xff60, usage: 0x61 }, // Glorious / MonsGeek / Akko
    { vendorId: 0x19f5, usagePage: 0xff60, usage: 0x61 }, // NuPhy / OEM QMK
    { vendorId: 0x04d8, usagePage: 0xff60, usage: 0x61 }
  ],
  defaultTransport: {
    usagePage: 0xff60,
    usage: 0x61,
    reportType: 'output',
    reportId: 0,
    packetLength: 64,
    minPacketLength: 32,
    packetDelayMs: 1,
    colorOrder: 'RGB'
  },
  capabilities: {
    softwareSync: true,
    customPainter: true,
    hardwareModes: QMK_HW_MODES
  },

  async connect(ctx) {
    let ledCount = null;
    try {
      ctx.transport.clearInputQueue();
      await ctx.transport.send([CMD_GET_PROTOCOL_VERSION]);
      await ctx.transport.readInputReport();
      await ctx.transport.send([CMD_GET_DEVICE_INFO]);
      const info = await ctx.transport.readInputReport();
      if (info?.data?.length >= 2) ledCount = info.data[0];
    } catch {
      // Allow connection even if firmware omits query response on alternate descriptors
    }
    return {
      vendorId: ctx.device.vendorId,
      productId: ctx.device.productId,
      productName: ctx.device.productName || 'QMK OpenRGB Keyboard',
      ledCount
    };
  },

  async setLeds(colorsById, layout, ctx) {
    const ledsPerPacket = 20;
    const total = layout.nodes.length;

    await ctx.transport.enqueueFrame(async () => {
      for (let start = 0; start < total; start += ledsPerPacket) {
        const count = Math.min(ledsPerPacket, total - start);
        const pkt = new Uint8Array(64);
        pkt[0] = CMD_DIRECT_SET_LEDS;
        pkt[1] = start & 0xff;
        pkt[2] = count & 0xff;
        for (let i = 0; i < count; i++) {
          const node = layout.nodes[start + i];
          const c = colorsById[node.id] || { r: 0, g: 0, b: 0 };
          const [c0, c1, c2] = mapChannelTuple(c.r, c.g, c.b, ctx.tweaks.colorOrder);
          pkt[3 + i * 3] = c0;
          pkt[4 + i * 3] = c1;
          pkt[5 + i * 3] = c2;
        }
        await ctx.transport.sendRaw(pkt);
      }
    });
  },

  async setHardwareMode(cfg, ctx) {
    const mode = Number(cfg.modeId ?? 1);
    const speed = Math.round((Number(cfg.speed ?? 2) / 4) * 255);
    const hsv = cfg.colorHex && cfg.colorHex !== 'multi'
      ? hexToHsv(cfg.colorHex)
      : { h: 128, s: 255, v: 230 };
    const brightnessMap = [32, 85, 145, 200, 255];
    const val = brightnessMap[Number(cfg.brightness ?? 4)] ?? 255;
    await ctx.transport.send([CMD_SET_MODE, hsv.h, hsv.s, val, mode, speed, 0]);
  }
});
