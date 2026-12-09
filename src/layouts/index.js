// SPDX-License-Identifier: GPL-2.0-only

import { LAYOUT_60_ANSI } from './kb-60-ansi.js';
import { LAYOUT_60_ISO } from './kb-60-iso.js';
import { LAYOUT_65_ANSI } from './kb-65-ansi.js';
import { LAYOUT_75_COMPACT } from './kb-75-compact.js';
import { LAYOUT_TKL_87 } from './kb-tkl-87.js';
import { LAYOUT_96_COMPACT } from './kb-96-compact.js';
import { LAYOUT_FULL_104 } from './kb-full-104.js';
import { LAYOUT_40_ANSI } from './kb-40-ansi.js';
import { LAYOUT_ALICE_68 } from './kb-alice.js';
import { LAYOUT_MOUSE_8ZONE } from './mouse-8zone.js';
import { LAYOUT_LEDSTRIP, LAYOUT_LEDSTRIP_24, createLedStripLayout } from './ledstrip.js';
import { LAYOUT_MOUSEPAD, LAYOUT_MOUSEPAD_16ZONE, createMousepadLayout } from './mousepad.js';
import { LAYOUT_HEADSET_STAND } from './headset-stand.js';
import { LAYOUT_LAPTOP_4ZONE } from './laptop-4zone.js?v=5';
import { LAYOUT_LAPTOP_PERKEY } from './laptop-perkey.js';

export const LAYOUTS = Object.freeze([
  LAYOUT_60_ANSI,
  LAYOUT_60_ISO,
  LAYOUT_65_ANSI,
  LAYOUT_75_COMPACT,
  LAYOUT_TKL_87,
  LAYOUT_96_COMPACT,
  LAYOUT_FULL_104,
  LAYOUT_40_ANSI,
  LAYOUT_ALICE_68,
  LAYOUT_LAPTOP_4ZONE,
  LAYOUT_LAPTOP_PERKEY,
  LAYOUT_MOUSE_8ZONE,
  LAYOUT_LEDSTRIP,
  LAYOUT_MOUSEPAD,
  LAYOUT_HEADSET_STAND
]);

const LAYOUT_BY_ID = new Map(LAYOUTS.map(l => [l.id, l]));

export function getLayout(id, { zoneCount = null } = {}) {
  if ((id === 'ledstrip' || id === 'ledstrip-24') && zoneCount != null) {
    return createLedStripLayout(zoneCount, id);
  }
  if ((id === 'mousepad' || id === 'mousepad-16zone') && zoneCount != null) {
    return createMousepadLayout(zoneCount, id);
  }
  if (id === 'ledstrip-24') return LAYOUT_LEDSTRIP_24;
  if (id === 'mousepad-16zone') return LAYOUT_MOUSEPAD_16ZONE;
  return LAYOUT_BY_ID.get(id) || LAYOUT_60_ANSI;
}

export {
  LAYOUT_60_ANSI,
  LAYOUT_60_ISO,
  LAYOUT_65_ANSI,
  LAYOUT_75_COMPACT,
  LAYOUT_TKL_87,
  LAYOUT_96_COMPACT,
  LAYOUT_FULL_104,
  LAYOUT_40_ANSI,
  LAYOUT_ALICE_68,
  LAYOUT_MOUSE_8ZONE,
  LAYOUT_LEDSTRIP,
  LAYOUT_LEDSTRIP_24,
  LAYOUT_MOUSEPAD,
  LAYOUT_MOUSEPAD_16ZONE,
  LAYOUT_HEADSET_STAND,
  LAYOUT_LAPTOP_4ZONE,
  LAYOUT_LAPTOP_PERKEY,
  createLedStripLayout,
  createMousepadLayout
};
