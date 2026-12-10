import { EventEmitter } from 'node:events';
import { existsSync, readdirSync, readFileSync, statSync, watch } from 'node:fs';
import { join } from 'node:path';

// Minimal zero-dependency Snappy block decompressor for Discord Chromium LevelDB (.ldb)
function snappyUncompress(src) {
  let pos = 0;
  let len = 0;
  let shift = 0;
  while (pos < src.length) {
    const b = src[pos++];
    len |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) break;
    shift += 7;
  }
  if (len <= 0 || len > 16 * 1024 * 1024) return null;
  const out = Buffer.allocUnsafe(len);
  let op = 0;
  while (pos < src.length && op < len) {
    const tag = src[pos++];
    const type = tag & 3;
    if (type === 0) {
      let litLen = (tag >> 2) + 1;
      if (litLen > 60) {
        const extra = litLen - 60;
        litLen = 0;
        for (let i = 0; i < extra; i++) litLen |= src[pos++] << (8 * i);
        litLen += 1;
      }
      if (pos + litLen > src.length || op + litLen > len) return null;
      src.copy(out, op, pos, pos + litLen);
      pos += litLen;
      op += litLen;
    } else {
      let copyLen;
      let offset;
      if (type === 1) {
        copyLen = ((tag >> 2) & 7) + 4;
        offset = ((tag & 0xe0) << 3) | src[pos++];
      } else if (type === 2) {
        copyLen = (tag >> 2) + 1;
        offset = src[pos] | (src[pos + 1] << 8);
        pos += 2;
      } else {
        copyLen = (tag >> 2) + 1;
        offset = src[pos] | (src[pos + 1] << 8) | (src[pos + 2] << 16) | (src[pos + 3] << 24);
        pos += 4;
      }
      if (offset <= 0 || op - offset < 0 || op + copyLen > len) return null;
      for (let i = 0; i < copyLen; i++) out[op + i] = out[op - offset + i];
      op += copyLen;
    }
  }
  return out.subarray(0, op);
}

function readVarint(buf, pos) {
  let v = 0;
  let shift = 0;
  while (pos < buf.length) {
    const b = buf[pos++];
    v += (b & 0x7f) * (2 ** shift);
    if ((b & 0x80) === 0) return [v, pos];
    shift += 7;
  }
  return [0, pos];
}

function readBlock(fileBuf, offset, size) {
  if (offset < 0 || size <= 0 || offset + size + 5 > fileBuf.length) return null;
  const type = fileBuf[offset + size];
  const slice = fileBuf.subarray(offset, offset + size);
  if (type === 0) return slice;
  if (type === 1) return snappyUncompress(slice);
  return null;
}

function parseMuteDeaf(str) {
  const m = str.match(/"mute":(true|false),"deaf":(true|false)/);
  if (!m) return null;
  const selfMute = m[1] === 'true';
  const deaf = m[2] === 'true';
  const mute = selfMute || deaf;
  return { selfMute, mute, deaf };
}

const WIN_VK_NAMES = {
  8: 'Backspace', 9: 'Tab', 13: 'Enter', 16: 'Shift', 17: 'Ctrl', 18: 'Alt',
  20: 'CapsLock', 27: 'Esc', 32: 'Space', 33: 'PageUp', 34: 'PageDown',
  35: 'End', 36: 'Home', 37: 'Left', 38: 'Up', 39: 'Right', 40: 'Down',
  44: 'PrintScreen', 45: 'Insert', 46: 'Delete',
  91: 'Win', 92: 'Win',
  96: 'Num0', 97: 'Num1', 98: 'Num2', 99: 'Num3', 100: 'Num4',
  101: 'Num5', 102: 'Num6', 103: 'Num7', 104: 'Num8', 105: 'Num9',
  106: 'Num*', 107: 'Num+', 109: 'Num-', 110: 'Num.', 111: 'Num/',
  144: 'NumLock',
  160: 'LShift', 161: 'RShift', 162: 'LCtrl', 163: 'RCtrl', 164: 'LAlt', 165: 'RAlt',
  186: ';', 187: '=', 188: ',', 189: '-', 190: '.', 191: '/', 192: '`',
  219: '[', 220: '\\', 221: ']', 222: "'",
};

