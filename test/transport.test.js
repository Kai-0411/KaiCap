// SPDX-License-Identifier: GPL-2.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { WebHIDTransport, inspectDeviceCollections, pickTransportFromCollections, rankTransportCandidates, parseDebugPayload, buildPacketFromTemplate } from '../src/core/hid-transport.js';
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

test('pickTransportFromCollections and parseDebugPayload extract Lenovo LOQ and standard USB settings cleanly', () => {
  const loqCols = [
    { usagePage: 0x0001, usage: 0x06, outputReports: [], featureReports: [] },
    { usagePage: 0xff89, usage: 0x10, outputReports: [], featureReports: [{ reportId: 90, bytes: 16 }] },
    { usagePage: 0xff89, usage: 0xcc, outputReports: [], featureReports: [{ reportId: 204, bytes: 32 }] }
  ];
  const picked = pickTransportFromCollections(loqCols);
  assert.deepEqual(picked, {
    reportType: 'feature',
    reportId: 204,
    packetLength: 32,
    usagePage: 0xff89,
    usage: 0xcc
  });

  const debugJson = JSON.stringify({
    driverId: 'lenovo-loq-ite',
    deviceInfo: { vendorId: 0x048d, productId: 0xc993, productName: 'ITE Device(8295)' },
    collections: loqCols,
    effectiveConfig: { colorOrder: 'RGB', packetDelayMs: 6 }
  });
  const parsed = parseDebugPayload(debugJson);
  assert.equal(parsed.vendorId, 0x048d);
  assert.equal(parsed.productId, 0xc993);
  assert.equal(parsed.tweaks.reportType, 'feature');
  assert.equal(parsed.tweaks.reportId, 204);
  assert.equal(parsed.tweaks.packetLength, 32);

  const exportParsed = parseDebugPayload(JSON.stringify({
    vid: '0x048D',
    pid: '0xC993',
    tweaks: { reportType: 'feature', reportId: 204, packetLength: 32 }
  }));
  assert.equal(exportParsed.source, 'tweaks-export');
  assert.equal(exportParsed.tweaks.reportId, 204);
});

test('parseDebugPayload extracts JSON wrapped in chat/log text and rankTransportCandidates orders by priority', () => {
  const cols = [
    { usagePage: 0xff89, usage: 0x10, outputReports: [], featureReports: [{ reportId: 90, bytes: 16 }] },
    { usagePage: 0xff89, usage: 0xcc, outputReports: [], featureReports: [{ reportId: 204, bytes: 32 }] }
  ];
  const ranked = rankTransportCandidates(cols);
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].reportId, 204);
  assert.equal(ranked[1].reportId, 90);

  const wrapped = `User pasted from log:\n${JSON.stringify({
    deviceInfo: { vendorId: 0x048d, productId: 0xc993 },
    collections: cols
  })}\n-- end of log --`;
  const parsed = parseDebugPayload(wrapped);
  assert.equal(parsed.vendorId, 0x048d);
  assert.equal(parsed.tweaks.reportId, 204);
});

test('buildPacketFromTemplate formats single, per-LED repeat, sum8 and xor checksums', () => {
  const single = buildPacketFromTemplate(
    { template: '07 01 {R} {G} {B}', repeatPerLed: false, checksum: 'sum8' },
    { k0: { r: 10, g: 20, b: 30 } },
    { keys: [{ id: 'k0' }] },
    { packetLength: 8 }
  );
  assert.deepEqual(single, new Uint8Array([0x07, 0x01, 10, 20, 30, 0, 0, (0x07 + 0x01 + 10 + 20 + 30) & 0xff]));

  const repeated = buildPacketFromTemplate(
    { template: 'AA {I} {R} {G} {B} {CHK}', repeatPerLed: true, checksum: 'xor' },
    { k0: { r: 1, g: 2, b: 3 }, k1: { r: 4, g: 5, b: 6 } },
    { keys: [{ id: 'k0' }, { id: 'k1' }] },
    { packetLength: 12 }
  );
  // Header AA (0xAA), led0: 0 1 2 3, led1: 1 4 5 6, footer {CHK} at index 9
  const expectedXor = 0xAA ^ 0 ^ 1 ^ 2 ^ 3 ^ 1 ^ 4 ^ 5 ^ 6;
  assert.deepEqual(repeated, new Uint8Array([0xAA, 0, 1, 2, 3, 1, 4, 5, 6, expectedXor, 0, 0]));
});
