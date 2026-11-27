// SPDX-License-Identifier: GPL-2.0-only

const SETTINGS_KEY = 'kaicap:settings:v1';
const PROFILES_KEY = 'kaicap:profiles:v2';

function safeStorage() {
  try {
    return typeof globalThis !== 'undefined' && globalThis.localStorage ? globalThis.localStorage : null;
  } catch {
    return null;
  }
}

export function loadSettings() {
  const store = safeStorage();
  if (!store) return {};
  try {
    const raw = store.getItem(SETTINGS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveSettings(partial) {
  const store = safeStorage();
  if (!store) return;
  try {
    const merged = { ...loadSettings(), ...partial };
    store.setItem(SETTINGS_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadProfiles() {
  const store = safeStorage();
  if (!store) return [];
  try {
    const raw = store.getItem(PROFILES_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveProfiles(profiles) {
  const store = safeStorage();
  if (!store) return;
  try {
    store.setItem(PROFILES_KEY, JSON.stringify(profiles));
  } catch {
    // Ignore quota errors
  }
}

/**
 * Map a saved profile onto any target LayoutDescriptor by semantic node ID,
 * falling back to nearest normalized (nx, ny) node across keyboard/mouse kinds.
 */
export function applyProfileToLayout(profile, targetLayout) {
  const byId = profile?.colorsById || {};
  const out = {};

  for (const node of targetLayout.nodes) {
    if (byId[node.id]) {
      out[node.id] = { ...byId[node.id] };
    } else if (profile?.nodesSnapshot?.length) {
      let best = null;
      let bestDist = Infinity;
      for (const src of profile.nodesSnapshot) {
        const d = Math.hypot((src.nx ?? 0.5) - node.nx, (src.ny ?? 0.5) - node.ny);
        if (d < bestDist) {
          bestDist = d;
          best = src.color;
        }
      }
      out[node.id] = best ? { ...best } : { r: 0, g: 0, b: 0 };
    } else {
      out[node.id] = { r: 0, g: 0, b: 0 };
    }
  }
  return out;
}
