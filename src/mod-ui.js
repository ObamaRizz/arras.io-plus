(() => {
  'use strict';

  const MOD = window.__ARRAS_MOD__;
  if (!MOD) return;
  const cfg = MOD.cfg;

  let panelOpen = false;
  let rootEl = null;
  let drawerEl = null;
  let statusEl = null;
  let toastEl = null;
  let toastTimer = null;
  const checkboxRefs = new Map();
  let cliffSlider = null;
  let cliffValEl = null;
  let shadowSlider = null;
  let shadowValEl = null;

  function showToast(msg) {
    MOD.showNotice(msg);
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.style.opacity = '1';
    toastEl.style.transform = 'translateX(-50%) translateY(0)';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (toastEl) {
        toastEl.style.opacity = '0';
        toastEl.style.transform = 'translateX(-50%) translateY(-6px)';
      }
    }, 1850);
  }

  function syncUI() {
    for (const [key, input] of checkboxRefs) {
      input.checked = !!cfg[key];
    }
    if (cliffSlider) {
      cliffSlider.value = String(cfg.cliffHeight);
      cliffValEl.textContent = Number(cfg.cliffHeight).toFixed(3);
    }
    if (shadowSlider) {
      shadowSlider.value = String(cfg.shadowIntensity);
      shadowValEl.textContent = Math.round(cfg.shadowIntensity * 100) + '%';
    }
    if (statusEl) {
      const ws = window.arras && window.arras.ws;
      const protoState = ws
        ? (ws._proto ? 'ChaCha20 Active' : (ws._keyFailed ? 'Fallback Mode' : 'Handshaking'))
        : 'Lobby / Offline';
      const maze = (MOD.mazeFromR && MOD.mazeFromR.cells.length > 0) ? MOD.mazeFromR : MOD.mazeDynamic;
      const deCount = maze ? maze.cells.length : 0;
      statusEl.textContent = `Zoom ${MOD.zoomScale.toFixed(2)}x · ${protoState} · Dead Ends: ${deCount}`;
    }
  }

  function toggleKey(key, label) {
    cfg[key] = !cfg[key];
    MOD.saveCfg();
    syncUI();
    showToast(`${label}: ${cfg[key] ? 'ON' : 'OFF'}`);
  }

  function setPanelOpen(open) {
    panelOpen = open;
    if (drawerEl) {
      drawerEl.style.display = open ? 'block' : 'none';
      if (open) syncUI();
    }
  }

  function createUI() {
    if (rootEl || !document.body) return;

    rootEl = document.createElement('div');
    rootEl.id = 'arras-rtx-mod-ui';
    rootEl.style.cssText = [
      'position:fixed', 'top:10px', 'left:10px', 'z-index:2147483000',
      'font-family:Ubuntu,system-ui,-apple-system,sans-serif', 'font-size:12px',
      'color:#f4ead8', 'user-select:none', 'pointer-events:auto'
    ].join(';');

    // Prevent clicks/wheel in mod UI from leaking into game canvas
    for (const ev of ['mousedown', 'mouseup', 'click', 'dblclick', 'wheel', 'contextmenu']) {
      rootEl.addEventListener(ev, (e) => e.stopPropagation());
    }

    const pillBtn = document.createElement('button');
    pillBtn.type = 'button';
    pillBtn.textContent = 'RTX + HUD [Insert]';
    pillBtn.title = 'F4 Desert RTX · F6 FOV/Ghosts · F7 Aim · F8 Dead Ends · F9 Reset Zoom';
    pillBtn.style.cssText = [
      'background:rgba(28,19,12,0.82)', 'color:#f5d59c',
      'border:1px solid rgba(232,162,92,0.45)', 'border-radius:7px',
      'padding:5px 10px', 'font-weight:700', 'font-size:11.5px',
      'cursor:pointer', 'backdrop-filter:blur(6px)',
      'box-shadow:0 2px 10px rgba(0,0,0,0.45)'
    ].join(';');
    pillBtn.addEventListener('click', () => setPanelOpen(!panelOpen));
    rootEl.appendChild(pillBtn);

    drawerEl = document.createElement('div');
    drawerEl.style.cssText = [
      'display:none', 'margin-top:6px', 'width:268px', 'padding:10px 12px',
      'background:rgba(22,15,10,0.92)', 'border:1px solid rgba(232,162,92,0.38)',
      'border-radius:10px', 'backdrop-filter:blur(8px)',
      'box-shadow:0 8px 28px rgba(0,0,0,0.6)', 'line-height:1.35'
    ].join(';');

    const title = document.createElement('div');
    title.style.cssText = 'font-weight:700;font-size:13px;color:#ffcb7d;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;';
    title.innerHTML = '<span>Arras.io+ v2.0.12 · Desert RTX</span><span style="opacity:.65;font-size:10.5px;cursor:pointer;" id="arras-rtx-close">✕</span>';
    drawerEl.appendChild(title);
    title.querySelector('#arras-rtx-close').addEventListener('click', () => setPanelOpen(false));

    statusEl = document.createElement('div');
    statusEl.style.cssText = 'font-size:10.5px;color:#d6bea0;background:rgba(255,255,255,0.06);padding:4px 7px;border-radius:5px;margin-bottom:8px;';
    drawerEl.appendChild(statusEl);

    const addToggle = (key, label, hotkey) => {
      const row = document.createElement('label');
      row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:3px 0;cursor:pointer;';
      const left = document.createElement('span');
      left.textContent = label;
      const right = document.createElement('span');
      right.style.cssText = 'display:flex;align-items:center;gap:6px;';
      if (hotkey) {
        const hk = document.createElement('span');
        hk.textContent = hotkey;
        hk.style.cssText = 'font-size:10px;opacity:0.62;background:rgba(255,255,255,0.08);padding:1px 5px;border-radius:3px;';
        right.appendChild(hk);
      }
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!cfg[key];
      cb.style.cssText = 'accent-color:#e58e45;cursor:pointer;margin:0;';
      cb.addEventListener('change', () => {
        cfg[key] = cb.checked;
        MOD.saveCfg();
        showToast(`${label}: ${cfg[key] ? 'ON' : 'OFF'}`);
      });
      right.appendChild(cb);
      row.appendChild(left);
      row.appendChild(right);
      drawerEl.appendChild(row);
      checkboxRefs.set(key, cb);
    };

    const sep = (txt) => {
      const el = document.createElement('div');
      el.textContent = txt;
      el.style.cssText = 'font-size:10px;text-transform:uppercase;letter-spacing:0.6px;color:#d59e62;margin:7px 0 3px;border-top:1px solid rgba(255,255,255,0.09);padding-top:5px;';
      drawerEl.appendChild(el);
    };

    addToggle('desertRtx', 'Desert 2.5D RTX', 'F4');
    addToggle('desertDunes', 'Canyon Floor & Oasis');
    addToggle('desertWalls3d', '2.5D Sandstone Mesas');
    addToggle('desertMetallic', '3D Metallic Tanks & Barrels');
    addToggle('desertBirds', 'Soaring Birds & Shadows');
    addToggle('desertClouds', 'Drifting Cloud Shadows');

    sep('Tactical & FOV');
    addToggle('fovEnabled', 'FOV Wheel Zoom', 'F6');
    addToggle('keepRemoved', 'Keep Removed Entities');
    addToggle('fovBox', 'Server FOV Dashed Box');
    addToggle('aimLine', 'Red Aim Line', 'F7');
    addToggle('crosshair', 'Crosshair (+)');
    addToggle('deadEnds', 'Highlight Dead Ends', 'F8');
    addToggle('minimapDeadEnds', 'Minimap Dead Ends');

    sep('Tuning');
    const mkSlider = (label, min, max, step, val, onInput) => {
      const wrap = document.createElement('div');
      wrap.style.cssText = 'margin:4px 0;';
      const hdr = document.createElement('div');
      hdr.style.cssText = 'display:flex;justify-content:space-between;font-size:11px;margin-bottom:2px;';
      const lbl = document.createElement('span');
      lbl.textContent = label;
      const vEl = document.createElement('span');
      vEl.style.color = '#ffcb7d';
      hdr.appendChild(lbl);
      hdr.appendChild(vEl);
      const inp = document.createElement('input');
      inp.type = 'range';
      inp.min = String(min);
      inp.max = String(max);
      inp.step = String(step);
      inp.value = String(val);
      inp.style.cssText = 'width:100%;accent-color:#e58e45;cursor:pointer;margin:0;';
      inp.addEventListener('input', () => {
        onInput(parseFloat(inp.value), vEl);
        MOD.saveCfg();
      });
      wrap.appendChild(hdr);
      wrap.appendChild(inp);
      drawerEl.appendChild(wrap);
      return [inp, vEl];
    };

    [cliffSlider, cliffValEl] = mkSlider('Cliff Height', 0.02, 0.085, 0.002, cfg.cliffHeight, (v, el) => {
      cfg.cliffHeight = v;
      el.textContent = v.toFixed(3);
    });
    [shadowSlider, shadowValEl] = mkSlider('Shadow Intensity', 0.15, 0.85, 0.03, cfg.shadowIntensity, (v, el) => {
      cfg.shadowIntensity = v;
      el.textContent = Math.round(v * 100) + '%';
    });

    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.textContent = 'Reset Zoom 1.0x [F9]';
    resetBtn.style.cssText = [
      'margin-top:7px', 'width:100%', 'padding:5px 8px', 'border-radius:6px',
      'background:rgba(229,142,69,0.2)', 'color:#ffcb7d',
      'border:1px solid rgba(229,142,69,0.45)', 'cursor:pointer', 'font-weight:700', 'font-size:11px'
    ].join(';');
    resetBtn.addEventListener('click', () => {
      MOD.zoomScale = 1.0;
      syncUI();
      showToast('FOV Zoom Reset: 1.00x');
    });
    drawerEl.appendChild(resetBtn);

    rootEl.appendChild(drawerEl);

    toastEl = document.createElement('div');
    toastEl.style.cssText = [
      'position:fixed', 'top:16px', 'left:50%', 'transform:translateX(-50%) translateY(-6px)',
      'z-index:2147483001', 'background:rgba(22,15,10,0.88)', 'color:#ffcb7d',
      'border:1px solid rgba(232,162,92,0.5)', 'border-radius:8px', 'padding:6px 14px',
      'font-family:Ubuntu,system-ui,sans-serif', 'font-size:12.5px', 'font-weight:700',
      'pointer-events:none', 'opacity:0', 'transition:opacity .18s ease, transform .18s ease',
      'box-shadow:0 4px 16px rgba(0,0,0,0.5)'
    ].join(';');

    document.body.appendChild(rootEl);
    document.body.appendChild(toastEl);
    syncUI();
    setInterval(() => { if (panelOpen) syncUI(); }, 350);
  }

  window.addEventListener('keydown', (e) => {
    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if (typing) return;

    if (e.code === 'Insert' || (e.shiftKey && e.code === 'F4')) {
      e.preventDefault();
      setPanelOpen(!panelOpen);
      return;
    }
    if (e.code === 'Escape' && panelOpen) {
      setPanelOpen(false);
      return;
    }
    if (e.code === 'F4') { e.preventDefault(); toggleKey('desertRtx', 'Desert 2.5D RTX'); }
    else if (e.code === 'F6') { e.preventDefault(); toggleKey('fovEnabled', 'FOV Zoom & Ghosts'); }
    else if (e.code === 'F7') { e.preventDefault(); toggleKey('aimLine', 'Aim Line & Crosshair'); }
    else if (e.code === 'F8') { e.preventDefault(); toggleKey('deadEnds', 'Red Dead Ends'); }
    else if (e.code === 'F9') {
      e.preventDefault();
      MOD.zoomScale = 1.0;
      syncUI();
      showToast('FOV Zoom Reset: 1.00x');
    }
  });

  if (document.body) createUI();
  else window.addEventListener('DOMContentLoaded', createUI, { once: true });
})();
