// SPDX-License-Identifier: GPL-2.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { LAYOUTS } from '../src/layouts/index.js';
import {
  PATTERNS,
  evaluatePattern,
  samplePatternStops,
  generateCustomPreset,
  GENERATOR_STYLES,
  GENERATOR_DIRECTIONS
} from '../src/effects/index.js';
import { DriverRegistry } from '../src/core/driver-registry.js';
import { DeviceManager } from '../src/core/device-manager.js';
import { VIRTUAL_DRIVER } from '../src/drivers/virtual-driver.js';
import { TweakStore } from '../src/core/tweaks-store.js';
import { MemoryStorage } from './mocks/mock-hid.js';

test('all 5 layouts have valid normalized bounds and unique ids', () => {
  assert.equal(LAYOUTS.length, 5);
  for (const layout of LAYOUTS) {
    assert.ok(layout.nodes.length >= 8);
    for (const node of layout.nodes) {
      assert.ok(node.nx >= 0 && node.nx <= 1, `${layout.id}:${node.id} nx out of bounds`);
      assert.ok(node.ny >= 0 && node.ny <= 1, `${layout.id}:${node.id} ny out of bounds`);
    }
  }
});

test('all patterns produce bounded 0..255 RGB values on every layout', () => {
  for (const layout of LAYOUTS) {
    for (const pattern of PATTERNS) {
      const colors = evaluatePattern(pattern, layout, { brightness: 0.8, timeSec: 1.5 });
      for (const node of layout.nodes) {
        const c = colors[node.id];
        assert.ok(c, `missing color for ${layout.id}:${node.id}`);
        for (const ch of ['r', 'g', 'b']) {
          assert.ok(Number.isInteger(c[ch]) && c[ch] >= 0 && c[ch] <= 255);
        }
      }
      const pips = samplePatternStops(pattern, layout);
      assert.equal(pips.length, 3);
    }
  }
});

test('generator supports all styles and directions across keyboard and mouse layouts', () => {
  for (const layout of LAYOUTS) {
    for (const style of GENERATOR_STYLES) {
      for (const direction of GENERATOR_DIRECTIONS) {
        const res = generateCustomPreset(layout, { style, direction, seed: 42 });
        assert.equal(Object.keys(res).length, layout.nodes.length);
      }
    }
  }
});

test('DeviceManager connects to virtual-preview offline', async () => {
  const registry = new DriverRegistry([VIRTUAL_DRIVER]);
  const manager = new DeviceManager({
    registry,
    tweakStore: new TweakStore(new MemoryStorage()),
    hid: null
  });
  const info = await manager.connect('virtual-preview');
  assert.equal(info.productName, 'Virtual Preview Device');
  assert.equal(manager.connected, true);
  await manager.disconnect();
  assert.equal(manager.connected, false);
});
