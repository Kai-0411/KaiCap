// SPDX-License-Identifier: GPL-2.0-only

import { normalizeLayout, buildKeyboardRows } from './schema.js';

// Canonical ANSI 65% layout (68 keys: 60% + dedicated Arrow keys + Ins, Del, PgUp, PgDn cluster).
const ROWS_65 = [
  [
    ['ESC', 'Esc', 1, 'mod', 0], ['1', '1', 1, 'num', 1], ['2', '2', 1, 'num', 2],
    ['3', '3', 1, 'num', 3], ['4', '4', 1, 'num', 4], ['5', '5', 1, 'num', 5],
    ['6', '6', 1, 'num', 6], ['7', '7', 1, 'num', 7], ['8', '8', 1, 'num', 8],
    ['9', '9', 1, 'num', 9], ['0', '0', 1, 'num', 10], ['MINUS', '-', 1, 'num', 11],
    ['EQUAL', '=', 1, 'num', 12], ['BSPC', 'Bksp', 2, 'mod', 13], ['INS', 'Ins', 1, 'mod', 14]
  ],
  [
    ['TAB', 'Tab', 1.5, 'mod', 15], ['Q', 'Q', 1, 'alpha', 16], ['W', 'W', 1, 'alpha', 17],
    ['E', 'E', 1, 'alpha', 18], ['R', 'R', 1, 'alpha', 19], ['T', 'T', 1, 'alpha', 20],
    ['Y', 'Y', 1, 'alpha', 21], ['U', 'U', 1, 'alpha', 22], ['I', 'I', 1, 'alpha', 23],
    ['O', 'O', 1, 'alpha', 24], ['P', 'P', 1, 'alpha', 25], ['LBRC', '[', 1, 'alpha', 26],
    ['RBRC', ']', 1, 'alpha', 27], ['BSLS', '\\', 1.5, 'mod', 28], ['DEL', 'Del', 1, 'mod', 29]
  ],
  [
    ['CAPS', 'Caps', 1.75, 'mod', 30], ['A', 'A', 1, 'alpha', 31], ['S', 'S', 1, 'alpha', 32],
    ['D', 'D', 1, 'alpha', 33], ['F', 'F', 1, 'alpha', 34], ['G', 'G', 1, 'alpha', 35],
    ['H', 'H', 1, 'alpha', 36], ['J', 'J', 1, 'alpha', 37], ['K', 'K', 1, 'alpha', 38],
    ['L', 'L', 1, 'alpha', 39], ['SCLN', ';', 1, 'alpha', 40], ['QUOT', "'", 1, 'alpha', 41],
    ['ENTER', 'Enter', 2.25, 'mod', 42], ['PGUP', 'PgUp', 1, 'mod', 43]
  ],
  [
    ['LSHIFT', 'Shift', 2.25, 'mod', 44], ['Z', 'Z', 1, 'alpha', 45], ['X', 'X', 1, 'alpha', 46],
    ['C', 'C', 1, 'alpha', 47], ['V', 'V', 1, 'alpha', 48], ['B', 'B', 1, 'alpha', 49],
    ['N', 'N', 1, 'alpha', 50], ['M', 'M', 1, 'alpha', 51], ['COMM', '<', 1, 'alpha', 52],
    ['DOT', '>', 1, 'alpha', 53], ['SLSH', '?', 1, 'alpha', 54], ['RSHIFT', 'Shift', 1.75, 'mod', 55],
    ['UP', '↑', 1, 'mod', 56], ['PGDN', 'PgDn', 1, 'mod', 57]
  ],
  [
    ['LCTRL', 'Ctrl', 1.25, 'mod', 58], ['LWIN', 'Win', 1.25, 'mod', 59], ['LALT', 'Alt', 1.25, 'mod', 60],
    ['SPACE', 'Space', 6.25, 'space', 61], ['RALT', 'Alt', 1, 'mod', 62], ['FN', 'Fn', 1, 'mod', 63],
    ['LEFT', '←', 1, 'mod', 64], ['DOWN', '↓', 1, 'mod', 65], ['RIGHT', '→', 1, 'mod', 66]
  ]
];

export const LAYOUT_65_ANSI = normalizeLayout({
  id: 'ansi-65',
  name: '65% Compact (68-key)',
  kind: 'keyboard',
  bounds: { width: 16, height: 5, unit: 'u' },
  totalLedSlots: 68,
  nodes: buildKeyboardRows(ROWS_65)
});