function winVkToName(vk) {
  const code = Number(vk);
  if (!Number.isFinite(code) || code <= 0) return null;
  if (WIN_VK_NAMES[code]) return WIN_VK_NAMES[code];
  if (code >= 65 && code <= 90) return String.fromCharCode(code); // A-Z
  if (code >= 48 && code <= 57) return String.fromCharCode(code); // 0-9
  if (code >= 112 && code <= 135) return `F${code - 111}`;        // F1-F24
  return null;
}

function isModVk(vk) {
  return vk === 16 || vk === 17 || vk === 18 || vk === 91 || vk === 92 || (vk >= 160 && vk <= 165);
}

function shortcutToCombo(shortcut) {
  if (!Array.isArray(shortcut) || !shortcut.length) return '';
  const mods = [];
  const keys = [];
  for (const item of shortcut) {
    if (!Array.isArray(item) || item.length < 2) return '';
    // Only keyboard shortcuts (deviceType === 0); ignore mouse/gamepad bindings
    if (Number(item[0]) !== 0) return '';
    const vk = Number(item[1]);
    const name = winVkToName(vk);
    if (!name) return '';
    if (isModVk(vk)) {
      if (!mods.includes(name)) mods.push(name);
    } else {
      if (!keys.includes(name)) keys.push(name);
    }
  }
  const ordered = [...mods, ...keys];
  return ordered.join('+');
}

function parseKeybindsValue(str) {
  const start = str.indexOf('{');
  if (start < 0) return null;
  // Walk balanced braces so trailing LevelDB bytes never break JSON.parse
  let depth = 0;
  let inStr = false;
  let esc = false;
  let end = -1;
  for (let i = start; i < str.length; i++) {
    const ch = str[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') {
      inStr = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) { end = i; break; }
    }
  }
  if (end < 0) return null;
  let obj;
  try { obj = JSON.parse(str.slice(start, end + 1)); } catch { return null; }
  const state = obj?._state && typeof obj._state === 'object' ? obj._state : obj;
  if (!state || typeof state !== 'object') return null;

  let mute = '';
  let deafen = '';
  let disconnect = '';
  for (const entry of Object.values(state)) {
    if (!entry || entry.enabled === false) continue;
    const act = String(entry.action || '').toUpperCase();
    const isMute = act === 'TOGGLE_MUTE';
    const isDeaf = act === 'TOGGLE_DEAFEN';
    const isDisc = act === 'DISCONNECT' || act === 'DISCONNECT_FROM_VOICE_CHANNEL' || act === 'DISCONNECT_FROM_VOICE' || act === 'VOICE_DISCONNECT';
    if (!isMute && !isDeaf && !isDisc) continue;
    const combo = shortcutToCombo(entry.shortcut);
    if (!combo) continue;
    if (isMute && !mute) mute = combo;
    else if (isDeaf && !deafen) deafen = combo;
    else if (isDisc && !disconnect) disconnect = combo;
  }
  if (!mute && !deafen && !disconnect) return null;
  return { mute, deafen, disconnect };
}

