import { existsSync, readdirSync, statSync, readFileSync, openSync, readSync, closeSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { AntigravityMonitor } from './antigravity-monitor.mjs';

const _cliFileCache = new Map(); // path -> { mtimeMs, size, parsed }
function readTailUtf8(filePath, statSize, maxBytes = 262144) {
  if (statSize <= maxBytes) return readFileSync(filePath, 'utf8');
  const fd = openSync(filePath, 'r');
  try {
    const headLen = Math.min(8192, statSize);
    const tailLen = Math.min(maxBytes, Math.max(0, statSize - headLen));
    const headBuf = Buffer.allocUnsafe(headLen);
    const hRead = readSync(fd, headBuf, 0, headLen, 0);
    let tailStr = '';
    if (tailLen > 0) {
      const tailBuf = Buffer.allocUnsafe(tailLen);
      const tRead = readSync(fd, tailBuf, 0, tailLen, statSize - tailLen);
      tailStr = tailBuf.subarray(0, tRead).toString('utf8');
    }
    return headBuf.subarray(0, hRead).toString('utf8') + '\n' + tailStr;
  } finally {
    closeSync(fd);
  }
}
function setBoundedCliCache(key, entry) {
  if (_cliFileCache.has(key)) _cliFileCache.delete(key);
  _cliFileCache.set(key, entry);
  while (_cliFileCache.size > 32) {
    const oldest = _cliFileCache.keys().next().value;
    _cliFileCache.delete(oldest);
  }
}

const HOME = homedir();
const LOCAL_APPDATA = process.env.LOCALAPPDATA || join(HOME, 'AppData', 'Local');
const APPDATA = process.env.APPDATA || join(HOME, 'AppData', 'Roaming');

function cleanBrowserChatTitle(rawTitle, providerName) {
  if (!rawTitle) return '';
  let t = String(rawTitle).trim();
  // Strip Chromium/Brave/Edge live tab UIA suffixes ("- Memory usage - 428 MB", "- Audio playing", etc.)
  t = t.replace(/\s*[-–—]\s*(High memory usage|Memory usage|Audio playing|Audio muted|Audio|Playing media|Muted|Sleeping tab|Inactive tab)(?:\s*[-–—].*)?$/i, '').trim();
  // Strip common browser suffixes ("- Google Chrome", "— Brave", "- Microsoft Edge", "- Mozilla Firefox", etc.)
  t = t.replace(/\s*[-–—|]\s*(Google Chrome|Brave|Microsoft Edge|Mozilla Firefox|Opera|Vivaldi|Arc|Zen Browser|Chromium)\s*$/i, '').trim();
  // Strip trailing provider suffix ("- ChatGPT", "| Claude", "- Google Gemini")
  const reProv = new RegExp(`\\s*[-–—|]\\s*(${providerName}|Google Gemini|Google AI Studio)\\s*$`, 'i');
  t = t.replace(reProv, '').trim();
  return t || rawTitle;
}

function checkInstalled(providerId) {
  try {
    if (providerId === 'antigravity') {
      return existsSync(join(HOME, '.gemini', 'antigravity'));
    }
    if (providerId === 'claude') {
      return existsSync(join(LOCAL_APPDATA, 'AnthropicClaude'))
        || existsSync(join(APPDATA, 'Claude'))
        || existsSync(join(HOME, '.claude'));
    }
    if (providerId === 'chatgpt') {
      if (existsSync(join(HOME, '.codex'))) return true;
      const pkgDir = join(LOCAL_APPDATA, 'Packages');
      if (existsSync(pkgDir)) {
        const list = readdirSync(pkgDir);
        if (list.some((d) => d.toLowerCase().startsWith('openai.chatgpt'))) return true;
      }
      return false;
    }
    if (providerId === 'gemini') {
      return existsSync(join(HOME, '.gemini', 'tmp'))
        || existsSync(join(HOME, '.gemini', 'settings.json'));
    }
  } catch {}
  return false;
}

function stripXmlContextTags(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw
    .replace(/<(widget_context_hint|system-reminder|system_instruction|antml:[\w-]+|command-message|command-name|command-args|local-command-stdout)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]{1,120}>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s;
}

function scanClaudeCodeCli() {
  const root = join(HOME, '.claude', 'projects');
  if (!existsSync(root)) return { sessions: [], todayTokens: { input: 0, cacheRead: 0, output: 0, total: 0, sessionsToday: 0 } };
  const files = [];
  try {
    const dirs = readdirSync(root, { withFileTypes: true });
    for (const d of dirs) {
      if (!d.isDirectory()) continue;
      const sub = join(root, d.name);
      let entries = [];
      try { entries = readdirSync(sub); } catch { continue; }
      for (const f of entries) {
        if (!f.endsWith('.jsonl')) continue;
        // Skip subagent / sidechain jsonl files (e.g. agent-*.jsonl) — only track main conversations!
        if (/^agent-/i.test(f)) continue;
        const p = join(sub, f);
        try {
          const st = statSync(p);
          files.push({ id: f.replace(/\.jsonl$/, ''), project: d.name, path: p, stat: st });
        } catch {}
      }
    }
  } catch {}

  files.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayMs = todayStart.getTime();
  const todayTokens = { input: 0, cacheRead: 0, output: 0, total: 0, sessionsToday: 0 };
  const sessions = [];

  for (const item of files.slice(0, 8)) {
    try {
      const hit = _cliFileCache.get(item.path);
      let parsed;
      if (hit && hit.mtimeMs === item.stat.mtimeMs && hit.size === item.stat.size) {
        parsed = hit.parsed;
      } else {
        const content = readTailUtf8(item.path, item.stat.size, 524288);
        const lines = content.split(/\r?\n/);
        let model = 'Claude';
        let title = '';
        let lastPromptTitle = '';
        let input = 0, cacheRead = 0, output = 0;
        let turns = 0;
        let lastRole = '';
        let lastStopReason = '';
        let hasPendingToolUse = false;
        let sawStopHookSummary = false;
        let lastEndTurnId = '';
        let isSidechainOnly = true;

        for (const line of lines) {
          if (!line || line[0] !== '{') continue;
          let ev;
          try { ev = JSON.parse(line); } catch { continue; }
          if (ev.isSidechain === true) continue;
          if (ev.type === 'user' || ev.type === 'assistant' || ev.type === 'system') {
            isSidechainOnly = false;
          }
          turns++;

          if (ev.type === 'last-prompt') {
            const lp = stripXmlContextTags(ev.lastPrompt || ev.prompt || ev.content || '');
            if (lp) lastPromptTitle = lp.slice(0, 72);
          }

          if (ev.type === 'user') {
            const c = ev.message?.content;
            const isToolResultOnly = Array.isArray(c) && c.length > 0 && c.every((x) => x?.type === 'tool_result');
            if (!title && !isToolResultOnly) {
              let rawTxt = '';
              if (typeof c === 'string') rawTxt = c;
              else if (Array.isArray(c)) {
                rawTxt = c.find((x) => x?.type === 'text' && stripXmlContextTags(x.text))?.text || '';
              }
              const cleaned = stripXmlContextTags(rawTxt);
              if (cleaned) title = cleaned.slice(0, 72);
            }
            lastRole = 'user';
            lastStopReason = '';
            hasPendingToolUse = isToolResultOnly;
            sawStopHookSummary = false;
          } else if (ev.type === 'api-request' || ev.type === 'api-request-blob' || ev.type === 'progress') {
            // Active API call / tool progress after an assistant message means Claude is STILL working!
            sawStopHookSummary = false;
            hasPendingToolUse = true;
          } else if (ev.type === 'assistant') {
            const msg = ev.message || ev;
            lastRole = 'assistant';
            lastStopReason = String(msg?.stop_reason || '');
            const blocks = Array.isArray(msg?.content) ? msg.content : [];
            const hasToolBlock = blocks.some((b) => b?.type === 'tool_use');
            hasPendingToolUse = lastStopReason === 'tool_use' || hasToolBlock;
            sawStopHookSummary = false;
            if (!hasPendingToolUse && (lastStopReason === 'end_turn' || lastStopReason === 'stop_sequence')) {
              lastEndTurnId = String(ev.uuid || msg?.id || turns);
            }
          } else if (ev.type === 'system' && ev.subtype === 'stop_hook_summary') {
            // Official Claude Code / Claude Desktop Cowork end-of-turn marker!
            if (lastRole === 'assistant' && !hasPendingToolUse) {
              sawStopHookSummary = true;
              if (!lastEndTurnId) lastEndTurnId = String(ev.uuid || turns);
            }
          }

          const msg = ev.message || ev;
          if (msg?.model) model = String(msg.model);
          const u = msg?.usage;
          if (u) {
            if (typeof u.input_tokens === 'number') input += u.input_tokens;
            if (typeof u.cache_read_input_tokens === 'number') cacheRead += u.cache_read_input_tokens;
            if (typeof u.output_tokens === 'number') output += u.output_tokens;
          }
        }
        const endedCleanly = !isSidechainOnly
          && lastRole === 'assistant'
          && !hasPendingToolUse
          && (sawStopHookSummary || lastStopReason === 'end_turn' || lastStopReason === 'stop_sequence');
        const niceTitle = lastPromptTitle || title || 'Claude Session';
        parsed = {
          title: niceTitle,
          model,
          input,
          cacheRead,
          output,
          turns,
          endedCleanly,
          hasPendingToolUse,
          lastEndTurnId,
          isSidechainOnly,
        };
        setBoundedCliCache(item.path, { mtimeMs: item.stat.mtimeMs, size: item.stat.size, parsed });
      }
      const { title, model, input, cacheRead, output, turns, endedCleanly, hasPendingToolUse, lastEndTurnId, isSidechainOnly } = parsed;
      if (isSidechainOnly) continue;
      const total = input + cacheRead + output;
      const ageSec = Math.max(0, Math.round((Date.now() - item.stat.mtimeMs) / 1000));
      const stillMidTurn = !endedCleanly && ageSec < 360;
      sessions.push({
        id: item.id,
        title,
        model,
        ageSec,
        mtimeMs: item.stat.mtimeMs,
        endedCleanly: !!endedCleanly,
        endTurnId: lastEndTurnId || '',
        liveState: (stillMidTurn || (hasPendingToolUse && ageSec < 600)) ? 'WORKING' : ageSec < 180 ? 'ACTIVE' : 'IDLE',
        tokens: { input, cacheRead, output, total, turns },
      });
      if (item.stat.mtimeMs >= todayMs) {
        todayTokens.input += input;
        todayTokens.cacheRead += cacheRead;
        todayTokens.output += output;
        todayTokens.total += total;
        todayTokens.sessionsToday++;
      }
    } catch {}
  }
  return { sessions, todayTokens };
}

function scanCodexCli() {
  const root = join(HOME, '.codex', 'sessions');
  if (!existsSync(root)) return { sessions: [], todayTokens: { input: 0, output: 0, total: 0, sessionsToday: 0 } };
  const files = [];
  const walk = (dir, depth = 0) => {
    if (depth > 4) return;
    let ents = [];
    try { ents = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.name.endsWith('.jsonl')) {
        try { files.push({ id: e.name.replace(/\.jsonl$/, ''), path: p, stat: statSync(p) }); } catch {}
      }
    }
  };
  walk(root);
  files.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayMs = todayStart.getTime();
  const todayTokens = { input: 0, output: 0, total: 0, sessionsToday: 0 };
  const sessions = [];

  for (const item of files.slice(0, 6)) {
    try {
      const hit = _cliFileCache.get(item.path);
      let parsed;
      if (hit && hit.mtimeMs === item.stat.mtimeMs && hit.size === item.stat.size) {
        parsed = hit.parsed;
      } else {
        const raw = readTailUtf8(item.path, item.stat.size, 262144);
        const lines = raw.split(/\r?\n/);
        let title = '';
        let model = 'Codex';
        let input = 0, output = 0;
        let lastRole = '';
        for (const line of lines) {
          if (!line || line[0] !== '{') continue;
          let ev;
          try { ev = JSON.parse(line); } catch { continue; }
          if (ev.payload?.model) model = String(ev.payload.model);
          if (ev.payload?.role) lastRole = String(ev.payload.role);
          if (!title && ev.payload?.role === 'user') {
            const c = ev.payload?.content;
            if (typeof c === 'string') title = c.trim().slice(0, 72);
          }
          const u = ev.payload?.info?.total_token_usage || ev.usage;
          if (u && typeof u.total_tokens === 'number') {
            input = u.input_tokens || 0;
            output = u.output_tokens || 0;
          }
        }
        const endedCleanly = lastRole === 'assistant';
        parsed = { title: title || 'Codex CLI Session', model, input, output, endedCleanly };
        setBoundedCliCache(item.path, { mtimeMs: item.stat.mtimeMs, size: item.stat.size, parsed });
      }
      const { title, model, input, output, endedCleanly } = parsed;
      const total = input + output;
      const ageSec = Math.max(0, Math.round((Date.now() - item.stat.mtimeMs) / 1000));
      sessions.push({
        id: item.id,
        title,
        model,
        ageSec,
        endedCleanly: !!endedCleanly,
        liveState: ageSec < 25 ? 'WORKING' : ageSec < 180 ? 'ACTIVE' : 'IDLE',
        tokens: { input, output, total },
      });
      if (item.stat.mtimeMs >= todayMs) {
        todayTokens.input += input;
        todayTokens.output += output;
        todayTokens.total += total;
        todayTokens.sessionsToday++;
      }
    } catch {}
  }
  return { sessions, todayTokens };
}

