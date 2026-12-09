// SPDX-License-Identifier: GPL-2.0-only

import { defineDriver } from './driver-interface.js';
import { ASUS_AURA_USB_DRIVER } from './asus-aura-usb.js';
import { STEELSERIES_HID_DRIVER } from './steelseries-hid.js';
import { RAZER_HID_DRIVER } from './razer-hid.js';
import { LENOVO_LOQ_ITE_DRIVER } from './lenovo-loq-ite.js?v=10';

export const ASUS_ROG_LAPTOP_DRIVER = defineDriver({
  ...ASUS_AURA_USB_DRIVER,
  id: 'asus-rog-laptop',
  name: 'ASUS ROG Strix / Scar / Zephyrus (USB HID)',
  category: 'keyboard',
  status: 'beta',
  defaultLayoutId: 'laptop-4zone',
  layoutIds: ['laptop-4zone', 'laptop-perkey', 'ansi-tkl-87'],
  sourceNote: 'WebHID USB ASUS ROG Laptop N-Key / Aura driver (0x0B05:0x19B6..0x19B9)'
});

export const MSI_STEELSERIES_LAPTOP_DRIVER = defineDriver({
  ...STEELSERIES_HID_DRIVER,
  id: 'msi-steelseries-laptop',
  name: 'MSI Gaming Laptop (SteelSeries 3-Zone / Per-Key)',
  category: 'keyboard',
  status: 'beta',
  defaultLayoutId: 'laptop-4zone',
  layoutIds: ['laptop-4zone', 'laptop-perkey', 'ansi-tkl-87'],
  sourceNote: 'WebHID USB MSI SteelSeries laptop keyboard driver (0x1038)'
});

export const RAZER_BLADE_LAPTOP_DRIVER = defineDriver({
  ...RAZER_HID_DRIVER,
  id: 'razer-blade-laptop',
  name: 'Razer Blade 14 / 15 / 16 / 18 (Chroma HID)',
  category: 'keyboard',
  status: 'beta',
  defaultLayoutId: 'laptop-perkey',
  layoutIds: ['laptop-perkey', 'laptop-4zone', 'ansi-tkl-87'],
  sourceNote: 'WebHID USB Razer Blade laptop keyboard driver (0x1532)'
});

export const CLEVO_TONGFANG_LAPTOP_DRIVER = defineDriver({
  ...LENOVO_LOQ_ITE_DRIVER,
  id: 'clevo-tongfang-laptop',
  name: 'Clevo / Tongfang / XMG / Eluktronics (ITE 4-Zone)',
  category: 'keyboard',
  status: 'beta',
  defaultLayoutId: 'laptop-4zone',
  layoutIds: ['laptop-4zone', 'laptop-perkey'],
  filters: [
    { vendorId: 0x048d, productId: 0xce00 },
    { vendorId: 0x048d, productId: 0x6004 },
    { vendorId: 0x048d, usagePage: 0xff89 }
  ],
  sourceNote: 'WebHID USB ITE 4-Zone driver for Clevo / Tongfang / XMG laptops'
});
