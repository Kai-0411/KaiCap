// SPDX-License-Identifier: GPL-2.0-only

import { normalizeLayout } from './schema.js';

/**
 * Full Lenovo LOQ 15/16 laptop keyboard layout (F-row + Numpad + dropped arrows),
 * mapped into 4 hardware lighting zones (ledIndex 0..3).
 */
const LOQ_ROWS = [
  {
    y: 0.1,
    h: 0.78,
    keys: [
      ['ESC', 'Esc', 1.0, 0], ['F1', 'F1', 1.0, 0], ['F2', 'F2', 1.0, 0], ['F3', 'F3', 1.0, 0], ['F4', 'F4', 1.0, 0],
      ['F5', 'F5', 1.0, 1], ['F6', 'F6', 1.0, 1], ['F7', 'F7', 1.0, 1], ['F8', 'F8', 1.0, 1], ['F9', 'F9', 1.0, 1],
      ['F10', 'F10', 1.0, 2], ['F11', 'F11', 1.0, 2], ['F12', 'F12', 1.0, 2],
      ['INS', 'Ins', 1.0, 2], ['PRTSC', 'PrtSc', 1.0, 2], ['DEL', 'Del', 1.0, 2],
      ['HOME', 'Home', 0.96, 3, 0.2], ['END', 'End', 0.96, 3], ['PGUP', 'PgUp', 0.96, 3], ['PGDN', 'PgDn', 0.96, 3]
    ]
  },
  {
    y: 1.02,
    h: 0.98,
    keys: [
      ['GRV', '`', 1.0, 0], ['1', '1', 1.0, 0], ['2', '2', 1.0, 0], ['3', '3', 1.0, 0], ['4', '4', 1.0, 0],
      ['5', '5', 1.0, 1], ['6', '6', 1.0, 1], ['7', '7', 1.0, 1], ['8', '8', 1.0, 1], ['9', '9', 1.0, 1],
      ['0', '0', 1.0, 2], ['MINUS', '-', 1.0, 2], ['EQUAL', '=', 1.0, 2], ['BSPC', 'Bksp', 2.0, 2],
      ['NMLK', 'Num', 1.0, 3, 0.2], ['KP_DIV', '/', 1.0, 3], ['KP_MUL', '*', 1.0, 3], ['KP_MIN', '-', 1.0, 3]
    ]
  },
  {
    y: 2.06,
    h: 0.98,
    keys: [
      ['TAB', 'Tab', 1.5, 0], ['Q', 'Q', 1.0, 0], ['W', 'W', 1.0, 0], ['E', 'E', 1.0, 0],
      ['R', 'R', 1.0, 1], ['T', 'T', 1.0, 1], ['Y', 'Y', 1.0, 1], ['U', 'U', 1.0, 1], ['I', 'I', 1.0, 1],
      ['O', 'O', 1.0, 2], ['P', 'P', 1.0, 2], ['LBRC', '[', 1.0, 2], ['RBRC', ']', 1.0, 2], ['BSLS', '\\', 1.5, 2],
      ['KP_7', '7', 1.0, 3, 0.2], ['KP_8', '8', 1.0, 3], ['KP_9', '9', 1.0, 3], ['KP_PLUS', '+', 1.0, 3, 0, 2.02]
    ]
  },
  {
    y: 3.1,
    h: 0.98,
    keys: [
      ['CAPS', 'Caps', 1.75, 0], ['A', 'A', 1.0, 0], ['S', 'S', 1.0, 0], ['D', 'D', 1.0, 0], ['F', 'F', 1.0, 0],
      ['G', 'G', 1.0, 1], ['H', 'H', 1.0, 1], ['J', 'J', 1.0, 1], ['K', 'K', 1.0, 1], ['L', 'L', 1.0, 1],
      ['SCLN', ';', 1.0, 2], ['QUOT', "'", 1.0, 2], ['ENTER', 'Enter', 2.25, 2],
      ['KP_4', '4', 1.0, 3, 0.2], ['KP_5', '5', 1.0, 3], ['KP_6', '6', 1.0, 3]
    ]
  },
  {
    y: 4.14,
    h: 0.98,
    keys: [
      ['LSHIFT', 'Shift', 2.25, 0], ['Z', 'Z', 1.0, 0], ['X', 'X', 1.0, 0], ['C', 'C', 1.0, 0],
      ['V', 'V', 1.0, 1], ['B', 'B', 1.0, 1], ['N', 'N', 1.0, 1], ['M', 'M', 1.0, 1], ['COMM', '<', 1.0, 1],
      ['DOT', '>', 1.0, 2], ['SLSH', '?', 1.0, 2], ['RSHIFT', 'Shift', 1.75, 2],
      ['UP', '↑', 1.0, 2, 0.05, 0.95, 0.22],
      ['KP_1', '1', 1.0, 3, 0.2], ['KP_2', '2', 1.0, 3], ['KP_3', '3', 1.0, 3], ['KP_ENTER', 'Ent', 1.0, 3, 0, 2.02]
    ]
  },
  {
    y: 5.18,
    h: 0.98,
    keys: [
      ['LCTRL', 'Ctrl', 1.25, 0], ['FN', 'Fn', 1.0, 0], ['LWIN', 'Win', 1.0, 0], ['LALT', 'Alt', 1.25, 0],
      ['SPACE', 'Space', 5.5, 1], ['RALT', 'Alt', 1.0, 1],
      ['RCTRL', 'App', 1.0, 2],
      ['LEFT', '←', 1.0, 2, 0.0, 0.95, 0.22],
      ['DOWN', '↓', 1.0, 2, 0.0, 0.95, 0.22],
      ['RIGHT', '→', 1.0, 2, 0.0, 0.95, 0.22],
      ['KP_0', '0', 2.0, 3, 0.2], ['KP_DOT', '.', 1.0, 3]
    ]
  }
];

function buildLoqNodes() {
  const nodes = [];
  let maxW = 0;
  let maxH = 0;

  LOQ_ROWS.forEach((rowDef, rowIdx) => {
    let x = 0;
    rowDef.keys.forEach((entry, colIdx) => {
      const [id, label, w, zoneIdx, gap = 0, customH = null, yOffset = 0] = entry;
      x += gap;
      const h = customH ?? rowDef.h;
      const y = rowDef.y + yOffset;
      nodes.push({
        id,
        label,
        role: `zone-${zoneIdx + 1}`,
        row: rowIdx,
        col: colIdx,
        ledIndex: zoneIdx,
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

const built = buildLoqNodes();

export const LAYOUT_LAPTOP_4ZONE = normalizeLayout({
  id: 'laptop-4zone',
  name: 'Lenovo LOQ / Legion (4-Zone RGB)',
  kind: 'keyboard',
  bounds: { width: built.width, height: built.height },
  nodes: built.nodes
});
