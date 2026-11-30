// SPDX-License-Identifier: GPL-2.0-only
// Ported from OpenRGB Controllers/CorsairPeripheralController (GPL-2.0-or-later)

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple, hexToRgb } from '../core/color-codec.js';

const CORSAIR_VID = 0x1b1c;
const CMD_WRITE = 0x07;
const CMD_STREAM = 0x7f;
const PROP_LIGHTING_CONTROL = 0x05;
const CTRL_HARDWARE = 0x01;
const CTRL_SOFTWARE = 0x02;
const PROP_SUBMIT_MOUSE = 0x22;
const PROP_SUBMIT_KB_24 = 0x28;

const hwModeActiveTransports = new WeakSet();

const CORSAIR_HW_MODES = [
  { id: 0x00, label: 'Color Shift' },
  { id: 0x01, label: 'Color Pulse' },
  { id: 0x02, label: 'Spiral' },
  { id: 0x03, label: 'Rainbow Wave' },
  { id: 0x04, label: 'Color Wave' },
  { id: 0x05, label: 'Visor' },
  { id: 0x06, label: 'Rain' },
  { id: 0x08, label: 'Type Key' },
  { id: 0x09, label: 'Type Ripple' }
];

function streamChunks(channelBytes) {
  const packets = [];
  const specs = [
    [1, 60, 0],
    [2, 60, 60],
    [3, 24, 120]
  ];
  for (const [packetId, size, offset] of specs) {
    const pkt = new Uint8Array(64);
    pkt[0] = CMD_STREAM;
    pkt[1] = packetId;
    pkt[2] = size;
    for (let i = 0; i < size && offset + i < channelBytes.length; i++) {
      pkt[4 + i] = channelBytes[offset + i];
    }
    packets.push(pkt);
  }
  return packets;
}

