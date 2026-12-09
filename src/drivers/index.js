// SPDX-License-Identifier: GPL-2.0-only

import { DriverRegistry } from '../core/driver-registry.js?v=4';
import { VIRTUAL_DRIVER } from './virtual-driver.js';
import { MK1300_V2_DRIVER } from './mk1300-v2.js?v=4';
import { QMK_RAW_HID_DRIVER } from './qmk-raw-hid.js';
import { WOOTING_DRIVER } from './wooting.js';
import { EVISION_SONIX_DRIVER } from './evision-sonix.js';
import { REDRAGON_MOUSE_DRIVER } from './redragon-mouse.js';
import { LOGITECH_HIDPP_DRIVER } from './logitech-hidpp.js';
import { CORSAIR_HID_DRIVER } from './corsair-hid.js';
import { ASUS_AURA_USB_DRIVER } from './asus-aura-usb.js';
import { HYPERX_HID_DRIVER } from './hyperx-hid.js';
import { STEELSERIES_HID_DRIVER } from './steelseries-hid.js';
import { ROCCAT_HID_DRIVER } from './roccat-hid.js';
import { RAZER_HID_DRIVER } from './razer-hid.js';
import { SINOWEALTH_HID_DRIVER } from './sinowealth-hid.js';
import { LENOVO_LOQ_ITE_DRIVER } from './lenovo-loq-ite.js?v=10';
import { LENOVO_LEGION_PERKEY_DRIVER } from './lenovo-legion-perkey.js?v=2';
import { PORTRONICS_HYDRA10_DRIVER } from './portronics-hydra10.js';
import { KREO_HIVE65_DRIVER } from './kreo-hive65.js';
import { COSMICBYTE_GK16_DRIVER } from './cosmicbyte-gk16.js';
import {
  CORSAIR_ACCESSORY_DRIVER,
  RAZER_ACCESSORY_DRIVER,
  ASUS_ACCESSORY_DRIVER,
  STEELSERIES_ACCESSORY_DRIVER
} from './accessories.js';

export const DRIVERS = Object.freeze([
  MK1300_V2_DRIVER,
  LENOVO_LOQ_ITE_DRIVER,
  LENOVO_LEGION_PERKEY_DRIVER,
  QMK_RAW_HID_DRIVER,
  RAZER_HID_DRIVER,
  SINOWEALTH_HID_DRIVER,
  PORTRONICS_HYDRA10_DRIVER,
  KREO_HIVE65_DRIVER,
  COSMICBYTE_GK16_DRIVER,
  WOOTING_DRIVER,
  EVISION_SONIX_DRIVER,
  LOGITECH_HIDPP_DRIVER,
  CORSAIR_HID_DRIVER,
  ASUS_AURA_USB_DRIVER,
  HYPERX_HID_DRIVER,
  REDRAGON_MOUSE_DRIVER,
  STEELSERIES_HID_DRIVER,
  ROCCAT_HID_DRIVER,
  CORSAIR_ACCESSORY_DRIVER,
  RAZER_ACCESSORY_DRIVER,
  ASUS_ACCESSORY_DRIVER,
  STEELSERIES_ACCESSORY_DRIVER,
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
  REDRAGON_MOUSE_DRIVER,
  LOGITECH_HIDPP_DRIVER,
  CORSAIR_HID_DRIVER,
  ASUS_AURA_USB_DRIVER,
  HYPERX_HID_DRIVER,
  STEELSERIES_HID_DRIVER,
  ROCCAT_HID_DRIVER,
  RAZER_HID_DRIVER,
  SINOWEALTH_HID_DRIVER,
  LENOVO_LOQ_ITE_DRIVER,
  LENOVO_LEGION_PERKEY_DRIVER,
  PORTRONICS_HYDRA10_DRIVER,
  KREO_HIVE65_DRIVER,
  COSMICBYTE_GK16_DRIVER,
  CORSAIR_ACCESSORY_DRIVER,
  RAZER_ACCESSORY_DRIVER,
  ASUS_ACCESSORY_DRIVER,
  STEELSERIES_ACCESSORY_DRIVER
};
