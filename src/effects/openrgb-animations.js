// SPDX-License-Identifier: GPL-2.0-only

import { hslToRgb, clampByte } from '../core/color-codec.js';
import { normRow, hashId, lerpStops } from './engine.js';

const anim = (id, name, render) => ({ id, name, category: 'animated', animated: true, render });
const wrap360 = (deg) => ((deg % 360) + 360) % 360;
const FLAME_STOPS = [
  { r: 10, g: 0, b: 0 },
  { r: 195, g: 24, b: 0 },
  { r: 255, g: 110, b: 0 },
  { r: 255, g: 215, b: 60 }
];

/**
 * 18 OpenRGB Effects-inspired animated patterns using layout-agnostic normalized coordinates.
 */
export const OPENRGB_ANIMATIONS = Object.freeze([
  anim('or-breathing', 'Color Breathing', (n, _m, t) => {
    const cycle = t * 1.1;
    const hue = Math.floor(cycle / Math.PI) % 2 === 0 ? 195 : 285;
    const level = Math.pow(Math.abs(Math.sin(cycle)), 1.4);
    return hslToRgb(hue + n.nx * 20, 0.95, 0.04 + level * 0.48);
  }),

  anim('or-wheel', 'Rotating Wheel', (n, _m, t) => {
    const angleDeg = (Math.atan2(n.ny - 0.5, n.nx - 0.5) * 180) / Math.PI;
    return hslToRgb(wrap360(angleDeg + t * 110), 0.95, 0.5);
  }),

  anim('or-radial-rainbow', 'Radial Wave', (n, _m, t) => {
    const dist = Math.hypot(n.nx - 0.5, n.ny - 0.5);
    return hslToRgb(wrap360(dist * 340 - t * 140), 0.95, 0.5);
  }),

  anim('or-visor', 'Knight Visor', (n, _m, t) => {
    const phase = (t * 0.55) % 2;
    const beamX = phase <= 1 ? phase : 2 - phase;
    const inten = Math.max(0.04, Math.exp(-Math.pow((n.nx - beamX) / 0.14, 2)));
    return { r: clampByte(255 * inten), g: clampByte(35 * Math.pow(inten, 2)), b: 0 };
  }),

  anim('or-digital-rain', 'Digital Rain', (n, meta, t) => {
    const col = Math.floor(n.nx * 15);
    const seed = ((col * 37 + 13) % 11) / 11;
    const speed = 0.75 + seed * 0.85;
    const dropY = ((t * speed + seed * 3.1) % 1.45) - 0.2;
    const behind = dropY - n.ny;
    if (behind < -0.08 || behind > 0.65) return { r: 0, g: 12, b: 4 };
    if (Math.abs(behind) < 0.08) return { r: 175, g: 255, b: 185 };
    const tail = Math.max(0, 1 - behind / 0.65);
    return { r: 0, g: clampByte(230 * tail * tail), b: clampByte(30 * tail) };
  }),

  anim('or-starry-night', 'Starry Night', (n, _m, t) => {
    const h = hashId(n.id);
    const twinkle = Math.max(0, Math.sin(t * (1.8 + h * 3.5) + h * 40));
    const spark = Math.pow(twinkle, 6);
    if (spark > 0.15) {
      const hue = h > 0.5 ? 210 : 45;
      return hslToRgb(hue, 0.75, 0.12 + spark * 0.8);
    }
    return { r: 4, g: 8, b: 22 };
  }),

  anim('or-meteor', 'Meteor Shower', (n, meta, t) => {
    const r = normRow(n, meta, 5);
    const offset = ((r * 0.27) + 0.11) % 1;
    const headX = ((t * 0.85 + offset) % 1.45) - 0.2;
    const behind = headX - n.nx;
    if (behind < -0.06 || behind > 0.55) return { r: 6, g: 8, b: 18 };
    const tail = Math.max(0, 1 - Math.abs(behind) / 0.55);
    const hue = wrap360(190 + r * 35 + t * 25);
    return hslToRgb(hue, 0.9, Math.pow(tail, 1.5) * 0.62);
  }),

  anim('or-marble', 'Flowing Marble', (n, _m, t) => {
    const v1 = Math.sin(n.nx * 5.2 + t * 1.4) * 0.5 + 0.5;
    const v2 = Math.cos(n.ny * 4.4 - t * 1.1 + v1 * 2.1) * 0.5 + 0.5;
    const mix = (v1 + v2) / 2;
    return hslToRgb(wrap360(190 + mix * 145 + t * 15), 0.9, 0.25 + mix * 0.35);
  }),

  anim('or-lightning', 'Thunderbolt', (n, _m, t) => {
    const bucket = Math.floor(t * 2.2);
    const frac = (t * 2.2) - bucket;
    const strikeCol = ((bucket * 7 + 3) % 15) / 14;
    const dist = Math.abs(n.nx - strikeCol);
    const boltVisible = frac < 0.24 && dist < 0.14;
    if (boltVisible) {
      const flash = 1 - frac / 0.24;
      return hslToRgb(200, 0.5, 0.4 + flash * 0.58);
    }
    return hslToRgb(245, 0.7, 0.06 + 0.04 * Math.sin(t + n.nx * 4));
  }),

  anim('or-wavy', 'Color Wavy', (n, _m, t) => {
    const waveY = 0.5 + 0.38 * Math.sin(n.nx * 7 - t * 3.2);
    const band = Math.max(0, 1 - Math.abs(n.ny - waveY) / 0.45);
    return hslToRgb(wrap360(n.nx * 220 + t * 70), 0.95, 0.08 + band * 0.48);
  }),

  anim('or-zigzag', 'Serpentine ZigZag', (n, meta, t) => {
    const rows = Math.max(1, meta?.rowCount || 5);
    const total = (t * 0.95) % rows;
    const curRow = Math.floor(total);
    const frac = total - curRow;
    const headX = curRow % 2 === 0 ? frac : 1 - frac;
    const nr = normRow(n, meta, rows);
    const dist = Math.hypot((n.nx - headX) * 1.8, (nr - curRow) * 0.9);
    const glow = Math.max(0, 1 - dist / 0.65);
    return hslToRgb(wrap360(t * 60 + curRow * 55), 0.95, 0.06 + Math.pow(glow, 1.6) * 0.52);
  }),

  anim('or-mosaic', 'Moving Mosaic', (n, _m, t) => {
    const h = hashId(n.id);
    const pulse = Math.sin(t * 2.8 + h * 25) * 0.5 + 0.5;
    return hslToRgb(wrap360(h * 360 + t * 40), 0.9, 0.08 + Math.pow(pulse, 2) * 0.46);
  }),

  anim('or-crossing', 'Crossing Beams', (n, _m, t) => {
    const bx = 0.5 + 0.46 * Math.sin(t * 1.8);
    const by = 0.5 + 0.44 * Math.cos(t * 1.35);
    const xGlow = Math.exp(-Math.pow((n.nx - bx) / 0.12, 2));
    const yGlow = Math.exp(-Math.pow((n.ny - by) / 0.22, 2));
    return {
      r: clampByte(Math.min(255, yGlow * 255 + xGlow * 40)),
      g: clampByte(Math.min(255, xGlow * 230 + yGlow * 70)),
      b: clampByte(Math.min(255, xGlow * 255 + yGlow * 240))
    };
  }),

  anim('or-flames', 'Blazing Flames', (n, _m, t) => {
    const h = hashId(n.id);
    const flicker = Math.sin(t * 6.5 + h * 19 + n.nx * 9) * 0.14 + Math.cos(t * 4.1 - n.ny * 7) * 0.08;
    const heat = Math.max(0, Math.min(1, n.ny * 0.85 + 0.15 + flicker));
    return lerpStops(FLAME_STOPS, heat);
  }),

  anim('or-swirl', 'Hypno Swirl', (n, _m, t) => {
    const angle = Math.atan2(n.ny - 0.5, n.nx - 0.5);
    const radius = Math.hypot(n.nx - 0.5, n.ny - 0.5);
    const hue = wrap360(((angle / Math.PI) * 180) + radius * 320 - t * 130);
    return hslToRgb(hue, 0.95, 0.5);
  }),

  anim('or-heartbeat', 'Heartbeat Pulse', (n, _m, t) => {
    const c = (t * 1.15) % 1;
    const beat1 = Math.exp(-Math.pow((c - 0.18) / 0.08, 2));
    const beat2 = 0.72 * Math.exp(-Math.pow((c - 0.36) / 0.09, 2));
    const wave = Math.max(beat1, beat2);
    const dist = Math.hypot(n.nx - 0.5, n.ny - 0.5);
    const falloff = Math.max(0.12, 1 - dist * 0.85);
    return {
      r: clampByte((25 + 230 * wave) * falloff),
      g: clampByte(18 * wave * falloff),
      b: clampByte((12 + 45 * wave) * falloff)
    };
  }),

  anim('or-police', 'Cruiser Strobe', (n, _m, t) => {
    const step = Math.floor(t * 4.5) % 4;
    if (n.nx < 0.45) {
      return step < 2 ? { r: 255, g: 12, b: 12 } : { r: 18, g: 0, b: 0 };
    }
    if (n.nx > 0.55) {
      return step >= 2 ? { r: 20, g: 90, b: 255 } : { r: 0, g: 8, b: 28 };
    }
    return step % 2 === 0 ? { r: 235, g: 240, b: 255 } : { r: 30, g: 35, b: 55 };
  }),

  anim('or-spectrum-bar', 'EQ Wave', (n, _m, t) => {
    const col = Math.floor(n.nx * 15);
    const bar = 0.35 + 0.6 * (Math.sin(t * 4.2 + col * 0.65) * 0.5 + 0.5);
    const height = 1 - n.ny;
    if (height <= bar) {
      return hslToRgb(wrap360(col * 22 + t * 35), 0.95, 0.52);
    }
    return { r: 8, g: 10, b: 18 };
  }),

  anim('or-bouncing-ball', 'Bouncing Ball', (n, _m, t) => {
    const px = (t * 0.42) % 2;
    const bx = px <= 1 ? px : 2 - px;
    const py = Math.abs(Math.sin(t * 2.4));
    const by = 1 - py * 0.85;
    const dist = Math.hypot((n.nx - bx) * 1.4, (n.ny - by));
    const glow = Math.max(0, 1 - dist / 0.36);
    if (glow <= 0.04) return { r: 6, g: 8, b: 18 };
    return hslToRgb(wrap360(t * 50 + dist * 90), 0.95, 0.08 + Math.pow(glow, 1.4) * 0.52);
  }),

  anim('or-pong', 'Pong Rally', (n, _m, t) => {
    const px = (t * 0.72) % 2;
    const ballX = px <= 1 ? px : 2 - px;
    const ballY = 0.5 + 0.38 * Math.sin(t * 1.7);
    const leftPadY = 0.5 + 0.35 * Math.sin(t * 1.7 + 0.4);
    const rightPadY = 0.5 + 0.35 * Math.sin(t * 1.7 - 0.4);
    if (n.nx < 0.08 && Math.abs(n.ny - leftPadY) < 0.28) return { r: 0, g: 220, b: 255 };
    if (n.nx > 0.92 && Math.abs(n.ny - rightPadY) < 0.28) return { r: 255, g: 60, b: 170 };
    const dist = Math.hypot((n.nx - ballX) * 1.5, n.ny - ballY);
    if (dist < 0.22) {
      const b = 1 - dist / 0.22;
      return { r: clampByte(255 * b), g: clampByte(230 * b), b: clampByte(110 * b) };
    }
    return { r: 4, g: 6, b: 14 };
  }),

  anim('or-gradient-wave', 'Gradient Wave', (n, _m, t) => {
    const wave = Math.sin(n.nx * 4.5 - t * 1.8) * 0.5 + Math.cos(n.ny * 3.2 + t * 1.2) * 0.5;
    return hslToRgb(wrap360(t * 45 + (n.nx + wave * 0.25) * 200), 0.92, 0.5);
  }),

  anim('or-plasma-noise', 'Plasma Noise', (n, _m, t) => {
    const v = (
      Math.sin(n.nx * 7 + t * 1.9) +
      Math.sin(n.ny * 6 - t * 1.6) +
      Math.sin((n.nx + n.ny) * 5 + t * 1.3) +
      Math.sin(Math.hypot(n.nx - 0.5, n.ny - 0.5) * 9 - t * 2.1)
    ) / 4;
    return hslToRgb(wrap360(180 + v * 180 + t * 30), 0.95, 0.35 + (v + 1) * 0.12);
  }),

  anim('or-clock-sweep', 'Clock Sweep', (n, _m, t) => {
    const sweep = (t * 0.45) % 1;
    const minSweep = (t * 0.04) % 1;
    const dSec = Math.min(Math.abs(n.nx - sweep), 1 - Math.abs(n.nx - sweep));
    const dMin = Math.min(Math.abs(n.nx - minSweep), 1 - Math.abs(n.nx - minSweep));
    if (dSec < 0.06) return { r: 0, g: 240, b: 255 };
    if (dMin < 0.1) return { r: 255, g: 165, b: 30 };
    return { r: 10, g: 14, b: 28 };
  }),

  {
    id: 'live-mic',
    name: 'Mic: Rainbow EQ',
    category: 'animated',
    animated: true,
    liveMode: 'mic',
    render(n, _m, t) {
      const level = 0.4 + 0.55 * (Math.sin(n.nx * 9 + t * 4) * 0.5 + 0.5);
      return (1 - n.ny) <= level ? hslToRgb(wrap360(n.nx * 300), 0.95, 0.52) : { r: 10, g: 12, b: 22 };
    }
  },
  {
    id: 'live-mic-theme',
    name: 'Mic: Theme Pulse',
    category: 'animated',
    animated: true,
    liveMode: 'mic-theme',
    render(n, _m, t) {
      const pulse = 0.25 + 0.75 * (Math.sin(t * 5 - n.nx * 4) * 0.5 + 0.5);
      return hslToRgb(wrap360(325 - n.nx * 140), 0.9, 0.14 + pulse * 0.4);
    }
  },
  {
    id: 'live-screen',
    name: 'Screen Ambilight',
    category: 'animated',
    animated: true,
    liveMode: 'screen',
    render(n, _m, t) {
      return hslToRgb(wrap360(n.nx * 180 + n.ny * 120 + t * 25), 0.85, 0.5);
    }
  },
  {
    id: 'live-typing',
    name: 'Typing Ripples',
    category: 'animated',
    animated: true,
    liveMode: 'typing',
    render(n, _m, t) {
      const d = Math.hypot((n.nx - 0.5) * 1.6, n.ny - 0.5);
      const wave = Math.max(0, 1 - Math.abs(d - ((t * 0.8) % 1)) / 0.2);
      return hslToRgb(200, 0.95, 0.08 + wave * 0.48);
    }
  },
  {
    id: 'live-typing-mix',
    name: 'Typing: Mix Layer',
    category: 'animated',
    animated: true,
    liveMode: 'typing-mix',
    render(n, _m, t) {
      const baseHue = wrap360(n.nx * 180 + t * 25);
      const d = Math.hypot((n.nx - 0.5) * 1.5, n.ny - 0.5);
      const wave = Math.max(0, 1 - Math.abs(d - ((t * 0.7) % 1)) / 0.18);
      return hslToRgb(baseHue, 0.9, 0.25 + wave * 0.45);
    }
  },
  {
    id: 'live-audio-party',
    name: 'Mic: Audio Party',
    category: 'animated',
    animated: true,
    liveMode: 'mic-party',
    render(n, _m, t) {
      const h = hashId(n.id);
      const pop = Math.max(0, Math.sin(t * 7 + h * 18));
      return hslToRgb(wrap360(h * 360 + t * 140), 0.95, 0.1 + pop * 0.5);
    }
  },
  {
    id: 'live-audio-sine',
    name: 'Mic: Audio Sine',
    category: 'animated',
    animated: true,
    liveMode: 'mic-sine',
    render(n, _m, t) {
      const waveY = 0.5 + 0.36 * Math.sin(n.nx * 9 - t * 4);
      const g = Math.max(0, 1 - Math.abs(n.ny - waveY) / 0.28);
      return hslToRgb(wrap360(170 + n.nx * 140), 0.95, 0.06 + g * 0.54);
    }
  },
  {
    id: 'live-audio-star',
    name: 'Mic: Audio Star',
    category: 'animated',
    animated: true,
    liveMode: 'mic-star',
    render(n, _m, t) {
      const dx = n.nx - 0.5;
      const dy = n.ny - 0.5;
      const d = Math.hypot(dx, dy);
      const starShape = 0.22 + 0.18 * Math.cos(Math.atan2(dy, dx) * 5 + t * 2);
      const glow = Math.max(0, 1 - Math.abs(d - starShape) / 0.18);
      return hslToRgb(wrap360(45 + d * 180 + t * 60), 0.95, 0.06 + glow * 0.52);
    }
  },
  {
    id: 'live-audio-swirl',
    name: 'Mic: Swirl Audio',
    category: 'animated',
    animated: true,
    liveMode: 'mic-swirl',
    render(n, _m, t) {
      const a = Math.atan2(n.ny - 0.5, n.nx - 0.5);
      const d = Math.hypot(n.nx - 0.5, n.ny - 0.5);
      return hslToRgb(wrap360((a * 180) / Math.PI * 2 + d * 300 - t * 180), 0.95, 0.5);
    }
  },
  {
    id: 'live-media',
    name: 'Media: GIF / Video',
    category: 'animated',
    animated: true,
    liveMode: 'media',
    render(n, _m, t) {
      return hslToRgb(wrap360(n.nx * 140 + n.ny * 120 + t * 45), 0.85, 0.5);
    }
  },

  // Remaining 17 OpenRGBEffectsPlugin animations
  anim('or-bloom', 'Bloom', (n, _m, t) => {
    const cx = 0.5 + 0.35 * Math.sin(t * 0.9);
    const cy = 0.5 + 0.32 * Math.cos(t * 1.15);
    const d = Math.hypot((n.nx - cx) * 1.5, n.ny - cy);
    const glow = Math.max(0, 1 - d / 0.72);
    return hslToRgb(wrap360(t * 75 + d * 120), 0.95, 0.08 + Math.pow(glow, 1.5) * 0.52);
  }),

  anim('or-breathing-circle', 'Breathing Circle', (n, _m, t) => {
    const radius = 0.08 + 0.48 * (Math.sin(t * 1.8) * 0.5 + 0.5);
    const d = Math.hypot((n.nx - 0.5) * 1.4, n.ny - 0.5);
    const ring = Math.max(0, 1 - Math.abs(d - radius) / 0.16);
    return hslToRgb(wrap360(t * 50 + radius * 160), 0.95, 0.06 + Math.pow(ring, 1.3) * 0.52);
  }),

  anim('or-bubbles', 'Bubbles', (n, _m, t) => {
    let best = 0;
    let bestHue = 190;
    for (let i = 0; i < 4; i++) {
      const bx = ((i * 0.29 + 0.12) % 0.88) + 0.06;
      const by = 1.15 - ((t * (0.28 + i * 0.08) + i * 0.31) % 1.3);
      const d = Math.hypot((n.nx - bx) * 1.6, n.ny - by);
      const glow = Math.max(0, 1 - d / 0.24);
      if (glow > best) {
        best = glow;
        bestHue = wrap360(170 + i * 55 + t * 25);
      }
    }
    return hslToRgb(bestHue, 0.92, 0.06 + best * 0.52);
  }),

  anim('or-comet', 'Comet', (n, _m, t) => {
    const headX = ((t * 0.85) % 1.45) - 0.22;
    const behind = headX - n.nx;
    if (behind < -0.05 || behind > 0.55) return { r: 8, g: 10, b: 22 };
    const tail = Math.max(0, 1 - Math.abs(behind) / 0.55);
    const rowFade = 1 - Math.abs(n.ny - 0.5) * 0.45;
    return hslToRgb(wrap360(195 - tail * 35), 0.95, Math.pow(tail, 1.4) * 0.62 * rowFade);
  }),

  anim('or-double-rainbow', 'Double Rotating Rainbow', (n, _m, t) => {
    const deg = (Math.atan2(n.ny - 0.5, n.nx - 0.5) * 180) / Math.PI;
    const d = Math.hypot(n.nx - 0.5, n.ny - 0.5);
    const hue = d < 0.34 ? wrap360(deg + t * 140) : wrap360(deg - t * 140 + 180);
    return hslToRgb(hue, 0.95, 0.5);
  }),

  anim('or-fill', 'Fill', (n, _m, t) => {
    const cycle = (t * 0.45) % 2;
    const level = cycle <= 1 ? cycle : 2 - cycle;
    if (n.nx <= level) return hslToRgb(wrap360(t * 45 + n.nx * 90), 0.92, 0.5);
    return { r: 8, g: 10, b: 18 };
  }),

  anim('or-fractal-motion', 'Fractal Motion', (n, _m, t) => {
    let zx = (n.nx - 0.5) * 2.4;
    let zy = (n.ny - 0.5) * 1.4;
    const cx = 0.35 * Math.cos(t * 0.55);
    const cy = 0.35 * Math.sin(t * 0.72);
    let iter = 0;
    while (zx * zx + zy * zy < 4 && iter < 6) {
      const nxz = zx * zx - zy * zy + cx;
      zy = 2 * zx * zy + cy;
      zx = nxz;
      iter++;
    }
    return hslToRgb(wrap360(iter * 55 + t * 40), 0.92, 0.16 + (iter / 6) * 0.42);
  }),

  anim('or-marquee', 'Marquee', (n, meta, t) => {
    const rows = Math.max(1, meta?.rowCount || 5);
    const r = normRow(n, meta, rows);
    const onBorder = r === 0 || r === rows - 1 || n.nx < 0.09 || n.nx > 0.91;
    if (!onBorder) return { r: 10, g: 14, b: 26 };
    const perim = Math.atan2(n.ny - 0.5, n.nx - 0.5) / (Math.PI * 2) + 0.5;
    const chase = Math.sin((perim * 8 - t * 2.4) * Math.PI * 2) * 0.5 + 0.5;
    return hslToRgb(wrap360(perim * 360 + t * 60), 0.95, 0.14 + Math.pow(chase, 2) * 0.44);
  }),

  anim('or-motion-point', 'Motion Point', (n, _m, t) => {
    const px = 0.5 + 0.44 * Math.sin(t * 1.7);
    const py = 0.5 + 0.42 * Math.sin(t * 2.6 + Math.PI / 4);
    const d = Math.hypot((n.nx - px) * 1.5, n.ny - py);
    const glow = Math.max(0, 1 - d / 0.32);
    return glow > 0.05 ? hslToRgb(wrap360(t * 80), 0.95, 0.12 + glow * 0.5) : { r: 8, g: 10, b: 18 };
  }),

  anim('or-motion-points', 'Motion Points', (n, _m, t) => {
    let rr = 8, gg = 10, bb = 20;
    const colors = [0, 120, 200, 290];
    for (let i = 0; i < 4; i++) {
      const px = 0.5 + 0.44 * Math.sin(t * (1.1 + i * 0.35) + i * 1.7);
      const py = 0.5 + 0.42 * Math.cos(t * (1.3 + i * 0.28) + i * 2.1);
      const d = Math.hypot((n.nx - px) * 1.5, n.ny - py);
      const glow = Math.max(0, 1 - d / 0.28);
      if (glow > 0.03) {
        const c = hslToRgb(colors[i], 0.95, 0.52);
        rr += c.r * glow;
        gg += c.g * glow;
        bb += c.b * glow;
      }
    }
    return { r: clampByte(rr), g: clampByte(gg), b: clampByte(bb) };
  }),

  anim('or-moving-panes', 'Moving Panes', (n, _m, t) => {
    const p1 = (t * 0.45) % 1;
    const p2 = 1 - ((t * 0.35) % 1);
    const hit1 = Math.abs(n.nx - p1) < 0.22;
    const hit2 = Math.abs(n.nx - p2) < 0.22;
    if (hit1 && hit2) return { r: 245, g: 245, b: 255 };
    if (hit1) return { r: 0, g: 215, b: 255 };
    if (hit2) return { r: 245, g: 55, b: 195 };
    return { r: 10, g: 14, b: 26 };
  }),

  anim('or-rotating-rainbow', 'Rotating Rainbow', (n, _m, t) => {
    const angle = (Math.atan2(n.ny - 0.5, n.nx - 0.5) * 180) / Math.PI;
    return hslToRgb(wrap360(angle * 2 - t * 180), 0.95, 0.5);
  }),

  anim('or-sequence', 'Sequence', (n, _m, t) => {
    const palette = [
      { r: 239, g: 68, b: 68 },
      { r: 245, g: 158, b: 11 },
      { r: 16, g: 185, b: 129 },
      { r: 59, g: 130, b: 246 },
      { r: 168, g: 85, b: 247 },
      { r: 239, g: 68, b: 68 }
    ];
    return lerpStops(palette, ((t * 0.35 + n.nx * 0.08) % 1));
  }),

  anim('or-smooth-blink', 'Smooth Blink', (n, _m, t) => {
    const leftSide = n.nx < 0.5;
    const wave = Math.sin(t * 2.6 + (leftSide ? 0 : Math.PI)) * 0.5 + 0.5;
    return hslToRgb(leftSide ? 190 : 325, 0.92, 0.06 + wave * 0.46);
  }),

  anim('or-stack', 'Stack', (n, meta, t) => {
    const rows = Math.max(1, meta?.rowCount || 5);
    const r = normRow(n, meta, rows);
    const totalCols = 15;
    const progress = ((t * 0.42) % 1) * (rows + 1);
    const stackedRows = Math.floor(progress);
    const activeDropY = Math.floor(((progress - stackedRows) * (rows - stackedRows)));
    const col = Math.floor(n.nx * totalCols);
    const isStacked = (rows - 1 - r) < stackedRows;
    const isFalling = r === activeDropY && ((col + Math.floor(t * 4)) % 3 === 0);
    if (isStacked || isFalling) return hslToRgb(wrap360(col * 22 + t * 35), 0.95, 0.52);
    return { r: 8, g: 10, b: 18 };
  }),

  anim('or-sunrise', 'Sunrise', (n, _m, t) => {
    const phase = (Math.sin(t * 0.65 - Math.PI / 2) * 0.5 + 0.5);
    const sky = lerpStops([
      { r: 8, g: 12, b: 36 },
      { r: 140, g: 24, b: 62 },
      { r: 245, g: 118, b: 26 },
      { r: 255, g: 224, b: 120 }
    ], Math.max(0, Math.min(1, phase * 1.15 - n.ny * 0.25)));
    return sky;
  }),

  anim('or-swap', 'Swap', (n, _m, t) => {
    const blend = Math.sin(t * 2.0) * 0.5 + 0.5;
    const sideT = n.nx < 0.5 ? blend : 1 - blend;
    return lerpStops([
      { r: 14, g: 165, b: 233 },
      { r: 244, g: 63, b: 94 }
    ], sideT);
  })
]);
