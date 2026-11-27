// SPDX-License-Identifier: GPL-2.0-only

import { normalizeLayout } from './schema.js';

export const LAYOUT_MOUSE_8ZONE = normalizeLayout({
  id: 'mouse-8zone',
  name: 'Gaming Mouse (8-zone)',
  kind: 'mouse',
  bounds: { width: 100, height: 165, unit: 'px' },
  chassis: {
    outlinePath: 'M50,6 C76,6 91,26 90,68 L87,122 C85,148 70,160 50,160 C30,160 15,148 13,122 L10,68 C9,26 24,6 50,6 Z',
    dividerPaths: ['M50,6 L50,58', 'M12,60 Q50,64 88,60']
  },
  nodes: [
    { id: 'WHEEL', label: 'Wheel', role: 'wheel', row: 0, col: 1, ledIndex: 0, shape: 'pill', x: 44, y: 18, w: 12, h: 24, r: 6 },
    { id: 'DPI', label: 'DPI', role: 'dpi', row: 1, col: 1, ledIndex: 1, shape: 'circle', cx: 50, cy: 50, r: 5, x: 45, y: 45, w: 10, h: 10 },
    { id: 'LOGO', label: 'Logo', role: 'logo', row: 2, col: 1, ledIndex: 2, shape: 'polygon', points: [[40, 94], [60, 94], [55, 114], [45, 114]], x: 40, y: 94, w: 20, h: 20 },
    { id: 'UG_L1', label: 'L1', role: 'underglow', row: 1, col: 0, ledIndex: 3, shape: 'path', d: 'M12,72 L18,72 L17,102 L11,102 Z', x: 11, y: 72, w: 7, h: 30 },
    { id: 'UG_L2', label: 'L2', role: 'underglow', row: 2, col: 0, ledIndex: 4, shape: 'path', d: 'M12,106 L18,106 L21,132 L15,134 Z', x: 12, y: 106, w: 9, h: 28 },
    { id: 'UG_R1', label: 'R1', role: 'underglow', row: 1, col: 2, ledIndex: 5, shape: 'path', d: 'M82,72 L88,72 L89,102 L83,102 Z', x: 82, y: 72, w: 7, h: 30 },
    { id: 'UG_R2', label: 'R2', role: 'underglow', row: 2, col: 2, ledIndex: 6, shape: 'path', d: 'M82,106 L88,106 L85,134 L79,132 Z', x: 79, y: 106, w: 9, h: 28 },
    { id: 'UG_REAR', label: 'Rear', role: 'underglow', row: 3, col: 1, ledIndex: 7, shape: 'path', d: 'M24,142 Q50,156 76,142 L73,149 Q50,162 27,149 Z', x: 24, y: 142, w: 52, h: 15 }
  ]
});
