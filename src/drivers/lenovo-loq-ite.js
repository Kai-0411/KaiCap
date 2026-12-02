// SPDX-License-Identifier: GPL-2.0-only
// Clean-room WebHID 4-zone RGB driver for Lenovo LOQ / Legion ITE 0x048D:0xC993 (0xFF89 / 0x00CC)

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple, hexToRgb } from '../core/color-codec.js';

const ITE_VID = 0x048d;

const LOQ_HW_MODES = [
  { id: 0, label: 'Off' },
  { id: 1, label: 'Static' },
  { id: 3, label: 'Breathing' },
  { id: 4, label: 'Wave' },
  { id: 6, label: 'Hue Cycle' }
];

function sampleFourZones(colorsById, layout, colorOrder) {
  const zones = [
    { r: 0, g: 0, b: 0, count: 0 },
    { r: 0, g: 0, b: 0, count: 0 },
    { r: 0, g: 0, b: 0, count: 0 },
    { r: 0, g: 0, b: 0, count: 0 }
  ];

  for (const node of layout.nodes) {
    const c = colorsById[node.id];
    if (!c) continue;
    const zIdx = layout.id === 'laptop-4zone'
      ? Math.max(0, Math.min(3, node.ledIndex ?? 0))
      : Math.max(0, Math.min(3, Math.floor((node.nx ?? 0.5) * 4)));
    zones[zIdx].r += c.r;
    zones[zIdx].g += c.g;
    zones[zIdx].b += c.b;
    zones[zIdx].count++;
  }

  return zones.map(z => {
    const r = z.count > 0 ? Math.round(z.r / z.count) : 0;
    const g = z.count > 0 ? Math.round(z.g / z.count) : 0;
    const b = z.count > 0 ? Math.round(z.b / z.count) : 0;
    return mapChannelTuple(r, g, b, colorOrder);
  });
}

export const LENOVO_LOQ_ITE_DRIVER = defineDriver({
  id: 'lenovo-loq-ite',
  name: 'Lenovo LOQ / Legion 4-Zone RGB (ITE 0x048D:0xC993)',
  category: 'keyboard',
  status: 'beta',
  sourceNote: 'Requires desktop bridge or unblocked ITE 0x048D:0xC993 (0xFF89/0xCC Feature 32B)',
  layoutIds: ['laptop-4zone', 'ansi-60', 'ansi-75', 'ansi-tkl-87', 'ansi-full-104'],
  defaultLayoutId: 'laptop-4zone',
  filters: [
    { vendorId: ITE_VID, productId: 0xc993, usagePage: 0xff89, usage: 0x00cc },
    { vendorId: ITE_VID, productId: 0xc993, usagePage: 0xff89, usage: 0x0007 },
    { vendorId: ITE_VID, usagePage: 0xff89, usage: 0x00cc }
  ],
  defaultTransport: {
    usagePage: 0xff89,
    usage: 0x00cc,
    reportType: 'feature',
    reportId: 0xcc,
    packetLength: 32,
    minPacketLength: 32,
    packetDelayMs: 6,
    colorOrder: 'RGB'
  },
  capabilities: {
    softwareSync: true,
    customPainter: true,
    hardwareModes: LOQ_HW_MODES
  },

  async connect(ctx) {
    return {
      vendorId: ctx.device.vendorId,
      productId: ctx.device.productId,
      productName: ctx.device.productName || 'Lenovo LOQ 4-Zone Keyboard'
    };
  },

  async setLeds(colorsById, layout, ctx) {
    const zoneTuples = sampleFourZones(colorsById, layout, ctx.tweaks.colorOrder);
    const pkt = new Uint8Array(32);
    pkt[0] = 0x16;
    pkt[1] = 0x01; // Static / Direct
    pkt[2] = 0x01; // Speed
    pkt[3] = 0x02; // Brightness (1..2)
    for (let z = 0; z < 4; z++) {
      const [c0, c1, c2] = zoneTuples[z];
      pkt[4 + z * 3] = c0;
      pkt[5 + z * 3] = c1;
      pkt[6 + z * 3] = c2;
    }
    await ctx.transport.enqueueFrame(() => ctx.transport.sendRaw(pkt));
  },

  async setHardwareMode(cfg, ctx) {
    const modeId = Number(cfg.modeId ?? 1);
    const speed = Math.max(1, Math.min(4, Number(cfg.speed ?? 2)));
    const bright = Math.max(1, Math.min(2, Math.round(Number(cfg.brightness ?? 4) / 2) || 1));
    const rgb = cfg.colorHex && cfg.colorHex !== 'multi'
      ? hexToRgb(cfg.colorHex)
      : { r: 0, g: 180, b: 255 };
    const [c0, c1, c2] = mapChannelTuple(rgb.r, rgb.g, rgb.b, ctx.tweaks.colorOrder);

    const pkt = new Uint8Array(32);
    pkt[0] = 0x16;
    pkt[1] = modeId;
    pkt[2] = speed;
    pkt[3] = modeId === 0 ? 0x00 : bright;
    for (let z = 0; z < 4; z++) {
      pkt[4 + z * 3] = modeId === 0 ? 0 : c0;
      pkt[5 + z * 3] = modeId === 0 ? 0 : c1;
      pkt[6 + z * 3] = modeId === 0 ? 0 : c2;
    }
    await ctx.transport.send(pkt);
  }
});
