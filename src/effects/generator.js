// SPDX-License-Identifier: GPL-2.0-only

import { hexToRgb } from '../core/color-codec.js';
import { hslToRgb, lerpStops, normRow } from './engine.js';

const STYLE_PALETTES = {
  sunset: ['#2a1a3a', '#62306f', '#bf4c79', '#ff7b54', '#ffd166'],
  ocean: ['#081a2f', '#0d3b66', '#1e6091', '#2a9d8f', '#79d0d5'],
  forest: ['#0f2b1d', '#1b5e20', '#2f7d32', '#74a33c', '#d5c96d'],
  ice: ['#102a43', '#1f6f8b', '#5fa8d3', '#9bd1e5', '#dff6ff'],
  lava: ['#1f130f', '#672017', '#ad3b1f', '#f46f2b', '#ffd28a'],
  heatmap: ['#1b1d2b', '#4c1d3d', '#b13e53', '#f57c51', '#ffd166'],
  neon: ['#171125', '#4f2f8f', '#e44cc7', '#31d7ff'],
  cyberpunk: ['#120a24', '#442d85', '#e83ca8', '#27d3f2'],
  retrowave: ['#170f35', '#4b2a7f', '#cc3f8a', '#45b0f0'],
  pastel: ['#ffd9ec', '#ffe8c2', '#d7f4e4', '#d6e9ff', '#e9ddff'],
  galaxy: ['#0e1024', '#32205f', '#6a2d91', '#c251a7', '#79b3ff'],
  aurora: ['#0a1f2f', '#125b68', '#1e9d6d', '#66d17a', '#b66ce5'],
  volcanic: ['#171312', '#3a1f1a', '#7d2f1c', '#cf5a2c', '#ffb15c'],
  stealth: ['#0a0d11', '#141a22', '#1c2733', '#263545'],
  candy: ['#ff6f91', '#ff9671', '#ffc75f', '#7ad7a1', '#66c7ff'],
  rgbwave: ['#ff4d4d', '#ffa940', '#fadb14', '#52c41a', '#13c2c2', '#2f54eb', '#b37feb'],
  matrixrain: ['#08160c', '#0f3a1b', '#1d7d34', '#63d66b'],
  starfield: ['#050812', '#0d1326', '#182445', '#8db4ff']
};

export const GENERATOR_STYLES = Object.freeze([
  'gradient',
  'analogous',
  'complementary',
  'triadic',
  'split',
  'monochrome',
  'sunset',
  'ocean',
  'forest',
  'ice',
  'lava',
  'heatmap',
  'neon',
  'cyberpunk',
  'retrowave',
  'pastel',
  'galaxy',
  'aurora',
  'volcanic',
  'stealth',
  'candy',
  'rgbwave',
  'matrixrain',
  'starfield',
  'zoneaccent'
]);

export const GENERATOR_DIRECTIONS = Object.freeze([
  'horizontal',
  'horizontal-rev',
  'vertical',
  'vertical-rev',
  'diagonal',
  'diagonal-rev',
  'radial',
  'radial-rev',
  'corner-tl',
  'corner-br',
  'wave',
  'rows',
  'columns',
  'checker',
  'random'
]);

