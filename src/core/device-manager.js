// SPDX-License-Identifier: GPL-2.0-only

import { DeviceUnsupportedError, HidTransportError } from './errors.js';
import { WebHIDTransport, inspectDeviceCollections, buildPacketFromTemplate } from './hid-transport.js?v=3';
import { TweakStore } from './tweaks-store.js?v=2';
import { remapFrameForDevice, buildSlotProbeFrame } from './key-remap.js';

const DEFAULT_HID = (() => {
  try {
    return typeof navigator !== 'undefined' && navigator.hid ? navigator.hid : null;
  } catch {
    return null;
  }
})();

/**
 * Manages active WebHID device connections, transport tweaks, and driver dispatch.
 */
export class DeviceManager {
  constructor({ registry, tweakStore = new TweakStore(), hid = DEFAULT_HID, globalRules = [], onLog = null } = {}) {
    this.registry = registry;
    this.tweakStore = tweakStore;
    this.hid = hid;
    this.globalRules = globalRules;
    this.onLog = onLog || (() => {});

    this.activeDriver = null;
    this.activeDevice = null;
    this.transport = null;
    this.deviceInfo = null;
    this.collections = [];
  }

  get connected() {
    return Boolean(this.activeDriver && (this.activeDriver.status === 'virtual' || this.activeDevice?.opened));
  }

  log(msg) {
    this.onLog(msg);
  }

  async _openMatchedDevice(list, driver) {
    const tweaks = this.tweakStore.get(list[0].vendorId, list[0].productId);
    const chosen = this._pickCollectionDevice(list, driver, tweaks);
    if (!chosen.opened) {
      await chosen.open();
    }

    this.collections = inspectDeviceCollections(chosen);
    this.activeDriver = driver;
    this.activeDevice = chosen;
    this.transport = new WebHIDTransport(chosen, {
      defaults: driver.defaultTransport,
      tweaks,
      globalRules: this.globalRules,
      driverRules: driver.blockedCommands,
      onLog: m => this.log(m)
    });
    this.transport.attach();

    const ctx = this._buildContext(chosen, tweaks);
    this.deviceInfo = await driver.connect(ctx);
    this.log(`Connected: ${this.deviceInfo.productName || driver.name}`);
    return this.deviceInfo;
  }

  /**
   * Select a virtual driver offline or connect to a physical USB HID device.
   */
  async connect(driverId, { broaden = false } = {}) {
    await this.disconnect();

    const driver = this.registry.get(driverId);
    if (!driver) {
      throw new DeviceUnsupportedError(`Unknown driver: ${driverId}`);
    }

    if (driver.status === 'virtual') {
      this.activeDriver = driver;
      this.deviceInfo = await driver.connect({ transport: null, tweaks: driver.defaultTransport, log: m => this.log(m) });
      this.collections = [];
      this.log(`Virtual preview active: ${driver.name}`);
      return this.deviceInfo;
    }

    if (!this.hid) {
      throw new DeviceUnsupportedError('WebHID is unavailable in this browser. Use desktop Chrome, Edge, or Opera.');
    }

    const filters = this.registry.getPickerFilters({ driverId, broaden });
    this.log(`Requesting WebHID device for ${driver.name}...`);
    const list = await this.hid.requestDevice({ filters });
    if (!list || list.length === 0) {
      throw new HidTransportError('No device selected');
    }

    return this._openMatchedDevice(list, driver);
  }

  /**
   * Plug-and-play connect: show all supported hardware filters, auto-match driver, and connect.
   */
  async connectAuto({ broaden = false } = {}) {
    await this.disconnect();

    if (!this.hid) {
      throw new DeviceUnsupportedError('WebHID is unavailable in this browser. Use desktop Chrome, Edge, or Opera.');
    }

    const filters = this.registry.getPickerFilters({ driverId: null, broaden });
    this.log('Auto-detecting WebHID RGB device...');
    const list = await this.hid.requestDevice({ filters });
    if (!list || list.length === 0) {
      throw new HidTransportError('No device selected');
    }

    let matchedDriver = null;
    for (const dev of list) {
      matchedDriver = this.registry.matchDriver(dev);
      if (matchedDriver) break;
    }
    if (!matchedDriver) {
      const hex = (n) => Number(n || 0).toString(16).padStart(4, '0').toUpperCase();
      throw new DeviceUnsupportedError(
        `No built-in driver matched ${list[0].productName || 'device'} (${hex(list[0].vendorId)}:${hex(list[0].productId)}). Pick a driver manually or use Probe protocols.`
      );
    }

    const info = await this._openMatchedDevice(list, matchedDriver);
    return { ...info, matchedDriverId: matchedDriver.id };
  }

