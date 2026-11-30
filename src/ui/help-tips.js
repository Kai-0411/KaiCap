// SPDX-License-Identifier: GPL-2.0-only
// Native popover="hint" + interestfor toggletip ARIA sync and lightweight fallbacks.

function getAccessibleName(el) {
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const labelText = labelledBy
      .split(/\s+/)
      .map(id => el.ownerDocument.getElementById(id)?.textContent || '')
      .join(' ')
      .trim();
    if (labelText) return labelText;
  }
  const ariaLabel = el.getAttribute('aria-label');
  if (ariaLabel) return ariaLabel.trim();
  const text = el.textContent?.trim();
  if (text) return text;
  const imgAlt = el.querySelector('img[alt]')?.getAttribute('alt')?.trim();
  if (imgAlt) return imgAlt;
  return (el.getAttribute('title') || '').trim();
}

function normalizeText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function showPopoverSafely(target, source) {
  try {
    target.showPopover({ source });
  } catch {
    try {
      target.showPopover();
    } catch {
      // Ignore if element is detached or browser lacks Popover API
    }
  }
}

export function initHelpTips(rootDocument = document) {
  const doc = rootDocument;
  const ownedTriggers = new Map();

  // Downgrade unsupported popover="hint" toggletips before open so light-dismiss works.
  const probe = doc.createElement('div');
  probe.popover = 'hint';
  if (probe.popover !== 'hint') {
    doc.addEventListener('beforetoggle', (event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const isHintToggletip = target.getAttribute('popover') === 'hint'
        && Boolean(target.id && doc.querySelector(`[popovertarget="${CSS.escape(target.id)}"]`));
      if (event.newState === 'open' && isHintToggletip) {
        target.popover = 'auto';
      }
    }, true);
  }

  function wireHintPopovers() {
    const triggers = doc.querySelectorAll('[interestfor]');
    for (const trigger of triggers) {
      const targetId = trigger.getAttribute('interestfor');
      if (!targetId) continue;
      const hint = doc.getElementById(targetId);
      if (!hint) continue;
      const isHint = hint.getAttribute('popover') === 'hint' || hint.dataset.helpHint === '1';
      if (!isHint) continue;
      hint.dataset.helpHint = '1';

      const triggerName = normalizeText(getAccessibleName(trigger));
      const hintText = normalizeText(hint.textContent);
      if (triggerName && triggerName === hintText) continue;

      if (!hint.hasAttribute('role')) hint.setAttribute('role', 'tooltip');

      if (!triggerName) {
        if (!trigger.hasAttribute('aria-labelledby')) {
          trigger.setAttribute('aria-labelledby', targetId);
        }
        continue;
      }

      const opensOnActivation = trigger.getAttribute('popovertarget') === targetId
        || trigger.getAttribute('commandfor') === targetId;

      if (opensOnActivation) {
        if (!trigger.hasAttribute('aria-expanded')) {
          trigger.setAttribute('aria-expanded', String(hint.matches(':popover-open')));
        }
        let set = ownedTriggers.get(targetId);
        if (!set) {
          set = new Set();
          ownedTriggers.set(targetId, set);
        }
        set.add(trigger);
      } else if (!trigger.hasAttribute('aria-describedby')) {
        trigger.setAttribute('aria-describedby', targetId);
      }
    }
  }

  const autoCloseTimers = new Map();
  const clearAutoClose = (hint) => {
    const t = autoCloseTimers.get(hint);
    if (t) {
      clearTimeout(t);
      autoCloseTimers.delete(hint);
    }
  };
  const isHintOrTriggerHovered = (hint) => {
    if (hint.matches(':hover')) return true;
    const triggers = hint.id ? ownedTriggers.get(hint.id) : null;
    if (!triggers) return false;
    for (const t of triggers) {
      if (t.matches(':hover')) return true;
    }
    return false;
  };
  const scheduleAutoClose = (hint, delayMs = 2000) => {
    clearAutoClose(hint);
    autoCloseTimers.set(hint, setTimeout(() => {
      autoCloseTimers.delete(hint);
      if (isHintOrTriggerHovered(hint)) {
        scheduleAutoClose(hint, 800);
        return;
      }
      try { if (hint.matches(':popover-open')) hint.hidePopover(); } catch {}
    }, delayMs));
  };

  doc.addEventListener('toggle', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.id) return;
    if (target.dataset.helpHint === '1') {
      if (event.newState === 'open') scheduleAutoClose(target, 2000);
      else clearAutoClose(target);
    }
    const triggers = ownedTriggers.get(target.id);
    if (!triggers) return;
    const expanded = String(event.newState === 'open');
    for (const trigger of triggers) {
      trigger.setAttribute('aria-expanded', expanded);
    }
  }, true);

  // WCAG 1.4.13 Dismissible: Escape closes open hint popovers even if hover/focus remains.
  doc.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    for (const hint of doc.querySelectorAll('[data-help-hint="1"]:popover-open')) {
      try { hint.hidePopover(); } catch {}
    }
  });

  wireHintPopovers();

  // Self-hosted hover/focus interest fallback when native `interestfor` is absent (CSP forbids external CDNs).
  const hasNativeInterest = typeof HTMLButtonElement !== 'undefined'
    && ('interestForElement' in HTMLButtonElement.prototype);
  if (!hasNativeInterest) {
    for (const [targetId, triggers] of ownedTriggers.entries()) {
      const hint = doc.getElementById(targetId);
      if (!hint || typeof hint.showPopover !== 'function') continue;

      for (const trigger of triggers) {
        let openTimer = null;
        let closeTimer = null;
        let pinnedByClick = false;

        const clearTimers = () => {
          if (openTimer) { clearTimeout(openTimer); openTimer = null; }
          if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
        };

        const scheduleHide = (delayMs = 160) => {
          if (pinnedByClick) return;
          if (closeTimer) clearTimeout(closeTimer);
          closeTimer = setTimeout(() => {
            if (!trigger.matches(':hover') && !hint.matches(':hover')) {
              try { if (hint.matches(':popover-open')) hint.hidePopover(); } catch {}
            }
          }, delayMs);
        };

        trigger.addEventListener('mouseenter', () => {
          clearTimers();
          if (hint.matches(':popover-open')) return;
          openTimer = setTimeout(() => showPopoverSafely(hint, trigger), 140);
        });
        trigger.addEventListener('mouseleave', () => {
          if (openTimer) { clearTimeout(openTimer); openTimer = null; }
          scheduleHide(160);
        });
        hint.addEventListener('mouseenter', () => {
          if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
        });
        hint.addEventListener('mouseleave', () => scheduleHide(160));

        trigger.addEventListener('focus', () => {
          if (trigger.matches(':focus-visible')) {
            clearTimers();
            if (!hint.matches(':popover-open')) showPopoverSafely(hint, trigger);
          }
        });
        trigger.addEventListener('blur', (e) => {
          if (!pinnedByClick && !hint.contains(e.relatedTarget)) {
            scheduleHide(80);
          }
        });
        trigger.addEventListener('click', () => {
          clearTimers();
          pinnedByClick = true;
        });
        hint.addEventListener('toggle', (e) => {
          if (e.newState === 'closed') pinnedByClick = false;
        });
      }
    }
  }

  return { wireHintPopovers };
}
