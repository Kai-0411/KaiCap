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
  const r10 = new Array(64).fill(1); r10[0] = 6; r10[1] = 10;
  const r22 = new Array(64).fill(1); r22[0] = 6; r22[1] = 22;
  dev.queueInputResponse(b => b[0] === 6 && b[1] === 5, new Array(64).fill(0));
  dev.queueInputResponse(b => b[0] === 6 && b[1] === 10, r10);
  dev.queueInputResponse(b => b[0] === 6 && b[1] === 22, r22);

  const manager = setupManager(dev);
  await manager.connect('mk1300-v2');
  dev.sentReports.length = 0;

  const layout = getLayout('ansi-60');
  await manager.setLeds({
    ESC: { r: 255, g: 10, b: 20 },
    QUOT: { r: 11, g: 22, b: 33 },
    COMM: { r: 44, g: 55, b: 66 }
  }, layout);

  // 119 slots * 3 = 357 bytes across 7 chunks (54 bytes = 18 RGB keys per chunk, 33 bytes on last chunk)
  assert.equal(dev.sentReports.length, 7);
  // Slot 21 * 3 = 63 => chunk 1 (offset 54, byte +9) -> packet[8 + 9] = packet[17]
  assert.equal(dev.sentReports[1].data[0], 6);
  assert.equal(dev.sentReports[1].data[1], 18);
  assert.equal(dev.sentReports[1].data[2], 54);
  assert.equal(dev.sentReports[6].data[2], 33);
  assert.equal(dev.sentReports[1].data[17], 255);
  assert.equal(dev.sentReports[1].data[18], 10);
  assert.equal(dev.sentReports[1].data[19], 20);
  // Slot 74 (QUOT) * 3 = 222 => wholly inside chunk 4 (offset 216, byte +6 -> packet[14..16])
  assert.deepEqual(dev.sentReports[4].data.subarray(14, 17), new Uint8Array([11, 22, 33]));
  // Slot 93 (COMM) * 3 = 279 => wholly inside chunk 5 (offset 270, byte +9 -> packet[17..19])
  assert.deepEqual(dev.sentReports[5].data.subarray(17, 20), new Uint8Array([44, 55, 66]));

  await assert.rejects(() => manager.transport.send([0x55]), SafetyViolationError);
});

test('MK1300 V2 driver falls back to direct Hardware FX write for both Global Type 0 and Template Type 1', async () => {
  const dev = new MockHIDDevice({ vendorId: 0x36ae, productId: 0xfe9c });
  const manager = setupManager(dev);
  manager.tweakStore.set(0x36ae, 0xfe9c, { packetDelayMs: 0 });
  await manager.connect('mk1300-v2');
  dev.sentReports.length = 0;

  await manager.setHardwareMode({ modeId: 1, brightness: 4, speed: 2, colorMode: 1, colorHex: '#ff0000' });
  // Sends [6,10], [6,22,...], then direct Global Type 0 and direct Template Type 1
  const directGlobal = dev.sentReports.at(-2).data;
  const directTpl = dev.sentReports.at(-1).data;
  assert.deepEqual(directGlobal.subarray(0, 16), new Uint8Array([6, 11, 11, 0, 0, 0, 0, 1, 4, 2, 1, 1, 0, 0, 255, 236]));
  assert.deepEqual(directTpl.subarray(0, 16), new Uint8Array([6, 11, 11, 0, 0, 1, 0, 1, 4, 2, 1, 1, 0, 0, 255, 236]));
});

test('MK1300 V2 switches Global Type 0 even when only [22] template query replies', async () => {
  const dev = new MockHIDDevice({ vendorId: 0x36ae, productId: 0xfe9c });
  const r22 = new Array(64).fill(1); r22[0] = 6; r22[1] = 22;
  const manager = setupManager(dev);
  manager.tweakStore.set(0x36ae, 0xfe9c, { packetDelayMs: 0 });
  await manager.connect('mk1300-v2');
  dev.sentReports.length = 0;

  // Simulate [10] timing out while [22] replies properly (previously skipped Type 0 Global switch)
  dev.queueInputResponse(b => b[0] === 6 && b[1] === 22, r22);
  await manager.setHardwareMode({ modeId: 1, brightness: 4, speed: 2, colorMode: 1, colorHex: '#00ff00' });

  const writes = dev.sentReports.map(r => r.data).filter(d => d[0] === 6 && d[1] === 11);
  assert.ok(writes.some(w => w[5] === 0 && w[7] === 1 && w[13] === 85), 'expected Global Type 0 green (#00ff00 -> H=85)');
  assert.ok(writes.some(w => w[5] === 1 && w[7] === 1 && w[13] === 85), 'expected Template Type 1 green');

  await manager.setHardwareMode({ modeId: 10, brightness: 4, speed: 4, colorMode: 0 });
  const maxSpeedWrites = dev.sentReports.map(r => r.data).filter(d => d[0] === 6 && d[1] === 11 && d[7] === 10);
  assert.ok(maxSpeedWrites.length > 0 && maxSpeedWrites.every(w => w[9] === 3), 'MK1300 V2 clamps speed 4 to max firmware slot 3');
});

