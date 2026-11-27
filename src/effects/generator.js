// SPDX-License-Identifier: GPL-2.0-only

import { hexToRgb } from '../core/color-codec.js';
import { hslToRgb, lerpStops, normRow } from './engine.js';

const STYLE_PALETTES = {
  sunset: ['#2a1a3a', '#bf4c79', '#ff7b54', '#ffd166'],
  ocean: ['#081a2f', '#0d3b66', '#2a9d8f', '#79d0d5'],
  forest: ['#0f2b1d', '#1b5e20', '#74a33c', '#d5c96d'],
  ice: ['#102a43', '#1f6f8b', '#5fa8d3', '#dff6ff'],
  lava: ['#1f130f', '#672017', '#f46f2b', '#ffd28a'],
  cyberpunk: ['#120a24', '#442d85', '#e83ca8', '#27d3f2'],
  pastel: ['#ffd9ec', '#ffe8c2', '#d7f4e4', '#d6e9ff'],
  stealth: ['#121214', '#27272a', '#52525b', '#e4e4e7'],
  rgbwave: ['#ef4444', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#d946ef']
};

export const GENERATOR_STYLES = Object.freeze([
  'gradient',
  'complementary',
  'triadic',
  'sunset',
  'ocean',
  'forest',
  'ice',
  'lava',
  'cyberpunk',
  'pastel',
  'stealth',
  'rgbwave'
]);

export const GENERATOR_DIRECTIONS = Object.freeze([
  'horizontal',
  'vertical',
  'diagonal',
  'radial',
  'rows',
  'checker',
  'random'
]);

function buildPalette(style, baseHue) {
  if (STYLE_PALETTES[style]) {
    return STYLE_PALETTES[style].map(hexToRgb);
  }
  switch (style) {
    case 'complementary':
      return [hslToRgb(baseHue, 0.78, 0.5), hslToRgb(baseHue + 180, 0.72, 0.48)];
    case 'triadic':
      return [hslToRgb(baseHue, 0.75, 0.5), hslToRgb(baseHue + 120, 0.75, 0.5), hslToRgb(baseHue + 240, 0.75, 0.5)];
    case 'gradient':
    default:
      return [hslToRgb(baseHue, 0.75, 0.48), hslToRgb(baseHue + 45, 0.78, 0.52), hslToRgb(baseHue + 90, 0.72, 0.48)];
  }
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate a layout-agnostic per-node color map for any keyboard or mouse descriptor.
 */
export function generateCustomPreset(layout, { style = 'gradient', direction = 'horizontal', seed = Date.now() } = {}) {
  const rand = mulberry32(seed);
  const baseHue = Math.floor(rand() * 360);
  const stops = buildPalette(style, baseHue);
  const out = {};

  for (const n of layout.nodes) {
    let t = 0;
    switch (direction) {
      case 'vertical':   t = n.ny; break;
      case 'diagonal':   t = (n.nx + n.ny) / 2; break;
      case 'radial':     t = Math.min(1, Math.hypot(n.nx - 0.5, n.ny - 0.5) * 1.65); break;
      case 'rows':       t = normRow(n, layout.meta, 100) / 99; break;
      case 'checker':    t = ((n.row + n.col) % 2 === 0) ? 0.15 : 0.85; break;
      case 'random':     t = rand(); break;
      case 'horizontal':
      default:           t = n.nx; break;
    }
    out[n.id] = lerpStops(stops, t);
  }
  return out;
}
