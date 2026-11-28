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

function buildShapeElement(node, isMouse) {
  const gap = isMouse ? 0 : 0.08;
  const rx = isMouse ? (node.r || 4) : 0.14;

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
  constructor(container, { mode = 'preview', onPaintStart = null, onPaintNode = null, onPaintEnd = null, onPickColor = null } = {}) {
    this.container = container;
    this.mode = mode;
    this.onPaintStart = onPaintStart;
    this.onPaintNode = onPaintNode;
    this.onPaintEnd = onPaintEnd;
    this.onPickColor = onPickColor;

    this.layout = null;
    this.colorsById = {};
    this.selectedIds = new Set();
    this._nodeGroups = new Map();
    this._shapeEls = new Map();
    this._labelEls = new Map();
    this._dragging = false;
    this._lastPaintedId = null;

    if (this.mode === 'painter') {
      this._bindPainterEvents();
    }
  }

  setLayout(layout) {
    this.layout = layout;
    this._nodeGroups.clear();
    this._shapeEls.clear();
    this._labelEls.clear();
    this.selectedIds.clear();

    const isMouse = layout.kind === 'mouse';
    this.container.classList.toggle('is-mouse', isMouse);
    this.container.classList.toggle('is-painter', this.mode === 'painter');
    this.container.classList.toggle('is-preview', this.mode === 'preview');

    const pad = isMouse ? 4 : (this.mode === 'preview' ? 0.06 : 0.25);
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
      if (this.mode === 'painter') {
        group.setAttribute('tabindex', '0');
        group.setAttribute('role', 'button');
        group.setAttribute('aria-label', `${node.label} (${node.role})`);
      }

      const shape = buildShapeElement(node, isMouse);
      shape.style.fill = '#232325';
      group.appendChild(shape);
      this._shapeEls.set(node.id, shape);

      if (this.mode === 'painter' || this.mode === 'preview') {
        const text = String(node.label || '');
        const label = createSvgEl('text', {
          class: 'led-node-label',
          x: node.x + node.w / 2,
          y: node.y + node.h / 2
        });
        label.textContent = text;
        if (this.mode === 'preview') {
          if (isMouse) {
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

    for (const node of this.layout.nodes) {
      const shape = this._shapeEls.get(node.id);
      if (!shape) continue;
      const c = colorsById[node.id];
      const r = c?.r ?? 0;
      const g = c?.g ?? 0;
      const b = c?.b ?? 0;
      const hasLight = r > 8 || g > 8 || b > 8;
      shape.style.fill = hasLight ? `rgb(${r},${g},${b})` : '#1d1d20';

      const label = this._labelEls.get(node.id);
      if (label) {
        label.style.fill = (hasLight && needsDarkText(r, g, b))
          ? '#141415'
          : 'rgba(237, 237, 237, 0.85)';
      }
    }
  }

  setSelected(ids) {
    this.selectedIds = new Set(ids);
    for (const [id, group] of this._nodeGroups.entries()) {
      group.classList.toggle('is-selected', this.selectedIds.has(id));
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
      if (this.onPaintStart) this.onPaintStart();
      if (this.onPaintNode) this.onPaintNode(id);
      if (this.onPaintEnd) this.onPaintEnd();
    });
  }
}
