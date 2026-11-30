// SPDX-License-Identifier: GPL-2.0-only

import { normalizeLayout } from './schema.js';

export const MIN_MOUSEPAD_ZONES = 16;
export const MAX_MOUSEPAD_ZONES = 64;

/**
 * Build a sleek edge-lit RGB desk mousepad layout with seamless perimeter light pipe (16..64 zones).
 */
export function createMousepadLayout(totalZones = 32, id = 'mousepad') {
  const count = Math.max(MIN_MOUSEPAD_ZONES, Math.min(MAX_MOUSEPAD_ZONES, Math.round(Number(totalZones) || 32)));

  // Proportional perimeter split so horizontal edges match vertical segment density
  const lrCount = Math.max(2, Math.round(count * 0.1875));
  const tbRemaining = count - lrCount * 2;
  const topCount = Math.ceil(tbRemaining / 2);
  const bottomCount = Math.floor(tbRemaining / 2);

  const gap = count <= 24 ? 0.9 : 0.55;
  const tubeThick = 5.5;
  const nodes = [];
  let idx = 0;

  // Perimeter light pipe coordinates inside 300x178 desk mat
  const leftX = 8;
  const rightX = 292 - tubeThick;
  const topY = 14;
  const bottomY = 170 - tubeThick;

  // Top edge (left to right)
  const topStartX = 14;
  const topSpan = 272;
  const topStep = topSpan / topCount;
  for (let i = 0; i < topCount; i++) {
    nodes.push({
      id: `PAD_${idx + 1}`,
      label: `${idx + 1}`,
      hideLabel: true,
      role: 'top-edge',
      row: 0,
      col: i,
      ledIndex: idx++,
      shape: 'rect',
      x: Number((topStartX + i * topStep + gap / 2).toFixed(2)),
      y: topY,
      w: Number(Math.max(2, topStep - gap).toFixed(2)),
      h: tubeThick,
      r: 1.2
    });
  }

  // Right edge (top to bottom)
  const sideStartY = 20.5;
  const sideSpan = 143;
  const rightStep = sideSpan / lrCount;
  for (let i = 0; i < lrCount; i++) {
    nodes.push({
      id: `PAD_${idx + 1}`,
      label: `${idx + 1}`,
      hideLabel: true,
      role: 'right-edge',
      row: i + 1,
      col: topCount,
      ledIndex: idx++,
      shape: 'rect',
      x: rightX,
      y: Number((sideStartY + i * rightStep + gap / 2).toFixed(2)),
      w: tubeThick,
      h: Number(Math.max(2, rightStep - gap).toFixed(2)),
      r: 1.2
    });
  }

  // Bottom edge (right to left clockwise)
  const bottomStep = topSpan / bottomCount;
  for (let i = 0; i < bottomCount; i++) {
    const x = topStartX + topSpan - (i + 1) * bottomStep + gap / 2;
    nodes.push({
      id: `PAD_${idx + 1}`,
      label: `${idx + 1}`,
      hideLabel: true,
      role: 'bottom-edge',
      row: lrCount + 1,
      col: bottomCount - 1 - i,
      ledIndex: idx++,
      shape: 'rect',
      x: Number(x.toFixed(2)),
      y: bottomY,
      w: Number(Math.max(2, bottomStep - gap).toFixed(2)),
      h: tubeThick,
      r: 1.2
    });
  }

  // Left edge (bottom to top clockwise)
  const leftStep = sideSpan / lrCount;
  for (let i = 0; i < lrCount; i++) {
    const y = sideStartY + sideSpan - (i + 1) * leftStep + gap / 2;
    nodes.push({
      id: `PAD_${idx + 1}`,
      label: `${idx + 1}`,
      hideLabel: true,
      role: 'left-edge',
      row: lrCount - i,
      col: 0,
      ledIndex: idx++,
      shape: 'rect',
      x: leftX,
      y: Number(y.toFixed(2)),
      w: tubeThick,
      h: Number(Math.max(2, leftStep - gap).toFixed(2)),
      r: 1.2
    });
  }

  return normalizeLayout({
    id,
    name: `RGB Mousepad (${count}-zone)`,
    kind: 'mousepad',
    bounds: { width: 300, height: 178, unit: 'px' },
    chassis: {
      // Sleek top-left USB controller bridge + full rounded gaming surface
      outlinePath:
        'M26,4 H62 C64.5,4 66,5.8 66,8.5 V12 H22 V8.5 C22,5.8 23.5,4 26,4 Z ' +
        'M16,12 H284 C290,12 294,16 294,22 V162 C294,168 290,172 284,172 H16 C10,172 6,168 6,162 V22 C6,16 10,12 16,12 Z',
      dividerPaths: [
        'M44,0 L44,4',                                              // USB cable exit
        'M21,21 H279 C283,21 285,23 285,27 V157 C285,161 283,163 279,163 H21 C17,163 15,161 15,157 V27 C15,23 17,21 21,21 Z', // Inner stitched cloth border
        'M263,152 H275 V140',                                       // Bottom-right corner trim
        'M25,31 H37 M25,31 V43'                                     // Top-left subtle trim
      ]
    },
    nodes
  });
}

export const LAYOUT_MOUSEPAD = createMousepadLayout(32, 'mousepad');
export const LAYOUT_MOUSEPAD_16ZONE = createMousepadLayout(16, 'mousepad-16zone');
