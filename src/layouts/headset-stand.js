// SPDX-License-Identifier: GPL-2.0-only

import { normalizeLayout } from './schema.js';

/**
 * Clean industrial Gaming Headset resting on an illuminated Aluminum Stand (10 non-overlapping RGB zones).
 */
export const LAYOUT_HEADSET_STAND = normalizeLayout({
  id: 'headset-stand',
  name: 'Headset & Stand (10-zone)',
  kind: 'headset',
  bounds: { width: 170, height: 196, unit: 'px' },
  chassis: {
    outlinePath:
      'M40,72 C40,26 60,12 85,12 C110,12 130,26 130,72 L120,72 C120,33 104,22 85,22 C66,22 50,33 50,72 Z ' +
      'M26,75 C18,86 18,116 26,127 L44,127 C49,117 49,85 44,75 Z ' +
      'M144,75 C152,86 152,116 144,127 L126,127 C121,117 121,85 126,75 Z ' +
      'M67,29 Q85,25 103,29 L101,34 Q85,31 69,34 Z ' +
      'M81,33 H89 V162 H81 Z ' +
      'M34,162 H136 L142,180 H28 Z',
    dividerPaths: [
      'M43,78 C52,87 52,115 43,124',
      'M127,78 C118,87 118,115 127,124',
      'M44,68 L44,75',
      'M126,68 L126,75',
      'M31,126 Q35,146 61,149',
      'M31,173 H139'
    ]
  },
  nodes: [
    {
      id: 'BAND_L',
      label: 'Band L',
      hideLabel: true,
      role: 'headband',
      row: 0,
      col: 0,
      ledIndex: 0,
      shape: 'path',
      d: 'M53,19 Q67,13 83,13 L83,16.5 Q68,16.5 55,21.5 Z',
      x: 53,
      y: 13,
      w: 30,
      h: 9
    },
    {
      id: 'BAND_R',
      label: 'Band R',
      hideLabel: true,
      role: 'headband',
      row: 0,
      col: 1,
      ledIndex: 1,
      shape: 'path',
      d: 'M87,13 Q103,13 117,19 L115,21.5 Q102,16.5 87,16.5 Z',
      x: 87,
      y: 13,
      w: 30,
      h: 9
    },
    {
      id: 'EAR_L_ARC',
      label: 'Rim L',
      hideLabel: true,
      role: 'earcup',
      row: 1,
      col: 0,
      ledIndex: 2,
      shape: 'path',
      d: 'M24.5,79 C19,90 19,112 24.5,123 L28,121 C23.5,111 23.5,91 28,81 Z',
      x: 19,
      y: 79,
      w: 9,
      h: 44
    },
    {
      id: 'EAR_L_LOGO',
      label: 'L',
      role: 'logo',
      row: 1,
      col: 1,
      ledIndex: 3,
      shape: 'pill',
      x: 32,
      y: 92,
      w: 11,
      h: 18,
      r: 4
    },
    {
      id: 'EAR_R_ARC',
      label: 'Rim R',
      hideLabel: true,
      role: 'earcup',
      row: 1,
      col: 3,
      ledIndex: 4,
      shape: 'path',
      d: 'M145.5,79 C151,90 151,112 145.5,123 L142,121 C146.5,111 146.5,91 142,81 Z',
      x: 142,
      y: 79,
      w: 9,
      h: 44
    },
    {
      id: 'EAR_R_LOGO',
      label: 'R',
      role: 'logo',
      row: 1,
      col: 2,
      ledIndex: 5,
      shape: 'pill',
      x: 127,
      y: 92,
      w: 11,
      h: 18,
      r: 4
    },
    {
      id: 'MIC_TIP',
      label: 'Mic',
      hideLabel: true,
      role: 'mic',
      row: 2,
      col: 0,
      ledIndex: 6,
      shape: 'pill',
      x: 59,
      y: 146.5,
      w: 10,
      h: 5,
      r: 2.5
    },
    {
      id: 'BASE_L',
      label: 'Base L',
      hideLabel: true,
      role: 'base',
      row: 3,
      col: 0,
      ledIndex: 7,
      shape: 'rect',
      x: 30,
      y: 175,
      w: 36,
      h: 4.5,
      r: 1.5
    },
    {
      id: 'BASE_C',
      label: 'Base C',
      hideLabel: true,
      role: 'base',
      row: 3,
      col: 1,
      ledIndex: 8,
      shape: 'rect',
      x: 67,
      y: 175,
      w: 36,
      h: 4.5,
      r: 1.5
    },
    {
      id: 'BASE_R',
      label: 'Base R',
      hideLabel: true,
      role: 'base',
      row: 3,
      col: 2,
      ledIndex: 9,
      shape: 'rect',
      x: 104,
      y: 175,
      w: 36,
      h: 4.5,
      r: 1.5
    }
  ]
});
