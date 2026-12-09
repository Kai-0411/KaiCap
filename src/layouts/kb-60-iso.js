// SPDX-License-Identifier: GPL-2.0-only

import { normalizeLayout, buildKeyboardRows } from './schema.js';

// ISO 60% UK/EU layout (62 keys: short Left Shift + extra NUBS key + vertical ISO Enter).
const ROWS_60_ISO = [
  [
    ['ESC', 'Esc', 1, 'mod'], ['1', '1', 1, 'num'], ['2', '2', 1, 'num'], ['3', '3', 1, 'num'],
    ['4', '4', 1, 'num'], ['5', '5', 1, 'num'], ['6', '6', 1, 'num'], ['7', '7', 1, 'num'],
    ['8', '8', 1, 'num'], ['9', '9', 1, 'num'], ['0', '0', 1, 'num'], ['MINUS', '-', 1, 'num'],
    ['EQUAL', '=', 1, 'num'], ['BSPC', 'Bksp', 2, 'mod']
  ],
  [
    ['TAB', 'Tab', 1.5, 'mod'], ['Q', 'Q', 1, 'alpha'], ['W', 'W', 1, 'alpha'], ['E', 'E', 1, 'alpha'],
    ['R', 'R', 1, 'alpha'], ['T', 'T', 1, 'alpha'], ['Y', 'Y', 1, 'alpha'], ['U', 'U', 1, 'alpha'],
    ['I', 'I', 1, 'alpha'], ['O', 'O', 1, 'alpha'], ['P', 'P', 1, 'alpha'], ['LBRC', '[', 1, 'alpha'],
    ['RBRC', ']', 1, 'alpha'], ['ENTER', 'Enter', 1.5, 'mod', undefined, 0, 2]
  ],
  [
    ['CAPS', 'Caps', 1.75, 'mod'], ['A', 'A', 1, 'alpha'], ['S', 'S', 1, 'alpha'], ['D', 'D', 1, 'alpha'],
    ['F', 'F', 1, 'alpha'], ['G', 'G', 1, 'alpha'], ['H', 'H', 1, 'alpha'], ['J', 'J', 1, 'alpha'],
    ['K', 'K', 1, 'alpha'], ['L', 'L', 1, 'alpha'], ['SCLN', ';', 1, 'alpha'], ['QUOT', "'", 1, 'alpha'],
    ['NUHS', '#', 1, 'alpha']
  ],
  [
    ['LSHIFT', 'Shift', 1.25, 'mod'], ['NUBS', '\\', 1, 'alpha'], ['Z', 'Z', 1, 'alpha'], ['X', 'X', 1, 'alpha'],
    ['C', 'C', 1, 'alpha'], ['V', 'V', 1, 'alpha'], ['B', 'B', 1, 'alpha'], ['N', 'N', 1, 'alpha'],
    ['M', 'M', 1, 'alpha'], ['COMM', '<', 1, 'alpha'], ['DOT', '>', 1, 'alpha'], ['SLSH', '?', 1, 'alpha'],
    ['RSHIFT', 'Shift', 2.75, 'mod']
  ],
  [
    ['LCTRL', 'Ctrl', 1.25, 'mod'], ['LWIN', 'Win', 1.25, 'mod'], ['LALT', 'Alt', 1.25, 'mod'],
    ['SPACE', 'Space', 6.25, 'space'], ['RALT', 'AltGr', 1.25, 'mod'], ['MENU', 'Menu', 1.25, 'mod'],
    ['RCTRL', 'Ctrl', 1.25, 'mod'], ['FN', 'Fn', 1.25, 'mod']
  ]
];

export const LAYOUT_60_ISO = normalizeLayout({
  id: 'iso-60',
  name: '60% ISO UK/EU (62-key)',
  kind: 'keyboard',
  bounds: { width: 15, height: 5, unit: 'u' },
  nodes: buildKeyboardRows(ROWS_60_ISO)
});
