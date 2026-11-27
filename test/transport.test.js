// SPDX-License-Identifier: GPL-2.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { WebHIDTransport, inspectDeviceCollections } from '../src/core/hid-transport.js';
import { MockHIDDevice } from './mocks/mock-hid.js';

test('WebHIDTransport routes output vs feature reports with exact packetLength and reportId', async () => {
  const device = new MockHIDDevice();
  await device.open();
  const transport = new WebHIDTransport(device, {
    defaults: { reportType: 'output', reportId: 0, packetLength: 64, packetDelayMs: 0 }
  });

  await transport.send([6, 18, 3]);
  assert.equal(device.sentReports.length, 1);
  assert.equal(device.sentReports[0].kind, 'output');
  assert.equal(device.sentReports[0].reportId, 0);
  assert.equal(device.sentReports[0].data.length, 64);
  assert.deepEqual(device.sentReports[0].data.subarray(0, 4), new Uint8Array([6, 18, 3, 0]));

  transport.updateTweaks({ reportType: 'feature', reportId: 4, packetLength: 32 });
  await transport.send([1, 2, 3]);
  assert.equal(device.sentReports[1].kind, 'feature');
  assert.equal(device.sentReports[1].reportId, 4);
  assert.equal(device.sentReports[1].data.length, 32);
  assert.deepEqual(device.sentReports[1].data.subarray(0, 4), new Uint8Array([1, 2, 3, 0]));
});

test('WebHIDTransport reads inputreport responses cleanly', async () => {
  const device = new MockHIDDevice();
  await device.open();
  device.queueInputResponse(
    (bytes) => bytes[0] === 6 && bytes[1] === 10,
    [6, 10, 1, 2, 3]
  );

  const transport = new WebHIDTransport(device, {
    defaults: { packetLength: 64, packetDelayMs: 0, readTimeoutMs: 250 }
  });
  transport.attach();

  await transport.send([6, 10]);
  const reply = await transport.readInputReport();
  assert.deepEqual(reply.data, new Uint8Array([6, 10, 1, 2, 3]));
  transport.detach();
});

test('inspectDeviceCollections summarizes advertised report sizes', () => {
  const device = new MockHIDDevice({
    collections: [{
      usagePage: 0xff60,
      usage: 0x61,
      outputReports: [{ reportId: 0, items: [{ reportSize: 8, reportCount: 32 }] }],
      featureReports: [],
      inputReports: [{ reportId: 0, items: [{ reportSize: 8, reportCount: 32 }] }]
    }]
  });
  const cols = inspectDeviceCollections(device);
  assert.equal(cols[0].usagePageHex, '0xff60');
  assert.equal(cols[0].outputReports[0].bytes, 32);
});
