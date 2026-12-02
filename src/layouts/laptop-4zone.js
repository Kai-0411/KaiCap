// SPDX-License-Identifier: GPL-2.0-only

import { normalizeLayout } from './schema.js';

/**
 * 4-zone laptop keyboard layout (Lenovo LOQ / Legion ITE 4-zone RGB).
 */
export const LAYOUT_LAPTOP_4ZONE = normalizeLayout({
  id: 'laptop-4zone',
  name: 'Laptop 4-Zone RGB (Lenovo LOQ / Legion)',
  kind: 'keyboard',
  bounds: { width: 300, height: 100 },
  nodes: [
    {
      id: 'ZONE_1',
      label: 'Zone 1 (Left)',
      role: 'mod',
      row: 0,
      col: 0,
      ledIndex: 0,
      shape: 'rect',
      x: 4,
      y: 8,
      w: 70,
      h: 84,
      r: 4
    },
    {
      id: 'ZONE_2',
      label: 'Zone 2 (Center-Left)',
      role: 'alpha',
      row: 0,
      col: 1,
      ledIndex: 1,
      shape: 'rect',
      x: 78,
      y: 8,
      w: 70,
      h: 84,
      r: 4
    },
    {
      id: 'ZONE_3',
      label: 'Zone 3 (Center-Right)',
      role: 'alpha',
      row: 0,
      col: 2,
      ledIndex: 2,
      shape: 'rect',
      x: 152,
      y: 8,
      w: 70,
      h: 84,
      r: 4
    },
    {
      id: 'ZONE_4',
      label: 'Zone 4 (Right / Numpad)',
      role: 'numpad',
      row: 0,
      col: 3,
      ledIndex: 3,
      shape: 'rect',
      x: 226,
      y: 8,
      w: 70,
      h: 84,
      r: 4
    }
  ]
});
