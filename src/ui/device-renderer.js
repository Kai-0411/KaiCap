// SPDX-License-Identifier: GPL-2.0-only

import { needsDarkText } from '../core/color-codec.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function buildShapeElement(node, isPixel) {
  const gap = isPixel ? 0 : 0.08;
  const rx = isPixel ? (node.r || 4) : 0.14;

  switch (node.shape) {
    case 'circle':
      return createSvgEl('circle', {
        class: 'led-node-shape',
        cx: node.cx ?? (node.x + node.w / 2),
        cy: node.cy ?? (node.y + node.h / 2),
        r: node.r ?? (Math.min(node.w, node.h) / 2)
      });
    case 'pill':
      return createSvgEl('rect', {
        class: 'led-node-shape',
        x: node.x,
        y: node.y,
        width: node.w,
        height: node.h,
        rx: node.r ?? (Math.min(node.w, node.h) / 2)
      });
    case 'polygon':
      return createSvgEl('polygon', {
        class: 'led-node-shape',
        points: (node.points || []).map(pt => pt.join(',')).join(' ')
      });
    case 'path':
      return createSvgEl('path', {
        class: 'led-node-shape',
        d: node.d || ''
      });
    case 'rect':
    default:
      return createSvgEl('rect', {
        class: 'led-node-shape',
        x: node.x + gap / 2,
        y: node.y + gap / 2,
        width: Math.max(0.1, node.w - gap),
        height: Math.max(0.1, node.h - gap),
        rx
      });
  }
}

/**
 * Unified SVG hardware renderer supporting sidebar preview and interactive per-node painting.
 */
export class DeviceRenderer {
  constructor(container, { mode = 'preview', showSublabels = false, onPaintStart = null, onPaintNode = null, onPaintEnd = null, onPickColor = null, onSelectNode = null } = {}) {
    this.container = container;
    this.mode = mode;
    this.showSublabels = Boolean(showSublabels);
    this.onPaintStart = onPaintStart;
    this.onPaintNode = onPaintNode;
    this.onPaintEnd = onPaintEnd;
    this.onPickColor = onPickColor;
    this.onSelectNode = onSelectNode;

    this.layout = null;
    this.colorsById = {};
    this.selectedIds = new Set();
    this.customIds = new Set();
    this.probedIds = new Set();
    this._nodeGroups = new Map();
    this._shapeEls = new Map();
    this._labelEls = new Map();
    this._sublabelEls = new Map();
    this._dragging = false;
    this._lastPaintedId = null;

    if (this.mode === 'painter' || this.mode === 'remapper') {
      this._bindPainterEvents();
    }
  }

  setLayout(layout) {
    this.layout = layout;
    this._nodeGroups.clear();
    this._shapeEls.clear();
    this._labelEls.clear();
    this._sublabelEls.clear();
    this.selectedIds.clear();
    this.customIds.clear();
    this.probedIds.clear();

    const isMouse = layout.kind === 'mouse';
    const isPixel = layout.bounds?.unit === 'px' || layout.kind !== 'keyboard';
    this.container.classList.toggle('is-mouse', isMouse);
    this.container.classList.toggle('is-pixel-device', isPixel);
    this.container.classList.toggle('is-headset', layout.kind === 'headset');
    this.container.classList.toggle('is-mousepad', layout.kind === 'mousepad');
    this.container.classList.toggle('is-ledstrip', layout.kind === 'ledstrip');
    this.container.classList.toggle('is-painter', this.mode === 'painter' || this.mode === 'remapper');
    this.container.classList.toggle('is-remapper', this.mode === 'remapper');
    this.container.classList.toggle('is-preview', this.mode === 'preview');

    const pad = isPixel ? 4 : (this.mode === 'preview' ? 0.06 : 0.25);
    const vb = `${-pad} ${-pad} ${layout.bounds.width + pad * 2} ${layout.bounds.height + pad * 2}`;
    const svg = createSvgEl('svg', {
      viewBox: vb,
      preserveAspectRatio: 'xMidYMid meet',
      role: 'img',
      'aria-label': layout.name
    });

    if (layout.chassis?.outlinePath) {
      svg.appendChild(createSvgEl('path', {
        class: 'chassis-outline',
        d: layout.chassis.outlinePath
      }));
      (layout.chassis.dividerPaths || []).forEach(d => {
        svg.appendChild(createSvgEl('path', { class: 'chassis-divider', d }));
      });
    }

    for (const node of layout.nodes) {
      const group = createSvgEl('g', {
        class: 'led-node',
        'data-node-id': node.id
      });
      if (this.mode === 'painter' || this.mode === 'remapper') {
        group.setAttribute('tabindex', '0');
        group.setAttribute('role', 'button');
        group.setAttribute('aria-label', `${node.label} (${node.role})`);
      }

      const shape = buildShapeElement(node, isPixel);
      shape.style.fill = isPixel ? '#2c2d35' : '#232325';
      group.appendChild(shape);
      this._shapeEls.set(node.id, shape);

      const title = createSvgEl('title');
      title.textContent = `${node.label} (#${node.ledIndex})`;
      group.appendChild(title);

      const tooSmallForText = isPixel && (node.w < 7.5 || node.h < 6);
      const skipText = Boolean(node.hideLabel && this.mode !== 'remapper') || tooSmallForText;

      if ((this.mode === 'painter' || this.mode === 'preview' || this.mode === 'remapper') && !skipText) {
        const text = String(node.label || '');
        const label = createSvgEl('text', {
          class: 'led-node-label',
          x: node.x + node.w / 2,
          y: this.showSublabels ? (node.y + node.h * 0.34) : (node.y + node.h / 2)
        });
        label.textContent = text;
        if (this.mode === 'preview') {
          if (isPixel) {
            const maxW = Math.max(3.0, (node.w * 0.85) / Math.max(1, text.length * 0.65));
            label.style.fontSize = `${Math.min(6.4, maxW).toFixed(2)}px`;
          } else {
            const maxW = Math.max(0.14, (node.w - 0.16) / Math.max(1, text.length * 0.72));
            label.style.fontSize = `${Math.min(0.4, maxW).toFixed(3)}px`;
          }
        }
        label.style.fill = 'rgba(237, 237, 237, 0.85)';
        group.appendChild(label);
        this._labelEls.set(node.id, label);

        if (this.showSublabels) {
          const sub = createSvgEl('text', {
            class: 'led-node-sublabel',
            x: node.x + node.w / 2,
            y: node.y + node.h * 0.72
          });
          sub.textContent = `#${node.ledIndex}`;
          group.appendChild(sub);
          this._sublabelEls.set(node.id, sub);
        }
      }

      this._nodeGroups.set(node.id, group);
      svg.appendChild(group);
    }

    this.container.innerHTML = '';
    this.container.appendChild(svg);
    this.updateColors(this.colorsById);
  }