  _pickCollectionDevice(devices, driver, tweaks) {
    const targetPage = tweaks.collection?.mode === 'custom' && tweaks.collection.usagePage !== undefined
      ? tweaks.collection.usagePage
      : driver.defaultTransport.usagePage;
    const targetUsage = tweaks.collection?.mode === 'custom' && tweaks.collection.usage !== undefined
      ? tweaks.collection.usage
      : driver.defaultTransport.usage;

    return devices.find(d =>
      Array.isArray(d.collections) &&
      d.collections.some(c => c.usagePage === targetPage && (targetUsage === undefined || c.usage === targetUsage))
    ) || devices.find(d =>
      Array.isArray(d.collections) &&
      d.collections.some(c => c.usagePage === targetPage)
    ) || devices.find(d =>
      Array.isArray(d.collections) &&
      d.collections.some(c => c.usagePage >= 0xff00 && ((c.outputReports?.length || 0) > 0 || (c.featureReports?.length || 0) > 0))
    ) || devices[0];
  }

  _buildContext(device = this.activeDevice, tweaksOverride = null) {
    const rawTweaks = tweaksOverride || (device ? this.tweakStore.get(device.vendorId, device.productId) : {});
    return {
      device,
      transport: this.transport,
      tweaks: this.transport ? this.transport.config : this.activeDriver.defaultTransport,
      rawTweaks,
      log: m => this.log(m)
    };
  }

  applyTweaks(partialTweaks) {
    if (!this.activeDevice || !this.transport) return {};
    const updated = this.tweakStore.set(this.activeDevice.vendorId, this.activeDevice.productId, partialTweaks);
    this.transport.updateTweaks(updated);
    return this.transport.config;
  }

  resetTweaks() {
    if (!this.activeDevice || !this.transport) return {};
    this.tweakStore.reset(this.activeDevice.vendorId, this.activeDevice.productId);
    this.transport.updateTweaks({});
    return this.transport.config;
  }

  getKeyMap(layoutId) {
    if (!this.activeDevice || !layoutId) return {};
    return this.tweakStore.getKeyMap(this.activeDevice.vendorId, this.activeDevice.productId, layoutId);
  }

  setKeyMap(layoutId, keyMap) {
    if (!this.activeDevice || !layoutId) return {};
    const updated = this.tweakStore.setKeyMap(this.activeDevice.vendorId, this.activeDevice.productId, layoutId, keyMap);
    return updated.keyMaps?.[layoutId] || {};
  }

  async setLeds(colorsById, layout) {
    if (!this.connected || !this.activeDriver?.setLeds) return;
    const ctx = this._buildContext();
    const activeKeyMap = this.activeDevice
      ? (ctx.rawTweaks?.keyMaps?.[layout?.id] || null)
      : null;
    const { colorsById: targetColors, layout: targetLayout } = remapFrameForDevice(
      colorsById,
      layout,
      activeKeyMap,
      this.activeDriver
    );
    if (ctx.tweaks?.customTemplate?.enabled && ctx.tweaks.customTemplate.template && ctx.transport) {
      const pkt = buildPacketFromTemplate(
        ctx.tweaks.customTemplate,
        targetColors,
        targetLayout,
        { packetLength: ctx.tweaks.packetLength }
      );
      await ctx.transport.enqueueFrame(() => ctx.transport.sendRaw(pkt));
      return;
    }
    await this.activeDriver.setLeds(targetColors, targetLayout, ctx);
  }

  /**
   * Pulse a single raw physical hardware slot index, bypassing any custom key remap.
   */
  async probeHardwareSlot(slotIndex, color, layout) {
    if (!this.connected || !this.activeDriver?.setLeds) return;
    const ctx = this._buildContext();
    const { colorsById, layout: probeLayout } = buildSlotProbeFrame(slotIndex, color, layout, this.activeDriver);
    await this.activeDriver.setLeds(colorsById, probeLayout, ctx);
  }

  async setHardwareMode(modeConfig) {
    if (!this.connected) return;
    if (!this.activeDriver?.setHardwareMode) {
      throw new DeviceUnsupportedError(`${this.activeDriver?.name || 'Active driver'} does not expose onboard Hardware FX`);
    }
    const ctx = this._buildContext();
    await this.activeDriver.setHardwareMode(modeConfig, ctx);
  }

  async disconnect() {
    if (this.activeDriver) {
      try {
        await this.activeDriver.disconnect(this._buildContext());
      } catch {
        // Ignore errors during cleanup disconnect
      }
    }
    if (this.transport) {
      this.transport.detach();
      this.transport = null;
    }
    if (this.activeDevice && this.activeDevice.opened) {
      try {
        await this.activeDevice.close();
      } catch {
        // Ignore close errors if unplugged
      }
    }
    this.activeDriver = null;
    this.activeDevice = null;
    this.deviceInfo = null;
    this.collections = [];
  }
}
