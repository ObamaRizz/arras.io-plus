(() => {
  'use strict';

  const MOD = window.__ARRAS_MOD__;
  if (!MOD) return;
  const cfg = MOD.cfg;

  // Render our UI 100% into an offscreen Canvas2D synced to WebGL2 `u_tex` (`MOD.drawCanvasQuad`)
  // Styled identically to arras.io+'s green arrow tabs (#8abc3f) and Options side menu (#a7a7af)!
  const uiCanvas = document.createElement('canvas');
  const ctx = uiCanvas.getContext('2d');

  let openMode = 'none'; // 'none' | 'standalone' | 'options_tab'
  let activeDrag = null; // null | { key, min, max, x0, x1 }
  let hitTargets = [];   // interactive rects in WebGL pixel coordinates (W, H)
  let dirty = true;
  let lastRenderKey = '';

  const CHECKBOXES = [
    { key: 'desertRtx', label: 'Desert 2.5D RTX [F4]', sec: 'Desert Visuals' },
    { key: 'desertWalls3d', label: 'Sandstone Mesas', sec: 'Desert Visuals' },
    { key: 'desertDunes', label: 'Canyon & Oasis', sec: 'Desert Visuals' },
    { key: 'desertMetallic', label: '3D Metallic Tanks', sec: 'Desert Visuals' },
    { key: 'desertBirds', label: 'Soaring Birds', sec: 'Desert Visuals' },
    { key: 'desertClouds', label: 'Cloud Shadows', sec: 'Desert Visuals' },
    { key: 'fovEnabled', label: 'FOV Wheel Zoom [F6]', sec: 'Tactical & FOV' },
    { key: 'keepRemoved', label: 'Keep Ghosts', sec: 'Tactical & FOV' },
    { key: 'fovBox', label: 'FOV Dashed Box', sec: 'Tactical & FOV' },
    { key: 'aimLine', label: 'Red Aim Line [F7]', sec: 'Tactical & FOV' },
    { key: 'crosshair', label: 'Crosshair (+)', sec: 'Tactical & FOV' },
    { key: 'deadEnds', label: 'Dead Ends Red [F8]', sec: 'Tactical & FOV' },
    { key: 'minimapDeadEnds', label: 'Minimap Dead Ends', sec: 'Tactical & FOV' }
  ];

  const SLIDERS = [
    { key: 'cliffHeight', label: 'Cliff Height', min: 0.02, max: 0.085, fmt: v => (v * 100).toFixed(1) + '%' },
    { key: 'shadowIntensity', label: 'Shadow Opacity', min: 0.15, max: 0.85, fmt: v => Math.round(v * 100) + '%' }
  ];

  function markDirty() { dirty = true; }

  function showToast(msg) {
    MOD.showNotice(msg);
    markDirty();
  }

  function strokeText(text, x, y, sizePx, align = 'left', color = '#ffffff') {
    ctx.font = `700 ${Math.round(sizePx)}px Ubuntu, system-ui, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, sizePx * 0.22);
    ctx.strokeStyle = '#141414';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function drawArrasButton(x0, y0, x1, y1, fill, label, textSz, radius = 0) {
    ctx.save();
    ctx.fillStyle = fill;
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = Math.max(1, textSz * 0.09);
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, (x1 - x0) - 1, (y1 - y0) - 1);
    if (label) {
      strokeText(label, (x0 + x1) * 0.5, (y0 + y1) * 0.5 + 0.5, textSz, 'center');
    }
    ctx.restore();
  }

  function drawGreenArrowTab(x0, y0, x1, y1, label, isOpenArrow) {
    const h = y1 - y0;
    const arrowW = Math.max(12, h * 0.82);
    ctx.save();
    // Main lime-green body matching Arras Options [>] and Saves [>]
    ctx.fillStyle = '#8abc3f';
    ctx.fillRect(x0, y0, x1 - x0, h);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = Math.max(1.2, h * 0.06);
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, (x1 - x0) - 1, h - 1);

    // Subtle divider line before right arrow section
    const divX = x1 - arrowW;
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = Math.max(1, h * 0.05);
    ctx.beginPath();
    ctx.moveTo(divX, y0 + 1);
    ctx.lineTo(divX, y1 - 1);
    ctx.stroke();

    // Label centered in left portion (exact scale matching Options / Saves)
    strokeText(label, (Math.max(0, x0) + divX) * 0.5, y0 + h * 0.52, h * 0.46, 'center');

    // Crisp white triangle arrow (> or <)
    const cx = (divX + x1) * 0.5;
    const cy = y0 + h * 0.5;
    const r = h * 0.22;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    if (isOpenArrow) {
      ctx.moveTo(cx + r * 0.75, cy - r);
      ctx.lineTo(cx - r * 0.85, cy);
      ctx.lineTo(cx + r * 0.75, cy + r);
    } else {
      ctx.moveTo(cx - r * 0.75, cy - r);
      ctx.lineTo(cx + r * 0.85, cy);
      ctx.lineTo(cx - r * 0.75, cy + r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawCheckbox(x, y, sz, checked, label) {
    ctx.save();
    ctx.fillStyle = checked ? '#8abc3f' : '#ffffff';
    ctx.fillRect(x, y, sz, sz);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = Math.max(1.2, sz * 0.08);
    ctx.strokeRect(x + 0.5, y + 0.5, sz - 1, sz - 1);
    if (checked) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2, sz * 0.14);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x + sz * 0.22, y + sz * 0.52);
      ctx.lineTo(x + sz * 0.43, y + sz * 0.74);
      ctx.lineTo(x + sz * 0.79, y + sz * 0.28);
      ctx.stroke();
    }
    strokeText(label, x + sz + sz * 0.34, y + sz * 0.53, sz * 0.68, 'left');
    ctx.restore();
  }

  function drawSlider(x, y, w, h, ratio, text) {
    const r = Math.max(0, Math.min(1, ratio));
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#8abc3f';
    ctx.fillRect(x, y, w * r, h);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = Math.max(1.2, h * 0.1);
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

    // Thumb matching Effects / Game sliders
    const tw = Math.max(8, h * 0.72);
    const tx = x + Math.max(0, Math.min(w - tw, r * w - tw * 0.5));
    ctx.fillStyle = '#6da02c';
    ctx.fillRect(tx, y - 2, tw, h + 4);
    ctx.strokeRect(tx + 0.5, y - 1.5, tw - 1, h + 3);

    strokeText(text, x + w + 8, y + h * 0.54, h * 0.92, 'left');
    ctx.restore();
  }

  function rebuildOverlay(info, W, H) {
    const ui = info.ui || {};
    const now = performance.now();
    const showToastPill = MOD.noticeText && now < MOD.noticeUntil;

    // Auto-sync open mode when native Options opens/closes
    if (openMode === 'options_tab' && !ui.optionsOpen) {
      openMode = 'none';
    } else if (openMode === 'standalone' && ui.optionsOpen) {
      openMode = 'none';
    }

    // Compute layout bounds
    const sc = Math.max(0.75, Math.min(2.5, H / 720));
    let paneRect = null;
    if (openMode === 'options_tab' && ui.optionsOpen && ui.optPanel && ui.desertTab) {
      paneRect = {
        x0: ui.desertTab.tabsX1,
        y0: ui.optPanel.y0,
        x1: ui.optPanel.x1,
        y1: ui.optPanel.y1,
        integrated: true
      };
    } else if (openMode === 'standalone') {
      const topY = ui.leftEdge ? ui.leftEdge.y0 : 15.7 * sc;
      const pw = Math.round(310 * sc), ph = Math.round(405 * sc);
      paneRect = {
        x0: Math.round(15.7 * sc),
        y0: Math.round(topY),
        x1: Math.round(15.7 * sc) + pw,
        y1: Math.round(topY) + ph,
        integrated: false
      };
    }

    const ws = window.arras && window.arras.ws;
    const protoTxt = ws ? (ws._proto ? 'ChaCha20' : (ws._keyFailed ? 'Fallback' : 'Syncing')) : 'Ready';
    const maze = (MOD.mazeFromR && MOD.mazeFromR.cells.length > 0) ? MOD.mazeFromR : MOD.mazeDynamic;
    const deCount = maze ? maze.cells.length : 0;

    const key = JSON.stringify({
      W, H, openMode,
      opts: ui.optionsOpen,
      dt: ui.desertTab,
      le: ui.leftEdge,
      cfg,
      zoom: MOD.zoomScale.toFixed(2),
      protoTxt, deCount,
      toast: showToastPill ? MOD.noticeText : ''
    });

    if (!dirty && key === lastRenderKey) return false;
    lastRenderKey = key;
    dirty = false;

    if (uiCanvas.width !== W || uiCanvas.height !== H) {
      uiCanvas.width = W;
      uiCanvas.height = H;
    }
    ctx.clearRect(0, 0, W, H);
    hitTargets = [];

    // 1. When Options is closed & standalone drawer closed -> draw matching Green Arrow [ Desert > ] tab!
    if (!ui.optionsOpen && openMode === 'none' && ui.leftEdge) {
      const { x0, y0, x1, y1 } = ui.leftEdge;
      drawGreenArrowTab(x0, y0, x1, y1, 'Desert', false);
      hitTargets.push({
        type: 'open_standalone',
        x0: Math.max(0, x0), y0, x1, y1
      });
    }

    // 2. When Options IS open -> seamlessly append "Desert RTX" tab under "Presets" inside native side bar!
    if (ui.optionsOpen && ui.desertTab) {
      const dt = ui.desertTab;
      const active = openMode === 'options_tab';
      drawArrasButton(dt.x0, dt.y0, dt.x1, dt.y1, active ? '#a7a7af' : '#93939a', 'Desert RTX', (dt.y1 - dt.y0) * 0.42);
      hitTargets.push({
        type: 'open_tab',
        x0: dt.x0, y0: dt.y0, x1: dt.x1, y1: dt.y1
      });
    }

    // 3. Draw the native-styled #a7a7af grey side menu pane when active
    if (paneRect) {
      const { x0, y0, x1, y1, integrated } = paneRect;
      const pw = x1 - x0, ph = y1 - y0;
      const u = Math.min(pw / 306, ph / 446);

      ctx.save();
      ctx.fillStyle = '#a7a7af';
      ctx.fillRect(x0, y0, pw, ph);
      ctx.strokeStyle = '#1d1d20';
      ctx.lineWidth = Math.max(1.2, 1.3 * u);
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, pw - 1, ph - 1);
      if (integrated && ui.desertTab) {
        // Erase seam line where active Desert RTX tab meets right pane
        ctx.fillStyle = '#a7a7af';
        ctx.fillRect(x0 - 2, ui.desertTab.y0 + 1, 4, (ui.desertTab.y1 - ui.desertTab.y0) - 2);
      }

      // Reserve hit-block across whole pane so clicks inside don't leak to game/WASM
      hitTargets.push({ type: 'panel_bg', x0, y0, x1, y1 });

      // Top-right Reset + Red [X] buttons matching clean v2.0.10 layout
      const btnH = 21 * u;
      const closeX0 = x1 - 27 * u, closeX1 = x1 - 5 * u, btnY0 = y0 + 5 * u, btnY1 = btnY0 + btnH;
      const rstX0 = closeX0 - 48 * u, rstX1 = closeX0 - 3 * u;
      drawArrasButton(rstX0, btnY0, rstX1, btnY1, '#93939a', 'Reset', 11.5 * u);
      hitTargets.push({ type: 'reset_cfg', x0: rstX0, y0: btnY0, x1: rstX1, y1: btnY1 });

      drawArrasButton(closeX0, btnY0, closeX1, btnY1, '#e03e41', '✕', 13 * u);
      hitTargets.push({ type: 'close_pane', x0: closeX0, y0: btnY0, x1: closeX1, y1: btnY1 });

      let curY = y0 + 18 * u;
      const col1X = x0 + 10 * u;
      const col2X = x0 + pw * 0.51;
      const cbSz = 16.5 * u;
      const rowH = 22.5 * u;

      const drawSection = (title, items) => {
        strokeText(title, x0 + pw * 0.45, curY, 13 * u, 'center');
        curY += 15 * u;
        for (let i = 0; i < items.length; i += 2) {
          const left = items[i], right = items[i + 1];
          drawCheckbox(col1X, curY, cbSz, !!cfg[left.key], left.label);
          hitTargets.push({
            type: 'toggle', key: left.key, label: left.label,
            x0: col1X - 2, y0: curY - 2, x1: col2X - 4, y1: curY + cbSz + 3
          });
          if (right) {
            drawCheckbox(col2X, curY, cbSz, !!cfg[right.key], right.label);
            hitTargets.push({
              type: 'toggle', key: right.key, label: right.label,
              x0: col2X - 2, y0: curY - 2, x1: x1 - 6, y1: curY + cbSz + 3
            });
          }
          curY += rowH;
        }
        curY += 5 * u;
      };

      drawSection('Desert Visuals', CHECKBOXES.filter(c => c.sec === 'Desert Visuals'));
      drawSection('Tactical & FOV', CHECKBOXES.filter(c => c.sec === 'Tactical & FOV'));

      strokeText('Desert Tuning', x0 + pw * 0.45, curY, 13 * u, 'center');
      curY += 14 * u;

      const slW = Math.round(pw * 0.44);
      const slH = Math.round(13.5 * u);
      for (const s of SLIDERS) {
        const ratio = (cfg[s.key] - s.min) / (s.max - s.min);
        drawSlider(col1X, curY, slW, slH, ratio, `${s.label} ${s.fmt(cfg[s.key])}`);
        hitTargets.push({
          type: 'slider', key: s.key, min: s.min, max: s.max,
          x0: col1X - 4, y0: curY - 4, x1: col1X + slW + 4, y1: curY + slH + 4,
          sx0: col1X, sx1: col1X + slW
        });
        curY += 23 * u;
      }

      // Zoom status + Reset Zoom [F9] button
      curY += 4 * u;
      const zbX0 = col1X, zbX1 = col1X + 128 * u, zbY1 = curY + 21 * u;
      drawArrasButton(zbX0, curY, zbX1, zbY1, '#8abc3f', 'Reset Zoom [F9]', 11.2 * u);
      hitTargets.push({ type: 'reset_zoom', x0: zbX0, y0: curY, x1: zbX1, y1: zbY1 });
      strokeText(`${MOD.zoomScale.toFixed(2)}x · ${protoTxt} · DE: ${deCount}`, zbX1 + 10 * u, curY + 11 * u, 11 * u, 'left');

      ctx.restore();
    }

    // 4. Brief native-style toast notification (drawn on WebGL2 canvas, no DOM!)
    if (showToastPill) {
      const ty = 18 * sc;
      strokeText(MOD.noticeText, W * 0.5, ty, 16 * sc, 'center', '#ffe599');
    }

    return true;
  }

  MOD.renderNativeMenuGL = function (gl, g, info, W, H) {
    const needsUpload = rebuildOverlay(info, W, H);
    const ui = info.ui || {};
    const hasAnything = openMode !== 'none' || !ui.optionsOpen || ui.optionsOpen || (MOD.noticeText && performance.now() < MOD.noticeUntil);
    if (!hasAnything || !uiCanvas.width || !uiCanvas.height) return;
    MOD.drawCanvasQuad(gl, g, uiCanvas, 0, 0, W, H, W, H, needsUpload);
  };

  /* ========================================================================
     CAPTURE-PHASE INPUT ROUTING (ONLY CONSUME EVENTS OVER OUR UI TARGETS!)
     ======================================================================== */
  function toCanvasPx(clientX, clientY) {
    const c = document.querySelector('#canvas canvas, canvas');
    const r = c ? c.getBoundingClientRect() : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    const sx = uiCanvas.width / Math.max(1, r.width);
    const sy = uiCanvas.height / Math.max(1, r.height);
    return [(clientX - r.left) * sx, (clientY - r.top) * sy];
  }

  function findHit(px, py) {
    // Top-most targets pushed later have priority!
    for (let i = hitTargets.length - 1; i >= 0; i--) {
      const h = hitTargets[i];
      if (px >= h.x0 && px <= h.x1 && py >= h.y0 && py <= h.y1) return h;
    }
    return null;
  }

  function applySliderAt(drag, px) {
    const t = Math.max(0, Math.min(1, (px - drag.sx0) / Math.max(1, drag.sx1 - drag.sx0)));
    cfg[drag.key] = drag.min + t * (drag.max - drag.min);
    MOD.saveCfg();
    markDirty();
  }

  window.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const [px, py] = toCanvasPx(e.clientX, e.clientY);
    const ui = MOD.detectedUI;

    // If Options is open and user clicked any native WASM tab (Game..Presets) or native Close [X], yield cleanly!
    if (ui && ui.optionsOpen && ui.desertTab) {
      const dt = ui.desertTab;
      if (px >= dt.tabsX0 && px <= dt.tabsX1 && py >= dt.tabsTopY0 && py <= dt.tabsBotY1) {
        if (openMode === 'options_tab') {
          openMode = 'none';
          markDirty();
        }
        return; // Let native WASM tab click work untouched!
      }
      if (ui.optClose && openMode === 'options_tab' &&
          px >= ui.optClose.x0 && px <= ui.optClose.x1 && py >= ui.optClose.y0 && py <= ui.optClose.y1) {
        openMode = 'none';
        markDirty();
        return;
      }
    }

    const hit = findHit(px, py);
    if (!hit) return;

    e.stopImmediatePropagation();
    e.preventDefault();

    if (hit.type === 'open_standalone') {
      openMode = 'standalone';
      markDirty();
    } else if (hit.type === 'open_tab') {
      openMode = openMode === 'options_tab' ? 'none' : 'options_tab';
      markDirty();
    } else if (hit.type === 'close_pane') {
      const wasTab = openMode === 'options_tab';
      openMode = 'none';
      markDirty();
      // If inside native Options, forward click to native close [X] so Options closes too
      if (wasTab && ui && ui.optClose) {
        const c = document.querySelector('#canvas canvas, canvas') || document.body;
        const rect = c.getBoundingClientRect();
        const cx = rect.left + ui.optClose.cx * (rect.width / uiCanvas.width);
        const cy = rect.top + ui.optClose.cy * (rect.height / uiCanvas.height);
        setTimeout(() => {
          c.dispatchEvent(new MouseEvent('mousedown', { clientX: cx, clientY: cy, bubbles: true }));
          c.dispatchEvent(new MouseEvent('mouseup', { clientX: cx, clientY: cy, bubbles: true }));
        }, 0);
      }
    } else if (hit.type === 'toggle') {
      cfg[hit.key] = !cfg[hit.key];
      MOD.saveCfg();
      showToast(`${hit.label}: ${cfg[hit.key] ? 'ON' : 'OFF'}`);
    } else if (hit.type === 'slider') {
      activeDrag = hit;
      applySliderAt(hit, px);
    } else if (hit.type === 'reset_zoom') {
      MOD.zoomScale = 1.0;
      showToast('FOV Zoom Reset: 1.00x');
    } else if (hit.type === 'reset_cfg') {
      Object.assign(cfg, {
        desertRtx: true, desertDunes: true, desertWalls3d: true, desertMetallic: true,
        desertBirds: true, desertClouds: true, fovEnabled: true, keepRemoved: true,
        fovBox: true, aimLine: true, crosshair: true, deadEnds: true, minimapDeadEnds: true,
        cliffHeight: 0.048, shadowIntensity: 0.54
      });
      MOD.zoomScale = 1.0;
      MOD.saveCfg();
      showToast('Desert RTX Defaults Restored');
    }
  }, true);

  window.addEventListener('mousemove', (e) => {
    if (!activeDrag) return;
    const [px] = toCanvasPx(e.clientX, e.clientY);
    applySliderAt(activeDrag, px);
  }, true);

  window.addEventListener('mouseup', () => { activeDrag = null; }, true);

  window.addEventListener('wheel', (e) => {
    const [px, py] = toCanvasPx(e.clientX, e.clientY);
    if (findHit(px, py)) {
      e.stopImmediatePropagation();
      e.preventDefault();
    }
  }, { capture: true, passive: false });

  window.addEventListener('keydown', (e) => {
    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if (typing) return;

    if (e.code === 'Insert' || (e.shiftKey && e.code === 'F4')) {
      e.preventDefault();
      const ui = MOD.detectedUI;
      if (ui && ui.optionsOpen) {
        openMode = openMode === 'options_tab' ? 'none' : 'options_tab';
      } else {
        openMode = openMode === 'standalone' ? 'none' : 'standalone';
      }
      markDirty();
      return;
    }
    if (e.code === 'Escape' && openMode === 'standalone') {
      openMode = 'none';
      markDirty();
      return;
    }
    if (e.code === 'F4') { e.preventDefault(); cfg.desertRtx = !cfg.desertRtx; MOD.saveCfg(); showToast(`Desert 2.5D RTX: ${cfg.desertRtx ? 'ON' : 'OFF'}`); }
    else if (e.code === 'F6') { e.preventDefault(); cfg.fovEnabled = !cfg.fovEnabled; MOD.saveCfg(); showToast(`FOV Wheel Zoom: ${cfg.fovEnabled ? 'ON' : 'OFF'}`); }
    else if (e.code === 'F7') { e.preventDefault(); cfg.aimLine = !cfg.aimLine; MOD.saveCfg(); showToast(`Aim Line: ${cfg.aimLine ? 'ON' : 'OFF'}`); }
    else if (e.code === 'F8') { e.preventDefault(); cfg.deadEnds = !cfg.deadEnds; MOD.saveCfg(); showToast(`Red Dead Ends: ${cfg.deadEnds ? 'ON' : 'OFF'}`); }
    else if (e.code === 'F9') { e.preventDefault(); MOD.zoomScale = 1.0; showToast('FOV Zoom Reset: 1.00x'); }
  });

  // Expose minimal hook for test verification
  MOD._ui = {
    getOpenMode: () => openMode,
    setOpenMode: (m) => { openMode = m; markDirty(); },
    markDirty
  };
})();