function scanGeminiCli() {
  const root = join(HOME, '.gemini', 'tmp');
  if (!existsSync(root)) return { sessions: [], todayTokens: { input: 0, output: 0, total: 0, sessionsToday: 0 } };
  const files = [];
  try {
    const dirs = readdirSync(root, { withFileTypes: true });
    for (const d of dirs) {
      if (!d.isDirectory()) continue;
      const chatsDir = join(root, d.name, 'chats');
      if (!existsSync(chatsDir)) continue;
      for (const f of readdirSync(chatsDir)) {
        if (!f.endsWith('.json')) continue;
        const p = join(chatsDir, f);
        try { files.push({ id: f.replace(/\.json$/, ''), path: p, stat: statSync(p) }); } catch {}
      }
    }
  } catch {}
  files.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs);
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayMs = todayStart.getTime();
  const todayTokens = { input: 0, output: 0, total: 0, sessionsToday: 0 };
  const sessions = [];

  for (const item of files.slice(0, 6)) {
    try {
      const hit = _cliFileCache.get(item.path);
      let cached;
      if (hit && hit.mtimeMs === item.stat.mtimeMs && hit.size === item.stat.size) {
        cached = hit.parsed;
      } else {
        if (item.stat.size > 4 * 1024 * 1024) continue;
        const parsed = JSON.parse(readFileSync(item.path, 'utf8'));
        const msgs = Array.isArray(parsed?.messages) ? parsed.messages : [];
        const firstUser = msgs.find((m) => m?.type === 'user' || m?.role === 'user');
        const title = String(firstUser?.content || firstUser?.text || 'Gemini CLI Session').trim().slice(0, 72);
        let total = 0;
        for (const m of msgs) {
          if (typeof m?.tokens?.total === 'number') total += m.tokens.total;
        }
        const lastMsg = msgs.length ? msgs[msgs.length - 1] : null;
        const lastType = String(lastMsg?.type || lastMsg?.role || '').toLowerCase();
        const endedCleanly = lastType === 'gemini' || lastType === 'assistant' || lastType === 'model';
        cached = { title, model: parsed?.model || 'Gemini CLI', total, endedCleanly };
        setBoundedCliCache(item.path, { mtimeMs: item.stat.mtimeMs, size: item.stat.size, parsed: cached });
      }
      const ageSec = Math.max(0, Math.round((Date.now() - item.stat.mtimeMs) / 1000));
      sessions.push({
        id: item.id,
        title: cached.title,
        model: cached.model,
        ageSec,
        endedCleanly: !!cached.endedCleanly,
        liveState: ageSec < 25 ? 'WORKING' : ageSec < 180 ? 'ACTIVE' : 'IDLE',
        tokens: { input: 0, output: 0, total: cached.total },
      });
      if (item.stat.mtimeMs >= todayMs) {
        todayTokens.total += cached.total;
        todayTokens.sessionsToday++;
      }
    } catch {}
  }
  return { sessions, todayTokens };
}

