// SPDX-License-Identifier: GPL-2.0-only

const timers = new Map();

self.onmessage = (event) => {
  const { cmd, id = 0, intervalMs, ms } = event.data || {};
  if (cmd === 'start') {
    if (timers.has(id)) clearInterval(timers.get(id));
    const delay = Math.max(16, Number(intervalMs) || 33);
    timers.set(id, setInterval(() => {
      self.postMessage({ type: 'tick', id });
    }, delay));
  } else if (cmd === 'stop') {
    if (timers.has(id)) {
      clearInterval(timers.get(id));
      timers.delete(id);
    }
  } else if (cmd === 'sleep') {
    setTimeout(() => {
      self.postMessage({ type: 'wake', id });
    }, Math.max(0, Number(ms) || 0));
  }
};
