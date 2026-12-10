import { readdirSync, statSync, realpathSync, readFileSync, existsSync, openSync, readSync, closeSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

function resolveAntigravityRootDirs() {
  const homes = new Set();
  const addHome = (p) => { if (p && typeof p === 'string' && p.trim()) homes.add(p.trim()); };
  try { addHome(homedir()); } catch {}
  addHome(process.env.USERPROFILE);
  if (process.env.HOMEDRIVE && process.env.HOMEPATH) addHome(process.env.HOMEDRIVE + process.env.HOMEPATH);

  const agRoots = new Set();
  const addRoot = (p) => {
    if (!p || typeof p !== 'string') return;
    const clean = p.trim();
    if (!clean) return;
    try {
      if (existsSync(clean)) {
        agRoots.add(clean);
        try { agRoots.add(realpathSync(clean)); } catch {}
      }
    } catch {}
  };

  if (process.env.ANTIGRAVITY_APP_DATA_DIR) addRoot(process.env.ANTIGRAVITY_APP_DATA_DIR);
  if (process.env.ANTIGRAVITY_GEMINI_DIR) addRoot(join(process.env.ANTIGRAVITY_GEMINI_DIR, 'antigravity'));
  for (const h of homes) {
    addRoot(join(h, '.gemini', 'antigravity'));
  }
  // Fallback for Windows users who moved .gemini/antigravity onto a secondary drive (D:/E:/F:)
  for (const drv of ['E:\\', 'D:\\', 'F:\\']) {
    addRoot(join(drv, 'Antigravity', '.gemini', 'antigravity'));
  }
  return [...agRoots];
}

function resolveBrainDirs() {
  const roots = resolveAntigravityRootDirs();
  const seenReal = new Set();
  const out = [];
  for (const r of roots) {
    const b = join(r, 'brain');
    try {
      if (!existsSync(b)) continue;
      let real = b;
      try { real = realpathSync(b); } catch {}
      const key = real.toLowerCase();
      if (seenReal.has(key)) continue;
      seenReal.add(key);
      out.push({ brainDir: real, convDir: join(r, 'conversations') });
    } catch {}
  }
  return out;
}

function prettyModelName(raw) {
  if (!raw) return 'Unknown Model';
  const map = {
    'gemini-4-neon-xhigh': 'Gemini 4 Neon (XHigh)',
    'gemini-4-neon-high': 'Gemini 4 Neon (High)',
    'gemini-4-neon': 'Gemini 4 Neon',
    'gemini-4-pro': 'Gemini 4 Pro',
    'gemini-4-flash': 'Gemini 4 Flash',
    'gemini-3-pro': 'Gemini 3 Pro',
    'gemini-3-flash': 'Gemini 3 Flash',
  };
  if (map[raw]) return map[raw];
  return raw
    .split(/[-_]/g)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}

function cleanUserText(raw) {
  if (!raw) return '';
  const m = raw.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/i);
  const text = (m ? m[1] : raw).replace(/<[^>]+>/g, '').trim();
  return text.length > 260 ? text.slice(0, 260) + '…' : text;
}

function stripQuotes(s) {
  if (typeof s !== 'string') return '';
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
    try { return JSON.parse(s); } catch { return s.slice(1, -1); }
  }
  return s;
}

function summarizeToolCall(tc) {
  const name = tc?.name || 'tool';
  const args = tc?.args || {};
  let detail = '';
  if (name === 'run_command') {
    detail = stripQuotes(args.toolSummary) || stripQuotes(args.CommandLine).split('\n')[0];
  } else if (name === 'read_file' || name === 'write_file' || name === 'edit_file') {
    const p = stripQuotes(args.Path);
    detail = p ? p.split(/[\\/]/).slice(-2).join('/') : '';
  } else if (name === 'update_focus') {
    detail = stripQuotes(args.focus);
  } else if (name === 'update_steps') {
    detail = 'Updated execution plan';
  } else if (name === 'search_web') {
    detail = stripQuotes(args.query);
  } else if (name === 'ask_question') {
    detail = 'Asking user clarification';
  } else if (name === 'invoke_subagent') {
    detail = stripQuotes(args.Role) || stripQuotes(args.TypeName);
  } else {
    const firstKey = Object.keys(args)[0];
    if (firstKey) detail = String(stripQuotes(args[firstKey])).slice(0, 80);
  }
  if (detail.length > 95) detail = detail.slice(0, 95) + '…';
  return { name, detail };
}

