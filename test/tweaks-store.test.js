// SPDX-License-Identifier: GPL-2.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { TweakStore, normalizeUsbId, resolveTransportConfig, sanitizeTweaks } from '../src/core/tweaks-store.js';
import { MemoryStorage } from './mocks/mock-hid.js';

test('normalizeUsbId formats hex and numeric USB IDs', () => {
  assert.equal(normalizeUsbId(0x36ae), '36ae');
  assert.equal(normalizeUsbId(0x46d), '046d');
  assert.equal(normalizeUsbId('fe9c'), 'fe9c');
});

test('TweakStore persists, clamps, exports, and resets per VID:PID', () => {
  const store = new TweakStore(new MemoryStorage());
  const saved = store.set(0x36ae, 0xfe9c, {
    reportType: 'feature',
    reportId: 999,
    packetLength: 9999,
    packetDelayMs: -5,
    colorOrder: 'GRB',
    blockedCommands: ['should-be-stripped']
  });

  assert.equal(saved.reportType, 'feature');
  assert.equal(saved.reportId, 255);
  assert.equal(saved.packetLength, 2048);
  assert.equal(saved.packetDelayMs, 0);
  assert.equal(saved.colorOrder, 'GRB');
  assert.equal('blockedCommands' in saved, false);

  const exported = store.exportJson(0x36ae, 0xfe9c);
  store.reset(0x36ae, 0xfe9c);
  assert.deepEqual(store.get(0x36ae, 0xfe9c), {});

  const imported = store.importJson(exported);
  assert.equal(imported.colorOrder, 'GRB');
});

test('sanitizeTweaks rejects invalid values and resolveTransportConfig merges defaults', () => {
  const merged = resolveTransportConfig(
    { usagePage: 0xff00, usage: 0x02, reportType: 'output', reportId: 0, packetLength: 64 },
    { reportType: 'invalid', colorOrder: 'BGR', packetLength: 65 }
  );
  assert.equal(merged.reportType, 'output');
  assert.equal(merged.colorOrder, 'BGR');
  assert.equal(merged.packetLength, 65);
  assert.deepEqual(sanitizeTweaks({ colorOrder: 'XYZ' }), {});
});

test('TweakStore persists, sanitizes, exports, and resets per-layout keyMaps', () => {
  const store = new TweakStore(new MemoryStorage());
  store.setKeyMap(0x0c45, 0x5004, 'ansi-60', {
    ESC: 21,
    F1: 511,
    INVALID_HIGH: 9999,
    INVALID_NEG: -3,
    EMPTY: ''
  });

  const saved = store.getKeyMap(0x0c45, 0x5004, 'ansi-60');
  assert.deepEqual(saved, { ESC: 21, F1: 511 });

  const exported = store.exportJson(0x0c45, 0x5004);
  store.setKeyMap(0x0c45, 0x5004, 'ansi-60', {});
  assert.deepEqual(store.getKeyMap(0x0c45, 0x5004, 'ansi-60'), {});

  store.importJson(exported);
  assert.deepEqual(store.getKeyMap(0x0c45, 0x5004, 'ansi-60'), { ESC: 21, F1: 511 });
});

test('TweakStore sanitizes and persists customTemplate across export/import', () => {
  const store = new TweakStore(new MemoryStorage());
  store.set(0x1234, 0x5678, {
    reportType: 'output',
    reportId: 0,
    packetLength: 64,
    customTemplate: {
      enabled: true,
      template: '  07 01 {R} {G} {B}  ',
      repeatPerLed: true,
      checksum: 'sum8'
    }
  });

  const saved = store.get(0x1234, 0x5678);
  assert.deepEqual(saved.customTemplate, {
    enabled: true,
    template: '07 01 {R} {G} {B}',
    repeatPerLed: true,
    checksum: 'sum8'
  });

  const json = store.exportJson(0x1234, 0x5678);
  store.reset(0x1234, 0x5678);
  store.importJson(json);
  assert.equal(store.get(0x1234, 0x5678).customTemplate.checksum, 'sum8');
});
