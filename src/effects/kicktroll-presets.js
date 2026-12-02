// SPDX-License-Identifier: GPL-2.0-only

import { hslToRgb } from '../core/color-codec.js';
import { normRow, hashId } from './engine.js';

const OFF = { r: 0, g: 0, b: 0 };

const row5 = (n, meta) => normRow(n, meta, 5);
const col15 = (n) => Math.max(0, Math.min(14, Math.floor(n.nx * 15)));
const roleOf = (n) => n.keyRole || n.role;
const isMod = (n) => {
  const r = roleOf(n);
  return r === 'mod' || r === 'space' || r === 'fn' || r === 'wheel' || r === 'dpi';
};
const isNum = (n) => {
  const r = roleOf(n);
  return r === 'num' || r === 'numpad';
};
const isAlpha = (n) => {
  const r = roleOf(n);
  return r === 'alpha' || r === 'nav' || r === 'logo';
};

const WASD_SET = new Set(['W', 'A', 'S', 'D', 'WHEEL']);
const HOMEROW_SET = new Set(['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'SCLN']);
const EDGE_ACCENTS = new Set(['ESC', 'BSPC', 'ENTER', 'LSHIFT', 'RSHIFT', 'SPACE', 'LOGO']);
const SPACE_ACCENTS = new Set(['ESC', 'ENTER', 'SPACE', 'LSHIFT', 'RSHIFT', 'LOGO']);
const LIGHTNING_IDS = new Set(['ESC', '1', 'BSPC', 'TAB', 'CAPS', 'LSHIFT', 'RSHIFT', 'SPACE', 'ENTER', 'DPI']);
const MAGMA_HOT_IDS = new Set(['ESC', 'BSPC', 'ENTER', 'SPACE', 'LSHIFT', 'RSHIFT', 'LCTRL', 'FN', 'LOGO']);
const STAR_IDS = new Set(['1', '8', 'E', 'I', 'S', 'J', 'C', 'M', 'LWIN', 'DPI']);
const FROST_IDS = new Set(['SPACE', 'LOGO']);
const CHERRY_BOMB_IDS = new Set(['ESC', 'ENTER', 'LSHIFT', 'RSHIFT', 'SPACE', 'LOGO']);
const DEEP_CHERRY_IDS = new Set(['ESC', 'ENTER', 'LSHIFT', 'RSHIFT', 'SPACE', 'LCTRL', 'RCTRL', 'LOGO']);

function heatColor(heat, scale) {
  const t = Math.max(0, Math.min(1, heat));
  if (scale === 'ir') {
    if (t < 0.25) return hslToRgb(0, 1, t * 2);
    if (t < 0.55) return hslToRgb((t - 0.25) * 100, 1, 0.5);
    if (t < 0.8) return hslToRgb(30 + (t - 0.55) * 120, 1, 0.55);
    return hslToRgb(60, 1, 0.55 + (t - 0.8) * 2.25);
  }
  if (scale === 'cryo') {
    if (t < 0.3) return hslToRgb(240, 1, t * 1.5);
    if (t < 0.65) return hslToRgb(200, 1, 0.35 + (t - 0.3) * 0.6);
    return hslToRgb(200, Math.max(0, 0.3 - (t - 0.65) * 0.9), 0.75 + (t - 0.65) * 0.7);
  }
  if (scale === 'teal') {
    if (t < 0.35) return hslToRgb(170, 1, t * 1.4);
    if (t < 0.7) return hslToRgb(140, 1, 0.38 + (t - 0.35) * 0.5);
    return hslToRgb(100, 0.6, 0.62 + (t - 0.7) * 1.2);
  }
  if (scale === 'plasma') {
    if (t < 0.3) return hslToRgb(270, 1, t * 1.6);
    if (t < 0.65) return hslToRgb(300, 1, 0.38 + (t - 0.3) * 0.5);
    return hslToRgb(320, 0.4, 0.62 + (t - 0.65) * 1.1);
  }
  return hslToRgb(0, 0, t);
}

const radialCenterHeat = (n) => {
  const cx = 1 - Math.abs(n.nx - 0.5) * 2;
  const cy = 1 - Math.abs(n.ny - 0.5) * 2;
  return (cx + cy) / 2;
};

function makeStatic(id, name, category, render) {
  return { id, name, category, animated: false, render };
}

export const KICKTROLL_PATTERNS = Object.freeze([
  // Original Kicktroll showcase (all 20, with Sunset Dusk marked 2 alongside Kaicap's 1)
  makeStatic('kt-sunset', 'Sunset Dusk 2', 'gradients', (n) => hslToRgb(n.nx * 50, 1, 0.48)),
  makeStatic('kt-northern', 'Northern Lights', 'gradients', (n) => hslToRgb(260 - n.ny * 80, 1, 0.45 + n.ny * 0.05)),
  makeStatic('kt-cyberpunk', 'Cyberpunk', 'neon', (n) => (
    isMod(n) ? hslToRgb(300, 1, 0.5) : isNum(n) ? hslToRgb(55, 1, 0.5) : hslToRgb(186, 1, 0.5)
  )),
  makeStatic('kt-ocean', 'Ocean Deep', 'gradients', (n) => {
    const t = 1 - n.ny;
    return hslToRgb(200 + t * 20, 1, 0.12 + t * 0.42);
  }),
  makeStatic('kt-rosegold', 'Rose Gold', 'themes', (n) => hslToRgb(340 - n.nx * 20, 0.8, 0.44 + n.nx * 0.08)),
  makeStatic('kt-dracula', 'Dracula', 'themes', (n) => {
    if (n.id === 'ENTER' || n.id === 'ESC') return hslToRgb(135, 1, 0.45);
    if (isMod(n)) return hslToRgb(326, 1, 0.62);
    return hslToRgb(265 + n.nx * 15, 0.6, 0.38);
  }),
  makeStatic('kt-arctic', 'Arctic Ice', 'heat', (n) => {
    const cx = Math.abs(n.nx - 0.5) * 2;
    return hslToRgb(200, 0.3 + cx * 0.7, 0.85 - cx * 0.4);
  }),
  makeStatic('kt-ember', 'Ember', 'heat', (n) => (
    isMod(n) ? hslToRgb(30, 1, 0.5) : hslToRgb(n.nx * 15, 0.95, 0.4)
  )),
  makeStatic('kt-matrix', 'Matrix Green', 'neon', (n) => (
    hslToRgb(120 + n.nx * 20, 1, 0.25 + Math.abs(Math.sin(n.nx * 12)) * 0.3)
  )),
  makeStatic('kt-pastel', 'Pastel Rainbow', 'gradients', (n) => hslToRgb((n.nx * 300) % 360, 0.7, 0.68)),
  makeStatic('kt-amethyst', 'Royal Amethyst', 'themes', (n) => (
    isMod(n) ? hslToRgb(45, 1, 0.52) : hslToRgb(270 - n.nx * 20, 0.75, 0.4)
  )),
  makeStatic('kt-silver', 'Monochrome Silver', 'themes', (n) => hslToRgb(210, 0.15, 0.9 - n.ny * 0.35)),
  makeStatic('kt-wasd', 'WASD Gaming', 'gaming', (n) => {
    if (WASD_SET.has(n.id)) return hslToRgb(186, 1, 0.55);
    if (n.id === 'SPACE') return hslToRgb(186, 0.6, 0.3);
    return hslToRgb(220, 0.5, 0.08 + n.ny * 0.05);
  }),
  makeStatic('kt-cherry', 'Cherry Blossom', 'themes', (n) => (
    hslToRgb(340 + Math.sin(n.nx * Math.PI) * 10, 0.75, 0.7 + Math.cos(n.ny * Math.PI * 0.5) * 0.1)
  )),
  makeStatic('kt-noir', 'Neon Noir', 'themes', (n) => {
    if (EDGE_ACCENTS.has(n.id)) return hslToRgb(300, 1, 0.55);
    if (isAlpha(n)) return hslToRgb(220, 0.4, 0.08);
    return OFF;
  }),
  makeStatic('kt-blood', 'Blood Moon', 'heat', (n) => hslToRgb(5 - n.ny * 5, 1, Math.max(0.04, 0.48 - n.ny * 0.36))),
  makeStatic('kt-vaporwave', 'Vaporwave', 'gradients', (n) => hslToRgb(310 - ((n.nx + n.ny) / 2) * 60, 0.85, 0.55)),
  makeStatic('kt-forest', 'Forest Depth', 'gradients', (n) => hslToRgb(95 - n.ny * 20, 0.8, Math.max(0.15, 0.48 - n.ny * 0.22))),
  makeStatic('kt-homerow', 'Home Row Hero', 'gaming', (n) => {
    if (HOMEROW_SET.has(n.id)) return hslToRgb(45, 1, 0.55);
    if (n.id === 'SPACE') return hslToRgb(45, 0.5, 0.2);
    return hslToRgb(220, 0.3, 0.06);
  }),
  makeStatic('kt-synthwave', 'Synthwave', 'neon', (n) => {
    const h = n.ny < 0.3 ? 200 : n.ny < 0.6 ? 270 : 330;
    return hslToRgb(h, 1, 0.42 + (1 - n.ny) * 0.08);
  }),

  // Batch 2 (30 patterns)
  makeStatic('kt-galaxy', 'Galaxy', 'themes', (n) => {
    if (hashId(n.id) > 0.84) return hslToRgb(220, 0.2, 0.92);
    const t = n.nx * 0.4 + n.ny * 0.6;
    return hslToRgb(260 + t * 30, 0.55, 0.08 + t * 0.06);
  }),
  makeStatic('kt-lava', 'Lava', 'heat', (n) => {
    const t = (Math.sin(n.nx * 8) * 0.5 + Math.cos(n.ny * 5) * 0.5 + 1) / 2;
    return hslToRgb(t * 35, 1, 0.15 + t * 0.38);
  }),
  makeStatic('kt-peacock', 'Peacock', 'gradients', (n) => (
    isMod(n) ? hslToRgb(220, 1, 0.5) : hslToRgb(165 + n.nx * 25, 1, 0.38 + n.nx * 0.08)
  )),
  makeStatic('kt-toxic', 'Toxic', 'neon', (n) => (
    hslToRgb(80 + n.nx * 20, 1, 0.3 + Math.abs(Math.sin(n.nx * 6 + n.ny * 4)) * 0.22)
  )),
  makeStatic('kt-cotton', 'Cotton Candy', 'themes', (n) => (
    col15(n) % 2 === 0 ? hslToRgb(340, 0.8, 0.75) : hslToRgb(200, 0.7, 0.72)
  )),
  makeStatic('kt-deepspace', 'Deep Space', 'themes', (n) => {
    if (SPACE_ACCENTS.has(n.id)) return hslToRgb(190, 1, 0.55);
    const t = n.nx * 0.3 + n.ny * 0.7;
    return hslToRgb(230 + t * 20, 0.6, 0.04 + t * 0.07);
  }),
  makeStatic('kt-infrared', 'Infrared', 'heat', (n) => {
    const heat = radialCenterHeat(n);
    if (heat > 0.75) return hslToRgb(60, 1, 0.9);
    if (heat > 0.5) return hslToRgb(30, 1, 0.55);
    return hslToRgb(0, 1, heat * 0.5);
  }),
  makeStatic('kt-storm', 'Electric Storm', 'neon', (n) => {
    if (LIGHTNING_IDS.has(n.id)) return hslToRgb(55, 1, 0.7);
    return hslToRgb(240, isAlpha(n) ? 0.4 : 0.3, isAlpha(n) ? 0.07 : 0.04);
  }),
  makeStatic('kt-jade', 'Jade', 'gradients', (n) => {
    const cx = Math.abs(n.nx - 0.5) * 2;
    return hslToRgb(150 + cx * 10, 0.7, 0.32 + (1 - cx) * 0.15);
  }),
  makeStatic('kt-copper', 'Copper Circuit', 'themes', (n) => hslToRgb(20 + n.nx * 15, 0.7, 0.35 + n.ny * 0.1)),
  makeStatic('kt-holo', 'Holographic', 'gradients', (n) => hslToRgb(((n.nx * 0.6 + n.ny * 0.4) * 360) % 360, 1, 0.52)),
  makeStatic('kt-uv', 'Ultraviolet', 'neon', (n) => (
    isMod(n) ? hslToRgb(290, 1, 0.62) : hslToRgb(270 + n.nx * 10, 0.8, 0.22)
  )),
  makeStatic('kt-caribbean', 'Caribbean', 'gradients', (n) => (
    hslToRgb(180 - n.nx * 160, 0.9, 0.5 - Math.abs(n.nx - 0.5) * 0.05)
  )),
  makeStatic('kt-neonsign', 'Neon Sign', 'neon', (n, meta) => {
    const rows = [
      hslToRgb(55, 1, 0.55), hslToRgb(120, 1, 0.48), hslToRgb(186, 1, 0.52),
      hslToRgb(300, 1, 0.52), hslToRgb(15, 1, 0.55)
    ];
    return rows[row5(n, meta)] || rows[0];
  }),
  makeStatic('kt-obsidian', 'Obsidian', 'themes', (n) => (
    hslToRgb(10, 0.7, 0.06 + Math.abs(Math.sin(n.nx * 9 + n.ny * 5)) * 0.08)
  )),
  makeStatic('kt-golden', 'Golden Hour', 'gradients', (n) => hslToRgb(50 - n.nx * 30, 1, 0.5 - n.nx * 0.05)),
  makeStatic('kt-frost', 'Winter Frost', 'heat', (n) => hslToRgb(205, 0.55, 0.88 - n.ny * 0.3)),
  makeStatic('kt-aurora', 'Aurora', 'gradients', (n) => {
    const wave = Math.sin(n.nx * Math.PI * 3) * 0.5 + 0.5;
    return hslToRgb(140 + wave * 140, 1, 0.38 + wave * 0.12);
  }),
  makeStatic('kt-hearth', 'Warm Hearth', 'heat', (n) => {
    const dist = Math.hypot((n.nx - 0.5) * 2, (n.ny - 0.5) * 2) / Math.SQRT2;
    return hslToRgb(45 - dist * 30, 1, Math.max(0.05, 0.6 - dist * 0.42));
  }),
  makeStatic('kt-deepteal', 'Deep Teal', 'themes', (n) => hslToRgb(185, 1, 0.14 + (1 - n.ny) * 0.18)),
  makeStatic('kt-hotpink', 'Hot Pink', 'neon', (n) => {
    const t = (n.nx + n.ny) / 2;
    return hslToRgb(320 + t * 20, 1, 0.5 - t * 0.1);
  }),
  makeStatic('kt-lime', 'Lime Punch', 'neon', (n) => (
    isMod(n) ? hslToRgb(80, 1, 0.52) : isNum(n) ? hslToRgb(95, 0.9, 0.42) : hslToRgb(100, 0.55, 0.22)
  )),
  makeStatic('kt-sakura', 'Midnight Sakura', 'themes', (n) => (
    isAlpha(n) ? hslToRgb(340, 0.75, 0.55) : isNum(n) ? hslToRgb(340, 0.4, 0.25) : hslToRgb(270, 0.3, 0.06)
  )),
  makeStatic('kt-titanium', 'Titanium', 'themes', (n) => hslToRgb(215, 0.2, 0.55 - (n.nx * 0.4 + n.ny * 0.6) * 0.2)),
  makeStatic('kt-moltengold', 'Molten Gold', 'themes', (n) => {
    const cy = Math.abs(n.ny - 0.5) * 2;
    return hslToRgb(44 - cy * 15, 1, Math.max(0.15, 0.52 - cy * 0.22));
  }),
  makeStatic('kt-coral', 'Coral Reef', 'gradients', (n) => hslToRgb(15 + n.ny * 190, 0.9, Math.max(0.15, 0.55 - n.ny * 0.25))),
  makeStatic('kt-candy', 'Candy Stripes', 'contrasty', (n) => {
    const s = col15(n) % 3;
    return s === 0 ? hslToRgb(0, 0.9, 0.55) : s === 1 ? hslToRgb(210, 0.8, 0.6) : hslToRgb(0, 0, 0.9);
  }),
  makeStatic('kt-frozen', 'Frozen Ocean', 'gradients', (n) => hslToRgb(210, 0.8 - n.nx * 0.5, 0.15 + n.nx * 0.7)),
  makeStatic('kt-volcanic', 'Volcanic Ash', 'heat', (n) => (
    isMod(n) ? hslToRgb(25, 1, 0.48) : hslToRgb(20, 0.15, 0.12 + n.nx * n.ny * 0.08)
  )),
  makeStatic('kt-retrograde', 'Retrograde', 'gradients', (n) => hslToRgb((1 - n.nx) * 270, 0.65, 0.62)),

  // 10 Infrared & Cryo Heat Maps
  makeStatic('kt-ir-left', 'Heat Source Left', 'heat', (n) => heatColor(1 - n.nx, 'ir')),
  makeStatic('kt-ir-cold', 'Cryo Core', 'heat', (n) => {
    const d = Math.hypot((n.nx - 0.5) * 2, (n.ny - 0.5) * 2) / Math.SQRT2;
    return heatColor(d * 0.9, 'cryo');
  }),
  makeStatic('kt-ir-teal', 'Thermal Teal', 'heat', (n) => heatColor(radialCenterHeat(n), 'teal')),
  makeStatic('kt-ir-dual', 'Dual Heat', 'heat', (n) => {
    const d1 = Math.hypot(n.nx, n.ny) / Math.SQRT2;
    const d2 = Math.hypot(1 - n.nx, 1 - n.ny) / Math.SQRT2;
    return heatColor((1 - Math.min(d1, d2)) * 0.95, 'ir');
  }),
  makeStatic('kt-ir-vert', 'Vertical Burn', 'heat', (n) => heatColor(1 - n.ny, 'ir')),
  makeStatic('kt-ir-solar', 'Solar Core', 'heat', (n) => heatColor(Math.pow(Math.max(0, radialCenterHeat(n)), 0.6), 'ir')),
  makeStatic('kt-ir-plasma', 'Plasma Radial', 'heat', (n) => heatColor(radialCenterHeat(n) * 0.98, 'plasma')),
  makeStatic('kt-ir-corner', 'Corner Blaze', 'heat', (n) => heatColor(1 - Math.hypot(n.nx, n.ny) / Math.SQRT2, 'ir')),
  makeStatic('kt-ir-coldwave', 'Cold Wave', 'heat', (n) => heatColor(n.nx, 'cryo')),
  makeStatic('kt-ir-atomic', 'Atomic Glow', 'heat', (n) => heatColor(radialCenterHeat(n), 'teal')),

  // 30 More Patterns
  makeStatic('kt-trizone', 'Tri-Zone', 'contrasty', (n) => hslToRgb(n.nx < 0.33 ? 200 : n.nx < 0.66 ? 270 : 340, 1, 0.52)),
  makeStatic('kt-flamtips', 'Flame Tips', 'heat', (n) => hslToRgb(20 + n.ny * 15, 1, 0.08 + n.ny * 0.45)),
  makeStatic('kt-nordic', 'Nordic', 'themes', (n) => (
    isMod(n) ? hslToRgb(42, 0.9, 0.5) : hslToRgb(210, 0.6, 0.15 + n.ny * 0.08)
  )),
  makeStatic('kt-peachfuzz', 'Peach Fuzz', 'themes', (n) => {
    const t = n.nx * 0.3 + n.ny * 0.7;
    return hslToRgb(22 + t * 10, 0.85, 0.62 - t * 0.1);
  }),
  makeStatic('kt-radioact', 'Radioactive', 'neon', (n) => {
    const h = radialCenterHeat(n);
    return hslToRgb(100 + h * 20, 1, 0.04 + h * 0.5);
  }),
  makeStatic('kt-spectral', 'Spectral', 'gradients', (n, meta) => hslToRgb(((n.nx * 260 + normRow(n, meta, 6) * 45) % 360), 0.9, 0.5)),
  makeStatic('kt-denim', 'Denim Blue', 'themes', (n) => hslToRgb(215, 0.65, 0.32 - n.ny * 0.12)),
  makeStatic('kt-bronzeage', 'Bronze Age', 'themes', (n) => {
    const t = (n.nx + n.ny) / 2;
    return hslToRgb(30 + t * 10, 0.65, 0.3 + t * 0.12);
  }),
  makeStatic('kt-purplehaze', 'Purple Haze', 'gradients', (n) => hslToRgb(280 - n.nx * 30, 0.7, 0.4 + n.nx * 0.08)),
  makeStatic('kt-nightsky2', 'Night Sky', 'themes', (n) => (
    STAR_IDS.has(n.id) ? hslToRgb(220, 0.15, 0.92) : hslToRgb(240, 0.4, 0.04 + n.ny * 0.03)
  )),
  makeStatic('kt-highcontrast', 'High Contrast', 'contrasty', (n, meta) => (
    row5(n, meta) % 2 === 0 ? hslToRgb(210, 0.1, 0.92) : hslToRgb(225, 0.6, 0.14)
  )),
  makeStatic('kt-blueprint', 'Blueprint', 'gaming', (n) => (
    isMod(n) ? hslToRgb(210, 1, 0.6) : hslToRgb(220, 0.8, 0.12)
  )),
  makeStatic('kt-mintfresh', 'Mint Fresh', 'gradients', (n) => hslToRgb(155, 0.75 - n.ny * 0.55, 0.52 + n.ny * 0.32)),
  makeStatic('kt-cyberdeck', 'Cyberdeck', 'neon', (n, meta) => {
    const r = row5(n, meta);
    if (r === 0) return hslToRgb(186, 1, 0.55);
    if (r === 4) return hslToRgb(25, 1, 0.52);
    return hslToRgb(185, 0.65, 0.18 + r * 0.02);
  }),
  makeStatic('kt-deepwine', 'Deep Wine', 'themes', (n) => hslToRgb(340, 0.75, 0.22 + (n.nx * 0.4 + n.ny * 0.6) * 0.08)),
  makeStatic('kt-coppergold', 'Copper & Gold', 'themes', (n) => (
    col15(n) % 2 === 0 ? hslToRgb(30, 0.8, 0.42) : hslToRgb(48, 0.9, 0.52)
  )),
  makeStatic('kt-seafoam', 'Seafoam', 'gradients', (n) => hslToRgb(168, 0.7, 0.62 - n.ny * 0.2)),
  makeStatic('kt-orchid', 'Orchid', 'themes', (n) => hslToRgb(300 + n.nx * 15, 0.55, 0.5 + n.nx * 0.06)),
  makeStatic('kt-neonblue', 'Neon Blue', 'neon', (n) => hslToRgb(210, 1, 0.58 - n.ny * 0.2)),
  makeStatic('kt-sandstone', 'Sandstone', 'themes', (n) => hslToRgb(38 + n.ny * 8, 0.55, 0.55 - n.ny * 0.15)),
  makeStatic('kt-lavender', 'Lavender', 'themes', (n) => hslToRgb(255, 0.6, 0.68 - n.ny * 0.22)),
  makeStatic('kt-candyapple', 'Candy Apple', 'heat', (n) => (
    n.id === 'SPACE' ? hslToRgb(0, 0, 0.92) : isMod(n) ? hslToRgb(22, 1, 0.52) : hslToRgb(0, 1, 0.48)
  )),
  makeStatic('kt-aquadream', 'Aqua Dream', 'gradients', (n) => (
    isMod(n) ? hslToRgb(185, 1, 0.32) : hslToRgb(178 + n.nx * 12, 1, 0.48 - n.nx * 0.05)
  )),
  makeStatic('kt-solarized', 'Solarized', 'themes', (n) => (
    isMod(n) ? hslToRgb(175, 0.8, 0.38) : isNum(n) ? hslToRgb(45, 0.9, 0.52) : hslToRgb(205 + n.nx * 10, 0.55, 0.28)
  )),
  makeStatic('kt-magmachamber', 'Magma Chamber', 'heat', (n) => (
    MAGMA_HOT_IDS.has(n.id) ? hslToRgb(10, 1, 0.55) : hslToRgb(5, 0.8, 0.04 + n.nx * n.ny * 0.12)
  )),
  makeStatic('kt-carbon', 'Carbon Fiber', 'themes', (n) => hslToRgb(220, 0.1, col15(n) % 2 === 0 ? 0.1 : 0.07)),
  makeStatic('kt-sundown', 'Sundown', 'gradients', (n) => {
    const d = n.nx * 0.3 + n.ny * 0.7;
    return hslToRgb(20 + d * 240, 1, Math.max(0.08, 0.55 - d * 0.4));
  }),
  makeStatic('kt-neonmint', 'Neon Mint', 'neon', (n) => {
    const cx = 1 - Math.abs(n.nx - 0.5) * 2;
    return hslToRgb(155, 1, 0.3 + cx * 0.25);
  }),
  makeStatic('kt-deepindigo', 'Deep Indigo', 'themes', (n) => hslToRgb(245 + n.nx * 10, 0.8, 0.2 + n.nx * 0.08)),
  makeStatic('kt-stormcloud', 'Storm Cloud', 'themes', (n, meta) => {
    const r = row5(n, meta);
    return r <= 1 ? hslToRgb(220, 0.2, 0.8 - r * 0.15) : hslToRgb(225, 0.3, 0.12 + r * 0.02);
  }),

  // 50 Contrasty Patterns (extra-effects.js)
  makeStatic('kt-checkerboard', 'Checkerboard', 'contrasty', (n, meta) => (
    (row5(n, meta) + col15(n)) % 2 === 0 ? hslToRgb(300, 1, 0.52) : hslToRgb(270, 0.35, 0.07)
  )),
  makeStatic('kt-cyberstripes', 'Cyber Stripes', 'contrasty', (n) => {
    const c = col15(n) % 3;
    return c === 0 ? hslToRgb(300, 1, 0.52) : c === 1 ? hslToRgb(186, 1, 0.52) : hslToRgb(270, 0.25, 0.06);
  }),
  makeStatic('kt-yinyang', 'Yin Yang', 'contrasty', (n) => (
    n.nx < 0.5 ? hslToRgb(300, 1, 0.52) : hslToRgb(186, 1, 0.52)
  )),
  makeStatic('kt-typeglow', 'Type Glow', 'contrasty', (n) => (
    isAlpha(n) ? hslToRgb(192, 0.95, 0.62) : isNum(n) ? hslToRgb(218, 0.9, 0.48) : hslToRgb(245, 0.75, 0.24)
  )),
  makeStatic('kt-rowneon', 'Row Neon', 'contrasty', (n, meta) => {
    const hues = [0, 60, 120, 200, 280];
    return hslToRgb(hues[row5(n, meta)] ?? 0, 1, 0.52);
  }),
  makeStatic('kt-bullseye', "Bull's Eye", 'contrasty', (n) => {
    const hues = [0, 60, 186, 300];
    const ring = Math.floor((Math.abs(n.nx - 0.5) + Math.abs(n.ny - 0.5)) * 5) % 4;
    return hslToRgb(hues[ring], 1, 0.52);
  }),
  makeStatic('kt-policelight', 'Police Lights', 'contrasty', (n, meta) => (
    row5(n, meta) === 0 ? hslToRgb(0, 0, 0.92) : n.nx < 0.5 ? hslToRgb(0, 1, 0.52) : hslToRgb(220, 1, 0.52)
  )),
  makeStatic('kt-phantom', 'Phantom Keys', 'themes', (n) => {
    const h = hashId(n.id);
    return h > 0.72 ? hslToRgb(h * 360, 1, 0.55) : OFF;
  }),
  makeStatic('kt-binary', 'Binary', 'contrasty', (n, meta) => (
    (n.row * 7 + n.col + normRow(n, meta, 5)) % 2 === 0 ? hslToRgb(120, 1, 0.5) : hslToRgb(240, 0.3, 0.05)
  )),
  makeStatic('kt-rave', 'Rave', 'contrasty', (n) => hslToRgb(hashId(n.id) * 360, 1, 0.52)),
  makeStatic('kt-disco', 'Disco Floor', 'contrasty', (n, meta) => (
    hslToRgb(((row5(n, meta) * 5 + col15(n)) * 23) % 360, 0.95, 0.5)
  )),
  makeStatic('kt-vampire', 'Vampire', 'heat', (n) => (
    col15(n) % 2 === 0 ? hslToRgb(0, 1, 0.5) : hslToRgb(5, 0.7, 0.14)
  )),
  makeStatic('kt-stainedglass', 'Stained Glass', 'contrasty', (n, meta) => (
    hslToRgb(((row5(n, meta) * 3 + Math.floor(col15(n) / 3)) * 47) % 360, 0.9, 0.48)
  )),
  makeStatic('kt-lasergrid', 'Laser Grid', 'neon', (n, meta) => {
    const r = row5(n, meta);
    const c = col15(n);
    return (r === 0 || r === 4 || c === 0 || c >= 13) ? hslToRgb(186, 1, 0.6) : hslToRgb(186, 0.3, 0.04);
  }),
  makeStatic('kt-diagstripes', 'Diagonal Stripes', 'contrasty', (n, meta) => {
    const hues = [0, 55, 186, 300];
    return hslToRgb(hues[(row5(n, meta) + col15(n)) % 4], 1, 0.52);
  }),
  makeStatic('kt-flamerow', 'Flame Row', 'heat', (n, meta) => {
    const lut = [
      { h: 50, l: 0.85 }, { h: 30, l: 0.58 }, { h: 10, l: 0.42 }, { h: 0, l: 0.25 }, { h: 0, l: 0.08 }
    ];
    const e = lut[4 - row5(n, meta)] || lut[4];
    return hslToRgb(e.h, 1, e.l);
  }),
  makeStatic('kt-voidportal', 'Void Portal', 'themes', (n) => {
    const d = radialCenterHeat(n);
    if (d > 0.7) return hslToRgb(300, 1, 0.65);
    if (d > 0.45) return hslToRgb(186, 1, 0.52);
    if (d > 0.25) return hslToRgb(270, 0.6, 0.15);
    return hslToRgb(270, 0.3, 0.04);
  }),
  makeStatic('kt-sunrisefire', 'Sunrise Fire', 'heat', (n, meta) => {
    const lut = [
      { h: 55, l: 0.9 }, { h: 50, l: 0.58 }, { h: 25, l: 0.5 }, { h: 5, l: 0.38 }, { h: 0, l: 0.12 }
    ];
    const e = lut[row5(n, meta)] || lut[0];
    return hslToRgb(e.h, 1, e.l);
  }),
  makeStatic('kt-neobluprint', 'Neon Blueprint', 'neon', (n) => (
    isMod(n) ? hslToRgb(186, 1, 0.55) : isAlpha(n) ? hslToRgb(210, 0.08, 0.88) : hslToRgb(220, 0.8, 0.18)
  )),
  makeStatic('kt-cherrybomb', 'Cherry Bomb', 'heat', (n) => (
    CHERRY_BOMB_IDS.has(n.id) ? hslToRgb(0, 1, 0.55) : isAlpha(n) ? hslToRgb(340, 0.55, 0.22) : hslToRgb(0, 0.4, 0.06)
  )),
  makeStatic('kt-toxicrain', 'Toxic Rain', 'neon', (n, meta) => {
    const c = col15(n);
    const peak = (c * 73 + 11) % 5;
    const d = Math.abs(row5(n, meta) - peak);
    return hslToRgb(100 + c * 3, 1, Math.max(0.04, 0.55 - d * 0.12));
  }),
  makeStatic('kt-pinstripe', 'Pinstripe', 'contrasty', (n) => (
    col15(n) % 2 === 0 ? hslToRgb(180, 0.05, 0.88) : hslToRgb(220, 0.4, 0.06)
  )),
  makeStatic('kt-glitch', 'Glitch', 'contrasty', (n, meta) => {
    const hues = [180, 300, 55, 120, 200];
    return hashId(n.id) > 0.86 ? OFF : hslToRgb(hues[row5(n, meta)] ?? 180, 1, 0.5);
  }),
  makeStatic('kt-heatzone', 'Heat Zone', 'heat', (n) => (
    isAlpha(n) ? hslToRgb(30 + n.nx * 20, 1, 0.62) : isNum(n) ? hslToRgb(15, 1, 0.48) : hslToRgb(0, 0.3, 0.06)
  )),
  makeStatic('kt-icespike', 'Ice Spike', 'heat', (n, meta) => {
    const r = row5(n, meta);
    return r === 0 ? hslToRgb(200, 0.15, 0.92) : hslToRgb(205, 0.8, Math.max(0.08, 0.45 - r * 0.06));
  }),
  makeStatic('kt-acidwash', 'Acid Wash', 'neon', (n) => {
    if (isMod(n)) return hslToRgb(80, 0.3, 0.05);
    const w = Math.sin(n.nx * 10 + n.ny * 6) * 0.5 + 0.5;
    return hslToRgb(75 + w * 20, 1, 0.3 + w * 0.22);
  }),
  makeStatic('kt-neontetris', 'Neon Tetris', 'contrasty', (n, meta) => {
    const rowColors = [
      hslToRgb(186, 1, 0.52), hslToRgb(45, 1, 0.52), hslToRgb(270, 1, 0.52),
      hslToRgb(120, 1, 0.45), hslToRgb(0, 1, 0.52)
    ];
    return rowColors[row5(n, meta)] || rowColors[0];
  }),
  makeStatic('kt-camo', 'Camo', 'themes', (n) => {
    const h = hashId(n.id);
    return h > 0.65 ? hslToRgb(90, 0.5, 0.22) : h > 0.35 ? hslToRgb(35, 0.45, 0.18) : hslToRgb(110, 0.25, 0.08);
  }),
  makeStatic('kt-deepmagma', 'Deep Magma', 'heat', (n) => (
    heatColor(1 - (Math.hypot(1 - n.nx, 1 - n.ny) / Math.SQRT2) * 0.95, 'ir')
  )),
  makeStatic('kt-frozentundra', 'Frozen Tundra', 'heat', (n) => (
    heatColor(1 - (Math.hypot(n.nx, n.ny) / Math.SQRT2) * 0.9, 'cryo')
  )),
  makeStatic('kt-rowcheck', 'Row Checkerboard', 'contrasty', (n, meta) => {
    const hues = [300, 186, 55, 120, 270];
    const r = row5(n, meta);
    return col15(n) % 2 === 0 ? hslToRgb(hues[r], 1, 0.52) : hslToRgb(hues[r], 0.3, 0.08);
  }),
  makeStatic('kt-neoncross', 'Neon Cross', 'neon', (n, meta) => {
    const isCR = row5(n, meta) === 2;
    const isCL = col15(n) >= 6 && col15(n) <= 8;
    if (isCR && isCL) return hslToRgb(186, 0.2, 0.92);
    if (isCR || isCL) return hslToRgb(186, 1, 0.52);
    return hslToRgb(220, 0.4, 0.06);
  }),
  makeStatic('kt-horror', 'Horror', 'themes', (n, meta) => (
    (row5(n, meta) + col15(n)) % 2 === 0 ? hslToRgb(0, 1, 0.3) : hslToRgb(0, 0.4, 0.04)
  )),
  makeStatic('kt-neonstrip2', 'Neon Gradient Strip', 'contrasty', (n) => (
    hslToRgb(col15(n) % 2 === 0 ? 300 : 55, 1, 0.45 + (1 - n.ny) * 0.1)
  )),
  makeStatic('kt-goldrush', 'Gold Rush', 'themes', (n) => (
    isMod(n) ? hslToRgb(44, 1, 0.52) : hslToRgb(30, 0.5, 0.06 + hashId(n.id) * 0.06)
  )),
  makeStatic('kt-rainbowdiag', 'Rainbow Diagonal', 'contrasty', (n) => hslToRgb(((n.nx + n.ny) / 2) * 360, 1, 0.5)),
  makeStatic('kt-acidcheck', 'Acid Checkerboard', 'contrasty', (n, meta) => (
    hslToRgb((row5(n, meta) + col15(n)) % 2 === 0 ? 100 : 320, 1, 0.52)
  )),
  makeStatic('kt-spotlightesc', 'Spotlight: Esc', 'themes', (n) => (
    (n.id === 'ESC' || n.id === 'DPI')
      ? hslToRgb(55, 1, 0.92)
      : hslToRgb(50, 0.5, Math.max(0, 0.2 - Math.hypot(n.nx, n.ny) * 0.18))
  )),
  makeStatic('kt-neonrowalt', 'Neon Row Alt', 'contrasty', (n, meta) => (
    row5(n, meta) % 2 === 0 ? hslToRgb(300, 1, 0.55) : hslToRgb(270, 0.3, 0.06)
  )),
  makeStatic('kt-emberwaves', 'Ember Waves', 'heat', (n) => {
    const w = Math.sin(n.nx * Math.PI * 4 + n.ny * Math.PI * 2) * 0.5 + 0.5;
    return hslToRgb(10 + w * 30, 1, 0.15 + w * 0.4);
  }),
  makeStatic('kt-neonblocks', 'Neon Blocks', 'contrasty', (n, meta) => (
    hslToRgb(((Math.floor(col15(n) / 3) * 3 + Math.floor(row5(n, meta) / 2)) * 61) % 360, 1, 0.5)
  )),
  makeStatic('kt-uwistripe', 'Ultrawide Stripe', 'contrasty', (n) => {
    const hues = [0, 186, 270];
    return hslToRgb(hues[Math.min(2, Math.floor(col15(n) / 5))], 1, 0.52);
  }),
  makeStatic('kt-midnightfire', 'Midnight Fire', 'heat', (n, meta) => {
    const r = row5(n, meta);
    if (r === 0) return hslToRgb(35, 1, 0.6);
    if (r === 1) return hslToRgb(10, 1, 0.42);
    return hslToRgb(270, 0.6, 0.08 + (1 - n.ny) * 0.04);
  }),
  makeStatic('kt-lavacheck', 'Lava Checkerboard', 'heat', (n, meta) => (
    (row5(n, meta) + col15(n)) % 2 === 0 ? hslToRgb(20, 1, 0.52) : hslToRgb(10, 0.5, 0.07)
  )),
  makeStatic('kt-frostbite', 'Frostbite', 'heat', (n) => {
    if (FROST_IDS.has(n.id)) return hslToRgb(200, 0.1, 0.92);
    if (isAlpha(n)) return hslToRgb(200, 1, 0.55);
    if (isNum(n)) return hslToRgb(205, 0.8, 0.35);
    return hslToRgb(220, 0.6, 0.1);
  }),
  makeStatic('kt-hotspots', 'Hot Spots', 'heat', (n) => {
    const d = Math.max(
      1 - Math.hypot(n.nx, n.ny) / Math.SQRT2,
      1 - Math.hypot(1 - n.nx, 1 - n.ny) / Math.SQRT2,
      1 - Math.hypot(n.nx - 0.5, n.ny - 0.5) / (Math.SQRT2 / 2)
    );
    return heatColor(d * 0.95, 'ir');
  }),
  makeStatic('kt-pixelflag', 'Pixel Flag', 'contrasty', (n) => (
    n.nx < 0.33 ? hslToRgb(0, 1, 0.5) : n.nx < 0.66 ? hslToRgb(0, 0, 0.9) : hslToRgb(220, 1, 0.45)
  )),
  makeStatic('kt-spectrumcross', 'Spectrum Cross', 'contrasty', (n, meta) => {
    const isCR = row5(n, meta) === 2;
    const isCL = col15(n) >= 6 && col15(n) <= 8;
    if (isCR && isCL) return hslToRgb(0, 0, 0.96);
    if (isCR) return hslToRgb(n.ny * 240, 1, 0.52);
    if (isCL) return hslToRgb(n.nx * 360, 1, 0.52);
    return hslToRgb(220, 0.3, 0.06);
  }),
  makeStatic('kt-deepcherry', 'Deep Cherry', 'themes', (n) => (
    DEEP_CHERRY_IDS.has(n.id) ? hslToRgb(348, 1, 0.55) : isAlpha(n) ? hslToRgb(340, 0.65, 0.18) : hslToRgb(345, 0.4, 0.06)
  )),
  makeStatic('kt-elecfence', 'Electric Fence', 'contrasty', (n) => (
    Math.floor(col15(n) / 2) % 2 === 0 ? hslToRgb(186, 1, 0.55) : hslToRgb(220, 0.3, 0.05)
  ))
]);