function parseQuestionsArg(raw) {
  if (!raw) return null;
  try {
    const arr = Array.isArray(raw) ? raw : (typeof raw === 'string' ? JSON.parse(raw) : null);
    if (!Array.isArray(arr) || !arr.length) return null;
    const out = [];
    for (const q of arr) {
      if (!q || typeof q.question !== 'string') continue;
      const opts = Array.isArray(q.options)
        ? q.options.map((o) => String(o || '').trim()).filter(Boolean)
        : [];
      out.push({
        question: q.question.trim(),
        options: opts,
        isMultiSelect: !!(q.is_multi_select || q.isMultiSelect),
      });
    }
    return out.length ? out : null;
  } catch {
    return null;
  }
}

function cleanAssistantSnippet(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/```[\s\S]*?```/g, ' [code] ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > 220 ? cleaned.slice(0, 220) + '…' : cleaned;
}

function parseStepsArg(raw) {
  if (!raw) return null;
  try {
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string') {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  return null;
}

export class AntigravityMonitor {
  constructor() {
    this.cache = new Map(); // convId -> { mtimeMs, size, parsed }
    this.history = [];      // rolling 45 samples of { ts, cpu, ramMb }
  }

  recordHardwareSample(agHw) {
    if (!agHw) return;
    this.history.push({
      ts: Date.now(),
      cpu: agHw.cpuPct || 0,
      ramMb: agHw.totalRamMb || 0,
    });
    if (this.history.length > 45) this.history.shift();
  }

  _parseConversation(convId, filePath, stat, effectiveMtimeMs = stat.mtimeMs) {
    const cached = this.cache.get(convId);
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size && cached.effectiveMtimeMs === effectiveMtimeMs) {
      return cached.parsed;
    }

    let content = '';
    try {
      // Partial fd read if > 1.5MB: NEVER load a 30-80MB transcript.jsonl into a full Node Buffer!
      if (stat.size <= 1536 * 1024) {
        content = readFileSync(filePath, 'utf8');
      } else {
        const fd = openSync(filePath, 'r');
        try {
          const headLen = Math.min(24576, stat.size);
          const tailLen = Math.min(1024 * 1024, Math.max(0, stat.size - headLen));
          const headBuf = Buffer.allocUnsafe(headLen);
          const hRead = readSync(fd, headBuf, 0, headLen, 0);
          let tailStr = '';
          if (tailLen > 0) {
            const tailBuf = Buffer.allocUnsafe(tailLen);
            const tRead = readSync(fd, tailBuf, 0, tailLen, stat.size - tailLen);
            tailStr = tailBuf.subarray(0, tRead).toString('utf8');
          }
          content = headBuf.subarray(0, hRead).toString('utf8') + '\n' + tailStr;
        } finally {
          closeSync(fd);
        }
      }
    } catch {
      return null;
    }

    const lines = content.split(/\r?\n/);
    let firstPrompt = '';
    let latestPrompt = '';
    let model = '';
    let currentFocus = '';
    let steps = [];
    let latestThinking = '';
    let lastEventTime = stat.mtimeMs;
    let lastType = '';
    let lastStatus = '';
    let lastHadTools = false;
    let lastAssistantText = '';
    let lastCompletedStep = -1;
    let pendingQuestion = null;
    let pendingToolCall = null;
    const activeBgTasks = new Set();
    const activeSubagents = new Set();
    let inputTokens = 0;
    let cacheReadTokens = 0;
    let outputTokens = 0;
    let stepCount = 0;
    const recentTools = [];

    for (const line of lines) {
      if (!line || line[0] !== '{') continue;
      let ev;
      try { ev = JSON.parse(line); } catch { continue; }
      stepCount++;

      if (ev.created_at) {
        const t = Date.parse(ev.created_at);
        if (!Number.isNaN(t)) lastEventTime = t;
      }
      lastType = ev.type || '';
      lastStatus = ev.status || '';
      const evStepIdx = typeof ev.step_index === 'number' ? ev.step_index : stepCount;

      if (ev.type === 'USER_INPUT' && ev.content) {
        pendingQuestion = null;
        pendingToolCall = null;
        const cleaned = cleanUserText(ev.content);
        if (cleaned) {
          if (!firstPrompt) firstPrompt = cleaned;
          latestPrompt = cleaned;
        }
      } else if (ev.type === 'GENERIC') {
        // Tool response arrived -> any pending question / tool call from previous turn is now answered/completed
        pendingQuestion = null;
        pendingToolCall = null;
        const gText = typeof ev.content === 'string'
          ? ev.content
          : (typeof ev.response === 'string' ? ev.response : '');
        if (gText) {
          const bgMatch = gText.match(/Tool is running as a background task with task id:\s*([^\s\r\n"']+)/i);
          if (bgMatch && bgMatch[1]) {
            activeBgTasks.add(bgMatch[1]);
          }
          const subMatch = gText.match(/"conversationId"\s*:\s*"([^"]+)"/i)
            || gText.match(/conversationId['":\s]+([0-9a-f-]{8,})/i);
          if (subMatch && subMatch[1] && /subagent|launched|background/i.test(gText)) {
            activeSubagents.add(subMatch[1]);
          }
        }
      } else if (ev.type === 'SYSTEM_MESSAGE') {
        const sText = typeof ev.content === 'string'
          ? ev.content
          : (typeof ev.response === 'string' ? ev.response : '');
        if (sText) {
          if (/All your subagents and background tasks have been stopped/i.test(sText)) {
            activeBgTasks.clear();
            activeSubagents.clear();
          }
          const doneTaskMatch = sText.match(/Task id ["']([^"']+)["'] finished/i);
          if (doneTaskMatch && doneTaskMatch[1]) {
            activeBgTasks.delete(doneTaskMatch[1]);
          }
          const senderMatch = sText.match(/sender=([^\s]+)/i);
          if (senderMatch && senderMatch[1]) {
            activeBgTasks.delete(senderMatch[1]);
            activeSubagents.delete(senderMatch[1]);
          }
        }
      }

      if (ev.model) model = ev.model;
      if (typeof ev.input_tokens === 'number') inputTokens += ev.input_tokens;
      if (typeof ev.cache_read_tokens === 'number') cacheReadTokens += ev.cache_read_tokens;
      if (typeof ev.output_tokens === 'number') outputTokens += ev.output_tokens;

      if (ev.thinking && typeof ev.thinking === 'string') {
        const trimmed = ev.thinking.trim();
        if (trimmed) latestThinking = trimmed.length > 360 ? trimmed.slice(0, 360) + '…' : trimmed;
      }

      if (Array.isArray(ev.tool_calls) && ev.tool_calls.length > 0) {
        lastHadTools = true;
        pendingQuestion = null;
        pendingToolCall = null;
        for (const tc of ev.tool_calls) {
          const sum = summarizeToolCall(tc);
          if (tc.name === 'update_focus' && tc.args?.focus) {
            currentFocus = stripQuotes(tc.args.focus);
          }
          if (tc.name === 'update_steps' && tc.args?.steps) {
            const parsedSteps = parseStepsArg(tc.args.steps);
            if (parsedSteps) steps = parsedSteps;
          }
          if (tc.name === 'manage_task' && stripQuotes(tc.args?.Action) === 'kill' && tc.args?.TaskId) {
            activeBgTasks.delete(stripQuotes(tc.args.TaskId));
          }
          if (tc.name === 'manage_subagents') {
            const act = stripQuotes(tc.args?.Action);
            if (act === 'kill_all') activeSubagents.clear();
          }
          if (tc.name === 'ask_question' && tc.args?.questions) {
            const qs = parseQuestionsArg(tc.args.questions);
            if (qs && qs.length) {
              pendingQuestion = {
                stepIndex: evStepIdx,
                at: ev.created_at || new Date(lastEventTime).toISOString(),
                questions: qs,
              };
            }
          } else if (tc.name !== 'update_focus' && tc.name !== 'update_steps') {
            pendingToolCall = {
              name: sum.name,
              detail: sum.detail,
              stepIndex: evStepIdx,
              at: ev.created_at || new Date(lastEventTime).toISOString(),
            };
          }
          recentTools.push({
            name: sum.name,
            detail: sum.detail,
            at: ev.created_at || new Date(lastEventTime).toISOString(),
            step: evStepIdx,
          });
        }
      } else if (ev.type === 'PLANNER_RESPONSE') {
        lastHadTools = false;
        pendingQuestion = null;
        pendingToolCall = null;
        const replyRaw = typeof ev.content === 'string' && ev.content.trim()
          ? ev.content
          : (typeof ev.response === 'string' ? ev.response : '');
        if (replyRaw) {
          const snip = cleanAssistantSnippet(replyRaw);
          if (snip) lastAssistantText = snip;
        }
        if (lastStatus === 'DONE') {
          lastCompletedStep = evStepIdx;
        }
      }
    }

    const totalTokens = inputTokens + cacheReadTokens + outputTokens;
    const cacheHitPct = (inputTokens + cacheReadTokens) > 0
      ? Math.round((cacheReadTokens / (inputTokens + cacheReadTokens)) * 100)
      : 0;

    const latestActivityMs = Math.max(stat.mtimeMs, effectiveMtimeMs || 0);
    const ageSec = Math.max(0, (Date.now() - latestActivityMs) / 1000);
    const hasUnfinishedSteps = steps.some((s) => s.status === 'in_progress' || s.status === 'pending');
    const hasActiveBgTasks = activeBgTasks.size > 0 && ageSec < 900;
    const hasActiveSubagents = activeSubagents.size > 0 && ageSec < 900;
    const isAwaitingModelReply = (
      lastType === 'USER_INPUT'
      || lastType === 'GENERIC'
      || lastType === 'SYSTEM_MESSAGE'
      || (lastType === 'PLANNER_RESPONSE' && lastHadTools)
      || (lastStatus && lastStatus !== 'DONE' && lastStatus !== 'ERROR' && lastStatus !== 'CANCELLED')
    );

    let liveState = 'IDLE';
    if (hasActiveBgTasks || hasActiveSubagents) {
      // Background command or subagent is still actively running — agent is NOT done yet!
      liveState = 'WORKING';
    } else if (lastType === 'PLANNER_RESPONSE' && !lastHadTools && lastStatus === 'DONE') {
      if (hasUnfinishedSteps && ageSec < 75) {
        // Agent still has in_progress/pending steps in its plan -> intermediate status update, NOT finished!
        liveState = 'WORKING';
      } else if (ageSec < 180) {
        liveState = 'WAITING_USER';
      }
    } else if (isAwaitingModelReply && ageSec < 180) {
      // Model is actively thinking/streaming a reply or tool call (e.g. XHigh reasoning 25-90s!)
      liveState = 'WORKING';
    } else if (ageSec < 25) {
      liveState = 'WORKING';
    } else if (hasUnfinishedSteps && ageSec < 150) {
      liveState = 'WORKING';
    }

    if (pendingQuestion && ageSec > 900) pendingQuestion = null;
    if (pendingToolCall && ageSec > 600) pendingToolCall = null;

    const activeStep = steps.find((s) => s.status === 'in_progress')?.title || '';
    const latestTool = recentTools.length > 0 ? recentTools[recentTools.length - 1] : null;

    const parsed = {
      id: convId,
      shortId: convId.slice(0, 8),
      title: (firstPrompt || latestPrompt || 'Untitled Session').split('\n')[0].slice(0, 72),
      latestPrompt,
      modelRaw: model,
      model: prettyModelName(model),
      liveState,
      hasUnfinishedSteps,
      hasActiveBgTasks,
      hasActiveSubagents,
      ageSec: Math.round(ageSec),
      lastActiveAt: new Date(latestActivityMs).toISOString(),
      mtimeMs: latestActivityMs,
      currentFocus: currentFocus || activeStep || (latestTool ? `${latestTool.name}: ${latestTool.detail}` : ''),
      lastAssistantText,
      lastCompletedStep,
      pendingQuestion,
      pendingToolCall,
      steps,
      latestThinking,
      latestTool,
      recentTools: recentTools.slice(-14).reverse(),
      tokens: {
        input: inputTokens,
        cacheRead: cacheReadTokens,
        output: outputTokens,
        total: totalTokens,
        cacheHitPct,
        stepCount,
      },
    };

    // LRU cap: never retain more than 16 parsed conversations in memory over multi-day runs
    if (this.cache.has(convId)) this.cache.delete(convId);
    this.cache.set(convId, { mtimeMs: stat.mtimeMs, size: stat.size, effectiveMtimeMs, parsed });
    while (this.cache.size > 16) {
      const oldestKey = this.cache.keys().next().value;
      this.cache.delete(oldestKey);
    }
    return parsed;
  }

  getSnapshot(selectedConvId = null, hardwareInfo = null) {
    if (hardwareInfo) this.recordHardwareSample(hardwareInfo);

    const sessions = [];
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayMs = todayStart.getTime();

    const todayTokens = { input: 0, cacheRead: 0, output: 0, total: 0, sessionsToday: 0 };

    const brainLocations = resolveBrainDirs();
    const seenConvIds = new Set();
    const candidates = [];

    for (const loc of brainLocations) {
      let entries = [];
      try { entries = readdirSync(loc.brainDir, { withFileTypes: true }); } catch { continue; }

      for (const d of entries) {
        if (!d.isDirectory() && !d.isSymbolicLink()) continue;
        if (seenConvIds.has(d.name)) continue;
        const p = join(loc.brainDir, d.name, '.system_generated', 'logs', 'transcript.jsonl');
        if (!existsSync(p)) continue;
        try {
          const st = statSync(p);
          // Also check Antigravity SQLite WAL mtime so live tool/thinking writes show active immediately!
          let effectiveMtimeMs = st.mtimeMs;
          if (loc.convDir) {
            for (const ext of ['.db-wal', '.db']) {
              const dbp = join(loc.convDir, d.name + ext);
              try {
                if (existsSync(dbp)) {
                  const dst = statSync(dbp);
                  if (dst.mtimeMs > effectiveMtimeMs) effectiveMtimeMs = dst.mtimeMs;
                }
              } catch {}
            }
          }
          seenConvIds.add(d.name);
          candidates.push({ id: d.name, path: p, stat: st, effectiveMtimeMs });
        } catch {}
      }
    }

    candidates.sort((a, b) => b.effectiveMtimeMs - a.effectiveMtimeMs);
    // Parse top 12 most recent conversations (fast cached)
    for (const c of candidates.slice(0, 12)) {
      const parsed = this._parseConversation(c.id, c.path, c.stat, c.effectiveMtimeMs);
      if (!parsed) continue;
      sessions.push(parsed);
      if (c.effectiveMtimeMs >= todayMs) {
        todayTokens.input += parsed.tokens.input;
        todayTokens.cacheRead += parsed.tokens.cacheRead;
        todayTokens.output += parsed.tokens.output;
        todayTokens.total += parsed.tokens.total;
        todayTokens.sessionsToday++;
      }
    }

    const active = (selectedConvId && sessions.find((s) => s.id === selectedConvId))
      || sessions.find((s) => s.liveState === 'WORKING')
      || sessions[0]
      || null;

    return {
      hardware: hardwareInfo || null,
      history: this.history,
      active,
      todayTokens,
      sessions: sessions.map((s) => ({
        id: s.id,
        shortId: s.shortId,
        title: s.title,
        model: s.model,
        liveState: s.liveState,
        ageSec: s.ageSec,
        totalTokens: s.tokens.total,
      })),
    };
  }
}
