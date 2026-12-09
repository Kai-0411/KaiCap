// SPDX-License-Identifier: GPL-2.0-only

import { normalizeLayout, buildKeyboardRows } from './schema.js';

// 96% / 1800 Compact ANSI layout (98 keys: full numpad + F-row + arrows packed tightly into 19u width).
const ROWS_96 = [
  [
    ['ESC', 'Esc', 1, 'mod'], ['F1', 'F1', 1, 'fn'], ['F2', 'F2', 1, 'fn'], ['F3', 'F3', 1, 'fn'],
    ['F4', 'F4', 1, 'fn'], ['F5', 'F5', 1, 'fn'], ['F6', 'F6', 1, 'fn'], ['F7', 'F7', 1, 'fn'],
    ['F8', 'F8', 1, 'fn'], ['F9', 'F9', 1, 'fn'], ['F10', 'F10', 1, 'fn'], ['F11', 'F11', 1, 'fn'],
    ['F12', 'F12', 1, 'fn'], ['DEL', 'Del', 1, 'nav'], ['HOME', 'Home', 1, 'nav'], ['END', 'End', 1, 'nav'],
    ['PGUP', 'PgUp', 1, 'nav'], ['PGDN', 'PgDn', 1, 'nav']
  ],
  [
    ['GRV', '`', 1, 'mod'], ['1', '1', 1, 'num'], ['2', '2', 1, 'num'], ['3', '3', 1, 'num'],
    ['4', '4', 1, 'num'], ['5', '5', 1, 'num'], ['6', '6', 1, 'num'], ['7', '7', 1, 'num'],
    ['8', '8', 1, 'num'], ['9', '9', 1, 'num'], ['0', '0', 1, 'num'], ['MINUS', '-', 1, 'num'],
    ['EQUAL', '=', 1, 'num'], ['BSPC', 'Bksp', 2, 'mod'],
    ['NMLK', 'Num', 1, 'num'], ['KP_SLSH', '/', 1, 'num'], ['KP_AST', '*', 1, 'num'], ['KP_MIN', '-', 1, 'num']
  ],
  [
    ['TAB', 'Tab', 1.5, 'mod'], ['Q', 'Q', 1, 'alpha'], ['W', 'W', 1, 'alpha'], ['E', 'E', 1, 'alpha'],
    ['R', 'R', 1, 'alpha'], ['T', 'T', 1, 'alpha'], ['Y', 'Y', 1, 'alpha'], ['U', 'U', 1, 'alpha'],
    ['I', 'I', 1, 'alpha'], ['O', 'O', 1, 'alpha'], ['P', 'P', 1, 'alpha'], ['LBRC', '[', 1, 'alpha'],
    ['RBRC', ']', 1, 'alpha'], ['BSLS', '\\', 1.5, 'mod'],
    ['KP_7', '7', 1, 'num'], ['KP_8', '8', 1, 'num'], ['KP_9', '9', 1, 'num'], ['KP_PLS', '+', 1, 'num', undefined, 0, 2]
  ],
  [
    ['CAPS', 'Caps', 1.75, 'mod'], ['A', 'A', 1, 'alpha'], ['S', 'S', 1, 'alpha'], ['D', 'D', 1, 'alpha'],
    ['F', 'F', 1, 'alpha'], ['G', 'G', 1, 'alpha'], ['H', 'H', 1, 'alpha'], ['J', 'J', 1, 'alpha'],
    ['K', 'K', 1, 'alpha'], ['L', 'L', 1, 'alpha'], ['SCLN', ';', 1, 'alpha'], ['QUOT', "'", 1, 'alpha'],
    ['ENTER', 'Enter', 2.25, 'mod'],
    ['KP_4', '4', 1, 'num'], ['KP_5', '5', 1, 'num'], ['KP_6', '6', 1, 'num']
  ],
  [
    ['LSHIFT', 'Shift', 2.25, 'mod'], ['Z', 'Z', 1, 'alpha'], ['X', 'X', 1, 'alpha'], ['C', 'C', 1, 'alpha'],
    ['V', 'V', 1, 'alpha'], ['B', 'B', 1, 'alpha'], ['N', 'N', 1, 'alpha'], ['M', 'M', 1, 'alpha'],
    ['COMM', '<', 1, 'alpha'], ['DOT', '>', 1, 'alpha'], ['SLSH', '?', 1, 'alpha'], ['RSHIFT', 'Shift', 1.75, 'mod'],
    ['UP', '↑', 1, 'nav'],
    ['KP_1', '1', 1, 'num'], ['KP_2', '2', 1, 'num'], ['KP_3', '3', 1, 'num'], ['KP_ENT', 'Ent', 1, 'num', undefined, 0, 2]
  ],
  [
    ['LCTRL', 'Ctrl', 1.25, 'mod'], ['LWIN', 'Win', 1.25, 'mod'], ['LALT', 'Alt', 1.25, 'mod'],
    ['SPACE', 'Space', 6.25, 'space'], ['RALT', 'Alt', 1, 'mod'], ['FN', 'Fn', 1, 'mod'],
    ['RCTRL', 'Ctrl', 1, 'mod'], ['LEFT', '←', 1, 'nav'], ['DOWN', '↓', 1, 'nav'], ['RIGHT', '→', 1, 'nav'],
    ['KP_0', '0', 1, 'num'], ['KP_DOT', '.', 1, 'num']
  ]
];

export const LAYOUT_96_COMPACT = normalizeLayout({
  id: 'ansi-96',
  name: '96% / 1800 Compact (98-key)',
  kind: 'keyboard',
  bounds: { width: 19, height: 6.25, unit: 'u' },
  nodes: buildKeyboardRows(ROWS_96, { rowYs: [0, 1.25, 2.25, 3.25, 4.25, 5.25] })
});