export const CORSAIR_HID_DRIVER = defineDriver({
  id: 'corsair-hid',
  name: 'Corsair RGB Peripheral (V1/V2)',
  category: 'keyboard',
  status: 'beta',
  sourceNote: 'Ported from OpenRGB CorsairPeripheralController (0x1B1C, 0xFFC2 / 0xFF42)',
  layoutIds: ['ansi-60', 'ansi-75', 'ansi-tkl-87', 'ansi-full-104', 'mouse-8zone', 'ledstrip', 'mousepad', 'headset-stand'],
  defaultLayoutId: 'ansi-tkl-87',
  filters: [
    { vendorId: CORSAIR_VID, usagePage: 0xffc2 },
    { vendorId: CORSAIR_VID, usagePage: 0xff42 }
  ],
  defaultTransport: {
    usagePage: 0xffc2,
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
    hardwareModes: CORSAIR_HW_MODES
  },

  async connect(ctx) {
    hwModeActiveTransports.delete(ctx.transport);
    // Switch controller into software lighting mode (0x03 for KB, 0x01 for Mouse)
    await ctx.transport.send([CMD_WRITE, PROP_LIGHTING_CONTROL, CTRL_SOFTWARE, 0x00, 0x03]);
    return {
      vendorId: ctx.device.vendorId,
      productId: ctx.device.productId,
      productName: ctx.device.productName || 'Corsair RGB Peripheral'
    };
  },

  async setLeds(colorsById, layout, ctx) {
    if (hwModeActiveTransports.has(ctx.transport)) {
      hwModeActiveTransports.delete(ctx.transport);
      await ctx.transport.send([CMD_WRITE, PROP_LIGHTING_CONTROL, CTRL_SOFTWARE, 0x00, layout.kind === 'mouse' ? 0x01 : 0x03]);
    }
    if (layout.kind === 'mouse') {
      const count = Math.min(layout.nodes.length, 14);
      const pkt = new Uint8Array(64);
      pkt[0] = CMD_WRITE;
      pkt[1] = PROP_SUBMIT_MOUSE;
      pkt[2] = count;
      pkt[3] = 0x00;
      for (let i = 0; i < count; i++) {
        const c = colorsById[layout.nodes[i].id] || { r: 0, g: 0, b: 0 };
        const [c0, c1, c2] = mapChannelTuple(c.r, c.g, c.b, ctx.tweaks.colorOrder);
        pkt[4 + i * 4] = i;
        pkt[5 + i * 4] = c0;
        pkt[6 + i * 4] = c1;
        pkt[7 + i * 4] = c2;
      }
      await ctx.transport.enqueueFrame(() => ctx.transport.sendRaw(pkt));
      return;
    }

    const rPlane = new Uint8Array(168);
    const gPlane = new Uint8Array(168);
    const bPlane = new Uint8Array(168);
    layout.nodes.forEach((node, idx) => {
      if (idx >= 144) return;
      const c = colorsById[node.id] || { r: 0, g: 0, b: 0 };
      const [c0, c1, c2] = mapChannelTuple(c.r, c.g, c.b, ctx.tweaks.colorOrder);
      rPlane[idx] = c0;
      gPlane[idx] = c1;
      bPlane[idx] = c2;
    });

    await ctx.transport.enqueueFrame(async () => {
      const channels = [
        [1, rPlane, 1],
        [2, gPlane, 1],
        [3, bPlane, 2]
      ];
      for (const [chanId, plane, finishVal] of channels) {
        for (const pkt of streamChunks(plane)) {
          await ctx.transport.sendRaw(pkt);
        }
        await ctx.transport.sendRaw([CMD_WRITE, PROP_SUBMIT_KB_24, chanId, 3, finishVal]);
      }
    });
  },

  async setHardwareMode(cfg, ctx) {
    const mode = Number(cfg.modeId ?? 0x03) & 0xff;
    const hwSpeed = Math.max(1, Math.min(3, Math.round(1 + (Number(cfg.speed ?? 2) / 4) * 2)));
    const hwBrightness = Math.max(0, Math.min(3, Math.round((Number(cfg.brightness ?? 4) / 4) * 3)));
    const isRandom = cfg.colorHex === 'multi';
    const baseDir = Math.max(1, Math.min(4, Number(cfg.direction ?? 1)));
    const direction = mode === 0x02 ? baseDir + 4 : baseDir;
    const rgb = !isRandom && cfg.colorHex ? hexToRgb(cfg.colorHex) : { r: 59, g: 130, b: 246 };
    const [c0, c1, c2] = mapChannelTuple(rgb.r, rgb.g, rgb.b, ctx.tweaks.colorOrder);

    await ctx.transport.enqueue(async () => {
      // 1. Hardware brightness
      await ctx.transport.sendRaw([CMD_WRITE, PROP_LIGHTING_CONTROL, 0x02, 0x00, hwBrightness]);
      // 2. Open "lght_00.d" onboard effect descriptor
      await ctx.transport.sendRaw([CMD_WRITE, 0x17, 0x05, 0x00, 0x6c, 0x67, 0x68, 0x74, 0x5f, 0x30, 0x30, 0x2e, 0x64]);
      // 3. Stream hardware mode parameters
      const pkt = new Uint8Array(64);
      pkt[0] = CMD_STREAM;
      pkt[1] = 0x01;
      pkt[2] = 0x0d;
      pkt[4] = mode;
      pkt[7] = direction;
      if (mode === 0x08) {
        pkt[8] = hwSpeed;
      } else {
        pkt[5] = hwSpeed;
      }
      if (isRandom) {
        pkt[6] = 0x01;
      } else {
        pkt[6] = 0x03;
        pkt[9] = c0; pkt[10] = c1; pkt[11] = c2; pkt[12] = 0xff;
        pkt[13] = c0; pkt[14] = c1; pkt[15] = c2; pkt[16] = 0xff;
      }
      await ctx.transport.sendRaw(pkt);
      // 4. Commit and switch into hardware lighting mode
      await ctx.transport.sendRaw([CMD_WRITE, 0x17, 0x09]);
      await ctx.transport.sendRaw([CMD_WRITE, 0x17, 0x08]);
      await ctx.transport.sendRaw([CMD_WRITE, PROP_LIGHTING_CONTROL, CTRL_HARDWARE]);
      hwModeActiveTransports.add(ctx.transport);
    });
  },

  async disconnect(ctx) {
    hwModeActiveTransports.delete(ctx.transport);
    if (ctx.transport) {
      await ctx.transport.send([CMD_WRITE, PROP_LIGHTING_CONTROL, CTRL_HARDWARE]);
    }
  }
});
