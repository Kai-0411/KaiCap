# KaiCap — Browser RGB Keyboard Driver

**Live Demo:** https://kaicap.vercel.app/ · **[Setup Guide](https://kaicap.vercel.app/guide.html)** · **[About](https://kaicap.vercel.app/about.html)**

**Zero-install WebHID RGB keyboard controller & interactive 3D studio** built for the browser. Control per-key RGB effects, reactive typing/screen/audio modes, hardware profiles, and key matrix remapping directly over USB/WebHID without bloated desktop drivers.

---

## Visual Preview

### Light Studio & Dark Obsidian Modes

| Light Mode (Studio Desk) | Dark Mode (Obsidian + White Pop-Out) |
| :---: | :---: |
| ![KaiCap Light Mode Hero](./docs/screenshots/hero-light.png) | ![KaiCap Dark Mode Hero](./docs/screenshots/hero-dark.png) |

### 3D Interactive Scroll Storytelling
Explore the 61-key 3D keyboard across 6 camera angles (`Hero`, `Close-Up`, `Top`, `Cable`, `Low`, `Side`) with live RGB presets (`Prism Trail`, `Cyber Cyan`, `Neon Magenta`, `Emerald`, plus custom color picker) and interactive key presses.

![KaiCap 3D Scroll Storytelling](./docs/screenshots/scroll-story.png)

### Live WebHID RGB Hub (`driver.html`)
Full built-in offline virtual preview and live WebHID hardware controller with 219+ presets, Software Sync, Hardware FX, Custom Presets, Compatibility Tweaks, and Key Matrix Remapper.

![KaiCap WebHID RGB Hub](./docs/screenshots/driver-hub.png)

---

## Key Features

- **Interactive 3D Keyboard Studio (`Three.js`):**
  - 61-key 3D keyboard with per-key spring press physics, cursor tilt wobble, water-ripple RGB waves, and half-resolution `UnrealBloomPass` glow.
  - WebGL liquid-ink theme transition (`Light` / `Dark`) with customizable shader controls (droplet icon in the bottom view bar).
  - Session-smart preloader (`#pageLoader`) that plays once per browser session.
- **Zero-Install WebHID Driver ([driver.html](./driver.html)):**
  - Works with supported USB / 2.4GHz / WebHID keyboards directly in Chromium-based browsers (Chrome, Edge).
  - Built-in offline virtual preview across 8 keyboard and accessory layouts.
  - 219+ RGB patterns, live reactive modes (`Mic`, `Screen`, `Typing`, `Media`), and onboard hardware profile slots.
- **Phone Remote Control (QR):**
  - Scan the artistic QR code from any phone browser to control Software Sync, Hardware FX, Custom Presets, Preset Generator, and Mic/Media on your PC keyboard live.
  - Supports **Relay (Default)** (MQTT over WebSocket — works across 4G/5G mobile data & Wi-Fi) and **Direct (P2P)** (PeerJS WebRTC), with `Regenerate QR` and `Disconnect` controls.
- **Performance & Mobile Friendly:**
  - Automatically pauses 3D WebGL & 2D tendril rendering when the tab is in the background (`document.hidden`) or when scrolled into the Web Driver / Footer sections.
  - Responsive mobile layout (`<= 860px`) with a collapsible Theme picker and floating right-edge `Preview` drawer.

---

## Setup Guide

1. **Close conflicting vendor software** (Razer Synapse, Corsair iCUE, Logitech G Hub, Lenovo Vantage/Legion Toolkit) so Windows releases the USB HID interface.
2. Open **[driver.html](https://kaicap.vercel.app/driver.html)** in Chrome or Edge and click **Auto-detect & connect**, then choose **Software sync**, **Hardware FX**, or **Custom preset**.
3. **Unlisted device?** Check **Show all USB / Wireless / BT** before connecting, then use **Compatibility & tweaks -> Auto-fill** (or **Custom Packet Template**).
4. **Phone Remote?** Click **Phone Remote (QR)**, choose **Relay (Default)** or **Direct (P2P)**, and scan the QR code with your phone camera.

---

## About & Safety

- **100% Local & Private:** All WebHID packets, profiles, and key matrix remaps run locally in your browser — zero accounts, zero cloud uploads.
- **Hardware Safety Guardrails:** Outgoing packets pass through `SafetyGuardrail` to block bootloader, firmware-flash, and factory-reset opcodes.
- **Open Source (GPL-2.0):** Inspect drivers or contribute new hardware support via Issues/PRs on GitHub.

---

## Project Structure

```text
kaicap/
├── index.html            # 3D landing experience, scroll storytelling & embedded driver hub
├── driver.html           # Standalone WebHID RGB driver & virtual preview app
├── guide.html            # Supported devices & WebHID setup guide
├── about.html            # Open-source, privacy & safety overview
├── dist/
│   ├── app.bundle.css    # Driver UI styles & themes
│   └── app.bundle.js     # WebHID driver logic & presets
├── assets/
│   ├── fonts/            # Self-hosted WOFF2 fonts (Bruno Ace, Panchang, Chakra Petch)
│   ├── footer/           # Lazy-loaded editorial footer sprites
│   └── qr-kitten.jpg     # Artistic QR center image for Phone Remote
├── docs/
│   └── screenshots/      # README preview screenshots
├── favicon.svg
└── vercel.json           # CSP & static deployment config
```

---

## Quick Start (Local)

1. Clone the repository:
   ```bash
   git clone https://github.com/Kai-0411/KaiCap.git
   cd KaiCap
   ```
2. Serve with any static HTTP server (required for WebHID & local fonts):
   ```bash
   python -m http.server 8000
   ```
3. Open `http://localhost:8000/` in Chrome or Edge.