function readLdbLatestKeybinds(filePath) {
  try {
    const buf = readFileSync(filePath);
    if (buf.length < 48) return null;
    const footer = buf.subarray(buf.length - 48);
    let [, p1] = readVarint(footer, 0);
    let [, p2] = readVarint(footer, p1);
    let [idxOff, p3] = readVarint(footer, p2);
    let [idxSize] = readVarint(footer, p3);
    const idxBlock = readBlock(buf, idxOff, idxSize);
    if (!idxBlock || idxBlock.length < 8) return null;

    const numRestarts = idxBlock.readUInt32LE(idxBlock.length - 4);
    const limit = idxBlock.length - 4 - numRestarts * 4;
    let pos = 0;
    let bestSeq = -1n;
    let best = null;

    while (pos < limit) {
      let shared, nonShared, valLen;
      [shared, pos] = readVarint(idxBlock, pos);
      [nonShared, pos] = readVarint(idxBlock, pos);
      [valLen, pos] = readVarint(idxBlock, pos);
      pos += nonShared;
      const val = idxBlock.subarray(pos, pos + valLen);
      pos += valLen;

      let [blkOff, vp] = readVarint(val, 0);
      let [blkSize] = readVarint(val, vp);
      const dataBlk = readBlock(buf, blkOff, blkSize);
      if (!dataBlk || dataBlk.length < 8) continue;
      if (!dataBlk.includes(Buffer.from('keybinds')) && !dataBlk.includes(Buffer.from('TOGGLE_MUTE'))) continue;

      const dRestarts = dataBlk.readUInt32LE(dataBlk.length - 4);
      const dLimit = dataBlk.length - 4 - dRestarts * 4;
      let dPos = 0;
      let lastKey = Buffer.alloc(0);
      while (dPos < dLimit) {
        let s2, ns2, vl2;
        [s2, dPos] = readVarint(dataBlk, dPos);
        [ns2, dPos] = readVarint(dataBlk, dPos);
        [vl2, dPos] = readVarint(dataBlk, dPos);
        const kDelta = dataBlk.subarray(dPos, dPos + ns2); dPos += ns2;
        const vSlice = dataBlk.subarray(dPos, dPos + vl2); dPos += vl2;
        const fullKey = Buffer.concat([lastKey.subarray(0, s2), kDelta]); lastKey = fullKey;
        if (fullKey.length >= 16) {
          const kName = fullKey.subarray(0, fullKey.length - 8).toString('latin1');
          if (kName.endsWith('\x01keybinds') || kName.endsWith('keybinds')) {
            const trailer = fullKey.readBigUInt64LE(fullKey.length - 8);
            const vType = Number(trailer & 0xffn);
            const seq = trailer >> 8n;
            if (vType === 1 && seq > bestSeq) {
              const parsed = parseKeybindsValue(vSlice.toString('latin1'));
              if (parsed) {
                bestSeq = seq;
                best = { ...parsed, seq };
              }
            }
          }
        }
      }
    }
    return best;
  } catch {
    return null;
  }
}

function findDiscordLevelDbDir() {
  const appData = process.env.APPDATA || '';
  for (const variant of ['discord', 'discordptb', 'discordcanary']) {
    const candidate = join(appData, variant, 'Local Storage', 'leveldb');
    if (existsSync(candidate)) return candidate;
  }
  return join(appData, 'discord', 'Local Storage', 'leveldb');
}

