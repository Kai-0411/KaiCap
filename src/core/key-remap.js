// SPDX-License-Identifier: GPL-2.0-only

const DRIVER_KEYMAP_PREFIX = 'kaicap:driver-keymaps:v1:';

export const MAX_HARDWARE_SLOT = 511;

/**
 * OpenRGB EVision / Sonix 6x23 matrix slot table (from RGBController_EVisionKeyboard.cpp).
 */
const EVISION_SLOT_BY_ID = {
  ESC: 0, F1: 1, F2: 2, F3: 3, F4: 4, F5: 5, F6: 6, F7: 7, F8: 8, F9: 9, F10: 10, F11: 11, F12: 12,
  PRTSC: 14, SCRLK: 15, PAUSE: 16,
  GRV: 21, '1': 22, '2': 23, '3': 24, '4': 25, '5': 26, '6': 27, '7': 28, '8': 29, '9': 30, '0': 31,
  MINUS: 32, EQUAL: 33, BSPC: 34, INS: 35, HOME: 36, PGUP: 37, NMLK: 38, KP_DIV: 39, KP_MUL: 40, KP_MIN: 41,
  TAB: 42, Q: 43, W: 44, E: 45, R: 46, T: 47, Y: 48, U: 49, I: 50, O: 51, P: 52, LBRC: 53, RBRC: 54, BSLS: 55,
  DEL: 56, END: 57, PGDN: 58, KP_7: 59, KP_8: 60, KP_9: 61, KP_PLUS: 62,
  CAPS: 63, A: 64, S: 65, D: 66, F: 67, G: 68, H: 69, J: 70, K: 71, L: 72, SCLN: 73, QUOT: 74, ENTER: 76,
  KP_4: 80, KP_5: 81, KP_6: 82,
  LSHIFT: 84, Z: 86, X: 87, C: 88, V: 89, B: 90, N: 91, M: 92, COMM: 93, DOT: 94, SLSH: 95, RSHIFT: 97,
  UP: 99, KP_1: 101, KP_2: 102, KP_3: 103, KP_ENTER: 104,
  LCTRL: 105, LWIN: 106, LALT: 107, SPACE: 108, RALT: 109, MENU: 110, FN: 111, RCTRL: 113,
  LEFT: 119, DOWN: 120, RIGHT: 121, KP_0: 123, KP_DOT: 124
};

/**
 * OpenRGB Corsair K70 / K95 / Strafe hardware LED indices (from RGBController_CorsairPeripheral.cpp).
 */
const CORSAIR_SLOT_BY_ID = {
  ESC: 0, GRV: 1, TAB: 2, CAPS: 3, LSHIFT: 4, LCTRL: 5, F12: 6, EQUAL: 7, KP_7: 9,
  F1: 12, '1': 13, Q: 14, A: 15, LWIN: 17, PRTSC: 18, KP_8: 21,
  F2: 24, '2': 25, W: 26, S: 27, Z: 28, LALT: 29, SCRLK: 30, BSPC: 31, KP_9: 33,
  F3: 36, '3': 37, E: 38, D: 39, X: 40, PAUSE: 42, DEL: 43,
  F4: 48, '4': 49, R: 50, F: 51, C: 52, SPACE: 53, INS: 54, END: 55, KP_4: 57,
  F5: 60, '5': 61, T: 62, G: 63, V: 64, HOME: 66, PGDN: 67, KP_5: 69,
  F6: 72, '6': 73, Y: 74, H: 75, B: 76, PGUP: 78, RSHIFT: 79, NMLK: 80, KP_6: 81,
  F7: 84, '7': 85, U: 86, J: 87, N: 88, RALT: 89, RBRC: 90, RCTRL: 91, KP_DIV: 92, KP_1: 93,
  F8: 96, '8': 97, I: 98, K: 99, M: 100, RWIN: 101, BSLS: 102, UP: 103, KP_MUL: 104, KP_2: 105,
  F9: 108, '9': 109, O: 110, L: 111, COMM: 112, MENU: 113, LEFT: 115, KP_MIN: 116, KP_3: 117,
  F10: 120, '0': 121, P: 122, SCLN: 123, DOT: 124, ENTER: 126, DOWN: 127, KP_PLUS: 128, KP_0: 129,
  F11: 132, MINUS: 133, LBRC: 134, QUOT: 135, SLSH: 136, FN: 137, RIGHT: 139, KP_ENTER: 140, KP_DOT: 141
};

