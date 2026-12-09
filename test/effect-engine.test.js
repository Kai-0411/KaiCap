// SPDX-License-Identifier: GPL-2.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import { LAYOUTS, getLayout } from '../src/layouts/index.js';
import {
  PATTERNS,
  PATTERN_CATEGORIES,
  evaluatePattern,
  samplePatternStops,
  buildTestRgbFrame,
  generateCustomPreset,
  evaluateHardwarePreview,
  GENERATOR_STYLES,
  GENERATOR_DIRECTIONS
} from '../src/effects/index.js';
import { DriverRegistry } from '../src/core/driver-registry.js';
import { DeviceManager } from '../src/core/device-manager.js';
import { VIRTUAL_DRIVER } from '../src/drivers/virtual-driver.js';
import { TweakStore } from '../src/core/tweaks-store.js';
import { computeAudioVisualizerColors } from '../src/ui/audio-viz.js';
import { sampleCanvasToLayout } from '../src/ui/screen-ambilight.js';
import { computeRippleFrame, findNodeByKeyboardEvent } from '../src/ui/typing-reactive.js';
import { resolveMediaKind } from '../src/ui/media-player.js';
import { filterPatterns } from '../src/ui/software-panel.js';
import { createBackgroundLoop, backgroundSleep } from '../src/core/bg-ticker.js';
import { MemoryStorage } from './mocks/mock-hid.js';

test('all 15 layouts have valid normalized bounds and unique ids', () => {
  assert.equal(LAYOUTS.length, 15);
  for (const layout of LAYOUTS) {
    assert.ok(layout.nodes.length >= 4);
    for (const node of layout.nodes) {
      assert.ok(node.nx >= 0 && node.nx <= 1, `${layout.id}:${node.id} nx out of bounds`);
      assert.ok(node.ny >= 0 && node.ny <= 1, `${layout.id}:${node.id} ny out of bounds`);
    }
  }
  const strip120 = getLayout('ledstrip', { zoneCount: 120 });
  assert.equal(strip120.nodes.length, 120);
  assert.equal(strip120.nodes[119].ledIndex, 119);
  const pad48 = getLayout('mousepad', { zoneCount: 48 });
  assert.equal(pad48.nodes.length, 48);
  assert.equal(pad48.nodes[47].ledIndex, 47);
});

test('all patterns have unique ids/names across full catalog and valid category tabs', () => {
  assert.equal(PATTERNS.length, 219);
  const animatedCount = PATTERNS.filter(p => p.animated).length;
  assert.equal(animatedCount, 56);
  const ids = new Set(PATTERNS.map(p => p.id));
  const names = new Set(PATTERNS.map(p => p.name.toLowerCase()));
  assert.equal(ids.size, PATTERNS.length);
  assert.equal(names.size, PATTERNS.length);
  assert.ok(names.has('sunset dusk 1') && names.has('sunset dusk 2'));
  assert.ok(ids.has('or-bloom') && ids.has('or-marquee') && ids.has('or-sunrise') && ids.has('or-swap'));
  assert.ok(ids.has('live-mic') && ids.has('live-mic-theme') && ids.has('live-audio-party') && ids.has('live-media') && ids.has('live-typing-mix'));
  const validCats = new Set(PATTERN_CATEGORIES.map(c => c.id));
  for (const p of PATTERNS) {
    assert.ok(validCats.has(p.category), `unexpected category ${p.category} on ${p.id}`);
  }

  const sunsetMatches = filterPatterns(PATTERNS, 'all', 'sunset');
  assert.ok(sunsetMatches.some(p => p.name === 'Sunset Dusk 1'));
  const animSunrise = filterPatterns(PATTERNS, 'animated', 'sunrise');
  assert.equal(animSunrise.length, 1);
  assert.equal(animSunrise[0].id, 'or-sunrise');
  const micParty = filterPatterns(PATTERNS, 'all', 'mic party');
  assert.equal(micParty.length, 1);
  assert.equal(micParty[0].id, 'live-audio-party');
  assert.equal(filterPatterns(PATTERNS, 'all', 'does-not-exist-xyz').length, 0);
});

