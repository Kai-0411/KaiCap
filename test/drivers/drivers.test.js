// SPDX-License-Identifier: GPL-2.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { DeviceManager } from '../../src/core/device-manager.js';
import { TweakStore } from '../../src/core/tweaks-store.js';
import { SafetyViolationError } from '../../src/core/errors.js';
import { createDriverRegistry } from '../../src/drivers/index.js';
import { getLayout } from '../../src/layouts/index.js';
import { buildEvisionPacket } from '../../src/drivers/evision-sonix.js';
import { MockHIDDevice, MockHIDProvider, MemoryStorage } from '../mocks/mock-hid.js';

function setupManager(mockDevice) {
  const registry = createDriverRegistry();
  const hid = new MockHIDProvider([mockDevice]);
  const manager = new DeviceManager({
    registry,
    tweakStore: new TweakStore(new MemoryStorage()),
    hid
  });
  return manager;
}

test('MK1300 V2 driver emits exact 64B chunked LED packets and blocks 0x55', async () => {
  const dev = new MockHIDDevice({ vendorId: 0x36ae, productId: 0xfe9c });
  dev.queueInputResponse(b => b[0] === 6 && b[1] === 5, new Array(64).fill(0));
  dev.queueInputResponse(b => b[0] === 6 && b[1] === 10, new Array(64).fill(1));
  dev.queueInputResponse(b => b[0] === 6 && b[1] === 22, new Array(64).fill(1));

  const manager = setupManager(dev);
  await manager.connect('mk1300-v2');
  dev.sentReports.length = 0;

  const layout = getLayout('ansi-60');
  await manager.setLeds({ ESC: { r: 255, g: 10, b: 20 } }, layout);

  // 119 slots * 3 = 357 bytes => ceil(357 / 56) = 7 packets
  assert.equal(dev.sentReports.length, 7);
  // Slot 21 * 3 = 63 => falls in chunk 1 (offset 56, byte +7) -> packet[8 + 7] = packet[15]
  assert.equal(dev.sentReports[1].data[0], 6);
  assert.equal(dev.sentReports[1].data[1], 18);
  assert.equal(dev.sentReports[1].data[15], 255);
  assert.equal(dev.sentReports[1].data[16], 10);
  assert.equal(dev.sentReports[1].data[17], 20);

  await assert.rejects(() => manager.transport.send([0x55]), SafetyViolationError);
});

test('QMK driver formats 64B output packets on 0xFF60/0x61', async () => {
  const dev = new MockHIDDevice({
    vendorId: 0x3434,
    productId: 0x0360,
    collections: [{ usagePage: 0xff60, usage: 0x61 }]
  });
  dev.queueInputResponse(b => b[0] === 1, [1]);
  dev.queueInputResponse(b => b[0] === 3, [61]);

  const manager = setupManager(dev);
  await manager.connect('qmk-openrgb');
  dev.sentReports.length = 0;

  await manager.setLeds({ ESC: { r: 1, g: 2, b: 3 } }, getLayout('ansi-60'));
  assert.equal(dev.sentReports[0].data[0], 0x09);
  assert.equal(dev.sentReports[0].data[1], 0);
  assert.equal(dev.sentReports[0].data[2], 20);
  assert.deepEqual(dev.sentReports[0].data.subarray(3, 6), new Uint8Array([1, 2, 3]));
});

test('Wooting V2 driver sends feature init and RGB565 LE output frame', async () => {
  const dev = new MockHIDDevice({
    vendorId: 0x31e3,
    productId: 0x1310,
    collections: [{ usagePage: 0x1337, usage: 0x01 }]
  });
  const manager = setupManager(dev);
  await manager.connect('wooting-v2');

  assert.equal(dev.sentReports[0].kind, 'feature');
  assert.deepEqual(dev.sentReports[0].data, new Uint8Array([0xd0, 0xda, 33, 0, 0, 0, 0]));

  dev.sentReports.length = 0;
  await manager.setLeds({ ESC: { r: 255, g: 0, b: 0 } }, getLayout('ansi-60'));
  assert.equal(dev.sentReports[0].kind, 'output');
  assert.equal(dev.sentReports[0].data.length, 256);
  // Pure red in RGB565 = 0xF800 -> LE bytes [0x00, 0xF8]
  assert.deepEqual(dev.sentReports[0].data.subarray(0, 5), new Uint8Array([0xd0, 0xda, 11, 0x00, 0xf8]));
});

test('EVision / Sonix driver computes LE additive checksum with Report ID 0x04', async () => {
  const pkt = buildEvisionPacket(0x01);
  assert.equal(pkt.length, 63);
  assert.equal(pkt[0], 0x01);
  assert.equal(pkt[1], 0x00);
  assert.equal(pkt[2], 0x01);

  const dev = new MockHIDDevice({
    vendorId: 0x0c45,
    productId: 0x5004,
    collections: [{ usagePage: 0xff1c, usage: 0x01 }]
  });
  const manager = setupManager(dev);
  await manager.connect('evision-sonix');
  await manager.setLeds({ ESC: { r: 10, g: 20, b: 30 } }, getLayout('ansi-60'));

  assert.equal(dev.sentReports[0].reportId, 0x04);
  assert.equal(dev.sentReports[0].data[2], 0x01); // Begin
  assert.equal(dev.sentReports.at(-1).data[2], 0x02); // End
});

test('Redragon mouse driver sends Feature Report 0x02 to register 0x0449 + apply', async () => {
  const dev = new MockHIDDevice({
    vendorId: 0x04d9,
    productId: 0xfc30,
    collections: [{ usagePage: 0xffa0, usage: 0x01 }]
  });
  const manager = setupManager(dev);
  await manager.connect('redragon-mouse');
  await manager.setLeds({ LOGO: { r: 100, g: 150, b: 200 } }, getLayout('mouse-8zone'));

  assert.equal(dev.sentReports.length, 2);
  assert.equal(dev.sentReports[0].kind, 'feature');
  assert.equal(dev.sentReports[0].reportId, 0x02);
  assert.equal(dev.sentReports[0].data.length, 15);
  assert.deepEqual(dev.sentReports[0].data.subarray(0, 10), new Uint8Array([0xf3, 0x49, 0x04, 3, 0, 0, 0, 100, 150, 200]));
  assert.deepEqual(dev.sentReports[1].data.subarray(0, 3), new Uint8Array([0xf1, 0x02, 0x04]));
});
