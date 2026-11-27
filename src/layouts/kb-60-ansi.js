// SPDX-License-Identifier: GPL-2.0-only

import { normalizeLayout, buildKeyboardRows } from './schema.js';

// Canonical ANSI 60% layout (61 keys). Default indices align with MK1300 V2 matrix slots (21..118).
const ROWS_60 = [
  [
    ['ESC', 'Esc', 1, 'mod', 21], ['1', '1', 1, 'num', 22], ['2', '2', 1, 'num', 23],
    ['3', '3', 1, 'num', 24], ['4', '4', 1, 'num', 25], ['5', '5', 1, 'num', 26],
    ['6', '6', 1, 'num', 27], ['7', '7', 1, 'num', 28], ['8', '8', 1, 'num', 29],
    ['9', '9', 1, 'num', 30], ['0', '0', 1, 'num', 31], ['MINUS', '-', 1, 'num', 32],
    ['EQUAL', '=', 1, 'num', 33], ['BSPC', 'Bksp', 2, 'mod', 34]
  ],
  [
    ['TAB', 'Tab', 1.5, 'mod', 42], ['Q', 'Q', 1, 'alpha', 43], ['W', 'W', 1, 'alpha', 44],
    ['E', 'E', 1, 'alpha', 45], ['R', 'R', 1, 'alpha', 46], ['T', 'T', 1, 'alpha', 47],
    ['Y', 'Y', 1, 'alpha', 48], ['U', 'U', 1, 'alpha', 49], ['I', 'I', 1, 'alpha', 50],
    ['O', 'O', 1, 'alpha', 51], ['P', 'P', 1, 'alpha', 52], ['LBRC', '[', 1, 'alpha', 53],
    ['RBRC', ']', 1, 'alpha', 54], ['BSLS', '\\', 1.5, 'mod', 55]
  ],
  [
    ['CAPS', 'Caps', 1.75, 'mod', 63], ['A', 'A', 1, 'alpha', 64], ['S', 'S', 1, 'alpha', 65],
    ['D', 'D', 1, 'alpha', 66], ['F', 'F', 1, 'alpha', 67], ['G', 'G', 1, 'alpha', 68],
    ['H', 'H', 1, 'alpha', 69], ['J', 'J', 1, 'alpha', 70], ['K', 'K', 1, 'alpha', 71],
    ['L', 'L', 1, 'alpha', 72], ['SCLN', ';', 1, 'alpha', 73], ['QUOT', "'", 1, 'alpha', 74],
    ['ENTER', 'Enter', 2.25, 'mod', 76]
  ],
  [
    ['LSHIFT', 'Shift', 2.25, 'mod', 84], ['Z', 'Z', 1, 'alpha', 86], ['X', 'X', 1, 'alpha', 87],
    ['C', 'C', 1, 'alpha', 88], ['V', 'V', 1, 'alpha', 89], ['B', 'B', 1, 'alpha', 90],
    ['N', 'N', 1, 'alpha', 91], ['M', 'M', 1, 'alpha', 92], ['COMM', '<', 1, 'alpha', 93],
    ['DOT', '>', 1, 'alpha', 94], ['SLSH', '?', 1, 'alpha', 95], ['RSHIFT', 'Shift', 2.75, 'mod', 97]
  ],
  [
    ['LCTRL', 'Ctrl', 1.25, 'mod', 105], ['LWIN', 'Win', 1.25, 'mod', 106], ['LALT', 'Alt', 1.25, 'mod', 107],
    ['SPACE', 'Space', 6.25, 'space', 111], ['RALT', 'Alt', 1.25, 'mod', 115], ['MENU', 'Menu', 1.25, 'mod', 116],
    ['RCTRL', 'Ctrl', 1.25, 'mod', 117], ['FN', 'Fn', 1.25, 'mod', 118]
  ]
];

export const LAYOUT_60_ANSI = normalizeLayout({
  id: 'ansi-60',
  name: '60% Compact (61-key)',
  kind: 'keyboard',
  bounds: { width: 15, height: 5, unit: 'u' },
  totalLedSlots: 119,
  nodes: buildKeyboardRows(ROWS_60)
});
