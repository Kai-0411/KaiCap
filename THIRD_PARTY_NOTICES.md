# Third-Party Notices and Attribution

**Kaicap** is licensed under the **GNU General Public License v2.0 only (`GPL-2.0-only`)**.
See `LICENSE` for the full license text.

## OpenRGB Protocol Attributions (GPL-2.0-only)

Several WebHID device protocol drivers in `src/drivers/` are ported or adapted from
**OpenRGB** (`https://gitlab.com/CalcProgrammer1/OpenRGB`), licensed under `GPL-2.0-only`:

- **QMK OpenRGB / VialRGB / Keychron (`src/drivers/qmk-raw-hid.js`)**
  Derived from `Controllers/QMKController/` in OpenRGB (Raw HID `0xFF60/0x61`, 65-byte OpenRGB & 33-byte VialRGB/Keychron framing).
- **Wooting (`src/drivers/wooting.js`)**
  Derived from `Controllers/WootingKeyboardController/` in OpenRGB (`0x1337` / `0xFF55` config interface framing).
- **EVision / Sonix (`src/drivers/evision-sonix.js`)**
  Derived from `Controllers/EVisionKeyboardController/` in OpenRGB (`0xFF1C`, Report ID `0x04`, 16-bit LE additive checksum).
- **Redragon Mice (`src/drivers/redragon-mouse.js`)**
  Derived from `Controllers/RedragonController/` in OpenRGB (`0xFFA0`, Feature Report ID `0x02`).

## Disclaimer

Kaicap is an independent open-source community tool and is not affiliated with, endorsed by,
or supported by any hardware manufacturer. No vendor logos, binaries, installers, or firmware
images are distributed in this repository.
