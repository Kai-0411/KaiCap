// SPDX-License-Identifier: GPL-2.0-only

import { clampByte, hslToRgb } from '../core/color-codec.js';

/**
 * Return normalized row index in [0..buckets-1] across 4-row mice, 5-row 60%, or 6-row TKL/104% boards.
 */
export function normRow(node, meta, buckets = 5) {
  const denom = Math.max(1, (meta?.rowCount || 1) - 1);
  const ratio = Math.max(0, Math.min(1, (node.row || 0) / denom));
  return Math.round(ratio * (buckets - 1));
}

/**
 * Hash a canonical node ID string into a deterministic 0..1 float.
 */
export function hashId(id) {
  let h = 2166136261;
  const s = String(id);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/**
 * Linearly interpolate between an array of { r, g, b } palette stops at t in [0, 1].
 */
export function lerpStops(stops, t) {
  const clamped = Math.max(0, Math.min(1, t));
  if (stops.length === 1) return stops[0];
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const a = stops[idx];
  const b = stops[idx + 1];
  return {
    r: clampByte(a.r + (b.r - a.r) * frac),
    g: clampByte(a.g + (b.g - a.g) * frac),
    b: clampByte(a.b + (b.b - a.b) * frac)
  };
}

/**
 * Evaluate a pattern function across any LayoutDescriptor and return Record<nodeId, { r, g, b }>.
 */
export function evaluatePattern(pattern, layout, { brightness = 1, timeSec = 0 } = {}) {
  const br = Math.max(0, Math.min(1, brightness));
  const out = {};
  for (const node of layout.nodes) {
    const c = pattern.render(node, layout.meta, timeSec);
    out[node.id] = {
      r: clampByte((c?.r || 0) * br),
      g: clampByte((c?.g || 0) * br),
      b: clampByte((c?.b || 0) * br)
    };
  }
  return out;
}

/**
 * Sample 3 representative RGB stops from a pattern for quiet visual card pips.
 */
export function samplePatternStops(pattern, layout) {
  const cols = evaluatePattern(pattern, layout, { brightness: 1, timeSec: 0 });
  const ids = layout.nodes.map(n => n.id);
  if (ids.length === 0) return [{ r: 40, g: 40, b: 45 }, { r: 40, g: 40, b: 45 }, { r: 40, g: 40, b: 45 }];
  return [
    cols[ids[0]],
    cols[ids[Math.floor(ids.length / 2)]],
    cols[ids[ids.length - 1]]
  ];
}

export { hslToRgb };