export class AiMonitor {
  constructor() {
    this.agMonitor = new AntigravityMonitor();
    this.histories = {
      claude: [],
      chatgpt: [],
      gemini: [],
    };
    this._lastCliScanAt = 0;
    this._cliCache = {
      claude: { sessions: [], todayTokens: { input: 0, cacheRead: 0, output: 0, total: 0, sessionsToday: 0 } },
      chatgpt: { sessions: [], todayTokens: { input: 0, output: 0, total: 0, sessionsToday: 0 } },
      gemini: { sessions: [], todayTokens: { input: 0, output: 0, total: 0, sessionsToday: 0 } },
    };
    this._installedCacheAt = 0;
    this._installed = {
      antigravity: true,
      claude: false,
      chatgpt: false,
      gemini: false,
    };
  }

  _refreshDiskCaches() {
    const now = Date.now();
    if (now - this._lastCliScanAt > 6000) {
      this._lastCliScanAt = now;
      this._cliCache = {
        claude: scanClaudeCodeCli(),
        chatgpt: scanCodexCli(),
        gemini: scanGeminiCli(),
      };
    }
    if (now - this._installedCacheAt > 30000) {
      this._installedCacheAt = now;
      this._installed = {
        antigravity: checkInstalled('antigravity'),
        claude: checkInstalled('claude'),
        chatgpt: checkInstalled('chatgpt'),
        gemini: checkInstalled('gemini'),
      };
    }
  }

