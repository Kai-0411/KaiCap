// SPDX-License-Identifier: GPL-2.0-only
// Ported from OpenRGB Controllers/RedragonController/RedragonMouseController (GPL-2.0-or-later)

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple, hexToRgb } from '../core/color-codec.js';

const REDRAGON_HW_MODES = [
  { id: 0x02, label: 'Static' },
  { id: 0x04, label: 'Breathing' },
  { id: 0x01, label: 'Random Breathing' },
  { id: 0x00, label: 'Wave' },
  { id: 0x08, label: 'Rainbow' },
  { id: 0x10, label: 'Flashing' }
];

function buildWritePacket(address, dataBytes) {
  const pkt = new Uint8Array(15);
  pkt[0] = 0xf3;
  pkt[1] = address & 0xff;
  pkt[2] = (address >> 8) & 0xff;
  pkt[3] = dataBytes.length & 0xff;
  for (let i = 0; i < dataBytes.length && i + 7 < pkt.length; i++) {
    pkt[7 + i] = dataBytes[i] & 0xff;
  }
  return pkt;
}

function buildApplyPacket() {
  const pkt = new Uint8Array(15);
  pkt[0] = 0xf1;
  pkt[1] = 0x02;
  pkt[2] = 0x04;
  return pkt;
}

export const REDRAGON_MOUSE_DRIVER = defineDriver({
  id: 'redragon-mouse',
  name: 'Redragon Holtek Gaming Mouse',
  category: 'mouse',
  status: 'beta',
  sourceNote: 'Ported from OpenRGB RedragonMouseController (0x04D9 / 0xFFA0, Feature Report 0x02)',
  layoutIds: ['mouse-8zone'],
  defaultLayoutId: 'mouse-8zone',
  filters: [
    { vendorId: 0x04d9, usagePage: 0xffa0 }
  ],
  defaultTransport: {
    usagePage: 0xffa0,
    usage: 0x01,
    reportType: 'feature',
    reportId: 0x02,
    packetLength: 15,
    minPacketLength: 15,
    packetDelayMs: 5,
    colorOrder: 'RGB'
  },
  capabilities: {
    softwareSync: true,
    customPainter: true,
    hardwareModes: REDRAGON_HW_MODES
  },

  async connect(ctx) {
    return {
      vendorId: ctx.device.vendorId,
      productId: ctx.device.productId,
      productName: ctx.device.productName || 'Redragon Gaming Mouse'
    };
  },

  async setLeds(colorsById, layout, ctx) {
    const primary = colorsById.LOGO || colorsById[layout.nodes[0]?.id] || { r: 0, g: 0, b: 0 };
    const [c0, c1, c2] = mapChannelTuple(primary.r, primary.g, primary.b, ctx.tweaks.colorOrder);

    await ctx.transport.enqueueFrame(async () => {
      await ctx.transport.sendRaw(buildWritePacket(0x0449, [c0, c1, c2]));
      await ctx.transport.sendRaw(buildApplyPacket());
    });
  },

  async setHardwareMode(cfg, ctx) {
    const mode = Number(cfg.modeId ?? 0x02);
    const speed = Math.max(0, Math.min(4, Number(cfg.speed ?? 2)));
    const rgb = cfg.colorHex && cfg.colorHex !== 'multi'
      ? hexToRgb(cfg.colorHex)
      : { r: 59, g: 130, b: 246 };
    const [c0, c1, c2] = mapChannelTuple(rgb.r, rgb.g, rgb.b, ctx.tweaks.colorOrder);

    await ctx.transport.send(buildWritePacket(0x0449, [c0, c1, c2, 0x01, speed, mode]));
    await ctx.transport.send(buildApplyPacket());
  }
});
