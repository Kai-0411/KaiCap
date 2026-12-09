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
| **ASUS ROG / Strix / Zephyrus / Scar** | USB HID (`0x0B05`) | 4-Zone / Per-Key | **Supported (WebHID) ✅** | Implemented in `src/drivers/laptops.js` (`asus-rog-laptop`). Direct USB WebHID control with `laptop-4zone` default layout. |
| **ASUS TUF (F15 / A15 / Dash)** | Windows ATKACPI (`\\.\ATKACPI`, WMI `0x00100056`) | 1-Zone / 4-Zone | **Needs .exe Bridge ⏳** | Scheduled for KaiCap Companion Windows `.exe` WebSocket bridge. Kernel ATKACPI device node is blocked from WebHID. |
| **MSI Gaming (Raider / Stealth / Katana)** | Internal SteelSeries USB HID (`0x1038`) | 3-Zone / Per-Key | **Supported (WebHID) ✅** | Implemented in `src/drivers/laptops.js` (`msi-steelseries-laptop`). Runs via direct USB WebHID. |
| **MSI Mystic Light (EC Bus)** | Embedded Controller (EC / SMBus IO ports `0x68/0x6C`) | 1-Zone / 3-Zone | **Needs .exe Bridge ⏳** | Scheduled for KaiCap Companion Windows `.exe` bridge. |
| **Razer Blade (14 / 15 / 16 / 18)** | Razer Chroma USB HID (`0x1532`) | Per-Key / 1-Zone | **Supported (WebHID) ✅** | Implemented in `src/drivers/laptops.js` (`razer-blade-laptop`) with `laptop-perkey` default layout. |
| **Clevo / Tongfang / XMG / Eluktronics** | ITE USB HID (`0x048D:0xCE00` / `0x6004`) | 4-Zone / Per-Key | **Supported (WebHID) ✅** | Implemented in `src/drivers/laptops.js` (`clevo-tongfang-laptop`). |
| **Acer Predator / Nitro (16 / 17)** | Proprietary Acer WMI (`PredatorSense` / `NitroSense`) | 4-Zone / Per-Key | **Needs .exe Bridge ⏳** | Scheduled for KaiCap Companion Windows `.exe` bridge. |
| **HP Omen / Victus (15 / 16)** | Proprietary HP WMI (`OmenCommandCenter` ACPI) | 1-Zone / 4-Zone / Per-Key | **Needs .exe Bridge ⏳** | Scheduled for KaiCap Companion Windows `.exe` bridge. |
| **Alienware / Dell G-Series (G15 / G16 / m16)** | Alienware AWCC WMI / AlienFX ACPI | 4-Zone / Per-Key | **Needs .exe Bridge ⏳** | Scheduled for KaiCap Companion Windows `.exe` bridge. |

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
- Planned beginner-friendly UX upgrades:
  - Replace raw transport numbers upfront with simple problem-based quick actions (**"Auto-Fix Endpoint"**, **"Swap Colors (RGB/GRB/BGR)"**, **"Fix Key Spots"**), tucking `Report ID / Bytes / Collections` under an **Advanced details** toggle.
  - Optional **Auto-fill from connected collections** (and/or **Paste `Copy debug` JSON**) so users never have to inspect raw `out=[]` / `feat=[]` strings manually.

---

## 6. Web Bluetooth (`BLE` Strips vs BT Keyboards) & Future Windows `.exe` Bridge Blueprint

Kaicap's effect engines (`Software sync`, `Audio visualizer`, `Screen ambilight`, `Custom preset`) are transport-agnostic (`setLeds(colorsById, layout)`), so future backends can plug right alongside WebHID:

### A. Browser Direct (`Web Bluetooth` — `navigator.bluetooth`, No `.exe` Required)
- **Bluetooth BLE LED Strips (ELK-BLEDOM, Triones, HappyLighting, Govee BLE):** **Supported in Chrome ✅** — strips use non-HID BLE GATT characteristics (`0xFFF3` / `0xFFE1`), which Chrome allows pairing with directly from the web app.
- **Bluetooth Keyboards:** **Mostly Blocked ❌** — Chromium blocks the standard Bluetooth HID GATT service (`0x1812`) in Web Bluetooth for security (keylogging protection), and many wireless keyboards disable RGB vendor interfaces over Bluetooth (use USB cable or 2.4GHz USB dongle in WebHID, or the Windows `.exe` bridge).

### B. Optional Companion Helper (`Kaicap-Bridge.exe` on `localhost` WebSocket)
For devices browsers cannot reach directly due to OS/security boundaries:
- **PC Cabinet Hardware:** 3-pin 5V Motherboard ARGB strips, fans, RGB RAM, and RGB GPUs (SMBus / I2C / OpenRGB SDK relay).
- **Wi-Fi Smart Strips:** WLED, Govee LAN, Yeelight, Wiz (local UDP/TCP LAN control).
- **Locked ACPI / WMI Laptops:** HP Omen / Victus, Acer Predator / Nitro, Alienware internal keyboards, and ACPI-only ASUS TUF / white-backlight EC brightness controls.
- **Adaptive Legion Per-Key Spectrum:** Auto-inspect `Feature Report 0x07` advertised buffer sizes (`191B` vs `960B`) and read hardware keycode tables (`GetKeyMap`) once tested on live Legion 7 / Pro 7 hardware.
