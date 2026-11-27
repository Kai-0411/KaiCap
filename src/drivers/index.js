// SPDX-License-Identifier: GPL-2.0-only

import { DriverRegistry } from '../core/driver-registry.js';
import { VIRTUAL_DRIVER } from './virtual-driver.js';
import { MK1300_V2_DRIVER } from './mk1300-v2.js';
import { QMK_RAW_HID_DRIVER } from './qmk-raw-hid.js';
import { WOOTING_DRIVER } from './wooting.js';
import { EVISION_SONIX_DRIVER } from './evision-sonix.js';
import { REDRAGON_MOUSE_DRIVER } from './redragon-mouse.js';

export const DRIVERS = Object.freeze([
  MK1300_V2_DRIVER,
  QMK_RAW_HID_DRIVER,
  WOOTING_DRIVER,
  EVISION_SONIX_DRIVER,
  REDRAGON_MOUSE_DRIVER,
  VIRTUAL_DRIVER
]);

export function createDriverRegistry() {
  return new DriverRegistry(DRIVERS);
}

export {
  VIRTUAL_DRIVER,
  MK1300_V2_DRIVER,
  QMK_RAW_HID_DRIVER,
  WOOTING_DRIVER,
  EVISION_SONIX_DRIVER,
  REDRAGON_MOUSE_DRIVER
};
