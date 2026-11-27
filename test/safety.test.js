// SPDX-License-Identifier: GPL-2.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { SafetyGuardrail } from '../src/core/safety-guardrail.js';
import { SafetyViolationError } from '../src/core/errors.js';
import { WebHIDTransport } from '../src/core/hid-transport.js';
import { MockHIDDevice } from './mocks/mock-hid.js';

const MK1300_RULES = [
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
];

test('SafetyGuardrail blocks firmware flash and factory reset bytes', () => {
  const guard = new SafetyGuardrail([], MK1300_RULES);
  assert.throws(() => guard.assertSafe(new Uint8Array([0x55, 0, 0])), SafetyViolationError);
  assert.throws(() => guard.assertSafe(new Uint8Array([0x06, 0x0f, 0xff, 0])), SafetyViolationError);
  assert.doesNotThrow(() => guard.assertSafe(new Uint8Array([0x06, 0x12, 0x03, 0])));
});

test('WebHIDTransport prevents blocked packets under feature/length tweak overrides', async () => {
  const device = new MockHIDDevice();
  await device.open();
  const transport = new WebHIDTransport(device, {
    defaults: { reportType: 'output', reportId: 0, packetLength: 64, packetDelayMs: 0 },
    tweaks: { reportType: 'feature', reportId: 2, packetLength: 128 },
    driverRules: MK1300_RULES
  });

  await assert.rejects(() => transport.send([0x55, 0x01]), SafetyViolationError);
  await assert.rejects(() => transport.send([0x06, 0x0f, 0xff]), SafetyViolationError);
  assert.equal(device.sentReports.length, 0);
});
