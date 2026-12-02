# Kaicap Multi-Brand Laptop RGB & Plug-and-Play Architecture Notes

Saved reference for expanding laptop RGB support, layout modes, white-backlight handling, and future native bridge integration.

## 1. Laptop RGB Layout Tiers (Separate Driver + Separate Layout per Tier)
Each hardware RGB architecture must stay in its own Driver + Layout pair so **Preview**, **Software Effects (`engine.js`)**, and **Custom Painter / Animator (`custom-panel.js`)** always match the physical hardware capabilities:

| Tier | Layout ID (Target) | Physical Hardware | UI / Behavior |
|---|---|---|---|
| **1-Zone** | `laptop-1zone` | Single whole-keyboard RGB zone (e.g. ASUS TUF 1-Zone) | All keys share `ledIndex: 0`; 1-Zone Mode badge |
| **3-Zone** | `laptop-3zone` | 3 horizontal hardware zones (e.g. MSI / Clevo 3-Zone) | `ZONE 1..3` outlines (`ledIndex: 0..2`) |
| **4-Zone** | `laptop-4zone` *(Implemented & Verified)* | 4 staggered hardware zones (Lenovo LOQ, Legion 5 / Pro 5 / Slim, IdeaPad Gaming) | `ZONE 1..4` stepped outlines (`ledIndex: 0..3`); 4-Zone Mode badge |
| **Per-Key** | `laptop-perkey` *(Implemented — Beta)* | Individual LED per key (Legion 7 / Pro 7 Spectrum, ROG Per-Key, MSI SteelSeries Per-Key, Razer Blade) | Unique `ledIndex: 0..100+`; Per-Key Mode badge; semantic role chips |

---

## 2. Brand-by-Brand Feasibility Matrix (Browser WebHID vs Native `.exe` Bridge)

| Brand | Internal Hardware Interface | RGB Styles | WebHID Support (Browser) | Notes |
|---|---|---|---|---|
| **Lenovo LOQ / Legion 5 / IdeaPad Gaming** | ITE USB HID (`0x048D`, PIDs `0xC955..0xC995`, `0xFF89/0x00CC` 32B) | 4-Zone | **Verified ✅** | Implemented in `src/drivers/lenovo-loq-ite.js`. `Off/Static/Breath` + `Smooth/Wave` rainbow + live 4-zone custom Wave streaming. Non-RGB hotkey `0xC996` (`ITE 8176`) is intentionally excluded from strict picker. |
| **Lenovo Legion 7 / Pro 7 / 9i** | ITE Spectrum USB HID (`0x048D`, e.g. `0xC968`, `0xC986`, `0xC197`, `0xFF89/0x0007`) | Per-Key | **Experimental Beta 🧪** | Implemented in `src/drivers/lenovo-legion-perkey.js` + `src/layouts/laptop-perkey.js`. Requires real Legion 7 hardware verification (`GetKeyMap` keycode LUT / exact 191B vs 960B report lengths & opcodes). |
| **ASUS ROG / Strix / Zephyrus / TUF** | USB HID (`0x0B05`) + ACPI/WMI | 1-Zone / 4-Zone / Per-Key | **Partial ✅** | USB HID ROG N-Key models (`0xFF31` / Aura USB) work in WebHID; ACPI-only TUF/ROG models require Windows `.exe` bridge. |
| **MSI Gaming (Raider / Stealth / Katana)** | Internal SteelSeries USB HID (`0x1038`) or EC Mystic Light | 3-Zone / Per-Key | **Partial ✅** | USB SteelSeries variants can run via WebHID; EC Mystic Light models require `.exe` bridge. |
| **Razer Blade** | Razer Chroma USB HID (`0x1532`) | Per-Key / 1-Zone | **Supported ✅** | Covered by `src/drivers/razer-hid.js`; Blade-specific matrix dimensions/PIDs can be refined. |
| **Clevo / Tongfang / XMG / Eluktronics** | ITE USB HID (`0x048D:0xCE00` / `0x6004`) or SMBus | 3-Zone / 4-Zone / Per-Key + Lightbar | **USB models Yes ✅** | USB HID ITE variants work in WebHID; SMBus variants require `.exe` bridge. |
| **HP Omen / Victus** | Proprietary HP ACPI / WMI | 1-Zone / 4-Zone / Per-Key | **No ❌ (WebHID blocked)** | Requires local Windows `.exe` bridge service talking to HP WMI. |
| **Acer Predator / Nitro** | Proprietary Acer ACPI / WMI | 4-Zone / Per-Key | **No ❌ (WebHID blocked)** | Requires local Windows `.exe` bridge service (PredatorSense/NitroSense WMI). |
| **Alienware / Dell G-Series** | Internal Dell WMI / AWCC *(External AW keyboards use USB HID)* | Per-Key / Zones | **External USB Yes / Internal No ❌** | Built-in laptop keyboards usually require `.exe` bridge. |

---

## 3. White-Backlight Laptops (`Fn + Space` / Single-Color White)
- **Color Change:** Physically impossible on all white-only keyboards (only single-color White LEDs are soldered on the PCB — no R/G/B emitters).
- **Brightness / Blink / Breath:** Almost all business/budget white-backlight laptops wire LEDs directly to the motherboard EC / ACPI BIOS (`Fn + Space` or OS `/sys/class/leds`), without exposing any USB HID interface to Chrome. Therefore white-backlight laptops cannot be controlled via browser WebHID (only ACPI/WMI via future `.exe` bridge if the BIOS exposes brightness steps).

---

## 4. Unknown / OEM Peripherals (Strips, Mice, Headphones, Mousepads)
1. **OEM USB HID Peripherals (Cosmic Byte, Kreo, Zebronics, Ant Esports, Royal Kludge, Ajazz, etc.):** Often share Sinowealth, Holtek, EVision/Sonix, or QMK chips. Try **Auto-Detect** or **Show all USB / Wireless / BT** + matching accessory layout (`ARGB LED Strip`, `8-Zone Mouse`, `RGB Mousepad`, `Headset Stand`) + `Probe protocols`.
2. **Power-Only USB Accessories (5V only, inline button):** Cannot be controlled by any PC software (no USB data lines).
3. **3-Pin 5V Motherboard ARGB Strips / Fans / RAM:** Controlled via Motherboard SMBus/I2C — blocked in browsers; planned for the companion Windows `.exe` WebSocket bridge.
4. **Phone-App BLE / Wi-Fi LED Strips:** Not WebHID; would require separate Web Bluetooth GATT / LAN API support.

---

## 5. UX Goal: Plug-and-Play Over Manual Overrides
- End users should use **`Auto-detect device`** (1-click WebHID match -> auto-select driver + layout + connect) instead of manually editing `Report ID` / `Packet bytes`.
- **`Compatibility & tweaks`** remains an optional self-service escape hatch (with `Probe protocols` + `Reset tweaks` + `Copy debug`) for diagnosing new or unlisted hardware.
