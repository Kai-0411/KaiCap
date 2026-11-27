// SPDX-License-Identifier: GPL-2.0-only

import { defineDriver } from './driver-interface.js';
import { mapChannelTuple, hexToHsv } from '../core/color-codec.js';

const MK1300_V2_FILTERS = [
  { vendorId: 0x36ae, productId: 0xfe9c, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x36ae, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x6d7b, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x6d7c, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x6d7d, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x6d7e, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x6d7f, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x6d80, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x6d81, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x6d82, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x6d83, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x68bd, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x0816, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x0817, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x0818, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x0819, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x7dfa, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x08a3, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x342d, usagePage: 0xff00, usage: 0x02 },
  { vendorId: 0x9a9a, usagePage: 0xff00, usage: 0x02 }
];

const MK1300_HW_MODES = [
  { id: 0, label: 'Light Off' },
  { id: 1, label: 'Static' },
  { id: 2, label: 'Breath' },
  { id: 3, label: 'Swing' },
  { id: 4, label: 'Spin' },
  { id: 5, label: 'Stream' },
  { id: 6, label: 'Bloom' },
  { id: 7, label: 'Up-Down Wave' },
  { id: 8, label: 'Cross' },
  { id: 9, label: 'Rain' },
  { id: 10, label: 'Meteor' },
  { id: 11, label: 'Trigger Spread' },
  { id: 12, label: 'Trigger Spread Reverse' },
  { id: 13, label: 'Trigger Single' },
  { id: 14, label: 'Sudoku' },
  { id: 15, label: 'Tide' },
  { id: 16, label: 'UserLight' }
];

const BRIGHTNESS_TO_V = [30, 80, 140, 200, 236];

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function packRgbSlots(colorsById, layout, colorOrder) {
  const totalSlots = Math.max(119, layout.meta.totalLedSlots);
  const buf = new Uint8Array(totalSlots * 3);
  for (const node of layout.nodes) {
    const c = colorsById[node.id];
    if (!c) continue;
    const [c0, c1, c2] = mapChannelTuple(c.r, c.g, c.b, colorOrder);
    const base = node.ledIndex * 3;
    if (base + 2 < buf.length) {
      buf[base] = c0;
      buf[base + 1] = c1;
      buf[base + 2] = c2;
    }
  }
  return buf;
}

async function queryDeviceData(transport, payload, timeoutMs = 250) {
  transport.clearInputQueue();
  await transport.send([6, ...payload]);
  try {
    const reply = await transport.readInputReport(timeoutMs);
    return reply.data;
  } catch {
    return null;
  }
}

function applyModeToConfig(config, { mode, brightness, speed, colorMode, direction, hsv }) {
  const vVal = BRIGHTNESS_TO_V[brightness] ?? 236;
  config[2] = mode;
  config[3] = brightness;
  config[4] = speed;
  if (colorMode === 1 && hsv) {
    config[5] = 1;
    config[6] = 1;
    config[7] = 0;
    config[8] = hsv.h;
    config[9] = hsv.s;
    config[10] = vVal;
  } else {
    config[5] = direction;
    config[6] = 0;
    config[7] = 8;
    config[8] = 255;
    config[9] = 255;
    config[10] = vVal;
  }
}