test('screen ambilight, typing ripple mix layer, media resolver, and all 6 audio modes work across all 5 layouts', () => {
  assert.equal(resolveMediaKind('video/mp4', 'clip.mp4'), 'video');
  assert.equal(resolveMediaKind('image/gif', 'anim.gif'), 'gif');
  assert.equal(resolveMediaKind('image/png', 'photo.png'), 'image');

  const rgba = new Uint8ClampedArray(16 * 8 * 4).fill(200);
  const loud = new Uint8Array(32).fill(240);
  const silent = new Uint8Array(32);
  for (const layout of LAYOUTS) {
    const screenFrame = sampleCanvasToLayout(rgba, 16, 8, layout, 0.5);
    assert.equal(Object.keys(screenFrame).length, layout.nodes.length);
    const themeBase = {};
    for (const node of layout.nodes) {
      assert.deepEqual(screenFrame[node.id], { r: 100, g: 100, b: 100 });
      themeBase[node.id] = { r: 200, g: 50, b: 0 };
    }
    const themedQuiet = computeAudioVisualizerColors(silent, layout, 1, themeBase);
    const themedLoud = computeAudioVisualizerColors(loud, layout, 1, themeBase);
    assert.ok(themedLoud[layout.nodes[0].id].r > themedQuiet[layout.nodes[0].id].r);
    for (const mode of ['party', 'sine', 'star', 'swirl']) {
      const mFrame = computeAudioVisualizerColors(loud, layout, 1, { mode, timeSec: 1.2 });
      assert.equal(Object.keys(mFrame).length, layout.nodes.length);
    }
    const pos = findNodeByKeyboardEvent({ code: 'KeyW' }, layout);
    const mixRipple = computeRippleFrame([{ nx: pos.nx, ny: pos.ny, hue: 200, createdAt: 1000 }], 1150, layout, 1, themeBase);
    assert.equal(Object.keys(mixRipple).length, layout.nodes.length);
    assert.ok(mixRipple[layout.nodes[0].id].r >= 200);
  }
});