function readLdbLatestMediaEngine(filePath) {
  try {
    const buf = readFileSync(filePath);
    if (buf.length < 48) return null;
    const footer = buf.subarray(buf.length - 48);
    let [, p1] = readVarint(footer, 0);
    let [, p2] = readVarint(footer, p1);
    let [idxOff, p3] = readVarint(footer, p2);
    let [idxSize] = readVarint(footer, p3);
    const idxBlock = readBlock(buf, idxOff, idxSize);
    if (!idxBlock || idxBlock.length < 8) return null;

    const numRestarts = idxBlock.readUInt32LE(idxBlock.length - 4);
    const limit = idxBlock.length - 4 - numRestarts * 4;
    let pos = 0;
    let bestSeq = -1n;
    let best = null;

    while (pos < limit) {
      let shared;
      let nonShared;
      let valLen;
      [shared, pos] = readVarint(idxBlock, pos);
      [nonShared, pos] = readVarint(idxBlock, pos);
      [valLen, pos] = readVarint(idxBlock, pos);
      pos += nonShared;
      const val = idxBlock.subarray(pos, pos + valLen);
      pos += valLen;

      let [blkOff, vp] = readVarint(val, 0);
      let [blkSize] = readVarint(val, vp);
      const dataBlk = readBlock(buf, blkOff, blkSize);
      if (!dataBlk || dataBlk.length < 8) continue;
      if (!dataBlk.includes(Buffer.from('MediaEngineStore'))) continue;

      // Walk sorted LevelDB block entries so we extract exact 56-bit sequence numbers!
      const dRestarts = dataBlk.readUInt32LE(dataBlk.length - 4);
      const dLimit = dataBlk.length - 4 - dRestarts * 4;
      let dPos = 0;
      let lastKey = Buffer.alloc(0);
      while (dPos < dLimit) {
        let s2;
        let ns2;
        let vl2;
        [s2, dPos] = readVarint(dataBlk, dPos);
        [ns2, dPos] = readVarint(dataBlk, dPos);
        [vl2, dPos] = readVarint(dataBlk, dPos);
        const kDelta = dataBlk.subarray(dPos, dPos + ns2);
        dPos += ns2;
        const vSlice = dataBlk.subarray(dPos, dPos + vl2);
        dPos += vl2;
        const fullKey = Buffer.concat([lastKey.subarray(0, s2), kDelta]);
        lastKey = fullKey;
        if (fullKey.length >= 16 && fullKey.includes(Buffer.from('MediaEngineStore'))) {
          // Last 8 bytes of LevelDB InternalKey = (seq << 8) | valueType (LE)
          const trailer = fullKey.readBigUInt64LE(fullKey.length - 8);
          const vType = Number(trailer & 0xffn);
          const seq = trailer >> 8n;
          if (vType === 1 && seq > bestSeq) {
            const parsed = parseMuteDeaf(vSlice.toString('latin1').slice(0, 2200));
            if (parsed) {
              bestSeq = seq;
              best = { ...parsed, seq };
            }
          }
        }
      }
    }
    return best;
  } catch {
    return null;
  }
}

/**
 * Watches Discord Desktop's Chromium LevelDB Local Storage (`MediaEngineStore`)
 * for real-time ground-truth self-mute / self-deaf state — works even when Discord
 * is minimized to the system tray or behind fullscreen games, with ZERO OAuth/RPC!
 */
export class DiscordLevelDbWatcher extends EventEmitter {
  constructor() {
    super();
    this.dir = findDiscordLevelDbDir();
    this.current = null; // { selfMute, mute, deaf, mtimeMs, source }
    this.currentKeybinds = null; // { mute, deafen, disconnect, source }
    this._sig = '';
    this._watcher = null;
    this._pollTimer = null;
    this._debounce = null;
  }

  start() {
    this.dir = findDiscordLevelDbDir();
    if (!this.dir || !existsSync(this.dir)) return;
    this.scanNow(false);
    try {
      this._watcher = watch(this.dir, { persistent: false }, () => {
        clearTimeout(this._debounce);
        this._debounce = setTimeout(() => this.scanNow(true, true), 160);
      });
      this._watcher.on('error', () => {});
    } catch {}
    // Fast 650ms active-WAL watcher (bypasses Windows NTFS stat cache lag so minimized Discord syncs < 1s!)
    this._pollTimer = setInterval(() => this.scanNow(true, false), 650);
  }

  stop() {
    clearTimeout(this._debounce);
    if (this._pollTimer) { clearInterval(this._pollTimer); this._pollTimer = null; }
    try { this._watcher?.close(); } catch {}
    this._watcher = null;
  }

  getCurrent() {
    return this.current;
  }

  getKeybinds() {
    return this.currentKeybinds;
  }