export const MK1300_V2_DRIVER = defineDriver({
  id: 'mk1300-v2',
  name: 'MK1300 V2 60% Keyboard',
  category: 'keyboard',
  status: 'verified',
  sourceNote: 'Clean-room WebHID protocol implementation for MK1300 V2',
  layoutIds: ['ansi-60'],
  defaultLayoutId: 'ansi-60',
  filters: MK1300_V2_FILTERS,
  defaultTransport: {
    usagePage: 0xff00,
    usage: 0x02,
    reportType: 'output',
    reportId: 0,
    packetLength: 64,
    minPacketLength: 16,
    packetDelayMs: 2,
    colorOrder: 'RGB',
    userLightSlot: 16
  },
  capabilities: {
    softwareSync: true,
    customPainter: true,
    hardwareModes: MK1300_HW_MODES,
    supportsUserLightSlot: true
  },
  blockedCommands: [
    {
      id: 'mk1300-bootloader',
      reason: 'Bootloader / firmware flash opcode 0x55 is blocked',
      match: [{ offset: 0, values: [0x55] }]
    },
    {
      id: 'mk1300-factory-reset',
      reason: 'Factory reset subcommand [15, 255] is blocked',
      match: [
        { offset: 0, values: [0x06] },
        { offset: 1, values: [0x0f] },
        { offset: 2, values: [0xff] }
      ]
    }
  ],

  async connect(ctx) {
    const infoResp = await queryDeviceData(ctx.transport, [5]);
    let firmware = null;
    if (infoResp && infoResp.length >= 10) {
      firmware = (infoResp[9] << 8) | infoResp[8];
    }
    const slot = ctx.tweaks.userLightSlot === 20 ? 20 : 16;
    await this.setHardwareMode({ modeId: slot, brightness: 4, speed: 2, colorMode: 0 }, ctx);
    return {
      vendorId: ctx.device.vendorId,
      productId: ctx.device.productId,
      productName: ctx.device.productName || 'MK1300 V2 Keyboard',
      firmware
    };
  },

  async setLeds(colorsById, layout, ctx) {
    const slotBytes = packRgbSlots(colorsById, layout, ctx.tweaks.colorOrder);
    const chunkSize = 56;
    const chunks = Math.ceil(slotBytes.length / chunkSize);

    await ctx.transport.enqueueFrame(async () => {
      ctx.transport.clearInputQueue();
      for (let i = 0; i < chunks; i++) {
        const offset = i * chunkSize;
        const remaining = slotBytes.length - offset;
        const thisChunk = Math.min(chunkSize, remaining);
        const isLast = i === chunks - 1;
        const payloadLen = (isLast && remaining % chunkSize > 0)
          ? (remaining % chunkSize) + 3
          : chunkSize + 3;

        const packet = new Uint8Array(64);
        packet[0] = 6;
        packet[1] = 18;
        packet[2] = payloadLen;
        packet[3] = offset & 0xff;
        packet[4] = (offset >> 8) & 0xff;
        for (let j = 0; j < thisChunk; j++) {
          packet[8 + j] = slotBytes[offset + j];
        }
        await ctx.transport.sendRaw(packet);
        try {
          await ctx.transport.readInputReport(40);
        } catch {
          // Some MK1300 revisions do not emit per-chunk ACKs
        }
      }
    });
  },

  async setHardwareMode(cfg, ctx) {
    const rawMode = Number(cfg.modeId ?? 16);
    const mode = (rawMode === 16 || rawMode === 20)
      ? (ctx.tweaks.userLightSlot === 20 ? 20 : 16)
      : rawMode;
    const brightness = Number(cfg.brightness ?? 4);
    const speed = Number(cfg.speed ?? 2);
    const colorMode = Number(cfg.colorMode ?? 0);
    const direction = Number(cfg.direction ?? 0);
    const hsv = cfg.colorHex && cfg.colorHex !== 'multi' ? hexToHsv(cfg.colorHex) : null;

    let applied = false;
    const globalResp = await queryDeviceData(ctx.transport, [10], 500);
    ctx.log(`MK1300 [10]: ${globalResp ? `[${Array.from(globalResp.slice(0, 16)).join(',')}]` : 'no reply'}`);
    if (globalResp && globalResp.length >= 16 && globalResp[0] === 6 && globalResp[1] === 10) {
      const config = Array.from(globalResp.slice(5, 16));
      config[0] = 0;
      applyModeToConfig(config, { mode, brightness, speed, colorMode, direction, hsv });
      await queryDeviceData(ctx.transport, [11, config.length, 0, 0, ...config], 150);
      applied = true;
    }

    const tplResp = await queryDeviceData(ctx.transport, [22, 0, 0, 0, 1, 0, mode], 500);
    ctx.log(`MK1300 [22] m=${mode}: ${tplResp ? `[${Array.from(tplResp.slice(0, 16)).join(',')}]` : 'no reply'}`);
    if (tplResp && tplResp.length >= 16 && tplResp[0] === 6 && tplResp[1] === 22) {
      const tplConfig = Array.from(tplResp.slice(5, 16));
      tplConfig[0] = 1;
      applyModeToConfig(tplConfig, { mode, brightness, speed, colorMode, direction, hsv });
      await queryDeviceData(ctx.transport, [11, tplConfig.length, 0, 0, ...tplConfig], 150);
      applied = true;
    }

    // Fallback: direct config write when revision ignores or mismatches [10]/[22] queries
    if (!applied) {
      const fallback = new Array(11).fill(0);
      fallback[0] = 1;
      fallback[1] = 0;
      applyModeToConfig(fallback, { mode, brightness, speed, colorMode, direction, hsv });
      await queryDeviceData(ctx.transport, [11, fallback.length, 0, 0, ...fallback], 150);
      ctx.log(`MK1300 direct FX sent (mode=${mode})`);
    }
    await sleep(50);
  }
});
