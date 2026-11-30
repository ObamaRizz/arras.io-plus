(() => {
  'use strict';

  const DEFAULT_MOD_CFG = {
    desertRtx: true,
    desertDunes: true,
    desertWalls3d: true,
    desertMetallic: true,
    desertBirds: true,
    desertClouds: true,
    fovEnabled: true,
    keepRemoved: true,
    fovBox: true,
    aimLine: true,
    crosshair: true,
    deadEnds: true,
    minimapDeadEnds: true,
    cliffHeight: 0.048,
    shadowIntensity: 0.54,
    birdCount: 7,
    wallStyle: 'desert'
  };

  function loadCfg() {
    try {
      const raw = localStorage.getItem('arras.io+/rtx_cfg');
      if (raw) return Object.assign({}, DEFAULT_MOD_CFG, JSON.parse(raw));
    } catch {}
    return Object.assign({}, DEFAULT_MOD_CFG);
  }

  function saveCfg(cfg) {
    try {
      localStorage.setItem('arras.io+/rtx_cfg', JSON.stringify(cfg));
    } catch {}
  }

  const cfg = loadCfg();
  const START_FOV_DEFAULT = 1386;

  const state = {
    cfg,
    saveCfg: () => saveCfg(cfg),
    wasmMemory: null,
    serverFov: START_FOV_DEFAULT,
    zoomScale: 1.0,
    alive: false,
    lastU: 0,
    bodyX: 0,
    bodyY: 0,
    playerId: -1,
    room: null, // { x1, y1, x2, y2 }
    mazeFromR: null, // { x1, y1, x2, y2, cols, rows, tiles, wallSet, deadEndCells }
    mazeDynamic: null, // fallback from world wall rects
    cam: { x: 0, y: 0, px: 1, fovH: 1000, valid: false },
    roomPx: null, // [x0, y0, x1, y1] on screen
    mouse: { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 },
    entities: new Set(),
    changed: new Set(),
    removed: new Set(),
    ghostEntities: new Map(),
    noticeText: '',
    noticeUntil: 0,
    showNotice(msg) {
      this.noticeText = msg;
      this.noticeUntil = performance.now() + 2000;
    }
  };

  /* ========================================================================
     1. P-R-2000 PACKET HOOK & ARRAS PROTOCOL (v1.3.1 + v1.4 COMPATIBLE)
     ======================================================================== */
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  class GrowableBuffer {
    constructor() {
      this.buffer = new ArrayBuffer(128, { maxByteLength: 2 ** 28 });
      this.view = new DataView(this.buffer);
      this.array = new Uint8Array(this.buffer);
      this.offset = 0;
    }
    check(size) {
      if (this.buffer.byteLength - this.offset < size) {
        this.buffer.resize(Math.max(this.offset + size, this.buffer.byteLength * 2));
        this.view = new DataView(this.buffer);
        this.array = new Uint8Array(this.buffer);
      }
    }
    set(data) {
      this.check(data.length);
      this.array.set(data, this.offset);
      this.offset += data.byteLength;
    }
    write(str) {
      const arr = encoder.encode(str);
      this.set(arr);
    }
    writeUint8(v) { this.check(1); this.array[this.offset++] = v; }
    writeUint16(v) { this.check(2); this.view.setUint16(this.offset, v, true); this.offset += 2; }
    writeUint32(v) { this.check(4); this.view.setUint32(this.offset, v, true); this.offset += 4; }
    writeFloat(v) { this.check(4); this.view.setFloat32(this.offset, v, true); this.offset += 4; }
  }

  function rotl(x, n) { return (x << n) | (x >>> (32 - n)); }
  function quarterRound(o, a, b, c, d) {
    o[a] += o[b]; o[d] = rotl(o[d] ^ o[a], 16);
    o[c] += o[d]; o[b] = rotl(o[b] ^ o[c], 12);
    o[a] += o[b]; o[d] = rotl(o[d] ^ o[a], 8);
    o[c] += o[d]; o[b] = rotl(o[b] ^ o[c], 7);
  }
  function chacha20(stateArr) {
    const out = new Int32Array(16);
    out.set(stateArr);
    for (let i = 0; i < 10; i++) {
      quarterRound(out, 0, 4, 8, 12);
      quarterRound(out, 1, 5, 9, 13);
      quarterRound(out, 2, 6, 10, 14);
      quarterRound(out, 3, 7, 11, 15);
      quarterRound(out, 0, 5, 10, 15);
      quarterRound(out, 1, 6, 11, 12);
      quarterRound(out, 2, 7, 8, 13);
      quarterRound(out, 3, 4, 9, 14);
    }
    for (let i = 0; i < 16; i++) out[i] += stateArr[i];
    return new Uint8Array(out.buffer);
  }

  class ArrasProtocol {
    constructor(key) {
      this.key = key;
      const buf = new ArrayBuffer(64);
      this.state = new DataView(buf);
      this.state.setBigInt64(0, 3684054920433006693n, true);
      this.state.setBigInt64(8, 7719281312240119090n, true);
      this.state.setBigInt64(16, key[0], true);
      this.state.setBigInt64(24, key[1], true);
      this.state.setBigInt64(32, key[2], true);
      this.state.setBigInt64(40, key[3], true);
      this.state.setInt32(52, 0, true);
      this.stateArray = new Int32Array(buf);
    }
    async encrypt(packet, packetIndex) {
      const size = packet.length;
      const dataBuffer = new ArrayBuffer(size + 6);
      const dataArray = new Uint8Array(dataBuffer);
      const dataView = new DataView(dataBuffer);
      this.state.setBigInt64(56, packetIndex, true);
      for (let i = 0; i < size; i += 64) {
        this.state.setInt32(48, i / 64, true);
        const ck = chacha20(this.stateArray);
        for (let j = 0; j < 64 && i + j < size; j++) dataArray[i + j] = packet[i + j] ^ ck[j];
      }
      const hashBuf = new ArrayBuffer(size + 40);
      const hv = new DataView(hashBuf);
      new Uint8Array(hashBuf).set(dataArray);
      hv.setBigInt64(size, this.key[0], true);
      hv.setBigInt64(size + 8, this.key[1], true);
      hv.setBigInt64(size + 16, this.key[2], true);
      hv.setBigInt64(size + 24, this.key[3], true);
      hv.setBigInt64(size + 32, packetIndex, true);
      const digest = await crypto.subtle.digest('SHA-256', hashBuf);
      const dv = new DataView(digest);
      dataView.setInt32(size, dv.getInt32(0, true), true);
      dataView.setInt16(size + 4, dv.getInt16(4, true), true);
      return dataBuffer;
    }
    decrypt(packet, packetIndex) {
      const size = packet.byteLength;
      const out = new Uint8Array(size);
      this.state.setBigInt64(56, packetIndex, true);
      for (let i = 0; i < size; i += 64) {
        this.state.setInt32(48, i / 64, true);
        const ck = chacha20(this.stateArray);
        for (let j = 0; j < 64 && i + j < size; j++) out[i + j] = packet[i + j] ^ ck[j];
      }
      return out;
    }
    decode(packet) {
      const view = new DataView(packet.buffer, packet.byteOffset, packet.byteLength);
      const out = [String.fromCharCode(packet[0])];
      for (let i = 1; i < packet.length;) {
        const h = packet[i++];
        if (h <= 0x7f) out.push(h);
        else if (h <= 0xbf) out.push((h & 0x3f) - 64);
        else if (h <= 0xdf) {
          out.push(decoder.decode(packet.subarray(i, i + (h & 0x1f))));
          i += h & 0x1f;
        } else if (h < 0xfe) {
          if (h < 0xf0) {
            out.push(((h << 28) >> 20) | packet[i]);
            i += 1;
          } else if (h < 0xf8) {
            out.push(((h << 29) >> 13) | (packet[i] << 8) | packet[i + 1]);
            i += 2;
          } else if (h < 0xfc) {
            out.push(((h << 30) >> 6) | (packet[i] << 16) | (packet[i + 1] << 8) | packet[i + 2]);
            i += 3;
          } else {
            const low32 = ((packet[i] << 24) | (packet[i + 1] << 16) | (packet[i + 2] << 8) | packet[i + 3]) >>> 0;
            out.push((h & 1) ? low32 - 0x100000000 : low32);
            i += 4;
          }
        } else if (h === 0xfe) {
          let len = view.getUint16(i, true);
          i += 2;
          if (len === 0) {
            len = view.getUint32(i, true);
            i += 4;
          }
          out.push(decoder.decode(packet.subarray(i, i + len)));
          i += len;
        } else {
          out.push(view.getFloat32(i, true));
          i += 4;
        }
      }
      return out;
    }
    encode(packet) {
      const buf = new GrowableBuffer();
      buf.write(packet[0]);
      for (let i = 1; i < packet.length; i++) {
        let d = packet[i];
        if (typeof d === 'string') {
          const s = encoder.encode(d);
          if (s.length < 32) { buf.writeUint8(0xc0 | s.length); buf.set(s); }
          else if (s.length < 65536) { buf.writeUint8(0xfe); buf.writeUint16(s.length); buf.set(s); }
          else { buf.writeUint8(0xfe); buf.writeUint16(0); buf.writeUint32(s.length); buf.set(s); }
        } else {
          if (typeof d === 'bigint') d = Number(d);
          if (typeof d === 'number' && !Number.isInteger(d)) {
            buf.writeUint8(0xff); buf.writeFloat(d);
          } else {
            if (typeof d === 'boolean') d = d ? 1 : 0;
            if (d >= 0 && d <= 127) buf.writeUint8(d);
            else if (d >= -64 && d < 0) buf.writeUint8(d & 0xbf);
            else if (d >= -2048 && d <= 2047) { buf.writeUint8(0xe0 | ((d >> 8) & 0x0f)); buf.writeUint8(d & 0xff); }
            else if (d >= -262144 && d <= 262143) { buf.writeUint8(0xf0 | ((d >> 16) & 0x07)); buf.writeUint8((d >> 8) & 0xff); buf.writeUint8(d & 0xff); }
            else if (d >= -33554432 && d <= 33554431) { buf.writeUint8(0xf8 | ((d >> 24) & 0x03)); buf.writeUint8((d >> 16) & 0xff); buf.writeUint8((d >> 8) & 0xff); buf.writeUint8(d & 0xff); }
            else if (d >= -4294967296 && d <= 4294967295) { buf.writeUint8(d < 0 ? 0xfd : 0xfc); buf.writeUint8((d >>> 24) & 0xff); buf.writeUint8((d >>> 16) & 0xff); buf.writeUint8((d >>> 8) & 0xff); buf.writeUint8(d & 0xff); }
            else { buf.writeUint8(0xff); buf.writeFloat(d); }
          }
        }
      }
      return buf.array.subarray(0, buf.offset);
    }
  }

  /* ========================================================================
     2. FAST RAW PACKET HANDLERS ("R", "c", "u", "k", "s", "F")
     Working directly on decoded value arrays guarantees 100% lossless
     re-encoding even if Arras adds new trailing flags in update packets!
     ======================================================================== */
  class PacketInterface {
    constructor(server) { this.server = server; this.listeners = new Map(); }
    on(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    async emit(type, pkt) {
      const list = this.listeners.get(type);
      if (!list) return undefined;
      let res;
      for (const fn of list) {
        const r = await fn(pkt);
        if (r !== undefined) res = r;
      }
      return res;
    }
    send(type, data) {
      if (!window.arras.ws) return;
      if (this.server) window.arras.ws.sendServerRaw([type, ...data]);
      else window.arras.ws.sendClientRaw([type, ...data]);
    }
  }

  window.arras = {
    client: new PacketInterface(false),
    server: new PacketInterface(true),
    ws: null
  };

  function solveDeadEndsGrid(cols, rows, isWallFn) {
    const dead = new Uint8Array(cols * rows);
    const walls = new Uint8Array(cols * rows);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (isWallFn(x, y)) walls[y * cols + x] = 1;
      }
    }
    // Topological dead-end peel: any open cell with >= 3 cardinal neighbors blocked by walls or dead ends
    // (requiring >= 2 direct wall neighbors on initial seed so open boundary corners aren't falsely marked)
    let changed = true;
    let pass = 0;
    const isBlocked = (x, y) => {
      if (x < 0 || y < 0 || x >= cols || y >= rows) return false;
      const idx = y * cols + x;
      return walls[idx] === 1 || dead[idx] === 1;
    };
    const isWallOnly = (x, y) => {
      if (x < 0 || y < 0 || x >= cols || y >= rows) return false;
      return walls[y * cols + x] === 1;
    };
    while (changed && pass < 24) {
      changed = false;
      pass++;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const idx = y * cols + x;
          if (walls[idx] || dead[idx]) continue;
          const bN = isBlocked(x, y - 1) ? 1 : 0;
          const bS = isBlocked(x, y + 1) ? 1 : 0;
          const bW = isBlocked(x - 1, y) ? 1 : 0;
          const bE = isBlocked(x + 1, y) ? 1 : 0;
          const totalBlocked = bN + bS + bW + bE;
          if (totalBlocked >= 3) {
            if (pass === 1) {
              const wCount = (isWallOnly(x, y - 1) ? 1 : 0) + (isWallOnly(x, y + 1) ? 1 : 0) + (isWallOnly(x - 1, y) ? 1 : 0) + (isWallOnly(x + 1, y) ? 1 : 0);
              if (wCount < 3) continue;
            }
            dead[idx] = 1;
            changed = true;
          }
        }
      }
    }
    const cells = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (dead[y * cols + x]) cells.push([x, y]);
      }
    }
    return { walls, dead, cells };
  }

  function parseRoomPacket(arr) {
    // arr = ["R", infoStr, x1, y1, x2, y2, unknown, tilesWidth, tilesHeight, ...tiles]
    const infoStr = String(arr[1] || '');
    if (infoStr.includes('end') || arr.length < 9) return;
    const x1 = Number(arr[2]), y1 = Number(arr[3]), x2 = Number(arr[4]), y2 = Number(arr[5]);
    const tw = Number(arr[7]) | 0, th = Number(arr[8]) | 0;
    if (!Number.isFinite(x1) || !Number.isFinite(x2) || tw <= 0 || th <= 0 || tw > 256 || th > 256) return;
    state.room = { x1, y1, x2, y2 };
    const tiles = new Int32Array(tw * th);
    let wallCount = 0;
    for (let i = 0; i < tw * th && 9 + i < arr.length; i++) {
      const val = Number(arr[9 + i]) | 0;
      tiles[i] = val;
      if (val === -1) wallCount++;
    }
    if (wallCount > 0) {
      const { walls, dead, cells } = solveDeadEndsGrid(tw, th, (cx, cy) => tiles[cy * tw + cx] === -1);
      state.mazeFromR = {
        x1, y1, x2, y2, cols: tw, rows: th,
        cellW: (x2 - x1) / tw, cellH: (y2 - y1) / th,
        walls, dead, cells
      };
    } else {
      state.mazeFromR = null;
    }
  }

  function handleServerDecoded(rawArr) {
    const type = rawArr[0];
    if (type === 'R') {
      parseRoomPacket(rawArr);
      return null;
    }
    if (type === 'c') {
      // ["c", bodyX, bodyY, bodyFov]
      if (state.alive && performance.now() - state.lastU > 2500) {
        state.alive = false;
      }
      if (typeof rawArr[1] === 'number' && typeof rawArr[2] === 'number' && typeof rawArr[3] === 'number') {
        state.bodyX = rawArr[1];
        state.bodyY = rawArr[2];
        if (rawArr[3] > 50) state.serverFov = rawArr[3];
        if (cfg.fovEnabled && state.zoomScale !== 1.0 && rawArr[3] > 50) {
          rawArr[3] = Math.min(Math.max(state.serverFov * state.zoomScale, 150), 250000);
          return rawArr;
        }
      }
      return null;
    }
    if (type === 'u') {
      state.alive = true;
      state.lastU = performance.now();
      // ["u", bodyX, bodyY, bodyFov, flags, ...fields, ...deadIds, -1, ...removedIds, -1, ...changed]
      let modified = false;
      if (typeof rawArr[1] === 'number' && typeof rawArr[2] === 'number' && typeof rawArr[3] === 'number') {
        state.bodyX = rawArr[1];
        state.bodyY = rawArr[2];
        if (rawArr[3] > 50) state.serverFov = rawArr[3];
        if (cfg.fovEnabled && state.zoomScale !== 1.0 && rawArr[3] > 50) {
          rawArr[3] = Math.min(Math.max(state.serverFov * state.zoomScale, 150), 250000);
          modified = true;
        }
      }

      if (cfg.fovEnabled && cfg.keepRemoved && rawArr.length >= 7) {
        // Navigate header flags carefully to locate `dead` (-1) -> `removed` (-1) -> `changed`
        let i = 4;
        const flags = rawArr[i++] | 0;
        if (flags & (1 << 0)) i++; // mspt
        if (flags & (1 << 1)) i++; // speed
        if (flags & (1 << 2)) i += 2; // mockupIndex, treeMockupIndex
        if (flags & (1 << 3)) { i++; state.playerId = rawArr[i]; i++; state.alive = true; } // color, id
        if (flags & (1 << 4)) i++; // score
        if (flags & (1 << 5)) i += 4; // kills
        if (flags & (1 << 6)) i++; // skillPoints
        if (flags & (1 << 7)) i += 10; // maxSkills
        if (flags & (1 << 8)) i += 10; // skills
        if (flags & (1 << 9)) { const n = rawArr[i++] | 0; i += n; } // upgrades
        if (flags & (1 << 10)) i++; // partyCode
        if (flags & (1 << 11)) i++; // operatorLevel

        if (i < rawArr.length) {
          // Skip dead (-1 terminated)
          while (i < rawArr.length && rawArr[i] !== -1) {
            const did = rawArr[i++];
            state.entities.delete(did);
            state.changed.delete(did);
            state.removed.delete(did);
          }
          if (i < rawArr.length && rawArr[i] === -1) {
            i++;
            const remStart = i;
            let remEnd = remStart;
            while (remEnd < rawArr.length && rawArr[remEnd] !== -1) remEnd++;
            if (remEnd < rawArr.length && rawArr[remEnd] === -1) {
              // Build kept vs dropped removed list + walk changed entity IDs
              const keptRemoved = [];
              for (let k = remStart; k < remEnd; k++) {
                const rid = rawArr[k];
                if (!state.changed.has(rid)) {
                  state.removed.add(rid);
                } else {
                  keptRemoved.push(rid);
                }
              }
              // Walk `changed` array starting after remEnd + 1 to update entities/changed & re-remove ghosts
              const extraRemove = [];
              let ci = remEnd + 1;
              const skipNestedEntity = () => {
                if (ci >= rawArr.length) return;
                const ef = rawArr[ci++] | 0;
                if (ef & (1 << 0)) ci += 2;
                if (ef & (1 << 1)) ci += 1;
                if (ef & (1 << 2)) ci += 1;
                if (ef & (1 << 3)) {
                  while (ci < rawArr.length && rawArr[ci] !== -1) {
                    ci++;
                    const gf = rawArr[ci++] | 0;
                    if (gf & 1) ci++;
                    if (gf & 2) ci++;
                  }
                  ci++;
                }
                if (ef & (1 << 4)) {
                  while (ci < rawArr.length && rawArr[ci] !== -1) {
                    ci++;
                    skipNestedEntity();
                  }
                  ci++;
                }
                if (ef & (1 << 5)) ci++;
                if (ef & (1 << 6)) ci++;
                if (ef & (1 << 7)) ci++;
                if (ef & (1 << 8)) ci++;
                if (ef & (1 << 9)) ci++;
                if (ef & (1 << 10)) ci++;
                if (ef & (1 << 11)) ci++;
                if (ef & (1 << 12)) ci++;
                if (ef & (1 << 13)) ci++;
              };
              while (ci < rawArr.length && rawArr[ci] !== -1) {
                const eid = rawArr[ci++];
                if (state.removed.has(eid)) {
                  extraRemove.push(eid);
                  state.removed.delete(eid);
                } else if (!state.entities.has(eid)) {
                  state.entities.add(eid);
                } else if (!state.changed.has(eid)) {
                  state.changed.add(eid);
                }
                skipNestedEntity();
              }
              if (keptRemoved.length !== (remEnd - remStart) || extraRemove.length > 0) {
                const newRem = keptRemoved.concat(extraRemove);
                rawArr.splice(remStart, remEnd - remStart, ...newRem);
                modified = true;
              }
            }
          }
        }
      }
      return modified ? rawArr : null;
    }
    if (type === 'F') {
      state.alive = false;
    }
    return null;
  }

  /* ========================================================================
     3. WEBSOCKET INTERCEPTOR FOR ARRAS.IO+ WASM MEMORY KEY EXTRACTION
     ======================================================================== */
  const NativeWebSocket = self.WebSocket;
  class ArrasModSocket extends NativeWebSocket {
    constructor(url, protocols) {
      super(url, protocols);
      this.binaryType = 'arraybuffer';
      this._handshakeStep = 0;
      this._handshakeDone = false;
      this._realClientIdx = 0n;
      this._realServerIdx = 0x8000000000000000n;
      this._fakeClientIdx = 0n;
      this._fakeServerIdx = 0x8000000000000000n;
      this._mem1 = null;
      this._proto = null;
      this._keyStarted = false;
      this._keyFailed = false;
      this._resolveKey = null;
      this._keyReady = new Promise((res) => { this._resolveKey = res; });
      this._cChain = Promise.resolve();
      this._sChain = Promise.resolve();
      this._msgListeners = [];
      this._onmessageFn = null;

      // Reset session tracking
      state.entities.clear();
      state.changed.clear();
      state.removed.clear();
      state.mazeFromR = null;
      state.mazeDynamic = null;
      state.room = null;
      state.alive = false;
      window.arras.ws = this;

      // Register ONE single native 'message' listener so Script 1 + WASM never double-increment _realServerIdx!
      super.addEventListener('message', (ev) => {
        if (!this._handshakeDone) {
          this._dispatchMessage(ev);
          return;
        }
        const packetIndex = this._realServerIdx++;
        const buf = ev.data instanceof ArrayBuffer
          ? ev.data.slice(0)
          : (ArrayBuffer.isView(ev.data) ? new Uint8Array(ev.data.buffer, ev.data.byteOffset, ev.data.byteLength).slice().buffer : ev.data);
        this._sChain = this._sChain.then(async () => {
          await this._keyReady;
          await this._processServer(buf, packetIndex);
        });
      });
      super.addEventListener('close', () => { this._keyFailed = true; this._resolveKey(); });
      super.addEventListener('error', () => { this._keyFailed = true; this._resolveKey(); });
    }

    _dispatchMessage(ev) {
      for (let i = 0; i < this._msgListeners.length; i++) {
        try { this._msgListeners[i].call(this, ev); } catch (e) { console.error(e); }
      }
      if (typeof this._onmessageFn === 'function') {
        try { this._onmessageFn.call(this, ev); } catch (e) { console.error(e); }
      }
    }

    get onmessage() { return this._onmessageFn; }
    set onmessage(fn) { this._onmessageFn = typeof fn === 'function' ? fn : null; }

    async sendClientRaw(rawArr) {
      if (!this._proto) return;
      this._cChain = this._cChain.then(async () => {
        const idx = this._fakeClientIdx++;
        super.send(await this._proto.encrypt(this._proto.encode(rawArr), idx));
      });
    }
    async sendServerRaw(rawArr) {
      if (!this._proto) return;
      this._sChain = this._sChain.then(async () => {
        const idx = this._fakeServerIdx++;
        const data = await this._proto.encrypt(this._proto.encode(rawArr), idx);
        this._dispatchMessage(new MessageEvent('message', { data }));
      });
    }

    async _recoverKey(firstPacket, packetIndex) {
      const mem = state.wasmMemory;
      if (!mem || !this._mem1) return null;
      const mem2 = new Uint8Array(mem.buffer.slice(0));
      const mem1 = this._mem1;
      const cmpLen = Math.min(mem1.length, mem2.length);
      const diffs = [];
      let inDiff = false, start = 0;
      for (let i = 0; i < cmpLen; i++) {
        if (mem1[i] !== mem2[i]) {
          if (!inDiff) { inDiff = true; start = i; }
        } else if (inDiff) {
          if (i - start >= 32) diffs.push([start, i]);
          inDiff = false;
        }
      }
      if (inDiff && cmpLen - start >= 32) diffs.push([start, cmpLen]);
      if (mem2.length > cmpLen && mem2.length - cmpLen >= 32) diffs.push([cmpLen, mem2.length]);

      const pktLen = firstPacket.length - 6;
      if (pktLen <= 0) return null;
      const target = firstPacket.subarray(pktLen);
      const hashData = new Uint8Array(pktLen + 40);
      hashData.set(firstPacket.subarray(0, pktLen));
      new DataView(hashData.buffer).setBigInt64(pktLen + 32, packetIndex, true);

      // Search 4-byte aligned offsets first (8x faster in Rust WASM), fallback to step 1 if needed
      for (const step of [4, 1]) {
        for (const [s, e] of diffs) {
          for (let i = s; i <= e - 32; i += step) {
            if (step === 1 && (i & 3) === 0) continue;
            hashData.set(mem2.subarray(i, i + 32), pktLen);
            const h = new Uint8Array(await crypto.subtle.digest('SHA-256', hashData));
            if (h[0] === target[0] && h[1] === target[1] && h[2] === target[2] &&
                h[3] === target[3] && h[4] === target[4] && h[5] === target[5]) {
              return new ArrasProtocol(new BigInt64Array(mem2.buffer.slice(i, i + 32)));
            }
          }
        }
      }
      return null;
    }

    async _processClient(data, packetIndex) {
      if (!this._proto || this._keyFailed) { super.send(data); return; }
      try {
        const u8 = new Uint8Array(data);
        const dec = this._proto.decrypt(u8.subarray(0, -6), packetIndex);
        const arr = this._proto.decode(dec);
        if (arr[0] === 'k') {
          state.zoomScale = 1.0;
          state.alive = false;
        } else if (arr[0] === 's') {
          state.alive = true;
        }
        const external = await window.arras.client.emit(arr[0], arr);
        if (external === false) return;
        const fakeIdx = this._fakeClientIdx++;
        if (Array.isArray(external)) {
          super.send(await this._proto.encrypt(this._proto.encode(external), fakeIdx));
        } else if (fakeIdx !== packetIndex) {
          super.send(await this._proto.encrypt(dec, fakeIdx));
        } else {
          super.send(data);
        }
      } catch {
        super.send(data);
      }
    }

    async _processServer(data, packetIndex) {
      if (!this._proto || this._keyFailed) {
        this._dispatchMessage(new MessageEvent('message', { data }));
        return;
      }
      try {
        const u8 = new Uint8Array(data);
        const dec = this._proto.decrypt(u8.subarray(0, -6), packetIndex);
        const arr = this._proto.decode(dec);
        let internalMod = null;
        try {
          internalMod = handleServerDecoded(arr);
        } catch {}
        const external = await window.arras.server.emit(arr[0], internalMod || arr);
        if (external === false) return;
        const finalArr = Array.isArray(external) ? external : internalMod;
        const fakeIdx = this._fakeServerIdx++;
        let outData = data;
        if (finalArr) {
          outData = await this._proto.encrypt(this._proto.encode(finalArr), fakeIdx);
        } else if (fakeIdx !== packetIndex) {
          outData = await this._proto.encrypt(dec, fakeIdx);
        }
        this._dispatchMessage(new MessageEvent('message', { data: outData }));
      } catch {
        this._dispatchMessage(new MessageEvent('message', { data }));
      }
    }

    send(data) {
      if (!this._handshakeDone) {
        if (this._handshakeStep === 0 && state.wasmMemory) {
          this._mem1 = new Uint8Array(state.wasmMemory.buffer.slice(0));
        }
        this._handshakeStep++;
        if (this._handshakeStep >= 2) this._handshakeDone = true;
        return super.send(data);
      }
      const packetIndex = this._realClientIdx++;
      const pkt = ArrayBuffer.isView(data)
        ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice()
        : new Uint8Array(data).slice();
      this._cChain = this._cChain.then(async () => {
        if (!this._keyStarted) {
          this._keyStarted = true;
          try {
            this._proto = await this._recoverKey(pkt, packetIndex);
            if (!this._proto) this._keyFailed = true;
          } catch {
            this._keyFailed = true;
          }
          this._mem1 = null;
          this._resolveKey();
        }
        await this._processClient(pkt.buffer, packetIndex);
      });
    }

    addEventListener(type, listener, options) {
      if (type === 'message') {
        if (typeof listener === 'function' && !this._msgListeners.includes(listener)) {
          this._msgListeners.push(listener);
        }
        return;
      }
      return super.addEventListener(type, listener, options);
    }

    removeEventListener(type, listener, options) {
      if (type === 'message') {
        const idx = this._msgListeners.indexOf(listener);
        if (idx !== -1) this._msgListeners.splice(idx, 1);
        return;
      }
      return super.removeEventListener(type, listener, options);
    }
  }

  self.WebSocket = class extends NativeWebSocket {
    constructor(url, protocols) {
      const hasArrasProto = Array.isArray(protocols)
        ? protocols.some(p => typeof p === 'string' && p.startsWith('arras.io'))
        : (typeof protocols === 'string' && protocols.startsWith('arras.io'));
      if (hasArrasProto && !self.arrasReplay) {
        return new ArrasModSocket(url, protocols);
      }
      return super(url, protocols);
    }
  };

  /* ========================================================================
     4. DYNAMIC FALLBACK MAZE SOLVER (WHEN WALLS COME FROM Ro INSTANCES)
     ======================================================================== */
  const wallCache = new Map();
  let lastSolvedWallCount = -1;
  let lastSolvedZoomKey = 0;

  state.updateDynamicMazeFromWalls = function (worldWallRects, camX, camY, px) {
    if (!worldWallRects || worldWallRects.length === 0) return;
    // If "R" already parsed a real tile maze, keep using "R" for full-map coverage!
    if (state.mazeFromR && state.mazeFromR.cells.length > 0) return;

    const sizes = [];
    const worldWalls = [];
    for (let i = 0; i < worldWallRects.length; i++) {
      const w = worldWallRects[i];
      const wx0 = camX + (w.x0 - w.halfW) / px;
      const wy0 = camY + (w.y0 - w.halfH) / px;
      const wx1 = camX + (w.x1 - w.halfW) / px;
      const wy1 = camY + (w.y1 - w.halfH) / px;
      const ww = wx1 - wx0, wh = wy1 - wy0;
      if (ww < 18 || wh < 18) continue;
      sizes.push(ww, wh);
      worldWalls.push({ x0: wx0, y0: wy0, x1: wx1, y1: wy1, w: ww, h: wh });
      const key = `${Math.round(wx0 / 8) * 8}_${Math.round(wy0 / 8) * 8}_${Math.round(ww / 8) * 8}_${Math.round(wh / 8) * 8}`;
      wallCache.set(key, { x0: wx0, y0: wy0, x1: wx1, y1: wy1, w: ww, h: wh });
    }
    if (wallCache.size === 0) return;
    if (wallCache.size === lastSolvedWallCount && state.mazeDynamic) return;
    lastSolvedWallCount = wallCache.size;

    const allWalls = Array.from(wallCache.values());
    let cell = Infinity;
    for (const w of allWalls) {
      if (w.w > 24 && w.w < cell) cell = w.w;
      if (w.h > 24 && w.h < cell) cell = w.h;
    }
    if (!Number.isFinite(cell) || cell < 24) cell = 80;
    // Align origin to median wall corner mod cell
    const ox = ((allWalls[0].x0 % cell) + cell) % cell;
    const oy = ((allWalls[0].y0 % cell) + cell) % cell;
    let minGx = Infinity, minGy = Infinity, maxGx = -Infinity, maxGy = -Infinity;
    const rectsGrid = [];
    for (const w of allWalls) {
      const gx0 = Math.round((w.x0 - ox) / cell);
      const gy0 = Math.round((w.y0 - oy) / cell);
      const gx1 = Math.max(gx0 + 1, Math.round((w.x1 - ox) / cell));
      const gy1 = Math.max(gy0 + 1, Math.round((w.y1 - oy) / cell));
      if (gx0 < minGx) minGx = gx0;
      if (gy0 < minGy) minGy = gy0;
      if (gx1 > maxGx) maxGx = gx1;
      if (gy1 > maxGy) maxGy = gy1;
      rectsGrid.push([gx0, gy0, gx1, gy1]);
    }
    const cols = Math.min(180, maxGx - minGx + 2);
    const rows = Math.min(180, maxGy - minGy + 2);
    if (cols < 3 || rows < 3) return;
    const occ = new Uint8Array(cols * rows);
    for (const [gx0, gy0, gx1, gy1] of rectsGrid) {
      for (let gy = gy0; gy < gy1; gy++) {
        for (let gx = gx0; gx < gx1; gx++) {
          const lx = gx - minGx + 1, ly = gy - minGy + 1;
          if (lx >= 0 && lx < cols && ly >= 0 && ly < rows) occ[ly * cols + lx] = 1;
        }
      }
    }
    const { dead, cells } = solveDeadEndsGrid(cols, rows, (x, y) => occ[y * cols + x] === 1);
    state.mazeDynamic = {
      x1: ox + (minGx - 1) * cell,
      y1: oy + (minGy - 1) * cell,
      cols, rows, cellW: cell, cellH: cell,
      dead, cells
    };
  };

  /* ========================================================================
     5. INPUT HOOKS (MOUSE POS + WHEEL ZOOM + AIM)
     ======================================================================== */
  window.addEventListener('mousemove', (e) => {
    state.mouse.x = e.clientX;
    state.mouse.y = e.clientY;
  }, { passive: true });

  window.addEventListener('wheel', (e) => {
    if (!cfg.fovEnabled || !state.alive) return;
    if (e.target && e.target.id !== 'canvas' && e.target.tagName !== 'CANVAS') return;
    const factor = e.deltaY > 0 ? 1.12 : 1 / 1.12;
    state.zoomScale = Math.min(Math.max(state.zoomScale * factor, 0.35), 8.0);
  }, { passive: true });

  window.__ARRAS_MOD__ = state;
})();