function buildPalette(style, baseHue) {
  if (STYLE_PALETTES[style]) {
    return STYLE_PALETTES[style].map(hexToRgb);
  }
  switch (style) {
    case 'analogous':
      return [hslToRgb(baseHue - 22, 0.65, 0.42), hslToRgb(baseHue, 0.78, 0.52), hslToRgb(baseHue + 22, 0.65, 0.42)];
    case 'complementary':
      return [hslToRgb(baseHue, 0.78, 0.5), hslToRgb(baseHue + 180, 0.72, 0.48)];
    case 'triadic':
      return [hslToRgb(baseHue, 0.75, 0.5), hslToRgb(baseHue + 120, 0.75, 0.5), hslToRgb(baseHue + 240, 0.75, 0.5)];
    case 'split':
      return [hslToRgb(baseHue, 0.76, 0.48), hslToRgb(baseHue + 150, 0.65, 0.44), hslToRgb(baseHue + 210, 0.65, 0.44)];
    case 'monochrome':
      return [
        hslToRgb(baseHue, 0.3, 0.14),
        hslToRgb(baseHue, 0.38, 0.3),
        hslToRgb(baseHue, 0.46, 0.46),
        hslToRgb(baseHue, 0.4, 0.64)
      ];
    case 'zoneaccent':
      return [hslToRgb(baseHue, 0.76, 0.52), hslToRgb(baseHue + 180, 0.62, 0.46)];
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

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth01 = (t) => t * t * (3 - 2 * t);

function directionFactor(n, layout, direction, seed, rand) {
  switch (direction) {
    case 'horizontal-rev': return 1 - n.nx;
    case 'vertical':       return n.ny;
    case 'vertical-rev':   return 1 - n.ny;
    case 'diagonal':       return (n.nx + n.ny) / 2;
    case 'diagonal-rev':   return 1 - (n.nx + n.ny) / 2;
    case 'radial':         return clamp01(Math.hypot(n.nx - 0.5, n.ny - 0.5) * 1.65);
    case 'radial-rev':     return 1 - clamp01(Math.hypot(n.nx - 0.5, n.ny - 0.5) * 1.65);
    case 'corner-tl':      return clamp01(Math.hypot(n.nx, n.ny) / Math.SQRT2);
    case 'corner-br':      return clamp01(Math.hypot(1 - n.nx, 1 - n.ny) / Math.SQRT2);
    case 'wave':           return clamp01(Math.sin(n.nx * Math.PI * 2 + seed * 0.001) * 0.35 + n.ny * 0.5 + 0.15);
    case 'rows':           return normRow(n, layout.meta, 100) / 99;
    case 'columns':        return Math.max(0, Math.min(14, Math.floor(n.nx * 15))) / 14;
    case 'checker':        return ((n.row + n.col) % 2 === 0) ? 0.25 : 0.75;
    case 'random':         return clamp01((Math.sin(n.nx * 9.5 + n.ny * 6.2 + seed * 0.0001) * 0.5 + 0.5) * 0.65 + rand() * 0.35);
    case 'horizontal':
    default:               return n.nx;
  }
}

/**
 * Generate a layout-agnostic per-node color map for any keyboard or mouse descriptor.
 */
export function generateCustomPreset(layout, { style = 'gradient', direction = 'horizontal', seed = Date.now() } = {}) {
  const rand = mulberry32(seed);
  const baseHue = Math.floor(rand() * 360);
  const stops = buildPalette(style, baseHue);
  const out = {};

  if (style === 'zoneaccent') {
    for (const n of layout.nodes) {
      const role = n.keyRole || n.role;
      if (role === 'mod' || role === 'space' || role === 'fn' || role === 'wheel' || role === 'dpi') {
        out[n.id] = stops[0];
      } else if (role === 'num' || role === 'numpad' || role === 'nav') {
        out[n.id] = lerpStops(stops, 0.5);
      } else {
        out[n.id] = hslToRgb(baseHue, 0.32, 0.14 + rand() * 0.04);
      }
    }
    return out;
  }

  for (const n of layout.nodes) {
    const t = directionFactor(n, layout, direction, seed, rand);
    let colorT = smooth01(t);

    if (style === 'starfield') {
      const r = rand();
      if (r > 0.96) colorT = 0.85 + rand() * 0.15;
      else if (r > 0.9) colorT = 0.45 + rand() * 0.25;
      else colorT = clamp01(0.08 + t * 0.22);
    } else if (style === 'matrixrain') {
      colorT = clamp01(n.ny * 0.65 + Math.sin(n.nx * 8 + seed * 0.001) * 0.2 + rand() * 0.15);
    } else if (style === 'volcanic') {
      const fissure = Math.abs(Math.sin(n.nx * 12.3 + n.ny * 5.7 + seed * 0.001));
      colorT = clamp01((fissure - 0.35) * 1.4 + rand() * 0.08);
    } else if (style === 'galaxy') {
      colorT = clamp01(
        (Math.sin(n.nx * 6.5 + n.ny * 4.5 + seed * 0.001) * 0.5 + 0.5) * 0.6 +
        (Math.sin(n.nx * 2.8 - n.ny * 9.2 + seed * 0.002) * 0.5 + 0.5) * 0.4
      );
    }

    out[n.id] = lerpStops(stops, colorT);
  }
  return out;
}
