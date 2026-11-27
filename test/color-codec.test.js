// SPDX-License-Identifier: GPL-2.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampByte,
  mapChannelTuple,
  hexToRgb,
  rgbToHex,
  hexToHsv,
  hslToRgb,
  needsDarkText
} from '../src/core/color-codec.js';

test('clampByte clamps out-of-range and non-finite values', () => {
  assert.equal(clampByte(-10), 0);
  assert.equal(clampByte(300), 255);
  assert.equal(clampByte(NaN), 0);
  assert.equal(clampByte(127.6), 128);
});

test('mapChannelTuple reorders RGB, GRB, and BGR correctly', () => {
  assert.deepEqual(mapChannelTuple(10, 20, 30, 'RGB'), [10, 20, 30]);
  assert.deepEqual(mapChannelTuple(10, 20, 30, 'GRB'), [20, 10, 30]);
  assert.deepEqual(mapChannelTuple(10, 20, 30, 'BGR'), [30, 20, 10]);
});

test('hex <-> rgb <-> hsv conversions stay accurate', () => {
  assert.deepEqual(hexToRgb('#3b82f6'), { r: 59, g: 130, b: 246 });
  assert.equal(rgbToHex(59, 130, 246), '#3b82f6');
  assert.deepEqual(hexToHsv('#ff0000'), { h: 0, s: 255, v: 255 });
  assert.deepEqual(hslToRgb(120, 1, 0.5), { r: 0, g: 255, b: 0 });
});

test('needsDarkText distinguishes dark vs bright LED backgrounds', () => {
  assert.equal(needsDarkText(255, 255, 0), true);
  assert.equal(needsDarkText(10, 15, 30), false);
});