test('MK1300 V2 ignores stale [6, 18] LED chunk reply when switching to Swing Hardware FX', async () => {
  const dev = new MockHIDDevice({ vendorId: 0x36ae, productId: 0xfe9c });
  const staleLedReply = new Array(64).fill(0); staleLedReply[0] = 6; staleLedReply[1] = 18;
  const r10 = new Array(64).fill(0); r10[0] = 6; r10[1] = 10; r10[6] = 7; // subType byte = 7
  const r22 = new Array(64).fill(0); r22[0] = 6; r22[1] = 22; r22[6] = 7;
  const manager = setupManager(dev);
  manager.tweakStore.set(0x36ae, 0xfe9c, { packetDelayMs: 0 });
  await manager.connect('mk1300-v2');
  dev.sentReports.length = 0;

  // Simulate a delayed [6,18] reply arriving right after [6,10] is sent, followed by real [6,10]
  dev.queueInputResponse(b => b[0] === 6 && b[1] === 10, staleLedReply);
  setTimeout(() => dev.emitInputReport(0, r10), 15);
  dev.queueInputResponse(b => b[0] === 6 && b[1] === 22, r22);

  await manager.setHardwareMode({ modeId: 3, brightness: 4, speed: 2, colorMode: 0, colorHex: 'multi' });
  const writes = dev.sentReports.map(r => r.data).filter(d => d[0] === 6 && d[1] === 11);
  assert.ok(writes.some(w => w[5] === 0 && w[6] === 7 && w[7] === 3), 'expected Swing mode=3 preserving Global subType=7');
  assert.ok(writes.some(w => w[5] === 1 && w[6] === 7 && w[7] === 3), 'expected Swing mode=3 preserving Template subType=7');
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

  dev.sentReports.length = 0;
  await manager.setHardwareMode({ modeId: 0x06, brightness: 4, speed: 4, colorHex: '#112233' });
  const hwPkt = dev.sentReports[0].data;
  assert.equal(dev.sentReports[0].reportId, 0x04);
  assert.equal(hwPkt[2], 0x06); // CMD_SET_PARAMETER
  assert.equal(hwPkt[3], 8);
  assert.deepEqual(hwPkt.subarray(7, 15), new Uint8Array([0x06, 4, 0, 0, 0, 0x11, 0x22, 0x33]));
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

test('Logitech HID++ driver sends 19B Report ID 0x11 direct frames and commit', async () => {
  const dev = new MockHIDDevice({
    vendorId: 0x046d,
    productId: 0xc33f,
    collections: [{ usagePage: 0xff43, usage: 0x02 }]
  });
  const manager = setupManager(dev);
  await manager.connect('logitech-hidpp');
  assert.equal(dev.sentReports.length, 3);
  assert.equal(dev.sentReports[0].reportId, 0x11);
  assert.equal(dev.sentReports[0].data.length, 19);

  dev.sentReports.length = 0;
  await manager.setLeds({ WHEEL: { r: 10, g: 20, b: 30 } }, getLayout('mouse-8zone'));
  assert.equal(dev.sentReports[0].data[2], 0x1f);
  assert.deepEqual(dev.sentReports[0].data.subarray(3, 7), new Uint8Array([1, 10, 20, 30]));
  assert.deepEqual(dev.sentReports.at(-1).data.subarray(0, 3), new Uint8Array([0xff, 0x10, 0x7f]));

  dev.sentReports.length = 0;
  await manager.setHardwareMode({ modeId: 0x01, brightness: 4, speed: 2, colorHex: '#ff8800' });
  assert.equal(dev.sentReports.length, 3);
  assert.deepEqual(dev.sentReports[0].data.subarray(0, 9), new Uint8Array([0xff, 0x0d, 0x3d, 0x00, 0x01, 0xff, 0x88, 0x00, 0x02]));
  assert.deepEqual(dev.sentReports[1].data.subarray(0, 9), new Uint8Array([0xff, 0x0d, 0x3d, 0x01, 0x01, 0xff, 0x88, 0x00, 0x02]));
  assert.deepEqual(dev.sentReports[2].data.subarray(0, 3), new Uint8Array([0xff, 0x10, 0x7f]));

  dev.sentReports.length = 0;
  await manager.setLeds({ WHEEL: { r: 1, g: 2, b: 3 } }, getLayout('mouse-8zone'));
  assert.deepEqual(dev.sentReports[0].data.subarray(0, 3), new Uint8Array([0xff, 0x08, 0x3e]));
});

test('Corsair driver switches software mode and streams mouse/keyboard packets', async () => {
  const dev = new MockHIDDevice({
    vendorId: 0x1b1c,
    productId: 0x1b4f,
    collections: [{ usagePage: 0xffc2, usage: 0x01 }]
  });
  const manager = setupManager(dev);
  await manager.connect('corsair-hid');
  assert.deepEqual(dev.sentReports[0].data.subarray(0, 5), new Uint8Array([0x07, 0x05, 0x02, 0x00, 0x03]));

  dev.sentReports.length = 0;
  await manager.setLeds({ WHEEL: { r: 255, g: 0, b: 128 } }, getLayout('mouse-8zone'));
  assert.equal(dev.sentReports.length, 1);
  assert.deepEqual(dev.sentReports[0].data.subarray(0, 8), new Uint8Array([0x07, 0x22, 8, 0, 0, 255, 0, 128]));

  dev.sentReports.length = 0;
  await manager.setLeds({ ESC: { r: 11, g: 22, b: 33 } }, getLayout('ansi-60'));
  assert.equal(dev.sentReports.length, 12); // 3 channels * (3 stream + 1 submit)
  assert.equal(dev.sentReports[0].data[0], 0x7f);
  assert.equal(dev.sentReports[0].data[4], 11);

  dev.sentReports.length = 0;
  await manager.setHardwareMode({ modeId: 0x04, speed: 2, brightness: 4, colorHex: '#102030' });
  assert.equal(dev.sentReports.length, 6);
  assert.deepEqual(dev.sentReports[0].data.subarray(0, 5), new Uint8Array([0x07, 0x05, 0x02, 0x00, 0x03]));
  assert.equal(dev.sentReports[2].data[0], 0x7f);
  assert.equal(dev.sentReports[2].data[4], 0x04);
  assert.deepEqual(dev.sentReports[2].data.subarray(9, 13), new Uint8Array([0x10, 0x20, 0x30, 0xff]));
  assert.deepEqual(dev.sentReports[5].data.subarray(0, 3), new Uint8Array([0x07, 0x05, 0x01]));

  dev.sentReports.length = 0;
  await manager.setLeds({ WHEEL: { r: 255, g: 0, b: 0 } }, getLayout('mouse-8zone'));
  assert.deepEqual(dev.sentReports[0].data.subarray(0, 5), new Uint8Array([0x07, 0x05, 0x02, 0x00, 0x01]));
});

test('ASUS Aura USB driver sends 0xC0 0x81 direct packets and 0x51 0x2C FX', async () => {
  const dev = new MockHIDDevice({
    vendorId: 0x0b05,
    productId: 0x1866,
    collections: [{ usagePage: 0xff00, usage: 0x01 }]
  });
  const manager = setupManager(dev);
  await manager.connect('asus-aura-usb');

  await manager.setLeds({ ESC: { r: 5, g: 6, b: 7 } }, getLayout('ansi-60'));
  assert.deepEqual(dev.sentReports[0].data.subarray(0, 8), new Uint8Array([0xc0, 0x81, 15, 0, 0, 5, 6, 7]));

  dev.sentReports.length = 0;
  await manager.setHardwareMode({ modeId: 1, speed: 3, brightness: 4, colorHex: '#ff0000' });
  assert.deepEqual(dev.sentReports[0].data.subarray(0, 12), new Uint8Array([0x51, 0x2c, 1, 0, 3, 4, 0, 0, 2, 255, 0, 0]));
});

test('HyperX driver sends feature init 0x04 0xF2 and 0x81 color entries', async () => {
  const dev = new MockHIDDevice({
    vendorId: 0x0951,
    productId: 0x16e5,
    collections: [{ usagePage: 0xff90, usage: 0x01 }]
  });
  const manager = setupManager(dev);
  await manager.connect('hyperx-hid');

  await manager.setLeds({ WHEEL: { r: 90, g: 80, b: 70 } }, getLayout('mouse-8zone'));
  assert.equal(dev.sentReports[0].kind, 'feature');
  assert.equal(dev.sentReports[0].data[0], 0x04);
  assert.equal(dev.sentReports[0].data[1], 0xf2);
  assert.equal(dev.sentReports[0].data[8], 0x09);
  assert.deepEqual(dev.sentReports[1].data.subarray(0, 4), new Uint8Array([0x81, 90, 80, 70]));
});

test('SteelSeries 0xFFC0 driver sends 0x21 zone mask RGB packet', async () => {
  const dev = new MockHIDDevice({
    vendorId: 0x1038,
    productId: 0x1836,
    collections: [{ usagePage: 0xffc0, usage: 0x01 }]
  });
  const manager = setupManager(dev);
  await manager.connect('steelseries-hid');

  await manager.setLeds({ WHEEL: { r: 12, g: 34, b: 56 } }, getLayout('mouse-8zone'));
  assert.equal(dev.sentReports[0].data[0], 0x21);
  assert.equal(dev.sentReports[0].data[1], 0xff);
  assert.deepEqual(dev.sentReports[0].data.subarray(2, 5), new Uint8Array([12, 34, 56]));
});

test('Roccat driver enables direct mode on 0x0E and writes colors on 0x0D', async () => {
  const dev = new MockHIDDevice({
    vendorId: 0x1e7d,
    productId: 0x2de6,
    collections: [{ usagePage: 0xff01, usage: 0x01 }]
  });
  const manager = setupManager(dev);
  await manager.connect('roccat-hid');
  assert.equal(dev.sentReports[0].kind, 'feature');
  assert.equal(dev.sentReports[0].reportId, 0x0e);
  assert.deepEqual(dev.sentReports[0].data, new Uint8Array([0x06, 0x01, 0x01, 0x00, 0xff]));

  dev.sentReports.length = 0;
  await manager.setLeds({ WHEEL: { r: 77, g: 88, b: 99 } }, getLayout('mouse-8zone'));
  assert.equal(dev.sentReports[0].reportId, 0x0d);
  assert.deepEqual(dev.sentReports[0].data.subarray(0, 4), new Uint8Array([0x0b, 77, 88, 99]));
});

test('Razer Chroma driver sends 90B CRC-checked feature reports for software mode and matrix LEDs', async () => {
  const dev = new MockHIDDevice({
    vendorId: 0x1532,
    productId: 0x024e,
    collections: [{ usagePage: 0xff00, usage: 0x01 }]
  });
  const manager = setupManager(dev);
  await manager.connect('razer-chroma');
  assert.equal(dev.sentReports[0].kind, 'feature');
  assert.equal(dev.sentReports[0].data.length, 90);
  assert.equal(dev.sentReports[0].data[6], 0x00);
  assert.equal(dev.sentReports[0].data[7], 0x04);

  dev.sentReports.length = 0;
  await manager.setLeds({ WHEEL: { r: 10, g: 20, b: 30 } }, getLayout('mouse-8zone'));
  assert.equal(dev.sentReports.length, 5); // 4 mouse-8zone rows + apply
  assert.equal(dev.sentReports[0].data[6], 0x0f);
  assert.equal(dev.sentReports[0].data[7], 0x03);
  assert.deepEqual(dev.sentReports[0].data.subarray(12, 15), new Uint8Array([10, 20, 30]));
  assert.equal(dev.sentReports[4].data[7], 0x02);
});

test('Sinowealth OEM driver sends 0x05 0x83 RGB packets and 0x84 hardware FX mode', async () => {
  const dev = new MockHIDDevice({
    vendorId: 0x258a,
    productId: 0x0049,
    collections: [{ usagePage: 0xff00, usage: 0x01 }]
  });
  const manager = setupManager(dev);
  await manager.connect('sinowealth-oem');
  await manager.setLeds({ WHEEL: { r: 5, g: 15, b: 25 } }, getLayout('mouse-8zone'));
  assert.equal(dev.sentReports[0].data[0], 0x05);
  assert.equal(dev.sentReports[0].data[1], 0x83);
  assert.deepEqual(dev.sentReports[0].data.subarray(4, 7), new Uint8Array([5, 15, 25]));

  dev.sentReports.length = 0;
  await manager.setHardwareMode({ modeId: 3, brightness: 4, speed: 2, colorHex: 'multi' });
  assert.equal(dev.sentReports[0].data[1], 0x84);
  assert.equal(dev.sentReports[0].data[2], 3);
});

test('Broaden picker returns empty filter list while strict picker keeps LOQ/Legion 4-zone filters and prefers vendor HID collection', () => {
  const registry = createDriverRegistry();
  assert.deepEqual(registry.getPickerFilters({ driverId: 'qmk-openrgb', broaden: true }), []);

  const loqStrict = registry.getPickerFilters({ driverId: 'lenovo-loq-ite', broaden: false });
  assert.ok(loqStrict.some(f => f.vendorId === 0x048d && f.productId === 0xc993 && f.usagePage === 0xff89 && f.usage === 0x00cc));
  assert.ok(loqStrict.some(f => f.vendorId === 0x048d && f.productId === 0xc985 && f.usagePage === 0xff89));
  assert.ok(loqStrict.some(f => f.vendorId === 0x048d && f.productId === 0xc955 && f.usagePage === 0xff89));

  const bootDev = new MockHIDDevice({
    vendorId: 0x9999,
    productId: 0x0001,
    collections: [{ usagePage: 0x01, usage: 0x06, outputReports: [{ reportSize: 8, reportCount: 8 }] }]
  });
  const vendorDev = new MockHIDDevice({
    vendorId: 0x9999,
    productId: 0x0001,
    collections: [{ usagePage: 0xff12, usage: 0x01, outputReports: [{ reportSize: 8, reportCount: 64 }] }]
  });
  const manager = setupManager(bootDev);
  const picked = manager._pickCollectionDevice([bootDev, vendorDev], registry.get('qmk-openrgb'), {});
  assert.equal(picked, vendorDev);
});

test('Lenovo LOQ ITE 0x048D:0xC993 driver sends 32B Feature Report 0xCC packets for 4-zone RGB, rainbow, wave LTR/RTL, and dimming', async () => {
  const dev = new MockHIDDevice({
    vendorId: 0x048d,
    productId: 0xc993,
    collections: [{ usagePage: 0xff89, usage: 0x00cc }]
  });
  const manager = setupManager(dev);
  await manager.connect('lenovo-loq-ite');
  await manager.setLeds({
    ESC: { r: 255, g: 0, b: 0 },
    T: { r: 0, g: 255, b: 0 },
    P: { r: 0, g: 0, b: 255 },
    KP_5: { r: 255, g: 255, b: 0 }
  }, getLayout('laptop-4zone'));
  assert.equal(dev.sentReports[0].kind, 'feature');
  assert.equal(dev.sentReports[0].reportId, 0xcc);
  assert.equal(dev.sentReports[0].data.length, 32);
  assert.equal(dev.sentReports[0].data[3], 2);
  assert.deepEqual(dev.sentReports[0].data.subarray(4, 16), new Uint8Array([
    255, 0, 0,
    0, 255, 0,
    0, 0, 255,
    255, 255, 0
  ]));

  // Dim setLeds drops hardware brightness to 1 and gamma-dims RGB
  dev.sentReports.length = 0;
  await manager.setLeds({ ESC: { r: 64, g: 0, b: 0 } }, getLayout('laptop-4zone'));
  assert.equal(dev.sentReports[0].data[3], 1);
  assert.ok(dev.sentReports[0].data[4] < 20);

  // Rainbow static & Wave LTR / RTL
  dev.sentReports.length = 0;
  await manager.setHardwareMode({ modeId: 1, brightness: 1, speed: 2, colorMode: 0, colorHex: 'multi' });
  assert.equal(dev.sentReports[0].data[1], 1);
  assert.equal(dev.sentReports[0].data[3], 1);
  assert.notDeepEqual(dev.sentReports[0].data.subarray(4, 7), dev.sentReports[0].data.subarray(13, 16));

  await manager.setHardwareMode({ modeId: 4, brightness: 4, speed: 2, colorMode: 0 });
  assert.equal(dev.sentReports[1].data[1], 4);
  assert.equal(dev.sentReports[1].data[17], 0);
  assert.equal(dev.sentReports[1].data[18], 1);

  await manager.setHardwareMode({ modeId: 5, brightness: 4, speed: 2, colorMode: 0 });
  assert.equal(dev.sentReports[2].data[1], 4);
  assert.equal(dev.sentReports[2].data[17], 1);
  assert.equal(dev.sentReports[2].data[18], 0);
});

test('Lenovo Legion Per-Key Spectrum driver sends 960B Feature Report 0x07 frames with laptop-perkey default', async () => {
  const dev = new MockHIDDevice({
    vendorId: 0x048d,
    productId: 0xc968,
    collections: [{ usagePage: 0xff89, usage: 0x0007 }]
  });
  const manager = setupManager(dev);
  assert.equal(manager.registry.get('lenovo-legion-perkey').defaultLayoutId, 'laptop-perkey');

  await manager.connect('lenovo-legion-perkey');
  await manager.setLeds({
    W: { r: 255, g: 0, b: 0 },
    A: { r: 0, g: 255, b: 0 }
  }, getLayout('laptop-perkey'));
  assert.equal(dev.sentReports[0].kind, 'feature');
  assert.equal(dev.sentReports[0].reportId, 0x07);
  assert.equal(dev.sentReports[0].data.length, 960);
  assert.equal(dev.sentReports[0].data[1], 0xa1);

  dev.sentReports.length = 0;
  await manager.setHardwareMode({ modeId: 4, brightness: 4, speed: 2, colorMode: 0, colorHex: 'multi' });
  assert.equal(dev.sentReports.length, 2);
  assert.equal(dev.sentReports[0].data[1], 0xce);
  assert.equal(dev.sentReports[1].data[1], 0x64);
});

test('Auto-detect driver matching selects LOQ 4-zone, Legion Per-Key, or rejects unknown usagePages cleanly', async () => {
  const registry = createDriverRegistry();
  const loqDev = new MockHIDDevice({
    vendorId: 0x048d,
    productId: 0xc993,
    collections: [{ usagePage: 0xff89, usage: 0x00cc }]
  });
  const legionDev = new MockHIDDevice({
    vendorId: 0x048d,
    productId: 0xc968,
    collections: [{ usagePage: 0xff89, usage: 0x0007 }]
  });
  const unknownDev = new MockHIDDevice({
    vendorId: 0x1234,
    productId: 0x5678,
    collections: [{ usagePage: 0x0001, usage: 0x06 }]
  });

  assert.equal(registry.matchDriver(loqDev)?.id, 'lenovo-loq-ite');
  assert.equal(registry.matchDriver(legionDev)?.id, 'lenovo-legion-perkey');
  assert.equal(registry.matchDriver(unknownDev), null);

  const manager = setupManager(loqDev);
  const res = await manager.connectAuto();
  assert.equal(res.matchedDriverId, 'lenovo-loq-ite');
  assert.equal(manager.activeDriver.id, 'lenovo-loq-ite');
  assert.ok(loqDev.opened);
});

test('Lenovo Legion Per-Key adapts automatically to 191B Feature Report 0x07 by chunking frames', async () => {
  const dev191 = new MockHIDDevice({
    vendorId: 0x048d,
    productId: 0xc986,
    collections: [{
      usagePage: 0xff89,
      usage: 0x0007,
      featureReports: [{ reportId: 0x07, items: [{ reportSize: 8, reportCount: 191 }] }]
    }]
  });
  const manager = setupManager(dev191);
  await manager.connect('lenovo-legion-perkey');
  await manager.setLeds({ W: { r: 255, g: 0, b: 0 } }, getLayout('laptop-perkey'));
  // 191B fits 45 keys/chunk -> 101 keys spans 3 chunks
  assert.equal(dev191.sentReports.length, 3);
  assert.equal(dev191.sentReports[0].data.length, 191);
  assert.equal(dev191.sentReports[1].data.length, 191);
  assert.equal(dev191.sentReports[2].data.length, 191);
  assert.equal(dev191.sentReports[0].data[5], 0);
  assert.equal(dev191.sentReports[2].data[5], 2);
});
