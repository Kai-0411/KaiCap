// SPDX-License-Identifier: GPL-2.0-only

import { hexToRgb, hsvToHex, clampByte } from '../core/color-codec.js';
import { hashId, normRow } from './engine.js';

const SPEED_SCALE = [0.45, 0.85, 1.35, 2.0, 2.9];
const BRIGHT_SCALE = [0.18, 0.38, 0.6, 0.82, 1.0];
const CYCLE_HUES = [0, 42, 120, 178, 228, 285, 330];
const METEOR_LANES = [
  { period: 2.35, speed: 0.56, tail: 0.21, hueStep: 47 },
  { period: 2.85, speed: 0.65, tail: 0.19, hueStep: 83 },
  { period: 3.35, speed: 0.49, tail: 0.22, hueStep: 131 }
];

function hsvDeg(hDeg, s = 1, v = 1) {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  return hexToRgb(hsvToHex(h, s, v));
}

function getAspectYScale(layout) {
  const w = layout?.meta?.width;
  const h = layout?.meta?.height;
  if (w > 0 && h > 0) {
    return Math.min(1, Math.max(0.25, h / w));
  }
  return 0.36;
}

function isReactiveLabel(label) {
  return (label.includes('trigger')
    || label.includes('reactive')
    || label.includes('type')
    || label.includes('ripple')
    || label.includes('heatmap')
    || label.includes('sudoku'))
    && !label.includes('alpha mod');
}

function buildAutoTriggers(t, nodes) {
  const period = 0.85;
  const slot = Math.floor(t / period);
  const out = [];
  for (let offset = 0; offset < 3; offset++) {
    const s = slot - offset;
    if (s < 0) continue;
    const ageSec = (t - s * period) * 0.9;
    if (ageSec > 1.35) continue;
    const pick = nodes[(s * 17 + 5) % nodes.length];
    out.push({
      id: pick.id,
      nx: pick.nx ?? 0.5,
      ny: pick.ny ?? 0.5,
      ageSec,
      hue: (s * 67) % 360
    });
  }
  return out;
}

/**
 * Evaluate a visual sidebar preview frame approximating an onboard Hardware FX mode.
 */
