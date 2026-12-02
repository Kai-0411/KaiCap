// SPDX-License-Identifier: GPL-2.0-only

import { defineDriver } from '../drivers/driver-interface.js';

/**
 * Central registry for WebHID drivers, filter aggregation, and device matching.
 */
export class DriverRegistry {
  constructor(drivers = []) {
    this._drivers = [];
    this._byId = new Map();
    drivers.forEach(d => this.register(d));
  }

  register(spec) {
    const frozen = defineDriver(spec);
    if (this._byId.has(frozen.id)) {
      throw new Error(`Duplicate driver id "${frozen.id}"`);
    }
    this._drivers.push(frozen);
    this._byId.set(frozen.id, frozen);
    return frozen;
  }

  list() {
    return [...this._drivers];
  }

  get(id) {
    return this._byId.get(id) || null;
  }

  /**
   * Build WebHID requestDevice filters for a selected driver or all hardware drivers.
   */
  getPickerFilters({ driverId = null, broaden = false } = {}) {
    if (broaden) {
      // Empty filter list in WebHID opens every wired, 2.4GHz dongle, and exposed Bluetooth HID device/port
      return [];
    }

    const sources = driverId ? [this.get(driverId)].filter(Boolean) : this._drivers;
    const filters = [];
    for (const d of sources) {
      for (const f of d.filters) filters.push({ ...f });
    }
    return filters;
  }

  /**
   * Match an opened or selected HIDDevice to the best matching driver.
   */
  matchDriver(hidDevice, preferredDriverId = null) {
    if (preferredDriverId && this._byId.has(preferredDriverId)) {
      return this._byId.get(preferredDriverId);
    }
    const vid = hidDevice?.vendorId;
    const pid = hidDevice?.productId;
    const cols = Array.isArray(hidDevice?.collections) ? hidDevice.collections : [];

    let best = null;
    let bestScore = -1;

    for (const d of this._drivers) {
      for (const f of d.filters) {
        let score = 0;
        if (f.vendorId !== undefined) {
          if (f.vendorId !== vid) continue;
          score += 2;
        }
        if (f.productId !== undefined) {
          if (f.productId !== pid) continue;
          score += 4;
        }
        if (f.usagePage !== undefined) {
          const hasCol = cols.some(c =>
            c.usagePage === f.usagePage && (f.usage === undefined || c.usage === f.usage)
          );
          if (cols.length > 0 && !hasCol) continue;
          if (hasCol) score += 3;
        }
        if (score > bestScore) {
          bestScore = score;
          best = d;
        }
      }
    }
    return best;
  }
}
