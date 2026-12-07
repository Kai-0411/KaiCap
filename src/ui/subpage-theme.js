// SPDX-License-Identifier: GPL-2.0-only

/**
 * Shared theme toggle + Venom Symbiote Orb tendril animation for KaiCap subpages (guide.html, about.html).
 */
(function initSubpageThemeAndOrb() {
  const root = document.documentElement;
  const btn = document.getElementById('topThemeToggleBtn');
  const tendrilCanvas = document.getElementById('tendril-canvas');

  const savedTheme = sessionStorage.getItem('kaicap-theme') || sessionStorage.getItem('kaicap-subpage-theme');
  let currentTheme = savedTheme === 'light' ? 'light' : 'dark';
  function applyTheme(next) {
    currentTheme = next === 'light' ? 'light' : 'dark';
    root.classList.toggle('light-theme', currentTheme === 'light');
    sessionStorage.setItem('kaicap-theme', currentTheme);
    sessionStorage.setItem('kaicap-subpage-theme', currentTheme);
  }
  applyTheme(currentTheme);

  function toggleTheme() {
    applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
    if (btn) {
      btn.classList.remove('pulse-vibrate');
      void btn.offsetWidth;
      btn.classList.add('pulse-vibrate');
    }
  }

  btn?.addEventListener('click', toggleTheme);
  window.addEventListener('keydown', (e) => {
    if (e.key === 't' || e.key === 'T') {
      if (!e.target.closest('input, textarea, select')) toggleTheme();
    }
  });

  if (!tendrilCanvas || !btn) return;
  const ctx = tendrilCanvas.getContext('2d');

  let width = window.innerWidth;
  let height = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  function resizeTendrilCanvas() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    tendrilCanvas.width = Math.round(width * dpr);
    tendrilCanvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', resizeTendrilCanvas, { passive: true });
  resizeTendrilCanvas();

  function getBtnCircle() {
    const rect = btn.getBoundingClientRect();
    return {
      cx: rect.left + rect.width * 0.5,
      cy: rect.top + rect.height * 0.5,
      r: Math.max(18, rect.width * 0.5)
    };
  }

  function circleSDF(px, py, c) {
    return Math.hypot(px - c.cx, py - c.cy) - c.r;
  }

  function getCircleAnchor(tx, ty, angleOffset, c) {
    const baseAngle = Math.atan2(ty - c.cy, tx - c.cx);
    const ang = baseAngle + angleOffset;
    const nx = Math.cos(ang);
    const ny = Math.sin(ang);
    const r = c.r - 3.0;
    return { x: c.cx + nx * r, y: c.cy + ny * r, nx, ny };
  }

  function evalCubic(x0, y0, x1, y1, x2, y2, x3, y3, t) {
    const mt = 1 - t;
    const mt2 = mt * mt;
    const t2 = t * t;
    const a = mt2 * mt, b = 3 * mt2 * t, c = 3 * mt * t2, d = t2 * t;
    return {
      x: a * x0 + b * x1 + c * x2 + d * x3,
      y: a * y0 + b * y1 + c * y2 + d * y3
    };
  }

  function evalCubicTangent(x0, y0, x1, y1, x2, y2, x3, y3, t) {
    const mt = 1 - t;
    const dx = 3 * mt * mt * (x1 - x0) + 6 * mt * t * (x2 - x1) + 3 * t * t * (x3 - x2);
    const dy = 3 * mt * mt * (y1 - y0) + 6 * mt * t * (y2 - y1) + 3 * t * t * (y3 - y2);
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  }

  const PROXIMITY_DIST = 105;
  const LATCH_DIST = 68;
  const SNAP_DIST = 135;
  const STRAND_COUNT = 5;

  let rawMouseX = -9999, rawMouseY = -9999;
  let prevMouseX = -9999, prevMouseY = -9999;
  let mouseVelX = 0, mouseVelY = 0;
  let pointerActive = false;
  let stalkingOtherUI = false;

  let lastTouchMs = 0;
  let touchReleaseTimer = null;

  function updateTouchPointer(e) {
    const t = e.touches && e.touches[0];
    if (!t) return;
    lastTouchMs = performance.now();
    if (touchReleaseTimer) { clearTimeout(touchReleaseTimer); touchReleaseTimer = null; }
    rawMouseX = t.clientX;
    rawMouseY = t.clientY;
    stalkingOtherUI = Boolean(e.target.closest('button, a, input, select, label') && !e.target.closest('#topThemeToggleBtn'));
    pointerActive = true;
  }

  window.addEventListener('touchstart', updateTouchPointer, { passive: true });
  window.addEventListener('touchmove', updateTouchPointer, { passive: true });
  window.addEventListener('touchend', () => {
    lastTouchMs = performance.now();
    if (touchReleaseTimer) clearTimeout(touchReleaseTimer);
    touchReleaseTimer = setTimeout(() => {
      pointerActive = false;
      stalkingOtherUI = false;
    }, 220);
  }, { passive: true });
  window.addEventListener('touchcancel', () => {
    lastTouchMs = performance.now();
    if (touchReleaseTimer) { clearTimeout(touchReleaseTimer); touchReleaseTimer = null; }
    pointerActive = false;
    stalkingOtherUI = false;
  }, { passive: true });

  window.addEventListener('mousemove', (e) => {
    if (performance.now() - lastTouchMs < 600) return;
    rawMouseX = e.clientX;
    rawMouseY = e.clientY;
    stalkingOtherUI = Boolean(e.target.closest('button, a, input, select, label') && !e.target.closest('#topThemeToggleBtn'));
    pointerActive = true;
  }, { passive: true });
  window.addEventListener('blur', () => { pointerActive = false; });
  document.addEventListener('mouseleave', () => { pointerActive = false; });

  const c0 = getBtnCircle();
  const angleOffsets = [0.08, -0.52, 0.44, -0.84, 0.78];
  const reachDelays = [0.00, 0.15, 0.30, 0.46, 0.60];
  const rootWidths = [8.2, 5.8, 6.8, 4.4, 3.8];
  const midWidths = [2.5, 1.8, 2.1, 1.4, 1.15];
  const curlSigns = [1, -1, 1, -1, -1];
  const tendrilSystem = {
    mode: 'dormant',
    tension: 0,
    snapCooldown: 0,
    gooScale: 0,
    gooX: c0.cx,
    gooY: c0.cy,
    strands: [],
    droplets: []
  };

  for (let i = 0; i < STRAND_COUNT; i++) {
    tendrilSystem.strands.push({
      angleOffset: angleOffsets[i],
      rootWidth: rootWidths[i],
      midWidth: midWidths[i],
      tipWidth: midWidths[i] * 1.65,
      tipAngleOffset: (Math.random() - 0.5) * 1.3,
      tipRadius: 2.5 + i * 1.5,
      stiffness: 165 + (i * 41) % 85,
      damping: 11.5 + (i * 1.7) % 4.0,
      phase: i * 2.17 + Math.random() * 1.5,
      reachDelay: reachDelays[i],
      latchDelay: i * 0.055,
      latchProgress: 0,
      curlSign: curlSigns[i],
      rootX: c0.cx, rootY: c0.cy, nx: -1, ny: 1,
      c1x: c0.cx, c1y: c0.cy, c1vx: 0, c1vy: 0,
      c2x: c0.cx, c2y: c0.cy, c2vx: 0, c2vy: 0,
      tipX: c0.cx, tipY: c0.cy, tipVx: 0, tipVy: 0,
      extension: 0
    });
  }

  function spawnSnapDroplets(s) {
    for (let k = 0; k < 2; k++) {
      const t = 0.42 + Math.random() * 0.42;
      const pt = evalCubic(s.rootX, s.rootY, s.c1x, s.c1y, s.c2x, s.c2y, s.tipX, s.tipY, t);
      const dx = s.rootX - pt.x;
      const dy = s.rootY - pt.y;
      const dist = Math.hypot(dx, dy) || 1;
      tendrilSystem.droplets.push({
        x: pt.x + (Math.random() - 0.5) * 7,
        y: pt.y + (Math.random() - 0.5) * 7,
        vx: (dx / dist) * (150 + Math.random() * 140) + (Math.random() - 0.5) * 80,
        vy: (dy / dist) * (150 + Math.random() * 140) + (Math.random() - 0.5) * 80,
        radius: 1.5 + Math.random() * 2.2,
        life: 1.0
      });
    }
  }

  function triggerSnapBack() {
    tendrilSystem.mode = 'snapping';
    tendrilSystem.snapCooldown = 0.32;
    tendrilSystem.tension = 0;
    for (let i = 0; i < tendrilSystem.strands.length; i++) {
      const s = tendrilSystem.strands[i];
      spawnSnapDroplets(s);
      const dx = s.rootX - s.tipX;
      const dy = s.rootY - s.tipY;
      s.tipVx = dx * 5.8 + (Math.random() - 0.5) * 160;
      s.tipVy = dy * 5.8 + (Math.random() - 0.5) * 160;
      s.c2vx += dx * 2.2;
      s.c2vy += dy * 2.2;
    }
  }

  function updateTendrils(dt, elapsed) {
    const c = getBtnCircle();
    if (tendrilSystem.snapCooldown > 0) {
      tendrilSystem.snapCooldown = Math.max(0, tendrilSystem.snapCooldown - dt);
    }

    const distToBtn = circleSDF(rawMouseX, rawMouseY, c);
    const stalkMaxDist = PROXIMITY_DIST * 1.45;

    if (!pointerActive) {
      if (tendrilSystem.mode === 'latched') triggerSnapBack();
      else if (tendrilSystem.mode === 'reaching') tendrilSystem.mode = 'dormant';
    } else if (stalkingOtherUI) {
      tendrilSystem.mode = distToBtn < stalkMaxDist ? 'reaching' : 'dormant';
    } else {
      if (tendrilSystem.mode === 'dormant') {
        if (tendrilSystem.snapCooldown <= 0 && distToBtn < PROXIMITY_DIST) {
          tendrilSystem.mode = distToBtn < LATCH_DIST ? 'latched' : 'reaching';
        }
      } else if (tendrilSystem.mode === 'reaching') {
        if (distToBtn > PROXIMITY_DIST + 18) tendrilSystem.mode = 'dormant';
        else if (distToBtn < LATCH_DIST && tendrilSystem.snapCooldown <= 0) tendrilSystem.mode = 'latched';
      } else if (tendrilSystem.mode === 'latched') {
        if (distToBtn > SNAP_DIST) triggerSnapBack();
      } else if (tendrilSystem.mode === 'snapping') {
        let maxExt = 0;
        for (let i = 0; i < tendrilSystem.strands.length; i++) {
          maxExt = Math.max(maxExt, tendrilSystem.strands[i].extension);
        }
        if (maxExt < 0.04 && tendrilSystem.snapCooldown <= 0) {
          tendrilSystem.mode = distToBtn < PROXIMITY_DIST ? 'reaching' : 'dormant';
        }
      }
    }

    if (tendrilSystem.mode === 'latched') {
      const rawT = Math.max(0, (distToBtn - LATCH_DIST * 0.65) / (SNAP_DIST - LATCH_DIST * 0.65));
      tendrilSystem.tension = Math.min(1, rawT);
    } else {
      tendrilSystem.tension += (0 - tendrilSystem.tension) * (1 - Math.exp(-dt * 12));
    }

    const insideBtn = distToBtn < -2;
    const targetGooScale = (tendrilSystem.mode === 'latched' && !insideBtn) ? 1.0 : 0.0;
    const gooRate = targetGooScale > tendrilSystem.gooScale ? 15.0 : 9.5;
    tendrilSystem.gooScale += (targetGooScale - tendrilSystem.gooScale) * (1 - Math.exp(-dt * gooRate));
    if (tendrilSystem.mode === 'latched') {
      tendrilSystem.gooX = rawMouseX;
      tendrilSystem.gooY = rawMouseY;
    }

    for (let i = 0; i < tendrilSystem.strands.length; i++) {
      const s = tendrilSystem.strands[i];
      if (tendrilSystem.mode === 'reaching' || tendrilSystem.mode === 'latched') {
        const anchor = getCircleAnchor(rawMouseX, rawMouseY, s.angleOffset, c);
        const ar = 1 - Math.exp(-dt * 16);
        s.rootX += (anchor.x - s.rootX) * ar;
        s.rootY += (anchor.y - s.rootY) * ar;
        s.nx += (anchor.nx - s.nx) * ar;
        s.ny += (anchor.ny - s.ny) * ar;
      }

      if (tendrilSystem.mode === 'reaching') {
        s.latchProgress = Math.max(0, s.latchProgress - dt * 3);
        const maxD = stalkingOtherUI ? PROXIMITY_DIST * 1.45 : PROXIMITY_DIST;
        const prox = Math.max(0, 1 - distToBtn / maxD);
        let reachFrac = Math.max(0, Math.min(1, (prox - s.reachDelay) / Math.max(0.25, 1 - s.reachDelay)));
        if (stalkingOtherUI) reachFrac = Math.min(reachFrac, 0.44);
        const dx = rawMouseX - s.rootX;
        const dy = rawMouseY - s.rootY;
        const perpX = -s.ny, perpY = s.nx;
        const irrWriggle =
          Math.sin(elapsed * (stalkingOtherUI ? 7.5 : 4.7) + s.phase) * 0.55 +
          Math.sin(elapsed * 8.3 - s.phase * 1.9) * 0.30 +
          Math.cos(elapsed * 13.1 + s.phase * 2.7) * 0.15;
        const wriggle = (irrWriggle * (stalkingOtherUI ? 6 : 11) + s.curlSign * 5.5) * reachFrac;
        const reachScale = stalkingOtherUI ? (0.18 + 0.34 * reachFrac) : (0.22 + 0.62 * reachFrac);
        const tx = s.rootX + dx * reachScale + perpX * wriggle;
        const ty = s.rootY + dy * reachScale + perpY * wriggle;
        s.extension += (reachFrac * (stalkingOtherUI ? 0.52 : 0.78) - s.extension) * (1 - Math.exp(-dt * (12 - i * 1.1)));
        s.tipX += (tx - s.tipX) * (1 - Math.exp(-dt * (14 - i * 1.2)));
        s.tipY += (ty - s.tipY) * (1 - Math.exp(-dt * (14 - i * 1.2)));
      } else if (tendrilSystem.mode === 'latched') {
        s.latchProgress = Math.min(1, s.latchProgress + dt / Math.max(0.06, 0.14 + s.latchDelay));
        const targetE = (insideBtn ? 0.15 : 1.0) * s.latchProgress;
        s.extension += (targetE - s.extension) * (1 - Math.exp(-dt * 16));
        const toRoot = Math.atan2(s.rootY - rawMouseY, s.rootX - rawMouseX);
        const gripAng = toRoot + s.tipAngleOffset;
        const gripR = s.tipRadius * (1 - tendrilSystem.tension * 0.45);
        const tx = rawMouseX + Math.cos(gripAng) * gripR;
        const ty = rawMouseY + Math.sin(gripAng) * gripR;
        const follow = 1 - Math.exp(-dt * (28 - i * 2.5));
        s.tipX += (tx - s.tipX) * follow;
        s.tipY += (ty - s.tipY) * follow;
        s.tipVx = mouseVelX * 0.35;
        s.tipVy = mouseVelY * 0.35;
      } else if (tendrilSystem.mode === 'snapping') {
        s.latchProgress = 0;
        const ax = (s.rootX - s.tipX) * 260 - s.tipVx * 13.5;
        const ay = (s.rootY - s.tipY) * 260 - s.tipVy * 13.5;
        s.tipVx += ax * dt;
        s.tipVy += ay * dt;
        s.tipX += s.tipVx * dt;
        s.tipY += s.tipVy * dt;
        s.extension = Math.min(1, Math.hypot(s.tipX - s.rootX, s.tipY - s.rootY) / 36);
      } else {
        s.latchProgress = 0;
        s.extension += (0 - s.extension) * (1 - Math.exp(-dt * 10));
        s.tipX += (s.rootX - s.tipX) * (1 - Math.exp(-dt * 12));
        s.tipY += (s.rootY - s.tipY) * (1 - Math.exp(-dt * 12));
      }

      const dx = s.tipX - s.rootX;
      const dy = s.tipY - s.rootY;
      const span = Math.hypot(dx, dy) || 1;
      const perpX = -dy / span, perpY = dx / span;
      const irrSway =
        Math.sin(elapsed * 2.13 + s.phase) * 0.52 +
        Math.sin(elapsed * 4.87 - s.phase * 1.7) * 0.31 +
        Math.cos(elapsed * 8.41 + s.phase * 2.3) * 0.17;
      const irrSway2 =
        Math.cos(elapsed * 2.71 + s.phase * 1.3) * 0.55 +
        Math.sin(elapsed * 6.19 + s.phase * 2.9) * 0.45;
      const slackBow = (1 - tendrilSystem.tension * 0.72) * irrSway * Math.min(span * 0.17, 18);
      const slackBow2 = (1 - tendrilSystem.tension * 0.72) * irrSway2 * Math.min(span * 0.15, 16);
      const curveOff = (s.angleOffset * 18) * (1 - tendrilSystem.tension * 0.55);
      const vibAmp = tendrilSystem.tension > 0.38 ? Math.pow((tendrilSystem.tension - 0.38) / 0.62, 1.5) * 4.2 : 0;
      const vib = (Math.sin(elapsed * 53 + s.phase * 3.1) + Math.cos(elapsed * 71 - s.phase) * 0.5) * vibAmp;

      const c1tx = s.rootX + dx * 0.32 + s.nx * Math.min(span * 0.16, 18) + perpX * (slackBow * 0.65 + curveOff + vib);
      const c1ty = s.rootY + dy * 0.32 + s.ny * Math.min(span * 0.16, 18) + perpY * (slackBow * 0.65 + curveOff + vib);
      const c2tx = s.rootX + dx * 0.68 + perpX * (-slackBow2 * 0.65 - curveOff * 0.4 + vib * 1.15) - mouseVelX * 0.016;
      const c2ty = s.rootY + dy * 0.68 + perpY * (-slackBow2 * 0.65 - curveOff * 0.4 + vib * 1.15) - mouseVelY * 0.016;

      const k = s.stiffness * (1 + tendrilSystem.tension * 0.9);
      const d = s.damping;
      s.c1vx += ((c1tx - s.c1x) * k - s.c1vx * d) * dt;
      s.c1vy += ((c1ty - s.c1y) * k - s.c1vy * d) * dt;
      s.c1x += s.c1vx * dt;
      s.c1y += s.c1vy * dt;
      s.c2vx += ((c2tx - s.c2x) * k - s.c2vx * d) * dt;
      s.c2vy += ((c2ty - s.c2y) * k - s.c2vy * d) * dt;
      s.c2x += s.c2vx * dt;
      s.c2y += s.c2vy * dt;
    }

    for (let i = tendrilSystem.droplets.length - 1; i >= 0; i--) {
      const drop = tendrilSystem.droplets[i];
      const dx = c.cx - drop.x, dy = c.cy - drop.y;
      const dist = Math.hypot(dx, dy) || 1;
      drop.vx += (dx / dist) * 680 * dt;
      drop.vy += (dy / dist) * 680 * dt;
      drop.vx *= Math.exp(-dt * 3.0);
      drop.vy *= Math.exp(-dt * 3.0);
      drop.x += drop.vx * dt;
      drop.y += drop.vy * dt;
      drop.life -= dt * 2.4;
      if (drop.life <= 0 || circleSDF(drop.x, drop.y, c) < -2) {
        tendrilSystem.droplets.splice(i, 1);
      }
    }
  }

  function drawStrand(s, tension, isDark) {
    const span = Math.hypot(s.tipX - s.rootX, s.tipY - s.rootY);
    if (span < 4 || s.extension < 0.02) return;
    const STEPS = 14;
    const leftPts = [], rightPts = [], centerPts = [], specPts = [];
    const thinFactor = 1 - tension * 0.44;
    const extScale = Math.min(1, s.extension * 1.2);

    for (let step = 0; step <= STEPS; step++) {
      const t = step / STEPS;
      const pt = evalCubic(s.rootX, s.rootY, s.c1x, s.c1y, s.c2x, s.c2y, s.tipX, s.tipY, t);
      const tan = evalCubicTangent(s.rootX, s.rootY, s.c1x, s.c1y, s.c2x, s.c2y, s.tipX, s.tipY, t);
      const nx = -tan.y, ny = tan.x;
      const rootFlare = Math.pow(1 - t, 3.2) * s.rootWidth;
      const tipFlare = (tendrilSystem.mode === 'latched' ? Math.pow(t, 3.0) * s.tipWidth : 0);
      const waist = s.midWidth * thinFactor * (1 - 0.35 * Math.sin(t * Math.PI));
      const tipTaper = tendrilSystem.mode === 'latched' ? 1.0 : (1 - Math.pow(t, 2.2) * 0.85);
      const halfW = Math.max(0.6, (rootFlare + waist + tipFlare) * tipTaper * extScale);

      leftPts.push({ x: pt.x + nx * halfW, y: pt.y + ny * halfW });
      rightPts.push({ x: pt.x - nx * halfW, y: pt.y - ny * halfW });
      centerPts.push(pt);
      specPts.push({ x: pt.x + (nx * 0.42 - 0.32) * halfW, y: pt.y + (ny * 0.42 - 0.32) * halfW });
    }

    ctx.beginPath();
    ctx.moveTo(leftPts[0].x, leftPts[0].y);
    for (let i = 1; i <= STEPS; i++) ctx.lineTo(leftPts[i].x, leftPts[i].y);
    for (let i = STEPS; i >= 0; i--) ctx.lineTo(rightPts[i].x, rightPts[i].y);
    ctx.closePath();

    ctx.save();
    ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.45)' : 'rgba(0, 0, 0, 0.22)';
    ctx.shadowBlur = isDark ? 6 : 5;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = isDark ? 'rgba(176, 192, 222, 0.85)' : '#0b0c10';
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(specPts[1].x, specPts[1].y);
    for (let i = 2; i < STEPS; i++) ctx.lineTo(specPts[i].x, specPts[i].y);
    ctx.strokeStyle = isDark ? 'rgba(232, 242, 255, 0.52)' : 'rgba(220, 228, 244, 0.42)';
    ctx.lineWidth = Math.max(0.7, s.midWidth * 0.36 * extScale);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(centerPts[1].x, centerPts[1].y);
    for (let i = 2; i < STEPS; i++) ctx.lineTo(centerPts[i].x, centerPts[i].y);
    ctx.strokeStyle = isDark ? 'rgba(100, 120, 165, 0.22)' : 'rgba(165, 178, 225, 0.14)';
    ctx.lineWidth = Math.max(1.0, s.midWidth * 0.80 * extScale);
    ctx.stroke();
    ctx.restore();
  }

  function drawWebbing(tension, isDark) {
    if (tendrilSystem.mode !== 'latched' && tendrilSystem.mode !== 'reaching') return;
    const c = getBtnCircle();
    const strands = tendrilSystem.strands;
    const linkPositions = [0.26, 0.54, 0.78];
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < strands.length - 1; i++) {
      const a = strands[i], b = strands[i + 1];
      if (a.extension < 0.25 || b.extension < 0.25) continue;
      for (let j = 0; j < linkPositions.length; j++) {
        if ((i + j) % 2 === 1 && j === 1) continue;
        const tA = linkPositions[j] + (i % 2 === 0 ? 0.04 : -0.04);
        const tB = linkPositions[j] + (i % 2 === 0 ? -0.05 : 0.05);
        const pA = evalCubic(a.rootX, a.rootY, a.c1x, a.c1y, a.c2x, a.c2y, a.tipX, a.tipY, tA);
        const pB = evalCubic(b.rootX, b.rootY, b.c1x, b.c1y, b.c2x, b.c2y, b.tipX, b.tipY, tB);
        const dist = Math.hypot(pB.x - pA.x, pB.y - pA.y);
        if (dist < 4 || dist > 62) continue;
        const midX = (pA.x + pB.x) * 0.5, midY = (pA.y + pB.y) * 0.5;
        const toCX = c.cx - midX, toCY = c.cy - midY;
        const toCLen = Math.hypot(toCX, toCY) || 1;
        const sag = (1 - tension * 0.6) * Math.min(dist * 0.24, 10);
        const ctrlX = midX + (toCX / toCLen) * sag, ctrlY = midY + (toCY / toCLen) * sag;
        const alpha = Math.max(0, 1 - dist / 66) * Math.min(a.extension, b.extension) * 0.9;
        const w = Math.max(0.6, (1.7 - dist * 0.02) * (1 - tension * 0.35));

        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.quadraticCurveTo(ctrlX, ctrlY, pB.x, pB.y);
        ctx.strokeStyle = isDark ? `rgba(176, 192, 222, ${(alpha * 0.78).toFixed(3)})` : `rgba(11, 12, 16, ${alpha.toFixed(3)})`;
        ctx.lineWidth = w;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y - 0.5);
        ctx.quadraticCurveTo(ctrlX, ctrlY - 0.5, pB.x, pB.y - 0.5);
        ctx.strokeStyle = isDark ? `rgba(232, 242, 255, ${(alpha * 0.45).toFixed(3)})` : `rgba(220, 228, 244, ${(alpha * 0.35).toFixed(3)})`;
        ctx.lineWidth = 0.6;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawGooCoating(elapsed, isDark) {
    const s = tendrilSystem.gooScale;
    if (s < 0.02) return;
    const c = getBtnCircle();
    const cx = tendrilSystem.gooX, cy = tendrilSystem.gooY;
    const pullAngle = Math.atan2(c.cy - cy, c.cx - cx);
    const speed = Math.hypot(mouseVelX, mouseVelY);
    const velAngle = speed > 15 ? Math.atan2(-mouseVelY, -mouseVelX) : pullAngle;

    ctx.save();
    ctx.translate(cx, cy);

    for (let k = 0; k < 4; k++) {
      const ang = velAngle + (k - 1.5) * 0.65 + Math.sin(elapsed * 5.5 + k * 2.1) * 0.22;
      const len = (9 + (k % 2) * 4 + Math.min(speed * 0.014, 7)) * s;
      const tx = Math.cos(ang) * len, ty = Math.sin(ang) * len;
      const px = -Math.sin(ang), py = Math.cos(ang);
      ctx.beginPath();
      ctx.moveTo(px * 2.2 * s, py * 2.2 * s);
      ctx.quadraticCurveTo(tx * 0.55 + px * 1.9 * s, ty * 0.55 + py * 1.9 * s, tx, ty);
      ctx.quadraticCurveTo(tx * 0.55 - px * 1.9 * s, ty * 0.55 - py * 1.9 * s, -px * 2.2 * s, -py * 2.2 * s);
      ctx.closePath();
      ctx.fillStyle = isDark ? '#e4ecfc' : '#070709';
      ctx.fill();
    }

    const LOBES = 16;
    const baseR = 9.8 * s;
    ctx.beginPath();
    for (let i = 0; i <= LOBES; i++) {
      const a = (i / LOBES) * Math.PI * 2;
      const wobble = Math.sin(a * 3 + elapsed * 4.2) * 1.5 * s + Math.cos(a * 5 - elapsed * 5.6) * 0.9 * s;
      const pullStretch = Math.max(0, Math.cos(a - pullAngle)) * 3.6 * s;
      const r = baseR + wobble + pullStretch;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.shadowColor = isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(0, 0, 0, 0.26)';
    ctx.shadowBlur = 7;
    ctx.fillStyle = isDark ? '#e8effe' : '#060608';
    ctx.fill();

    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.arc(-2.2 * s, -2.2 * s, 4.4 * s, Math.PI * 1.05, Math.PI * 1.72);
    ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.96)' : 'rgba(250, 252, 255, 0.78)';
    ctx.lineWidth = Math.max(0.9, 1.8 * s);
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(-3.6 * s, -3.8 * s, 1.3 * s, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  }

  function drawDroplets(isDark) {
    if (tendrilSystem.droplets.length === 0) return;
    ctx.save();
    for (let i = 0; i < tendrilSystem.droplets.length; i++) {
      const d = tendrilSystem.droplets[i];
      const r = d.radius * Math.min(1, d.life * 1.4);
      if (r < 0.4) continue;
      ctx.beginPath();
      ctx.arc(d.x, d.y, r, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? '#e4ecfc' : '#070709';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(d.x - r * 0.3, d.y - r * 0.3, r * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? '#ffffff' : 'rgba(245, 248, 255, 0.75)';
      ctx.fill();
    }
    ctx.restore();
  }

  const idleFeelers = [0.4, 1.35, 2.15, 2.95, 3.85, 4.7, 5.55].map((ang, i) => ({
    baseAngle: ang + (Math.random() - 0.5) * 0.35,
    maxLen: 8 + Math.random() * 11,
    baseWidth: 1.6 + Math.random() * 1.4,
    curlSign: i % 2 === 0 ? 1 : -1,
    cyclePeriod: 3.2 + Math.random() * 2.6,
    cycleOffset: i * 0.85 + Math.random() * 0.6,
    p1: Math.random() * 10,
    p2: Math.random() * 10
  }));

  const pulseWaves = [];
  let nextPulseAt = performance.now() + 1800;
  let pulseQuiverUntil = 0;
  let crackStartAt = -99999;
  let crackList = [];
  const dustPuffs = [];
  const dirtCrumbs = [];
  let crackDustSpawned = false;

  function buildVibrationCracks() {
    const count = 5;
    const base = Math.random() * Math.PI * 2;
    const list = [];
    for (let i = 0; i < count; i++) {
      const ang = base + (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const len = i === 0 ? (34 + Math.random() * 14) : (16 + Math.random() * 20);
      const segs = [];
      let curOff = 0;
      for (let s = 1; s <= 6; s++) {
        curOff += (Math.random() - 0.5) * (i === 0 ? 7.5 : 5.5);
        segs.push({ u: s / 6, off: curOff });
      }
      const chips = [];
      if (i < 3) {
        for (let ch = 0; ch < 3; ch++) {
          chips.push({
            u: 0.2 + Math.random() * 0.55,
            side: Math.random() > 0.5 ? 1 : -1,
            dist: 2 + Math.random() * 6,
            size: 0.8 + Math.random() * 1.1,
            fall: 2 + Math.random() * 5
          });
        }
      }
      list.push({
        ang, len, baseWidth: i === 0 ? 2.4 : (1.1 + Math.random() * 0.7),
        segs, chips, hasFork: i < 3, forkU: 0.32 + Math.random() * 0.15,
        forkSide: Math.random() > 0.5 ? 1 : -1, forkLen: 9 + Math.random() * 11,
        forkJitter: (Math.random() - 0.5) * 4.5
      });
    }
    return list;
  }

  function spawnCrackDust(c) {
    for (let i = 0; i < crackList.length; i++) {
      const cr = crackList[i];
      const outX = Math.cos(cr.ang), outY = Math.sin(cr.ang);
      if (i < 4) {
        const dist = c.r + cr.len * (0.25 + Math.random() * 0.45);
        dustPuffs.push({
          x: c.cx + outX * dist, y: c.cy + outY * dist,
          vx: outX * (8 + Math.random() * 14) + (Math.random() - 0.5) * 10,
          vy: outY * (8 + Math.random() * 14) + 6 + Math.random() * 8,
          r: 3.5 + Math.random() * 3.5, maxR: 13 + Math.random() * 9,
          life: 1.0, decay: 0.72 + Math.random() * 0.35
        });
      }
      const crumbCount = i === 0 ? 6 : 3;
      for (let k = 0; k < crumbCount; k++) {
        const dist = c.r - 2 + Math.random() * (cr.len * 0.8);
        const px = -outY, py = outX;
        const side = (Math.random() - 0.5) * 8;
        dirtCrumbs.push({
          x: c.cx + outX * dist + px * side, y: c.cy + outY * dist + py * side,
          vx: outX * (12 + Math.random() * 28) + (Math.random() - 0.5) * 24,
          vy: outY * (10 + Math.random() * 22) - 10 + Math.random() * 14,
          size: 1.0 + Math.random() * 1.6, rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 6, life: 1.0, decay: 0.78 + Math.random() * 0.45
        });
      }
    }
  }

  function drawOrbCrackAndPeek(elapsed, nowMs, isDark) {
    const age = nowMs - crackStartAt;
    const CRACK_DUR = 1850;
    if (age < 0 || age > CRACK_DUR || crackList.length === 0) return;
    const t = age / CRACK_DUR;
    const fadeOut = t > 0.68 ? Math.max(0, 1 - (t - 0.68) / 0.32) : 1.0;
    const c = getBtnCircle();
    ctx.save();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    for (let i = 0; i < crackList.length; i++) {
      const cr = crackList[i];
      const localT = Math.max(0, t - i * 0.035);
      const growRaw = Math.min(1, localT / 0.38);
      const grow = 1 - Math.pow(1 - growRaw, 2.2);
      if (grow <= 0.01) continue;
      const alpha = Math.min(1, localT / 0.12) * fadeOut;
      if (alpha <= 0.01) continue;
      const outX = Math.cos(cr.ang), outY = Math.sin(cr.ang);
      const px = -outY, py = outX;
      const startX = c.cx + outX * (c.r - 5);
      const startY = c.cy + outY * (c.r - 5);
      const pts = [{ x: startX, y: startY, u: 0 }];
      for (let s = 0; s < cr.segs.length; s++) {
        const seg = cr.segs[s];
        if (seg.u > grow) {
          const prevU = s === 0 ? 0 : cr.segs[s - 1].u;
          const prevOff = s === 0 ? 0 : cr.segs[s - 1].off;
          const frac = (grow - prevU) / Math.max(0.001, seg.u - prevU);
          const curOff = prevOff + (seg.off - prevOff) * frac;
          const dist = cr.len * grow;
          pts.push({ x: startX + outX * dist + px * curOff, y: startY + outY * dist + py * curOff, u: grow });
          break;
        }
        const dist = cr.len * seg.u;
        pts.push({ x: startX + outX * dist + px * seg.off, y: startY + outY * dist + py * seg.off, u: seg.u });
      }
      if (pts.length >= 2) {
        const leftSide = [], rightSide = [];
        for (let k = 0; k < pts.length; k++) {
          const p = pts[k];
          const taper = Math.pow(Math.max(0, 1 - p.u / Math.max(0.05, grow)), 1.25);
          const hw = cr.baseWidth * 0.5 * taper;
          leftSide.push({ x: p.x + px * hw, y: p.y + py * hw });
          rightSide.push({ x: p.x - px * hw, y: p.y - py * hw });
        }
        ctx.beginPath();
        ctx.moveTo(leftSide[0].x, leftSide[0].y);
        for (let k = 1; k < leftSide.length; k++) ctx.lineTo(leftSide[k].x, leftSide[k].y);
        for (let k = rightSide.length - 1; k >= 0; k--) ctx.lineTo(rightSide[k].x, rightSide[k].y);
        ctx.closePath();
        ctx.fillStyle = isDark ? `rgba(2, 3, 8, ${(0.95 * alpha).toFixed(3)})` : `rgba(10, 12, 18, ${(0.88 * alpha).toFixed(3)})`;
        ctx.fill();
      }
    }
    ctx.restore();
    if (!crackDustSpawned && t >= 0.10) { crackDustSpawned = true; spawnCrackDust(c); }
    if (t > 0.22 && t < 0.88) {
      const mainAngle = crackList[0].ang;
      ctx.save();
      const peekAmt = Math.sin(((t - 0.22) / 0.66) * Math.PI);
      for (let k = 0; k < 2; k++) {
        const ang = mainAngle + (k === 0 ? -0.14 : 0.16);
        const nx = Math.cos(ang), ny = Math.sin(ang);
        const tx = -ny, ty = nx;
        const len = (k === 0 ? 15 : 10) * peekAmt;
        if (len < 1.5) continue;
        const curl = (k === 0 ? 1 : -1) * len * 0.45 + Math.sin(elapsed * 14 + k * 2.5) * 3.0 * peekAmt;
        const rx = c.cx + nx * (c.r - 2.5), ry = c.cy + ny * (c.r - 2.5);
        const p1x = rx + nx * (len * 0.4) + tx * (curl * 0.5), p1y = ry + ny * (len * 0.4) + ty * (curl * 0.5);
        const tipX = rx + nx * len + tx * curl, tipY = ry + ny * len + ty * curl;
        const hw = (k === 0 ? 2.6 : 1.9) * peekAmt;
        ctx.beginPath();
        ctx.moveTo(rx + tx * hw, ry + ty * hw);
        ctx.quadraticCurveTo(p1x + tx * hw * 0.45, p1y + ty * hw * 0.45, tipX, tipY);
        ctx.quadraticCurveTo(p1x - tx * hw * 0.45, p1y - ty * hw * 0.45, rx - tx * hw, ry - ty * hw);
        ctx.closePath();
        ctx.fillStyle = isDark ? 'rgba(176, 192, 222, 0.88)' : '#0b0c10';
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function updateAndDrawCrackDust(dt, isDark) {
    if (dustPuffs.length > 0) {
      ctx.save();
      for (let i = dustPuffs.length - 1; i >= 0; i--) {
        const p = dustPuffs[i];
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= Math.exp(-dt * 2.2); p.vy *= Math.exp(-dt * 1.8);
        p.r += (p.maxR - p.r) * (1 - Math.exp(-dt * 2.8));
        p.life -= p.decay * dt;
        if (p.life <= 0.01) { dustPuffs.splice(i, 1); continue; }
        const a = p.life * (isDark ? 0.14 : 0.18);
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        grad.addColorStop(0, isDark ? `rgba(170, 185, 215, ${a.toFixed(3)})` : `rgba(55, 62, 78, ${a.toFixed(3)})`);
        grad.addColorStop(1, isDark ? 'rgba(170, 185, 215, 0)' : 'rgba(55, 62, 78, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    if (dirtCrumbs.length > 0) {
      ctx.save();
      for (let i = dirtCrumbs.length - 1; i >= 0; i--) {
        const d = dirtCrumbs[i];
        d.vy += 115 * dt; d.vx *= Math.exp(-dt * 1.4);
        d.x += d.vx * dt; d.y += d.vy * dt; d.rot += d.vrot * dt;
        d.life -= d.decay * dt;
        if (d.life <= 0.01) { dirtCrumbs.splice(i, 1); continue; }
        ctx.save();
        ctx.translate(d.x, d.y);
        ctx.rotate(d.rot);
        ctx.fillStyle = isDark ? `rgba(175, 190, 218, ${(d.life * 0.55).toFixed(3)})` : `rgba(28, 32, 42, ${(d.life * 0.65).toFixed(3)})`;
        ctx.fillRect(-d.size * 0.5, -d.size * 0.4, d.size, d.size * 0.8);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  function updateAndDrawPulseWaves(dt, nowMs, isDark) {
    const c = getBtnCircle();
    if (nowMs >= nextPulseAt) {
      pulseWaves.push({ r: c.r - 1, maxR: c.r + 24, alpha: 0.24 });
      nextPulseAt = nowMs + 4800 + Math.random() * 2000;
      pulseQuiverUntil = nowMs + 320;
      crackStartAt = nowMs + 120;
      crackList = buildVibrationCracks();
      crackDustSpawned = false;
      btn.classList.remove('pulse-vibrate');
      void btn.offsetWidth;
      btn.classList.add('pulse-vibrate');
    }
    if (pulseWaves.length === 0) return;

    ctx.save();
    for (let i = pulseWaves.length - 1; i >= 0; i--) {
      const pw = pulseWaves[i];
      const progress = (pw.r - c.r) / (pw.maxR - c.r);
      pw.r += dt * (28 - progress * 10);
      const curAlpha = Math.max(0, pw.alpha * (1 - progress) * (1 - progress));
      if (pw.r >= pw.maxR || curAlpha <= 0.01) {
        pulseWaves.splice(i, 1);
        continue;
      }
      ctx.beginPath();
      ctx.arc(c.cx, c.cy, pw.r, 0, Math.PI * 2);
      ctx.strokeStyle = isDark ? `rgba(185, 208, 248, ${curAlpha.toFixed(3)})` : `rgba(12, 14, 20, ${(curAlpha * 0.65).toFixed(3)})`;
      ctx.lineWidth = Math.max(0.5, 1.2 * (1 - progress));
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawIdleFeelers(elapsed, isDark) {
    const c = getBtnCircle();
    ctx.save();
    for (let i = 0; i < idleFeelers.length; i++) {
      const f = idleFeelers[i];
      const phase = ((elapsed + f.cycleOffset) % f.cyclePeriod) / f.cyclePeriod;
      if (phase > 0.62) continue;
      const life = Math.sin((phase / 0.62) * Math.PI);
      const len = f.maxLen * Math.pow(life, 0.85);
      if (len < 1.5) continue;

      const ang = f.baseAngle + Math.sin(elapsed * 1.9 + f.p1) * 0.16;
      const nx = Math.cos(ang), ny = Math.sin(ang);
      const tx = -ny, ty = nx;
      const quiver = pulseQuiverUntil > performance.now() ? Math.sin(elapsed * 55 + f.p1) * 2.2 : 0;
      const bend1 = f.curlSign * len * 0.42 + Math.sin(elapsed * 3.7 + f.p2) * 3.2 * life + quiver;
      const bend2 = -f.curlSign * len * 0.35 + Math.cos(elapsed * 5.1 + f.p1) * 3.8 * life - quiver;

      const rx = c.cx + nx * (c.r - 2.5);
      const ry = c.cy + ny * (c.r - 2.5);
      const p1x = rx + nx * (len * 0.36) + tx * bend1;
      const p1y = ry + ny * (len * 0.36) + ty * bend1;
      const p2x = rx + nx * (len * 0.74) + tx * bend2;
      const p2y = ry + ny * (len * 0.74) + ty * bend2;
      const tipX = rx + nx * len + tx * (bend2 * 1.25);
      const tipY = ry + ny * len + ty * (bend2 * 1.25);

      const hw = f.baseWidth * (0.4 + 0.6 * life);
      ctx.beginPath();
      ctx.moveTo(rx + tx * hw, ry + ty * hw);
      ctx.bezierCurveTo(p1x + tx * hw * 0.55, p1y + ty * hw * 0.55, p2x + tx * hw * 0.22, p2y + ty * hw * 0.22, tipX, tipY);
      ctx.bezierCurveTo(p2x - tx * hw * 0.22, p2y - ty * hw * 0.22, p1x - tx * hw * 0.55, p1y - ty * hw * 0.55, rx - tx * hw, ry - ty * hw);
      ctx.closePath();
      ctx.fillStyle = isDark ? 'rgba(176, 192, 222, 0.80)' : '#0b0c10';
      ctx.fill();
    }
    ctx.restore();
  }

  let lastT = performance.now();
  const startT = lastT;
  function tickSymbiote(now) {
    requestAnimationFrame(tickSymbiote);
    if (document.hidden) { lastT = now; return; }
    const dt = Math.min((now - lastT) * 0.001, 0.05);
    lastT = now;
    const elapsed = (now - startT) * 0.001;

    const vx = (rawMouseX - prevMouseX) / Math.max(dt, 0.004);
    const vy = (rawMouseY - prevMouseY) / Math.max(dt, 0.004);
    mouseVelX += (vx - mouseVelX) * (1 - Math.exp(-dt * 12));
    mouseVelY += (vy - mouseVelY) * (1 - Math.exp(-dt * 12));
    prevMouseX = rawMouseX;
    prevMouseY = rawMouseY;

    updateTendrils(dt, elapsed);

    const isDark = currentTheme === 'dark';
    ctx.clearRect(0, 0, width, height);
    updateAndDrawPulseWaves(dt, now, isDark);
    drawIdleFeelers(elapsed, isDark);
    drawOrbCrackAndPeek(elapsed, now, isDark);
    updateAndDrawCrackDust(dt, isDark);
    drawWebbing(tendrilSystem.tension, isDark);
    for (let i = 0; i < tendrilSystem.strands.length; i++) {
      drawStrand(tendrilSystem.strands[i], tendrilSystem.tension, isDark);
    }
    drawDroplets(isDark);
    drawGooCoating(elapsed, isDark);
  }
  requestAnimationFrame(tickSymbiote);
})();
