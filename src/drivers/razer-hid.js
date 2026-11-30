// SPDX-License-Identifier: GPL-2.0-only
// Ported from OpenRGB Controllers/RazerController (GPL-2.0-or-later)

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple, hexToRgb } from '../core/color-codec.js';

const RAZER_VID = 0x1532;
const RAZER_REPORT_LEN = 90;

const RAZER_HW_MODES = [
  { id: 0, label: 'Off' },
  { id: 1, label: 'Static' },
  { id: 2, label: 'Breathing' },
  { id: 3, label: 'Spectrum Cycle' },
  { id: 4, label: 'Wave' },
  { id: 5, label: 'Reactive' }
];

/**
 * Compute Razer 90-byte report XOR checksum (bytes 2..87 -> byte 88).
 */
export function computeRazerCrc(report) {
  let crc = 0;
  for (let i = 2; i < 88; i++) {
    crc ^= report[i];
  }
  return crc & 0xff;
}

/**
 * Build a 90-byte Razer Chroma HID report.
 */
export function buildRazerReport(commandClass, commandId, dataSize, args = [], transactionId = 0x1f) {
  const pkt = new Uint8Array(RAZER_REPORT_LEN);
  pkt[0] = 0x00; // Status: new command
  pkt[1] = transactionId & 0xff;
  pkt[5] = dataSize & 0xff;
  pkt[6] = commandClass & 0xff;
  pkt[7] = commandId & 0xff;
  for (let i = 0; i < args.length && i < 80; i++) {
    pkt[8 + i] = args[i] & 0xff;
  }
  pkt[88] = computeRazerCrc(pkt);
  pkt[89] = 0x00;
  return pkt;
}

export const RAZER_HID_DRIVER = defineDriver({
  id: 'razer-chroma',
  name: 'Razer Chroma (USB / Wireless HID)',
  category: 'keyboard',
  status: 'beta',
  sourceNote: 'Ported from OpenRGB RazerController (0x1532, 90B Feature Report)',
  layoutIds: ['ansi-60', 'ansi-75', 'ansi-tkl-87', 'ansi-full-104', 'mouse-8zone', 'ledstrip', 'mousepad', 'headset-stand'],
  defaultLayoutId: 'ansi-tkl-87',
  filters: [
    { vendorId: RAZER_VID, usagePage: 0xff00 },
    { vendorId: RAZER_VID, usagePage: 0xff02 },
    { vendorId: RAZER_VID }
  ],
  defaultTransport: {
    usagePage: 0xff00,
    reportType: 'feature',
    reportId: 0,
    packetLength: RAZER_REPORT_LEN,
    minPacketLength: RAZER_REPORT_LEN,
    packetDelayMs: 3,
    colorOrder: 'RGB'
  },
  capabilities: {
    softwareSync: true,
    customPainter: true,
    hardwareModes: RAZER_HW_MODES
  },

  async connect(ctx) {
    // Switch device into software/driver mode (class 0x00, cmd 0x04, mode 0x03)
    const modePkt = buildRazerReport(0x00, 0x04, 0x02, [0x03, 0x00]);
    await ctx.transport.send(modePkt);
    return {
      vendorId: ctx.device.vendorId,
      productId: ctx.device.productId,
      productName: ctx.device.productName || 'Razer Chroma Device'
    };
  },

  async setLeds(colorsById, layout, ctx) {
    const rows = Math.max(1, Math.min(6, layout.meta?.rowCount || 1));
    const nodes = layout.nodes;
    const perRow = Math.max(1, Math.ceil(nodes.length / rows));

    await ctx.transport.enqueueFrame(async () => {
      for (let r = 0; r < rows; r++) {
        const start = r * perRow;
        const count = Math.min(24, Math.max(0, nodes.length - start));
        if (count === 0) break;
        const args = [0x00, r & 0xff, 0x00, (count - 1) & 0xff];
        for (let i = 0; i < count; i++) {
          const c = colorsById[nodes[start + i].id] || { r: 0, g: 0, b: 0 };
          const [c0, c1, c2] = mapChannelTuple(c.r, c.g, c.b, ctx.tweaks.colorOrder);
          args.push(c0, c1, c2);
        }
        const pkt = buildRazerReport(0x0f, 0x03, args.length, args);
        await ctx.transport.sendRaw(pkt);
      }
      // Apply custom matrix frame (class 0x0F, cmd 0x02, varstore=0x00, effect=0x08 custom)
      const applyPkt = buildRazerReport(0x0f, 0x02, 0x03, [0x00, 0x00, 0x08]);
      await ctx.transport.sendRaw(applyPkt);
    });
  },

  async setHardwareMode(cfg, ctx) {
    const modeId = Number(cfg.modeId ?? 1);
    const rgb = cfg.colorHex && cfg.colorHex !== 'multi'
      ? hexToRgb(cfg.colorHex)
      : { r: 0, g: 255, b: 128 };
    const speed = Math.max(1, Math.min(255, 255 - Number(cfg.speed ?? 2) * 55));

    let pkt;
    if (modeId === 0) {
      pkt = buildRazerReport(0x0f, 0x02, 0x03, [0x00, 0x00, 0x00]);
    } else if (modeId === 1) {
      pkt = buildRazerReport(0x0f, 0x02, 0x06, [0x00, 0x00, 0x01, 0x00, 0x00, 0x01, rgb.r, rgb.g, rgb.b]);
    } else if (modeId === 2) {
      pkt = buildRazerReport(0x0f, 0x02, 0x09, [0x00, 0x00, 0x02, 0x01, speed, 0x01, rgb.r, rgb.g, rgb.b]);
    } else if (modeId === 3) {
      pkt = buildRazerReport(0x0f, 0x02, 0x03, [0x00, 0x00, 0x03]);
    } else if (modeId === 4) {
      pkt = buildRazerReport(0x0f, 0x02, 0x06, [0x00, 0x00, 0x04, 0x01, speed]);
    } else {
      pkt = buildRazerReport(0x0f, 0x02, 0x09, [0x00, 0x00, 0x05, 0x00, speed, 0x01, rgb.r, rgb.g, rgb.b]);
    }
    await ctx.transport.send(pkt);
  }
});
