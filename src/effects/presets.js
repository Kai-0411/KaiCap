// SPDX-License-Identifier: GPL-2.0-only

import { hexToRgb } from '../core/color-codec.js';
import { hslToRgb, lerpStops, normRow, hashId } from './engine.js';
import { KICKTROLL_PATTERNS } from './kicktroll-presets.js?v=3';
import { OPENRGB_ANIMATIONS } from './openrgb-animations.js';

const WASD_IDS = new Set(['W', 'A', 'S', 'D', 'WHEEL']);
const ARROW_IDS = new Set(['UP', 'DOWN', 'LEFT', 'RIGHT', 'DPI']);
const PRIMARY_IDS = new Set(['ESC', 'ENTER', 'SPACE', 'LSHIFT', 'RSHIFT', 'LOGO']);

function stopsFromHex(...hexes) {
  return hexes.map(hexToRgb);
}

function makeGradient(id, name, category, hexes, axis = 'x') {
  const stops = stopsFromHex(...hexes);
  return {
    id,
    name,
    category,
    animated: false,
    render(n) {
      let t = n.nx;
      if (axis === 'y') t = n.ny;
      else if (axis === 'diag') t = (n.nx + n.ny) / 2;
      else if (axis === 'radial') {
        t = Math.min(1, Math.hypot(n.nx - 0.5, n.ny - 0.5) * 1.6);
      }
      return lerpStops(stops, t);
    }
  };
}

function makeAnimatedWave(id, name, category, hexes, speed = 0.25, axis = 'x') {
  const stops = stopsFromHex(...hexes);
  return {
    id,
    name,
    category,
    animated: true,
    render(n, _meta, timeSec) {
      const base = axis === 'y' ? n.ny : axis === 'diag' ? (n.nx + n.ny) / 2 : n.nx;
      const phase = (base - timeSec * speed) % 1;
      const wrapped = phase < 0 ? phase + 1 : phase;
      const pingpong = wrapped <= 0.5 ? wrapped * 2 : (1 - wrapped) * 2;
      return lerpStops(stops, pingpong);
    }
  };
}