export function evaluateHardwarePreview(cfg, layout, timeSec = 0, { triggers = null, customColors = null } = {}) {
  const label = String(cfg?.modeLabel || '').toLowerCase();
  const isMulti = cfg?.colorMode === 0 || cfg?.colorHex === 'multi';
  const baseRgb = !isMulti && cfg?.colorHex ? hexToRgb(cfg.colorHex) : { r: 59, g: 130, b: 246 };
  const spdIdx = Math.max(0, Math.min(4, Math.round(Number(cfg?.speed ?? 2))));
  const brIdx = Math.max(0, Math.min(4, Math.round(Number(cfg?.brightness ?? 4))));
  const spd = SPEED_SCALE[spdIdx] ?? 1.35;
  const br = BRIGHT_SCALE[brIdx] ?? 1.0;
  const t = timeSec * spd;
  const out = {};

  if (!layout?.nodes?.length) return out;

  if (/\boff\b/.test(label)) {
    for (const node of layout.nodes) out[node.id] = { r: 0, g: 0, b: 0 };
    return out;
  }

  if (label.includes('userlight') || label.includes('custom') || label.includes('direct')) {
    for (const node of layout.nodes) {
      const c = customColors?.[node.id];
      if (c) {
        out[node.id] = {
          r: clampByte(c.r * br),
          g: clampByte(c.g * br),
          b: clampByte(c.b * br)
        };
      } else {
        const rgb = isMulti ? hsvDeg((node.nx ?? 0.5) * 280 + (node.ny ?? 0.5) * 40, 1, 1) : baseRgb;
        out[node.id] = {
          r: clampByte(rgb.r * br * 0.45),
          g: clampByte(rgb.g * br * 0.45),
          b: clampByte(rgb.b * br * 0.45)
        };
      }
    }
    return out;
  }

  const needsTrigger = isReactiveLabel(label);
  const triggerList = Array.isArray(triggers) && triggers.length > 0
    ? triggers
    : (needsTrigger ? buildAutoTriggers(t, layout.nodes) : null);

  const yScale = getAspectYScale(layout);
  const rowBuckets = Math.max(1, Math.min(6, layout.meta?.rowCount || 1));
  const rainCols = Math.max(8, Math.round(layout.meta?.colCount || 14));
  const isStrip = layout.kind === 'ledstrip';

  for (let i = 0; i < layout.nodes.length; i++) {
    const node = layout.nodes[i];
    const nx = node.nx ?? 0.5;
    const ny = node.ny ?? 0.5;
    let factor = 1;
    let rgb = baseRgb;

    if (label.includes('static') || label.includes('solid')) {
      rgb = isMulti ? hsvDeg(nx * 300 + ny * 40, 1, 1) : baseRgb;
      factor = 1;
    } else if (label.includes('alpha mod')) {
      const role = node.keyRole || node.role;
      const isMod = role === 'mod' || role === 'space';
      if (isMulti) {
        rgb = isMod ? hsvDeg(200 + t * 20, 0.9, 1) : hsvDeg(32 + t * 20, 0.9, 1);
      } else {
        const baseTint = baseRgb;
        factor = isMod ? 0.52 : 1.0;
        rgb = baseTint;
      }
    } else if (label === 'spin' || label.includes('breath') || label.includes('pulse')) {
      // Spin cycles color each breath; multi-color Breath shows rainbow zones or breathes selected color
      const speedMul = label === 'spin' ? 2.2 : 1.85;
      const cycle = (t * speedMul) / (Math.PI * 2);
      const cycleIdx = Math.floor(cycle);
      factor = Math.pow(0.5 - 0.5 * Math.cos(t * speedMul), 1.6);
      if (label === 'spin' || label.includes('random')) {
        const hue = CYCLE_HUES[((cycleIdx % CYCLE_HUES.length) + CYCLE_HUES.length) % CYCLE_HUES.length];
        rgb = hsvDeg(hue + (label === 'spin' ? nx * 24 : 0), 1, 1);
      } else if (isMulti) {
        rgb = hsvDeg(nx * 280, 1, 1);
      }
    } else if (label.includes('spectrum') || label.includes('color cycle') || label.includes('color shift') || label.includes('cycle all') || label.includes('hue cycle') || label === 'smooth') {
      rgb = hsvDeg(t * 58, 1, 1);
      factor = 1;
    } else if (label.includes('wave left') || label.includes('right → left') || label.includes('right to left')) {
      if (isMulti) {
        rgb = hsvDeg(nx * 280 + ny * 35 + t * 145, 1, 1);
        factor = 1;
      } else {
        factor = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(nx * 6.2 + t * 3.1));
      }
    } else if (label.includes('swing') || label.includes('visor')) {
      const sway = Math.sin(t * 2.0);
      if (label.includes('visor')) {
        const center = 0.5 + 0.48 * sway;
        const d = Math.abs(nx - center);
        factor = d < 0.2 ? Math.pow(1 - d / 0.2, 1.3) : 0.05;
        rgb = isMulti ? hsvDeg(t * 90 + nx * 120, 1, 1) : baseRgb;
      } else {
        // Swing is a left-right sweep; rainbow hues stay spread across the keys.
        const beam = 0.5 + 0.46 * sway;
        const dist = Math.abs(nx - beam);
        factor = 0.12 + 0.88 * Math.pow(Math.max(0, 1 - dist / 0.42), 1.5);
        rgb = isMulti ? hsvDeg(nx * 300 + ny * 40, 1, 1) : baseRgb;
      }
    } else if (label.includes('spiral') || label.includes('swirl') || label.includes('wheel') || label.includes('circle') || label.includes('hurricane')) {
      const angle = Math.atan2((ny - 0.5) * yScale, nx - 0.5);
      const deg = (angle / (Math.PI * 2)) * 360 + t * 145;
      if (isMulti) {
        rgb = hsvDeg(deg, 1, 1);
        factor = 1;
      } else {
        const wedge = Math.sin(angle * 2 - t * 3.4);
        factor = 0.16 + 0.84 * (0.5 + 0.5 * wedge);
      }
    } else if (label.includes('cross')) {
      // MK1300 Cross: diagonal stream flowing from top-left corner (0,0) toward bottom-right (1,1)
      const diag = nx * 0.62 + ny * 0.38;
      if (isMulti) {
        rgb = hsvDeg(diag * 310 - t * 155, 1, 1);
        factor = 1;
      } else {
        factor = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(diag * 7.5 - t * 3.2));
      }
    } else if (label.includes('sudoku')) {
      // MK1300 Sudoku: keypress splash lighting the pressed key and its nearby neighbor cluster
      let maxF = 0;
      let bestHue = 200;
      for (const trig of triggerList || []) {
        if (trig.ageSec < 0 || trig.ageSec > 1.05) continue;
        const dist = Math.hypot(nx - trig.nx, (ny - trig.ny) * yScale);
        if (dist <= 0.19) {
          const spatial = Math.exp(-Math.pow(dist / 0.088, 2));
          const fade = Math.max(0, 1 - trig.ageSec / 1.0);
          const splash = spatial * fade;
          if (splash > maxF) {
            maxF = splash;
            bestHue = trig.hue ?? 200;
          }
        }
      }
      factor = maxF;
      rgb = isMulti ? hsvDeg(bestHue + nx * 55, 1, 1) : baseRgb;
    } else if (label.includes('heatmap')) {
      let heatF = 0;
      for (const trig of triggerList || []) {
        if (trig.ageSec < 0 || trig.ageSec > 1.35) continue;
        const dist = Math.hypot(nx - trig.nx, (ny - trig.ny) * yScale);
        const core = Math.exp(-Math.pow(dist / 0.10, 2)) * Math.max(0, 1 - trig.ageSec / 1.35);
        heatF = Math.min(1, heatF + core);
      }
      factor = heatF;
      rgb = isMulti ? hsvDeg(240 - heatF * 240, 1, 1) : baseRgb;
    } else if (label.includes('bloom') || label.includes('ripple') || label.includes('spread')) {
      if (label.includes('trigger') || label.includes('reactive') || label.includes('ripple')) {
        let maxF = 0;
        let bestHue = 200;
        const isReverse = label.includes('reverse');
        for (const trig of triggerList || []) {
          if (trig.ageSec < 0 || trig.ageSec > 1.2) continue;
          const dist = Math.hypot(nx - trig.nx, (ny - trig.ny) * yScale);
          const radius = isReverse ? Math.max(0, 0.72 - trig.ageSec * 0.75) : (trig.ageSec * 0.78);
          const ring = Math.exp(-Math.pow((dist - radius) / 0.10, 2)) * Math.max(0, 1 - trig.ageSec / 1.2);
          if (ring > maxF) {
            maxF = ring;
            bestHue = trig.hue ?? 200;
          }
        }
        factor = maxF;
        rgb = isMulti ? hsvDeg(bestHue + nx * 80, 1, 1) : baseRgb;
      } else {
        const dist = Math.hypot(nx - 0.5, (ny - 0.5) * yScale * 1.4);
        if (isMulti) {
          rgb = hsvDeg(dist * 340 - t * 160, 1, 1);
          factor = 1;
        } else {
          factor = 0.16 + 0.84 * (0.5 + 0.5 * Math.sin(dist * 11 - t * 3.5));
        }
      }
    } else if (label.includes('reactive line')) {
      let maxF = 0;
      let bestHue = 200;
      for (const trig of triggerList || []) {
        if (trig.ageSec < 0 || trig.ageSec > 1.0) continue;
        if (Math.abs(ny - trig.ny) <= 0.13) {
          const d = Math.abs(nx - trig.nx);
          const beamX = trig.ageSec * 1.15;
          const ring = Math.exp(-Math.pow((d - beamX) / 0.12, 2)) * Math.max(0, 1 - trig.ageSec / 1.0);
          if (ring > maxF) {
            maxF = ring;
            bestHue = trig.hue ?? 200;
          }
        }
      }
      factor = maxF;
      rgb = isMulti ? hsvDeg(bestHue + nx * 70, 1, 1) : baseRgb;
    } else if (label.includes('up-down') || label.includes('vertical')) {
      const wave = Math.sin(t * 1.9);
      if (isMulti) {
        rgb = hsvDeg(ny * 260 + wave * 130 + t * 40, 1, 1);
        factor = 1;
      } else {
        factor = 0.16 + 0.84 * (0.5 + 0.5 * Math.sin(ny * 6.5 - t * 3.0));
      }
    } else if (label.includes('rain') || label.includes('digital')) {
      const colBucket = Math.round(nx * rainCols);
      const speedVar = 0.75 + ((colBucket * 37) % 10) * 0.05;
      const offset = (colBucket * 0.618) % 1;
      const dropY = (t * 0.95 * speedVar + offset) % 1.62;
      const distBelowHead = dropY - ny;
      factor = (distBelowHead >= 0 && distBelowHead < 0.52) ? Math.pow(1 - distBelowHead / 0.52, 1.45) : 0;
      rgb = isMulti ? hsvDeg((colBucket * 43 + ny * 60 + t * 35) % 360, 1, 1) : baseRgb;
    } else if (label.includes('meteor') || label.includes('current') || label.includes('quicksand')) {
      // MK1300 Meteor: staggered short shooting stars streaking left-to-right per row over black
      const rowIdx = rowBuckets > 1 ? normRow(node, layout.meta, rowBuckets) : 0;
      let meteorFactor = 0;
      let meteorHue = 200;
      for (let l = 0; l < METEOR_LANES.length; l++) {
        const lane = METEOR_LANES[l];
        const phaseHash = hashId(`meteor:${rowIdx}:${l}`);
        const localT = t * lane.speed + phaseHash * lane.period;
        const cycleIdx = Math.floor(localT / lane.period);
        const prog = localT - cycleIdx * lane.period;
        const headX = prog * 0.56 - 0.03;
        const distBehindHead = headX - nx;
        if (distBehindHead >= 0 && distBehindHead < lane.tail) {
          const f = Math.pow(1 - distBehindHead / lane.tail, 1.85);
          if (f > meteorFactor) {
            meteorFactor = f;
            meteorHue = (cycleIdx * lane.hueStep + rowIdx * 58 + phaseHash * 180) % 360;
          }
        }
      }
      factor = meteorFactor;
      rgb = isMulti ? hsvDeg(meteorHue, 1, 1) : baseRgb;
    } else if (label.includes('trigger') || label.includes('reactive') || label.includes('type')) {
      let maxF = 0;
      let bestHue = 200;
      for (const trig of triggerList || []) {
        if (trig.ageSec < 0 || trig.ageSec > 1.0) continue;
        const isSelf = trig.id === node.id || (Math.abs(nx - trig.nx) < 0.06 && Math.abs(ny - trig.ny) < 0.12);
        if (isSelf) {
          const glow = Math.max(0, 1 - trig.ageSec / 0.85);
          if (glow > maxF) {
            maxF = glow;
            bestHue = trig.hue ?? 200;
          }
        }
      }
      factor = maxF;
      rgb = isMulti ? hsvDeg(bestHue, 1, 1) : baseRgb;
    } else if (label.includes('star') || label.includes('accumulate')) {
      const h1 = hashId(node.id);
      const h2 = hashId(`${node.id}:star`);
      const pulse = Math.sin(t * (1.4 + h1 * 1.8) + h2 * Math.PI * 2);
      factor = pulse > 0.15 ? Math.pow((pulse - 0.15) / 0.85, 1.2) : 0;
      rgb = isMulti ? hsvDeg(h1 * 360 + t * 40, 1, 1) : baseRgb;
    } else if (label.includes('tide')) {
      // MK1300 Tide: arched ocean wave rising bottom-to-top, holding full, then ebbing to dark
      const phase = t * 0.28;
      const cycleIdx = Math.floor(phase);
      const u = ((phase % 1) + 1) % 1;
      const pulse = 0.5 - 0.5 * Math.cos(u * Math.PI * 2);
      const level = 1.55 * Math.pow(pulse, 0.8) - 0.18;
      const arch = 0.18 * Math.sin(nx * Math.PI);
      const fromBottom = isStrip ? (1 - Math.sin(nx * Math.PI) * 0.92) : ((1 - ny) - arch);
      const raw = Math.max(0, Math.min(1, (level - fromBottom) / 0.36));
      factor = raw * raw * (3 - 2 * raw);
      rgb = isMulti ? hsvDeg(cycleIdx * 52 + ny * 90 + nx * 45, 1, 1) : baseRgb;
    } else if (label.includes('flash')) {
      factor = Math.sin(t * 8) > 0 ? 1 : 0;
      rgb = isMulti ? hsvDeg(Math.floor(t * 4) * 65, 1, 1) : baseRgb;
    } else {
      if (isMulti) {
        rgb = hsvDeg(nx * 280 + ny * 35 - t * 145, 1, 1);
        factor = 1;
      } else {
        factor = 0.2 + 0.8 * (0.5 + 0.5 * Math.sin(nx * 6.2 - t * 3.1));
      }
    }

    out[node.id] = {
      r: clampByte(rgb.r * br * factor),
      g: clampByte(rgb.g * br * factor),
      b: clampByte(rgb.b * br * factor)
    };
  }

  return out;
}
