// SPDX-License-Identifier: GPL-2.0-only

import { defineDriver } from './driver-interface.js';
import { CORSAIR_HID_DRIVER } from './corsair-hid.js';
import { RAZER_HID_DRIVER } from './razer-hid.js';
import { ASUS_AURA_USB_DRIVER } from './asus-aura-usb.js';
import { STEELSERIES_HID_DRIVER } from './steelseries-hid.js';

function createAccessoryVariant(baseDriver, overrides) {
  return defineDriver({
    ...baseDriver,
    category: 'accessory',
    status: 'beta',
    layoutIds: ['ledstrip', 'headset-stand', 'mousepad'],
    ...overrides
  });
}

export const CORSAIR_ACCESSORY_DRIVER = createAccessoryVariant(CORSAIR_HID_DRIVER, {
  id: 'corsair-accessory',
  name: 'Corsair Lighting Node / Headset Stand / LED Strip',
  defaultLayoutId: 'ledstrip',
  filters: [
    { vendorId: 0x1b1c, productId: 0x0a34 }, // ST100 RGB Headset Stand
    { vendorId: 0x1b1c, productId: 0x0c0b }, // Lighting Node PRO
    { vendorId: 0x1b1c, productId: 0x0c1a }, // Lighting Node CORE
    { vendorId: 0x1b1c, productId: 0x1b3b }, // MM800 Polaris RGB Mousepad
    { vendorId: 0x1b1c, usagePage: 0xffc2 }
  ]
});

export const RAZER_ACCESSORY_DRIVER = createAccessoryVariant(RAZER_HID_DRIVER, {
  id: 'razer-accessory',
  name: 'Razer Chroma Headphone Stand / ARGB Strip',
  defaultLayoutId: 'headset-stand',
  filters: [
    { vendorId: 0x1532, productId: 0x0f08 }, // Base Station Chroma
    { vendorId: 0x1532, productId: 0x0f20 }, // Base Station V2 Chroma
    { vendorId: 0x1532, productId: 0x0f1f }, // Chroma Addressable RGB Controller
    { vendorId: 0x1532, productId: 0x0c00 }, // Firefly
    { vendorId: 0x1532, productId: 0x0c02 }, // Goliathus Chroma
    { vendorId: 0x1532, usagePage: 0xff00 }
  ]
});

export const ASUS_ACCESSORY_DRIVER = createAccessoryVariant(ASUS_AURA_USB_DRIVER, {
  id: 'asus-accessory',
  name: 'ASUS ROG Aura ARGB Terminal / Headset Stand',
  defaultLayoutId: 'ledstrip',
  filters: [
    { vendorId: 0x0b05, productId: 0x1889 }, // ROG Aura Terminal
    { vendorId: 0x0b05, productId: 0x1854 }, // ROG Throne Qi Headset Stand
    { vendorId: 0x0b05, productId: 0x1892 }, // ROG Balteus Qi Mousepad
    { vendorId: 0x0b05, usagePage: 0xff00 }
  ]
});

export const STEELSERIES_ACCESSORY_DRIVER = createAccessoryVariant(STEELSERIES_HID_DRIVER, {
  id: 'steelseries-accessory',
  name: 'SteelSeries QcK Prism / Headset Stand',
  defaultLayoutId: 'mousepad',
  layoutIds: ['mousepad', 'headset-stand', 'ledstrip'],
  filters: [
    { vendorId: 0x1038, productId: 0x1508 }, // QcK Prism Cloth
    { vendorId: 0x1038, productId: 0x150d }, // QcK Prism Cloth XL
    { vendorId: 0x1038, usagePage: 0xffc0, usage: 0x01 }
  ]
});
