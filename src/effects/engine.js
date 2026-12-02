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

function evaluateFourZoneProjection(pattern, layout, br, timeSec) {
  const buckets = Array.from({ length: 4 }, () => ({
    sumR: 0, sumG: 0, sumB: 0, count: 0,
    peakR: 0, peakG: 0, peakB: 0, peakScore: -1
  }));
  for (const keyNode of layout.nodes) {
    const c = pattern.render(keyNode, layout.meta, timeSec);
    const r = c?.r || 0;
    const g = c?.g || 0;
    const b = c?.b || 0;
    const z = Math.max(0, Math.min(3, keyNode.ledIndex ?? Math.floor((keyNode.nx ?? 0.5) * 4)));
    const bucket = buckets[z];
    bucket.sumR += r;
    bucket.sumG += g;
    bucket.sumB += b;
    bucket.count++;
    const score = r + g + b;
    if (score > bucket.peakScore) {
      bucket.peakScore = score;
      bucket.peakR = r;
      bucket.peakG = g;
      bucket.peakB = b;
    }
  }

  const out = {};
  for (const zoneNode of layout.nodes) {
    const z = Math.max(0, Math.min(3, zoneNode.ledIndex ?? 0));
    const bucket = buckets[z];
    const cnt = Math.max(1, bucket.count);
    const avgR = bucket.sumR / cnt;
    const avgG = bucket.sumG / cnt;
    const avgB = bucket.sumB / cnt;
    // Blend zone average with peak key highlight so single-row/cross/WASD patterns stay visible on 4-zone boards
    const r = avgR * 0.4 + bucket.peakR * 0.6;
    const g = avgG * 0.4 + bucket.peakG * 0.6;
    const b = avgB * 0.4 + bucket.peakB * 0.6;
    out[zoneNode.id] = {
      r: clampByte(r * br),
      g: clampByte(g * br),
      b: clampByte(b * br)
    };
  }
  return out;
}

/**
 * Evaluate a pattern function across any LayoutDescriptor and return Record<nodeId, { r, g, b }>.
 */
export function evaluatePattern(pattern, layout, { brightness = 1, timeSec = 0 } = {}) {
  const br = Math.max(0, Math.min(1, brightness));
  if (layout.id === 'laptop-4zone') {
    return evaluateFourZoneProjection(pattern, layout, br, timeSec);
  }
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

const TEST_ZONE_PALETTE = [
  { r: 255, g: 0, b: 0 },
  { r: 0, g: 255, b: 0 },
  { r: 0, g: 0, b: 255 },
  { r: 255, g: 200, b: 0 }
];

/**
 * Build a distinct diagnostic RGB frame matching 4-zone vs per-key/zone layouts.
 */
export function buildTestRgbFrame(layout) {
  const out = {};
  if (!layout?.nodes?.length) return out;
  const is4Zone = layout.id === 'laptop-4zone' || layout.chassis?.modeKind === '4zone';
  layout.nodes.forEach((node, idx) => {
    const slot = is4Zone ? Math.max(0, Math.min(3, node.ledIndex ?? 0)) : (idx % 3);
    out[node.id] = { ...TEST_ZONE_PALETTE[slot] };
  });
  return out;
}

export { hslToRgb };
