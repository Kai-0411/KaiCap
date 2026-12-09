// SPDX-License-Identifier: GPL-2.0-only

import { normalizeLayout, buildKeyboardRows } from './schema.js';

// 40% Ultra-Compact ANSI layout (44 keys: no number row, no F-row, split spacebar).
const ROWS_40 = [
  [
    ['TAB', 'Tab', 1.25, 'mod'], ['Q', 'Q', 1, 'alpha'], ['W', 'W', 1, 'alpha'], ['E', 'E', 1, 'alpha'],
    ['R', 'R', 1, 'alpha'], ['T', 'T', 1, 'alpha'], ['Y', 'Y', 1, 'alpha'], ['U', 'U', 1, 'alpha'],
    ['I', 'I', 1, 'alpha'], ['O', 'O', 1, 'alpha'], ['P', 'P', 1, 'alpha'], ['BSPC', 'Bksp', 1.75, 'mod']
  ],
  [
    ['CAPS', 'Caps', 1.5, 'mod'], ['A', 'A', 1, 'alpha'], ['S', 'S', 1, 'alpha'], ['D', 'D', 1, 'alpha'],
    ['F', 'F', 1, 'alpha'], ['G', 'G', 1, 'alpha'], ['H', 'H', 1, 'alpha'], ['J', 'J', 1, 'alpha'],
    ['K', 'K', 1, 'alpha'], ['L', 'L', 1, 'alpha'], ['SCLN', ';', 1, 'alpha'], ['ENTER', 'Enter', 1.5, 'mod']
  ],
  [
    ['LSHIFT', 'Shift', 1.75, 'mod'], ['Z', 'Z', 1, 'alpha'], ['X', 'X', 1, 'alpha'], ['C', 'C', 1, 'alpha'],
    ['V', 'V', 1, 'alpha'], ['B', 'B', 1, 'alpha'], ['N', 'N', 1, 'alpha'], ['M', 'M', 1, 'alpha'],
    ['COMM', '<', 1, 'alpha'], ['DOT', '>', 1, 'alpha'], ['SLSH', '?', 1, 'alpha'], ['RSHIFT', 'Shift', 1.25, 'mod']
  ],
  [
    ['LCTRL', 'Ctrl', 1.25, 'mod'], ['LWIN', 'Win', 1, 'mod'], ['LALT', 'Alt', 1.25, 'mod'],
    ['SPACE_L', 'Space', 2.25, 'space'], ['FN1', 'Lower', 1, 'mod'], ['FN2', 'Raise', 1, 'mod'],
    ['SPACE_R', 'Space', 2.25, 'space'], ['RALT', 'Alt', 1, 'mod'], ['FN3', 'Fn', 1, 'mod'], ['RCTRL', 'Ctrl', 1, 'mod']
  ]
];

export const LAYOUT_40_ANSI = normalizeLayout({
  id: 'ansi-40',
  name: '40% Ultra-Compact (44-key)',
  kind: 'keyboard',
  bounds: { width: 13, height: 4, unit: 'u' },
  nodes: buildKeyboardRows(ROWS_40)
});
