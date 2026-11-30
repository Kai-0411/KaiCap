// SPDX-License-Identifier: GPL-2.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPresetKeyMap,
  buildSlotProbeFrame,
  findLogicalNodesForSlot,
  remapFrameForDevice
} from '../src/core/key-remap.js';
import { DeviceManager } from '../src/core/device-manager.js';
import { TweakStore } from '../src/core/tweaks-store.js';
import { createDriverRegistry } from '../src/drivers/index.js';
import { getLayout } from '../src/layouts/index.js';
import { MemoryStorage, MockHIDDevice, MockHIDProvider } from './mocks/mock-hid.js';

test('remapFrameForDevice swaps sequential driver nodes and expands sparse high slots', () => {
  const layout = getLayout('ansi-60');
  const wooting = createDriverRegistry().get('wooting-v2');
  const keyMap = { ESC: 5, SPACE: 111 };
  const colorsById = {
    ESC: { r: 255, g: 0, b: 0 },
    SPACE: { r: 0, g: 255, b: 0 }
  };

  const remapped = remapFrameForDevice(colorsById, layout, keyMap, wooting);
  assert.equal(remapped.active, true);
  assert.equal(remapped.layout.nodes.length, 112);
  assert.deepEqual(remapped.colorsById.__SLOT_5, { r: 255, g: 0, b: 0 });
  assert.deepEqual(remapped.colorsById.__SLOT_111, { r: 0, g: 255, b: 0 });
});

test('remapFrameForDevice updates ledIndex cleanly for ledIndex drivers like mk1300-v2', () => {
  const layout = getLayout('ansi-60');
  const mk1300 = createDriverRegistry().get('mk1300-v2');
  const remapped = remapFrameForDevice(
    { ESC: { r: 1, g: 2, b: 3 } },
    layout,
    { ESC: 125 },
    mk1300
  );
  const escNode = remapped.layout.nodes.find(n => n.id === 'ESC');
  assert.equal(escNode.ledIndex, 125);
  assert.equal(remapped.layout.meta.totalLedSlots, 126);
});

test('buildPresetKeyMap builds valid EVision and Wooting 60HE matrix presets', () => {
  const evMap = buildPresetKeyMap('evision-matrix', getLayout('ansi-60'));
  assert.equal(evMap.GRV, undefined); // only present keys included
  assert.equal(evMap.A, 64);
  assert.equal(evMap.SPACE, 108);

  const wootingMap = buildPresetKeyMap('wooting-60-21-118', getLayout('ansi-60'));
  assert.equal(wootingMap.ESC, 21);
  assert.equal(wootingMap.SPACE, 111);
  assert.deepEqual(findLogicalNodesForSlot(111, getLayout('ansi-60'), wootingMap), ['SPACE']);
});

test('DeviceManager applies saved keyMap during setLeds and bypasses it during probeHardwareSlot', async () => {
  const dev = new MockHIDDevice({
    vendorId: 0x31e3,
    productId: 0x1310,
    collections: [{ usagePage: 0x1337, usage: 0x01 }]
  });
  const registry = createDriverRegistry();
  const tweakStore = new TweakStore(new MemoryStorage());
  const manager = new DeviceManager({ registry, tweakStore, hid: new MockHIDProvider([dev]) });
  await manager.connect('wooting-v2');

  const layout = getLayout('ansi-60');
  manager.setKeyMap('ansi-60', { SPACE: 111 });
  dev.sentReports.length = 0;

  // Send Red to SPACE -> must land at slot 111 (pkt[3 + 111*2] = [0x00, 0xF8])
  await manager.setLeds({ SPACE: { r: 255, g: 0, b: 0 } }, layout);
  const pkt = dev.sentReports[0].data;
  assert.deepEqual(pkt.subarray(3 + 111 * 2, 3 + 111 * 2 + 2), new Uint8Array([0x00, 0xf8]));

  // Probe raw slot #4 directly -> bypasses keyMap and lights slot #4 only
  dev.sentReports.length = 0;
  await manager.probeHardwareSlot(4, { r: 0, g: 255, b: 0 }, layout);
  const probePkt = dev.sentReports[0].data;
  assert.deepEqual(probePkt.subarray(3 + 4 * 2, 3 + 4 * 2 + 2), new Uint8Array([0xe0, 0x07]));
  assert.deepEqual(probePkt.subarray(3 + 111 * 2, 3 + 111 * 2 + 2), new Uint8Array([0x00, 0x00]));
});

test('buildSlotProbeFrame builds single-slot probe for ledIndex driver', () => {
  const mk1300 = createDriverRegistry().get('mk1300-v2');
  const { colorsById, layout } = buildSlotProbeFrame(64, { r: 0, g: 229, b: 255 }, getLayout('ansi-60'), mk1300);
  assert.equal(layout.nodes.length, 1);
  assert.equal(layout.nodes[0].ledIndex, 64);
  assert.deepEqual(colorsById.__PROBE__, { r: 0, g: 229, b: 255 });
});
