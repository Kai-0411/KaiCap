// SPDX-License-Identifier: GPL-2.0-only

import { normalizeLayout } from './schema.js';

/**
 * Full Lenovo LOQ / Legion 15-16" laptop keyboard layout (F-row + Numpad + dropped arrows),
 * mapped into 4 hardware lighting zones (ledIndex 0..3) with Spectrum-style zone section outlines.
 */
const LOQ_ROWS = [
  {
    y: 0.28,
    h: 0.78,
    keys: [
      ['ESC', 'Esc', 0.9375, 0], ['F1', 'F1', 0.9375, 0], ['F2', 'F2', 0.9375, 0], ['F3', 'F3', 0.9375, 0], ['F4', 'F4', 0.9375, 0],
      ['F5', 'F5', 0.9375, 1], ['F6', 'F6', 0.9375, 1], ['F7', 'F7', 0.9375, 1], ['F8', 'F8', 0.9375, 1], ['F9', 'F9', 0.9375, 1], ['F10', 'F10', 0.9375, 1],
      ['F11', 'F11', 0.9375, 2], ['F12', 'F12', 0.9375, 2], ['INS', 'Ins', 0.9375, 2], ['PRTSC', 'PrtSc', 0.9375, 2], ['DEL', 'Del', 0.9375, 2],
      ['HOME', 'Home', 1.0, 3, 0.95], ['END', 'End', 1.0, 3], ['PGUP', 'PgUp', 1.0, 3], ['PGDN', 'PgDn', 1.0, 3]
    ]
  },
  {
    y: 1.14,
    h: 0.92,
    keys: [
      ['GRV', '`', 1.0, 0], ['1', '1', 1.0, 0], ['2', '2', 1.0, 0], ['3', '3', 1.0, 0], ['4', '4', 1.0, 0],
      ['5', '5', 1.0, 1], ['6', '6', 1.0, 1], ['7', '7', 1.0, 1], ['8', '8', 1.0, 1], ['9', '9', 1.0, 1],
      ['0', '0', 1.0, 2], ['MINUS', '-', 1.0, 2], ['EQUAL', '=', 1.0, 2], ['BSPC', 'Bksp', 2.0, 2],
      ['NMLK', 'Num', 1.0, 3, 0.95], ['KP_DIV', '/', 1.0, 3], ['KP_MUL', '*', 1.0, 3], ['KP_MIN', '-', 1.0, 3]
    ]
  },
  {
    y: 2.12,
    h: 0.92,
    keys: [
      ['TAB', 'Tab', 1.5, 0], ['Q', 'Q', 1.0, 0], ['W', 'W', 1.0, 0], ['E', 'E', 1.0, 0],
      ['R', 'R', 1.0, 1], ['T', 'T', 1.0, 1], ['Y', 'Y', 1.0, 1], ['U', 'U', 1.0, 1], ['I', 'I', 1.0, 1],
      ['O', 'O', 1.0, 2], ['P', 'P', 1.0, 2], ['LBRC', '[', 1.0, 2], ['RBRC', ']', 1.0, 2], ['BSLS', '\\', 1.5, 2],
      ['KP_7', '7', 1.0, 3, 0.95], ['KP_8', '8', 1.0, 3], ['KP_9', '9', 1.0, 3], ['KP_PLUS', '+', 1.0, 3, 0, 1.90]
    ]
  },
  {
    y: 3.10,
    h: 0.92,
    keys: [
      ['CAPS', 'Caps', 1.75, 0], ['A', 'A', 1.0, 0], ['S', 'S', 1.0, 0], ['D', 'D', 1.0, 0],
      ['F', 'F', 1.0, 1], ['G', 'G', 1.0, 1], ['H', 'H', 1.0, 1], ['J', 'J', 1.0, 1], ['K', 'K', 1.0, 1],
      ['L', 'L', 1.0, 2], ['SCLN', ';', 1.0, 2], ['QUOT', "'", 1.0, 2], ['ENTER', 'Enter', 2.25, 2],
      ['KP_4', '4', 1.0, 3, 0.95], ['KP_5', '5', 1.0, 3], ['KP_6', '6', 1.0, 3]
    ]
  },
  {
    y: 4.08,
    h: 0.92,
    keys: [
      ['LSHIFT', 'Shift', 2.25, 0], ['Z', 'Z', 1.0, 0], ['X', 'X', 1.0, 0],
      ['C', 'C', 1.0, 1], ['V', 'V', 1.0, 1], ['B', 'B', 1.0, 1], ['N', 'N', 1.0, 1], ['M', 'M', 1.0, 1], ['COMM', '<', 1.0, 1],
      ['DOT', '>', 1.0, 2], ['SLSH', '?', 1.0, 2], ['RSHIFT', 'Shift', 1.5, 2],
      ['UP', '↑', 1.0, 2, 0.05, 0.88, 0.48],
      ['KP_1', '1', 1.0, 3, 1.15], ['KP_2', '2', 1.0, 3], ['KP_3', '3', 1.0, 3], ['KP_ENTER', 'Ent', 1.0, 3, 0, 1.90]
    ]
  },
  {
    y: 5.06,
    h: 0.92,
    keys: [
      ['LCTRL', 'Ctrl', 1.25, 0], ['FN', 'Fn', 1.0, 0], ['LWIN', 'Win', 1.0, 0], ['LALT', 'Alt', 1.25, 0],
      ['SPACE', 'Space', 5.75, 1], ['RALT', 'Alt', 1.0, 1],
      ['RCTRL', 'App', 1.0, 2],
      ['LEFT', '←', 1.0, 2, 0.55, 0.88, 0.44],
      ['DOWN', '↓', 1.0, 2, 0.0, 0.88, 0.44],
      ['RIGHT', '→', 1.0, 2, 0.0, 0.88, 0.44],
      ['KP_0', '0', 2.0, 3, 0.15], ['KP_DOT', '.', 1.0, 3]
    ]
  }
];

