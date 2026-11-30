// SPDX-License-Identifier: GPL-2.0-only
// Ported from OpenRGB Controllers/AsusAuraUSBController (GPL-2.0-or-later)

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple, hexToRgb } from '../core/color-codec.js';

const ASUS_VID = 0x0b05;

const AURA_HW_MODES = [
  { id: 0, label: 'Static' },
  { id: 1, label: 'Breathing' },
  { id: 2, label: 'Color Cycle' },
  { id: 3, label: 'Rainbow' },
  { id: 4, label: 'Reactive' },
  { id: 5, label: 'Ripple' },
  { id: 6, label: 'Starry Night' },
  { id: 7, label: 'Quicksand' },
  { id: 8, label: 'Current' },
  { id: 9, label: 'Raindrop' }
];

export const ASUS_AURA_USB_DRIVER = defineDriver({
  id: 'asus-aura-usb',
  name: 'ASUS ROG Aura USB Keyboard / Mouse',
  category: 'keyboard',
  status: 'beta',
  sourceNote: 'Ported from OpenRGB AsusAuraUSBController (0x0B05, 0xFF00 / 0xFF01 / 0xFF13)',
  layoutIds: ['ansi-60', 'ansi-75', 'ansi-tkl-87', 'ansi-full-104', 'mouse-8zone', 'ledstrip', 'mousepad', 'headset-stand'],
  defaultLayoutId: 'ansi-tkl-87',
  filters: [
    { vendorId: ASUS_VID, usagePage: 0xff00 },
    { vendorId: ASUS_VID, usagePage: 0xff01 },
    { vendorId: ASUS_VID, usagePage: 0xff13 }
  ],
  defaultTransport: {
    usagePage: 0xff00,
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
    hardwareModes: AURA_HW_MODES
  },

  async connect(ctx) {
    return {
      vendorId: ctx.device.vendorId,
      productId: ctx.device.productId,
      productName: ctx.device.productName || 'ASUS Aura USB Device'
    };
  },

  async setLeds(colorsById, layout, ctx) {
    const perPacket = 15;
    const total = layout.nodes.length;

    await ctx.transport.enqueueFrame(async () => {
      for (let start = 0; start < total; start += perPacket) {
        const count = Math.min(perPacket, total - start);
        const pkt = new Uint8Array(64);
        pkt[0] = 0xc0;
        pkt[1] = 0x81;
        pkt[2] = count;
        pkt[3] = 0x00;

        for (let j = 0; j < count; j++) {
          const node = layout.nodes[start + j];
          const c = colorsById[node.id] || { r: 0, g: 0, b: 0 };
          const [c0, c1, c2] = mapChannelTuple(c.r, c.g, c.b, ctx.tweaks.colorOrder);
          pkt[4 + j * 4] = (start + j) & 0xff;
          pkt[5 + j * 4] = c0;
          pkt[6 + j * 4] = c1;
          pkt[7 + j * 4] = c2;
        }
        await ctx.transport.sendRaw(pkt);
      }
    });
  },

  async setHardwareMode(cfg, ctx) {
    const mode = Number(cfg.modeId ?? 0);
    const speed = Math.max(0, Math.min(4, Number(cfg.speed ?? 2)));
    const brightness = Math.max(0, Math.min(4, Number(cfg.brightness ?? 4)));
    const colorMode = cfg.colorHex === 'multi' ? 0x01 : 0x00;
    const rgb = cfg.colorHex && cfg.colorHex !== 'multi'
      ? hexToRgb(cfg.colorHex)
      : { r: 59, g: 130, b: 246 };
    const [c0, c1, c2] = mapChannelTuple(rgb.r, rgb.g, rgb.b, ctx.tweaks.colorOrder);

    const pkt = new Uint8Array(64);
    pkt[0] = 0x51;
    pkt[1] = 0x2c;
    pkt[2] = mode;
    pkt[3] = 0x00;
    pkt[4] = speed;
    pkt[5] = brightness;
    pkt[6] = colorMode;
    pkt[7] = 0x00;
    pkt[8] = 0x02;
    pkt[9] = c0;
    pkt[10] = c1;
    pkt[11] = c2;

    await ctx.transport.send(pkt);
  }
});