test('audio visualizer renders bounded colors across all 5 layouts', () => {
  const silent = new Uint8Array(32);
  const loud = new Uint8Array(32).fill(240);
  for (const layout of LAYOUTS) {
    const offFrame = computeAudioVisualizerColors(silent, layout, 1);
    const onFrame = computeAudioVisualizerColors(loud, layout, 0.8);
    assert.equal(Object.keys(onFrame).length, layout.nodes.length);
    for (const node of layout.nodes) {
      assert.deepEqual(offFrame[node.id], { r: 0, g: 0, b: 0 });
      const c = onFrame[node.id];
      assert.ok(c.r + c.g + c.b > 0, `${layout.id}:${node.id} should light on loud signal`);
      assert.ok(c.r <= 255 && c.g <= 255 && c.b <= 255);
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

test('createBackgroundLoop takes over seamlessly when requestAnimationFrame stalls and cleans up on stop', async () => {
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancel = globalThis.cancelAnimationFrame;
  // Simulate Chrome pausing rAF (screen off / hidden tab) by never invoking scheduled callbacks
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  let ticks = 0;
  const loop = createBackgroundLoop(() => { ticks += 1; }, 16);
  try {
    await new Promise(resolve => setTimeout(resolve, 120));
    loop.stop();
    const countAtStop = ticks;
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.ok(countAtStop >= 2, `expected background timer takeover when rAF stalled, got ${countAtStop}`);
    assert.equal(ticks, countAtStop);
    const t0 = performance.now();
    await backgroundSleep(15);
    assert.ok(performance.now() - t0 >= 10);
  } finally {
    loop.stop();
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCancel;
  }
});

test('evaluateHardwarePreview renders valid bounded MK1300 V2 animations for Tide, Meteor, Spin, Cross, and Sudoku', () => {
  const kb = getLayout('ansi-60');
  const sumRgb = (c) => (c?.r || 0) + (c?.g || 0) + (c?.b || 0);

  // Off should stay black
  const off = evaluateHardwarePreview({ modeLabel: 'Light Off', speed: 2, brightness: 4, colorMode: 0 }, kb, 1.0);
  assert.equal(sumRgb(off.ESC), 0);

  // Tide rises bottom-to-top from dark trough to full board crest and back
  const tideTrough = evaluateHardwarePreview({ modeLabel: 'Tide', speed: 1, brightness: 4, colorMode: 1, colorHex: '#ff0040' }, kb, 0.0);
  const tideRise = evaluateHardwarePreview({ modeLabel: 'Tide', speed: 1, brightness: 4, colorMode: 1, colorHex: '#ff0040' }, kb, 0.65);
  const tideCrest = evaluateHardwarePreview({ modeLabel: 'Tide', speed: 1, brightness: 4, colorMode: 1, colorHex: '#ff0040' }, kb, 1.9);
  assert.equal(sumRgb(tideTrough.ESC), 0);
  assert.equal(sumRgb(tideTrough.SPACE), 0);
  assert.ok(sumRgb(tideRise.SPACE) > sumRgb(tideRise.ESC), 'Tide rising must light bottom rows before top corners');
  assert.ok(sumRgb(tideCrest.ESC) > 150 && sumRgb(tideCrest.SPACE) > 150, 'Tide crest should illuminate full keyboard');

  // Meteor shoots short comets with pure dark space around unlit keys
  const meteorFrame = evaluateHardwarePreview({ modeLabel: 'Meteor', speed: 2, brightness: 4, colorMode: 1, colorHex: '#ff0040' }, kb, 1.25);
  const litKeys = Object.values(meteorFrame).filter(c => sumRgb(c) > 0).length;
  const darkKeys = kb.nodes.length - litKeys;
  assert.ok(litKeys > 0 && darkKeys > 10, `Meteor should leave dark background gaps (lit=${litKeys}, dark=${darkKeys})`);

  // Spin breathes cleanly and switches color across breath cycles
  const spinC0 = evaluateHardwarePreview({ modeLabel: 'Spin', speed: 2, brightness: 4, colorMode: 1, colorHex: '#ff0000' }, kb, 1.05);
  const spinC1 = evaluateHardwarePreview({ modeLabel: 'Spin', speed: 2, brightness: 4, colorMode: 1, colorHex: '#ff0000' }, kb, 3.15);
  assert.ok(sumRgb(spinC0.G) > 100 && sumRgb(spinC1.G) > 100);
  assert.notDeepEqual(spinC0.G, spinC1.G, 'Spin should step to a new color on next breath cycle');

  // Cross flows diagonally top-left -> bottom-right
  const cross = evaluateHardwarePreview({ modeLabel: 'Cross', speed: 2, brightness: 4, colorMode: 1, colorHex: '#00ff88' }, kb, 0.4);
  assert.notDeepEqual(cross.ESC, cross.ENTER);

  // Sudoku splashes pressed key (J) and immediate neighbors while leaving far keys dark
  const keyJ = kb.nodes.find(n => n.id === 'J');
  const sudoku = evaluateHardwarePreview(
    { modeLabel: 'Sudoku', speed: 2, brightness: 4, colorMode: 1, colorHex: '#00e5ff' },
    kb,
    0.5,
    { triggers: [{ id: keyJ.id, nx: keyJ.nx, ny: keyJ.ny, ageSec: 0.1, hue: 190 }] }
  );
  assert.ok(sumRgb(sudoku.J) > 200);
  assert.ok(sumRgb(sudoku.H) > 80 && sumRgb(sudoku.K) > 80 && sumRgb(sudoku.U) > 50, 'Sudoku should splash neighbor keys around J');
  assert.equal(sumRgb(sudoku.ESC), 0, 'Sudoku localized splash should not light far ESC key');

  // Sanity check across all layouts & representative labels
  const sampleModes = ['Static', 'Breath', 'Swing', 'Spin', 'Stream', 'Bloom', 'Up-Down Wave', 'Cross', 'Rain', 'Meteor', 'Trigger Spread', 'Trigger Spread Reverse', 'Trigger Single', 'Sudoku', 'Tide', 'UserLight', 'Alpha Mod', 'Typing Heatmap', 'Reactive Line', 'Wave Right', 'Wave Left'];
  for (const layout of LAYOUTS) {
    for (const modeLabel of sampleModes) {
      const frame = evaluateHardwarePreview({ modeLabel, speed: 2, brightness: 4, colorMode: 0, colorHex: 'multi' }, layout, 0.9);
      assert.equal(Object.keys(frame).length, layout.nodes.length);
      for (const node of layout.nodes) {
        const c = frame[node.id];
        for (const ch of ['r', 'g', 'b']) {
          assert.ok(Number.isInteger(c[ch]) && c[ch] >= 0 && c[ch] <= 255);
        }
      }
    }
  }

  // Single-color Wave Right / Wave Left varies zone brightness while preserving chosen hue
  const loqLayout = getLayout('laptop-4zone');
  for (const modeLabel of ['Wave Right', 'Wave Left']) {
    const singleFrame = evaluateHardwarePreview({ modeLabel, speed: 2, brightness: 4, colorMode: 1, colorHex: '#00ff88' }, loqLayout, 0.4);
    assert.equal(singleFrame.ESC.r, 0);
    assert.equal(singleFrame.KP_ENTER.r, 0);
    assert.notDeepEqual(singleFrame.ESC, singleFrame.KP_ENTER, `${modeLabel} should animate different brightness across zones in single-color mode`);
  }
});

test('laptop-4zone projects cross, checkerboard, pinstripe, magma, flame, heatzone, sakura, and storm patterns visibly', () => {
  const loq = getLayout('laptop-4zone');
  const ids = ['kt-neoncross', 'kt-spectrumcross', 'kt-checkerboard', 'kt-lavacheck', 'kt-pinstripe', 'kt-magmachamber', 'kt-flamerow', 'kt-vampire', 'kt-storm', 'kt-heatzone', 'kt-sakura', 'kt-volcanic', 'kt-blueprint', 'kt-typeglow', 'kt-goldrush'];
  for (const id of ids) {
    const pat = PATTERNS.find(p => p.id === id);
    assert.ok(pat, `Pattern ${id} should exist`);
    let peak = 0;
    for (const t of [0, 0.35, 0.8]) {
      const frame = evaluatePattern(pat, loq, { brightness: 1, timeSec: t });
      for (const c of Object.values(frame)) peak = Math.max(peak, c.r, c.g, c.b);
    }
    assert.ok(peak >= 120, `Expected ${id} to render visible colors on laptop-4zone, got peak=${peak}`);
  }
});

test('laptop-perkey preserves per-key colors without 4-zone merging', () => {
  const perKey = getLayout('laptop-perkey');
  assert.equal(perKey.nodes.length, 101);
  assert.equal(perKey.nodes[0].ledIndex, 0);
  assert.equal(perKey.nodes[100].ledIndex, 100);
  assert.equal(perKey.chassis?.modeKind, 'perkey');

  const wasdPat = PATTERNS.find(p => p.id === 'kt-wasd');
  assert.ok(wasdPat);
  const frame = evaluatePattern(wasdPat, perKey, { brightness: 1, timeSec: 0 });
  // W (WASD) should glow brightly while LCTRL (same left column, mod) stays dimmer
  const wSum = frame.W.r + frame.W.g + frame.W.b;
  const ctrlSum = frame.LCTRL.r + frame.LCTRL.g + frame.LCTRL.b;
  assert.ok(wSum > ctrlSum * 2, `Expected independent per-key W brightness (${wSum}) vs LCTRL (${ctrlSum})`);

  // Test RGB diagnostic matches 4 zones on laptop-4zone vs per-key R/G/B on laptop-perkey
  const test4 = buildTestRgbFrame(getLayout('laptop-4zone'));
  assert.deepEqual(test4.ESC, { r: 255, g: 0, b: 0 });
  assert.deepEqual(test4.Q, { r: 255, g: 0, b: 0 });
  assert.deepEqual(test4.T, { r: 0, g: 255, b: 0 });
  assert.deepEqual(test4.P, { r: 0, g: 0, b: 255 });
  assert.deepEqual(test4.KP_5, { r: 255, g: 200, b: 0 });
  const testPerKey = buildTestRgbFrame(perKey);
  assert.notDeepEqual(testPerKey.ESC, testPerKey.F1);
});

test('resolveMediaKind detects video, gif, and image formats even without MIME type', () => {
  assert.equal(resolveMediaKind('video/mp4', 'clip.mp4'), 'video');
  assert.equal(resolveMediaKind('', 'demo.mkv'), 'video');
  assert.equal(resolveMediaKind('', 'screen.MOV'), 'video');
  assert.equal(resolveMediaKind('', 'clip.ogv'), 'video');
  assert.equal(resolveMediaKind('', 'mobile.3gp'), 'video');
  assert.equal(resolveMediaKind('image/gif', 'anim.gif'), 'gif');
  assert.equal(resolveMediaKind('', 'anim.webp'), 'gif');
  assert.equal(resolveMediaKind('', 'anim.avif'), 'gif');
  assert.equal(resolveMediaKind('', 'anim.apng'), 'gif');
  assert.equal(resolveMediaKind('image/png', 'photo.png'), 'image');
  assert.equal(resolveMediaKind('image/jpeg', 'pic.jpg'), 'image');
});