  _recordHistory(key, hw) {
    const arr = this.histories[key];
    if (!arr) return;
    arr.push({
      ts: Date.now(),
      cpu: hw?.cpuPct || 0,
      ramMb: hw?.totalRamMb || 0,
    });
    if (arr.length > 45) arr.shift();
  }

  _buildExternalProvider(id, displayName, launchUrl, hw, cliData) {
    this._recordHistory(id, hw);
    const rawWindows = Array.isArray(hw?.windows) ? hw.windows : [];
    const seenWin = new Set();
    const windows = [];
    for (const w of rawWindows) {
      const cleaned = cleanBrowserChatTitle(w.title, displayName);
      const dedupKey = `${(w.app || '').toLowerCase()}|${cleaned.toLowerCase()}`;
      if (seenWin.has(dedupKey)) continue;
      seenWin.add(dedupKey);
      windows.push({ ...w, chatTitle: cleaned });
    }
    const desktopRunning = !!hw?.desktopRunning;
    const browserActive = !!hw?.browserActive || windows.some((w) => w.browser);
    const cliActive = !!(cliData?.sessions?.[0] && cliData.sessions[0].ageSec < 120);
    const detected = desktopRunning || browserActive || cliActive;
    const foreground = !!hw?.foreground;

    let status = 'OFFLINE';
    if (cliData?.sessions?.[0]?.liveState === 'WORKING' || (foreground && detected)) {
      status = 'ACTIVE';
    } else if (detected) {
      status = 'OPEN';
    } else if (this._installed[id] || (cliData?.sessions?.length > 0)) {
      status = 'STANDBY';
    }

    const modes = [];
    if (desktopRunning) modes.push('Desktop App');
    if (browserActive) modes.push('Browser Tab');
    if (cliActive) modes.push('CLI');
    const mode = modes.length ? modes.join(' + ') : (this._installed[id] ? 'Installed' : 'Not Detected');

    const fgWin = windows.find((w) => w.foreground) || windows[0] || null;
    const activeChatTitle = fgWin ? cleanBrowserChatTitle(fgWin.title, displayName) : (cliData?.sessions?.[0]?.title || '');
    const activeApp = fgWin ? fgWin.app : (cliActive ? `${displayName} CLI` : '');

    return {
      id,
      name: displayName,
      launchUrl,
      detected,
      installed: !!this._installed[id],
      desktopRunning,
      browserActive,
      cliActive,
      foreground,
      status,
      mode,
      cpuPct: hw?.cpuPct || 0,
      ramMb: Math.round(hw?.totalRamMb || 0),
      processes: hw?.processes || 0,
      activeWindowTitle: fgWin?.title || '',
      activeChatTitle,
      activeApp,
      windows: windows.slice(0, 6).map((w) => ({
        title: w.title,
        chatTitle: w.chatTitle || cleanBrowserChatTitle(w.title, displayName),
        app: w.app,
        browser: !!w.browser,
        foreground: !!w.foreground,
      })),
      sessions: cliData?.sessions || [],
      todayTokens: cliData?.todayTokens || { input: 0, output: 0, total: 0, sessionsToday: 0 },
      history: this.histories[id],
    };
  }

