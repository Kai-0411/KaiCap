// SPDX-License-Identifier: GPL-2.0-only

import { PATTERN_CATEGORIES, PATTERNS, samplePatternStops } from '../effects/index.js';

/**
 * Manage category filtering and pattern cards with sampled RGB palette pips.
 */
export function initSoftwarePanel({
  catStripEl,
  countEl,
  gridEl,
  getLayout,
  getActivePatternId,
  onSelectPattern
}) {
  let activeCat = 'all';

  function renderCategories() {
    catStripEl.innerHTML = '';
    for (const cat of PATTERN_CATEGORIES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cat-tab${cat.id === activeCat ? ' active' : ''}`;
      btn.textContent = cat.label;
      btn.addEventListener('click', () => {
        activeCat = cat.id;
        renderCategories();
        renderPatterns();
      });
      catStripEl.appendChild(btn);
    }
  }

  function renderPatterns() {
    const layout = getLayout();
    const activeId = getActivePatternId();
    const list = activeCat === 'all'
      ? PATTERNS
      : PATTERNS.filter(p => p.category === activeCat);

    countEl.textContent = `${list.length} patterns`;
    gridEl.innerHTML = '';

    for (const p of list) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `effect-card${p.id === activeId ? ' active' : ''}`;

      const pip = document.createElement('span');
      pip.className = 'effect-pip';
      for (const c of samplePatternStops(p, layout)) {
        const stop = document.createElement('span');
        stop.style.backgroundColor = `rgb(${c.r},${c.g},${c.b})`;
        pip.appendChild(stop);
      }

      const name = document.createElement('span');
      name.className = 'effect-name';
      name.textContent = p.name;

      card.appendChild(pip);
      card.appendChild(name);
      card.addEventListener('click', () => {
        onSelectPattern(p);
        renderPatterns();
      });
      gridEl.appendChild(card);
    }
  }

  renderCategories();
  renderPatterns();

  return { renderPatterns };
}
