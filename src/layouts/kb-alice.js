// SPDX-License-Identifier: GPL-2.0-only

import { normalizeLayout, buildKeyboardRows } from './schema.js';

// Alice / Arisu Ergonomic Split layout (68 keys: split center gap + split spacebar + arrow cluster).
const ROWS_ALICE = [
  [
    ['ESC', 'Esc', 1, 'mod'], ['1', '1', 1, 'num'], ['2', '2', 1, 'num'], ['3', '3', 1, 'num'],
    ['4', '4', 1, 'num'], ['5', '5', 1, 'num'], ['6', '6', 1, 'num'],
    ['7', '7', 1, 'num', undefined, 0.75], ['8', '8', 1, 'num'], ['9', '9', 1, 'num'], ['0', '0', 1, 'num'],
    ['MINUS', '-', 1, 'num'], ['EQUAL', '=', 1, 'num'], ['BSPC', 'Bksp', 2, 'mod'], ['DEL', 'Del', 1, 'nav']
  ],
  [
    ['TAB', 'Tab', 1.5, 'mod'], ['Q', 'Q', 1, 'alpha'], ['W', 'W', 1, 'alpha'], ['E', 'E', 1, 'alpha'],
    ['R', 'R', 1, 'alpha'], ['T', 'T', 1, 'alpha'],
    ['Y', 'Y', 1, 'alpha', undefined, 1.25], ['U', 'U', 1, 'alpha'], ['I', 'I', 1, 'alpha'], ['O', 'O', 1, 'alpha'],
    ['P', 'P', 1, 'alpha'], ['LBRC', '[', 1, 'alpha'], ['RBRC', ']', 1, 'alpha'], ['BSLS', '\\', 1.5, 'mod'],
    ['PGUP', 'PgUp', 1, 'nav']
  ],
  [
    ['CAPS', 'Caps', 1.75, 'mod'], ['A', 'A', 1, 'alpha'], ['S', 'S', 1, 'alpha'], ['D', 'D', 1, 'alpha'],
    ['F', 'F', 1, 'alpha'], ['G', 'G', 1, 'alpha'],
    ['H', 'H', 1, 'alpha', undefined, 1], ['J', 'J', 1, 'alpha'], ['K', 'K', 1, 'alpha'], ['L', 'L', 1, 'alpha'],
    ['SCLN', ';', 1, 'alpha'], ['QUOT', "'", 1, 'alpha'], ['ENTER', 'Enter', 2.25, 'mod'],
    ['PGDN', 'PgDn', 1, 'nav']
  ],
  [
    ['LSHIFT', 'Shift', 2.25, 'mod'], ['Z', 'Z', 1, 'alpha'], ['X', 'X', 1, 'alpha'], ['C', 'C', 1, 'alpha'],
    ['V', 'V', 1, 'alpha'], ['B_L', 'B', 1, 'alpha'],
    ['B_R', 'B', 1, 'alpha', undefined, 0.75], ['N', 'N', 1, 'alpha'], ['M', 'M', 1, 'alpha'],
    ['COMM', '<', 1, 'alpha'], ['DOT', '>', 1, 'alpha'], ['SLSH', '?', 1, 'alpha'], ['RSHIFT', 'Shift', 1.75, 'mod'],
    ['UP', '↑', 1, 'nav']
  ],
  [
    ['LCTRL', 'Ctrl', 1.25, 'mod'], ['LALT', 'Alt', 1.25, 'mod'], ['SPACE_L', 'Space', 2.25, 'space', undefined, 0.5],
    ['FN', 'Fn', 1, 'mod'], ['SPACE_R', 'Space', 2.75, 'space', undefined, 1.25], ['RALT', 'Alt', 1.25, 'mod'],
    ['LEFT', '←', 1, 'nav', undefined, 2.5], ['DOWN', '↓', 1, 'nav'], ['RIGHT', '→', 1, 'nav']
  ]
];

export const LAYOUT_ALICE_68 = normalizeLayout({
  id: 'alice-68',
  name: 'Alice / Ergonomic Split (68-key)',
  kind: 'keyboard',
  bounds: { width: 16.75, height: 5, unit: 'u' },
  nodes: buildKeyboardRows(ROWS_ALICE)
});