  updateColors(colorsById = {}) {
    this.colorsById = colorsById;
    if (!this.layout) return;
    const isPixel = this.layout.bounds?.unit === 'px' || this.layout.kind !== 'keyboard';
    const isLightPipe = this.mode === 'preview' && (this.layout.kind === 'ledstrip' || this.layout.kind === 'mousepad' || this.layout.kind === 'headset');
    const offFill = isPixel ? '#2c2d35' : '#1d1d20';

    for (const node of this.layout.nodes) {
      const shape = this._shapeEls.get(node.id);
      if (!shape) continue;
      const c = colorsById[node.id];
      const r = c?.r ?? 0;
      const g = c?.g ?? 0;
      const b = c?.b ?? 0;
      const hasLight = r > 8 || g > 8 || b > 8;
      shape.style.fill = hasLight ? `rgb(${r},${g},${b})` : offFill;
      if (isLightPipe) {
        shape.style.stroke = hasLight ? `rgba(${r},${g},${b},0.45)` : '';
      }

      const dark = hasLight && needsDarkText(r, g, b);
      const label = this._labelEls.get(node.id);
      if (label) {
        label.style.fill = dark ? '#141415' : 'rgba(237, 237, 237, 0.85)';
      }
      const sub = this._sublabelEls.get(node.id);
      if (sub) {
        sub.style.fill = dark ? 'rgba(20, 20, 21, 0.82)' : 'rgba(180, 188, 205, 0.78)';
      }
    }
  }

  setSelected(ids) {
    this.selectedIds = new Set(ids);
    for (const [id, group] of this._nodeGroups.entries()) {
      group.classList.toggle('is-selected', this.selectedIds.has(id));
    }
  }

  setNodeStates({ selectedIds = [], customIds = [], probedIds = [], sublabels = null } = {}) {
    this.selectedIds = new Set(selectedIds);
    this.customIds = new Set(customIds);
    this.probedIds = new Set(probedIds);
    for (const [id, group] of this._nodeGroups.entries()) {
      group.classList.toggle('is-selected', this.selectedIds.has(id));
      group.classList.toggle('is-custom-mapped', this.customIds.has(id));
      group.classList.toggle('is-probed', this.probedIds.has(id));
    }
    if (sublabels) {
      for (const [id, text] of Object.entries(sublabels)) {
        const sub = this._sublabelEls.get(id);
        if (sub) sub.textContent = text;
      }
    }
  }

  _findNodeIdFromPoint(x, y) {
    const el = document.elementFromPoint(x, y);
    const group = el?.closest?.('[data-node-id]');
    return group ? group.getAttribute('data-node-id') : null;
  }

  _bindPainterEvents() {
    this.container.addEventListener('contextmenu', (e) => {
      const id = this._findNodeIdFromPoint(e.clientX, e.clientY);
      if (id && this.onPickColor) {
        e.preventDefault();
        this.onPickColor(id);
      }
    });

    this.container.addEventListener('pointerdown', (e) => {
      const id = this._findNodeIdFromPoint(e.clientX, e.clientY);
      if (!id) return;

      if (e.button === 2 || e.altKey) {
        if (this.onPickColor) this.onPickColor(id);
        return;
      }
      if (e.button !== 0) return;

      e.preventDefault();
      if (this.mode === 'remapper') {
        if (this.onSelectNode) this.onSelectNode(id);
        return;
      }

      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        if (this.selectedIds.has(id)) this.selectedIds.delete(id);
        else this.selectedIds.add(id);
        this.setSelected(this.selectedIds);
        return;
      }

      this._dragging = true;
      this._lastPaintedId = id;
      if (this.onPaintStart) this.onPaintStart();
      if (this.onPaintNode) this.onPaintNode(id);
    });

    window.addEventListener('pointermove', (e) => {
      if (!this._dragging) return;
      const id = this._findNodeIdFromPoint(e.clientX, e.clientY);
      if (id && id !== this._lastPaintedId) {
        this._lastPaintedId = id;
        if (this.onPaintNode) this.onPaintNode(id);
      }
    });

    const finishDrag = () => {
      if (!this._dragging) return;
      this._dragging = false;
      this._lastPaintedId = null;
      if (this.onPaintEnd) this.onPaintEnd();
    };

    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);

    this.container.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const id = e.target?.getAttribute?.('data-node-id');
      if (!id) return;
      e.preventDefault();
      if (this.mode === 'remapper') {
        if (this.onSelectNode) this.onSelectNode(id);
        return;
      }
      if (this.onPaintStart) this.onPaintStart();
      if (this.onPaintNode) this.onPaintNode(id);
      if (this.onPaintEnd) this.onPaintEnd();
    });
  }
}