export const MATRIX_PRESETS = Object.freeze([
  { id: 'default', label: 'Driver default' },
  { id: 'evision-matrix', label: 'OpenRGB EVision / Sonix 6x23' },
  { id: 'wooting-60-21-118', label: 'Wooting 60HE / MK1300 Slots (21..118)' },
  { id: 'corsair-planar', label: 'OpenRGB Corsair K70 / Strafe Planar' }
]);

/**
 * Default hardware LED slot index for a layout node under a given driver.
 */
export function getDefaultSlotForNode(node, index, driver = null) {
  if (driver?.slotMode === 'ledIndex' && Number.isInteger(node?.ledIndex)) {
    return node.ledIndex;
  }
  return index;
}

/**
 * Validate and sanitize a single-layout nodeId -> hardwareSlot map.
 */
export function sanitizeKeyMap(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean = {};
  for (const [nodeId, val] of Object.entries(raw)) {
    if (!nodeId || val === null || val === undefined || val === '') continue;
    const slot = Math.round(Number(val));
    if (Number.isFinite(slot) && slot >= 0 && slot <= MAX_HARDWARE_SLOT) {
      clean[String(nodeId)] = slot;
    }
  }
  return clean;
}

/**
 * Validate and sanitize per-layout keyMaps object { [layoutId]: { [nodeId]: slot } }.
 */
export function sanitizeKeyMapsByLayout(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [layoutId, map] of Object.entries(raw)) {
    if (!layoutId) continue;
    const cleanMap = sanitizeKeyMap(map);
    if (Object.keys(cleanMap).length > 0) {
      out[String(layoutId)] = cleanMap;
    }
  }
  return out;
}

/**
 * Build an explicit slot override map from a named built-in matrix preset.
 */
export function buildPresetKeyMap(presetId, layout, driver = null) {
  if (!layout?.nodes || presetId === 'default') return {};

  const out = {};
  layout.nodes.forEach((node, idx) => {
    const def = getDefaultSlotForNode(node, idx, driver);
    let slot = def;
    if (presetId === 'evision-matrix') {
      slot = EVISION_SLOT_BY_ID[node.id] ?? def;
    } else if (presetId === 'wooting-60-21-118') {
      slot = Number.isInteger(node.ledIndex) ? node.ledIndex : def;
    } else if (presetId === 'corsair-planar') {
      slot = CORSAIR_SLOT_BY_ID[node.id] ?? def;
    }
    if (slot !== def && slot >= 0 && slot <= MAX_HARDWARE_SLOT) {
      out[node.id] = slot;
    }
  });
  return out;
}

/**
 * Resolve every layout node's effective hardware slot index.
 */
export function resolveEffectiveSlots(layout, keyMap = null, driver = null) {
  const safeMap = keyMap ? sanitizeKeyMap(keyMap) : {};
  const entries = [];
  layout.nodes.forEach((node, idx) => {
    const defaultSlot = getDefaultSlotForNode(node, idx, driver);
    const effectiveSlot = safeMap[node.id] !== undefined ? safeMap[node.id] : defaultSlot;
    entries.push({
      node,
      index: idx,
      defaultSlot,
      effectiveSlot,
      overridden: safeMap[node.id] !== undefined && safeMap[node.id] !== defaultSlot
    });
  });
  return entries;
}

/**
 * Find all logical layout node IDs currently assigned to a given hardware slot.
 */
export function findLogicalNodesForSlot(slotIndex, layout, keyMap = null, driver = null) {
  const target = Math.round(Number(slotIndex));
  if (!Number.isFinite(target) || target < 0 || !layout?.nodes) return [];
  return resolveEffectiveSlots(layout, keyMap, driver)
    .filter(e => e.effectiveSlot === target)
    .map(e => e.node.id);
}

/**
 * Transform (colorsById, layout) so driver.setLeds writes logical key colors
 * to their user-remapped physical LED wire slots without duplicating remap logic in drivers.
 */
