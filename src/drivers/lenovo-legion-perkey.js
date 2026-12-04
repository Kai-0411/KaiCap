// SPDX-License-Identifier: GPL-2.0-only
// Experimental WebHID driver for Lenovo Legion Per-Key Spectrum RGB (ITE 0x048D, 0xFF89/0x0007 Feature 960B)

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple, hexToRgb } from '../core/color-codec.js';
import { inspectDeviceCollections } from '../core/hid-transport.js?v=2';

const ITE_VID = 0x048d;
const DEFAULT_SPECTRUM_LEN = 960;

/**
 * Resolve advertised Feature Report 0x07 size (e.g. 191B vs 960B) or honor explicit tweak override.
 */
export function resolveSpectrumPacketLength(ctx) {
  const rawLen = Number(ctx?.rawTweaks?.packetLength);
  if (Number.isFinite(rawLen) && rawLen >= 32) {
    return rawLen;
  }
  const cols = inspectDeviceCollections(ctx?.device);
  for (const col of cols) {
    if (col.usagePage !== 0xff89) continue;
    const feat07 = (col.featureReports || []).find(r => r.reportId === 0x07 && r.bytes >= 32);
    if (feat07) return feat07.bytes;
  }
  const tweakLen = Number(ctx?.tweaks?.packetLength);
  return Number.isFinite(tweakLen) && tweakLen >= 32 ? tweakLen : DEFAULT_SPECTRUM_LEN;
}

// Per-key Legion 7 / Pro 7 / Slim 7 Spectrum PIDs (excludes 4-zone LOQ/Legion PIDs and 0xC996 hotkey)
const LEGION_SPECTRUM_PIDS = [
  0xc968, // Legion 7 Gen 7
  0xc978, // Legion 7 / Slim 7
  0xc986, // Legion Pro 7 / 7i Gen 8
  0xc988, // Legion 7 / Pro 7 variant
  0xc197  // Legion 7 / Pro 7 Gen 9-10 Spectrum
];

const SPECTRUM_HW_MODES = [
  { id: 0, label: 'Off' },
  { id: 1, label: 'Static' },
  { id: 2, label: 'Breath' },
  { id: 3, label: 'Smooth' },
  { id: 4, label: 'Wave Right' },
  { id: 5, label: 'Wave Left' },
  { id: 6, label: 'Type Glow' }
];

const SPECTRUM_EFFECT_CODE = {
  0: 0x00, // Off
  1: 0x01, // Static
  2: 0x04, // Breath
  3: 0x0b, // Color cycle / Smooth
  4: 0x08, // Rainbow wave Right
  5: 0x09, // Rainbow wave Left
  6: 0x0e  // Reactive / Type
};

export const LENOVO_LEGION_PERKEY_DRIVER = defineDriver({
  id: 'lenovo-legion-perkey',
  name: 'Lenovo Legion Per-Key RGB (ITE Spectrum)',
  category: 'keyboard',
  status: 'beta',
  sourceNote: 'Experimental WebHID ITE Spectrum per-key (0xFF89/0x07 Feature 960B; Legion 7 / Pro 7)',
  layoutIds: ['laptop-perkey', 'ansi-full-104', 'ansi-tkl-87', 'ansi-75', 'ansi-60'],
  defaultLayoutId: 'laptop-perkey',
  filters: LEGION_SPECTRUM_PIDS.map(productId => ({
    vendorId: ITE_VID,
    productId,
    usagePage: 0xff89,
    usage: 0x0007
  })),
  defaultTransport: {
    usagePage: 0xff89,
    usage: 0x0007,
    reportType: 'feature',
    reportId: 0x07,
    packetLength: 960,
    minPacketLength: 32,
    packetDelayMs: 12,
    colorOrder: 'RGB'
  },
  capabilities: {
    softwareSync: true,
    customPainter: true,
    hardwareModes: SPECTRUM_HW_MODES
  },

  async connect(ctx) {
    return {
      vendorId: ctx.device.vendorId,
      productId: ctx.device.productId,
      productName: ctx.device.productName || 'Lenovo Legion Per-Key Spectrum'
    };
  },

  async setLeds(colorsById, layout, ctx) {
    // Spectrum direct per-key stream header inside adaptive Feature Report 0x07 (e.g. 191B or 960B)
    const pktLen = resolveSpectrumPacketLength(ctx);
    const maxEntries = Math.max(1, Math.floor((pktLen - 8) / 4));
    const total = layout.nodes.length;

    await ctx.transport.enqueueFrame(async () => {
      for (let start = 0; start < total; start += maxEntries) {
        const count = Math.min(maxEntries, total - start);
        const pkt = new Uint8Array(pktLen);
        pkt[0] = 0x07;
        pkt[1] = 0xa1; // Direct live frame op
        pkt[2] = 0xc0;
        pkt[3] = 0x03;
        pkt[4] = count & 0xff;
        pkt[5] = Math.floor(start / maxEntries) & 0xff;

        let offset = 8;
        for (let i = 0; i < count; i++) {
          const node = layout.nodes[start + i];
          const c = colorsById[node.id] || { r: 0, g: 0, b: 0 };
          const [c0, c1, c2] = mapChannelTuple(c.r, c.g, c.b, ctx.tweaks.colorOrder);
          const slot = Math.max(1, (node.ledIndex ?? (start + i)) + 1);
          pkt[offset] = slot & 0xff;
          pkt[offset + 1] = c0;
          pkt[offset + 2] = c1;
          pkt[offset + 3] = c2;
          offset += 4;
        }

        await ctx.transport.sendRaw(pkt, { packetLength: pktLen });
      }
    });
  },

  async setHardwareMode(cfg, ctx) {
    const pktLen = resolveSpectrumPacketLength(ctx);
    const modeId = Number(cfg.modeId ?? 1);
    const brightIdx = Math.max(0, Math.min(4, Math.round(Number(cfg.brightness ?? 4))));
    const speed = Math.max(1, Math.min(4, Number(cfg.speed ?? 2)));
    const isMulti = cfg.colorMode === 0 || cfg.colorHex === 'multi';
    const rgb = !isMulti && cfg.colorHex ? hexToRgb(cfg.colorHex) : { r: 0, g: 180, b: 255 };
    const [c0, c1, c2] = mapChannelTuple(rgb.r, rgb.g, rgb.b, ctx.tweaks.colorOrder);

    // 1. Set global Spectrum brightness (0xCE, 0..9)
    const brightPkt = new Uint8Array(pktLen);
    brightPkt[0] = 0x07;
    brightPkt[1] = 0xce;
    brightPkt[2] = modeId === 0 ? 0 : Math.min(9, brightIdx * 2 + 1);
    await ctx.transport.send(brightPkt, { packetLength: pktLen });

    // 2. Apply onboard Spectrum effect (0x64 EffectChange)
    const fxPkt = new Uint8Array(pktLen);
    fxPkt[0] = 0x07;
    fxPkt[1] = 0x64;
    fxPkt[2] = 0x01; // Profile 1
    fxPkt[3] = 0x03;
    fxPkt[4] = SPECTRUM_EFFECT_CODE[modeId] ?? 0x01;
    fxPkt[5] = speed;
    fxPkt[6] = isMulti ? 0x02 : 0x01; // 2 = Rainbow / multi, 1 = single color
    fxPkt[7] = c0;
    fxPkt[8] = c1;
    fxPkt[9] = c2;
    await ctx.transport.send(fxPkt, { packetLength: pktLen });
  }
});
