// SPDX-License-Identifier: GPL-2.0-only

import { defineDriver } from './driver-interface.js';

/**
 * Offline virtual preview driver allowing anyone to test all keyboard and mouse layouts without hardware.
 */
export const VIRTUAL_DRIVER = defineDriver({
  id: 'virtual-preview',
  name: 'Virtual preview (no hardware)',
  category: 'keyboard',
  status: 'virtual',
  sourceNote: 'Built-in offline preview driver for all 8 keyboard and accessory layouts',
  layoutIds: ['ansi-60', 'iso-60', 'ansi-65', 'ansi-75', 'ansi-tkl-87', 'ansi-96', 'ansi-full-104', 'ansi-40', 'alice-68', 'mouse-8zone', 'ledstrip', 'mousepad', 'headset-stand'],
  defaultLayoutId: 'ansi-60',
  filters: [],
  capabilities: {
    softwareSync: true,
    customPainter: true,
    hardwareModes: [],
    supportsUserLightSlot: false
  },
  async connect() {
    return {
      vendorId: 0x0000,
      productId: 0x0000,
      productName: 'Virtual Preview Device'
    };
  },
  async setLeds() {
    // Preview updates are rendered locally on the SVG stage
  },
  async disconnect() {}
});