export function remapFrameForDevice(colorsById, layout, keyMap = null, driver = null) {
  if (!layout?.nodes || !keyMap || Object.keys(keyMap).length === 0) {
    return { colorsById, layout, active: false };
  }

  const safeMap = sanitizeKeyMap(keyMap);
  if (Object.keys(safeMap).length === 0) {
    return { colorsById, layout, active: false };
  }

  if (driver?.slotMode === 'ledIndex') {
    let maxSlot = layout.meta?.totalLedSlots ? layout.meta.totalLedSlots - 1 : 0;
    const remappedNodes = layout.nodes.map((node, idx) => {
      const targetSlot = safeMap[node.id] ?? getDefaultSlotForNode(node, idx, driver);
      if (targetSlot > maxSlot) maxSlot = targetSlot;
      return targetSlot === node.ledIndex ? node : { ...node, ledIndex: targetSlot };
    });
    return {
      colorsById,
      layout: {
        ...layout,
        meta: { ...layout.meta, totalLedSlots: Math.max(layout.meta?.totalLedSlots || 0, maxSlot + 1) },
        nodes: remappedNodes
      },
      active: true
    };
  }

  let maxSlot = Math.max(0, layout.nodes.length - 1);
  const slotToColor = new Map();

  layout.nodes.forEach((node, idx) => {
    const slot = safeMap[node.id] ?? idx;
    if (slot > maxSlot) maxSlot = slot;
    if (colorsById[node.id]) {
      slotToColor.set(slot, colorsById[node.id]);
    }
  });

  const slotNodes = new Array(maxSlot + 1);
  const slotColors = {};
  for (let s = 0; s <= maxSlot; s++) {
    const id = `__SLOT_${s}`;
    slotNodes[s] = {
      id,
      label: String(s),
      role: 'slot',
      shape: 'rect',
      row: 0,
      col: s,
      ledIndex: s,
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      nx: 0.5,
      ny: 0.5
    };
    const col = slotToColor.get(s);
    if (col) slotColors[id] = col;
  }

  return {
    colorsById: slotColors,
    layout: {
      ...layout,
      meta: { ...layout.meta, totalLedSlots: maxSlot + 1 },
      nodes: slotNodes
    },
    active: true
  };
}

/**
 * Build a direct hardware probe frame that illuminates ONLY physical LED slot `slotIndex`.
 */
export function buildSlotProbeFrame(slotIndex, color, layout, driver = null) {
  const slot = Math.max(0, Math.min(MAX_HARDWARE_SLOT, Math.round(Number(slotIndex) || 0)));
  const rgb = color || { r: 0, g: 229, b: 255 };

  if (driver?.slotMode === 'ledIndex') {
    const probeNode = {
      id: '__PROBE__',
      label: 'Probe',
      role: 'probe',
      shape: 'rect',
      row: 0,
      col: 0,
      ledIndex: slot,
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      nx: 0.5,
      ny: 0.5
    };
    return {
      colorsById: { __PROBE__: rgb },
      layout: {
        ...layout,
        meta: { ...layout.meta, totalLedSlots: Math.max(layout.meta?.totalLedSlots || 0, slot + 1) },
        nodes: [probeNode]
      }
    };
  }

  const maxSlot = Math.max((layout?.nodes?.length || 1) - 1, slot);
  const nodes = new Array(maxSlot + 1);
  for (let s = 0; s <= maxSlot; s++) {
    nodes[s] = {
      id: `__SLOT_${s}`,
      label: String(s),
      role: 'slot',
      shape: 'rect',
      row: 0,
      col: s,
      ledIndex: s,
      x: 0,
      y: 0,
      w: 1,
      h: 1,
      nx: 0.5,
      ny: 0.5
    };
  }
  return {
    colorsById: { [`__SLOT_${slot}`]: rgb },
    layout: {
      ...layout,
      meta: { ...layout.meta, totalLedSlots: maxSlot + 1 },
      nodes
    }
  };
}

function getSafeLocalStorage(storageOverride = null) {
  if (storageOverride) return storageOverride;
  try {
    return typeof globalThis !== 'undefined' && globalThis.localStorage ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

export function loadDriverKeyMaps(driverId, storageOverride = null) {
  const store = getSafeLocalStorage(storageOverride);
  if (!store || !driverId) return {};
  try {
    const raw = store.getItem(`${DRIVER_KEYMAP_PREFIX}${driverId}`);
    return raw ? sanitizeKeyMapsByLayout(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

export function saveDriverKeyMaps(driverId, mapsByLayout, storageOverride = null) {
  const store = getSafeLocalStorage(storageOverride);
  const clean = sanitizeKeyMapsByLayout(mapsByLayout);
  if (!store || !driverId) return clean;
  try {
    if (Object.keys(clean).length === 0) {
      store.removeItem(`${DRIVER_KEYMAP_PREFIX}${driverId}`);
    } else {
      store.setItem(`${DRIVER_KEYMAP_PREFIX}${driverId}`, JSON.stringify(clean));
    }
  } catch {
    // Ignore quota errors
  }
  return clean;
}