const CORE_PATTERNS = [
  // Gradients & Dual-Tone
  makeGradient('sunset-dusk', 'Sunset Dusk 1', 'gradients', ['#ff2d78', '#ff7b29', '#ffd166']),
  makeGradient('ocean-depth', 'Ocean Depth', 'gradients', ['#0ea5e9', '#1d4ed8', '#06b6d4']),
  makeGradient('cobalt-slate', 'Cobalt Slate', 'gradients', ['#1e293b', '#3b82f6', '#93c5fd'], 'diag'),
  makeGradient('aurora-arc', 'Aurora Arc', 'gradients', ['#10b981', '#06b6d4', '#8b5cf6']),
  makeGradient('ember-forge', 'Ember Forge', 'gradients', ['#7f1d1d', '#dc2626', '#f59e0b'], 'y'),
  makeGradient('alpine-frost', 'Alpine Frost', 'gradients', ['#e0f2fe', '#38bdf8', '#0369a1'], 'y'),
  makeGradient('forest-canopy', 'Forest Canopy', 'gradients', ['#14532d', '#22c55e', '#bef264'], 'diag'),
  makeGradient('amethyst-radial', 'Amethyst Radial', 'gradients', ['#a855f7', '#6366f1', '#1e1b4b'], 'radial'),
  makeGradient('crimson-bloom', 'Crimson Bloom', 'gradients', ['#fb7185', '#e11d48', '#3f0f1e'], 'radial'),
  makeGradient('solar-flare', 'Solar Flare', 'gradients', ['#fef08a', '#f97316', '#9a3412'], 'radial'),
  makeGradient('mint-graphite', 'Mint Graphite', 'gradients', ['#27272a', '#10b981', '#a7f3d0']),
  makeGradient('copper-oxide', 'Copper Oxide', 'gradients', ['#92400e', '#ea580c', '#14b8a6']),

  // Animated Waves
  makeAnimatedWave('spectrum-flow', 'Spectrum Flow', 'animated', ['#ef4444', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#d946ef'], 0.25, 'x'),
  makeAnimatedWave('pulse-tide', 'Pulse Tide', 'animated', ['#0f172a', '#2563eb', '#38bdf8'], 0.3, 'x'),
  makeAnimatedWave('thermal-drift', 'Thermal Drift', 'animated', ['#450a0a', '#ef4444', '#fbbf24'], 0.22, 'diag'),
  makeAnimatedWave('northern-sweep', 'Northern Sweep', 'animated', ['#064e3b', '#34d399', '#38bdf8', '#818cf8'], 0.2, 'y'),
  {
    id: 'rainbow-cycle',
    name: 'Rainbow Cycle',
    category: 'animated',
    animated: true,
    render(n, _meta, timeSec) {
      const hue = ((n.nx * 240 + n.ny * 60 + timeSec * 90) % 360 + 360) % 360;
      return hslToRgb(hue, 0.9, 0.5);
    }
  },
  {
    id: 'radar-sweep',
    name: 'Radar Sweep',
    category: 'animated',
    animated: true,
    render(n, _meta, timeSec) {
      const ang = Math.atan2(n.ny - 0.5, n.nx - 0.5);
      const beam = ((timeSec * 2.4) % (Math.PI * 2)) - Math.PI;
      let diff = Math.abs(ang - beam);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      const inten = Math.max(0.12, 1 - diff / 1.1);
      return { r: 0, g: Math.round(230 * inten), b: 0 };
    }
  },

  // Gaming & Zone Accents
  {
    id: 'wasd-tactical',
    name: 'WASD Tactical',
    category: 'gaming',
    animated: false,
    render(n) {
      if (WASD_IDS.has(n.id)) return { r: 239, g: 68, b: 68 };
      if (ARROW_IDS.has(n.id)) return { r: 59, g: 130, b: 246 };
      if (PRIMARY_IDS.has(n.id)) return { r: 229, g: 231, b: 235 };
      return { r: 30, g: 41, b: 59 };
    }
  },
  {
    id: 'stealth-amber',
    name: 'Stealth Amber',
    category: 'gaming',
    animated: false,
    render(n) {
      const role = n.keyRole || n.role;
      if (WASD_IDS.has(n.id) || PRIMARY_IDS.has(n.id)) return { r: 245, g: 158, b: 11 };
      if (role === 'mod' || role === 'fn' || role === 'underglow') return { r: 45, g: 35, b: 20 };
      return { r: 18, g: 18, b: 20 };
    }
  },
  {
    id: 'zone-contrast',
    name: 'Zone Contrast',
    category: 'gaming',
    animated: false,
    render(n) {
      switch (n.keyRole || n.role) {
        case 'mod':
        case 'wheel': return { r: 59, g: 130, b: 246 };
        case 'fn':
        case 'dpi': return { r: 16, g: 185, b: 129 };
        case 'nav':
        case 'underglow': return { r: 168, g: 85, b: 247 };
        case 'numpad':
        case 'logo': return { r: 245, g: 158, b: 11 };
        case 'space': return { r: 244, g: 63, b: 94 };
        default: return { r: 226, g: 232, b: 240 };
      }
    }
  },
  {
    id: 'esports-split',
    name: 'Esports Split',
    category: 'gaming',
    animated: false,
    render(n) {
      if (WASD_IDS.has(n.id)) return { r: 0, g: 245, b: 255 };
      return n.nx < 0.5 ? { r: 15, g: 23, b: 42 } : { r: 30, g: 41, b: 59 };
    }
  },

  // Monochrome & Desk Themes
  {
    id: 'clean-white',
    name: 'Clean White',
    category: 'solid',
    animated: false,
    render() { return { r: 240, g: 240, b: 245 }; }
  },
  {
    id: 'warm-tungsten',
    name: 'Warm Tungsten',
    category: 'solid',
    animated: false,
    render() { return { r: 255, g: 180, b: 107 }; }
  },
  {
    id: 'cobalt-static',
    name: 'Cobalt Static',
    category: 'solid',
    animated: false,
    render() { return { r: 59, g: 130, b: 246 }; }
  },
  {
    id: 'row-strata',
    name: 'Row Strata',
    category: 'themes',
    animated: false,
    render(n, meta) {
      const palette = stopsFromHex('#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6');
      return palette[normRow(n, meta, palette.length)];
    }
  },
  {
    id: 'starfield-dim',
    name: 'Starfield Dim',
    category: 'themes',
    animated: false,
    render(n) {
      const h = hashId(n.id);
      if (h > 0.84) return { r: 224, g: 242, b: 254 };
      if (h > 0.65) return { r: 56, g: 189, b: 248 };
      return { r: 12, g: 18, b: 34 };
    }
  },
  {
    id: 'matrix-rain',
    name: 'Matrix Code',
    category: 'themes',
    animated: false,
    render(n) {
      const h = hashId(n.id);
      if (h > 0.72) return { r: 74, g: 222, b: 128 };
      if (h > 0.35) return { r: 22, g: 163, b: 74 };
      return { r: 5, g: 46, b: 22 };
    }
  },
  {
    id: 'checker-board',
    name: 'Checker Grid',
    category: 'themes',
    animated: false,
    render(n) {
      return ((n.row + n.col) % 2 === 0)
        ? { r: 59, g: 130, b: 246 }
        : { r: 24, g: 24, b: 27 };
    }
  }
];

export const PATTERNS = Object.freeze([...CORE_PATTERNS, ...OPENRGB_ANIMATIONS, ...KICKTROLL_PATTERNS]);

export const PATTERN_CATEGORIES = Object.freeze([
  { id: 'all', label: 'All' },
  { id: 'gradients', label: 'Gradients' },
  { id: 'animated', label: 'Animated' },
  { id: 'neon', label: 'Neon' },
  { id: 'heat', label: 'Heat & Ice' },
  { id: 'contrasty', label: 'Contrasty' },
  { id: 'gaming', label: 'Gaming' },
  { id: 'themes', label: 'Themes' },
  { id: 'solid', label: 'Solid' }
]);
