(() => {
  'use strict';

  const MOD = window.__ARRAS_MOD__;
  if (!MOD) return;
  const cfg = MOD.cfg;

  // Render our UI 100% into an offscreen Canvas2D synced to WebGL2 `u_tex` (`MOD.drawCanvasQuad`)
  // Integrates seamlessly under "Presets" inside Options using the exact live theme colors!
  const uiCanvas = document.createElement('canvas');
  const ctx = uiCanvas.getContext('2d');

  let openMode = 'none'; // 'none' | 'standalone' | 'options_tab'
  let activeDrag = null;
  let hitTargets = [];
  let dirty = true;
  let lastRenderKey = '';
  let currentPaneRect = null;
  const hiddenDomSet = new Set();
  let hideStyleInjected = false;

  function ensureHideStyle() {
    if (hideStyleInjected || !document.head) return;
    hideStyleInjected = true;
    const st = document.createElement('style');
    st.textContent = '[data-desert-hide="1"]{opacity:0!important;visibility:hidden!important;pointer-events:none!important;}';
    document.head.appendChild(st);
  }

  function syncDomObstructions(paneRect, W, H) {
    if (!paneRect) {
      if (hiddenDomSet.size > 0) {
        for (const el of hiddenDomSet) el.removeAttribute('data-desert-hide');
        hiddenDomSet.clear();
      }
      return;
    }
    ensureHideStyle();
    const c = document.querySelector('#canvas canvas, canvas');
    if (!c) return;
    const cr = c.getBoundingClientRect();
    if (!cr.width || !cr.height) return;
    const scaleX = cr.width / Math.max(1, W);
    const scaleY = cr.height / Math.max(1, H);
    const px0 = cr.left + paneRect.x0 * scaleX;
    const py0 = cr.top + paneRect.y0 * scaleY;
    const px1 = cr.left + paneRect.x1 * scaleX;
    const py1 = cr.top + paneRect.y1 * scaleY;

    const els = document.querySelectorAll('input, textarea, select');
    const keepHidden = new Set();
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      const er = el.getBoundingClientRect();
      if (er.width <= 0 || er.height <= 0) continue;
      if (er.right > px0 && er.left < px1 && er.bottom > py0 && er.top < py1) {
        el.setAttribute('data-desert-hide', '1');
        keepHidden.add(el);
        hiddenDomSet.add(el);
      }
    }
    for (const el of hiddenDomSet) {
      if (!keepHidden.has(el)) {
        el.removeAttribute('data-desert-hide');
        hiddenDomSet.delete(el);
      }
    }
  }

  const DEFAULT_THEME = {
    panelBg: '#a7a7af',
    tabBg: '#93939a',
    border: '#111111',
    accent: '#8abc3f',
    closeRed: '#e03e41',
    textCol: '#ffffff',
    isDark: false
  };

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
    ctx.strokeStyle = '#111111';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function drawArrasButton(x0, y0, x1, y1, fill, borderCol, label, textSz, textCol = '#ffffff', borderPx = 1.5) {
    ctx.save();
    ctx.fillStyle = fill;
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = borderPx;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.strokeRect(x0 + 0.5, y0 + 0.5, (x1 - x0) - 1, (y1 - y0) - 1);
    if (label) {
      strokeText(label, (x0 + x1) * 0.5, (y0 + y1) * 0.5 + 0.5, textSz, 'center', textCol);
    }
    ctx.restore();
  }

  function drawCheckbox(x, y, sz, checked, label, th) {
    ctx.save();
    ctx.fillStyle = checked ? th.accent : '#ffffff';
    ctx.fillRect(x, y, sz, sz);
    ctx.strokeStyle = th.border;
    ctx.lineWidth = Math.max(1.2, sz * 0.09);
    ctx.strokeRect(x + 0.5, y + 0.5, sz - 1, sz - 1);
    if (checked) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(2, sz * 0.15);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x + sz * 0.22, y + sz * 0.52);
      ctx.lineTo(x + sz * 0.43, y + sz * 0.74);
      ctx.lineTo(x + sz * 0.79, y + sz * 0.28);
      ctx.stroke();
    }
    strokeText(label, x + sz + sz * 0.34, y + sz * 0.53, sz * 0.68, 'left', th.textCol);
    ctx.restore();
  }

  function drawSlider(x, y, w, h, ratio, text, th) {
    const r = Math.max(0, Math.min(1, ratio));
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = th.accent;
    ctx.fillRect(x, y, w * r, h);
    ctx.strokeStyle = th.border;
    ctx.lineWidth = Math.max(1.2, h * 0.11);
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

    const tw = Math.max(8, h * 0.72);
    const tx = x + Math.max(0, Math.min(w - tw, r * w - tw * 0.5));
    ctx.fillStyle = th.accent;
    ctx.fillRect(tx, y - 2, tw, h + 4);
    ctx.strokeRect(tx + 0.5, y - 1.5, tw - 1, h + 3);

    strokeText(text, x + w + 8, y + h * 0.54, h * 0.92, 'left', th.textCol);
    ctx.restore();
  }

  function rebuildOverlay(info, W, H) {
    const ui = info.ui || {};
    const th = ui.theme || DEFAULT_THEME;
    const now = performance.now();
    const showToastPill = MOD.noticeText && now < MOD.noticeUntil;

    if (openMode === 'options_tab' && !ui.optionsOpen) {
      openMode = 'none';
    } else if (openMode === 'standalone' && ui.optionsOpen) {
      openMode = 'none';
    }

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
      const pw = Math.round(310 * sc), ph = Math.round(405 * sc);
      paneRect = {
        x0: Math.round(15.7 * sc),
        y0: Math.round(15.7 * sc),
        x1: Math.round(15.7 * sc) + pw,
        y1: Math.round(15.7 * sc) + ph,
        integrated: false
      };
    }
    currentPaneRect = paneRect;

    const ws = window.arras && window.arras.ws;
    const protoTxt = ws ? (ws._proto ? 'ChaCha20' : (ws._keyFailed ? 'Fallback' : 'Syncing')) : 'Ready';
    const maze = (MOD.mazeFromR && MOD.mazeFromR.cells.length > 0) ? MOD.mazeFromR : MOD.mazeDynamic;
    const deCount = maze ? maze.cells.length : 0;

    const key = JSON.stringify({
      W, H, openMode,
      opts: ui.optionsOpen,
      dt: ui.desertTab,
      th,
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

    // NOTE: Zero extra green button when Options is closed!
    // When Options IS open -> cleanly append "Desert RTX" grey category tab directly below "Presets"
    if (ui.optionsOpen && ui.desertTab) {
      const dt = ui.desertTab;
      const active = openMode === 'options_tab';
      const thB = Math.max(1.3, (dt.y1 - dt.y0) * 0.05);
      drawArrasButton(
        dt.x0, dt.y0, dt.x1, dt.y1,
        active ? th.panelBg : th.tabBg,
        th.border,
        'Desert RTX',
        (dt.y1 - dt.y0) * 0.42,
        th.textCol,
        thB
      );
      hitTargets.push({
        type: 'open_tab',
        x0: dt.x0, y0: dt.y0, x1: dt.x1, y1: dt.y1
      });
    }

    // Draw the native theme-matched Desert RTX right-hand pane inside Options (or via Insert hotkey)
    if (paneRect) {
      const { x0, y0, x1, y1, integrated } = paneRect;
      const pw = x1 - x0, ph = y1 - y0;
      const u = Math.min(pw / 306, ph / 446);
      const bW = Math.max(1.4, 1.6 * u);

      ctx.save();
      ctx.fillStyle = th.panelBg;
      ctx.fillRect(x0, y0, pw, ph);
      ctx.strokeStyle = th.border;
      ctx.lineWidth = bW;
      ctx.strokeRect(x0 + 0.5, y0 + 0.5, pw - 1, ph - 1);
      if (integrated && ui.desertTab) {
        // Erase right edge border between Desert RTX tab and right pane
        ctx.fillStyle = th.panelBg;
        ctx.fillRect(x0 - 2, ui.desertTab.y0 + 1.5, 4, (ui.desertTab.y1 - ui.desertTab.y0) - 3);
      }

      hitTargets.push({ type: 'panel_bg', x0, y0, x1, y1 });

      const btnH = 21 * u;
      const closeX0 = x1 - 27 * u, closeX1 = x1 - 5 * u, btnY0 = y0 + 5 * u, btnY1 = btnY0 + btnH;
      const rstX0 = closeX0 - 48 * u, rstX1 = closeX0 - 3 * u;
      drawArrasButton(rstX0, btnY0, rstX1, btnY1, th.tabBg, th.border, 'Reset', 11.5 * u, th.textCol, bW);
      hitTargets.push({ type: 'reset_cfg', x0: rstX0, y0: btnY0, x1: rstX1, y1: btnY1 });

      drawArrasButton(closeX0, btnY0, closeX1, btnY1, th.closeRed, th.border, '✕', 13 * u, '#ffffff', bW);
      hitTargets.push({ type: 'close_pane', x0: closeX0, y0: btnY0, x1: closeX1, y1: btnY1 });

      let curY = y0 + 18 * u;
      const col1X = x0 + 10 * u;
      const col2X = x0 + pw * 0.51;
      const cbSz = 16.5 * u;
      const rowH = 22.5 * u;

      const drawSection = (title, items) => {
        strokeText(title, x0 + pw * 0.45, curY, 13 * u, 'center', th.textCol);
        curY += 15 * u;
        for (let i = 0; i < items.length; i += 2) {
          const left = items[i], right = items[i + 1];
          drawCheckbox(col1X, curY, cbSz, !!cfg[left.key], left.label, th);
          hitTargets.push({
            type: 'toggle', key: left.key, label: left.label,
            x0: col1X - 2, y0: curY - 2, x1: col2X - 4, y1: curY + cbSz + 3
          });
          if (right) {
            drawCheckbox(col2X, curY, cbSz, !!cfg[right.key], right.label, th);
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

      strokeText('Desert Tuning', x0 + pw * 0.45, curY, 13 * u, 'center', th.textCol);
      curY += 14 * u;

      const slW = Math.round(pw * 0.44);
      const slH = Math.round(13.5 * u);
      for (const s of SLIDERS) {
        const ratio = (cfg[s.key] - s.min) / (s.max - s.min);
        drawSlider(col1X, curY, slW, slH, ratio, `${s.label} ${s.fmt(cfg[s.key])}`, th);
        hitTargets.push({
          type: 'slider', key: s.key, min: s.min, max: s.max,
          x0: col1X - 4, y0: curY - 4, x1: col1X + slW + 4, y1: curY + slH + 4,
          sx0: col1X, sx1: col1X + slW
        });
        curY += 23 * u;
      }

      curY += 4 * u;
      const zbX0 = col1X, zbX1 = col1X + 128 * u, zbY1 = curY + 21 * u;
      drawArrasButton(zbX0, curY, zbX1, zbY1, th.accent, th.border, 'Reset Zoom [F9]', 11.2 * u, '#ffffff', bW);
      hitTargets.push({ type: 'reset_zoom', x0: zbX0, y0: curY, x1: zbX1, y1: zbY1 });
      strokeText(`${MOD.zoomScale.toFixed(2)}x · ${protoTxt} · DE: ${deCount}`, zbX1 + 10 * u, curY + 11 * u, 11 * u, 'left', th.textCol);

      ctx.restore();
    }

    if (showToastPill) {
      const ty = 18 * sc;
      strokeText(MOD.noticeText, W * 0.5, ty, 16 * sc, 'center', '#ffe599');
    }

    return true;
  }

  MOD.renderNativeMenuGL = function (gl, g, info, W, H) {
    const needsUpload = rebuildOverlay(info, W, H);
    syncDomObstructions(currentPaneRect, W, H);
    const ui = info.ui || {};
    const hasAnything = openMode !== 'none' || (ui.optionsOpen && ui.desertTab) || (MOD.noticeText && performance.now() < MOD.noticeUntil);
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

    if (ui && ui.optionsOpen && ui.desertTab) {
      const dt = ui.desertTab;
      if (px >= dt.tabsX0 && px <= dt.tabsX1 && py >= dt.tabsTopY0 && py <= dt.tabsBotY1) {
        if (openMode === 'options_tab') {
          openMode = 'none';
          markDirty();
        }
        return;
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

    if (hit.type === 'open_tab') {
      openMode = openMode === 'options_tab' ? 'none' : 'options_tab';
      markDirty();
    } else if (hit.type === 'close_pane') {
      const wasTab = openMode === 'options_tab';
      openMode = 'none';
      markDirty();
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

  MOD._ui = {
    getOpenMode: () => openMode,
    setOpenMode: (m) => { openMode = m; markDirty(); },
    markDirty
  };
})();