  getSnapshot(selectedConvId = null, agHw = null, aiProvidersHw = null) {
    this._refreshDiskCaches();
    const antigravity = this.agMonitor.getSnapshot(selectedConvId, agHw);

    const agAnyWorking = !!(antigravity?.active?.liveState === 'WORKING' || (Array.isArray(antigravity?.sessions) && antigravity.sessions.some((s) => s.liveState === 'WORKING')));
    const agDetected = !!(agHw?.running || agAnyWorking);
    const agStatus = agAnyWorking
      ? 'WORKING'
      : antigravity?.active?.liveState === 'WAITING_USER'
        ? 'ACTIVE'
        : agDetected ? 'OPEN' : 'OFFLINE';

    const claude = this._buildExternalProvider(
      'claude',
      'Claude',
      'https://claude.ai',
      aiProvidersHw?.claude || null,
      this._cliCache.claude
    );
    const chatgpt = this._buildExternalProvider(
      'chatgpt',
      'ChatGPT',
      'https://chatgpt.com',
      aiProvidersHw?.chatgpt || null,
      this._cliCache.chatgpt
    );
    const gemini = this._buildExternalProvider(
      'gemini',
      'Gemini',
      'https://gemini.google.com',
      aiProvidersHw?.gemini || null,
      this._cliCache.gemini
    );

    const providers = {
      antigravity: {
        id: 'antigravity',
        name: 'Antigravity',
        detected: agDetected,
        status: agStatus,
        foreground: !!agHw?.foreground,
        mode: agDetected ? 'Desktop Agent' : 'Not Detected',
        cpuPct: agHw?.cpuPct || 0,
        ramMb: Math.round(agHw?.totalRamMb || 0),
        model: antigravity?.active?.model || 'Antigravity',
      },
      claude,
      chatgpt,
      gemini,
    };

    const detectedIds = Object.values(providers).filter((p) => p.detected).map((p) => p.id);
    const workingIds = Object.values(providers).filter((p) => p.status === 'WORKING' || p.status === 'ACTIVE').map((p) => p.id);

    return {
      antigravity,
      providers,
      summary: {
        activeCount: detectedIds.length,
        totalCount: 4,
        detectedIds,
        workingIds,
      },
    };
  }
}