  scanNow(emitOnChange = true, force = false) {
    if (!existsSync(this.dir)) return this.current;
    try {
      const entries = readdirSync(this.dir)
        .filter((f) => /\.(log|ldb)$/i.test(f))
        .map((f) => {
          const full = join(this.dir, f);
          try {
            const st = statSync(full);
            return { f, full, isLog: f.endsWith('.log'), num: parseInt(f, 10) || 0, mtimeMs: st.mtimeMs, size: st.size };
          } catch { return null; }
        })
        .filter(Boolean);

      const logs = entries.filter((x) => x.isLog).sort((a, b) => b.num - a.num);
      const ldbs = entries.filter((x) => !x.isLog).sort((a, b) => b.num - a.num);

      // Always read the tiny active WAL .log file directly to bypass Windows NTFS statSync size/mtime caching!
      let activeLogBuf = null;
      let activeLogLen = 0;
      let activeLogTail = 0;
      if (logs[0]) {
        try {
          activeLogBuf = readFileSync(logs[0].full);
          activeLogLen = activeLogBuf.length;
          if (activeLogLen >= 4) activeLogTail = activeLogBuf.readUInt32LE(activeLogLen - 4);
        } catch {}
      }

      const topSig = `${logs[0]?.f || ''}:${activeLogLen}:${activeLogTail}|` +
        [...logs.slice(1, 2), ...ldbs.slice(0, 3)]
          .map((x) => `${x.f}:${x.size}:${Math.floor(x.mtimeMs)}`)
          .join('|');
      if (!force && topSig === this._sig) return this.current;
      this._sig = topSig;

      // 1. Check active WAL .log files first (chronological append -> lastIndexOf is ALWAYS newest!)
      let found = null;
      for (let i = 0; i < logs.length; i++) {
        const lf = logs[i];
        try {
          const buf = (i === 0 && activeLogBuf) ? activeLogBuf : readFileSync(lf.full);
          const txt = buf.toString('latin1');
          const idx = txt.lastIndexOf('MediaEngineStore');
          if (idx >= 0) {
            const parsed = parseMuteDeaf(txt.slice(idx, idx + 2200));
            if (parsed) {
              found = { selfMute: parsed.selfMute, mute: parsed.mute, deaf: parsed.deaf, mtimeMs: Date.now(), source: lf.f };
              break;
            }
          }
        } catch {}
      }

      // 2. If not in active WAL yet (e.g. just compacted), scan recent .ldb SSTables by highest sequence number
      if (!found) {
        let bestSeq = -1n;
        for (const sf of ldbs.slice(0, 8)) {
          const res = readLdbLatestMediaEngine(sf.full);
          if (res && res.seq > bestSeq) {
            bestSeq = res.seq;
            found = { selfMute: res.selfMute, mute: res.mute, deaf: res.deaf, mtimeMs: sf.mtimeMs, source: sf.f };
          }
        }
      }

      if (found) {
        const changed = !this.current
          || this.current.selfMute !== found.selfMute
          || this.current.mute !== found.mute
          || this.current.deaf !== found.deaf;
        this.current = found;
        if (emitOnChange && changed) {
          this.emit('change', found);
        }
      }

      // 3. Auto-detect Discord Global Keybinds (`keybinds` store: TOGGLE_MUTE / TOGGLE_DEAFEN / DISCONNECT)
      let foundKb = null;
      for (let i = 0; i < logs.length; i++) {
        const lf = logs[i];
        try {
          const buf = (i === 0 && activeLogBuf) ? activeLogBuf : readFileSync(lf.full);
          const txt = buf.toString('latin1');
          const idx = txt.lastIndexOf('\x01keybinds');
          if (idx >= 0) {
            const parsedKb = parseKeybindsValue(txt.slice(idx, idx + 12000));
            if (parsedKb) {
              foundKb = { ...parsedKb, source: lf.f };
              break;
            }
          }
        } catch {}
      }
      if (!foundKb) {
        let bestKbSeq = -1n;
        for (const sf of ldbs.slice(0, 12)) {
          const resKb = readLdbLatestKeybinds(sf.full);
          if (resKb && resKb.seq > bestKbSeq) {
            bestKbSeq = resKb.seq;
            foundKb = { mute: resKb.mute, deafen: resKb.deafen, disconnect: resKb.disconnect, source: sf.f };
          }
        }
      }
      if (foundKb) {
        const kbChanged = !this.currentKeybinds
          || this.currentKeybinds.mute !== foundKb.mute
          || this.currentKeybinds.deafen !== foundKb.deafen
          || this.currentKeybinds.disconnect !== foundKb.disconnect;
        this.currentKeybinds = foundKb;
        if (emitOnChange && kbChanged) {
          this.emit('keybinds', foundKb);
        }
      }
    } catch {}
    return this.current;
  }
}
