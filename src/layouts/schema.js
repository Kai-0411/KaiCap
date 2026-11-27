// SPDX-License-Identifier: GPL-2.0-only

/**
 * Validate and normalize a keyboard matrix or multi-zone mouse layout descriptor.
 * Enriches each node with normalized center coordinates (nx, ny in [0, 1]).
 */
export function normalizeLayout(raw) {
  if (!raw || !raw.id || !raw.bounds || !Array.isArray(raw.nodes) || raw.nodes.length === 0) {
    throw new Error(`Invalid layout descriptor: ${raw?.id || 'unknown'}`);
  }

  const width = Number(raw.bounds.width);
  const height = Number(raw.bounds.height);
  if (!(width > 0 && height > 0)) {
    throw new Error(`Invalid bounds on layout ${raw.id}`);
  }

  const seenIds = new Set();
  const roles = new Set();
  let maxRow = 0;
  let maxCol = 0;
  let maxLedIndex = 0;

  const nodes = raw.nodes.map((node, i) => {
    const id = String(node.id);
    if (seenIds.has(id)) {
      throw new Error(`Duplicate node id "${id}" in layout ${raw.id}`);
    }
    seenIds.add(id);

    const role = String(node.role || 'alpha');
    roles.add(role);

    const row = Number.isFinite(node.row) ? Number(node.row) : 0;
    const col = Number.isFinite(node.col) ? Number(node.col) : i;
    if (row > maxRow) maxRow = row;
    if (col > maxCol) maxCol = col;

    const ledIndex = Number.isFinite(node.ledIndex) ? Number(node.ledIndex) : i;
    if (ledIndex > maxLedIndex) maxLedIndex = ledIndex;

    const x = Number(node.x);
    const y = Number(node.y);
    const w = Number(node.w);
    const h = Number(node.h);

    return Object.freeze({
      ...node,
      id,
      label: node.label !== undefined ? String(node.label) : id,
      role,
      shape: node.shape || 'rect',
      row,
      col,
      ledIndex,
      x,
      y,
      w,
      h,
      nx: Math.max(0, Math.min(1, (x + w / 2) / width)),
      ny: Math.max(0, Math.min(1, (y + h / 2) / height))
    });
  });

  const meta = Object.freeze({
    width,
    height,
    unit: raw.bounds.unit || 'u',
    rowCount: maxRow + 1,
    colCount: maxCol + 1,
    totalLedSlots: Math.max(raw.totalLedSlots || 0, maxLedIndex + 1),
    roles: Object.freeze([...roles])
  });

  return Object.freeze({
    id: String(raw.id),
    name: String(raw.name || raw.id),
    kind: raw.kind === 'mouse' ? 'mouse' : 'keyboard',
    bounds: Object.freeze({ width, height, unit: meta.unit }),
    chassis: raw.chassis ? Object.freeze({ ...raw.chassis }) : null,
    meta,
    nodes: Object.freeze(nodes)
  });
}

/**
 * Helper to expand compact keyboard row tuples [id, label, width, role, ledIndex?, xGap?]
 * into positioned layout nodes with explicit row and col metadata.
 */
export function buildKeyboardRows(rows, { rowYs = null } = {}) {
  const nodes = [];
  let seq = 0;
  rows.forEach((rowItems, rowIdx) => {
    let x = 0;
    const y = rowYs ? rowYs[rowIdx] : rowIdx;
    rowItems.forEach((entry, colIdx) => {
      const [id, label, w = 1, role = 'alpha', ledIndex = undefined, xGap = 0, h = 1, yOffset = 0] = entry;
      x += xGap;
      nodes.push({
        id,
        label,
        role,
        row: rowIdx,
        col: colIdx,
        shape: 'rect',
        x,
        y: y + yOffset,
        w,
        h,
        ledIndex: ledIndex !== undefined ? ledIndex : seq
      });
      x += w;
      seq++;
    });
  });
  return nodes;
}
