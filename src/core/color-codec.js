// SPDX-License-Identifier: GPL-2.0-only

export const VALID_COLOR_ORDERS = Object.freeze(['RGB', 'GRB', 'BGR']);

/**
 * Clamp a numeric value to an integer byte in [0, 255].
 */
export function clampByte(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

/**
 * Reorder an RGB triplet according to the device's expected wire channel order.
 */
export function mapChannelTuple(r, g, b, colorOrder = 'RGB') {
  const cr = clampByte(r);
  const cg = clampByte(g);
  const cb = clampByte(b);
  switch (colorOrder) {
    case 'GRB': return [cg, cr, cb];
    case 'BGR': return [cb, cg, cr];
    case 'RGB':
    default:    return [cr, cg, cb];
  }
}

/**
 * Convert #RRGGBB hex string into { r, g, b } byte channels.
 */
export function hexToRgb(hex) {
  const clean = String(hex || '#000000').replace('#', '');
  const n = parseInt(clean.length === 3
    ? clean.split('').map(c => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6), 16);
  if (!Number.isFinite(n)) return { r: 0, g: 0, b: 0 };
  return {
    r: (n >> 16) & 0xff,
    g: (n >> 8) & 0xff,
    b: n & 0xff
  };
}

/**
 * Convert { r, g, b } channels into a lowercase #rrggbb hex string.
 */
export function rgbToHex(r, g, b) {
  return '#' + [clampByte(r), clampByte(g), clampByte(b)]
    .map(v => v.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Convert #RRGGBB hex into 0..255 scaled { h, s, v } bytes for hardware FX packets.
 */
export function hexToHsv(hex) {
  const { r: rb, g: gb, b: bb } = hexToRgb(hex);
  const r = rb / 255;
  const g = gb / 255;
  const b = bb / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const s = max === 0 ? 0 : d / max;
  let h = 0;

  if (d !== 0) {
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }

  return {
    h: Math.round(h * 255),
    s: Math.round(s * 255),
    v: Math.round(max * 255)
  };
}

/**
 * Convert HSV ([0..1] floats) into lowercase #rrggbb hex.
 */
export function hsvToHex(h, s, v) {
  const hh = ((h % 1) + 1) % 1;
  const i = Math.floor(hh * 6);
  const f = hh * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  let r = 0, g = 0, b = 0;
  switch (i % 6) {
    case 0: r = v; g = t; b = p; break;
    case 1: r = q; g = v; b = p; break;
    case 2: r = p; g = v; b = t; break;
    case 3: r = p; g = q; b = v; break;
    case 4: r = t; g = p; b = v; break;
    case 5: r = v; g = p; b = q; break;
  }
  return rgbToHex(r * 255, g * 255, b * 255);
}

/**
 * Convert HSL (h in degrees, s and l in [0..1]) into { r, g, b } bytes.
 */
export function hslToRgb(hDeg, s, l) {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  if (s <= 0) {
    const v = clampByte(l * 255);
    return { r: v, g: v, b: v };
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return {
    r: clampByte(hue2rgb(h + 1 / 3) * 255),
    g: clampByte(hue2rgb(h) * 255),
    b: clampByte(hue2rgb(h - 1 / 3) * 255)
  };
}

/**
 * Compute WCAG relative luminance in [0..1] for adaptive keycap label contrast.
 */
export function relativeLuminance(r, g, b) {
  const toLinear = (c) => {
    const v = clampByte(c) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Return true when an LED background color is bright enough to require dark text.
 */
export function needsDarkText(r, g, b) {
  return relativeLuminance(r, g, b) > 0.36;
}
