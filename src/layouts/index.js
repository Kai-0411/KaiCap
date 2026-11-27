// SPDX-License-Identifier: GPL-2.0-only

import { LAYOUT_60_ANSI } from './kb-60-ansi.js';
import { LAYOUT_75_COMPACT } from './kb-75-compact.js';
import { LAYOUT_TKL_87 } from './kb-tkl-87.js';
import { LAYOUT_FULL_104 } from './kb-full-104.js';
import { LAYOUT_MOUSE_8ZONE } from './mouse-8zone.js';

export const LAYOUTS = Object.freeze([
  LAYOUT_60_ANSI,
  LAYOUT_75_COMPACT,
  LAYOUT_TKL_87,
  LAYOUT_FULL_104,
  LAYOUT_MOUSE_8ZONE
]);

const LAYOUT_BY_ID = new Map(LAYOUTS.map(l => [l.id, l]));

export function getLayout(id) {
  return LAYOUT_BY_ID.get(id) || LAYOUT_60_ANSI;
}

export {
  LAYOUT_60_ANSI,
  LAYOUT_75_COMPACT,
  LAYOUT_TKL_87,
  LAYOUT_FULL_104,
  LAYOUT_MOUSE_8ZONE
};
