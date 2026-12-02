// SPDX-License-Identifier: GPL-2.0-only

import { normalizeLayout } from './schema.js';
import { buildLenovoLaptopNodes } from './laptop-4zone.js?v=4';

const built = buildLenovoLaptopNodes({ perZone: false });

export const LAYOUT_LAPTOP_PERKEY = normalizeLayout({
  id: 'laptop-perkey',
  name: 'Lenovo Legion Per-Key (101-key)',
  kind: 'keyboard',
  bounds: { width: built.width, height: built.height },
  chassis: {
    keyStyle: 'outline',
    modeKind: 'perkey'
  },
  nodes: built.nodes
});
