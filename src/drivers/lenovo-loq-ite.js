// SPDX-License-Identifier: GPL-2.0-only
// Clean-room WebHID 4-zone RGB driver for Lenovo LOQ / Legion ITE 0x048D:0xC993 (0xFF89 / 0x00CC)

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple, hexToRgb, clampByte } from '../core/color-codec.js';

const ITE_VID = 0x048d;

// Verified 4-zone ITE RGB PIDs across Lenovo LOQ, Legion 5 / 5 Pro / Slim, and IdeaPad Gaming 3
const LENOVO_4ZONE_PIDS = [
  0xc955, // Legion 5 / 5 Pro (2020)
  0xc963, // IdeaPad Gaming 3 (2021)
  0xc965, // Legion 5 / 5 Pro (2021)
  0xc973, // IdeaPad Gaming 3 (2022)
  0xc975, // Legion 5 / 5 Pro (2022)
  0xc983, // Lenovo LOQ (2023)
  0xc984, // Lenovo LOQ / Slim (2023)
  0xc985, // Legion 5 / Pro 5 (2023)
  0xc993, // Lenovo LOQ (2024+)
  0xc994, // Legion Slim / LOQ (2024+)
  0xc995  // Legion 5 / Pro 5 (2024+)
];

const LOQ_HW_MODES = [
  { id: 0, label: 'Off' },
  { id: 1, label: 'Static' },
  { id: 2, label: 'Breath' },
  { id: 3, label: 'Smooth' },
  { id: 4, label: 'Wave Right' },
  { id: 5, label: 'Wave Left' }
];

const LOQ_EFFECT_BYTE_BY_MODE = {
  0: 0x00, // Off
  1: 0x01, // Static
  2: 0x03, // Breath
  3: 0x06, // Smooth
  4: 0x04, // Wave Right (LTR)
  5: 0x04  // Wave Left (RTL)
};

const LOQ_RAINBOW_ZONES = [
  [255, 25, 25],
  [255, 210, 0],
  [0, 255, 115],
  [45, 125, 255]
];

const HW_BRIGHT_SCALE = [0.08, 0.24, 0.48, 0.76, 1.0];

function gammaDimChannel(val) {
  if (val <= 0) return 0;
  return Math.max(1, clampByte(Math.pow(val / 255, 2.2) * 255));
}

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

  let peak = 0;
  const tuples = zones.map(z => {
    const rawR = z.count > 0 ? Math.round(z.r / z.count) : 0;
    const rawG = z.count > 0 ? Math.round(z.g / z.count) : 0;
    const rawB = z.count > 0 ? Math.round(z.b / z.count) : 0;
    peak = Math.max(peak, rawR, rawG, rawB);
    const r = gammaDimChannel(rawR);
    const g = gammaDimChannel(rawG);
    const b = gammaDimChannel(rawB);
    return mapChannelTuple(r, g, b, colorOrder);
  });

  return { tuples, peak };
}

export const LENOVO_LOQ_ITE_DRIVER = defineDriver({
  id: 'lenovo-loq-ite',
  name: 'Lenovo LOQ / Legion 4-Zone RGB (ITE 0x048D)',
  category: 'keyboard',
  status: 'verified',
  sourceNote: 'WebHID ITE 0x048D Lenovo LOQ / Legion 4-zone RGB (0xFF89/0xCC Feature 32B)',
  layoutIds: ['laptop-4zone', 'ansi-60', 'ansi-75', 'ansi-tkl-87', 'ansi-full-104'],
  defaultLayoutId: 'laptop-4zone',
  filters: [
    ...LENOVO_4ZONE_PIDS.map(productId => ({ vendorId: ITE_VID, productId, usagePage: 0xff89, usage: 0x00cc })),
    ...LENOVO_4ZONE_PIDS.map(productId => ({ vendorId: ITE_VID, productId, usagePage: 0xff89, usage: 0x0007 })),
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
    const { tuples, peak } = sampleFourZones(colorsById, layout, ctx.tweaks.colorOrder);
    const pkt = new Uint8Array(32);
    pkt[0] = 0x16;
    pkt[1] = peak === 0 ? 0x00 : 0x01; // Off when pitch black, else Static/Direct
    pkt[2] = 0x01; // Speed
    pkt[3] = peak <= 75 ? 0x01 : 0x02; // Drop to Low hardware brightness when dim without mid-wave flicker
    for (let z = 0; z < 4; z++) {
      const [c0, c1, c2] = tuples[z];
      pkt[4 + z * 3] = c0;
      pkt[5 + z * 3] = c1;
      pkt[6 + z * 3] = c2;
    }
    await ctx.transport.enqueueFrame(() => ctx.transport.sendRaw(pkt));
  },

  async setHardwareMode(cfg, ctx) {
    const rawId = Number(cfg.modeId ?? 1);
    const brightIdx = Math.max(0, Math.min(4, Math.round(Number(cfg.brightness ?? 4))));
    const speed = Math.max(1, Math.min(4, Number(cfg.speed ?? 2) + 1 > 4 ? 4 : Math.max(1, Number(cfg.speed ?? 2))));
    const scale = HW_BRIGHT_SCALE[brightIdx] ?? 1.0;
    const hwBright = brightIdx >= 3 ? 0x02 : 0x01;
    const isMulti = cfg.colorMode === 0 || cfg.colorHex === 'multi';
    const singleRgb = !isMulti && cfg.colorHex ? hexToRgb(cfg.colorHex) : { r: 0, g: 180, b: 255 };

    // Map sequential UI modeId (0..5) to Lenovo EC hardware effect code
    const effectByte = LOQ_EFFECT_BYTE_BY_MODE[rawId] ?? 0x01;
    const pkt = new Uint8Array(32);
    pkt[0] = 0x16;
    pkt[1] = effectByte;
    pkt[2] = speed;
    pkt[3] = rawId === 0 ? 0x00 : hwBright;

    for (let z = 0; z < 4; z++) {
      const [baseR, baseG, baseB] = isMulti ? LOQ_RAINBOW_ZONES[z] : [singleRgb.r, singleRgb.g, singleRgb.b];
      const sr = rawId === 0 ? 0 : (baseR > 0 ? Math.max(1, clampByte(baseR * scale)) : 0);
      const sg = rawId === 0 ? 0 : (baseG > 0 ? Math.max(1, clampByte(baseG * scale)) : 0);
      const sb = rawId === 0 ? 0 : (baseB > 0 ? Math.max(1, clampByte(baseB * scale)) : 0);
      const [c0, c1, c2] = mapChannelTuple(sr, sg, sb, ctx.tweaks.colorOrder);
      pkt[4 + z * 3] = c0;
      pkt[5 + z * 3] = c1;
      pkt[6 + z * 3] = c2;
    }

    if (rawId === 4) {
      pkt[18] = 0x01; // Wave Left -> Right on LOQ hardware
    } else if (rawId === 5) {
      pkt[17] = 0x01; // Wave Right -> Left on LOQ hardware
    }

    await ctx.transport.send(pkt);
  }
});
