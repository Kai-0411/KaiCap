// SPDX-License-Identifier: GPL-2.0-only

import { PATTERN_CATEGORIES, PATTERNS, samplePatternStops } from '../effects/index.js';

/**
 * Filter patterns by category and multi-word query tokens against name, id, or category.
 */
export function filterPatterns(patterns, category = 'all', query = '') {
  const catList = category === 'all'
    ? patterns
    : patterns.filter(p => p.category === category);

  const normalized = String(query || '').trim().toLowerCase();
  if (!normalized) return catList;

  const tokens = normalized.split(/\s+/);
  return catList.filter(p => {
    const haystack = `${p.name} ${p.id} ${p.category}`.toLowerCase();
    return tokens.every(tok => haystack.includes(tok));
  });
}

/**
 * Manage category filtering, keyword search, and pattern cards with sampled RGB palette pips.
 */
export function initSoftwarePanel({
  catStripEl,
  countEl,
  gridEl,
  searchInputEl = null,
  searchClearBtnEl = null,
  getLayout,
  getActivePatternId,
  onSelectPattern
}) {
  let activeCat = 'all';
  let searchQuery = searchInputEl?.value || '';

  function syncClearButton() {
    if (searchClearBtnEl) {
      searchClearBtnEl.hidden = searchQuery.trim().length === 0;
    }
  }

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
    const list = filterPatterns(PATTERNS, activeCat, searchQuery);

    countEl.textContent = `${list.length} ${list.length === 1 ? 'pattern' : 'patterns'}`;
    gridEl.innerHTML = '';
    syncClearButton();

    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'pattern-empty';
      const msg = document.createElement('span');
      const trimmed = searchQuery.trim();
      const catLabel = PATTERN_CATEGORIES.find(c => c.id === activeCat)?.label || activeCat;
      msg.textContent = trimmed
        ? `No presets match "${trimmed}"${activeCat === 'all' ? '' : ` in ${catLabel}`}.`
        : `No presets in ${catLabel}.`;
      empty.appendChild(msg);

      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'btn btn-secondary btn-sm';
      if (activeCat !== 'all' && trimmed) {
        actionBtn.textContent = `Search all ${PATTERNS.length} presets`;
        actionBtn.addEventListener('click', () => {
          activeCat = 'all';
          renderCategories();
          renderPatterns();
        });
      } else {
        actionBtn.textContent = 'Clear search';
        actionBtn.addEventListener('click', () => {
          searchQuery = '';
          if (searchInputEl) {
            searchInputEl.value = '';
            searchInputEl.focus();
          }
          renderPatterns();
        });
      }
      empty.appendChild(actionBtn);
      gridEl.appendChild(empty);
      return;
    }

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

  searchInputEl?.addEventListener('input', () => {
    searchQuery = searchInputEl.value;
    renderPatterns();
  });

  searchInputEl?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !e.isComposing && searchInputEl.value) {
      e.preventDefault();
      e.stopPropagation();
      searchQuery = '';
      searchInputEl.value = '';
      renderPatterns();
    }
  });

  searchClearBtnEl?.addEventListener('click', () => {
    searchQuery = '';
    if (searchInputEl) {
      searchInputEl.value = '';
      searchInputEl.focus();
    }
    renderPatterns();
  });

  renderCategories();
  renderPatterns();

  return { renderPatterns };
}
