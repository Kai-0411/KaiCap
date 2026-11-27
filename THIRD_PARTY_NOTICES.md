# Third-Party Notices and Attribution

**Kaicap** is licensed under the **GNU General Public License v2.0 only (`GPL-2.0-only`)**.
See `LICENSE` for the full license text.

## OpenRGB Protocol Attributions (GPL-2.0-only)

Several WebHID device protocol drivers in `src/drivers/` are ported or adapted from
**OpenRGB** (`https://gitlab.com/CalcProgrammer1/OpenRGB`), licensed under `GPL-2.0-only`:

- **QMK OpenRGB / VialRGB / Keychron (`src/drivers/qmk-raw-hid.js`)**
  Derived from `Controllers/QMKController/` in OpenRGB (Raw HID `0xFF60/0x61`, 65-byte OpenRGB framing).
- **Wooting (`src/drivers/wooting.js`)**
  Derived from `Controllers/WootingKeyboardController/` in OpenRGB (`0x1337` / `0xFF55` config interface, RGB565 LE framing).
- **EVision / Sonix (`src/drivers/evision-sonix.js`)**
  Derived from `Controllers/EVisionKeyboardController/` in OpenRGB (`0xFF1C`, Report ID `0x04`, 16-bit LE additive checksum).
- **Redragon Mice (`src/drivers/redragon-mouse.js`)**
  Derived from `Controllers/RedragonController/` in OpenRGB (`0xFFA0`, Feature Report ID `0x02`).
- **Logitech HID++ (`src/drivers/logitech-hidpp.js`)**
  Derived from `Controllers/LogitechController/` in OpenRGB (`0xFF43` / `0xFF00` / `0xFFA0`, Report ID `0x11` long frames).
- **Corsair Peripherals (`src/drivers/corsair-hid.js`)**
  Derived from `Controllers/CorsairPeripheralController/` in OpenRGB (`0xFFC2` / `0xFF42`, planar RGB stream & mouse zone writes).
- **ASUS Aura USB (`src/drivers/asus-aura-usb.js`)**
  Derived from `Controllers/AsusAuraUSBController/` in OpenRGB (`0xFF00` / `0xFF01` / `0xFF13`, `0xC0 0x81` direct & `0x51 0x2C` hardware FX).
- **HyperX Peripherals (`src/drivers/hyperx-hid.js`)**
  Derived from `Controllers/HyperXKeyboardController/` in OpenRGB (`0xFF90` / `0xFF01`, 64-byte feature direct initialization & color chunks).
- **SteelSeries Peripherals (`src/drivers/steelseries-hid.js`)**
  Derived from `Controllers/SteelSeriesController/` in OpenRGB (`0xFFC0/0x01`, zone mask `0x21` direct writes).
- **Roccat / Turtle Beach (`src/drivers/roccat-hid.js`)**
  Derived from `Controllers/RoccatController/` in OpenRGB (`0xFF01` / `0xFF00`, Feature Reports `0x0E` & `0x0D`).

## Disclaimer

Kaicap is an independent open-source community tool and is not affiliated with, endorsed by,
or supported by any hardware manufacturer. No vendor logos, binaries, installers, or firmware
images are distributed in this repository.