const LOQ_ZONE_SECTIONS = Object.freeze([
  Object.freeze({
    id: 0,
    label: 'ZONE 1',
    badgeX: 2.34,
    badgeY: 0.12,
    defaultColor: [249, 115, 22],
    path: 'M -0.06,0.22 H 4.66 V 1.09 H 4.98 V 2.08 H 4.48 V 3.06 H 4.73 V 4.04 H 4.23 V 5.02 H 4.48 V 6.04 H -0.06 Z'
  }),
  Object.freeze({
    id: 1,
    label: 'ZONE 2',
    badgeX: 7.5,
    badgeY: 0.12,
    defaultColor: [34, 197, 94],
    path: 'M 4.71,0.22 H 10.29 V 1.09 H 9.98 V 2.08 H 9.48 V 3.06 H 9.73 V 4.04 H 10.23 V 5.02 H 11.23 V 6.04 H 4.52 V 5.04 H 4.27 V 4.06 H 4.77 V 3.08 H 4.52 V 2.10 H 5.02 V 1.11 H 4.71 Z'
  }),
  Object.freeze({
    id: 2,
    label: 'ZONE 3',
    badgeX: 12.68,
    badgeY: 0.12,
    defaultColor: [99, 102, 241],
    path: 'M 10.33,0.22 H 15.06 V 5.44 H 15.86 V 6.44 H 12.74 V 6.04 H 11.27 V 5.02 H 10.27 V 4.04 H 9.77 V 3.06 H 9.52 V 2.08 H 10.02 V 1.09 H 10.33 Z'
  }),
  Object.freeze({
    id: 3,
    label: 'ZONE 4',
    badgeX: 17.95,
    badgeY: 0.12,
    defaultColor: [217, 70, 239],
    path: 'M 15.90,0.22 H 20.01 V 6.04 H 15.90 Z'
  })
]);

export function loqKeyRole(id) {
  if (id === 'SPACE') return 'space';
  if (/^F\d+$/.test(id)) return 'fn';
  if (id === 'NMLK' || id.startsWith('KP_')) return 'numpad';
  if (/^(\d|MINUS|EQUAL)$/.test(id)) return 'num';
  if (/^(INS|PRTSC|DEL|HOME|END|PGUP|PGDN|UP|DOWN|LEFT|RIGHT)$/.test(id)) return 'nav';
  if (/^(ESC|GRV|BSPC|TAB|BSLS|CAPS|ENTER|LSHIFT|RSHIFT|LCTRL|FN|LWIN|LALT|RALT|RCTRL)$/.test(id)) return 'mod';
  return 'alpha';
}

export function buildLenovoLaptopNodes({ perZone = true } = {}) {
  const nodes = [];
  let maxW = 0;
  let maxH = 0;
  let seqIdx = 0;

  LOQ_ROWS.forEach((rowDef, rowIdx) => {
    let x = 0;
    rowDef.keys.forEach((entry, colIdx) => {
      const [id, label, w, zoneIdx, gap = 0, customH = null, yOffset = 0] = entry;
      x += gap;
      const h = customH ?? rowDef.h;
      const y = rowDef.y + yOffset;
      const semanticRole = loqKeyRole(id);
      nodes.push({
        id,
        label,
        role: perZone ? `zone-${zoneIdx + 1}` : semanticRole,
        keyRole: semanticRole,
        row: rowIdx,
        col: colIdx,
        ledIndex: perZone ? zoneIdx : seqIdx++,
        shape: 'rect',
        x: Number(x.toFixed(3)),
        y: Number(y.toFixed(3)),
        w,
        h,
        r: 0.14
      });
      x += w;
      maxW = Math.max(maxW, x);
      maxH = Math.max(maxH, y + h);
    });
  });

  return { nodes, width: Number(maxW.toFixed(2)), height: Number((maxH + 0.1).toFixed(2)) };
}

const built = buildLenovoLaptopNodes({ perZone: true });

export const LAYOUT_LAPTOP_4ZONE = normalizeLayout({
  id: 'laptop-4zone',
  name: 'Lenovo LOQ / Legion (4-Zone RGB)',
  kind: 'keyboard',
  bounds: { width: built.width, height: built.height },
  chassis: {
    keyStyle: 'outline',
    modeKind: '4zone',
    zoneSections: LOQ_ZONE_SECTIONS
  },
  nodes: built.nodes
});
