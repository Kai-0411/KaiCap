// SPDX-License-Identifier: GPL-2.0-only

import { normalizeLayout } from './schema.js';

export const MIN_STRIP_LEDS = 12;
export const MAX_STRIP_LEDS = 144;

/**
 * Build an ARGB diffused light strip layout for any LED count (12..144).
 * Segments sit seamlessly flush inside a slim anodized channel with JST header & cut marks.
 */
export function createLedStripLayout(ledCount = 60, id = 'ledstrip') {
  const count = Math.max(MIN_STRIP_LEDS, Math.min(MAX_STRIP_LEDS, Math.round(Number(ledCount) || 60)));
  const nodes = [];

  const barLeft = 24;
  const barRight = 384;
  const barSpan = barRight - barLeft; // 360px LED span
  const cellW = barSpan / count;
  const gap = count <= 30 ? 1.1 : (count <= 72 ? 0.55 : 0.25);
  const segW = Math.max(1.2, cellW - gap);
  const segRx = count <= 36 ? 1.6 : (count <= 72 ? 1.0 : 0.4);
  const showLabels = count <= 24;

  for (let i = 0; i < count; i++) {
    const x = barLeft + i * cellW + gap / 2;
    nodes.push({
      id: `LED_${i + 1}`,
      label: `${i + 1}`,
      hideLabel: !showLabels,
      role: 'strip',
      row: 0,
      col: i,
      ledIndex: i,
      shape: 'rect',
      x: Number(x.toFixed(2)),
      y: 17,
      w: Number(segW.toFixed(2)),
      h: 16,
      r: segRx
    });
  }

  // Subtle cut-line copper ticks every ~6 LEDs for realistic FPCB visual detail
  const dividerPaths = [
    'M2,25 L10,25',          // 3-pin JST wire
    'M16,15 L16,35',         // JST housing seam
    'M24,14 L24,36',         // Left channel collar
    'M384,14 L384,36'        // Right end-cap collar
  ];
  const tickStep = Math.max(3, Math.round(count / 8));
  for (let i = tickStep; i < count; i += tickStep) {
    const tx = Number((barLeft + i * cellW).toFixed(1));
    dividerPaths.push(`M${tx},13 L${tx},16`, `M${tx},34 L${tx},37`);
  }

  return normalizeLayout({
    id,
    name: `ARGB Light Strip (${count} LEDs)`,
    kind: 'ledstrip',
    bounds: { width: 400, height: 50, unit: 'px' },
    chassis: {
      // Braided JST plug + continuous aluminum-backed silicone diffuser channel
      outlinePath:
        'M10,18 H20 V32 H10 C8.5,32 8,30.5 8,29 V21 C8,19.5 8.5,18 10,18 Z ' +
        'M20,13 H388 C391,13 393,15 393,18 V32 C393,35 391,37 388,37 H20 Z',
      dividerPaths
    },
    nodes
  });
}

export const LAYOUT_LEDSTRIP = createLedStripLayout(60, 'ledstrip');
export const LAYOUT_LEDSTRIP_24 = createLedStripLayout(24, 'ledstrip-24');
